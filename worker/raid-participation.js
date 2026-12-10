/** Confirmed completed raids and their recorded start-day roster. No estimates from today's roster. */
const valid = n => Number.isInteger(n) && n >= 0;
export function raidParticipation({ start_time: startTime, member_count, roster_tags, raid_members, total_attacks }) {
    const roster = typeof roster_tags === 'string' ? new Set(roster_tags.split(',').filter(Boolean)) : null;
    const completeRoster = roster && valid(member_count) && roster.size === member_count;
    const rosterCount = completeRoster ? roster.size : null;
    const row = { startTime, rosterCount, participants: null, memberParticipants: null, outside: null, used: null, available: null, participationRate: null, attackUsage: null };
    let members;
    try { members = JSON.parse(raid_members); } catch { return row; }
    if (!Array.isArray(members) || members.some(m => !m || typeof m.tag !== 'string' || !m.tag || !valid(m.attacks)) ||
        new Set(members.map(m => m.tag)).size !== members.length) return row;
    const used = members.reduce((n, m) => n + m.attacks, 0);
    if (!valid(total_attacks) || total_attacks !== used) return row;
    const active = members.filter(m => m.attacks > 0);
    row.participants = active.length;
    row.used = used;
    if (completeRoster) {
        row.rosterTags = [...roster];
        row.activeTags = active.map(m=>m.tag);
        row.memberParticipants = active.filter(m => roster.has(m.tag)).length;
        row.outside = active.length - row.memberParticipants;
        if (rosterCount > 0) row.participationRate = row.memberParticipants / rosterCount;
    }
    if (active.every(m => valid(m.attackLimit) && m.attackLimit > 0 && valid(m.bonusAttackLimit) && m.attacks <= m.attackLimit + m.bonusAttackLimit)) {
        row.available = active.reduce((n, m) => n + m.attackLimit + m.bonusAttackLimit, 0);
        if (row.available) row.attackUsage = used / row.available;
    }
    return row;
}

export async function getRaidParticipation(db) {
    // Extract the small member summary only; do not load detailed attack/defense logs.
    // The daily snapshot is the latest recorded roster for that UTC day, not the exact start instant.
    const { results } = await db.prepare(`
        SELECT r.start_time, json_extract(r.data, '$.members') AS raid_members,
            json_extract(r.data, '$.totalAttacks') AS total_attacks,
            c.member_count,
            (SELECT group_concat(m.tag) FROM member_daily m WHERE m.date = c.date) AS roster_tags
        FROM raids r LEFT JOIN clan_daily c ON c.date = CASE
            WHEN substr(r.start_time,5,1) = '-' THEN substr(r.start_time,1,10)
            ELSE substr(r.start_time,1,4)||'-'||substr(r.start_time,5,2)||'-'||substr(r.start_time,7,2)
        END
        WHERE r.state = 'ended' ORDER BY r.start_time DESC
    `).all();
    return results.map(raidParticipation);
}
