import {effectivePlan} from '../warPlan.js';
import {targetSummaryHtml,targetDifficulty,personalSlotsHtml} from './warPlanCard.js';
import {openLiveOpponent} from './liveOpponent.js';
import {memberOdds} from '../predict.js';
import {store} from '../store.js';
import {memberLiveTasks,memberCombatPeriods} from '../member-live-dashboard.js';
import {leagueDisplay} from '../league-display.js';
import {esc,num,countdown,thImg,warPhase} from '../util.js';
import {kpi} from '../ui.js';
const profile=tag=>'#/members/'+encodeURIComponent(tag.replace(/^#/,''));
const value=(n,d=0,suffix='')=>n==null?'—':num(n,d)+suffix;
const deadline=t=>Number.isFinite(t)?'<span class="note">Noch <span data-countdown="'+t+'">'+countdown(t)+'</span></span>':'';
function taskHtml(t){
    const war=['CW','CWL'].includes(t.type),href=war?'#/wars/'+encodeURIComponent(t.id):t.type==='raid'?'#/raids':'#/games';
    const title=war?t.type+(t.round?' · Runde '+t.round:'')+' · '+esc(t.opponent||'Gegner'):t.type==='raid'?'Überfallwochenende':'Clanspiele';
    const desc=war?t.selected===false?'Nicht aufgestellt':t.selected==null?'Aufstellung noch nicht bestätigt':t.phase==='preparation'?'Vorbereitung · '+(t.remaining==null?'Angriffsdaten fehlen':t.remaining+' geplante Angriffe'):t.remaining==null?'Angriffsdaten nicht bestätigt':t.remaining===0?'Alle Angriffe erledigt':t.remaining+' offene Angriffe':t.type==='raid'?t.remaining==null?'Noch keine bestätigten persönlichen Angriffsdaten':t.remaining===0?'Alle Angriffe erledigt':t.remaining+' offene Angriffe':t.points==null?'Persönlicher Fortschritt noch nicht bestätigt':num(t.points)+' / 4.000 Punkte';
    const targets=!t.targets?.length&&war&&t.selected===true&&t.type==='CW'&&!t.planKnown?'Kein gespeicherter persönlicher Angriffsplan': '';
    const tone=t.selected===false||t.selected==null||t.remaining==null?'':t.remaining===0?'win':'warn';
    return `<a class="member-live-task" href="${href}"><div><strong>${title}</strong><p class="note">${targets}</p></div><div class="member-live-task-status"><span class="badge ${tone}">${desc}</span>${deadline(t.end)}</div></a>`;
}
export function memberTasksHtml(member,now=Date.now(),{compact=false}={}){
    if(!member)return '';
    const tasks=memberLiveTasks({tag:member.tag,clanTag:store.clan.tag,wars:store.wars,raids:store.raids,games:store.games,plans:store.warPlans.plans,cwlPublished:store.warPlans.cwlPublished,plansState:store.warPlansState,now});
    const incomplete=['wars','raids','games'].some(k=>store.dataAvailability[k]===false);
    return `<section class="card member-live-card">${compact?'':`<div class="card-head"><div><p class="note">MEIN DASHBOARD</p><h2 class="card-title">Hallo, ${esc(member.name)}</h2><p class="card-sub">RH ${value(member.townHallLevel)} · ${leagueDisplay(member.leagueTier||member.league,'player',22)}</p></div><a class="btn" href="${profile(member.tag)}">Mein Profil</a></div>`}<h3 class="card-title">Meine aktuellen Aufgaben</h3><div class="member-live-tasks">${tasks.length?tasks.map(taskHtml).join(''):'<p class="note">'+(incomplete?'Eventdaten teilweise nicht verfügbar.':'Aktuell keine laufenden Clan-Events erfasst.')+'</p>'}</div>${incomplete?'<p class="note">Einige Eventdaten sind nicht verfügbar.</p>':''}</section>`;
}
export function memberPerformanceHtml(member,now=Date.now()){
    if(!member)return '';
    const periods=memberCombatPeriods({tag:member.tag,clanTag:store.clan.tag,wars:store.wars,archiveWars:store.session?.tag===member.tag?(store.personalCombatWars??store.archiveWars):store.archiveWars,now});
    const trend=(a,b)=>a.stars!=null&&b.stars!=null?(a.stars-b.stars>=0?'+':'')+num(a.stars-b.stars,2)+' ★ zur Vorperiode':'Kein vergleichbarer Vorzeitraum';
    return `<section class="card"><div class="card-head"><div><h2 class="card-title">Meine Kampfleistung</h2><p class="card-sub">${esc(store.clan.name)} · letzte 90 Tage und vorherige 90 Tage</p></div><a class="btn" href="${profile(member.tag)}">Statistiken</a></div><div class="member-live-performance">${periods.map(({kind,current:a,previous:b})=>`<div class="card"><h3 class="card-title">${kind.toUpperCase()}</h3><div class="kpis">${kpi('Angriffe',a.attacks===0?'—':value(a.attacks))}${kpi('Ø Sterne',value(a.stars,2,' ★'),trend(a,b))}${kpi('Ø Zerstörung',value(a.dest,1,'%'))}${kpi('3-Sterne-Quote',value(a.triples,1,'%'))}</div></div>`).join('')}</div><p class="note">Nur bestätigte Angriffe aus gespeicherten Kriegen und Spielerarchiv. Fehlende Daten werden nicht als schlechte Leistung bewertet.</p></section>`;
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
    const tasks=memberLiveTasks({tag:member.tag,clanTag:store.clan.tag,wars:store.wars,plans:store.warPlans.plans,cwlPublished:store.warPlans.cwlPublished,plansState:store.warPlansState,now});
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
