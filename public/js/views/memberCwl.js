import {resolveCwlRound} from '../cwl-round-data.js';
import {matchupMetricsHtml,compactMatchupHtml} from './matchupMetrics.js';
import {cwlReleaseConfirmed} from '../cwl-tactics.js';
import {forecastOpponent,memberTh} from '../cwl-planner.js';
import {memberOdds,prewarMemberOdds} from '../predict.js';
import {targetDifficulty} from './warPlanCard.js';
import {openLiveOpponent} from './liveOpponent.js';
import {roundComparison} from './cwlLineups.js';
import {esc,thImg,num,chance,assetUrl} from '../util.js';
// Confirmed map positions take precedence. Estimated rosters are not assignments.
export function memberCwlComparison({season,clan,war,opponent,lineup,roster,round,tag,tactic=null,oddsFor=memberOdds,withPersonal=false,compactPersonal=false,roundData=null}){
    const size=roundData?.size||war?.teamSize||season.wars.find(w=>w.ours&&[15,30].includes(w.teamSize))?.teamSize||([15,30].includes(lineup?.length)?lineup.length:null);
    const known=roundData?roundData.enemySource==='actual':Array.isArray(war?.opponent?.members)&&war.opponent.members.length===size&&size>0;
    const ownKnown=roundData?roundData.ownSource==='actual':Array.isArray(war?.clan?.members)&&war.clan.members.length===size&&size>0&&(war.state!=='preparation'||!lineup?.length||war.clan.members.every(m=>lineup.includes(m.tag)));
    const position=(m,i)=>({...m,townhallLevel:memberTh(m),mapPosition:m.mapPosition??i+1});
    const own=roundData?roundData.own.map(position):ownKnown?war.clan.members.map(position):((lineup||[]).map(t=>roster.get(t)||{tag:t,name:t}).sort((a,b)=>(memberTh(b)||0)-(memberTh(a)||0)).map(position));
    const group=season.group?.clans?.find(c=>c.tag===opponent?.tag);
    const enemy=roundData?roundData.enemy.map(position):known?war.opponent.members.map(position):group&&size?forecastOpponent(group,season.wars,size,round).sort((a,b)=>b.th-a.th).map(position):[];
    const confirmedComparison=known&&ownKnown?roundComparison({fixed:true,war},[],size):null;
    const comparisonSlots=roundData?.comparison??confirmedComparison??roundComparison({fixed:ownKnown,war,scenarios:enemy.length?[{tag:opponent?.tag,players:enemy}]:[]},own,size||Math.max(own.length,enemy.length));
    const a=new Map(comparisonSlots.rows.filter(r=>r.ours).map(r=>[r.position,{...r.ours,townhallLevel:memberTh(r.ours)}]));
    const b=new Map(comparisonSlots.rows.filter(r=>r.enemy).map(r=>[r.position,{...r.enemy,townhallLevel:memberTh(r.enemy)}]));
    const slot=(map,p)=>[...map].find(([,m])=>m.tag===p?.tag)?.[0];
    let odds=null;
    if(own.length&&enemy.length)try{
        odds=oddsFor(known&&ownKnown?war:{id:'member-cwl-'+season.season+'-'+round,startTime:new Date().toISOString().replace(/[-:]/g,''),state:'future',kind:'cwl',clan:{tag:clan.tag,members:own},opponent:{tag:opponent?.tag,members:enemy}});
    }catch{}
    const player=(p,isEnemy,attacker=null)=>p?'<div class="member-cwl-player"><img class="th-sm" src="'+thImg(p.townhallLevel)+'" alt=""><div><strong>'+esc(p.name||p.tag)+(p.tag===tag?' · Du':'')+'</strong><p class="note">RH '+esc(p.townhallLevel??'—')+(' · #'+esc(slot(isEnemy?b:a,p)??'—'))+'</p></div>'+(isEnemy&&known?'<button type="button" class="btn btn-sm" data-cwl-enemy="'+esc(p.tag)+'" data-cwl-war="'+esc(war.id)+'" data-cwl-attacker="'+esc(attacker||a.get(slot(b,p))?.tag||'')+'">Profil</button>':'')+'</div>':'<span class="note">—</span>';
    const personal=[...a.values()].find(p=>p.tag===tag);
    const attack=personal?.attacks?.[0];
    const assigned=p=>tactic?.opponentTag===opponent?.tag?enemy.find(e=>e.tag===tactic.targets?.[p?.tag]):null;
    const plannedTarget=(p,pos)=>tactic&&tactic.opponentTag===opponent?.tag?(tactic.strategy==='free'?null:assigned(p)||(tactic.strategy==='mirror'?b.get(pos):null)):b.get(pos);
    const target=attack?enemy.find(e=>e.tag===attack.defenderTag):plannedTarget(personal,slot(a,personal));
    const fit=personal&&target&&Number.isFinite(personal.townhallLevel)&&Number.isFinite(target.townhallLevel)?targetDifficulty(personal,target,attack&&war?.startTime?prewarMemberOdds(war):odds):null;
    const label=attack?'Tatsächlicher Angriff':tactic?.confirmed&&known&&ownKnown&&assigned(personal)?'Bestätigtes Angriffsziel':known&&ownKnown?(confirmedComparison?.compacted?'Aufstellungsreihenfolge · Vorschlag':'Spiegelgegner · Vorschlag'):'Voraussichtlicher Gegner';
    const personalHtml=personal&&target&&compactPersonal?compactMatchupHtml({own:personal,enemy:target,fit,war,opponentTag:opponent?.tag,ownPosition:slot(a,personal),enemyPosition:slot(b,target),label,attack,profileAttributes:known?'data-cwl-enemy="'+esc(target.tag)+'" data-cwl-war="'+esc(war.id)+'" data-cwl-attacker="'+esc(personal.tag)+'"':''}):personal&&target?'<section class="member-cwl-match member-cwl-personal is-own"><div class="member-cwl-match-head"><strong>#'+(slot(a,personal)??'—')+'</strong>'+(fit?'<span class="badge '+fit.tone+'">'+esc(fit.label)+'</span>':'')+'</div><p class="note">'+(attack?'Tatsächlicher Angriff':tactic?.confirmed&&known&&ownKnown&&assigned(personal)?'Bestätigtes Angriffsziel':known&&ownKnown?(confirmedComparison?.compacted?'Vergleich nach Aufstellungsreihenfolge · Vorschlag':'Spiegelgegner · Vorschlag'):'Voraussichtlicher Gegner · Vorschlag')+'</p><div class="member-cwl-match-players"><div><p class="note">Meine Position #'+(slot(a,personal)??'—')+'</p>'+player(personal,false)+'</div><div><p class="note">Gegner #'+(slot(b,target)??'—')+'</p>'+player(target,true,personal.tag)+'</div></div>'+matchupMetricsHtml({own:personal,enemy:target,fit,war,opponentTag:opponent?.tag,attack})+'</section>':'';
    const compareRows=[...new Set([...a.keys(),...b.keys()])].sort((x,y)=>(a.get(y)?.townhallLevel??b.get(y)?.townhallLevel??0)-(a.get(x)?.townhallLevel??b.get(x)?.townhallLevel??0)||x-y);
    const comparison='<div class="member-lineup-summary"><div><span class="note">Eigener Kader</span><strong>'+own.length+' / '+(size??'—')+'</strong></div><div><span class="note">Gegnerkader</span><strong>'+enemy.length+' / '+(size??'—')+'</strong></div><div><span class="note">Status</span><strong>'+(known&&ownKnown?'Bestätigt':'Vorläufig')+'</strong></div></div><p class="note">'+(ownKnown?'Bestätigte eigene Aufstellung':roundData?.ownSource==='forecast'?'Prognostizierte eigene Aufstellung':roundData?.ownSource==='partial'?'Eigene Aufstellung teilweise erfasst':own.length?'Freigegebene eigene Aufstellung':'Eigene Aufstellung noch nicht freigegeben')+' · '+(known?'Bestätigter Gegnerkader':roundData?.enemySource==='partial'?'Gegnerkader teilweise erfasst':enemy.length?'Prognostizierter Gegnerkader':'Gegnerkader noch nicht verfügbar')+'</p><p class="note">'+(tactic?'Freigegebene Strategie · '+(tactic.confirmed&&known&&ownKnown?'Zielzuweisung':'vorläufig, keine feste Angriffszuweisung'):(confirmedComparison?.compacted?'Vergleich nach Aufstellungsreihenfolge, keine feste Angriffszuweisung.':'Chancen gegen den jeweiligen Spiegelgegner, keine feste Angriffszuweisung.'))+'</p><div class="member-cwl-comparison">'+compareRows.map(pos=>{
        const m=a.get(pos),hit=m?.attacks?.[0],e=hit?enemy.find(e=>e.tag===hit.defenderTag):plannedTarget(m,pos),f=m&&e&&Number.isFinite(m.townhallLevel)&&Number.isFinite(e.townhallLevel)?targetDifficulty(m,e,odds):null;
        return '<article class="member-cwl-match'+(m?.tag===tag?' is-own':'')+'"><div class="member-cwl-match-head"><strong>#'+pos+'</strong>'+(f?'<span class="badge '+f.tone+'">'+esc(f.label)+'</span>':'')+'</div><div class="member-cwl-match-players"><div><p class="note">Unser Clan</p>'+player(m,false)+'</div><div><p class="note">Gegner</p>'+player(e,true)+'</div></div>'+(hit?'<div class="member-lineup-fit"><span><small class="note">Tatsächlicher Angriff</small><strong>'+num(hit.stars)+' ★</strong></span><span><small class="note">Zerstörung</small><strong>'+num(hit.destructionPercentage,1)+'%</strong></span></div>':f?.pct!=null?'<div class="member-lineup-fit"><span><small class="note">3★-Chance</small><strong>'+f.pct+'%</strong></span><div class="overview-meter"><i style="width:'+f.pct+'%"></i></div><span><small class="note">Erwartet</small><strong>'+num(f.mu,2)+' ★</strong></span></div>':'<p class="note">Keine individuelle Prognose verfügbar</p>')+'</article>';
    }).join('')+'</div>';
    return withPersonal?{personal:personalHtml,comparison}:comparison;
}
export function memberCwlHtml(season,clan,session,published,forecast,selectedRound=null){
    const tag=session.tag, roster=new Map([...(clan.memberList||[]),...(season.group?.clans?.find(c=>c.tag===clan.tag)?.members||[])].map(m=>[m.tag,m]));
    const wars=season.wars.filter(w=>w.ours);
    return '<section class="card"><div class="card-head"><div><h2 class="card-title">Meine CWL-Aufstellung</h2><p class="card-sub">Freigegebene Planung ist bis zum Kampftag vorläufig. Danach zählt die Spielaufstellung.</p></div></div><div class="member-live-tasks">'+Array.from({length:season.group?.rounds?.length||7},(_,i)=>{
        const round=i+1;if(selectedRound!=null&&round!==selectedRound)return '';const w=wars.find(x=>x.round===round),actual=w?.clan?.members,confirmed=Array.isArray(actual)&&actual.length===w.teamSize&&w.state!=='notInWar';
        const scheduled=season.group?.schedule?.find(m=>m.round===round&&[m.clanTag,m.opponentTag].includes(clan.tag));
        const f=forecast?.rounds?.find(r=>r.round===round);
        const opponentTag=scheduled?(scheduled.clanTag===clan.tag?scheduled.opponentTag:scheduled.clanTag):f?.opponents?.length===1?f.opponents[0].tag:null;
        const forecastTag=published?.tactics?.[round]?.opponentTag;
        const opponent=w?.opponent?.tag?w.opponent:season.group?.clans?.find(c=>c.tag===(scheduled?opponentTag:forecastTag||opponentTag));
        const ended=w?.state==='warEnded'||season.state==='ended';
        const prediction=ended?(w?.state==='warEnded'?'<span class="note">Ergebnis: '+num(w.clan.stars)+' – '+num(w.opponent.stars)+' ★</span>':''):(f?.available&&!f.observed?'<span class="note">Prognose: <b>'+num(f.us.mean,1)+' – '+num(f.them.mean,1)+' ★</b> · '+esc(chance(f.pWin))+' Siegchance</span>':'<span class="note">'+(forecast===undefined?'Prognose wird berechnet …':'Prognose nicht verfügbar')+'</span>');
        const data=resolveCwlRound({season,clan,round,published,forecast});
        const planned=published?.lineups?.[round];
        const lineup=data.size?data.lineup:confirmed&&w.state!=='preparation'?actual.map(m=>m.tag):planned?.length?planned:confirmed?actual.map(m=>m.tag):null;
        const selected=lineup?.includes(tag),own=confirmed?actual.find(m=>m.tag===tag):null;
        const prepNote=w?.state==='preparation'&&planned?.length&&planned.includes(tag)!==!!own?'<p class="note">Freigegebene Planung weicht von der aktuellen Spielaufstellung ab.</p>':'';
        const status=data.ownSource==='forecast'?(selected?'Voraussichtlich aufgestellt':'Voraussichtlich nicht aufgestellt'):data.size&&lineup?.length!==data.size&&!selected?'Aufstellung offen':!lineup?.length?'Keine Aufstellung veröffentlicht':selected?(confirmed&&w.state!=='preparation'?(own?.attacks?.length?'Angriff erledigt':w.state==='warEnded'?'Kein Angriff erfasst':'Aufgestellt'):'Eingeplant · vorläufig'):'Nicht aufgestellt';
        const releasedLineup=published?.lineups?.[round]||[];
        const validRelease=!confirmed||releasedLineup.length===actual.length&&actual.every(p=>releasedLineup.includes(p.tag));
        const releasedTactic=(validRelease||w?.state==='preparation'&&releasedLineup.length===w.teamSize)?published?.tactics?.[round]:null;
        const tactic=releasedTactic?{...releasedTactic,confirmed:cwlReleaseConfirmed(w,published)}:null,targetTag=tactic?.opponentTag===opponent?.tag?tactic?.targets?.[tag]:null;
        const target=(w?.opponent?.members||opponent?.members||[]).find(m=>m.tag===targetTag);
        const planConfirmed=cwlReleaseConfirmed(w,published);
        const opponentConfirmed=!!(w?.opponent?.tag&&w.teamSize>0&&w.opponent.members?.length===w.teamSize);
        const assignment=selected&&!ended&&!own?.attacks?.length&&tactic?'<div class="member-cwl-personal"><strong>'+ (planConfirmed?'Bestätigter Gegner':'Voraussichtlicher Gegner')+'</strong>'+ (tactic.strategy==='free'?'<p class="note">Freie Zielwahl</p>':target?'<div class="row"><img class="th-sm" src="'+thImg(memberTh(target))+'" alt=""><div><strong>'+esc(target.name||target.tag)+'</strong><p class="note">RH '+esc(memberTh(target))+' · '+(planConfirmed?(tactic.binding?'Verbindlich':'Empfehlung'):'Vorläufige Empfehlung')+'</p></div></div>':'<p class="note">'+(tactic.strategy==='mirror'?'Spiegelangriff · Position '+(lineup.indexOf(tag)+1):tactic.strategy==='max'?'Maximale Sterneausbeute · Ziel folgt nach Gegnerabgleich':'Manuelle Zielzuweisung · Ziel folgt')+' · Vorläufig</p>')+'</div>':'';
        const releaseText=ended?'': '<p class="note" data-release-summary>Aufstellung: '+(planned?.length?(confirmed&&w.state!=='preparation'?'freigegeben':'vorläufig freigegeben'):'offen')+' · Angriffsplan: '+(tactic?(planConfirmed?'bestätigt':'vorläufig freigegeben'):'offen')+'</p>';
        const cards=memberCwlComparison({season,clan,war:w,opponent:data.opponent||opponent,lineup,roster,round,tag,tactic:data.size?data.tactic:tactic,roundData:data.size?data:null,withPersonal:true,compactPersonal:true});
        return '<article class="card member-cwl-round"><div class="member-cwl-round-head"><div class="row">'+(opponent?.badgeUrls?.small?'<img class="th-sm" src="'+esc(assetUrl(opponent.badgeUrls.small))+'" alt="">':'')+'<div><strong>Runde '+round+' · '+esc(opponent?.name||'Gegner noch nicht bekannt')+'</strong><p class="note">'+(opponentConfirmed?'Bestätigter Gegnerclan':opponent?'Voraussichtlicher Gegnerclan':'Gegnerclan noch unbekannt')+'</p></div></div><span class="badge '+(selected?'win':'')+'">'+status+'</span></div>'+releaseText+ (selectedRound==null?'<div class="member-cwl-forecast">'+prediction+'</div>':'')+prepNote + (selected&&!cards.personal?'<div class="member-own-position"><span class="note">Meine Aufstellung</span><strong>#'+esc(w?.state!=='preparation'&&own?own.mapPosition??lineup.indexOf(tag)+1:lineup.indexOf(tag)+1)+' · '+esc((roster.get(tag)||own)?.name||tag)+'</strong><span class="badge '+(confirmed&&w.state!=='preparation'?'win':'prep')+'">'+(confirmed&&w.state!=='preparation'?'Bestätigt':'Vorläufig')+'</span></div>':'')+(cards.personal||assignment)+'<details><summary>Aufstellungen und Angriffschancen ansehen</summary>'+cards.comparison+(w?'<a class="btn" href="#/wars/'+encodeURIComponent(w.id)+'">Krieg ansehen</a>':'')+'</details></article>';
    }).join('')+'</div></section>';
}
export function mountMemberCwl(root,season,clan,session){
    let releaseState="loading",published=null,forecast,selectedRound=null;
    const draw=()=>{
        if(!root.isConnected)return;
        const open=[...root.querySelectorAll('details')].map(e=>e.open);
        root.innerHTML=memberCwlHtml(season,clan,session,published,forecast,selectedRound);
        if(releaseState!=="ready"){
            const hint=document.createElement("p");
            hint.className="note";
            hint.textContent=releaseState==="loading"?"Freigaben werden geladen …":"Freigaben konnten nicht geladen werden.";
            root.prepend(hint);
            root.querySelectorAll("[data-release-summary]").forEach(el=>el.remove());
            for(const badge of root.querySelectorAll(".member-cwl-round-head .badge"))if(badge.textContent==="Keine Aufstellung veröffentlicht")badge.textContent="Freigabestand offen";
        }
        root.querySelectorAll('details').forEach((e,i)=>{e.open=!!open[i];});
    };
    draw();
    bindCwlOpponentProfiles(root,season);
    fetch('api/cwl-published/'+encodeURIComponent(season.season),{cache:'no-store'}).then(r=>{if(!r.ok)throw Error();return r.json();}).then(d=>{published=d.published;releaseState='ready';draw();}).catch(()=>{releaseState='error';draw();});
    const update=sim=>{forecast=sim;draw();};update.selectRound=round=>{selectedRound=round;draw();};return update;
}

export function bindCwlOpponentProfiles(root,season){
    root.addEventListener('click',event=>{
        const b=event.target.closest('[data-cwl-enemy]');
        if(!b)return;
        const war=season.wars.find(w=>w.id===b.dataset.cwlWar),e=war?.opponent?.members?.find(m=>m.tag===b.dataset.cwlEnemy),m=war?.clan?.members?.find(m=>m.tag===b.dataset.cwlAttacker);
        if(e){let odds=null;try{odds=memberOdds(war);}catch{}openLiveOpponent(war,e.tag,m?targetDifficulty(m,e,odds):null);}
    });
}
