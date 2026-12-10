import {leagueDisplay} from '../league-display.js';
import { t as tr } from "../i18n.js";
/**
 * Overview: headline numbers, the current war, recent results and the clan profile.
 */
import { store, members } from '../store.js';
import { esc, assetUrl, num, signed, fmtDay, fmtSeason, leagueName, countdown } from '../util.js';
import { kpi, noDataMessage } from '../ui.js';
import { warHistory, record, membershipDelta } from '../stats.js';
import { chart, lineConfig, cssVar } from '../charts.js';
import { warHero, warRow, fillPredictions, startCountdowns } from './warParts.js';
import { mountTownHallSummary } from './townHallSummary.js';
import { recentCWUsage } from '../attack-usage.js';
import { clanHref } from '../scouting.js';
import { mountOverviewManagement } from './overviewManagement.js';
import {activeOverviewWars,openWarAttacks,overviewRaid,overviewGames} from '../overview-events.js';
import {TIERS} from './games.js';
import {mountClanBenchmark} from './clanBenchmark.js';
import {time} from '../overview-management.js';

export function render(root) {
    const c = store.clan;
    if (!c) { root.innerHTML = `<h1 class="sr-only">${tr("Overview")}</h1>${noDataMessage()}`; return; }

    const history = warHistory();
    // Battle day first (during CWL the next round's preparation overlaps it).
    const now=Date.now();
    const active=activeOverviewWars(store.wars,now);
    const raidInfo=overviewRaid(store.raids,now),gamesInfo=overviewGames(store.games?.seasons,now);
    const management=store.session?.shared===true;
    const recent = history.filter(e => e.result).slice(0, 10);
    const form = record(recent);
    const md = membershipDelta(30);
    const raid = raidInfo?.raid;
    const total = (c.warWins || 0) + (c.warLosses || 0) + (c.warTies || 0);

    root.innerHTML = `
        <div class="page-head dashboard-hero">
            <div class="dashboard-hero-identity"><img src="${esc(assetUrl(c.badgeUrls?.medium))}" alt=""><div><p class="note dashboard-eyebrow">${tr("Overview")}</p><h1 class="page-title">${esc(c.name)}</h1><p class="page-sub">${esc(c.tag)} · ${c.warLeague?leagueDisplay(c.warLeague,"cwl",24):tr("Unranked")}</p></div></div><div class="dashboard-hero-form"><span class="note">${tr("Recent form")}</span><div class="dashboard-form-dots">${recent.map(w=>`<span class="form-${esc(w.result)}" title="${esc(tr(w.result))}">${w.result==='win'?'✓':w.result==='loss'?'×':'–'}</span>`).join('')||'—'}</div></div>
        </div>
        <div class="stack overview-dashboard">
            <div class="kpis dashboard-kpis">
                ${kpi(tr("Members"), `${members().length}<span class="muted" style="font-size:16px;font-weight:600"> / 50</span>`, md ? tr("{0} in the last 30 days", signed(md.delta)) : '', md?.delta < 0 ? 'down' : md?.delta > 0 ? 'up' : '')}
                ${kpi(tr("Recent form"), recent.length ? `${form.win}–${form.loss}${form.draw ? `–${form.draw}` : ''}` : '—', recent.length ? tr("last {0} wars (W–L{1})", recent.length, form.draw ? tr("–D") : '') : '')}
                ${kpi(tr("All-time wins"), num(c.warWins), total ? tr("{0}% win rate · {1} streak", Math.round(c.warWins / total * 100), c.warWinStreak || 0) : '')}
                ${kpi(tr("Capital gold"), raid ? num(raid.capitalTotalLoot) : '—', raid ? raid.state === 'ongoing' ? tr("this raid weekend") : tr("last raid weekend") : '')}
            </div>

            <div id="overviewOwnTH"></div>
            <section class="overview-section-head"><h2 class="card-title">${tr("Live wars")}</h2><div class="row-wrap"><a class="btn" href="#/wars">CW</a><a class="btn" href="#/cwl">CWL</a></div></section>
            ${active.map((w,i) => `<div class="stack"><div class="overview-war-label"><h3 class="card-title">${w.kind==='cwl'?tr('CWL · Round {0}',w.round??'—'):tr('Current war')} · ${esc(w.opponent?.name||'—')}</h3></div>${warHero(w, { title: tr("Current war") })}<div class="card overview-war-attacks"><div><span class="note">${tr('Our open attacks')}</span><strong>${num(openWarAttacks(w))}</strong></div><div><span class="note">${tr('Opponent open attacks')}</span><strong>${num(openWarAttacks(w,'opponent'))}</strong></div></div><div id="overviewEnemyTH${i}"></div></div>`).join('')||`<p class="card empty">${tr(store.dataAvailability?.wars===false?"Data unavailable":"No active CW or CWL recorded.")}</p>`}
            ${management?'<div id="overviewManagement"></div>':''}
            <section class="overview-section-head"><h2 class="card-title">${tr("Clan events")}</h2></section>
            <div class="grid-2">
                ${eventRaidCard(raidInfo)}
                ${eventGamesCard(gamesInfo)}
            </div>
            <section class="card clan-benchmark-card" id="clanBenchmark"></section>
            <section class="overview-section-head"><h2 class="card-title">${tr("Clan development")}</h2></section>

            <div class="grid-3">
                <section class="card span-2" aria-labelledby="recent-h">
                    <div class="card-head"><div><h2 class="card-title" id="recent-h">${tr("Recent wars")}</h2><p class="card-sub">${tr("Results include the clan's public war log.")}</p></div>
                    <a class="btn" href="#/wars/history">${tr("All wars")}</a></div>
                    <div class="list">${history.filter(e => e.phase === 'ended' || e.phase === 'unconfirmed').slice(0, 6).map(warRow).join('') || ("<p class=\"empty\">" + tr("No wars recorded yet.") + "</p>")}</div>
                </section>
                <section class="card" aria-labelledby="members-h">
                    <div class="card-head"><div><h2 class="card-title" id="members-h">${tr("Membership")}</h2><p class="card-sub">${tr("Members per day")}</p></div>
                    <a class="btn" href="#/members/history">${tr("Report")}</a></div>
                    <div class="chart-box sm"><canvas id="ovMembers" aria-label="${tr("Member count over time")}"></canvas></div>
                </section>
            </div>

            <div class="grid-3">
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
                        <div><dt>${tr("Clan points")}</dt><dd>${num(c.clanPoints)}</dd></div>
                        <div><dt>${tr("Min. Town Hall")}</dt><dd>TH${c.requiredTownhallLevel ?? '—'}</dd></div>
                        <div><dt>${tr("Required trophies")}</dt><dd>${num(c.requiredTrophies)}</dd></div>
                    </dl>
                </section>
            </div>
        </div>`;

    const daily = store.history?.clanDaily || [];
    if (daily.length > 1) {
        chart(root.querySelector('#ovMembers'), lineConfig(daily.map(d => fmtDay(d.date)), daily.map(d => d.member_count),
            { label: tr("Members"), color: cssVar('--series-1') }));
    } else {
        root.querySelector('#ovMembers').parentElement.innerHTML = ("<p class=\"empty\">" + tr("The chart fills in as daily snapshots are collected.") + "</p>");
    }

    const warOption = (w, side, i, multiple=false) => ({
        value:'war'+i,
        label:multiple && w.kind==='cwl' ? tr('CW lineup R{0}',w.round) : tr('War lineup'),
        roster:Array.isArray(w[side]?.members)?w[side].members:[]
    });
    const cleanups = [mountTownHallSummary(root.querySelector('#overviewOwnTH'),{
        clan:c,roster:members(),href:clanHref(c.tag,'overview'),
        usage:recentCWUsage(store.wars,store.history?.warlog||[],c.tag),
        warOptions:active.filter(w=>w.clan?.members?.length).map((w,i)=>warOption(w,'clan',i,active.length>1))
    })];
    active.forEach((w,i)=>{
        if(!w.opponent?.tag)return;
        cleanups.push(mountTownHallSummary(root.querySelector('#overviewEnemyTH'+i),{
            clan:w.opponent,roster:[],href:clanHref(w.opponent.tag,w.id),remote:true,
            usage:recentCWUsage(store.wars,store.history?.warlog||[],w.opponent.tag),
            warOptions:w.opponent.members?.length?[warOption(w,'opponent',i)]:[]
        }));
    });
    if(management)cleanups.push(mountOverviewManagement(root.querySelector('#overviewManagement'),history));
    cleanups.push(mountClanBenchmark(root.querySelector('#clanBenchmark')));
    fillPredictions(root);
    cleanups.push(startCountdowns(root));
    return ()=>cleanups.forEach(fn=>fn());
}

function eventRaidCard(info){
    const r=info?.raid;
    const sub=!info?tr(store.dataAvailability?.raids===false?'Data unavailable':'No raid weekends recorded yet'):info.live?tr('Ends in')+' <span data-countdown="'+time(r.endTime)+'">'+countdown(time(r.endTime))+'</span>':tr('Last completed weekend')+' · '+fmtDay(new Date(time(r.startTime)));
    return `<section class="card overview-event-card"><div class="card-head"><div><h2 class="card-title">${tr('Raid Weekends')}</h2><p class="card-sub">${sub}</p>${store.clan?.capitalLeague?`<p class="card-sub league-context">${leagueDisplay(store.clan.capitalLeague,'capital',24)} · ${num(store.clan.clanCapitalPoints)} ${tr('Capital trophies')}</p>`:''}</div><a class="btn" href="#/raids">${tr('Details')}</a></div>${info?`<div class="kpis">${kpi(tr('Capital gold'),num(r.capitalTotalLoot))}${kpi(tr('Participants'),num(info.participants))}${kpi(tr('Attacks'),num(r.totalAttacks))}${info.live?kpi(tr('Unused raid attacks'),num(info.remaining),tr('Recorded raid participants only')):''}</div>`:''}</section>`;
}
function eventGamesCard(info){
    const sub=!info?tr(store.dataAvailability?.games===false?'Data unavailable':'No Clan Games tracked yet'): (info.live?tr('Live'):tr('Last completed Clan Games'))+' · '+fmtSeason(info.season.season);
    const reached=info?.points==null?null:TIERS.filter(t=>info.points>=t).length;
    const target=TIERS.at(-1), progress=info?.points==null?null:Math.min(100,100*info.points/target);
    return `<section class="card overview-event-card"><div class="card-head"><div><h2 class="card-title">${tr('Clan Games')}</h2><p class="card-sub">${sub}</p></div><a class="btn" href="#/games">${tr('Details')}</a></div>${info?`<div class="kpis">${kpi(tr('Clan points'),num(info.points))}${kpi(tr('Participants'),num(info.participants))}${kpi(tr('Reward tiers'),reached==null?'—':reached+' / '+TIERS.length)}</div>${progress==null?'':`<div class="bar-track" role="progressbar" aria-label="${esc(tr('Clan points'))}" aria-valuenow="${progress}" aria-valuemin="0" aria-valuemax="100"><div class="bar-fill" style="width:${progress}%"></div></div><p class="note">${tr('{0} points to top tier',num(Math.max(0,target-info.points)))}</p>`}`:''}</section>`;
}
