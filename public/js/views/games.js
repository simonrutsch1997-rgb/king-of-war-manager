import {playerStatCardHtml} from './playerCard.js';
import {eventPlayerChoices,eventPlayerSummary} from './event-player-summary.js';
import {uiText,locale} from '../i18n.js';
import {gameObservation,gameBaselineKnown,gameEventSummary,GAME_MAX_POINTS,GAME_BONUS_POINTS,GAME_TIERS,gameRewardConfig} from '../event-evidence.js';
import {gamesTasks} from '../operational.js';
import {eventNav} from './event-nav.js';
import {eventOverviewCard} from './event-overview.js';
import {store,members,apiPost} from '../store.js';
import {esc,num,fmtSeason} from '../util.js';
import {select,bindSelect,kpi,exportButtons,noDataMessage} from '../ui.js';
import {exportExcel,exportPdf,bindExports} from '../export.js';
import {chart,lineConfig} from '../charts.js';

export const MAX_POINTS=GAME_MAX_POINTS, BONUS_POINTS=GAME_BONUS_POINTS, TIERS=GAME_TIERS;
export const isLive=s=>!s.end;
export function playerRows(season){
    return (season.players||[]).map(p=>({...p,...gameObservation(p,season),late:Date.parse(p.startAt)>=Date.parse(season.start),partial:p.continuous===false}));
}
const eventLink=s=>'#/games/'+encodeURIComponent(s.season);
const playerLink=tag=>'#/games/players/'+encodeURIComponent(tag.replace(/^#/,''));
const status=s=>isLive(s)?uiText("Laufend"):s.endConfirmed===false?uiText("Unbestätigt"):uiText("Beendet");
const pointsText=(n,partial=false)=>n==null?'—':(partial?'≥ ':'')+num(n);
const ratio=(a,b)=>a==null||b==null?'—':num(a)+' / '+num(b);
const badge=(label,tone='draw')=>'<span class="badge '+tone+'">'+esc(label)+'</span>';
const card=(title,sub,body)=>'<section class="card"><div class="card-head"><div><h2 class="card-title">'+esc(title)+'</h2>'+(sub?'<p class="card-sub">'+esc(sub)+'</p>':'')+'</div></div>'+body+'</section>';
const coverage=m=>m.rosterCount==null?uiText("Startkader unbekannt"):ratio(m.knownEligible,m.rosterCount)+(" "+uiText("Spieler erfasst"));
const summary=s=>gameEventSummary(s);
const observed=m=>m.points??m.observedPoints;
const identitySort=(a,b)=>Number(b.inClan)-Number(a.inClan)||(b.townHall||0)-(a.townHall||0)||a.name.localeCompare(b.name);
function identities(seasons,roster=members(),last=store.history?.lastTownHalls||{}){
    const map=new Map();
    for(const s of [...seasons].reverse()){
        for(const tag of s.rosterTags||[])if(!map.has(tag))map.set(tag,{tag,name:tag});
        for(const p of s.players||[]){const old=map.get(p.tag)||{};map.set(p.tag,{...old,tag:p.tag,name:p.name||old.name||p.tag,townHall:p.townHall||old.townHall});}
    }
    for(const p of roster)map.set(p.tag,{...map.get(p.tag),tag:p.tag,name:p.name,townHall:p.townHallLevel||map.get(p.tag)?.townHall,inClan:true});
    return [...map.values()].map(p=>({...p,townHall:p.townHall||last[p.tag]?.level,inClan:!!p.inClan})).sort(identitySort);
}
export function eventPlayerRows(s,roster=members(),last=store.history?.lastTownHalls||{}){
    const byTag=new Map(playerRows(s).map(p=>[p.tag,p]));
    const eligible=Array.isArray(s.rosterTags)?new Set(s.rosterTags):null;
    const ids=identities([s],roster,last).filter(p=>byTag.has(p.tag)||eligible?.has(p.tag)||isLive(s)&&p.inClan);
    return ids.map(p=>{
        const r=byTag.get(p.tag);
        return {...p,...gameObservation(r,s),townHall:r?.townHall||p.townHall,baseline:gameBaselineKnown(r,s),eligible:eligible?eligible.has(p.tag):null,
            partial:!gameBaselineKnown(r,s)||!!s.end&&!r?.complete,read:r?.valueAt};
    }).sort(identitySort);
}
function playerStatus(r,s){
    const c=gameRewardConfig(s);
    if(r.points==null)return uiText("Keine Daten");
    if(r.points>=c.maxPoints)return c.limitsConfirmed?uiText("Maximum erreicht"):uiText("Maximum-Richtwert erreicht");
    if(r.points>=c.bonusPoints)return c.limitsConfirmed?uiText("Bonus erreicht"):uiText("Bonus-Richtwert erreicht");
    if(r.partial)return uiText("Unvollständig");
    if(r.points===0)return isLive(s)?uiText("Nicht begonnen"):uiText("Nicht teilgenommen");
    return isLive(s)?uiText("Begonnen"):uiText("Erfasst");
}
export function playerTile(r,s,href=playerLink(r.tag)){
    const c=gameRewardConfig(s),value=pointsText(r.points,r.partial),label=playerStatus(r,s),pct=r.points==null?0:Math.min(100,100*r.points/c.maxPoints);
    const progress=r.points==null?'—':(r.partial&&pct<100?'≥ ':'')+num(Math.floor(pct),0)+'%';
    const pending=isLive(s)&&!r.partial&&Number.isFinite(r.points)&&r.points>0&&r.points<c.bonusPoints;
    const gap=pending?c.bonusPoints-r.points:null;
    const caption=pending?(gap===1?uiText("Noch 1 Punkt bis zum Bonus"):uiText("Noch {0} Punkte bis zum Bonus").replace('{0}',num(gap)))+(c.limitsConfirmed?'':' '+uiText('(Richtwert)')):label;
    const tone=r.points>=c.bonusPoints?'reached':pending?'pending':'';
    return playerStatCardHtml({name:r.name,tag:r.tag,th:r.townHall,href,className:'raid-participant cg-player',metaHtml:(r.townHall?'TH '+r.townHall:'')+(r.inClan?'':' <span class="player-card-status-loss">'+esc(uiText('Ausgetreten'))+'</span>'),metrics:[{value,label:uiText('Punkte')},{value:progress,label:uiText('Fortschritt')}],tone:r.inClan?null:'loss',
        footerHtml:'<span class="cg-player-progress '+tone+'"><span class="bar-track">'+(r.points==null?'':'<span class="bar-fill" style="width:'+pct+'%"></span>')+'</span><span class="note">'+esc(caption)+(r.eligible===false?(" "+uiText("· Nicht im Startkader")):'')+'</span></span>'});
}
/** Same KPI tiles in the dashboard and the event detail. Only the border
 * indicates reached thresholds; the observed score/limit calculation is unchanged. */
export function gameRewardTiersHtml(tiers,value){
    return '<div class="dashboard-games-tiers" data-standard-row="'+(tiers.length<=6)+'" aria-label="'+esc(uiText("Belohnungsstufen"))+'">'+tiers.map((threshold,i)=>
        kpi(uiText("Stufe")+' '+(i+1),num(threshold),'','',{className:Number.isFinite(value)&&value>=threshold?'reached':''})
    ).join('')+'</div>';
}
function rewardDetails(s,m){
    const c=gameRewardConfig(s),v=observed(m),top=c.tiers.at(-1),reached=v==null?null:c.tiers.filter(t=>v>=t).length;
    return '<div class="raid-week-heading"><div><h3 class="card-title">'+uiText("Belohnungsstufen")+'</h3><p class="card-sub">'+(c.confirmed?uiText("Bestätigte Eventgrenzen"):uiText("Richtwerte · Eventgrenzen nicht bestätigt"))+'</p></div><strong class="cg-reward-total">'+pointsText(v,m.partial)+' <span class="note">/ '+num(top)+'</span></strong></div>'+
        '<div class="prob-bar cg-reward-progress" role="img" aria-label="'+esc(uiText("Erfasste Punkte")+' '+pointsText(v,m.partial)+' / '+num(top))+'">'+(v==null?'':'<span style="flex:0 0 '+Math.min(100,100*v/top)+'%;background:var(--series-1)"></span>')+'</div>'+
        gameRewardTiersHtml(c.tiers,v)+
        '<p class="note">'+(reached==null?uiText("Keine Punkte erfasst"):(m.partial?(uiText("Mindestens")+" "):'')+reached+' / '+c.tiers.length+(" "+uiText("Stufen nach erfassten Punkten")))+(" "+uiText("· Persönlicher Bonus ab")+" ")+num(c.bonusPoints)+' · '+uiText("Persönliches Maximum")+' '+num(c.maxPoints)+(c.limitsConfirmed?'':(" "+uiText("(Richtwert)")))+'</p>'+
        (store.session?.shared?(("<details class=\"cg-settings\"><summary>"+uiText("Eventgrenzen bearbeiten")+"</summary><form data-game-tiers class=\"cg-config\"><label>")+uiText("Punkte je Stufe")+"<input name=\"tiers\" value=\"")+c.tiers.join(', ')+("\" required></label><label>"+uiText("Persönlicher Bonus")+"<input name=\"bonus\" type=\"number\" min=\"1\" value=\"")+c.bonusPoints+("\" required></label><label>"+uiText("Persönliches Maximum")+"<input name=\"max\" type=\"number\" min=\"1\" value=\"")+c.maxPoints+("\" required></label><button class=\"btn\" type=\"submit\">"+uiText("Bestätigen")+"</button><p class=\"note\" data-game-tiers-status></p></form></details>"):'');
}
function bindRewards(root,s){
    root.querySelector('[data-game-tiers]')?.addEventListener('submit',async e=>{
        e.preventDefault();const f=e.currentTarget,b=f.querySelector('button');b.disabled=true;
        const tiers=f.elements.tiers.value.split(',').map(v=>Number(v.trim())),bonusPoints=Number(f.elements.bonus.value),maxPoints=Number(f.elements.max.value);
        try{const res=await apiPost('api/clan-games/reward-tiers',{season:s.season,tiers,bonusPoints,maxPoints});
            if(res.ok){Object.assign(s,{rewardTiers:tiers,bonusPoints,maxPoints});render(root,{season:s.season});return;}
        }catch{}
        f.querySelector('[data-game-tiers-status]').textContent=uiText("Ungültige Grenzen oder Speichern fehlgeschlagen.");b.disabled=false;
    });
}
function current(root,s){
    const m=summary(s),c=gameRewardConfig(s),rows=eventPlayerRows(s),count=m.observedParticipants,v=observed(m),me=rows.find(r=>r.tag===store.session?.tag),task=isLive(s)&&store.session?.shared?gamesTasks(s,members()):null;
    const own=me&&store.session?.role!=='guest'?card(uiText("Mein Event"),playerStatus(me,s),'<div class="kpis">'+kpi(uiText("Punkte"),pointsText(me.points,me.partial))+kpi(uiText("Bonusziel"),num(c.bonusPoints),c.limitsConfirmed?uiText("Bestätigt"):uiText("Richtwert"))+kpi(uiText("Bis zum Bonus"),me.points==null||me.partial?'—':num(Math.max(0,c.bonusPoints-me.points)))+'</div>'):'';
    const tasks=task?card(uiText("Offene Aufgaben"),uiText("Aktuelle Mitglieder · persönliches Bonusziel"),'<div class="kpis">'+kpi(uiText("Offen"),num(task.players.length))+kpi(uiText("Erfassung offen"),num(task.unobserved.length))+'</div>'+ (task.players.length?("<details><summary>"+uiText("Spieler mit offenen Aufgaben")+"</summary><div class=\"raid-participants\">")+rows.filter(r=>task.players.some(p=>p.tag===r.tag)).map(r=>playerTile(r,s)).join('')+'</div></details>':'')+(task.unobserved.length?("<details><summary>"+uiText("Spieler ohne sichere Daten")+"</summary><div class=\"raid-participants\">")+rows.filter(r=>task.unobserved.some(p=>p.tag===r.tag)).map(r=>playerTile(r,s)).join('')+'</div></details>':'')):'';
    const metrics=kpi(uiText("Erfasste Punkte"),pointsText(v,m.partial),m.partial?uiText("Unvollständiger Stand"):uiText("Beobachteter Stand"))+kpi(uiText("Teilnahme"),ratio(m.playedEligible,m.rosterCount),coverage(m))+kpi('Bonus',pointsText(m.observedBonus,m.partial),num(c.bonusPoints)+(" "+uiText("Punkte"))+(c.limitsConfirmed?'':' · '+uiText('Richtwert')))+kpi(uiText("Ø Punkte"),v!=null&&count?num(v/count):'—',uiText("Je erfasstem Teilnehmer"));
    const updated=Number.isFinite(Date.parse(s.lastChange))?uiText("Letzte Punkteänderung")+' · '+new Date(s.lastChange).toLocaleString(locale,{dateStyle:'short',timeStyle:'short'}):'';
    const overview=eventOverviewCard({period:fmtSeason(s.season),updated,phase:status(s),tone:isLive(s)?'prep':s.endConfirmed===false?'warn':'',metrics,detailHtml:rewardDetails(s,m),className:'cg-event-overview'});
    root.querySelector('[data-cg-body]').innerHTML='<div class="stack raid-week-layout">'+overview+own+tasks+card(uiText("Spieler"),rows.length+(" "+uiText("Spieler · TH absteigend, Ausgetretene zuletzt")),'<div class="raid-participants">'+rows.map(r=>playerTile(r,s)).join('')+'</div>')+("<p class=\"note\">"+uiText("Erfasste Punkte stammen aus der Erfolgsdifferenz der API. Sie sind keine offiziellen Clanpunkte. Unbekannte Werte werden nicht als null gewertet.")+"</p></div>");
    bindRewards(root,s);
    return {name:uiText("Spieler"),header:[uiText("Spieler"),'Tag','TH',uiText("Erfasste Punkte"),'Status',uiText("Mitgliedschaft")],body:rows.map(r=>[r.name,r.tag,r.townHall??'',pointsText(r.points,r.partial),playerStatus(r,s),r.inClan?uiText("Im Clan"):uiText("Ausgetreten")])};
}
function trend(root,events,values,targets,label,targetLabel){
    const cfg=lineConfig(events.map(s=>fmtSeason(s.season)),values,{yMin:0,label});
    cfg.data.datasets.push({label:targetLabel,data:targets,borderColor:'#a9a0b6',borderDash:[5,4],borderWidth:1.5,pointRadius:2,fill:false});
    cfg.options.plugins.legend={display:true};chart(root.querySelector('[data-cg-chart]'),cfg);
}
const chartHTML=("<div class=\"chart-box\"><canvas data-cg-chart aria-label=\""+uiText("Punkteentwicklung")+"\"></canvas></div>");
function historyView(root,seasons){
    const events=seasons.filter(s=>s.end);if(!events.length){root.querySelector('[data-cg-body]').innerHTML=card(uiText("Historie"),'',("<p class=\"note\">"+uiText("Noch keine abgeschlossenen Events.")+"</p>"));return null;}const entries=events.map(s=>({s,m:summary(s)}));
    const known=entries.filter(({s,m})=>s.endConfirmed!==false&&!m.partial&&observed(m)!=null),avg=known.length?known.reduce((n,{m})=>n+observed(m),0)/known.length:null;
    root.querySelector('[data-cg-body]').innerHTML='<div class="stack raid-week-layout"><section class="card summary-frame"><div class="card-head"><div><h2 class="card-title">'+uiText("Punkteentwicklung")+'</h2><p class="card-sub">'+uiText("Erfasste Werte · gestrichelte Linie: letztes Belohnungsziel (teils Richtwert)")+'</p></div></div><div class="kpis summary-frame-kpis">'+kpi('Events',num(events.length))+kpi(uiText("Vollständig erfasst"),num(known.length))+kpi(uiText("Ø Punkte"),num(avg),uiText("Vollständig erfasste Events"))+kpi(uiText("Letztes Event"),entries.length?pointsText(observed(entries[0].m),entries[0].m.partial):'—')+'</div>'+
        '<div class="summary-frame-detail">'+chartHTML+'</div></section>'+
        card(uiText("Eventhistorie"),uiText("Neueste zuerst"),'<div class="cg-history-grid">'+entries.map(({s,m})=>'<a class="cg-history-item" href="'+eventLink(s)+'"><div class="cg-history-head"><strong>'+esc(fmtSeason(s.season))+'</strong>'+badge(status(s),s.endConfirmed===false?'warn':'draw')+'</div><div class="kpis">'+kpi(uiText("Punkte"),pointsText(observed(m),m.partial))+kpi(uiText("Teilnahme"),ratio(m.playedEligible,m.rosterCount),coverage(m))+kpi('Bonus',pointsText(m.observedBonus,m.partial))+'</div></a>').join('')+'</div>')+'</div>';
    const chronological=[...entries].reverse();trend(root,chronological.map(x=>x.s),chronological.map(({m})=>observed(m)),chronological.map(({s})=>gameRewardConfig(s).tiers.at(-1)),uiText("Erfasste Punkte"),uiText("Belohnungsziel"));
    return {name:uiText("Historie"),header:['Event','Status',uiText("Erfasste Punkte"),uiText("Teilnahme"),uiText("Erfassung"),'Bonus'],body:entries.map(({s,m})=>[s.season,status(s),pointsText(observed(m),m.partial),ratio(m.playedEligible,m.rosterCount),coverage(m),pointsText(m.observedBonus,m.partial)])};
}
function playersView(root,seasons,wanted){
    const ids=eventPlayerChoices(identities(seasons)),tag=wanted?'#'+wanted.replace(/^#/,''):store.session?.tag;
    const p=ids.find(p=>p.tag===tag)||ids[0];
    if(!p){root.querySelector('[data-cg-body]').innerHTML=card(uiText("Spielerstatistik"),'',("<p class=\"note\">"+uiText("Keine Spieler erfasst.")+"</p>"));return null;}
    const entries=seasons.map(s=>({s,r:eventPlayerRows(s).find(r=>r.tag===p.tag)})).filter(({r})=>r);
    const values=entries.filter(({r})=>r.points!=null),eligible=entries.filter(({s,r})=>s.end&&r.eligible===true),verified=eligible.filter(({r})=>r.complete),played=verified.filter(({r})=>r.points>0),positive=values.filter(({r})=>r.points>0),partial=entries.some(({r})=>r.partial);
    const total=values.length?values.reduce((n,{r})=>n+r.points,0):null,bonus=values.length?values.filter(({s,r})=>r.points>=gameRewardConfig(s).bonusPoints).length:null;
    root.querySelector('[data-cg-body]').innerHTML='<div class="stack">'+eventPlayerSummary({player:p,players:ids,selectName:'cg-player',period:entries.length+' Events',kpis:[
        kpi(uiText("Erfasste Punkte"),pointsText(total,partial)),
        kpi(uiText("Teilnahme"),ratio(played.length,verified.length),ratio(verified.length,eligible.length)+(" "+uiText("Events bewertet"))),
        kpi('Bonus',pointsText(bonus,partial),uiText("Eventabhängige Grenzen")),
        kpi(uiText("Ø Punkte"),total!=null&&positive.length?num(total/positive.length):'—',uiText("Je erfasstem Teilnehmer"))]})+
        card(uiText("Punkteentwicklung"),uiText("Erfasste Punkte · Bonusgrenze je Event"),chartHTML)+card(uiText("Eventübersicht"),'','<div class="cg-history-grid">'+entries.map(({s,r})=>'<a class="cg-history-item" href="'+eventLink(s)+'"><div class="cg-history-head"><strong>'+esc(fmtSeason(s.season))+'</strong>'+badge(playerStatus(r,s),r.partial?'warn':'draw')+'</div><div class="kpis">'+kpi(uiText("Punkte"),pointsText(r.points,r.partial))+kpi(uiText("Bonusziel"),num(gameRewardConfig(s).bonusPoints))+kpi(uiText("Teilnahme"),r.eligible===false?uiText("Nicht im Kader"):r.participated===true?uiText("Ja"):r.participated===false?uiText("Nein"):'—')+'</div></a>').join('')+'</div>')+'</div>';
    bindSelect(root,'cg-player',v=>{location.hash=playerLink(v);});
    const chronological=[...entries].reverse();trend(root,chronological.map(x=>x.s),chronological.map(x=>x.r.points),chronological.map(x=>gameRewardConfig(x.s).bonusPoints),uiText("Erfasste Punkte"),uiText("Bonusgrenze"));
    return {name:uiText("Spielerstatistik"),header:[uiText("Spieler"),'Event',uiText("Punkte"),uiText("Bonusziel"),'Status',uiText("Mitgliedschaft")],body:entries.map(({s,r})=>[p.name,s.season,pointsText(r.points,r.partial),gameRewardConfig(s).bonusPoints,playerStatus(r,s),uiText(p.membership)])};
}
export function render(root,{season:wanted,tab='current',player}={}){
    if(!store.clan){root.innerHTML=noDataMessage();return;}
    const seasons=store.dataAvailability?.games===false?[]:[...(store.games?.seasons||[])].sort((a,b)=>b.season.localeCompare(a.season));
    const s=seasons.find(x=>x.season===wanted)||seasons[0];
    root.innerHTML=("<div class=\"page-head\"><div><h1 class=\"page-title\">"+uiText("Clanspiele")+"</h1><div class=\"page-sub\">")+(tab==='history'?uiText("Historie"):tab==='players'?uiText("Spielerstatistik"):'')+'</div></div><div class="controls">'+(tab==='current'&&s?select('season','Event',seasons.map(x=>({value:x.season,label:fmtSeason(x.season),status:status(x),tone:isLive(x)?'prep':x.endConfirmed===false?'warn':'draw'})),s.season,{hideLabel:true}):'')+(s?exportButtons():'')+'</div></div>'+eventNav('games',tab)+'<div data-cg-body></div>';
    if(!s){root.querySelector('[data-cg-body]').innerHTML=card(uiText("Keine Clanspiele erfasst"),'','<p class="note">'+(store.dataAvailability?.games===false?uiText("Daten derzeit nicht verfügbar."):uiText("Das Event erscheint nach der ersten erfassten Punkteänderung."))+'</p>');return;}
    bindSelect(root,'season',v=>{location.hash='#/games/'+v;});
    const sheet=tab==='history'?historyView(root,seasons):tab==='players'?playersView(root,seasons,player):current(root,s);
    if(sheet)bindExports(root,{xlsx:()=>exportExcel(uiText("Clanspiele"),[sheet]),pdf:()=>exportPdf(uiText("Clanspiele"),sheet.name,[{title:sheet.name,header:sheet.header,body:sheet.body}],{charts:[root.querySelector('[data-cg-chart]')].filter(Boolean)})});
}
