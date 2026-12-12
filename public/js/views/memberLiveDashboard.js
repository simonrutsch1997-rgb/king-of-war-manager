import {targetChangeScope} from '../member-target-notifications.js';
import {cwlPersonalLineupStatus,warPhaseStatusBadge} from './warStatus.js';
import {uiText} from '../i18n.js';
import {viewState} from '../navigation-state.js';
import {cwlRoundOdds} from './cwlMatchupList.js';
import {compactMatchupHtml,dashboardPersonalMatchupHtml} from './matchupMetrics.js';
import {effectivePlan} from '../warPlan.js';
import {targetSummaryHtml,targetDifficulty,personalSlotsHtml} from './warPlanCard.js';
import {openLiveOpponent} from './liveOpponent.js';
import {trackedPerformance} from '../scouting.js';
import {attackStatistics} from '../combat-statistics.js';
import {memberOdds,prewarMemberOdds} from '../predict.js';
import {store} from '../store.js';
import {memberLiveTasks,memberCombatPeriods,visibleMemberTasks,memberTaskStatus,openMemberTaskCount} from '../member-live-dashboard.js';
import {leagueDisplay} from '../league-display.js';
import {esc,num,countdown,thImg,warPhase,prefs} from '../util.js';
import {kpi} from '../ui.js';
import {recordedCombat} from '../clan-benchmark.js';
import {chart,lineConfig,cssVar} from '../charts.js';
import {time,notificationSources} from '../overview-management.js';
import {fmtDay} from '../util.js';
const profile=tag=>'#/members/'+encodeURIComponent(tag.replace(/^#/,''));
const value=(n,d=0,suffix='')=>n==null?'—':num(n,d)+suffix;
const deadline=t=>Number.isFinite(t)?("<span class=\"note\">"+uiText("Noch")+" <span data-countdown=\"")+t+'">'+countdown(t)+'</span></span>':'';
// Each CW attack is a separate task; the underlying war and confirmed attack
// count are unchanged. Dismiss only a suggested target, not the attack itself.
export function splitMemberTasks(tasks){
    return tasks.flatMap(t=>t.type==='CW'&&Number.isInteger(t.remaining)&&t.remaining>0&&Number.isInteger(t.limit)?
        Array.from({length:t.remaining},(_,i)=>{
            const n=(t.used??t.limit-t.remaining)+i+1,slot=t.targetSlots?.find(s=>s.slot===n)||{slot:n,tag:null,unknown:true};
            return {...t,taskSlot:slot,remaining:1,targetSlots:[slot],targets:(t.targets||[]).filter(e=>e.tag===slot.tag)};
        }):[t]);
}
export function cwSuggestionKey(t){
    return t.type==='CW'&&t.taskSlot?.tag&&t.taskSlot.suggested&&!t.taskSlot.assigned&&!t.taskSlot.confirmed?
        JSON.stringify([t.id,t.taskSlot.slot]):null;
}
const dismissalPref=member=>'cw-suggestion-dismissals:'+member.tag;
export function visibleTaskCards(tasks,dismissals={}){
    return tasks.filter(t=>{const k=cwSuggestionKey(t);return !k||dismissals[k]!==t.taskSlot.tag;});
}
export function taskHtml(t,{odds=null,member=null,insideWar=false,now=Date.now()}={}){
    const war=['CW','CWL'].includes(t.type);
    const title=war?t.type+(t.round?' · R'+t.round:'')+' · '+esc(t.opponent||uiText("Gegner"))+(t.taskSlot?' · '+uiText('Angriff')+' '+t.taskSlot.slot+'/'+t.limit:''):t.type==='raid'?uiText("Überfallwochenende"):uiText("Clanspiele");
    const desc=war?t.selected===false?uiText("Nicht aufgestellt"):t.selected==null?uiText("Aufstellung offen"):t.phase==='future'?uiText("Planung"):t.phase==='preparation'?uiText("Vorbereitung"):t.remaining==null?uiText("Angriffe unbekannt"):t.remaining===0?uiText("Erledigt"):t.remaining+(" "+uiText("offen")):t.type==='raid'?t.remaining==null?uiText("Noch keine Angriffsdaten"):t.remaining===0?uiText("Erledigt"):(t.minimum?(uiText("Mind.")+" "):'')+t.remaining+(" "+uiText("offen")):t.points==null?uiText("Fortschritt unbekannt"):(t.partial?'≥ ':'')+num(t.points)+' / '+num(t.limit);
    const tone={unknown:'draw',complete:'win',upcoming:'prep',urgent:'loss',open:'warn'}[memberTaskStatus(t,now)];
    const own=t.own||member;
    if(t.roundData){const d=t.roundData;odds=cwlRoundOdds({war:d.war,clan:store.clan,opponent:d.opponent,own:d.own,enemy:d.enemy,round:t.round,season:t.season})||odds;}
    const completed=(t.remaining===0||insideWar)?(own?.attacks||[]).slice().sort((a,b)=>a.order-b.order).map((attack,i)=>({attack,attackNumber:i+1,enemy:t.war?.opponent?.members?.find(m=>m.tag===attack.defenderTag)|| (attack.defenderTag?{tag:attack.defenderTag}:null)})):[];
    const openSlots=t.type==='CW'&&Number.isInteger(t.remaining)&&t.remaining>0&&Number.isInteger(t.limit)?
        Array.from({length:t.remaining},(_,i)=>{const n=t.taskSlot?.slot??(t.used??t.limit-t.remaining)+i+1;return t.targetSlots?.find(s=>s.slot===n)||{slot:n,tag:null,unknown:!t.targetSlots?.length};}):t.targetSlots||[];
    const pending=t.remaining===0?[]:openSlots.length?openSlots.map(slot=>({enemy:t.targets?.find(e=>e.tag===slot.tag),attack:null,slot})):(t.targets||[]).map(enemy=>({enemy,attack:null}));
    // Even without a target, keep the same matchup structure and show the
    // known own lineup. Do not manufacture an opponent or an attack count.
    const targets=[...completed,...pending];
    if(war&&t.selected===true&&!targets.length&&t.remaining!==0)targets.push({enemy:null,attack:null,slot:null});
    const label=t.remaining===0?uiText("Angegriffener Gegner"):t.suggested?uiText("Voraussichtlicher Gegner"):t.cwlBinding?uiText("Bestätigter Gegner · verbindlich"):t.planKnown?(t.type==='CWL'?uiText("Bestätigter Gegner · Empfehlung"):uiText("Angriffsziel")):uiText("Voraussichtlicher Gegner");
    const targetHtml=war&&t.selected===true?(targets?.length?'<div class="dashboard-task-targets">'+targets.map(({enemy:e,attack,attackNumber,slot})=>{
        const th=e?.townhallLevel??e?.townHallLevel??e?.th,ownTH=own?.townhallLevel??own?.townHallLevel??own?.th;
        const normalOwn=own?{...own,townhallLevel:ownTH,mapPosition:t.position}:null;
        const normalEnemy=e?{...e,townhallLevel:th}:null;
        const fit=normalOwn&&normalEnemy?targetDifficulty(normalOwn,normalEnemy,attack?prewarMemberOdds(t.war):odds):null;
        return compactMatchupHtml({own:normalOwn,enemy:normalEnemy,fit,attack,label:attack?(t.type==='CW'?uiText("Angriff")+" "+attackNumber+" · ":"")+uiText("Tatsächlicher Angriff"):t.type==='CW'&&slot?((t.taskSlot?"":uiText("Angriff")+" "+slot.slot+" · ")+(slot.confirmed?uiText("Verbindliches Ziel"):slot.assigned?uiText("Geplantes Ziel"):slot.provisional?uiText("Vorläufiger Folgevorschlag"):slot.suggested?uiText("Dynamischer Vorschlag"):slot.invalidTarget?uiText("Ziel neu zuweisen"):slot.unknown?uiText("Gegner noch nicht zugeordnet"):uiText("Freie Zielwahl"))):!e&&!attack?(t.remaining==null?uiText("Angriffe unbekannt"):uiText("Gegner noch nicht zugeordnet")):completed.length?uiText("Offenes Angriffsziel"):label,war:t.war,opponentTag:t.roundData?.opponent?.tag??t.war?.opponent?.tag,ownPosition:t.position,enemyPosition:e?.mapPosition,profileAttributes:e&&t.war?.opponent?.members?.some(m=>m.tag===e.tag)?'data-dashboard-enemy="'+esc(e.tag)+'" data-dashboard-enemy-war="'+esc(t.id)+'"':''});
    }).join('')+'</div>':'<p class="note">'+(t.remaining===0?uiText("Alle Angriffe erledigt"):t.targetSlots?.some(s=>s.invalidTarget)?uiText("Ziel neu zuweisen · bereits selbst angegriffen"):t.planKnown?uiText("Freie Zielwahl / kein festes Ziel"):uiText("Gegner noch nicht zugeordnet"))+'</p>'):'';
    if(insideWar)return targetHtml||'<p class="note">'+desc+'</p>';
    const changeScope=war?targetChangeScope(t):null;
    const phaseBadge=war&&t.selected===true?warPhaseStatusBadge(t.phase,{suffix:t.phase==='inWar'?desc:''}):'';
    const stateBadge=phaseBadge||`<span class="badge ${tone}">${desc}</span>`;
    const dismissal=cwSuggestionKey(t);
    return `<article class="dashboard-personal-task ${war?'is-war-task war-personal-surface':''}" ${t.taskSlot?'data-cw-task-slot="'+t.taskSlot.slot+'"':''}><div class="dashboard-task-head"><strong title="${title}">${title}</strong>${war?`<div class="dashboard-task-state">${changeScope?`<div class="dashboard-task-change" data-member-target-changes="${esc(changeScope)}" aria-live="polite"></div>`:''}${stateBadge}</div>`:stateBadge}</div>${war&&t.selected===true&&!targets?.length?`<div class="dashboard-task-position"><span class="note">${uiText("Meine Position")}</span><strong>#${t.position??'—'}</strong></div>`:''}${targetHtml}${t.type==='games'?("<p class=\"note\">"+uiText("Persönlicher Bonus ·")+" ")+(t.partial?uiText("Erfassung unvollständig"):uiText("erfasster Fortschritt"))+'</p>':''}<div class="dashboard-task-footer">${deadline(t.end)}<div class="dashboard-task-actions">${dismissal?`<button type="button" class="btn dashboard-decision-button is-reject cw-suggestion-dismiss" data-cw-dismiss="${esc(dismissal)}" data-cw-dismiss-target="${esc(t.taskSlot.tag)}" title="${esc(uiText("Vorschlag ausblenden"))}" aria-label="${esc(uiText("Vorschlag ausblenden"))}">×</button>`:''}${war&&!insideWar?`<button type="button" class="btn btn-sm" data-dashboard-task-war="${esc(t.id)}" data-dashboard-task-season="${esc(t.season||'')}" ${t.round?'data-dashboard-task-round="'+t.round+'"':''}>${uiText("Krieg ansehen")}</button>`:t.type==='raid'?("<a class=\"btn btn-sm\" href=\"#/raids\">"+uiText("Überfälle ansehen")+"</a>"):t.type==='games'?("<a class=\"btn btn-sm\" href=\"#/games\">"+uiText("Clanspiele ansehen")+"</a>"):''}</div></div></article>`;
}
export function memberTasksHtml(member,now=Date.now(),{compact=false}={}){
    if(!member)return '';
    const sources=notificationSources(store.dataAvailability,store.status);
    const tasks=visibleMemberTasks(memberLiveTasks({tag:member.tag,clanTag:store.clan.tag,wars:store.wars,seasons:store.cwl,raids:store.raids,games:store.games,plans:store.warPlans.plans,cwlPublished:store.warPlans.cwlPublished,plansState:store.warPlansState,sources,now}),now);
    const slots=splitMemberTasks(tasks),dismissals=prefs.get(dismissalPref(member),{})||{};
    for(const t of slots){if(t.type!=='CW'||!t.taskSlot)continue;const key=JSON.stringify([t.id,t.taskSlot.slot]);if(dismissals[key]&&(!cwSuggestionKey(t)||dismissals[key]!==t.taskSlot.tag))delete dismissals[key];}
    prefs.set(dismissalPref(member),dismissals);
    const visible=visibleTaskCards(slots,dismissals);
    const open=openMemberTaskCount(slots,now),upcoming=slots.filter(t=>memberTaskStatus(t,now)==='upcoming').length,unknown=slots.filter(t=>memberTaskStatus(t,now)==='unknown').length;
    const incomplete=['clan','wars','cwl','raids','games'].some(k=>!sources[k]);
    return `<section class="card member-live-card">${compact?'':`<div class="card-head"><div><p class="note">${uiText("MEIN DASHBOARD")}</p><h2 class="card-title">${uiText("Hallo,")} ${esc(member.name)}</h2><p class="card-sub">TH ${value(member.townHallLevel)} · ${leagueDisplay(member.leagueTier||member.league,'player',22)}</p></div><a class="btn" href="${profile(member.tag)}">${uiText("Mein Profil")}</a></div>`}<div class="card-head"><h3 class="card-title">${uiText("Meine Aufgaben")}</h3><div class="dashboard-task-badges"><span class="badge ${open?'warn':unknown||incomplete?'draw':'win'}">${!open&&incomplete?uiText("Offene Aufgaben unklar"):open+(" "+uiText("offen"))}</span>${upcoming?`<span class="badge prep">${upcoming} ${uiText("geplant")}</span>`:''}${unknown?`<span class="badge draw">${unknown} ${uiText("ungeklärt")}</span>`:''}</div></div><div class="dashboard-personal-tasks">${visible.length?visible.map(t=>taskHtml(t,{odds:t.war?oddsFor(t.war):null,member,now})).join('') :!slots.length?'<p class="note">'+(incomplete?uiText("Eventdaten teilweise nicht verfügbar."):uiText("Aktuell keine offenen Aufgaben."))+'</p>':''}</div><p class="note" data-cw-dismiss-note ${visible.length===slots.length?'hidden':''}>${uiText('Ausgeblendete Vorschläge · Angriffe bleiben offen.')}</p>${incomplete?("<p class=\"note\">"+uiText("Einige Eventdaten sind nicht verfügbar.")+"</p>"):''}</section>`;
}
export function memberPerformanceHtml(member,now=Date.now()){
    if(!member)return '';
    const periods=memberCombatPeriods({tag:member.tag,clanTag:store.clan.tag,wars:store.wars,archiveWars:store.session?.tag===member.tag?(store.personalCombatWars??store.archiveWars):store.archiveWars,now});
    const trend=(a,b)=>a.stars!=null&&b.stars!=null?(a.stars-b.stars>=0?'+':'')+num(a.stars-b.stars,2)+(" "+uiText("★ · vorher")+" ")+num(b.stars,2):uiText("Kein Vergleich");
    return `<section class="card" data-personal-performance><div class="card-head"><div><h2 class="card-title">${uiText("Meine Kampfleistung")}</h2><p class="card-sub">${esc(store.clan.name)} ${uiText("· letzte 90 Tage und vorherige 90 Tage")}</p></div><a class="btn" href="${profile(member.tag)}">${uiText("Statistiken")}</a></div><div class="member-live-performance">${periods.map(({kind,current:a,previous:b})=>`<div class="dashboard-personal-performance"><h3 class="card-title">${kind.toUpperCase()}</h3><div class="dashboard-personal-metrics">${kpi(uiText("Angriffe"),a.attacks===0?'—':value(a.attacks))}${kpi(uiText("Ø Sterne"),value(a.stars,2,' ★'),trend(a,b),a.stars!=null&&b.stars!=null?(a.stars>b.stars?'up':a.stars<b.stars?'down':''):'')}${kpi(uiText("Ø Zerstörung"),value(a.dest,1,'%'))}${kpi(uiText("Dreierquote"),value(a.triples,1,'%'))}</div></div>`).join('')}</div><div class="seg dashboard-performance-tabs"><button type="button" data-personal-kind="cw" aria-pressed="true">CW</button><button type="button" data-personal-kind="cwl" aria-pressed="false">CWL</button></div><div class="chart-box overview-trend-chart"><canvas aria-label="${uiText("Eigene Sterne und Clanmittel im Zeitverlauf")}"></canvas></div><div class="legend"><span><i style="background:var(--series-1)"></i>${uiText("Eigene Leistung")}</span><span><i style="background:var(--series-3)"></i>${uiText("Clanmittel")}</span></div><p class="note">${uiText("Nur bestätigte Angriffe aus gespeicherten Kriegen und Spielerarchiv. Fehlende Daten werden nicht als schlechte Leistung bewertet.")}</p></section>`;
}

export function dashboardTargetsHtml(tasks,wars,tag,oddsFor=()=>null){
    const cards=tasks.filter(t=>['CW','CWL'].includes(t.type)).map(t=>{
        const war=wars.find(w=>w.id===t.id),own=war?.clan?.members?.find(m=>m.tag===tag);
        if(!own&&t.selected===true)return '<div class="member-own-position"><strong>'+esc(t.type)+' · '+esc(t.opponent||uiText("Gegner"))+("</strong><span class=\"badge prep\">"+uiText("Vorläufig eingeplant")+"</span></div>");
        if(!own)return '<div class="member-own-position"><strong>'+esc(t.type)+' · '+esc(t.opponent||uiText("Gegner"))+'</strong><span class="badge">'+(t.selected===false?uiText("Nicht aufgestellt"):uiText("Aufstellung noch nicht bestätigt"))+'</span></div>';
        const saved=store.warPlans.plans[war.id];const html=t.planKnown&&saved?.slots&&!saved.frozen?personalSlotsHtml(war,own,effectivePlan(saved),oddsFor(war)):targetSummaryHtml(war,own,t.targets.map(m=>m.tag),oddsFor(war));
        return `<div data-target-war="${esc(war.id)}"><p class="note">${esc(t.type)} · ${esc(t.opponent||uiText("Gegner"))}${t.suggested?(" "+uiText("· Voraussichtlicher Gegner (keine verbindliche Zuweisung)")):t.type==='CWL'&&t.targets?.length?(t.cwlBinding?(" "+uiText("· Bestätigter Gegner · verbindlich")):(" "+uiText("· Bestätigter Gegner · Empfehlung"))):''}</p>${'<div class="member-own-position"><div class="row"><img class="th-sm" src="'+thImg(own.townhallLevel)+("\" alt=\"\"><div><span class=\"note\">"+uiText("Meine Aufstellung")+"</span><strong>#")+esc(own.mapPosition??'—')+' · '+esc(own.name)+'</strong></div></div><span class="badge '+(t.phase==='preparation'?'prep':'win')+'">'+(t.phase==='preparation'?uiText("Vorläufig"):uiText("Bestätigt"))+'</span></div>'}${html||'<p class="note">'+(t.remaining===0?uiText("Alle Angriffe erledigt"):t.targetSlots?.some(s=>s.invalidTarget)?uiText("Ziel neu zuweisen · bereits selbst angegriffen"):t.planKnown?uiText("Freie Zielwahl / kein festes Ziel"):uiText("Noch kein bestätigtes Angriffsziel"))+'</p>'}</div>`;
    }).filter(Boolean);
    return cards.length?("<section class=\"card stack member-dashboard-targets\"><h2 class=\"card-title\">"+uiText("Meine Angriffsziele")+"</h2>")+cards.join('')+'</section>':'';
}
export function personalWarHtml(war,member,now=Date.now()){if(!member||!['preparation','inWar'].includes(warPhase(war,now)))return '';
 const task=memberLiveTasks({tag:member.tag,clanTag:store.clan.tag,wars:[war],seasons:store.cwl,plans:store.warPlans.plans,cwlPublished:store.warPlans.cwlPublished,plansState:store.warPlansState,now}).find(t=>t.id===war.id);
 const status=task?.roundData?cwlPersonalLineupStatus(task.roundData,member.tag):task?.selected===true?(task.remaining===0?uiText("Erledigt"):task.type==='CWL'&&task.phase==='preparation'?uiText("Vorläufig"):uiText("Aufgestellt")):task?.selected===false?uiText("Nicht aufgestellt"):uiText("Aufstellung offen");
 return dashboardPersonalMatchupHtml({status,selected:task?.selected===true,content:task?.selected===true?taskHtml(task,{odds:oddsFor(war),member,insideWar:true}):'',empty:task?.selected===false?uiText("Für diesen Krieg ist kein Angriff vorgesehen."):uiText("Die Aufstellung ist noch nicht freigegeben.")});
}
const oddsFor=war=>{try{return memberOdds(war);}catch{return null;}};
export function memberTargetsHtml(member,now=Date.now(),warId=null){
    if(!member)return '';
    const tasks=memberLiveTasks({tag:member.tag,clanTag:store.clan.tag,wars:store.wars,seasons:store.cwl,plans:store.warPlans.plans,cwlPublished:store.warPlans.cwlPublished,plansState:store.warPlansState,now});
    return dashboardTargetsHtml(warId==null?tasks:tasks.filter(t=>t.id===warId),store.wars,member.tag,oddsFor);
}
export function mountMemberTargets(root){
    root.querySelectorAll('.dashboard-war-personal [data-dashboard-enemy]').forEach(button=>button.addEventListener('click',()=>{const war=store.wars.find(w=>w.id===button.dataset.dashboardEnemyWar),enemy=war?.opponent?.members?.find(m=>m.tag===button.dataset.dashboardEnemy),own=war?.clan?.members?.find(m=>m.tag===store.session?.tag);if(enemy&&own)openLiveOpponent(war,enemy.tag,targetDifficulty(own,enemy,oddsFor(war)));}));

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
        const cfg=lineConfig(labels,own,{label:uiText("Eigene Leistung"),yMin:0,yMax:3,yFormat:v=>v+' ★'});
        const a=cfg.data.datasets[0],color=cssVar('--series-3');a.spanGaps=false;a.pointRadius=3;
        cfg.data.datasets.push({...a,label:uiText("Clanmittel"),data:clan,borderColor:color,pointBackgroundColor:color,backgroundColor:color+'22',fill:false});
        chart(section.querySelector('canvas'),cfg);
    };
    const remembered=viewState('personal-performance:'+member.tag,()=>({kind:'cw'}));
    const buttons=section.querySelectorAll('[data-personal-kind]');
    buttons.forEach(b=>{b.setAttribute('aria-pressed',String(b.dataset.personalKind===remembered.kind));b.addEventListener('click',()=>{remembered.kind=b.dataset.personalKind;buttons.forEach(x=>x.setAttribute('aria-pressed',String(x===b)));draw(remembered.kind);});});
    draw(remembered.kind);
}

// Notice is part of its war task; a completed or withdrawn task removes the
// notice with it. No client-side acknowledgement or mutation is possible.
export function targetChangeNoticeHtml(changes){
    return changes.slice(0,1).map(c=>'<span class="badge warn" title="'+esc(c.target?uiText('Angriffsziel geändert'):uiText('Zielzuweisung aufgehoben'))+'">'+esc(c.target?uiText('Neues Ziel'):uiText('Ziel aufgehoben'))+'</span>').join('');
}
export function mountMemberTargetChanges(root,member){
    const boxes=[...root.querySelectorAll('[data-member-target-changes]')];
    if(!boxes.length||!member)return ()=>{};
    let alive=true;
    fetch('api/my-target-changes',{credentials:'same-origin',cache:'no-store'}).then(r=>{if(!r.ok)throw Error('Could not load target changes');return r.json();}).then(data=>{
        if(!alive)return;
        for(const box of boxes)box.innerHTML=targetChangeNoticeHtml((data.changes||[]).filter(c=>targetChangeScope(c)===box.dataset.memberTargetChanges||(c.type==='CW'&&box.dataset.memberTargetChanges==='cw:'+c.warId)));
    }).catch(()=>{if(alive)boxes[0].innerHTML='<span class="badge draw" title="'+esc(uiText('Zieländerungen momentan nicht verfügbar.'))+'">'+esc(uiText('Zieländerung unklar'))+'</span>';});
    return ()=>{alive=false;};
}

export function mountCwTaskDismissals(root,member){
    const listener=e=>{
        const b=e.target.closest('[data-cw-dismiss]');if(!b)return;
        const card=b.closest('.dashboard-personal-task');if(!card)return;
        const key=dismissalPref(member),current=prefs.get(key,{})||{};
        current[b.dataset.cwDismiss]=b.dataset.cwDismissTarget;
        prefs.set(key,Object.fromEntries(Object.entries(current).slice(-60)));
        card.remove();
        const note=root.querySelector('[data-cw-dismiss-note]');if(note)note.hidden=false;
    };
    root.addEventListener('click',listener);
    return ()=>root.removeEventListener('click',listener);
}
