import {donationHistory} from '../public/js/donations.js';
import {replayWar,replaySeason,replaySchedule} from './snapshot-cwl.js';
/**
 * Read-only JSON endpoints consumed by the dashboard.
 *
 * Cost matters on the free tier (D1: 5M rows read per day; 10 ms CPU per
 * request), so the big responses are built without parsing stored JSON:
 * - wars, raids and CWL: the stored JSON is spliced into the response as text
 * - history: built once per collection (rebuildHistory) and stored whole in meta
 */
import {confirmedCwlSeason} from '../public/js/cwl-confirmed-history.js';
import { getMeta, setMeta } from './store.js';
import { parseCocDate, isoDay } from './coc.js';

/** A response body that is already JSON text (sent as is). */
export class RawJson {
    constructor(text) { this.text = text; }
}

const parseRows = (rows) => rows.map(r => JSON.parse(r.data));

/** Adds `fields` to the JSON object text `data` (later keys win, like `{ ...data, ...fields }`). */
export function withFields(data, fields) {
    const extra = Object.entries(fields).map(([k, v]) => `${JSON.stringify(k)}:${JSON.stringify(v ?? null)}`).join(',');
    const body = data.trimEnd();
    if (!body.endsWith('}')) throw new Error('stored row is not a JSON object');
    const inner = body.slice(0, -1).trimEnd();
    return inner.endsWith('{') ? `${inner}${extra}}` : `${inner},${extra}}`;
}

async function latestDate(db) {
    const row = await db.prepare('SELECT MAX(date) AS d FROM member_daily').first();
    return row?.d || null;
}

async function membersOn(db, date) {
    const { results } = await db.prepare('SELECT data FROM member_daily WHERE date = ?').bind(date).all();
    return parseRows(results);
}

/** Latest clan profile with its current roster. */
export async function getClan(db) {
    const row = await db.prepare('SELECT date, data FROM clan_daily ORDER BY date DESC LIMIT 1').first();
    if (!row) return null;
    const date = await latestDate(db);
    return { ...JSON.parse(row.data), memberList: date ? await membersOn(db, date) : [], snapshotDate: row.date };
}

/** Days with a roster snapshot, newest first (clan_daily has one row per snapshot day). */
export async function getMemberDates(db) {
    const { results } = await db.prepare('SELECT date FROM clan_daily ORDER BY date DESC').all();
    return results.map(r => r.date);
}

/** Aggregate historical roster quality without exposing per-player counters. */
export async function getRosterTrends(db){
    const {results}=await db.prepare(`SELECT date, COUNT(*) AS members,
        AVG(CASE WHEN town_hall>0 THEN town_hall END) AS avgTh,
        COUNT(CASE WHEN town_hall>0 THEN 1 END) AS knownTh,
        AVG(CASE WHEN json_extract(data,'$.leagueTier.id') BETWEEN 105000001 AND 105000036 THEN json_extract(data,'$.leagueTier.id')-105000000 END) AS avgLeague,
        COUNT(CASE WHEN json_extract(data,'$.leagueTier.id') BETWEEN 105000001 AND 105000036 THEN 1 END) AS ranked
        FROM member_daily GROUP BY date ORDER BY date`).all();
    return results;
}

export async function getMembers(db, date) {
    const d = /^\d{4}-\d{2}-\d{2}$/.test(date || '') ? date : await latestDate(db);
    return { date: d, members: d ? await membersOn(db, d) : [] };
}

export async function getWars(db, now = new Date(), scenario=null) {
    const { results } = await db.prepare(
        'SELECT id, kind, season, round, state, end_time, data FROM wars WHERE ours = 1 ORDER BY start_time').all();
    const replay=scenario==='snapshot-cwl'?await replaySeason(db):null;
    const items = results
        // A preparation snapshot whose end has passed was a cancelled/re-matched search.
        .filter(r => !(r.state === 'preparation' && parseCocDate(r.end_time) < now))
        .filter(r=>scenario==='regular'?(!r.id.startsWith('cwl_demo_')&&(r.state==='warEnded'||r.id==='war_demo_preparation')):scenario==='cwl'?r.id!=='war_demo_preparation':true)
        .filter(r=>!replay||r.season!==replay||r.round<=4)
        .filter(r=>!replay||r.kind!=='regular'||r.state==='warEnded')
        .map(r => withFields(replay&&r.season===replay?JSON.stringify(replayWar(JSON.parse(r.data),r.round,+now)):r.data, { id: r.id, filename: r.id, kind: r.kind, season: r.season, round: r.round }));
    return new RawJson(`[${items.join(',')}]`);
}

export async function getRaids(db) {
    const { results } = await db.prepare(`SELECT r.data,r.updated_at,c.member_count,
        (SELECT group_concat(m.tag) FROM member_daily m WHERE m.date=c.date) AS roster_tags,
        (SELECT json_group_object(m.tag,m.town_hall) FROM member_daily m WHERE m.date=c.date AND m.town_hall>0) AS halls
        FROM raids r LEFT JOIN clan_daily c ON c.date=CASE WHEN substr(r.start_time,5,1)='-' THEN substr(r.start_time,1,10)
        ELSE substr(r.start_time,1,4)||'-'||substr(r.start_time,5,2)||'-'||substr(r.start_time,7,2) END
        ORDER BY r.start_time DESC`).all();
    return new RawJson(`[${results.map(r => {
        const tags=typeof r.roster_tags==='string'?[...new Set(r.roster_tags.split(',').filter(Boolean))]:null;
        return withFields(r.data,{snapshotUpdatedAt:r.updated_at,rosterTownHalls:JSON.parse(r.halls||'{}'),rosterTags:tags&&tags.length===r.member_count?tags:null});
    }).join(',')}]`);
}

/**
 * Every CWL season we have: the group and the OTHER clans' wars (scores
 * and compact player attacks for the standings and scouting). Our own CWL wars are in /api/wars (kind 'cwl', with the
 * same season); the dashboard joins them.
 */
// A historic league must come from the season itself, never today's clan.
export async function recordedCwlLeague(db,season){
    const month=String(season).slice(0,7);
    if(!/^\d{4}-\d{2}$/.test(month))return null;
    const row=await db.prepare("SELECT json_extract(data,'$.warLeague') AS league FROM clan_daily WHERE date BETWEEN ? AND ? AND json_extract(data,'$.warLeague.name') IS NOT NULL ORDER BY date LIMIT 1").bind(month+'-01',month+'-07').first();
    return row?.league?JSON.parse(row.league):null;
}
export async function getCwl(db, scenario=null, clanTag=null) {
    const groups = (await db.prepare('SELECT season, state, data FROM cwl_groups ORDER BY season DESC').all()).results;
    if (!groups.length) return new RawJson('[]');
    const wars = (await db.prepare(
        "SELECT id, season, round, data FROM wars WHERE season IS NOT NULL AND kind = 'cwl' AND ours = 0 ORDER BY round").all()).results;
    const replay=scenario==='snapshot-cwl'?await replaySeason(db):null;
    const bySeason = new Map();
    for (const w of wars) {
        if(replay===w.season&&w.round>4)continue;
        const list = bySeason.get(w.season) || [];
        list.push(withFields(replay===w.season?JSON.stringify(replayWar(JSON.parse(w.data),w.round,Date.now())):w.data, { id: w.id, filename: w.id, kind: 'cwl', ours: false, season: w.season, round: w.round }));
        bySeason.set(w.season, list);
    }
    const seasons=[];
    for(const g of groups){
        const group=JSON.parse(g.data);
        if(scenario==='regular'&&group.previewScenario)continue;
        const confirmed=confirmedCwlSeason(clanTag,g.season);
        if(confirmed){group.warLeague=confirmed.warLeague;group.resultLeague=confirmed.resultLeague;group.leagueSource=confirmed.source;}
        else if(!group.warLeague)group.warLeague=await recordedCwlLeague(db,g.season);
        if(replay===g.season){group.state="inWar";group.previewReplay=true;delete group.resultLeague;group.schedule=await replaySchedule(db,replay);group.rounds=group.rounds.map((r,i)=>i<4?r:{warTags:["#0","#0","#0","#0"]});}
        seasons.push(`{"season":${JSON.stringify(g.season)},"state":${JSON.stringify(replay===g.season?"inWar":g.state)},"group":${JSON.stringify(group)},"wars":[${(bySeason.get(g.season)||[]).join(',')}]}`);
    }
    return new RawJson(`[${seasons.join(',')}]`);
}

/* ---------------- History (derived once per collection) ---------------- */

const HISTORY_BASE = 'history_base_v2';   // events/joinedAt folded through the last closed day, plus that day's roster
const HISTORY_JSON = 'history_json_v5';   // the full /api/history response
const HISTORY_MAX = 1_900_000;         // D1 rows are limited to 2 MB

/** Folds one day's roster into `state` (joins, departures, join dates). */
function applyDay(state, date, roster) {
    const prev = state.roster;
    if (!prev) {
        for (const tag of roster.keys()) state.joinedAt[tag] = { date, beforeTracking: true };
        state.trackingSince = date;
    } else {
        for (const [tag, m] of roster) {
            if (!prev.has(tag)) {
                state.events.push({ date, type: 'join', tag, name: m.name, townHall: m.town_hall });
                state.joinedAt[tag] = { date, beforeTracking: false };
            }
        }
        for (const [tag, m] of prev) {
            if (!roster.has(tag)) state.events.push({ date, type: 'leave', tag, name: m.name, townHall: m.town_hall, role: m.role });
        }
    }
    state.roster = roster;
}

/**
 * Rebuilds the stored /api/history response: clan counters per day, roster
 * joins/leaves from consecutive daily snapshots, each member's join date and
 * the API war log. Days before the newest snapshot never change, so they are
 * folded into `history_base` once; each run only reads the new days' rosters.
 * Returns the JSON text.
 */
export async function rebuildHistory(db, { store = true } = {}) {
    let saved = await getMeta(db, HISTORY_BASE);
    if(saved?.through&&saved?.builtAt){const modified=await db.prepare('SELECT 1 AS changed FROM clan_daily WHERE date<=? AND updated_at>? LIMIT 1').bind(saved.through,saved.builtAt).first();if(modified)saved=null;}
    const state = {
        through: saved?.through || null,
        trackingSince: saved?.trackingSince || null,
        events: saved?.events || [],
        joinedAt: saved?.joinedAt || {},
        roster: saved?.roster ? new Map(Object.entries(saved.roster).map(([tag, [name, town_hall, role]]) => [tag, { name, town_hall, role }])) : null
    };
    const { results } = await db.prepare('SELECT date, tag, name, town_hall, role FROM member_daily WHERE date > ? ORDER BY date, tag')
        .bind(state.through || '').all();
    const days = new Map();
    for (const r of results) {
        if (!days.has(r.date)) days.set(r.date, new Map());
        days.get(r.date).set(r.tag, r);
    }
    const dates = [...days.keys()];
    // Every day but the newest is closed (only today's snapshot is rewritten).
    for (const d of dates.slice(0, -1)) { applyDay(state, d, days.get(d)); state.through = d; }
    if (store && dates.length > 1) {
        await setMeta(db, HISTORY_BASE, {
            through: state.through, builtAt:new Date().toISOString(), trackingSince: state.trackingSince, events: state.events, joinedAt: state.joinedAt,
            roster: Object.fromEntries([...state.roster].map(([tag, m]) => [tag, [m.name, m.town_hall, m.role]]))
        });
    }
    const out = { ...state, events: [...state.events], joinedAt: { ...state.joinedAt } };
    if (dates.length) applyDay(out, dates[dates.length - 1], days.get(dates[dates.length - 1]));

    const clanDaily = (await db.prepare(`SELECT c.date, c.member_count, c.clan_level, c.clan_points, c.capital_points, c.updated_at AS capital_observed_at, json_extract(c.data,'$.capitalLeague.name') AS capital_league,
        c.war_wins, c.war_losses, c.war_ties, c.war_win_streak, json_extract(c.data,'$.warLeague.name') AS league,
        CASE WHEN COUNT(m.tag)=c.member_count AND COUNT(CASE WHEN m.town_hall>0 THEN 1 END)=c.member_count THEN AVG(m.town_hall) END AS avg_th
        FROM clan_daily c LEFT JOIN member_daily m ON m.date=c.date GROUP BY c.date ORDER BY c.date`).all()).results;
    const warlog = (await db.prepare('SELECT data FROM warlog ORDER BY end_time').all()).results;
    const knownHalls=(await db.prepare(`SELECT tag,date,town_hall FROM (
        SELECT tag,date,town_hall,ROW_NUMBER() OVER (PARTITION BY tag ORDER BY date DESC) AS position
        FROM member_daily WHERE town_hall>0
    ) WHERE position=1`).all()).results;
    const lastTownHalls=Object.fromEntries(knownHalls.map(r=>[r.tag,{date:r.date,level:r.town_hall}]));
    const head = JSON.stringify({ clanDaily, lastTownHalls, events: out.events, joinedAt: out.joinedAt, trackingSince: out.trackingSince || null });
    const text = `${head.slice(0, -1)},"warlog":[${warlog.map(r => r.data).join(',')}]}`;
    if (store) {
        if (text.length <= HISTORY_MAX) {
            await db.prepare('INSERT OR REPLACE INTO meta (key, value) VALUES (?, ?)').bind(HISTORY_JSON, text).run();
        } else {
            // Too big for one row: requests rebuild it instead (slower, still correct).
            console.error('history too large to store', text.length);
            await db.prepare('DELETE FROM meta WHERE key = ?').bind(HISTORY_JSON).run();
        }
    }
    return text;
}

/** GET /api/history: the response stored by the last collection (built now if there is none). */
export async function getHistory(db) {
    const row = await db.prepare('SELECT value FROM meta WHERE key = ?').bind(HISTORY_JSON).first();
    return new RawJson(row?.value ?? await rebuildHistory(db));
}

export async function getPlayer(db, tag, includeDonations=true) {
    const { results } = await db.prepare(`SELECT date, name, role, town_hall, exp_level, trophies, donations, donations_received,
        json_extract(data,'$.leagueTier.id') AS league_id, json_extract(data,'$.leagueTier.name') AS league_name,
        COALESCE(json_extract(data,'$.leagueTier.iconUrls.small'),json_extract(data,'$.leagueTier.iconUrls.medium')) AS league_icon
        FROM member_daily WHERE tag = ? ORDER BY date`).bind(tag).all();
    const donation=includeDonations?(await getDonations(db)).players[tag]||[]:undefined;
    return { tag, daily: results, donation };
}

export const DONATIONS_MAX_DAYS = 400;

/**
 * Donated/received counters per member per day from `from` (YYYY-MM-DD) on:
 * { from, players: { tag: [[date, donated, received], ...] } }, oldest first.
 * `from` is clamped to the last DONATIONS_MAX_DAYS days (also when omitted).
 * The counters reset each season; the dashboard sums the daily increases.
 */
export function donationsSince(from, today = isoDay()) {
    const earliest = isoDay(new Date(Date.parse(`${today}T00:00:00Z`) - DONATIONS_MAX_DAYS * 86400_000));
    const valid = /^\d{4}-\d{2}-\d{2}$/.test(from || '') && !Number.isNaN(Date.parse(`${from}T00:00:00Z`));
    return valid && from > earliest ? from : earliest;
}

export async function getDonations(db, from, today = isoDay()) {
    const since = donationsSince(from, today);
    // A range on the primary key (date, tag): reads only the rows it returns.
    const { results } = await db.prepare(`SELECT date,tag,seq,name,town_hall,donations,donations_received,reset FROM donation_samples WHERE date>=? AND date<=?
      UNION ALL SELECT date,tag,0,name,town_hall,donations,donations_received,0 FROM member_daily m WHERE date>=? AND date<=? AND NOT EXISTS(SELECT 1 FROM donation_samples d WHERE d.date=m.date AND d.tag=m.tag) ORDER BY date,seq`).bind(since,today,since,today).all();
    return {from:since,...donationHistory(results)};
}

/* ---------------- Status ---------------- */

const SAFE_ERRORS = [/^COC_API_TOKEN secret is not set/, /^CLAN_TAG is not set in wrangler\.toml/, /^clan not found$/];

/**
 * A short, safe description of a collection error for /api/status: no raw
 * upstream text (it can carry IPs or other details), only known messages or
 * the CoC API status with its `reason` code, e.g. "CoC API 403 (accessDenied.invalidIp)".
 */
export function publicReason(message) {
    const s = String(message ?? '');
    for (const re of SAFE_ERRORS) { const m = s.match(re); if (m) return m[0]; }
    const api = s.match(/^CoC API (\d{3})\b/);
    if (api) {
        const reason = s.match(/"reason"\s*:\s*"([A-Za-z][A-Za-z0-9._-]{0,63})"/);
        return `CoC API ${api[1]}${reason ? ` (${reason[1]})` : ''}`;
    }
    return 'failed (see the Worker logs)';
}

const publicStep = (v) => typeof v === 'string' && v.startsWith('error')
    ? `error: ${publicReason(v.replace(/^error:\s*/, ''))}` : 'ok';

/** A collection report as /api/status shows it: per-step ok / error with a safe reason, and timestamps. */
export function publicReport(r) {
    if (!r || typeof r !== 'object') return null;
    const out = { startedAt: r.startedAt ?? null, finishedAt: r.finishedAt ?? null };
    if (r.bootstrap) out.bootstrap = true;
    if (r.warOnly) out.warOnly = true;
    if (r.error) out.error = publicReason(r.error);
    out.steps = Object.fromEntries(Object.entries(r.steps || {}).map(([k, v]) => [k, publicStep(v)]));
    return out;
}

export async function getStatus(db) {
    const { results } = await db.prepare("SELECT key, value FROM meta WHERE key IN ('last_collect', 'last_success', 'data_version', 'last_member_refresh')").all();
    const meta = Object.fromEntries(results.map(r => [r.key, JSON.parse(r.value)]));
    return { lastMemberRefresh: meta.last_member_refresh || null, lastCollect: publicReport(meta.last_collect), lastSuccess: typeof meta.last_success === 'string' ? meta.last_success : null, dataVersion: meta.data_version || meta.last_success || null };
}
