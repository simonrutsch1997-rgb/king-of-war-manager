import {effectivePlan} from '../warPlan.js';
import {targetSummaryHtml,targetDifficulty,personalSlotsHtml} from './warPlanCard.js';
import {openLiveOpponent} from './liveOpponent.js';
import {trackedPerformance} from '../scouting.js';
import {attackStatistics} from '../combat-statistics.js';
import {memberOdds} from '../predict.js';
import {store} from '../store.js';
import {memberLiveTasks,memberCombatPeriods} from '../member-live-dashboard.js';
import {leagueDisplay} from '../league-display.js';
import {esc,num,countdown,thImg,warPhase} from '../util.js';
import {kpi} from '../ui.js';
import {recordedCombat} from '../clan-benchmark.js';
import {chart,lineConfig,cssVar} from '../charts.js';
import {time} from '../overview-management.js';
import {fmtDay} from '../util.js';
const profile=tag=>'#/members/'+encodeURIComponent(tag.replace(/^#/,''));
const value=(n,d=0,suffix='')=>n==null?'—':num(n,d)+suffix;
const deadline=t=>Number.isFinite(t)?'<span class="note">Noch <span data-countdown="'+t+'">'+countdown(t)+'</span></span>':'';
export function taskHtml(t,{odds=null,member=null}={}){
    const war=['CW','CWL'].includes(t.type);
    const title=war?t.type+(t.round?' · R'+t.round:'')+' · '+esc(t.opponent||'Gegner'):t.type==='raid'?'Überfallwochenende':'Clanspiele';
    const desc=war?t.selected===false?'Nicht aufgestellt':t.selected==null?'Aufstellung offen':t.phase==='preparation'?'Vorbereitung':t.remaining==null?'Angriffe unbekannt':t.remaining===0?'Erledigt':t.remaining+' offen':t.type==='raid'?t.remaining==null?'Noch keine Angriffsdaten':t.remaining===0?'Erledigt':t.remaining+' offen':t.points==null?'Fortschritt unbekannt':num(t.points)+' / 4.000';
    const tone=t.selected===false||t.selected==null||t.remaining==null?'draw':t.remaining===0?'win':'warn';
    const preview=t.phase==='preparation';
    const targets=t.targets?.length?t.targets:t.remaining===0?t.actualTargets:[];
    const label=t.remaining===0?'Angegriffener Gegner':t.suggested?'Voraussichtlicher Gegner':t.cwlBinding?'Bestätigter Gegner · verbindlich':t.planKnown?(t.type==='CWL'?'Bestätigter Gegner · Empfehlung':'Angriffsziel'):'Voraussichtlicher Gegner';
    const targetHtml=war&&t.selected===true?(targets?.length?'<div class="dashboard-task-targets"><span class="note">'+label+'</span>'+targets.map(e=>{
        const th=e.townhallLevel??e.townHallLevel??e.th,own=t.own||member,ownTH=own?.townhallLevel??own?.townHallLevel??own?.th;
        const normalOwn=own?{...own,townhallLevel:ownTH,mapPosition:t.position}:null;
        const normalEnemy={...e,townhallLevel:th};
        const fit=normalOwn&&Number.isFinite(ownTH)&&Number.isFinite(th)?targetDifficulty(normalOwn,normalEnemy,odds):null;
        const current=attackStatistics((e.attacks||[]).map(a=>({...a,destruction:a.destructionPercentage})));
        const history=t.war?trackedPerformance([...new Map([...(store.wars||[]),...(store.cwl||[]).flatMap(s=>s.wars||[])].filter(w=>w.id!==t.id).map(w=>[w.id,w])).values()],t.war.opponent?.tag).get(e.tag):null;
        const stats=history?.used?history:current;
        const profile=(store.matchupProfiles||[]).filter(p=>p.tag===e.tag&&p.th===th&&Number.isFinite(p.score)&&Date.now()-Date.parse(p.at)>=0&&Date.now()-Date.parse(p.at)<=6*86400000).sort((a,b)=>Date.parse(b.at)-Date.parse(a.at))[0];
        return `<div class="dashboard-target-matchup ${preview?'is-preview':''}">${!preview&&normalOwn?`<div class="dashboard-task-versus"><div class="dashboard-task-own">${ownTH?'<img src="'+thImg(ownTH)+'" alt="">':''}<div><strong>${esc(own.name||member?.name||'Ich')}</strong><small>#${t.position??'—'} · RH ${ownTH??'—'}</small></div></div><span class="note">VS</span>`:''}<div class="dashboard-task-opponent">${th?'<img src="'+thImg(th)+'" alt="">':''}<div><strong>#${e.mapPosition??'—'} · ${esc(e.name||e.tag)}</strong><small>RH ${th??'—'}${Number.isFinite(ownTH)&&Number.isFinite(th)?' · '+(th===ownTH?'Gleiches RH':(th-ownTH>0?'+':'')+(th-ownTH)+' RH'):''}</small></div>${fit?'<span class="badge '+fit.tone+'">'+esc(fit.label)+'</span>':''}</div>${!preview&&normalOwn?'</div>':''}${preview?'':`<div class="dashboard-target-metrics"><div><span class="note">3★-Chance</span><strong>${fit?.pct==null?'—':fit.pct+'%'}</strong></div><div><span class="note">Erwartet</span><strong>${fit?.mu==null?'—':num(fit.mu,2)+' ★'}</strong></div><div><span class="note">Offensive</span><strong>${profile?num(profile.score,1)+'%':'—'}</strong></div><div><span class="note">Gegner Ø ★</span><strong>${stats.used?num(stats.avgStars,2):'—'}</strong></div></div>${stats.used?'<p class="note">'+stats.used+' gegnerische Angriffe · '+(history?.used?'Historie':'dieser Krieg')+'</p>':''}${t.war?.opponent?.members?.some(m=>m.tag===e.tag)?'<button type="button" class="btn btn-sm" data-dashboard-enemy="'+esc(e.tag)+'" data-dashboard-enemy-war="'+esc(t.id)+'">Gegnerprofil</button>':''}`}</div>`;
    }).join('')+'</div>':'<p class="note">'+(t.remaining===0?'Alle Angriffe erledigt':t.planKnown?'Freie Zielwahl / kein festes Ziel':'Gegner noch nicht zugeordnet')+'</p>'):'';
    return `<article class="dashboard-personal-task ${war&&t.phase==='inWar'?'is-battle':''}"><div class="dashboard-task-head"><strong>${title}</strong><span class="badge ${tone}">${desc}</span></div>${war&&t.selected===true?`<div class="dashboard-task-position"><span class="note">Meine Position</span><strong>#${t.position??'—'}</strong></div>`:''}${targetHtml}<div class="dashboard-task-footer">${deadline(t.end)}${war?`<button type="button" class="btn btn-sm" data-dashboard-task-war="${esc(t.id)}" ${t.round?'data-dashboard-task-round="'+t.round+'"':''}>Krieg ansehen</button>`:''}</div></article>`;
}
export function memberTasksHtml(member,now=Date.now(),{compact=false}={}){
    if(!member)return '';
    const tasks=memberLiveTasks({tag:member.tag,clanTag:store.clan.tag,wars:store.wars,seasons:store.cwl,raids:store.raids,games:store.games,plans:store.warPlans.plans,cwlPublished:store.warPlans.cwlPublished,plansState:store.warPlansState,now}).filter(t=>t.type!=='CWL'||t.selected===true);
    const incomplete=['wars','raids','games'].some(k=>store.dataAvailability[k]===false);
    return `<section class="card member-live-card">${compact?'':`<div class="card-head"><div><p class="note">MEIN DASHBOARD</p><h2 class="card-title">Hallo, ${esc(member.name)}</h2><p class="card-sub">RH ${value(member.townHallLevel)} · ${leagueDisplay(member.leagueTier||member.league,'player',22)}</p></div><a class="btn" href="${profile(member.tag)}">Mein Profil</a></div>`}<div class="card-head"><h3 class="card-title">Meine Aufgaben</h3><span class="badge warn">${tasks.filter(t=>t.remaining>0).length} offen</span></div><div class="dashboard-personal-tasks">${tasks.length?tasks.map(t=>taskHtml(t,{odds:t.war?oddsFor(t.war):null,member})).join(''):'<p class="note">'+(incomplete?'Eventdaten teilweise nicht verfügbar.':'Aktuell keine laufenden Clan-Events erfasst.')+'</p>'}</div>${incomplete?'<p class="note">Einige Eventdaten sind nicht verfügbar.</p>':''}</section>`;
}
export function memberPerformanceHtml(member,now=Date.now()){
    if(!member)return '';
    const periods=memberCombatPeriods({tag:member.tag,clanTag:store.clan.tag,wars:store.wars,archiveWars:store.session?.tag===member.tag?(store.personalCombatWars??store.archiveWars):store.archiveWars,now});
    const trend=(a,b)=>a.stars!=null&&b.stars!=null?(a.stars-b.stars>=0?'+':'')+num(a.stars-b.stars,2)+' ★ · vorher '+num(b.stars,2):'Kein Vergleich';
    return `<section class="card" data-personal-performance><div class="card-head"><div><h2 class="card-title">Meine Kampfleistung</h2><p class="card-sub">${esc(store.clan.name)} · letzte 90 Tage und vorherige 90 Tage</p></div><a class="btn" href="${profile(member.tag)}">Statistiken</a></div><div class="member-live-performance">${periods.map(({kind,current:a,previous:b})=>`<div class="dashboard-personal-performance"><h3 class="card-title">${kind.toUpperCase()}</h3><div class="dashboard-personal-metrics">${kpi('Angriffe',a.attacks===0?'—':value(a.attacks))}${kpi('Ø Sterne',value(a.stars,2,' ★'),trend(a,b),a.stars!=null&&b.stars!=null?(a.stars>b.stars?'up':a.stars<b.stars?'down':''):'')}${kpi('Ø Zerstörung',value(a.dest,1,'%'))}${kpi('Dreierquote',value(a.triples,1,'%'))}</div></div>`).join('')}</div><div class="seg dashboard-performance-tabs"><button type="button" data-personal-kind="cw" aria-pressed="true">CW</button><button type="button" data-personal-kind="cwl" aria-pressed="false">CWL</button></div><div class="chart-box overview-trend-chart"><canvas aria-label="Eigene Sterne und Clanmittel im Zeitverlauf"></canvas></div><div class="legend"><span><i style="background:var(--series-1)"></i>Eigene Leistung</span><span><i style="background:var(--series-3)"></i>Clanmittel</span></div><p class="note">Nur bestätigte Angriffe aus gespeicherten Kriegen und Spielerarchiv. Fehlende Daten werden nicht als schlechte Leistung bewertet.</p></section>`;
}

export function dashboardTargetsHtml(tasks,wars,tag,oddsFor=()=>null){
    const cards=tasks.filter(t=>['CW','CWL'].includes(t.type)).map(t=>{
        const war=wars.find(w=>w.id===t.id),own=war?.clan?.members?.find(m=>m.tag===tag);
        if(!own&&t.selected===true)return '<div class="member-own-position"><strong>'+esc(t.type)+' · '+esc(t.opponent||'Gegner')+'</strong><span class="badge prep">Vorläufig eingeplant</span></div>';
        if(!own)return '<div class="member-own-position"><strong>'+esc(t.type)+' · '+esc(t.opponent||'Gegner')+'</strong><span class="badge">'+(t.selected===false?'Nicht aufgestellt':'Aufstellung noch nicht bestätigt')+'</span></div>';
        const saved=store.warPlans.plans[war.id];const html=t.planKnown&&saved?.slots&&!saved.frozen?personalSlotsHtml(war,own,effectivePlan(saved),oddsFor(war)):targetSummaryHtml(war,own,t.targets.map(m=>m.tag),oddsFor(war));
        return `<div data-target-war="${esc(war.id)}"><p class="note">${esc(t.type)} · ${esc(t.opponent||'Gegner')}${t.suggested?' · Voraussichtlicher Gegner (keine verbindliche Zuweisung)':t.type==='CWL'&&t.targets?.length?(t.cwlBinding?' · Bestätigter Gegner · verbindlich':' · Bestätigter Gegner · Empfehlung'):''}</p>${'<div class="member-own-position"><div class="row"><img class="th-sm" src="'+thImg(own.townhallLevel)+'" alt=""><div><span class="note">Meine Aufstellung</span><strong>#'+esc(own.mapPosition??'—')+' · '+esc(own.name)+'</strong></div></div><span class="badge '+(t.phase==='preparation'?'prep':'win')+'">'+(t.phase==='preparation'?'Vorläufig':'Bestätigt')+'</span></div>'}${html||'<p class="note">'+(t.remaining===0?'Alle Angriffe erledigt':t.planKnown?'Freie Zielwahl / kein festes Ziel':'Noch kein bestätigtes Angriffsziel')+'</p>'}</div>`;
    }).filter(Boolean);
    return cards.length?'<section class="card stack member-dashboard-targets"><h2 class="card-title">Meine Angriffsziele</h2>'+cards.join('')+'</section>':'';
}
export function personalWarHtml(war,member,now=Date.now()){if(!member||!['preparation','inWar'].includes(warPhase(war,now)))return '';return memberTargetsHtml(member,now,war.id);}
const oddsFor=war=>{try{return memberOdds(war);}catch{return null;}};
export function memberTargetsHtml(member,now=Date.now(),warId=null){
    if(!member)return '';
    const tasks=memberLiveTasks({tag:member.tag,clanTag:store.clan.tag,wars:store.wars,seasons:store.cwl,plans:store.warPlans.plans,cwlPublished:store.warPlans.cwlPublished,plansState:store.warPlansState,now});
    return dashboardTargetsHtml(warId==null?tasks:tasks.filter(t=>t.id===warId),store.wars,member.tag,oddsFor);
}
export function mountMemberTargets(root){
    for(const box of root.querySelectorAll('.member-dashboard-targets'))box.addEventListener('click',event=>{
        const b=event.target.closest('[data-live-opponent]');
        if(!b)return;
        const war=store.wars.find(w=>w.id===b.closest('[data-target-war]')?.dataset.targetWar);
        const enemy=war?.opponent?.members?.find(m=>m.tag===b.dataset.liveOpponent);
        const own=war?.clan?.members?.find(m=>m.tag===b.dataset.attacker);
        if(enemy&&own)openLiveOpponent(war,enemy.tag,targetDifficulty(own,enemy,oddsFor(war)));
    });
}

export function mountPersonalPerformance(root,member,now=Date.now()){
    const section=root.querySelector('[data-personal-performance]');if(!section||!member)return;
    const tag=store.clan.tag,DAY=86400000,end=Math.floor(now/DAY)*DAY+DAY,start=end-90*DAY;
    const wars=[...new Map([...store.cwl.flatMap(s=>s.wars||[]),...store.wars].filter(w=>w.clan?.tag===tag).map(w=>[w.id,w])).values()];
    const ownWars=wars.map(w=>({...w,clan:{...w.clan,members:w.clan.members?.filter(m=>m.tag===member.tag)}}));
    const ownArchive=(store.session?.tag===member.tag?(store.personalCombatWars??store.archiveWars):store.archiveWars||[]).filter(w=>w.tag===member.tag);
    const draw=kind=>{
        const labels=[],own=[],clan=[];
        for(let from=start;from<end;from+=7*DAY){const to=Math.min(end,from+7*DAY),within=(w,key)=>time(w[key])>=from&&time(w[key])<to;
            labels.push(fmtDay(new Date(from)));
            own.push(recordedCombat(ownWars.filter(w=>within(w,'endTime')),tag,kind,ownArchive.filter(w=>within(w,'date')),now).stars);
            clan.push(recordedCombat(wars.filter(w=>within(w,'endTime')),tag,kind,(store.archiveWars||[]).filter(w=>within(w,'date')),now).stars);
        }
        const cfg=lineConfig(labels,own,{label:'Eigene Leistung',yMin:0,yMax:3,yFormat:v=>v+' ★'});
        const a=cfg.data.datasets[0],color=cssVar('--series-3');a.spanGaps=false;a.pointRadius=3;
        cfg.data.datasets.push({...a,label:'Clanmittel',data:clan,borderColor:color,pointBackgroundColor:color,backgroundColor:color+'22',fill:false});
        chart(section.querySelector('canvas'),cfg);
    };
    section.querySelectorAll('[data-personal-kind]').forEach(b=>b.addEventListener('click',()=>{section.querySelectorAll('[data-personal-kind]').forEach(x=>x.setAttribute('aria-pressed',String(x===b)));draw(b.dataset.personalKind);}));
    draw('cw');
}
