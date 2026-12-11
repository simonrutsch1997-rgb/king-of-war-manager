import {departedWarMembers} from '../war-availability.js';
import {mountMemberClanDevelopment} from './memberClanDevelopment.js';
import {personalMember} from '../member-live-dashboard.js';
import {memberTasksHtml,memberPerformanceHtml,memberTargetsHtml,mountMemberTargets} from './memberLiveDashboard.js';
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
    const active=activeOverviewWars(store.wars,now);
    const raidInfo=overviewRaid(store.raids,now),gamesInfo=overviewGames(store.games?.seasons,now);
    const management=store.session?.shared===true;
    const personal=personalMember(store.session,members());
    const cwRecent=history.filter(e=>e.kind==='regular'&&e.result&&e.phase==='ended').slice(0,30);
    const form = record(cwRecent);
    const rates=summaryRates(store.wars,store.history?.warlog,c.tag,[],now);
    const md = membershipDelta(30);
    const showScore=canViewMemberValue();
    const priority=overviewPriority({hasWar:active.length>0,management,raidLive:raidInfo?.live,gamesLive:gamesInfo?.live});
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
        wars:active.length?`<section class="overview-section-head"><h2 class="card-title">${tr("Live wars")}</h2></section><div class="overview-war-grid">${active.map((w,i)=>`<div class="stack overview-war-group">${warHero(w,{title:tr("Current war")})}${management&&departedWarMembers(w,c,now).size?`<section class="card"><strong class="down">Kriegsteilnehmer haben den Clan verlassen</strong><p class="note">${w.clan.members.filter(m=>departedWarMembers(w,c,now).has(m.tag)).map(m=>esc(m.name)).join(", ")} · Offene Angriffe bleiben verpflichtend; Prognose und Planung berücksichtigen das Ausfallrisiko.</p></section>`:''}${personal?memberTargetsHtml(personal,now,w.id):''}<details class="card overview-context"><summary>${tr('Opponent roster')} · ${esc(w.opponent.name)}</summary><a class="btn" href="${esc(clanHref(w.opponent.tag,w.id))}">Gegnerclan-Profil</a><div id="overviewEnemyTH${i}"></div></details></div>`).join('')}</div>`:''

    };
    root.innerHTML = `
        <header class="page-head dashboard-hero">
            <div class="dashboard-hero-identity"><img class="dashboard-clan-badge" src="${esc(assetUrl(c.badgeUrls?.medium))}" alt=""><div class="dashboard-hero-copy"><p class="note dashboard-eyebrow">${tr("Overview")}</p><h1 class="page-title">${esc(c.name)}</h1><div class="dashboard-hero-meta"><span>${esc(c.tag)}</span><span>${tr('Level {0}',num(c.clanLevel))}</span><span class="dashboard-hero-league">${leagueDisplay(c.warLeague,'cwl',24)}</span></div></div></div>
        </header>
        <div class="stack overview-dashboard">
            ${personal?memberTasksHtml(personal,now):blocks.roster}
            ${personal?priority.filter(key=>['wars','liveEvents'].includes(key)).map(key=>blocks[key]).join('')+memberPerformanceHtml(personal,now):''}
            <div class="kpis dashboard-kpis${showScore?'':' dashboard-kpis-three'}">
                ${kpi(tr("Members"), `${members().length}<span class="muted" style="font-size:16px;font-weight:600"> / 50</span>`, md ? tr("{0} in the last 30 days", signed(md.delta)) : '', md?.delta < 0 ? 'down' : md?.delta > 0 ? 'up' : '').replace('</div>', '<div class="overview-meter" aria-hidden="true"><i style="width:'+Math.min(100,members().length*2)+'%"></i></div></div>')}
                ${kpi(tr('Avg CW attack usage'),rates.cw.rate==null?'—':num(rates.cw.rate*100,1)+'%',tr('{0} recorded wars · 30 days',rates.cw.count))}
                ${showScore?`<a class="kpi" id="overviewScore" href="#/members/value"><p class="kpi-label">${tr('Clan score')}</p><p class="kpi-value">—</p><p class="kpi-sub">${tr('Loading…')}</p></a>`:''}
                ${kpi(tr("CW win rate"),form.winRate==null?'—':num(form.winRate*100,1)+'%',form.total?tr('{0} recorded CWs',form.total)+' · '+tr('Up to 30 completed CW'):tr('No data'))}
            </div>
            ${priority.filter(key=>!['roster','benchmark','pastEvents',...(personal?['wars','liveEvents']:[])].includes(key)).map(key=>blocks[key]).join('')}
            <div class="overview-results-grid">
                <section class="card" aria-labelledby="recent-h">
                    <div class="card-head"><div><h2 class="card-title" id="recent-h">${tr("Recent results")}</h2><p class="card-sub">${tr("Results include the clan's public war log.")}</p></div>
                    <a class="btn" href="#/wars/history">${tr("All wars")}</a></div>
                    <div class="overview-result-list">${history.filter(e => e.kind==='regular' && (e.phase === 'ended' || e.phase === 'unconfirmed')).slice(0, 6).map(overviewResult).join('') || ("<p class=\"empty\">" + tr("No wars recorded yet.") + "</p>")}</div>
                </section>
                <section class="card" aria-labelledby="members-h">
                    <div class="card-head"><div><h2 class="card-title" id="members-h">${tr("Membership")}</h2><p class="card-sub">${tr("Members per day") + " · 90 " + tr("Days")}</p></div>
                    <a class="btn" href="#/members/history">${tr("Details")}</a></div>
                    <div class="chart-box overview-member-chart"><canvas id="ovMembers" aria-label="${tr("Member count over time")}"></canvas></div>
                </section>
            </div>

            ${priority.filter(key=>['pastEvents'].includes(key)).map(key=>blocks[key]).join('')}
            ${!management?'<div id="memberClanDevelopment"></div>':''}
            ${personal?blocks.roster:''}
            ${blocks.benchmark}
            ${management?'<div id="overviewRecruitment">'+recruitmentPolicyHtml(c,members(),store.history?.clanDaily||[])+'</div>':''}
            <details class="card overview-context"><summary>${tr("Clan details")}</summary><div class="grid-3">
                <section class="card span-2" aria-labelledby="about-h">
                    <h2 class="card-title" id="about-h" style="margin-bottom:10px">${tr("About {0}", esc(c.name))}</h2>
                    <p class="desc">${esc(c.description || '')}</p>
                    <div class="labels" style="margin-top:12px">${(c.labels || []).map(l => `<span class="badge"><img src="${esc(assetUrl(l.iconUrls?.small))}" alt="">${esc(l.name)}</span>`).join('')}</div>
                    <dl class="dl" style="margin-top:16px">
                        <div><dt>${tr("Location")}</dt><dd>${esc(c.location?.name || '—')}</dd></div>
                        <div><dt>${tr("Language")}</dt><dd>${esc(c.chatLanguage?.name || '—')}</dd></div>
                        <div><dt>${tr("War frequency")}</dt><dd>${esc(tr(c.warFrequency || '—'))}</dd></div>
                        <div><dt>${tr("Family friendly")}</dt><dd>${c.isFamilyFriendly ? tr("Yes") : tr("No")}</dd></div>
                    </dl>
                </section>
                <section class="card" aria-labelledby="req-h">
                    <h2 class="card-title" id="req-h" style="margin-bottom:12px">${tr("Clan details")}</h2>
                    <dl class="dl">
                        <div><dt>${tr("War league")}</dt><dd>${leagueDisplay(c.warLeague,"cwl")}</dd></div>
                        <div><dt>${tr("Capital league")}</dt><dd>${leagueDisplay(c.capitalLeague,"capital")}</dd></div>
                        <div><dt>${tr("Capital hall")}</dt><dd>Level ${c.clanCapital?.capitalHallLevel ?? '—'}</dd></div>
                        <div><dt>${tr("All-time wins")}</dt><dd>${num(c.warWins)}</dd></div><div><dt>${tr("Clan points")}</dt><dd>${num(c.clanPoints)}</dd></div>
                        <div><dt>${tr("Min. Town Hall")}</dt><dd>TH${c.requiredTownhallLevel ?? '—'}</dd></div>
                        <div><dt>${tr("Required trophies")}</dt><dd>${num(c.requiredTrophies)}</dd></div>
                    </dl>
                </section>
            </div></details>
        </div>`;

    const daily = (store.history?.clanDaily || []).slice(-90);
    if (daily.length > 1) {
        chart(root.querySelector('#ovMembers'), lineConfig(daily.map(d => fmtDay(d.date)), daily.map(d => d.member_count),
            { label: tr("Members"), color: cssVar('--series-1'), yMin:0, yMax:50 }));
    } else {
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
        warOptions:active.filter(w=>w.clan?.members?.length).map((w,i)=>warOption(w,'clan',i,active.length>1))
    })];
    active.forEach((w,i)=>{if(w.opponent?.tag)cleanups.push(mountTownHallSummary(root.querySelector('#overviewEnemyTH'+i),{clan:w.opponent,roster:[],href:clanHref(w.opponent.tag,w.id),remote:true,usage:recentCWUsage(store.wars,store.history?.warlog||[],w.opponent.tag),warOptions:w.opponent.members?.length?[warOption(w,'opponent',i)]:[]}));});
    if(management)cleanups.push(mountOverviewManagement(root.querySelector('#overviewManagement'),history,{historyRoot:root.querySelector('#overviewManagementHistory'),onScore:(value,state)=>{const card=root.querySelector('#overviewScore');if(!card)return;card.querySelector('.kpi-value').textContent=value?num(value.score,1)+' / 100':'—';card.querySelector('.kpi-sub').textContent=value?tr('{0}/{1} members · {2}% coverage',value.count,members().length,num(value.coverage,0)):tr(state==='loading'?'Loading…':'Data unavailable');}}));
    cleanups.push(mountClanBenchmark(root.querySelector('#clanBenchmark'),reference=>{const el=root.querySelector('#overviewRecruitment');if(el)el.innerHTML=recruitmentPolicyHtml(c,members(),store.history?.clanDaily||[],reference);}));
    if(!management)mountMemberClanDevelopment(root.querySelector('#memberClanDevelopment'),{clan:c,history:store.history,wars:store.wars,now});
    if(personal)mountMemberTargets(root);
    fillPredictions(root);
    cleanups.push(startCountdowns(root));
    return ()=>cleanups.forEach(fn=>fn());
}

function eventRaidCard(info){
    const r=info?.raid;
    const sub=!info?tr(store.dataAvailability?.raids===false?'Data unavailable':'No raid weekends recorded yet'):info.live?tr('Ends in')+' <span data-countdown="'+time(r.endTime)+'">'+countdown(time(r.endTime))+'</span>':tr('Last completed weekend')+' · '+fmtDay(new Date(time(r.startTime)));
    return `<section class="card overview-event-card"><div class="card-head"><div><h2 class="card-title">${tr('Raid Weekends')}</h2><p class="card-sub">${sub}</p>${store.clan?.capitalLeague?`<p class="card-sub league-context">${leagueDisplay(store.clan.capitalLeague,'capital',24)} · ${num(store.clan.clanCapitalPoints)} ${tr('Capital trophies')}</p>`:''}</div><a class="btn" href="#/raids">${tr('Details')}</a></div>${info?`<div class="overview-event-metrics">${kpi(tr('Capital gold'),num(r.capitalTotalLoot))}${kpi(tr('Participants'),num(info.participants))}${kpi(tr('Attacks'),num(r.totalAttacks))}${info.live?kpi(tr('Unused raid attacks'),num(info.remaining),tr('Recorded raid participants only')):''}</div>`:''}</section>`;
}
function eventGamesCard(info){
    const sub=!info?tr(store.dataAvailability?.games===false?'Data unavailable':'No Clan Games tracked yet'): (info.live?tr('Live'):tr('Last completed Clan Games'))+' · '+fmtSeason(info.season.season);
    const reached=info?.points==null?null:TIERS.filter(t=>info.points>=t).length;
    const target=TIERS.at(-1), progress=info?.points==null?null:Math.min(100,100*info.points/target);
    return `<section class="card overview-event-card"><div class="card-head"><div><h2 class="card-title">${tr('Clan Games')}</h2><p class="card-sub">${sub}</p></div><a class="btn" href="#/games">${tr('Details')}</a></div>${info?`<div class="overview-event-metrics">${kpi(tr('Clan points'),num(info.points))}${kpi(tr('Participants'),num(info.participants))}${kpi(tr('Reward tiers'),reached==null?'—':reached+' / '+TIERS.length)}</div>${progress==null?'':`<div class="bar-track" role="progressbar" aria-label="${esc(tr('Clan points'))}" aria-valuenow="${progress}" aria-valuemin="0" aria-valuemax="100"><div class="bar-fill" style="width:${progress}%"></div></div><p class="note">${tr('{0} points to top tier',num(Math.max(0,target-info.points)))}</p>`}`:''}</section>`;
}

function overviewResult(e){
    const href=e.id?'#/wars/'+encodeURIComponent(e.id):'#/wars/history';
    const date=Number.isFinite(time(e.endTime))?fmtDay(new Date(time(e.endTime))):'—';
    const result=e.result?resultBadge(e.result):'<span class="badge warn">'+tr('Unconfirmed')+'</span>';
    return `<a class="overview-result" href="${href}"><span class="overview-result-icon">${e.opponent?.badgeUrls?.small?`<img src="${esc(assetUrl(e.opponent.badgeUrls.small))}" alt="">`:'—'}</span><span class="overview-result-name"><strong>${esc(e.opponent?.name||tr('Unknown'))}</strong><small>${date} · ${num(e.teamSize)} vs ${num(e.teamSize)}</small></span><strong class="overview-result-score">${num(e.clanStars)} <span>:</span> ${num(e.oppStars)}</strong><span class="overview-result-status">${result}</span></a>`;
}
