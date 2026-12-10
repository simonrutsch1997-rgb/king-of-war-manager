import { t as tr } from "../i18n.js";
/**
 * Overview: headline numbers, the current war, recent results and the clan profile.
 */
import { store, members } from '../store.js';
import { esc, assetUrl, num, signed, warPhase, fmtDay, leagueName } from '../util.js';
import { kpi, noDataMessage } from '../ui.js';
import { warHistory, record, membershipDelta } from '../stats.js';
import { chart, lineConfig, cssVar } from '../charts.js';
import { warHero, warRow, fillPredictions, startCountdowns } from './warParts.js';
import { mountTownHallSummary } from './townHallSummary.js';
import { recentCWUsage } from '../attack-usage.js';
import { clanHref } from '../scouting.js';
import { mountOverviewManagement } from './overviewManagement.js';

export function render(root) {
    const c = store.clan;
    if (!c) { root.innerHTML = `<h1 class="sr-only">${tr("Overview")}</h1>${noDataMessage()}`; return; }

    const history = warHistory();
    // Battle day first (during CWL the next round's preparation overlaps it).
    const active = store.wars.filter(w => ['preparation', 'inWar'].includes(warPhase(w))).sort((a, b) => a.startTime.localeCompare(b.startTime));
    const recent = history.filter(e => e.result).slice(0, 10);
    const form = record(recent);
    const md = membershipDelta(30);
    const raid = store.raids.find(r => r.state === 'ended') || store.raids[0];
    const total = (c.warWins || 0) + (c.warLosses || 0) + (c.warTies || 0);

    root.innerHTML = `
        <div class="page-head">
            <div><h1 class="page-title">${tr("Overview")}</h1><p class="page-sub">${esc(c.name)} · ${esc(c.warLeague ? leagueName(c.warLeague.name) : tr("Unranked"))}</p></div>
        </div>
        <div class="stack">
            <div class="kpis">
                ${kpi(tr("Members"), `${members().length}<span class="muted" style="font-size:16px;font-weight:600"> / 50</span>`, md ? tr("{0} in the last 30 days", signed(md.delta)) : '', md?.delta < 0 ? 'down' : md?.delta > 0 ? 'up' : '')}
                ${kpi(tr("Recent form"), recent.length ? `${form.win}–${form.loss}${form.draw ? `–${form.draw}` : ''}` : '—', recent.length ? tr("last {0} wars (W–L{1})", recent.length, form.draw ? tr("–D") : '') : '')}
                ${kpi(tr("All-time wins"), num(c.warWins), total ? tr("{0}% win rate · {1} streak", Math.round(c.warWins / total * 100), c.warWinStreak || 0) : '')}
                ${kpi(tr("Capital gold"), raid ? num(raid.capitalTotalLoot) : '—', raid ? raid.state === 'ongoing' ? tr("this raid weekend") : tr("last raid weekend") : '')}
            </div>

            <div id="overviewOwnTH"></div>
            ${active.map((w,i) => `<div class="stack">${warHero(w, { title: tr("Current war") })}<div id="overviewEnemyTH${i}"></div></div>`).join('')}

            <div id="overviewManagement"></div>

            <div class="grid-3">
                <section class="card span-2" aria-labelledby="recent-h">
                    <div class="card-head"><div><h2 class="card-title" id="recent-h">${tr("Recent wars")}</h2><p class="card-sub">${tr("Results include the clan's public war log.")}</p></div>
                    <a class="btn" href="#/wars/history">${tr("All wars")}</a></div>
                    <div class="list">${history.filter(e => e.phase === 'ended' || e.phase === 'unconfirmed').slice(0, 6).map(warRow).join('') || ("<p class=\"empty\">" + tr("No wars recorded yet.") + "</p>")}</div>
                </section>
                <section class="card" aria-labelledby="members-h">
                    <div class="card-head"><div><h2 class="card-title" id="members-h">${tr("Membership")}</h2><p class="card-sub">${tr("Members per day")}</p></div>
                    <a class="btn" href="#/reports/membership">${tr("Report")}</a></div>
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
                        <div><dt>${tr("War league")}</dt><dd>${esc(c.warLeague ? leagueName(c.warLeague.name) : '—')}</dd></div>
                        <div><dt>${tr("Capital league")}</dt><dd>${esc(c.capitalLeague ? leagueName(c.capitalLeague.name) : '—')}</dd></div>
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
    if(store.session?.shared===true)cleanups.push(mountOverviewManagement(root.querySelector('#overviewManagement'),history));
    fillPredictions(root);
    cleanups.push(startCountdowns(root));
    return ()=>cleanups.forEach(fn=>fn());
}
