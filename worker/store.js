import {observedDonationReset} from '../public/js/donations.js';
/**
 * D1 writes used by the collector, plus small meta helpers.
 */
import { normalizeWar, isoDay } from './coc.js';

const now = () => new Date().toISOString();

/** Saves the clan's state for `date`: clan counters + full roster rows. */
export async function storeClan(db, clan, date = isoDay()) {
    const members = clan.memberList || clan.members || [];
    const { memberList, ...clanOnly } = clan;
    const prior=await db.prepare('SELECT tag,donations,donations_received,date FROM member_daily WHERE date=(SELECT MAX(date) FROM member_daily WHERE date<=?)').bind(date).all();
    const sameDay=prior.results.some(r=>r.date===date);
    const seqRow=await db.prepare('SELECT MAX(seq) AS seq FROM donation_samples WHERE date=?').bind(date).first();
    const reset=observedDonationReset(prior.results,members),seq=(seqRow?.seq??0)+Number(sameDay&&reset);

    const stmts = [
        // Preserve today's last known values even if a member leaves or a
        // clan-wide counter reset occurs before the next daily snapshot.
        db.prepare('INSERT OR IGNORE INTO donation_samples(date,tag,seq,name,town_hall,donations,donations_received) SELECT date,tag,0,name,town_hall,donations,donations_received FROM member_daily WHERE date=? AND NOT EXISTS(SELECT 1 FROM donation_samples d WHERE d.date=member_daily.date AND d.tag=member_daily.tag)').bind(date),
        db.prepare(`INSERT OR REPLACE INTO clan_daily
            (date, member_count, clan_level, clan_points, capital_points, war_wins, war_losses, war_ties, war_win_streak, data, updated_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).bind(
            date, members.length, clan.clanLevel ?? null, clan.clanPoints ?? null, clan.clanCapitalPoints ?? null,
            clan.warWins ?? null, clan.warLosses ?? null, clan.warTies ?? null, clan.warWinStreak ?? null,
            JSON.stringify(clanOnly), now()),
        // Members who left earlier today must not linger in today's roster.
        db.prepare('DELETE FROM member_daily WHERE date = ? AND tag NOT IN (SELECT value FROM json_each(?))').bind(date, JSON.stringify(members.map(m => m.tag)))
    ];
    for (const m of members) {
        const { playerHouse, ...slim } = m;
        stmts.push(db.prepare(`INSERT INTO donation_samples(date,tag,seq,name,town_hall,donations,donations_received,reset) VALUES (?,?,?,?,?,?,?,?)
            ON CONFLICT(date,tag,seq) DO UPDATE SET name=excluded.name,town_hall=excluded.town_hall,donations=excluded.donations,donations_received=excluded.donations_received,reset=MAX(donation_samples.reset,excluded.reset)
            WHERE donation_samples.name IS NOT excluded.name OR donation_samples.town_hall IS NOT excluded.town_hall OR donation_samples.donations IS NOT excluded.donations OR donation_samples.donations_received IS NOT excluded.donations_received`).bind(date,m.tag,seq,m.name,m.townHallLevel??null,m.donations??null,m.donationsReceived??null,Number(reset)));

        stmts.push(db.prepare(`INSERT INTO member_daily
            (date, tag, name, role, town_hall, exp_level, trophies, donations, donations_received, data)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT(date,tag) DO UPDATE SET name=excluded.name, role=excluded.role,
            town_hall=excluded.town_hall, exp_level=excluded.exp_level, trophies=excluded.trophies,
            donations=excluded.donations, donations_received=excluded.donations_received, data=excluded.data
            WHERE member_daily.data IS NOT excluded.data OR member_daily.name IS NOT excluded.name
            OR member_daily.role IS NOT excluded.role OR member_daily.town_hall IS NOT excluded.town_hall
            OR member_daily.exp_level IS NOT excluded.exp_level OR member_daily.trophies IS NOT excluded.trophies
            OR member_daily.donations IS NOT excluded.donations OR member_daily.donations_received IS NOT excluded.donations_received`).bind(
            date, m.tag, m.name, m.role, m.townHallLevel ?? null, m.expLevel ?? null, m.trophies ?? null,
            m.donations ?? null, m.donationsReceived ?? null, JSON.stringify(slim)));
    }
    // Preserve known departures even if the player rejoins on the same day:
    // a lifetime achievement increase across that interval is not clan points.
    const stamp=now(),breakAt=date===stamp.slice(0,10)?stamp:date+'T23:59:59.999Z';
    const missing=prior.results.filter(p=>!members.some(m=>m.tag===p.tag));
    for(const p of missing)stmts.push(db.prepare(`INSERT INTO games_membership_breaks(tag,at)
        SELECT ?,? WHERE ?=(SELECT MAX(date) FROM clan_daily)
        ON CONFLICT(tag) DO UPDATE SET at=MAX(games_membership_breaks.at,excluded.at)`).bind(p.tag,breakAt,date));
    // Only the newest authoritative roster may revoke access. Do it in the
    // same transaction as the roster replacement.
    stmts.push(
        db.prepare(`INSERT INTO player_admin_audit(tag,action,at) SELECT tag,'clan-exit',? FROM player_admins
            WHERE ?=(SELECT MAX(date) FROM clan_daily) AND tag NOT IN (SELECT tag FROM member_daily WHERE date=?)`).bind(now(),date,date),
        db.prepare(`DELETE FROM player_admins WHERE ?=(SELECT MAX(date) FROM clan_daily) AND tag NOT IN (SELECT tag FROM member_daily WHERE date=?)`).bind(date,date),
        db.prepare(`DELETE FROM member_sessions WHERE ?=(SELECT MAX(date) FROM clan_daily) AND verified_at<=? AND tag NOT IN (SELECT tag FROM member_daily WHERE date=?)`).bind(date,now(),date)
    );
    await db.batch(stmts);
}

/**
 * Another clan's CWL war: keep scores and compact lineups/attacks for scouting.
 * Our own wars are stored whole.
 */
export function trimCwlWar(war) {
    const side = (s) => s && {
        tag: s.tag, name: s.name, badgeUrls: s.badgeUrls, clanLevel: s.clanLevel,
        attacks: s.attacks, stars: s.stars, destructionPercentage: s.destructionPercentage,
        ...(Array.isArray(s.members) ? {members:s.members.map(m=>({
            tag:m.tag,name:m.name,townhallLevel:m.townhallLevel,mapPosition:m.mapPosition,
            attacks:(m.attacks||[]).map(a=>({defenderTag:a.defenderTag,stars:a.stars,destructionPercentage:a.destructionPercentage,order:a.order}))
        }))} : {})
    };
    const { clan, opponent, ...rest } = war;
    return { ...rest, clan: side(clan), opponent: side(opponent), trimmed: true };
}

/** A CWL group with compact registered rosters. */
export function trimCwlGroup(group) {
    return { ...group, clans: (group.clans || []).map(c => ({...c, ...(Array.isArray(c.members) ? {members:c.members.map(m=>({tag:m.tag,name:m.name,townHallLevel:m.townHallLevel}))} : {})})) };
}

/** Saves one war. `opts`: { kind, ours, season, round, warTag, clanTag } */
export async function storeWar(db, rawWar, opts = {}) {
    const kind = opts.kind || 'regular';
    let war = opts.clanTag ? normalizeWar(rawWar, opts.clanTag) : rawWar;
    if (kind === 'cwl' && opts.ours === false) war = trimCwlWar(war);
    const id = kind === 'cwl' ? `cwl_${opts.warTag.replace('#', '')}` : `war_${war.startTime}`;
    await db.prepare(`INSERT INTO wars
        (id, kind, ours, season, round, state, start_time, end_time, data, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET kind=excluded.kind, ours=excluded.ours, season=excluded.season, round=excluded.round,
        state=excluded.state, start_time=excluded.start_time, end_time=excluded.end_time, data=excluded.data, updated_at=excluded.updated_at
        WHERE wars.data IS NOT excluded.data OR wars.kind IS NOT excluded.kind OR wars.ours IS NOT excluded.ours OR wars.season IS NOT excluded.season OR wars.round IS NOT excluded.round OR wars.state IS NOT excluded.state OR wars.start_time IS NOT excluded.start_time OR wars.end_time IS NOT excluded.end_time`).bind(
        id, kind, opts.ours === false ? 0 : 1, opts.season ?? null, opts.round ?? null,
        war.state, war.startTime, war.endTime, JSON.stringify(war), now()).run();
    return id;
}

export async function storeRaid(db, raid) {
    await db.prepare(`INSERT INTO raids (start_time, end_time, state, data, updated_at)
        VALUES (?, ?, ?, ?, ?) ON CONFLICT(start_time) DO UPDATE SET end_time=excluded.end_time,state=excluded.state,data=excluded.data,updated_at=excluded.updated_at WHERE raids.state!='ended' OR excluded.state='ended'`).bind(raid.startTime, raid.endTime, raid.state, JSON.stringify(raid), now()).run();
}

export async function setMeta(db, key, value) {
    await db.prepare('INSERT OR REPLACE INTO meta (key, value) VALUES (?, ?)').bind(key, JSON.stringify(value)).run();
}

export async function getMeta(db, key) {
    const row = await db.prepare('SELECT value FROM meta WHERE key = ?').bind(key).first();
    return row ? JSON.parse(row.value) : null;
}

/**
 * Takes the lease `key` atomically: succeeds only when nobody holds it, or the
 * holder started more than `staleMs` ago (a run that was killed never
 * releases it). Resolves { release() } or null when someone else holds it.
 */
export async function tryLease(db, key, staleMs, at = Date.now()) {
    const value = JSON.stringify({ startedAt: new Date(at).toISOString(), id: crypto.randomUUID() });
    const r = await db.prepare(`INSERT INTO meta (key, value) VALUES (?, ?)
        ON CONFLICT (key) DO UPDATE SET value = excluded.value
        WHERE json_extract(meta.value, '$.startedAt') IS NULL OR json_extract(meta.value, '$.startedAt') < ?`)
        .bind(key, value, new Date(at - staleMs).toISOString()).run();
    if ((r?.meta?.changes ?? 0) !== 1) return null;
    return {
        // Only deletes our own lease, never one a later run took over.
        release: () => db.prepare('DELETE FROM meta WHERE key = ? AND value = ?').bind(key, value).run()
    };
}
