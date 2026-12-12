import {uiText} from '../i18n.js';
import {bindCwlLineupFilters} from './cwlMatchupList.js';
import {liveRaidMetrics} from '../event-evidence.js';
import {gameRewardTiers} from '../event-evidence.js';
import {dashboardWarDetailsHtml,dashboardDepartedPlayersHtml,dashboardOpponentRosterHtml} from './warParts.js';
import {mountDashboardCwlRounds} from './dashboardCwlRounds.js';
import {leagueIconHtml} from '../league-display.js';
import {leagueAssets} from '../league-assets.js';
import {leagueRank,rosterHistoryData} from './memberAnalytics.js';
import {reconcileRegisteredRoster} from '../cwl-planner.js';
import {cwlStandings} from '../stats.js';
import {warPhase} from '../util.js';
import {mountOverviewPerformance} from './overviewPerformance.js';
import {absentWarMembers} from '../war-availability.js';
import {mountMemberClanDevelopment} from './memberClanDevelopment.js';
import {personalMember} from '../member-live-dashboard.js';
import {openLiveOpponent} from './liveOpponent.js';
import {memberOdds} from '../predict.js';
import {targetDifficulty} from './warPlanCard.js';
import {memberTasksHtml,memberPerformanceHtml,mountPersonalPerformance,personalWarHtml,mountMemberTargetChanges} from './memberLiveDashboard.js';
import {leagueDisplay} from '../league-display.js';
import { t as tr } from "../i18n.js";
/**
 * Overview: headline numbers, the current war, recent results and the clan profile.
 */
import { store, members,canViewMemberValue } from '../store.js';
import { esc, assetUrl, num, signed, fmtDay, fmtSeason, leagueName, countdown } from '../util.js';
import { kpi, noDataMessage } from '../ui.js';
import { warHistory, record, membershipDelta } from '../stats.js';
import { chart, lineConfig, cssVar } from '../charts.js';
import { warHero, resultBadge, fillPredictions, startCountdowns } from './warParts.js';
import { mountTownHallSummary } from './townHallSummary.js';
import { recentCWUsage } from '../attack-usage.js';
import { clanHref } from '../scouting.js';
import { mountOverviewManagement } from './overviewManagement.js';
import {activeOverviewWars,overviewRaid,overviewGames,overviewPriority} from '../overview-events.js';
import {TIERS} from './games.js';
import {mountClanBenchmark} from './clanBenchmark.js';
import {recruitmentPolicyHtml} from './recruitmentPolicy.js';
import {time,summaryRates} from '../overview-management.js';

export function render(root) {
    const c = store.clan;
    if (!c) { root.innerHTML = `<h1 class="sr-only">${tr("Overview")}</h1>${noDataMessage()}`; return; }

    const history = warHistory();
    // Battle day first (during CWL the next round's preparation overlaps it).
    const now=Date.now();
    const active=activeOverviewWars([...new Map([...store.cwl.flatMap(s=>s.wars||[]),...store.wars].filter(w=>w.clan?.tag===c.tag).map(w=>[w.id,w])).values()],now);
    const raidInfo=overviewRaid(store.raids,now),gamesInfo=store.dataAvailability?.games===false?null:overviewGames(store.games?.seasons,now);
    const management=store.session?.shared===true;
    const personal=personalMember(store.session,members());
    const cwRecent=history.filter(e=>e.kind==='regular'&&e.result&&e.phase==='ended'&&time(e.endTime)>now-30*86400000&&time(e.endTime)<=now);
    const form = record(cwRecent);
    const recentResults=history.filter(e=>(e.kind==='regular'||e.id)&&(e.phase==='ended'||e.phase==='unconfirmed')&&time(e.endTime)<=now).slice(0,4);
    const rates=summaryRates(store.wars,store.history?.warlog,c.tag,[],now);
    const md = membershipDelta(30);
    const weekDelta=membershipDelta(7),weekEvents=(store.history?.events||[]).filter(e=>time(e.date||e.at)>=now-7*86400000&&time(e.date||e.at)<=now);
    const membershipAlert=management&&showMembershipTrend(members().length,store.history?.clanDaily||[],store.history?.events||[],now);
    const oldCw=history.filter(e=>e.kind==='regular'&&e.result&&e.phase==='ended'&&time(e.endTime)>now-60*86400000&&time(e.endTime)<=now-30*86400000);
    const oldForm=record(oldCw),oldUsage=rates.cwRows.filter(r=>time(r.endTime)>now-60*86400000&&time(r.endTime)<=now-30*86400000);
    const oldRate=oldUsage.length?oldUsage.reduce((n,r)=>n+r.rate,0)/oldUsage.length:null;
    const showScore=canViewMemberValue();
    const priority=overviewPriority({hasWar:active.length>0,management,raidLive:raidInfo?.live,gamesLive:gamesInfo?.live});
    const liveSeason=store.cwl.find(s=>active.some(w=>w.kind==='cwl'&&w.season===s.season));
    const regularWars=active.filter(w=>!liveSeason||w.kind!=='cwl'||w.season!==liveSeason.season);
    const stale=['clan','wars','cwl','history','raids','games'].filter(k=>store.dataAvailability?.[k]===false);
    const eventCards=[
        {live:!!raidInfo?.live,html:eventRaidCard(raidInfo)},
        {live:!!gamesInfo?.live,html:eventGamesCard(gamesInfo)}
    ];
    const events=(live)=>`<section class="overview-section-head"><h2 class="card-title">${tr(live?'Active clan events':'Recent clan events')}</h2></section><div class="overview-event-grid">${eventCards.filter(e=>e.live===live).map(e=>e.html).join('')}</div>`;
    const blocks={
        roster:'<div id="overviewOwnTH"></div>',
        management:'<div id="overviewManagement"></div>',
        liveEvents:events(true),pastEvents:events(false),
        benchmark:'<section class="card clan-benchmark-card" id="clanBenchmark"></section>',
        development:management?'<section class="overview-section-head"><h2 class="card-title">'+tr('Clan development')+'</h2></section><div id="overviewManagementHistory"></div>':'',
        wars:active.length?`<section class="overview-section-head"><h2 class="card-title">${tr("Live wars")}</h2></section>${liveSeason?'<div class="stack" id="dashboardCwlRounds"></div>':''}${regularWars.length?'<div class="overview-war-grid">':''}${regularWars.map((w,i)=>`<div class="stack overview-war-group" data-overview-war="${esc(w.id)}">${warHero(w,{title:tr("Current war"),combatDetail:true,overview:true,roundDashboard:true,link:false})}${personal?personalWarHtml(w,personal,now):''}${dashboardWarDetailsHtml(w)}${management?dashboardDepartedPlayersHtml((w.clan.members||[]).filter(m=>absentWarMembers(w,c).has(m.tag))):''}${dashboardOpponentRosterHtml({opponent:w.opponent,warId:w.id,roster:w.opponent.members||[],containerId:'overviewEnemyTH'+i})}</div>`).join('')}${regularWars.length?'</div>':''}`:''

    };
    root.innerHTML = `
        <header class="page-head dashboard-hero">
            <div class="dashboard-hero-identity"><img class="dashboard-clan-badge" src="${esc(assetUrl(c.badgeUrls?.medium))}" alt=""><div class="dashboard-hero-copy"><p class="note dashboard-eyebrow">${tr("Overview")}</p><h1 class="page-title">${esc(c.name)}</h1><div class="dashboard-hero-meta"><span>${esc(c.tag)}</span><span>${tr('Level {0}',num(c.clanLevel))}</span></div></div><div class="dashboard-header-league dashboard-hero-league"><span class="note">${uiText("Kriegsliga")}</span>${leagueDisplay(c.warLeague,'cwl',40)}</div></div>
        </header>
        <div class="stack overview-dashboard">
            ${stale.length||!store.status?.lastSuccess||now-Date.parse(store.status.lastSuccess)>24*3600000?("<p class=\"note down\">"+uiText("Datenquellen eingeschränkt · gespeicherte Werte können veraltet sein.")+"</p>"):''}
             ${personal?memberTasksHtml(personal,now):''}
            ${management||!personal?blocks.roster:''}
            ${personal&&!management?priority.filter(key=>['wars','liveEvents'].includes(key)).map(key=>blocks[key]).join(''):''}
            ${personal?memberPerformanceHtml(personal,now):''}
            <section class="dashboard-clan-kpi-section"><h2 class="card-title">${uiText("Clan-KPIs")}</h2><div class="kpis dashboard-kpis${showScore?'':' dashboard-kpis-three'}">
                ${kpi(tr("Members"), `${members().length}<span class="muted" style="font-size:16px;font-weight:600"> / 50</span>`, md && md.since!==c.snapshotDate ? signed(md.delta)+(" "+uiText("· seit")+" ")+fmtDay(md.since) : '—', md?.delta < 0 ? 'down' : md?.delta > 0 ? 'up' : '')}
                ${showScore?`<a class="kpi" id="overviewScore" href="#/members/value"><p class="kpi-label">${uiText("Score")}</p><p class="kpi-value">—</p><p class="kpi-sub">${tr('Loading…')}</p></a>`:''}
                ${kpi(uiText("CW-Angriffsquote"),rates.cw.rate==null?'—':num(rates.cw.rate*100,1)+'%',rates.cw.rate!=null&&oldRate!=null?signed(Math.round((rates.cw.rate-oldRate)*1000)/10)+(" "+uiText("PP · 30 T.")):rates.cw.count+(" "+uiText("CW · 30 T.")),rates.cw.rate!=null&&oldRate!=null?(rates.cw.rate>oldRate?'up':rates.cw.rate<oldRate?'down':''):'')}
                ${kpi(uiText("CW-Siegquote"),form.winRate==null?'—':num(form.winRate*100,1)+'%',form.winRate!=null&&oldForm.winRate!=null?signed(Math.round((form.winRate-oldForm.winRate)*1000)/10)+(" "+uiText("PP · 30 T.")):form.total+(" "+uiText("CW · 30 T.")),form.winRate!=null&&oldForm.winRate!=null?(form.winRate>oldForm.winRate?'up':form.winRate<oldForm.winRate?'down':''):'')}
            </div></section>

            ${priority.filter(key=>!['roster','benchmark','pastEvents',...(personal&&!management?['wars','liveEvents']:[])].includes(key)).map(key=>blocks[key]).join('')}
            ${personal&&!management?blocks.roster:''}
            <div id="overviewPerformance"></div>
            ${!personal&&!management?'<div id="memberClanDevelopment"></div>':''}
            <div class="overview-results-grid dashboard-history-grid ${membershipAlert?'':'dashboard-results-single'}">
                <section class="card" aria-labelledby="recent-h">
                    <div class="card-head"><div><h2 class="card-title" id="recent-h">${tr("Recent results")}</h2><p class="card-sub">${tr("Results include the clan's public war log.")}</p></div>
                    <span class="badge">${recentResults.filter(e=>e.result==='win').length} ${uiText("S ·")} ${recentResults.filter(e=>e.result==='loss').length} N</span><a class="btn" href="#/wars/history">${tr("All wars")}</a></div>
                    <div class="overview-result-list dashboard-recent-results">${recentResults.map(overviewResult).join('') || ("<p class=\"empty\">" + tr("No wars recorded yet.") + "</p>")}</div>
                </section>
                ${membershipAlert?`<section class="card" aria-labelledby="members-h">
                    <div class="card-head"><div><h2 class="card-title" id="members-h">${tr("Membership")}</h2><p class="card-sub">${tr("Members per day") + " · 90 " + tr("Days")}</p></div>
                    <a class="btn" href="#/members/history">${tr("Details")}</a></div>
                    <div class="dashboard-membership-alert"><div><span class="note">${uiText("Mitglieder")}</span><strong>${members().length}</strong></div><div><span class="note">${uiText("Netto seit")} ${weekDelta?fmtDay(new Date(weekDelta.since)):'—'}</span><strong class="${weekDelta?.delta<0?'down':weekDelta?.delta>0?'up':''}">${weekDelta?signed(weekDelta.delta):'—'}</strong></div><div><span class="note">${uiText("Freie Plätze")}</span><strong>${50-members().length}</strong></div></div><div class="chart-box overview-member-chart"><canvas id="ovMembers" aria-label="${tr("Member count over time")}"></canvas></div><div class="dashboard-membership-alert"><div><span class="note">${uiText("Beitritte")}</span><strong class="up">+${weekEvents.filter(e=>e.type==='join').length}</strong></div><div><span class="note">${uiText("Austritte")}</span><strong class="down">−${weekEvents.filter(e=>e.type==='leave').length}</strong></div></div>
                </section>`:''}
            </div>

            ${priority.filter(key=>['pastEvents'].includes(key)).map(key=>blocks[key]).join('')}
             ${leagueDistribution(members())}
            ${blocks.benchmark}
            ${management?'<section id="overviewRecruitment"><div data-recruitment-body>'+recruitmentPolicyHtml(c,members(),store.history?.clanDaily||[])+'</div></section>':''}
            ${management?'<div id="dashboardClanFeed"></div>':''}<section class="card dashboard-clan-information"><div class="card-head"><div><h2 class="card-title">${uiText("Claninformationen")}</h2><p class="card-sub">${uiText("Profil, Ligen und Aufnahmebedingungen")}</p></div></div><div class="dashboard-clan-info-grid">
                <div class="dashboard-clan-facts">
                    ${[['Region',esc(c.location?.name||'—')],[uiText("Sprache"),esc(c.chatLanguage?.name||'—')],[uiText("Kriegsfrequenz"),esc(tr(c.warFrequency||'—'))],[uiText("Mindest-TH"),'TH '+(c.requiredTownhallLevel??'—')],[uiText("Kriegssiege"),num(c.warWins)],[uiText("Kriegsliga"),leagueDisplay(c.warLeague,'cwl')],[uiText("Clanstadtliga"),leagueDisplay(c.capitalLeague,'capital')],[uiText("Clanstadt"),'Level '+(c.clanCapital?.capitalHallLevel??'—')],[uiText("Clanpunkte"),num(c.clanPoints)],[uiText("Mindesttrophäen"),num(c.requiredTrophies)],[uiText("Familienfreundlich"),c.isFamilyFriendly?tr('Yes'):tr('No')]].map(([label,value])=>`<div><span class="note">${label}</span><strong>${value}</strong></div>`).join('')}
                </div><div class="dashboard-clan-description"><h3 class="card-title">${uiText("Clanbeschreibung")}</h3><p class="desc">${esc(c.description||'')}</p><div class="labels">${(c.labels||[]).map(l=>`<span class="badge"><img src="${esc(assetUrl(l.iconUrls?.small))}" alt="">${esc(l.name)}</span>`).join('')}</div></div>
            </div></section>
        </div>`;

    root.addEventListener('click',event=>{const b=event.target.closest('[data-matchup-filter]');if(!b)return;const card=b.closest('.dashboard-war-details'),filter=b.dataset.matchupFilter;card.querySelectorAll('[data-matchup-filter]').forEach(x=>x.setAttribute('aria-pressed',String(x===b)));card.querySelectorAll('[data-matchup-quality]').forEach(row=>row.hidden=!(filter==='all'||filter==='critical'&&row.dataset.matchupQuality==='critical'||filter==='open'&&row.dataset.matchupDone==='false'||filter==='done'&&row.dataset.matchupDone==='true'));});
    if(personal)mountPersonalPerformance(root,personal,now);
    const rosterHistory=rosterHistoryData(store.history?.clanDaily||[],store.history?.events||[],90);
    const daily=rosterHistory.days.map((date,i)=>({date,member_count:rosterHistory.counts[i]}));
    if (membershipAlert && daily.filter(d=>d.member_count!=null).length > 1) {
        const cfg=lineConfig(daily.map(d => fmtDay(d.date)),daily.map(d=>d.member_count),{label:tr("Members"),color:cssVar('--series-1'),yMin:0,yMax:50});
        const dataset=cfg.data.datasets[0];dataset.borderWidth=3;dataset.pointRadius=ctx=>ctx.dataIndex===daily.length-1?5:daily.length>40?0:3;dataset.spanGaps=false;
        dataset.backgroundColor=ctx=>{const {chart}=ctx,area=chart.chartArea,color=cssVar('--series-1');if(!area)return color+'22';const g=chart.ctx.createLinearGradient(0,area.top,0,area.bottom);g.addColorStop(0,color+'55');g.addColorStop(1,color+'04');return g;};
        chart(root.querySelector('#ovMembers'),cfg);
    } else if(membershipAlert) {
        root.querySelector('#ovMembers').parentElement.innerHTML = ("<p class=\"empty\">" + tr("The chart fills in as daily snapshots are collected.") + "</p>");
    }

    const warOption = (w, side, i, multiple=false) => ({
        value:'war'+i,
        label:multiple && w.kind==='cwl' ? tr('CW lineup R{0}',w.round) : tr('War lineup'),
        roster:Array.isArray(w[side]?.members)?w[side].members:[]
    });
    const cleanups = [mountTownHallSummary(root.querySelector('#overviewOwnTH'),{
        clan:c,roster:members(),href:'#/members/composition',dashboard:true,
        usage:recentCWUsage(store.wars,store.history?.warlog||[],c.tag),
        warOptions:dashboardRosterOptions(c,store.wars,store.cwl,store.warPlans.cwlPublished)
    })];
    regularWars.forEach((w,i)=>{if(w.opponent?.tag)cleanups.push(mountTownHallSummary(root.querySelector('#overviewEnemyTH'+i),{clan:w.opponent,roster:w.opponent.members||[],href:clanHref(w.opponent.tag,w.id),dashboard:true}));});
    if(management)cleanups.push(mountOverviewManagement(root.querySelector('#overviewManagement'),history,{historyRoot:root.querySelector('#overviewManagementHistory'),feedRoot:root.querySelector('#dashboardClanFeed'),onScore:(value,state,comparison)=>{const card=root.querySelector('#overviewScore');if(!card)return;card.querySelector('.kpi-value').textContent=value?num(value.score,1)+' / 100':'—';card.querySelector('.kpi-sub').textContent=value?(comparison?signed(Math.round(comparison.delta*10)/10)+(" "+uiText("Pkt. · seit")+" ")+fmtDay(comparison.date):value.count+'/'+members().length+(" "+uiText("bewertet"))):tr(state==='loading'?'Loading…':'Data unavailable');}}));
    cleanups.push(mountClanBenchmark(root.querySelector('#clanBenchmark'),reference=>{const el=root.querySelector('[data-recruitment-body]');if(el)el.innerHTML=recruitmentPolicyHtml(c,members(),store.history?.clanDaily||[],reference);}));
    if(!management&&!personal)cleanups.push(mountMemberClanDevelopment(root.querySelector('#memberClanDevelopment'),{clan:c,history:store.history,wars:store.wars,now}));
    mountOverviewPerformance(root.querySelector('#overviewPerformance'),{wars:store.wars,archiveWars:store.archiveWars,log:store.history?.warlog,tag:c.tag,now});
    if(personal){cleanups.push(mountMemberTargetChanges(root,personal));root.querySelectorAll('[data-dashboard-enemy]').forEach(button=>button.addEventListener('click',()=>{const war=[...store.wars,...store.cwl.flatMap(s=>s.wars||[])].find(w=>w.id===button.dataset.dashboardEnemyWar);const enemy=war?.opponent?.members?.find(m=>m.tag===button.dataset.dashboardEnemy);const own=war?.clan?.members?.find(m=>m.tag===personal.tag);if(enemy){let odds=null;try{odds=memberOdds(war);}catch{}openLiveOpponent(war,enemy.tag,own?targetDifficulty(own,enemy,odds):null);}}));root.querySelectorAll('[data-dashboard-task-war]').forEach(button=>button.addEventListener('click',()=>{const round=button.dataset.dashboardTaskRound;const nav=round&&root.querySelector('[data-dashboard-round="'+round+'"]');if(nav){nav.click();root.querySelector('[data-dashboard-round-body]')?.scrollIntoView({block:'start',behavior:'smooth'});}else{const target=[...root.querySelectorAll('[data-overview-war]')].find(e=>e.dataset.overviewWar===button.dataset.dashboardTaskWar);if(target)target.scrollIntoView({block:'start',behavior:'smooth'});else if(round&&button.dataset.dashboardTaskSeason)location.hash='#/cwl/'+encodeURIComponent(button.dataset.dashboardTaskSeason)+'/round-'+round;else if(!round)location.hash='#/wars/'+encodeURIComponent(button.dataset.dashboardTaskWar);}}));}
    if(liveSeason)cleanups.push(mountDashboardCwlRounds(root.querySelector('#dashboardCwlRounds'),liveSeason,c,personal,now));
    if(management){const season=store.cwl.find(s=>s.state!=='ended'&&s.group?.state!=='ended')?.season||new Date(now).toISOString().slice(0,7);let alive=true;fetch('api/cwl-plans/'+encodeURIComponent(season),{cache:'no-store'}).then(r=>r.ok?r.json():null).then(doc=>{if(!alive||!doc?.plan)return;const target=root.querySelector('#overviewOwnTH');if(!target?.isConnected)return;cleanups[0]();cleanups[0]=mountTownHallSummary(target,{clan:c,roster:members(),href:'#/members/composition',dashboard:true,warOptions:dashboardRosterOptions(c,store.wars,store.cwl,store.warPlans.cwlPublished,doc.plan,season)});}).catch(()=>{});cleanups.push(()=>{alive=false;});}
    bindCwlLineupFilters(root);
    root.addEventListener('click',e=>{const b=e.target.closest(uiText("[data-war-enemy]"));if(!b)return;const w=store.wars.find(w=>w.id===b.dataset.warId),own=w?.clan?.members?.find(m=>m.tag===b.dataset.warAttacker),enemy=w?.opponent?.members?.find(m=>m.tag===b.dataset.warEnemy);if(!own||!enemy)return;let odds=null;try{odds=memberOdds(w);}catch{}openLiveOpponent(w,enemy.tag,targetDifficulty(own,enemy,odds));});
    fillPredictions(root);
    cleanups.push(startCountdowns(root));
    return ()=>cleanups.forEach(fn=>fn());
}

// Five departures in seven days or a net loss of five from a verified recent snapshot.
export function showMembershipTrend(count,daily=[],events=[],now=Date.now()){
    if(count<35)return true;
    const week=now-7*86400000;
    const recent=daily.filter(d=>time(d.date)>=week&&time(d.date)<=now&&Number.isInteger(d.member_count));
    return recent.some(d=>d.member_count-count>=5)||events.filter(e=>e.type==='leave'&&time(e.date||e.at)>=week&&time(e.date||e.at)<=now).length>=5;
}
function eventRaidCard(info){
    const r=info?.raid;
    const live=info?.live?liveRaidMetrics(r,members()):null;
    const freshness=info?.live&&r.snapshotUpdatedAt&&Date.now()-Date.parse(r.snapshotUpdatedAt)>30*60000?(" "+uiText("· Datenstand veraltet")):'';
    const sub=!info?tr(store.dataAvailability?.raids===false?'Data unavailable':'No raid weekends recorded yet'):info.live?tr('Ends in')+' <span data-countdown="'+time(r.endTime)+'">'+countdown(time(r.endTime))+'</span>':tr('Last completed weekend')+' · '+fmtDay(new Date(time(r.startTime)));
    return `<section class="card overview-event-card"><div class="card-head"><div><h2 class="card-title">${tr('Raid Weekends')}</h2><p class="card-sub">${sub}${freshness}</p>${store.clan?.capitalLeague?`<p class="card-sub league-context">${leagueDisplay(store.clan.capitalLeague,'capital',24)} · ${num(store.clan.clanCapitalPoints)} ${tr('Capital trophies')}</p>`:''}</div><a class="btn" href="#/raids">${tr('Details')}</a></div>${info?`<div class="dashboard-event-lead"><span class="note">${tr('Capital gold')}</span><strong>${num(r.capitalTotalLoot)}</strong></div><div class="overview-event-metrics">${kpi(tr('Participants'),info.live?live?num(live.participants)+' / '+num(live.rosterCount):'—':num(info.participants))}${kpi(tr('Attacks'),info.live?live?num(live.used)+' / '+num(live.potential):'—':num(r.totalAttacks))}${info.live?kpi(uiText("Offen"),live?.remaining==null?'—':(live.minimum?'≥ ':'')+num(live.remaining),uiText("Aktueller Kader")):''}</div>${info.live&&live&&live.potential>0?`<div class="dashboard-event-progress"><span class="note">${uiText("Angriffsfortschritt · Potenzial inkl. Bonus")}</span><strong>${num(100*live.used/live.potential,1)}% · ${num(live.done)} / ${num(live.rosterCount)} aktuell erledigt}</strong></div><div class="overview-meter"><i style="width:${Math.min(100,100*live.used/live.potential)}%"></i></div><p class="note">${live.notStarted} ${uiText("nicht begonnen ·")} ${live.started} ${uiText("begonnen")}${live.unknown?' · '+live.unknown+(" "+uiText("unklar")):''}${live.outside?' · '+live.outsideAttacks+(" "+uiText("Angriffe ehemaliger/externer Spieler")):''}</p>`:''}`:''}</section>`;
}
function eventGamesCard(info){
    const sub=!info?tr(store.dataAvailability?.games===false?'Data unavailable':'No Clan Games tracked yet'):(info.live?'Live':info.partial?uiText("Historischer Stand · unvollständig"):tr('Last completed Clan Games'))+' · '+fmtSeason(info.season.season);
    const {tiers,confirmed}=gameRewardTiers(info?.season);
    const value=info?.points??info?.observedPoints;
    const reached=value==null?null:tiers.filter(t=>value>=t).length;
    const target=tiers.at(-1),progress=value==null?null:Math.min(100,100*value/target);
    const prefix=info?.partial?'≥ ':'';
    return `<section class="card overview-event-card"><div class="card-head"><div><h2 class="card-title">${tr('Clan Games')}</h2><p class="card-sub">${sub}</p></div><a class="btn" href="#/games${info?'/'+esc(info.season.season):''}">${tr('Details')}</a></div>${info?`<div class="dashboard-event-lead"><span class="note">${uiText("Erfasste Punkte")}</span><strong>${value==null?'—':prefix+num(value)} <small>/ ${num(target)} ${confirmed?'':(" "+uiText("(Richtwert)"))}</small></strong></div><div class="overview-event-metrics">${kpi(tr('Participants'),info.rosterCount==null?'—':num(info.playedEligible)+' / '+num(info.rosterCount),info.knownEligible==null?uiText("Startkader unbekannt"):num(info.knownEligible)+(" "+uiText("erfasst")))}${kpi(tr('Reward tiers'),reached==null?'—':prefix+reached+' / '+tiers.length)}${kpi(uiText("Fehlend"),value==null||info.partial||!confirmed?'—':num(Math.max(0,target-value)))}</div>${progress==null?'':`<div class="dashboard-event-progress"><span class="note">${uiText("Erfasster Fortschritt")}</span><strong>${prefix+num(progress,1)}%</strong></div><div class="bar-track" role="progressbar" aria-label="${uiText("Erfasster Fortschritt")}" aria-valuenow="${progress}" aria-valuemin="0" aria-valuemax="100"><div class="bar-fill" style="width:${progress}%"></div></div><div class="dashboard-games-tiers" aria-label="${uiText("Belohnungsstufen")}">${tiers.map((threshold,i)=>`<div class="${value>=threshold?'reached':''}"><span>${uiText("Stufe")} ${i+1}</span><strong>${num(threshold)}</strong></div>`).join('')}</div>`}<p class="note">${confirmed?uiText("Bestätigte Eventgrenzen"):uiText("Richtwerte · Eventgrenzen nicht bestätigt")} ${uiText("· API-Erfolgsdifferenz, kein offizieller Clanpunktestand.")}</p>`:''}</section>`;
}

function overviewResult(e){
    const href=e.id?'#/wars/'+encodeURIComponent(e.id):'#/wars/history';
    const date=Number.isFinite(time(e.endTime))?fmtDay(new Date(time(e.endTime))):'—';
    const result=e.result?resultBadge(e.result):'<span class="badge warn">'+tr('Unconfirmed')+'</span>';
    return `<a class="overview-result dashboard-result-${e.result||'unknown'}" href="${href}"><span class="overview-result-icon">${e.opponent?.badgeUrls?.small?`<img src="${esc(assetUrl(e.opponent.badgeUrls.small))}" alt="">`:'—'}</span><span class="overview-result-name"><strong>${esc(e.opponent?.name||tr('Unknown'))}</strong><small>${e.kind==='cwl'?'CWL'+(e.round?' R'+e.round:''):'CW'} · ${date} · ${num(e.teamSize)} vs ${num(e.teamSize)}</small></span><strong class="overview-result-score">${num(e.clanStars)} <span>:</span> ${num(e.oppStars)} <small>★</small></strong><span class="overview-result-status">${result}</span></a>`;
}

export function dashboardRosterOptions(clan,wars,seasons,published={},draft=null,draftSeason=null){
    const active=activeOverviewWars(wars,Date.now(),clan.tag),season=seasons.find(s=>active.some(w=>w.season===s.season))||seasons.find(s=>s.season===draftSeason)||(!draftSeason?seasons[0]:null);
    const key=season?.season||draftSeason,group=season?.group;
    const registered=group?.clans?.find(c=>c.tag===clan.tag)?.members||[];
    const known=new Map([...(clan.memberList||[]),...registered].map(m=>[m.tag,m]));
    const release=published[key]?.published,plan=draft&&draftSeason===key?reconcileRegisteredRoster(draft,clan.tag,group):null;
    const asRoster=tags=>(tags||[]).map(tag=>known.get(tag)||{tag});
    const currentCw=active.find(w=>w.kind!=='cwl'&&w.clan?.tag===clan.tag&&w.clan.members?.length);
    const options=currentCw?[{value:currentCw.id,label:uiText("Aktueller CW"),roster:currentCw.clan.members}]:[];
    const roster=registered.length?registered:asRoster(plan?.manualRoster?.tags||release?.selected);
    if(roster.length)options.push({value:'cwl',label:(uiText("CWL-Kader ·")+" ")+key,roster});
    for(let round=1;round<=7;round++){
        const w=wars.find(w=>w.kind==='cwl'&&w.season===key&&w.round===round&&w.clan?.tag===clan.tag);
        const actual=w?.clan?.members, tags=plan?.lineups?.[round]||release?.lineups?.[round];
        if(actual?.length&&actual.length===w?.teamSize)options.push({value:'r'+round,label:'CWL R'+round+(" "+uiText("· Spielkader")),roster:actual});
        else if(tags?.length)options.push({value:'r'+round,label:'CWL R'+round+(" "+uiText("· vorläufig")),roster:asRoster(tags)});
    }
    return options;
}
export function leagueDistribution(roster){
    const groups=new Map();
    for(const m of roster){const raw=m.leagueTier||m.league;const id=raw?.id;const l=Number.isInteger(id)&&id>=105000000&&leagueAssets.has(id)?{...raw,name:leagueAssets.get(id).name}:raw;const key=l?.id||l?.name||'unknown';const row=groups.get(key)||{l,n:0};row.n++;groups.set(key,row);}
    const rows=[...groups.values()].sort((a,b)=>leagueRank(b.l)-leagueRank(a.l));
    const ranked=rows.filter(r=>Number.isInteger(r.l?.id)&&r.l.id>105000000&&r.l.id<=105000036);
    const total=roster.length,known=ranked.reduce((n,r)=>n+r.n,0),max=Math.max(1,...ranked.map(r=>r.n));
    const levels=ranked.flatMap(r=>Array(r.n).fill(r.l.id)).sort((a,b)=>b-a);
    const median=levels[Math.floor((levels.length-1)/2)],peak=ranked[0]?.l;
    const label=l=>esc(l?leagueName(l.name||leagueAssets.get(l.id)?.name||'—'):uiText("Unbekannt"));
    const display=l=>l?leagueDisplay(l,'player',28):'—';
    const medianLeague=median?{id:median,name:leagueAssets.get(median)?.name}:null;
    const mode=ranked.slice().sort((a,b)=>b.n-a.n||leagueRank(b.l)-leagueRank(a.l))[0];
    const metrics=`<div class="league-kpi-grid"><div><span class="note">${uiText("Rangspieler")}</span><strong>${known}<small> / ${total}</small></strong></div><div><span class="note">Median</span><strong>${display(medianLeague)}</strong></div><div><span class="note">${uiText("Höchste Liga")}</span><strong>${display(peak)}</strong></div></div>`;
    const low=levels.at(-1),high=levels[0];
    const axis=low?Array.from({length:high-low+1},(_,i)=>{const id=low+i;return {l:{id,name:leagueAssets.get(id)?.name},n:ranked.find(r=>r.l.id===id)?.n||0};}):[];
    const other=rows.filter(r=>!ranked.includes(r));
    const share=n=>num(total?100*n/total:0,1)+'%';
    const chartMax=Math.max(4,Math.ceil(max/4)*4);
    const medianId=medianLeague?.id;
    const chart=axis.length?`<div class="league-chart-heading"><strong>${uiText("Spieler je Liga")}</strong><span class="note">${uiText("Niedriger Rang → höherer Rang")}</span></div><div class="league-chart-plot"><div class="league-chart-scale" aria-hidden="true">${[chartMax,chartMax*.75,chartMax*.5,chartMax*.25,0].map(n=>`<span>${n}</span>`).join('')}</div><div class="league-histogram" style="--league-columns:${axis.length}">${axis.map(({l,n})=>`<div class="league-histogram-column" data-median="${l.id===medianId}" data-mode="${l.id===mode?.l.id}" title="${label(l)} · ${n} ${uiText("Spieler ·")} ${share(n)}"><strong>${n}<small>${share(n)}</small></strong><div class="league-histogram-track"><i style="height:${100*n/chartMax}%"></i></div>${leagueIconHtml(l,'player',28)}<small class="league-rank-label">${label(l)}</small></div>`).join('')}</div></div><div class="league-chart-legend"><span><i class="league-median-key"></i>Median</span><span><i class="league-mode-key"></i>${uiText("Häufigste Liga")}</span></div>`:("<p class=\"note\">"+uiText("Keine bestätigten aktuellen Rangligen verfügbar. Weitere Ligaangaben siehe unten.")+"</p>");
    return `<section class="card dashboard-roster dashboard-league-card"><div class="card-head"><div><h2 class="card-title">${uiText("Ligaverteilung")}</h2><p class="card-sub">${uiText("Rangstruktur des Kaders · Anzahl und Anteil")}</p></div><a class="btn" href="#/members/composition">Details</a></div>${metrics}${chart}${other.length?`<div class="league-unranked"><p class="note">${uiText("Andere / nicht bestätigte Rangligen")}</p>${other.map(({l,n})=>`<div class="dashboard-league-other-row"><span>${leagueIconHtml(l,'player',24)} ${label(l)}</span><div class="overview-meter"><i style="width:${total?100*n/total:0}%"></i></div><strong>${n} · ${share(n)}</strong></div>`).join('')}</div>`:''}<p class="note">${uiText("Ligen nach Rang, einschließlich unbesetzter Stufen. Anteile am gesamten Kader; Median aus bekannten Rangspielern.")}</p></section>`;

}


function rateVisual(rate,previous){
    if(rate==null)return '';
    const delta=previous==null?null:(rate-previous)*100;
    return `<div class="dashboard-kpi-visual"><div class="overview-meter"><i style="width:${100*rate}%"></i></div>${delta==null?'':`<span class="${delta>0?'up':delta<0?'down':'muted'}" title="${uiText("Gegenüber den vorherigen 30 Tagen")}">${signed(Math.round(delta*10)/10)} PP</span>`}</div>`;
}
