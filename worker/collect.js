import {refreshMatchupOpponents} from './matchup-profiles.js';
import {confirmedRaidMembers} from '../public/js/event-evidence.js';
import {confirmedCwlSeason} from '../public/js/cwl-confirmed-history.js';
/**
 * Data collection: runs on the hourly cron (and once on a brand-new database).
 * Each step is independent so one failing endpoint doesn't block the rest.
 * Between hourly runs, `warOnly` runs refresh just the wars around their
 * deadlines (see warDeadlineSoon), so a war's final attacks aren't lost.
 *
 * Runs never overlap: each one takes the `collect_lease` in meta first (see
 * tryLease) and skips when another run holds it, so the read-modify-write in
 * carryOver can't race.
 */
import { CocApi, encodeTag, parseCocDate, isoDay } from './coc.js';
import { storeClan, storeWar, storeRaid, setMeta, getMeta, tryLease, trimCwlWar, trimCwlGroup } from './store.js';
import { clanWarProfile } from './opponent.js';
import { rebuildHistory, publicReason, recordedCwlLeague } from './api.js';
import { freezeEndedWars } from './plans.js';

/** A run that was killed (never released its lease) blocks others for at most this long. */
export const COLLECT_LEASE_MS = 10 * 60_000;

export async function collect(env, { warOnly = false, bootstrap = false } = {}) {
    const db = env.DB;
    const lease = await tryLease(db, 'collect_lease', COLLECT_LEASE_MS);
    if (!lease) return { skipped: 'another collection is running', steps: {} };
    try {
        return await run(env, { warOnly, bootstrap });
    } finally {
        await lease.release().catch(e => console.error('lease release', e?.message));
    }
}

// Update recent raid snapshots without replacing verified data with partial responses.
export async function collectRaids(api,db,tag){
    const data=await api.get(`/clans/${tag}/capitalraidseasons?limit=2`);
    if(!Array.isArray(data?.items))throw new Error('Raid data unavailable');
    let invalid=0,latestConfirmed=false;
    for(const raid of data.items){
        if(!['ongoing','ended'].includes(raid?.state)||!raid.startTime||!raid.endTime||!Number.isFinite(+parseCocDate(raid.startTime))||!Number.isFinite(+parseCocDate(raid.endTime))||+parseCocDate(raid.endTime)<=+parseCocDate(raid.startTime)||!confirmedRaidMembers(raid.members,raid.totalAttacks)){
            invalid++;continue;
        }
        await storeRaid(db,raid);
        if(raid===data.items[0])latestConfirmed=true;
    }
    if(invalid&&!latestConfirmed)throw new Error('Incomplete raid snapshot');
    if(invalid)return (data.items.length-invalid)+' weekends, older incomplete snapshots skipped';
    return `${data.items.length} weekends`;
}

export function raidRefreshDue(at){
    // Poll during the raid weekend and on Monday to catch the final snapshot.
    return [0,1,5,6].includes(at.getUTCDay())&&at.getUTCMinutes()%15===0;
}
export async function refreshRaids(env){
    const db=env.DB,lease=await tryLease(db,'collect_lease',COLLECT_LEASE_MS);
    if(!lease)return null;
    try{
        const result=await collectRaids(new CocApi(env),db,encodeTag(env.CLAN_TAG));
        await setMeta(db,'data_version',new Date().toISOString());
        return result;
    }finally{await lease.release();}
}

async function collectCurrentWar(api, db, clanTag, tag) {
    const war = await api.get(`/clans/${tag}/currentwar`);
    if (!war || war.state === 'notInWar') return 'not in war';
    if (!['preparation','inWar','warEnded'].includes(war.state)||!war.startTime||!war.endTime||war.clan?.tag!==clanTag||!war.opponent?.tag) throw new Error('Current war data unavailable');
    const isCwl = await db.prepare("SELECT 1 FROM wars WHERE kind = 'cwl' AND ours = 1 AND start_time = ?")
        .bind(war.startTime).first();
    if (isCwl) return 'cwl war (stored by cwl step)';
    await carryOver(api, db, `war_${war.startTime}`, war, war.opponent?.tag);
    await storeWar(db, war, { kind: 'regular', clanTag });
    return war.state;
}

/** Manual roster refresh: share the collector lease so an hourly run cannot
 * overwrite newer data or race the history rebuild. Refresh current war too. */
export async function refreshMembers(env) {
    const db = env.DB;
    const lease = await tryLease(db, 'collect_lease', COLLECT_LEASE_MS);
    if (!lease) return { busy: true };
    try {
        const previous = await getMeta(db, 'last_member_refresh');
        if (previous && Date.now() - Date.parse(previous) < 30_000) return { cooldown: true };
        const api = new CocApi(env), tag = encodeTag(env.CLAN_TAG);
        const clan = await api.get('/clans/' + tag);
        if (clan?.tag !== env.CLAN_TAG || !Array.isArray(clan.memberList)) throw new Error('Clan roster unavailable');
        await storeClan(db, clan);
        let warState=null, warError=null;
        try { warState=await collectCurrentWar(api,db,env.CLAN_TAG,tag); }
        catch(e){warError=publicReason(e?.message);console.error('manual current war',e?.message);}
        if(warState==='preparation'||warState==='cwl war (stored by cwl step)'){
            await refreshMatchupOpponents(env).catch(e=>console.error('matchup profile refresh',e?.message));
        }
        await rebuildHistory(db);
        // Own clan scouting must not keep an older roster for another hour.
        await db.prepare('DELETE FROM scouting_clans WHERE tag=?').bind(env.CLAN_TAG).run();
        const refreshedAt = new Date().toISOString();
        await setMeta(db, 'last_member_refresh', refreshedAt);
        await setMeta(db, 'data_version', refreshedAt);
        return { tags: clan.memberList.map(m => m.tag), refreshedAt, warState, warError };
    } finally {
        await lease.release().catch(e => console.error('lease release', e?.message));
    }
}

async function run(env, { warOnly, bootstrap }) {
    const db = env.DB;
    const report = { startedAt: new Date().toISOString(), steps: {}, ...(warOnly ? { warOnly } : {}), ...(bootstrap ? { bootstrap } : {}) };

    // Configuration problems are recorded too, so /api/status shows why nothing loads
    // (as a short, safe reason; the full message only goes to the Worker logs).
    let api;
    try {
        if (!env.CLAN_TAG || env.CLAN_TAG.includes('REPLACE')) throw new Error('CLAN_TAG is not set in wrangler.toml');
        api = new CocApi(env);
    } catch (e) {
        console.error('collect config', e.message);
        report.error = publicReason(e.message);
        report.finishedAt = new Date().toISOString();
        await setMeta(db, 'last_collect', report);
        return report;
    }
    const clanTag = env.CLAN_TAG;
    const tag = encodeTag(clanTag);

    const step = async (name, fn) => {
        try { report.steps[name] = (await fn()) ?? 'ok'; }
        catch (e) { report.steps[name] = `error: ${publicReason(e?.message)}`; console.error(name, e?.message); }
    };

    let clan = null;
    if (!warOnly) await step('clan', async () => {
        clan = await api.get(`/clans/${tag}`);
        if (!clan) throw new Error('clan not found');
        const day = isoDay();
        await storeClan(db, clan, day);
        return `${(clan.memberList || []).length} members`;
    });

    // One-off: compact older full CWL snapshots without losing attacks.
    if (!warOnly) await step('cwlTrim', () => trimStoredCwl(db));

    // CWL first, so the regular-war step can recognise a CWL war in /currentwar.
    await step('cwl', () => collectCwl(api, db, clanTag, tag));

    await step('currentWar', () => collectCurrentWar(api, db, clanTag, tag));
    await step('opponentProfiles', () => refreshMatchupOpponents(env));

    if (warOnly) {
        // The league group can disappear immediately after its last round.
        // Refresh the public log and its derived history during deadline runs too.
        await step('warlog', async () => {
            const row = await db.prepare('SELECT data FROM clan_daily ORDER BY date DESC LIMIT 1').first();
            if (row && JSON.parse(row.data).isWarLogPublic) return collectWarLog(api, db, tag);
            return 'private or unavailable';
        });
        await step('freezePlans', async () => `${await freezeEndedWars(db)} frozen`);
        await step('history', () => rebuildHistory(db).then(() => 'ok'));
        report.finishedAt = new Date().toISOString();
        // Quick runs keep their own record so the dashboard's status reflects the full hourly run.
        await setMeta(db, 'last_war_refresh', report);
        await setMeta(db, 'data_version', report.finishedAt);
        return report;
    }

    await step('raids', async () => {
        return collectRaids(api,db,tag);
    });

    if (clan?.isWarLogPublic) {
        await step('warlog', () => collectWarLog(api, db, tag));
    }

    // Wars that ended (seen live or finalised from the war log) keep the rules they were played under.
    await step('freezePlans', async () => `${await freezeEndedWars(db)} frozen`);
    await step('history', async () => { await rebuildHistory(db); });

    report.finishedAt = new Date().toISOString();
    await setMeta(db, 'last_collect', report);
    if (clan) await setMeta(db, 'last_success', report.finishedAt);
    // Last write: cached API responses are keyed by it, so they refresh only once everything is stored.
    await setMeta(db, 'data_version', report.finishedAt);
    return report;
}

/** Compacts older full CWL snapshots (runs once). */
async function trimStoredCwl(db) {
    if (await getMeta(db, 'cwl_trimmed')) return 'done';
    const wars = (await db.prepare("SELECT id, data FROM wars WHERE kind = 'cwl' AND ours = 0").all()).results;
    const groups = (await db.prepare('SELECT season, data FROM cwl_groups').all()).results;
    const stmts = [];
    for (const w of wars) {
        const war = JSON.parse(w.data);
        if (!war.trimmed) stmts.push(db.prepare('UPDATE wars SET data = ? WHERE id = ?').bind(JSON.stringify(trimCwlWar(war)), w.id));
    }
    for (const g of groups) stmts.push(db.prepare('UPDATE cwl_groups SET data = ? WHERE season = ?').bind(JSON.stringify(trimCwlGroup(JSON.parse(g.data))), g.season));
    for (let i = 0; i < stmts.length; i += 50) await db.batch(stmts.slice(i, i + 50));
    await setMeta(db, 'cwl_trimmed', true);
    return `${stmts.length} rows trimmed`;
}

/**
 * Whether one of our wars is near a deadline at `now`, worth a refresh
 * between hourly runs (the cron fires every 5 minutes; this check needs no
 * API call):
 * - its last 30 minutes and the 120 after it ends: /currentwar only shows a
 *   finished war until the next search starts, so this catches the final attacks
 */
export async function warDeadlineSoon(db, now = new Date()) {
    const {results}=await db.prepare("SELECT start_time,end_time,state FROM wars WHERE ours=1 AND state IN ('preparation','inWar')").all();
    const MIN=60_000,t=now.getTime();
    return results.some(r=>{
        const start=+parseCocDate(r.start_time),end=+parseCocDate(r.end_time);
        return (r.state==='preparation'&&start&&t>=start&&t<start+15*MIN)||(end&&t>=end-30*MIN&&t<=end+120*MIN);
    });
}

// The hourly collection already covers preparation. Half-hour ticks discover
// new wars and refresh battles, without fetching every player profile.
export async function halfHourWarDue(db, at) {
    if(at.getUTCMinutes()!==30)return false;
    const {results}=await db.prepare("SELECT state,start_time,end_time FROM wars WHERE ours=1 AND state IN ('preparation','inWar')").all();
    const t=+at;
    const active=results.filter(w=>+parseCocDate(w.end_time)>t);
    return !active.length||active.some(w=>w.state==='inWar'||+parseCocDate(w.start_time)<=t);
}

export async function collectCwl(api, db, clanTag, tag) {
    let group = await api.get(`/clans/${tag}/currentwar/leaguegroup`, { nullOn: [404, 500] });
    const liveGroup = !!group?.season;
    if (!liveGroup) {
        // At the season boundary the live group endpoint may disappear before
        // all final snapshots are collected. Known war tags remain queryable.
        const row = await db.prepare("SELECT data FROM cwl_groups WHERE updated_at > ? ORDER BY season DESC LIMIT 1")
            .bind(new Date(Date.now() - 48 * 3600000).toISOString()).first();
        if (!row) return 'no active CWL';
        group = JSON.parse(row.data);
    }
    if(liveGroup){
        const previous=await db.prepare('SELECT data FROM cwl_groups WHERE season=?').bind(group.season).first();
        const saved=previous&&JSON.parse(previous.data).warLeague;
        const confirmed=confirmedCwlSeason(clanTag,group.season);
        group.warLeague=confirmed?.warLeague||saved||group.warLeague||await recordedCwlLeague(db,group.season);
        if(confirmed){group.resultLeague=confirmed.resultLeague;group.leagueSource=confirmed.source;}
    }
    if (liveGroup) await db.prepare('INSERT OR REPLACE INTO cwl_groups (season, state, data, updated_at) VALUES (?, ?, ?, ?)')
        .bind(group.season, group.state, JSON.stringify(trimCwlGroup(group)), new Date().toISOString()).run();

    // Finished wars with rosters never change; re-fetch score-only rows while still available.
    const { results } = await db.prepare("SELECT id, state, json_array_length(data, '$.clan.members') AS own_count, json_array_length(data, '$.opponent.members') AS opp_count, json_extract(data, '$.teamSize') AS team_size FROM wars WHERE season = ?").bind(group.season).all();
    const done = new Set(results.filter(r => r.state === 'warEnded' && r.team_size > 0 && r.own_count === r.team_size && r.opp_count === r.team_size).map(r => r.id));

    let fetched = 0;
    const failures = [];
    for (const [i, round] of (group.rounds || []).entries()) {
        for (const warTag of round.warTags || []) {
            if (!warTag || warTag === '#0' || done.has(`cwl_${warTag.replace('#', '')}`)) continue;
            let war;
            try { war = await api.get(`/clanwarleagues/wars/${encodeTag(warTag)}`); }
            catch (e) { failures.push(e); continue; }
            if (!war || war.state === 'notInWar') continue;
            const ours = war.clan?.tag === clanTag || war.opponent?.tag === clanTag;
            if (ours) {
                const opponentTag = war.clan?.tag === clanTag ? war.opponent?.tag : war.clan?.tag;
                await carryOver(api, db, `cwl_${warTag.replace('#', '')}`, war, opponentTag);
            }
            await storeWar(db, { attacksPerMember: 1, ...war }, {
                kind: 'cwl', ours, season: group.season, round: i + 1, warTag, clanTag
            });
            if (war.state === 'warEnded' && war.teamSize > 0 && war.clan?.members?.length === war.teamSize && war.opponent?.members?.length === war.teamSize) done.add(`cwl_${warTag.replace('#', '')}`);
            fetched++;
        }
    }
    // Only confirm the season once every scheduled matchup has a final
    // snapshot; never invent the result of a missing CWL war.
    if (!liveGroup && group.state !== 'ended' && group.rounds?.length === 7 &&
        group.rounds.every(r => r.warTags?.length === 4 && r.warTags.every(t => t && t !== '#0' && done.has(`cwl_${t.replace('#', '')}`)))) {
        group.state = 'ended';
        await db.prepare('UPDATE cwl_groups SET state = ?, data = ? WHERE season = ?')
            .bind(group.state, JSON.stringify(trimCwlGroup(group)), group.season).run();
    }
    if (failures.length) throw failures[0];
    return `${group.season} ${group.state}, ${fetched} wars updated`;
}

/**
 * Stores the public war log and uses it to finalise regular wars whose last
 * snapshot was taken before the war ended (score/result only; attacks made in
 * the final minutes are not in the log).
 */
async function collectWarLog(api, db, tag) {
    const log = await api.get(`/clans/${tag}/warlog?limit=200`);
    const items = log?.items || [];
    if (items.length === 0) return 'empty';

    await db.batch(items.map(item => db.prepare(`INSERT INTO warlog (end_time, result, data) VALUES (?, ?, ?)
        ON CONFLICT(end_time) DO UPDATE SET result=excluded.result,data=excluded.data
        WHERE warlog.result IS NOT excluded.result OR warlog.data IS NOT excluded.data`)
        .bind(item.endTime, item.result || null, JSON.stringify(item))));

    const { results } = await db.prepare("SELECT id, data, end_time FROM wars WHERE kind = 'regular' AND state = 'inWar'").all();
    let finalised = 0;
    for (const row of results) {
        if (parseCocDate(row.end_time) > new Date()) continue;
        const war = JSON.parse(row.data);
        const entry = findLogEntry(items, war);
        if (!entry) continue;
        for (const side of ['clan', 'opponent']) {
            Object.assign(war[side], {
                stars: entry[side].stars,
                destructionPercentage: entry[side].destructionPercentage,
                attacks: entry[side].attacks ?? war[side].attacks
            });
        }
        war.state = 'warEnded';
        war.finalizedFromWarLog = true;
        await db.prepare("UPDATE wars SET state = 'warEnded', data = ? WHERE id = ?").bind(JSON.stringify(war), row.id).run();
        finalised++;
    }
    return `${items.length} entries, ${finalised} wars finalised`;
}

/**
 * Keeps what we add to a war across hourly updates (inputs for the win predictor):
 * - opponentProfile: the opponent's clan profile and war-log summary, fetched once per war
 * - timeline: one { at, order } entry per collection on battle day, where `order`
 *   is the newest attack made by then. It shows how far the war had got at each
 *   hour, so the predictor can replay the war against the clock and learn
 *   when attacks usually happen.
 */
async function carryOver(api, db, id, war, opponentTag) {
    const row = await db.prepare('SELECT data FROM wars WHERE id = ?').bind(id).first();
    const existing = row ? JSON.parse(row.data) : {};

    war.timeline = existing.timeline || [];
    if (war.state === 'inWar' || war.state === 'warEnded') {
        const order = Math.max(0, ...[war.clan, war.opponent].flatMap(side => (side?.members || []).flatMap(m => (m.attacks || []).map(a => a.order))));
        const last = war.timeline[war.timeline.length - 1];
        if (!last || last.order !== order) war.timeline.push({ at: new Date().toISOString(), order });
    }

    if (existing.opponentProfile) { war.opponentProfile = existing.opponentProfile; return; }
    if (!opponentTag || war.state === 'warEnded') return;
    try {
        war.opponentProfile = await clanWarProfile(api, opponentTag);
    } catch (e) {
        console.error('opponent profile', e);
    }
}

/**
 * The war log's end time can differ from the war's by a second, so match on
 * the opponent and an end time within an hour.
 */
export function findLogEntry(items, war) {
    const end = parseCocDate(war.endTime).getTime();
    return items.find(i => i.opponent?.tag === war.opponent?.tag
        && Math.abs(parseCocDate(i.endTime).getTime() - end) < 3600_000);
}
