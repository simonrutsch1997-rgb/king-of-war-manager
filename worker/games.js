import {validGameTiers,validGameLimits} from '../public/js/event-evidence.js';
/**
 * Clan Games. The API has no Clan Games endpoint, but each player's "Games
 * Champion" achievement counts every Clan Games point they have ever earned,
 * and it only moves while Clan Games run. So:
 * - every member is read every 6 hours all month (games_players keeps the
 *   latest reading); that reading is always a valid baseline
 * - the first time anyone's value goes up, a season starts: each member's
 *   baseline is their last reading from before it, so points earned before
 *   the rise was noticed still count
 * - while a season runs, members are read every 30 minutes
 * - once no value has changed for QUIET_END, the season has ended (its
 *   scores are the last readings, so the exact end time doesn't matter)
 * No calendar is assumed, so a moved or extended Clan Games is still tracked.
 *
 * Readings need one /players call per member, more than the hourly run can
 * add to its own calls (Workers allow 50 subrequests per invocation), so the
 * 5-minute cron reads a batch of due members at a time. A member with no
 * reading from before the season (joined during it, or a new deployment)
 * gets their first reading as baseline: start_at is then after the start.
 */
import { CocApi, encodeTag } from './coc.js';
import { setMeta, getMeta, tryLease } from './store.js';
import {playerActivityStatements} from './member-activity.js';
import { profileStatement, historyStatement } from './offense.js';

export const ACHIEVEMENT = 'Games Champion';
const H = 3600_000;
const REFRESH_IDLE = 6 * H;
const REFRESH_LIVE = 30 * 60_000;
const QUIET_END = 36 * H;
const CLOSE_COVERAGE = 0.8; // remaining unverified players stay partial
const STALE_SEASON = 14 * 24 * H; // separate months after a long unobserved interval
/** Players read per cron run (each is one subrequest). */
const BATCH = 20;
const PARALLEL = 5;

const iso = (t) => new Date(t).toISOString();
const seasonOf = (t) => iso(t).slice(0, 7);
export const validGamesCounter=value=>Number.isSafeInteger(value)&&value>=0;
export function gamesBaseline(before,value,at){
    return before&&validGamesCounter(before.value)&&Number.isFinite(Date.parse(before.value_at))&&Date.parse(before.value_at)<Date.parse(at)
        ?{value:before.value,at:before.value_at}:{value,at};
}

/** The running season ({ season, started_at, last_change_at }) or null; ends it first if it has gone quiet. */
async function activeSeason(db, t) {
    const s = await db.prepare('SELECT season, started_at, last_change_at FROM clan_games_seasons WHERE ended_at IS NULL ORDER BY season DESC LIMIT 1').first();
    if (!s) return null;
    if (t - Date.parse(s.last_change_at) < QUIET_END) return s;
    // One successful reading is not sufficient to close the event. Require
    // a confirmed current roster and fresh readings after the silence window.
    const cutoff=iso(Date.parse(s.last_change_at)+QUIET_END);
    const coverage=await db.prepare(`SELECT c.member_count AS expected,COUNT(m.tag) AS roster,
        COUNT(CASE WHEN g.value_at>=? THEN 1 END) AS observed
        FROM clan_daily c LEFT JOIN member_daily m ON m.date=c.date
        LEFT JOIN clan_games g ON g.tag=m.tag AND g.season=?
        WHERE c.date=(SELECT MAX(date) FROM clan_daily) AND c.date=?`).bind(cutoff,s.season,iso(t).slice(0,10)).first();
    const confirmed=!!coverage?.expected&&coverage.roster===coverage.expected&&coverage.observed>=Math.ceil(coverage.expected*CLOSE_COVERAGE);
    // A month-old event with incomplete observations must not swallow the next
    // month's points. Archive it explicitly as unverified, never as a breach.
    if(!confirmed&&(seasonOf(t)===s.season||t-Date.parse(s.last_change_at)<STALE_SEASON))return s;
    await db.batch([
        db.prepare('UPDATE clan_games_seasons SET ended_at = last_change_at WHERE season = ?').bind(s.season),
        db.prepare('INSERT OR REPLACE INTO meta(key,value) VALUES (?,?)').bind('games_closure_cutoff:'+s.season,JSON.stringify(confirmed?cutoff:null)),
        db.prepare('INSERT OR REPLACE INTO meta(key,value) VALUES (?,?)').bind('games_end_confirmed:'+s.season,JSON.stringify(confirmed))
    ]);
    await setMeta(db,'games_version',iso(t));
    return null;
}

/**
 * Reads the next batch of due members (5-minute cron). Members come from the
 * latest daily roster. Returns a short summary, or null when nothing was due.
 */
export async function refreshGames(env, now = new Date(), { tags = null } = {}) {
    const db = env.DB, t = now.getTime();
    const manual = Array.isArray(tags);
    const lease = await tryLease(db, 'games_lease', 5 * 60_000);
    if (!lease) return manual ? {busy:true} : 'skipped: another refresh is running';
    try {
        let season = await activeSeason(db, t);
        const roster = (await db.prepare('SELECT tag FROM member_daily WHERE date = (SELECT MAX(date) FROM member_daily)').all()).results;
        if (manual && tags.some(tag => !roster.some(r=>r.tag===tag))) return { changedRoster:true };
        if (!roster.length) return null;
        const prev = new Map((await db.prepare('SELECT tag, value, value_at FROM games_players').all()).results.map(r => [r.tag, r]));
        // Check the same historical rosters used elsewhere in the application.
        // A missing roster or a known absence invalidates a counter interval.
        const from=iso(t-QUIET_END).slice(0,10),day=iso(t).slice(0,10);
        const snapshots=(await db.prepare('SELECT date,member_count FROM clan_daily WHERE date BETWEEN ? AND ?').bind(from,day).all()).results;
        const rosterDays=new Map(snapshots.map(r=>[r.date,{expected:r.member_count,tags:new Set()}]));
        for(const m of (await db.prepare('SELECT date,tag FROM member_daily WHERE date BETWEEN ? AND ?').bind(from,day).all()).results)rosterDays.get(m.date)?.tags.add(m.tag);
        const inClanThroughout=(tag,at)=>{
            for(let d=Date.parse(at.slice(0,10));d<=Date.parse(day);d+=86400000){
                const r=rosterDays.get(iso(d).slice(0,10));
                if(!r||r.tags.size!==r.expected||!r.tags.has(tag))return false;
            }
            return true;
        };
        const every = season ? REFRESH_LIVE : REFRESH_IDLE;
        const due = manual ? tags : roster.map(r => r.tag)
            .filter(tag => !prev.has(tag) || t - Date.parse(prev.get(tag).value_at) >= every)
            .sort((a, b) => (prev.get(a)?.value_at || '').localeCompare(prev.get(b)?.value_at || ''))
            .slice(0, BATCH);
        if (!due.length) return null;

        const api = new CocApi(env);
        const read = [], profiles = [], foreign = [];
        let failed = 0;
        for (let i = 0; i < due.length; i += PARALLEL) {
            const got = await Promise.allSettled(due.slice(i, i + PARALLEL).map(tag => api.get(`/players/${encodeTag(tag)}`)));
            for (let j=0; j<got.length; j++) {
                const r=got[j];
                if (r.status==='fulfilled' && r.value?.tag===due[i+j]) profiles.push(r.value);
                else { failed++; if (r.status==='rejected') console.error('games player',r.reason?.message); continue; }
                const value = r.value?.achievements?.find(a => a.name === ACHIEVEMENT)?.value;
                const prior=prev.get(r.value.tag);
                const correctClan=!Object.hasOwn(r.value,'clan')||r.value.clan?.tag===env.CLAN_TAG;
                if(!correctClan)foreign.push(r.value.tag);
                if (correctClan&&validGamesCounter(value)&&(!prior||value>=prior.value)&&(!prior||Date.parse(prior.value_at)<t)) read.push({ p: r.value, value });
            }
        }
        if (!profiles.length) return manual ? {updated:0, failed, gamesMissing:0} : `${failed} failed`;
        const at = iso(t);
        const breaks=new Map((await db.prepare('SELECT tag,at FROM games_membership_breaks').all()).results.map(r=>[r.tag,r.at]));
        const recentReading=tag=>{
            const before=prev.get(tag);
            return before&&validGamesCounter(before.value)&&Date.parse(before.value_at)<t&&t-Date.parse(before.value_at)<=QUIET_END&&inClanThroughout(tag,before.value_at)&&!(Date.parse(breaks.get(tag))>=Date.parse(before.value_at))?before:null;
        };
        const rose = read.some(({p,value})=>{
            const before=recentReading(p.tag);
            return validGamesCounter(before?.value)&&value>before.value;
        });
        const stmts = profiles.flatMap(p=>[profileStatement(db,p,at),historyStatement(db,p,at)]);
        stmts.push(...await playerActivityStatements(db,profiles.filter(p=>!foreign.includes(p.tag)),at));
        for(const tag of foreign)stmts.push(db.prepare(`INSERT INTO games_membership_breaks(tag,at) VALUES (?,?) ON CONFLICT(tag) DO UPDATE SET at=MAX(games_membership_breaks.at,excluded.at)`).bind(tag,at));

        if (rose && !season) {
            // First points seen: a season starts (re-opened if this month's already ended, e.g. a lull over 36 h).
            const key=seasonOf(t);
            const previous=await db.prepare('SELECT started_at FROM clan_games_seasons WHERE season=?').bind(key).first();
            season = { season: key, started_at: previous?.started_at??at, last_change_at: at };
            stmts.push(db.prepare(`INSERT INTO clan_games_seasons (season, started_at, last_change_at, ended_at) VALUES (?, ?, ?, NULL)
                ON CONFLICT (season) DO UPDATE SET last_change_at = excluded.last_change_at, ended_at = NULL`)
                .bind(season.season, at, at));
            // Freeze the actual roster observed at first detection. Later
            // same-day roster replacements cannot change event eligibility.
            if(!previous){
                const r=rosterDays.get(day);
                if(r&&r.expected===r.tags.size)stmts.push(db.prepare('INSERT OR IGNORE INTO meta(key,value) VALUES (?,?)')
                    .bind('games_start_roster:'+key,JSON.stringify([...r.tags].sort())));
            }
        } else if (rose) {
            stmts.push(db.prepare('UPDATE clan_games_seasons SET last_change_at = ? WHERE season = ?').bind(at, season.season));
        }

        const existing=season?new Map((await db.prepare(`SELECT g.*,e.points AS observed_points,e.continuous FROM clan_games g
            LEFT JOIN clan_games_evidence e ON e.season=g.season AND e.tag=g.tag WHERE g.season=?`).bind(season.season).all()).results.map(r=>[r.tag,r])):new Map();
        for (const { p, value } of read) {
            stmts.push(db.prepare(`INSERT INTO games_players (tag, name, town_hall, value, value_at) VALUES (?, ?, ?, ?, ?)
                ON CONFLICT (tag) DO UPDATE SET name = excluded.name, town_hall = excluded.town_hall, value = excluded.value, value_at = excluded.value_at`)
                .bind(p.tag, p.name ?? null, p.townHallLevel ?? null, value, at));
            if (!season) continue;
            // Baseline: the reading from before the season (a member read during it already has a row).
            const previous=recentReading(p.tag),baseline = gamesBaseline(previous,value,at),old=existing.get(p.tag);
            // Accumulate only observed, continuous in-clan counter increments.
            // A rejoin or outage does not erase previously earned points.
            const oldPoints=old?(old.observed_points??Math.max(0,old.value-old.start_value)):0;
            const usable=previous&&(!old||Date.parse(previous.value_at)>=Date.parse(old.value_at));
            const increment=usable?Math.max(0,value-previous.value):0;
            const continuous=old?(old.continuous??Number(Date.parse(old.start_at)<Date.parse(season.started_at)))===1&&!!usable&&previous.value_at===old.value_at:
                !!usable&&Date.parse(baseline.at)<Date.parse(season.started_at);
            stmts.push(db.prepare(`INSERT INTO clan_games_evidence(season,tag,points,continuous) VALUES (?,?,?,?)
                ON CONFLICT(season,tag) DO UPDATE SET points=excluded.points,continuous=excluded.continuous`)
                .bind(season.season,p.tag,oldPoints+increment,Number(continuous)));
            stmts.push(db.prepare(`INSERT INTO clan_games (season, tag, name, town_hall, start_value, start_at, value, value_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT (season, tag) DO UPDATE SET name = excluded.name, town_hall = excluded.town_hall,
                    value = excluded.value, value_at = excluded.value_at`)
                .bind(season.season, p.tag, p.name ?? null, p.townHallLevel ?? null,
                    baseline.value, baseline.at, value, at));
        }
        await db.batch(stmts);
        // Cached /api/clan-games responses are keyed by this.
        await setMeta(db, 'games_version', at);
        if (manual) return { updated: profiles.length, failed, gamesMissing:profiles.length-read.length };
        return `${season ? `${season.season} live` : 'idle'}: ${read.length} read${rose ? ', points rose' : ''}${failed ? `, ${failed} failed` : ''}`;
    } finally {
        await lease.release().catch(e => console.error('games lease release', e?.message));
    }
}

/** Seasons served by /api/clan-games. */
const SEASONS_SHOWN = 24;

/**
 * GET /api/clan-games: { seasons: [{ season, start, end, players }] }, newest
 * first. start: when the first points were seen; lastChange: the latest
 * points seen; end: lastChange once the season is over, null while it runs. Each player:
 * { tag, name, townHall, startValue, startAt, value, valueAt, inClan }.
 */
export async function getClanGames(db, now = new Date()) {
    const seasons = (await db.prepare('SELECT s.season,s.started_at,s.last_change_at,s.ended_at,c.member_count,         (SELECT group_concat(m.tag) FROM member_daily m WHERE m.date=c.date) AS roster_tags         FROM clan_games_seasons s LEFT JOIN clan_daily c ON c.date=substr(s.started_at,1,10)         ORDER BY s.season DESC LIMIT ?')
        .bind(SEASONS_SHOWN).all()).results;
    // Lifetime Games Champion counters are available even between seasons.
    const readings = (await db.prepare(`SELECT g.tag,g.value,g.value_at FROM games_players g
        INNER JOIN member_daily m ON m.tag=g.tag AND m.date=(SELECT MAX(date) FROM member_daily)`).all()).results;
    const lifetime = Object.fromEntries(readings.map(r => [r.tag,{value:r.value,valueAt:r.value_at}]));
    if (!seasons.length) return { seasons: [], lifetime };
    const { results } = await db.prepare(`SELECT g.season, g.tag, g.name, g.town_hall, g.start_value, g.start_at, g.value, g.value_at,e.points AS observed_points,e.continuous
        FROM clan_games g LEFT JOIN clan_games_evidence e ON e.season=g.season AND e.tag=g.tag WHERE g.season >= ?`).bind(seasons[seasons.length - 1].season).all();
    const inClan = new Set((await db.prepare('SELECT tag FROM member_daily WHERE date = (SELECT MAX(date) FROM member_daily)').all())
        .results.map(r => r.tag));
    // A season gone quiet is over even before the next refresh marks it ended.
    const endOf = (s) => s.ended_at ?? null;
    const bySeason = new Map(seasons.map(s => [s.season, { season: s.season, start: s.started_at, end: endOf(s), lastChange: s.last_change_at, rosterTags:s.roster_tags&&s.roster_tags.split(',').length===s.member_count?s.roster_tags.split(','):null, players: [] }]));
    const metadata=(await db.prepare("SELECT key,value FROM meta WHERE key LIKE 'games_start_roster:%' OR key LIKE 'games_closure_cutoff:%' OR key LIKE 'games_end_confirmed:%' OR key LIKE 'games_reward_tiers:%' OR key LIKE 'games_reward_config:%'").all()).results;
    const documents=new Map(metadata.flatMap(r=>{try{return [[r.key,JSON.parse(r.value)]];}catch{return [];}}));
    for(const [key,season] of bySeason){
        season.rosterSource=season.rosterTags?'daily':'unknown';
        const [roster,cutoff,confirmed,tiers]=['games_start_roster:','games_closure_cutoff:','games_end_confirmed:','games_reward_tiers:'].map(prefix=>documents.get(prefix+key));
        if(Array.isArray(roster)&&roster.length&&roster.every(t=>typeof t==='string'&&t)&&new Set(roster).size===roster.length){season.rosterTags=roster;season.rosterSource='captured';}
        if(season.end&&cutoff)season.closureCutoff=cutoff;
        if(season.end&&typeof confirmed==='boolean')season.endConfirmed=confirmed;
        if(validGameTiers(tiers))season.rewardTiers=tiers;
        const config=documents.get('games_reward_config:'+key);
        if(validGameLimits(config?.bonusPoints,config?.maxPoints)){season.bonusPoints=config.bonusPoints;season.maxPoints=config.maxPoints;}
    }
    for (const r of results) {
        bySeason.get(r.season)?.players.push({
            tag: r.tag, name: r.name, townHall: r.town_hall, startValue: r.start_value, startAt: r.start_at,
            value: r.value, valueAt: r.value_at, inClan: inClan.has(r.tag),
            ...(r.observed_points!=null?{observedPoints:r.observed_points,continuous:r.continuous===1}:{})
        });
    }
    return { seasons: [...bySeason.values()], lifetime };
}

// The game API does not expose reward thresholds. Confirm explicitly per recorded event.
export async function saveGameRewardTiers(db,season,tiers,limits=null){
    if(!/^\d{4}-(0[1-9]|1[0-2])$/.test(season)||!validGameTiers(tiers))return false;
    if(limits!=null&&!validGameLimits(limits.bonusPoints,limits.maxPoints))return false;
    if(!await db.prepare('SELECT season FROM clan_games_seasons WHERE season=?').bind(season).first())return false;
    const put=(key,value)=>db.prepare('INSERT OR REPLACE INTO meta (key, value) VALUES (?, ?)').bind(key,JSON.stringify(value));
    await db.batch([put('games_reward_tiers:'+season,tiers),
        ...(limits==null?[]:[put('games_reward_config:'+season,{bonusPoints:limits.bonusPoints,maxPoints:limits.maxPoints})]),
        put('games_version',new Date().toISOString())]);
    return true;
}
