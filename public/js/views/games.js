import {gameObservation,gameBaselineKnown,gameEventSummary,GAME_MAX_POINTS,GAME_BONUS_POINTS,GAME_TIERS,gameRewardConfig} from '../event-evidence.js';
import {gamesTasks} from '../operational.js';
import {eventNav} from './event-nav.js';
import {store,members,apiPost} from '../store.js';
import {esc,num,thImg,fmtSeason,icons} from '../util.js';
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
const status=s=>isLive(s)?'Läuft':s.endConfirmed===false?'Unbestätigt':'Beendet';
const pointsText=(n,partial=false)=>n==null?'—':(partial?'≥ ':'')+num(n);
const ratio=(a,b)=>a==null||b==null?'—':num(a)+' / '+num(b);
const badge=(label,tone='draw')=>'<span class="badge '+tone+'">'+esc(label)+'</span>';
const card=(title,sub,body)=>'<section class="card"><div class="card-head"><div><h2 class="card-title">'+esc(title)+'</h2>'+(sub?'<p class="card-sub">'+esc(sub)+'</p>':'')+'</div></div>'+body+'</section>';
const coverage=m=>m.rosterCount==null?'Startkader unbekannt':ratio(m.knownEligible,m.rosterCount)+' Spieler erfasst';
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
    if(r.points==null)return 'Keine Daten';
    if(r.points>=c.maxPoints)return c.limitsConfirmed?'Maximum erreicht':'Maximum-Richtwert erreicht';
    if(r.points>=c.bonusPoints)return c.limitsConfirmed?'Bonus erreicht':'Bonus-Richtwert erreicht';
    if(r.partial)return 'Unvollständig';
    if(r.points===0)return isLive(s)?'Nicht begonnen':'Nicht teilgenommen';
    return isLive(s)?'Begonnen':'Erfasst';
}
function playerTile(r,s,href=playerLink(r.tag)){
    const c=gameRewardConfig(s),value=pointsText(r.points,r.partial),label=playerStatus(r,s),pct=r.points==null?0:Math.min(100,100*r.points/c.maxPoints);
    return '<a class="raid-participant cg-player" href="'+href+'">'+(r.townHall?'<img class="th-img" src="'+thImg(r.townHall)+'" alt="TH '+r.townHall+'">':'<span class="th-sm">'+icons.members+'</span>')+
        '<span class="raid-participant-id"><strong title="'+esc(r.name)+'">'+esc(r.name)+'</strong><small>'+(r.townHall?'TH '+r.townHall:'')+(r.inClan?'':' '+badge('Ausgetreten','loss'))+'</small></span>'+
        '<span class="raid-participant-result"><strong>'+value+'</strong><small>Punkte</small></span>'+
        '<span class="cg-player-progress"><span class="bar-track"><span class="bar-fill" style="width:'+pct+'%"></span></span><span class="note">'+esc(label)+(r.eligible===false?' · Nicht im Startkader':'')+'</span></span></a>';
}
function rewardCard(s,m){
    const c=gameRewardConfig(s),v=observed(m),top=c.tiers.at(-1),reached=v==null?null:c.tiers.filter(t=>v>=t).length;
    return card('Belohnungsstufen',c.confirmed?'Bestätigte Eventgrenzen':'Richtwerte · Eventgrenzen nicht bestätigt',
        '<div class="dashboard-event-lead"><span class="note">Erfasste Punkte</span><strong>'+pointsText(v,m.partial)+' <small>/ '+num(top)+'</small></strong></div>'+
        '<div class="bar-track"><div class="bar-fill" style="width:'+(v==null?0:Math.min(100,100*v/top))+'%"></div></div>'+
        '<div class="dashboard-games-tiers">'+c.tiers.map((t,i)=>'<div class="'+(v!=null&&v>=t?'reached':'')+'"><span>Stufe '+(i+1)+'</span><strong>'+num(t)+'</strong></div>').join('')+'</div>'+
        '<p class="note">'+(reached==null?'Keine Punkte erfasst':(m.partial?'Mindestens ':'')+reached+' / '+c.tiers.length+' Stufen nach erfassten Punkten')+' · Persönlicher Bonus ab '+num(c.bonusPoints)+(c.limitsConfirmed?'':' (Richtwert)')+'</p>'+
        (store.session?.shared?'<details class="cg-settings"><summary>Eventgrenzen bearbeiten</summary><form data-game-tiers class="cg-config"><label>Punkte je Stufe<input name="tiers" value="'+c.tiers.join(', ')+'" required></label><label>Persönlicher Bonus<input name="bonus" type="number" min="1" value="'+c.bonusPoints+'" required></label><label>Persönliches Maximum<input name="max" type="number" min="1" value="'+c.maxPoints+'" required></label><button class="btn" type="submit">Bestätigen</button><p class="note" data-game-tiers-status></p></form></details>':''));
}
function bindRewards(root,s){
    root.querySelector('[data-game-tiers]')?.addEventListener('submit',async e=>{
        e.preventDefault();const f=e.currentTarget,b=f.querySelector('button');b.disabled=true;
        const tiers=f.elements.tiers.value.split(',').map(v=>Number(v.trim())),bonusPoints=Number(f.elements.bonus.value),maxPoints=Number(f.elements.max.value);
        try{const res=await apiPost('api/clan-games/reward-tiers',{season:s.season,tiers,bonusPoints,maxPoints});
            if(res.ok){Object.assign(s,{rewardTiers:tiers,bonusPoints,maxPoints});render(root,{season:s.season});return;}
        }catch{}
        f.querySelector('[data-game-tiers-status]').textContent='Ungültige Grenzen oder Speichern fehlgeschlagen.';b.disabled=false;
    });
}
function current(root,s){
    const m=summary(s),c=gameRewardConfig(s),rows=eventPlayerRows(s),count=m.observedParticipants,v=observed(m),me=rows.find(r=>r.tag===store.session?.tag),task=isLive(s)&&store.session?.shared?gamesTasks(s,members()):null;
    const own=me&&store.session?.role!=='guest'?card('Mein Event',playerStatus(me,s),'<div class="kpis">'+kpi('Punkte',pointsText(me.points,me.partial))+kpi('Bonusziel',num(c.bonusPoints),c.limitsConfirmed?'Bestätigt':'Richtwert')+kpi('Bis zum Bonus',me.points==null||me.partial?'—':num(Math.max(0,c.bonusPoints-me.points)))+'</div>'):'';
    const tasks=task?card('Offene Aufgaben','Aktuelle Mitglieder · persönliches Bonusziel','<div class="kpis">'+kpi('Offen',num(task.players.length))+kpi('Erfassung offen',num(task.unobserved.length))+'</div>'+ (task.players.length?'<details><summary>Spieler mit offenen Aufgaben</summary><div class="raid-participants">'+rows.filter(r=>task.players.some(p=>p.tag===r.tag)).map(r=>playerTile(r,s)).join('')+'</div></details>':'')+(task.unobserved.length?'<details><summary>Spieler ohne sichere Daten</summary><div class="raid-participants">'+rows.filter(r=>task.unobserved.some(p=>p.tag===r.tag)).map(r=>playerTile(r,s)).join('')+'</div></details>':'')):'';
    root.querySelector('[data-cg-body]').innerHTML='<div class="stack"><div class="kpis">'+kpi('Erfasste Punkte',pointsText(v,m.partial),m.partial?'Unvollständiger Stand':'Beobachteter Stand')+kpi('Teilnahme',ratio(m.playedEligible,m.rosterCount),coverage(m))+kpi('Bonus',pointsText(m.observedBonus,m.partial),num(c.bonusPoints)+' Punkte'+(c.limitsConfirmed?'':' · Richtwert'))+kpi('Ø Punkte',v!=null&&count?num(v/count):'—','Je erfasstem Teilnehmer')+'</div>'+own+rewardCard(s,m)+tasks+card('Spieler',rows.length+' Spieler · TH absteigend, Ausgetretene zuletzt','<div class="raid-participants">'+rows.map(r=>playerTile(r,s)).join('')+'</div>')+'<p class="note">Erfasste Punkte stammen aus der Erfolgsdifferenz der API. Sie sind keine offiziellen Clanpunkte. Unbekannte Werte werden nicht als null gewertet.</p></div>';
    bindRewards(root,s);
    return {name:'Spieler',header:['Spieler','Tag','TH','Erfasste Punkte','Status','Mitgliedschaft'],body:rows.map(r=>[r.name,r.tag,r.townHall??'',pointsText(r.points,r.partial),playerStatus(r,s),r.inClan?'Im Clan':'Ausgetreten'])};
}
function trend(root,events,values,targets,label,targetLabel){
    const cfg=lineConfig(events.map(s=>fmtSeason(s.season)),values,{yMin:0,label});
    cfg.data.datasets.push({label:targetLabel,data:targets,borderColor:'#a9a0b6',borderDash:[5,4],borderWidth:1.5,pointRadius:2,fill:false});
    cfg.options.plugins.legend={display:true};chart(root.querySelector('[data-cg-chart]'),cfg);
}
const chartHTML='<div class="chart-box"><canvas data-cg-chart aria-label="Punkteentwicklung"></canvas></div>';
function historyView(root,seasons){
    const events=seasons.filter(s=>s.end);if(!events.length){root.querySelector('[data-cg-body]').innerHTML=card('Historie','','<p class="note">Noch keine abgeschlossenen Events.</p>');return null;}const entries=events.map(s=>({s,m:summary(s)}));
    const known=entries.filter(({s,m})=>s.endConfirmed!==false&&!m.partial&&observed(m)!=null),avg=known.length?known.reduce((n,{m})=>n+observed(m),0)/known.length:null;
    root.querySelector('[data-cg-body]').innerHTML='<div class="stack"><div class="kpis">'+kpi('Events',num(events.length))+kpi('Vollständig erfasst',num(known.length))+kpi('Ø Punkte',num(avg),'Vollständig erfasste Events')+kpi('Letztes Event',entries.length?pointsText(observed(entries[0].m),entries[0].m.partial):'—')+'</div>'+
        card('Punkteentwicklung','Erfasste Werte · gestrichelte Linie: letztes Belohnungsziel (teils Richtwert)',chartHTML)+
        card('Eventhistorie','Neueste zuerst','<div class="cg-history-grid">'+entries.map(({s,m})=>'<a class="cg-history-item" href="'+eventLink(s)+'"><div class="cg-history-head"><strong>'+esc(fmtSeason(s.season))+'</strong>'+badge(status(s),s.endConfirmed===false?'warn':'draw')+'</div><div class="kpis">'+kpi('Punkte',pointsText(observed(m),m.partial))+kpi('Teilnahme',ratio(m.playedEligible,m.rosterCount),coverage(m))+kpi('Bonus',pointsText(m.observedBonus,m.partial))+'</div></a>').join('')+'</div>')+'</div>';
    const chronological=[...entries].reverse();trend(root,chronological.map(x=>x.s),chronological.map(({m})=>observed(m)),chronological.map(({s})=>gameRewardConfig(s).tiers.at(-1)),'Erfasste Punkte','Belohnungsziel');
    return {name:'Historie',header:['Event','Status','Erfasste Punkte','Teilnahme','Erfassung','Bonus'],body:entries.map(({s,m})=>[s.season,status(s),pointsText(observed(m),m.partial),ratio(m.playedEligible,m.rosterCount),coverage(m),pointsText(m.observedBonus,m.partial)])};
}
function playersView(root,seasons,wanted){
    const ids=identities(seasons),tag=wanted?'#'+wanted.replace(/^#/,''):store.session?.tag;
    const p=ids.find(p=>p.tag===tag)||ids[0];
    if(!p){root.querySelector('[data-cg-body]').innerHTML=card('Spielerstatistik','','<p class="note">Keine Spieler erfasst.</p>');return null;}
    const entries=seasons.map(s=>({s,r:eventPlayerRows(s).find(r=>r.tag===p.tag)})).filter(({r})=>r);
    const values=entries.filter(({r})=>r.points!=null),eligible=entries.filter(({s,r})=>s.end&&r.eligible===true),verified=eligible.filter(({r})=>r.complete),played=verified.filter(({r})=>r.points>0),positive=values.filter(({r})=>r.points>0),partial=entries.some(({r})=>r.partial);
    const total=values.length?values.reduce((n,{r})=>n+r.points,0):null,bonus=values.length?values.filter(({s,r})=>r.points>=gameRewardConfig(s).bonusPoints).length:null;
    root.querySelector('[data-cg-body]').innerHTML='<div class="stack">'+card('Spielerauswahl','','<div class="controls">'+select('cg-player','Spieler',ids.map(x=>({value:x.tag,label:x.name+(x.townHall?' · TH '+x.townHall:'')+(x.inClan?'':' · Ausgetreten')})),p.tag,{hideLabel:true})+(p.inClan?'<a class="btn" href="#/members/'+encodeURIComponent(p.tag.slice(1))+'">Profil</a>':'')+'</div>')+
        '<div class="kpis">'+kpi('Erfasste Punkte',pointsText(total,partial))+kpi('Teilnahme',ratio(played.length,verified.length),ratio(verified.length,eligible.length)+' Events bewertet')+kpi('Bonus',pointsText(bonus,partial),'Eventabhängige Grenzen')+kpi('Ø Punkte',total!=null&&positive.length?num(total/positive.length):'—','Je erfasstem Teilnehmer')+'</div>'+
        card('Punkteentwicklung','Erfasste Punkte · Bonusgrenze je Event',chartHTML)+card('Eventübersicht',p.name+(p.inClan?'':' · Ausgetreten'),'<div class="cg-history-grid">'+entries.map(({s,r})=>'<a class="cg-history-item" href="'+eventLink(s)+'"><div class="cg-history-head"><strong>'+esc(fmtSeason(s.season))+'</strong>'+badge(playerStatus(r,s),r.partial?'warn':'draw')+'</div><div class="kpis">'+kpi('Punkte',pointsText(r.points,r.partial))+kpi('Bonusziel',num(gameRewardConfig(s).bonusPoints))+kpi('Teilnahme',r.eligible===false?'Nicht im Kader':r.participated===true?'Ja':r.participated===false?'Nein':'—')+'</div></a>').join('')+'</div>')+'</div>';
    bindSelect(root,'cg-player',v=>{location.hash=playerLink(v);});
    const chronological=[...entries].reverse();trend(root,chronological.map(x=>x.s),chronological.map(x=>x.r.points),chronological.map(x=>gameRewardConfig(x.s).bonusPoints),'Erfasste Punkte','Bonusgrenze');
    return {name:'Spielerstatistik',header:['Spieler','Event','Punkte','Bonusziel','Status','Mitgliedschaft'],body:entries.map(({s,r})=>[p.name,s.season,pointsText(r.points,r.partial),gameRewardConfig(s).bonusPoints,playerStatus(r,s),p.inClan?'Im Clan':'Ausgetreten'])};
}
export function render(root,{season:wanted,tab='current',player}={}){
    if(!store.clan){root.innerHTML=noDataMessage();return;}
    const seasons=store.dataAvailability?.games===false?[]:[...(store.games?.seasons||[])].sort((a,b)=>b.season.localeCompare(a.season));
    const s=seasons.find(x=>x.season===wanted)||seasons[0];
    root.innerHTML='<div class="page-head"><div><h1 class="page-title">Clanspiele</h1><p class="page-sub">'+(tab==='current'&&s?esc(fmtSeason(s.season))+' · '+status(s):tab==='history'?'Historie':tab==='players'?'Spielerstatistik':'')+'</p></div><div class="controls">'+(tab==='current'&&s?select('season','Event',seasons.map(x=>({value:x.season,label:fmtSeason(x.season)+' · '+status(x)})),s.season,{hideLabel:true}):'')+(s?exportButtons():'')+'</div></div>'+eventNav('games',tab)+'<div data-cg-body></div>';
    if(!s){root.querySelector('[data-cg-body]').innerHTML=card('Keine Clanspiele erfasst','','<p class="note">'+(store.dataAvailability?.games===false?'Daten derzeit nicht verfügbar.':'Das Event erscheint nach der ersten erfassten Punkteänderung.')+'</p>');return;}
    bindSelect(root,'season',v=>{location.hash='#/games/'+v;});
    const sheet=tab==='history'?historyView(root,seasons):tab==='players'?playersView(root,seasons,player):current(root,s);
    if(sheet)bindExports(root,{xlsx:()=>exportExcel('Clanspiele',[sheet]),pdf:()=>exportPdf('Clanspiele',sheet.name,[{title:sheet.name,header:sheet.header,body:sheet.body}],{charts:[root.querySelector('[data-cg-chart]')].filter(Boolean)})});
}
