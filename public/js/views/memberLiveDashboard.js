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
import {esc,num,countdown,thImg,warPhase} from '../util.js';
import {kpi} from '../ui.js';
import {recordedCombat} from '../clan-benchmark.js';
import {chart,lineConfig,cssVar} from '../charts.js';
import {time,notificationSources} from '../overview-management.js';
import {fmtDay} from '../util.js';
const profile=tag=>'#/members/'+encodeURIComponent(tag.replace(/^#/,''));
const value=(n,d=0,suffix='')=>n==null?'—':num(n,d)+suffix;
const deadline=t=>Number.isFinite(t)?("<span class=\"note\">"+uiText("Noch")+" <span data-countdown=\"")+t+'">'+countdown(t)+'</span></span>':'';
export function taskHtml(t,{odds=null,member=null,insideWar=false,now=Date.now()}={}){
    const war=['CW','CWL'].includes(t.type);
    const title=war?t.type+(t.round?' · R'+t.round:'')+' · '+esc(t.opponent||uiText("Gegner")):t.type==='raid'?uiText("Überfallwochenende"):uiText("Clanspiele");
    const desc=war?t.selected===false?uiText("Nicht aufgestellt"):t.selected==null?uiText("Aufstellung offen"):t.phase==='future'?uiText("Planung"):t.phase==='preparation'?uiText("Vorbereitung"):t.remaining==null?uiText("Angriffe unbekannt"):t.remaining===0?uiText("Erledigt"):t.remaining+(" "+uiText("offen")):t.type==='raid'?t.remaining==null?uiText("Noch keine Angriffsdaten"):t.remaining===0?uiText("Erledigt"):(t.minimum?(uiText("Mind.")+" "):'')+t.remaining+(" "+uiText("offen")):t.points==null?uiText("Fortschritt unbekannt"):(t.partial?'≥ ':'')+num(t.points)+' / '+num(t.limit);
    const tone={unknown:'draw',complete:'win',upcoming:'prep',urgent:'loss',open:'warn'}[memberTaskStatus(t,now)];
    const own=t.own||member;
    if(t.roundData){const d=t.roundData;odds=cwlRoundOdds({war:d.war,clan:store.clan,opponent:d.opponent,own:d.own,enemy:d.enemy,round:t.round,season:t.season})||odds;}
    const completed=(t.remaining===0||insideWar)?(own?.attacks||[]).map(attack=>({attack,enemy:t.war?.opponent?.members?.find(m=>m.tag===attack.defenderTag)})).filter(x=>x.enemy):[];
    const targets=[...completed,...(t.remaining===0?(completed.length?[]:(t.actualTargets||[]).map(enemy=>({enemy,attack:null}))):(t.targetSlots?.length?t.targetSlots.filter(s=>s.tag).map(slot=>({enemy:t.targets.find(e=>e.tag===slot.tag),attack:null,slot})).filter(x=>x.enemy):(t.targets||[]).map(enemy=>({enemy,attack:null}))))];
    const label=t.remaining===0?uiText("Angegriffener Gegner"):t.suggested?uiText("Voraussichtlicher Gegner"):t.cwlBinding?uiText("Bestätigter Gegner · verbindlich"):t.planKnown?(t.type==='CWL'?uiText("Bestätigter Gegner · Empfehlung"):uiText("Angriffsziel")):uiText("Voraussichtlicher Gegner");
    const targetHtml=war&&t.selected===true?(targets?.length?'<div class="dashboard-task-targets">'+((insideWar||t.type==='CW'&&t.targetSlots?.length)?'':'<span class="note">'+label+'</span>')+targets.map(({enemy:e,attack,slot})=>{
        const th=e.townhallLevel??e.townHallLevel??e.th,ownTH=own?.townhallLevel??own?.townHallLevel??own?.th;
        const normalOwn=own?{...own,townhallLevel:ownTH,mapPosition:t.position}:null;
        const normalEnemy={...e,townhallLevel:th};
        const fit=normalOwn&&Number.isFinite(ownTH)&&Number.isFinite(th)?targetDifficulty(normalOwn,normalEnemy,attack?prewarMemberOdds(t.war):odds):null;
        return compactMatchupHtml({own:normalOwn,enemy:normalEnemy,fit,attack,label:attack?uiText("Tatsächlicher Angriff"):t.type==='CW'&&slot?((uiText("Angriff")+" ")+slot.slot+' · '+(slot.confirmed?uiText("Verbindliches Ziel"):slot.suggested?uiText("Empfehlung"):uiText("Geplantes Ziel"))):insideWar?(completed.length?uiText("Offenes Angriffsziel"):label):'',war:t.war,opponentTag:t.roundData?.opponent?.tag??t.war?.opponent?.tag,ownPosition:t.position,enemyPosition:e.mapPosition,profileAttributes:t.war?.opponent?.members?.some(m=>m.tag===e.tag)?'data-dashboard-enemy="'+esc(e.tag)+'" data-dashboard-enemy-war="'+esc(t.id)+'"':''});
    }).join('')+'</div>':'<p class="note">'+(t.remaining===0?uiText("Alle Angriffe erledigt"):t.targetSlots?.some(s=>s.invalidTarget)?uiText("Ziel neu zuweisen · bereits selbst angegriffen"):t.planKnown?uiText("Freie Zielwahl / kein festes Ziel"):uiText("Gegner noch nicht zugeordnet"))+'</p>'):'';
    if(insideWar)return targetHtml||'<p class="note">'+desc+'</p>';
    return `<article class="dashboard-personal-task ${war?'is-war-task':''}"><div class="dashboard-task-head"><strong>${title}</strong><span class="badge ${tone}">${desc}</span></div>${war&&t.selected===true&&!targets?.length?`<div class="dashboard-task-position"><span class="note">${uiText("Meine Position")}</span><strong>#${t.position??'—'}</strong></div>`:''}${targetHtml}${t.type==='games'?("<p class=\"note\">"+uiText("Persönlicher Bonus ·")+" ")+(t.partial?uiText("Erfassung unvollständig"):uiText("erfasster Fortschritt"))+'</p>':''}<div class="dashboard-task-footer">${deadline(t.end)}${war&&!insideWar?`<button type="button" class="btn btn-sm" data-dashboard-task-war="${esc(t.id)}" data-dashboard-task-season="${esc(t.season||'')}" ${t.round?'data-dashboard-task-round="'+t.round+'"':''}>${uiText("Krieg ansehen")}</button>`:t.type==='raid'?("<a class=\"btn btn-sm\" href=\"#/raids\">"+uiText("Überfälle ansehen")+"</a>"):t.type==='games'?("<a class=\"btn btn-sm\" href=\"#/games\">"+uiText("Clanspiele ansehen")+"</a>"):''}</div></article>`;
}
export function memberTasksHtml(member,now=Date.now(),{compact=false}={}){
    if(!member)return '';
    const sources=notificationSources(store.dataAvailability,store.status);
    const tasks=visibleMemberTasks(memberLiveTasks({tag:member.tag,clanTag:store.clan.tag,wars:store.wars,seasons:store.cwl,raids:store.raids,games:store.games,plans:store.warPlans.plans,cwlPublished:store.warPlans.cwlPublished,plansState:store.warPlansState,sources,now}),now);
    const open=openMemberTaskCount(tasks,now),upcoming=tasks.filter(t=>memberTaskStatus(t,now)==='upcoming').length,unknown=tasks.filter(t=>memberTaskStatus(t,now)==='unknown').length;
    const incomplete=['clan','wars','cwl','raids','games'].some(k=>!sources[k]);
    return `<section class="card member-live-card">${compact?'':`<div class="card-head"><div><p class="note">${uiText("MEIN DASHBOARD")}</p><h2 class="card-title">${uiText("Hallo,")} ${esc(member.name)}</h2><p class="card-sub">TH ${value(member.townHallLevel)} · ${leagueDisplay(member.leagueTier||member.league,'player',22)}</p></div><a class="btn" href="${profile(member.tag)}">${uiText("Mein Profil")}</a></div>`}<div class="card-head"><h3 class="card-title">${uiText("Meine Aufgaben")}</h3><div class="dashboard-task-badges"><span class="badge ${open?'warn':unknown||incomplete?'draw':'win'}">${!open&&incomplete?uiText("Offene Aufgaben unklar"):open+(" "+uiText("offen"))}</span>${upcoming?`<span class="badge prep">${upcoming} ${uiText("geplant")}</span>`:''}${unknown?`<span class="badge draw">${unknown} ${uiText("ungeklärt")}</span>`:''}</div></div><div data-member-target-changes></div><div class="dashboard-personal-tasks">${tasks.length?tasks.map(t=>taskHtml(t,{odds:t.war?oddsFor(t.war):null,member,now})).join(''):'<p class="note">'+(incomplete?uiText("Eventdaten teilweise nicht verfügbar."):uiText("Aktuell keine offenen Aufgaben."))+'</p>'}</div>${incomplete?("<p class=\"note\">"+uiText("Einige Eventdaten sind nicht verfügbar.")+"</p>"):''}</section>`;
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
 const status=task?.selected===true?(task.remaining===0?uiText("Erledigt"):task.phase==='preparation'?uiText("Vorläufig"):uiText("Aufgestellt")):task?.selected===false?uiText("Nicht aufgestellt"):uiText("Aufstellung offen");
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

export function mountMemberTargetChanges(root,member){
    const box=root.querySelector('[data-member-target-changes]');
    if(!box||!member)return ()=>{};
    let alive=true,records=[];
    const request=async options=>{
        const r=await fetch('api/my-target-changes',{credentials:'same-origin',cache:'no-store',...options});
        if(r.status===409)throw Object.assign(Error(uiText("Zieländerung nicht mehr aktuell.")),{status:409});
        if(!r.ok)throw Error(uiText("Zieländerungen konnten nicht geladen oder bestätigt werden."));
        return r.json();
    };
    function draw(){
        if(!alive)return;
        box.innerHTML=records.length?'<div class="stack">'+records.map(c=>`<div class="dashboard-action-entry"><div class="li-main"><strong>${c.type==='CWL'?'CWL · R'+c.round:(uiText("CW · Angriff")+" ")+c.slot}: ${c.target?uiText("Angriffsziel geändert"):uiText("Zielzuweisung aufgehoben")}</strong><p class="note">${uiText("Aktuellen Angriffsplan beachten.")}</p></div><button type="button" class="btn dashboard-ack-button dashboard-decision-button is-accept" aria-label="${uiText("Zur Kenntnis nehmen")}" title="${uiText("Zur Kenntnis nehmen")}" data-target-ack="${esc(c.key)}">✓</button></div>`).join('')+'</div>':'';
    }
    box.addEventListener('click',async e=>{
        const b=e.target.closest('[data-target-ack]');if(!b)return;
        const c=records.find(c=>c.key===b.dataset.targetAck);if(!c)return;
        b.disabled=true;
        try{
            await request({method:'POST',headers:{'Content-Type':'application/json','X-Requested-With':'fetch'},body:JSON.stringify({key:c.key,revision:c.revision})});
            records=records.filter(r=>r!==c);draw();
        }catch(error){if(!alive)return;if(error.status===409){try{records=(await request()).changes||[];draw();return;}catch{}}b.disabled=false;box.querySelector('[role="alert"]')?.remove();box.insertAdjacentHTML('beforeend','<p class="note" role="alert">'+esc(error.message)+'</p>');}
    });
    request().then(data=>{records=data.changes||[];draw();}).catch(()=>{if(alive)box.innerHTML=("<p class=\"note\">"+uiText("Zieländerungen momentan nicht verfügbar.")+"</p>");});
    return ()=>{alive=false;};
}
