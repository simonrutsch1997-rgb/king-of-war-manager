import {gameObservation,gameTotals,GAME_MAX_POINTS,GAME_BONUS_POINTS,GAME_TIERS,gameRewardTiers} from '../event-evidence.js';
import {gamesTasks} from '../operational.js';
import {taskCard} from './operational.js';
import {eventNav} from './event-nav.js';
import { t as tr, locale } from "../i18n.js";
/**
 * Clan Games: each member's points per season, read from their Games Champion
 * achievement. Seasons are detected, not scheduled: one starts when anyone's
 * value rises and ends after 36 h without a change (see worker/games.js).
 * Route: #/games or #/games/<YYYY-MM>
 */
import { store, members, apiPost } from '../store.js';
import { esc, num, thImg, fmtSeason, timeAgo } from '../util.js';
import { select, bindSelect, kpi, mountTable, tableData, exportButtons, noDataMessage } from '../ui.js';
import { exportExcel, exportPdf, bindExports } from '../export.js';

/** Most points one player can earn in a Clan Games (past BONUS_POINTS they only add to the clan total). */
export const MAX_POINTS = GAME_MAX_POINTS;
/** Points that earn a player the bonus reward. */
export const BONUS_POINTS = GAME_BONUS_POINTS;
/** Clan points needed to unlock each reward tier. */
export const TIERS = GAME_TIERS;

const fmtTime = (iso) => new Date(iso).toLocaleString(locale, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });

export const isLive = (season) => !season.end;

/** One table row per player read in `season`. */
export function playerRows(season) {
    const start = Date.parse(season.start);
    return (season.players||[]).map(p => ({
        ...p,
        ...gameObservation(p,season),
        // No reading from before the games started: points from before the first one aren't counted.
        late: Date.parse(p.startAt) >= start, partial:p.continuous===false
    }));
}

function statusBadges(r, live) {
    const out = [];
    if (r.points >= BONUS_POINTS) out.push(`<span class="badge gold" title="${tr("{0}+ points: earned the bonus reward", num(BONUS_POINTS))}">${tr("Bonus earned")}</span>`);
    if (r.points >= MAX_POINTS) out.push(`<span class="badge draw" title="${tr("Reached the {0}-point cap", num(MAX_POINTS))}">${tr("Maxed")}</span>`);
    else if (r.points === 0 && (live&&!r.partial||r.complete)) out.push(live ? ("<span class=\"badge draw\">" + tr("Not started") + "</span>") : ("<span class=\"badge loss\">" + tr("No points") + "</span>"));
    if (r.partial&&!r.late) out.push('<span class="badge warn">Erfassung unvollständig</span>');
    if (r.late) out.push(("<span class=\"badge warn\" title=\"" + tr("First read after the games started: points earned before then are not counted") + "\">" + tr("Joined late") + "</span>"));
    if (!r.inClan) out.push(("<span class=\"badge draw\">" + tr("Left clan") + "</span>"));
    return out.join(' ');
}

const statusText = (r, live) => [
    r.points >= MAX_POINTS ? tr("Bonus earned, maxed") : r.points >= BONUS_POINTS ? tr("Bonus earned") : r.points === 0 && (live&&!r.partial||r.complete) ? (live ? tr("Not started") : tr("No points")) : '',
    r.partial&&!r.late?'Erfassung unvollständig':'', r.late ? tr("Joined late") : '', !r.inClan ? tr("Left clan") : ''
].filter(Boolean).join(', ');

function tiersHtml(total,tiers,confirmed) {
    const reached = tiers.filter(t => total >= t).length;
    const next = tiers[reached];
    return `<section class="card" aria-labelledby="tiers-h">
        <div class="card-head"><div><h2 class="card-title" id="tiers-h">${tr("Reward tiers")}</h2>
            <p class="card-sub">${reached === tiers.length ? tr("Every tier unlocked") : tr("{0} points to tier {1}", num(next - total), reached + 1)}</p></div></div>
        <ol class="tiers">${tiers.map((t, i) => {
            const from = tiers[i - 1] || 0;
            const fill = Math.min(1, Math.max(0, (total - from) / (t - from)));
            return `<li class="${total >= t ? 'reached' : ''}">
                <div class="bar-track" aria-hidden="true"><div class="bar-fill" style="width:${fill * 100}%"></div></div>
                <span class="tier-name">${tr("Tier {0}", i + 1)}${total >= t ? ("<span class=\"sr-only\"> " + tr("(unlocked)") + "</span>") : ''}</span>
                <span class="tier-pts">${num(t)}</span></li>`;
        }).join('')}</ol></section>`;
}

export function render(root, { season: wanted }) {
    if (!store.clan) { root.innerHTML = `<h1 class="sr-only">${tr("Clan Games")}</h1>${noDataMessage()}`; return; }
    const data = store.games || { seasons: [] };
    const howto = tr("Clash of Clans doesn't publish Clan Games scores, so each member's points are worked out from their <b>Games Champion</b> achievement, which counts every Clan Games point they have earned and only moves while Clan Games run. Everyone is read every 6 hours; when anyone's value rises the games have started, each member's last reading from before then is their baseline, and they are read every 30 minutes until nobody's value has changed for 36 hours.");

    if (!data.seasons.length) {
        root.innerHTML = `<div class="page-head"><h1 class="page-title">${tr("Clan Games")}</h1></div>
            ${eventNav('games','current')}<div class="card empty"><strong>${tr("No Clan Games tracked yet")}</strong>${tr("They show up here as soon as a member earns their first points.")}</div>
            <p class="note" style="margin-top:12px">${howto}</p>`;
        return;
    }

    const season = data.seasons.find(s => s.season === wanted) || data.seasons[0];
    const live = isLive(season);
    const {tiers,confirmed}=gameRewardTiers(season);
    const rows = playerRows(season);
    const {points:total,participants:scored,bonus,maxed}=gameTotals(season);
    const late = rows.filter(r => r.late).length;
    const sub = live ? `<span class="badge live">Live</span>${tr(" first points {0} · latest {1}", esc(fmtTime(season.start)), esc(timeAgo(season.lastChange)))}`
        : `${esc(fmtTime(season.start))} – ${esc(fmtTime(season.end))}`;

    root.innerHTML = `
        <div class="page-head">
            <div><h1 class="page-title">${tr("Clan Games")}</h1><p class="page-sub">${esc(fmtSeason(season.season))} · ${sub}</p></div>
            <div class="controls">
                ${select('season', tr("Clan Games"), data.seasons.map(s => ({ value: s.season, label: fmtSeason(s.season) })), season.season, { hideLabel: true })}
                ${exportButtons()}
            </div>
        </div>
        ${eventNav('games','current')}
        <div class="stack">
            ${taskCard(gamesTasks(season,members(),BONUS_POINTS),{title:"Clan Games tasks",metric:"Points to top tier",unit:"points",description:"Individual target: 4,000 bonus points",admin:store.session?.shared===true,unobserved:true})}
            <div class="kpis">
                ${kpi(tr("Clan points"), total==null?'—':num(total), total==null?'—':tr("{0} of {1} tiers", tiers.filter(t => total >= t).length, tiers.length))}
                ${kpi(tr("Participants"), `${scored??"—"}<span class="muted" style="font-size:16px;font-weight:600"> / ${rows.length}</span>`, tr("members with points"))}
                ${kpi(tr("Bonus earned"), bonus==null?'—':num(bonus), tr("{0}+ points{1}", num(BONUS_POINTS), maxed ? tr(" · {0} maxed at {1}", num(maxed), num(MAX_POINTS)) : ''))}
                ${kpi(tr("Average"), total!=null&&scored ? num(total / scored) : '—', tr("per participant"))}
            </div>
            ${total==null?'':tiersHtml(total,tiers,confirmed)}
            <section class="card"><div class="card-head"><div><h2 class="card-title">Belohnungsgrenzen</h2><p class="card-sub">${confirmed?'Für dieses Event bestätigt':'Standard-Richtwert · tatsächliche Eventgrenzen nicht bestätigt'}</p></div></div>${store.session?.shared?`<form data-game-tiers><label class="note">Punkte je Stufe (Komma-getrennt)</label><input name="tiers" value="${tiers.join(', ')}" required><button class="btn" type="submit">Für dieses Event bestätigen</button><p class="note" data-game-tiers-status></p></form>`:''}</section>
            <section class="card" aria-labelledby="players-h">
                <div class="card-head"><div><h2 class="card-title" id="players-h">${tr("Players")}</h2>
                    <p class="card-sub">${tr("{0} points earn the bonus reward (marked on each bar); points past that only add to the clan total, up to {1}", num(BONUS_POINTS), num(MAX_POINTS))}</p></div></div>
                <div id="gamesTable"></div>
            </section>
            <p class="note">${howto}${late ? ` ${late === 1 ? 'One player was' : `${late} players were`} first read after the games started
                (joined the clan during them, or tracking began mid-games), so points they earned before then are missing.` : ''}
                Erfasste Punkte sind Mindestwerte. Nachgewiesene Clanwechsel und Datenlücken werden nicht als zusätzliche Clanpunkte gewertet. Nicht beobachtete Wechsel lassen sich mit der API nicht sicher ausschließen.</p>
        </div>`;

    root.querySelector('[data-game-tiers]')?.addEventListener('submit',async e=>{
        e.preventDefault();const form=e.currentTarget,button=form.querySelector('button');button.disabled=true;
        const values=form.elements.tiers.value.split(',').map(v=>Number(v.trim()));
        const res=await apiPost('api/clan-games/reward-tiers',{season:season.season,tiers:values});
        if(res.ok){season.rewardTiers=values;render(root,{season:season.season});}
        else {form.querySelector('[data-game-tiers-status]').textContent='Ungültige Stufen oder Speichern fehlgeschlagen.';button.disabled=false;}
    });
    const columns = [
        { key: 'name', label: tr("Player"), sticky: true, value: r => r.name, render: r => `<div class="cell-player">${r.townHall ? `<img src="${thImg(r.townHall)}" alt="TH${r.townHall}">` : ''}<a class="player-link" href="#/members/${encodeURIComponent(r.tag.slice(1))}" title="${esc(r.name)}">${esc(r.name)}</a></div>` },
        { key: 'points', label: tr("Points"), num: true, value: r => r.points, render: r => r.points==null?'—':`<div class="games-pts"><div class="bar-track" aria-hidden="true"><div class="bar-fill" style="width:${Math.min(1, r.points / MAX_POINTS) * 100}%"></div></div><b>${num(r.points)}</b></div>` },
        { key: 'status', label: 'Status', value: r => statusText(r, live), render: r => statusBadges(r, live) || '<span class="muted">—</span>' },
        { key: 'read', label: tr("Last read"), value: r => r.valueAt, render: r => `<span title="${esc(fmtTime(r.valueAt))}">${esc(timeAgo(r.valueAt))}</span>`, exportValue: r => fmtTime(r.valueAt) }
    ];
    mountTable(root.querySelector('#gamesTable'), { columns, rows, sort: { key: 'points', dir: 'desc' }, caption: tr("Clan Games points by player"), noun: 'players', limit: 50 });
    bindSelect(root, 'season', v => { location.hash = `#/games/${v}`; });

    const title = tr("Clan Games {0}", season.season);
    const sheet = () => ({ name: tr("Players"), ...tableData(columns, [...rows].sort((a, b) => (b.points??-1) - (a.points??-1))) });
    const summary = tr("{0} clan points · {1} participants · {2} earned the bonus · {3} maxed", total==null?'—':num(total), scored??'—', bonus??'—', maxed??'—');
    bindExports(root, {
        xlsx: () => exportExcel(title, [sheet()], { subtitle: summary }),
        pdf: () => { const s = sheet(); return exportPdf(title, summary, [{ title: s.name, header: s.header, body: s.body }]); }
    });
}
