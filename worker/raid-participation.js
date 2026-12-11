import {confirmedRaidMembers,raidTotals,liveRaidMetrics} from '../public/js/event-evidence.js';
/** Confirmed completed raids and their recorded start-day roster. No estimates from today's roster. */
const valid = n => Number.isInteger(n) && n >= 0;
export function raidParticipation({ start_time: startTime, end_time: endTime, member_count, roster_tags, raid_members, total_attacks }) {
    const roster = typeof roster_tags === 'string' ? new Set(roster_tags.split(',').filter(Boolean)) : null;
    const completeRoster = roster && valid(member_count) && roster.size === member_count;
    const rosterCount = completeRoster ? roster.size : null;
    const row = { startTime, endTime, rosterCount, participants: null, memberParticipants: null, outside: null, used: null, available: null, participationRate: null, attackUsage: null, cohortAttackUsage:null, cohortUsed:null, cohortAvailable:null };
    let members;
    try { members = JSON.parse(raid_members); } catch { return row; }
    if(!confirmedRaidMembers(members,total_attacks))return row;
    const used=total_attacks;
    const active = members.filter(m => m.attacks > 0);
    row.participants = active.length;
    row.used = used;
    if (completeRoster) {
        row.rosterTags = [...roster];
        row.activeTags = active.map(m=>m.tag);
        row.memberParticipants = active.filter(m => roster.has(m.tag)).length;
        row.outside = active.length - row.memberParticipants;
        if (rosterCount > 0) row.participationRate = row.memberParticipants / rosterCount;
        const cohort=liveRaidMetrics({members,totalAttacks:used},[...roster].map(tag=>({tag})));
        row.cohortUsed=cohort.used;row.cohortAvailable=cohort.available;
        if(cohort.available>0)row.cohortAttackUsage=cohort.used/cohort.available;
    }
    row.available=raidTotals({members,totalAttacks:used}).available;
    if(row.available)row.attackUsage=used/row.available;
    return row;
}

export async function getRaidParticipation(db) {
    // Extract the small member summary only; do not load detailed attack/defense logs.
    // The daily snapshot is the latest recorded roster for that UTC day, not the exact start instant.
    const { results } = await db.prepare(`
        SELECT r.start_time,r.end_time, json_extract(r.data, '$.members') AS raid_members,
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
