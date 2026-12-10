/** Shared rule definitions and pure, conservative activity calculations.
 * A missing record is never treated as a missed attack or zero points. */
import { parseCoc } from './util.js';
import {confirmedRaidMembers, raidPlayerEvidence, gameObservation} from './event-evidence.js';

import { validateRules, defaultRules } from './activity-rules.js';

const DAY = 86400000;
const day = t => Math.floor(t / DAY);
const timestamp = s => s ? Date.parse(s) : NaN;
const eventTime = s => {
    if (!s) return NaN;
    const t = /^\d{8}T/.test(s) ? +parseCoc(s) : Date.parse(s);
    return Number.isFinite(t) ? t : NaN;
};
const finite = n => typeof n === 'number' && Number.isFinite(n);
const between = (t, from, to) => Number.isFinite(t) && t >= from && t <= to;
const result = (rule, status, value = null, limit = null) => ({ rule, status, value, limit });

/** Current roster only; time window uses completed event end dates. Grace
 * applies to known join dates, and excludes events starting during the grace
 * period even after it expires. For members present before tracking, the
 * first observed date is a lower bound, not an actual join date. */
export function activityRows(data, settings, now = Date.now()) {
    const rules = validateRules(settings) ?? defaultRules();
    const available = data.available ?? {};
    const has = key => available[key] !== false;
    const from = now - rules.periodDays * DAY;
    const tracking = timestamp(data.history?.trackingSince);
    const latestRoster = timestamp(data.memberDates?.[0] ?? data.history?.clanDaily?.at(-1)?.date);
    const observed = has('history') && has('memberDates') && finite(tracking) && finite(latestRoster) && now - latestRoster < 3 * DAY;
    const snapshots = new Set((data.memberDates ?? []).map(timestamp).filter(finite).map(day));
    const wars = has('wars') ? (data.wars ?? []).filter(w => w.state === 'warEnded' &&
        between(eventTime(w.endTime), from, now) && Array.isArray(w.clan?.members)) : [];
    const raidCandidates = has('raids') ? (data.raids ?? []).filter(r => r.state === 'ended' &&
        between(eventTime(r.endTime), from, now)) : [];
    const raids = raidCandidates.filter(r=>confirmedRaidMembers(r.members,r.totalAttacks)!==null);
    const seasons = has('games') ? (data.games?.seasons ?? []) : [];
    const latestSeason = seasons[0] ?? null;
    const lifetime = has('games') ? data.games?.lifetime ?? {} : {};
    const members = has('clan') ? data.members ?? [] : [];
    return members.map(member => {
        const tag = member.tag;
        const joined = has('history') ? data.history?.joinedAt?.[tag] : null;
        const joinedTime = timestamp(joined?.date);
        const exact = !!joined && !joined.beforeTracking && finite(joinedTime);
        const graceUntil = exact ? joinedTime + rules.graceDays * DAY : NaN;
        const inGrace = exact && now < graceUntil;
        const knownFrom = observed && finite(joinedTime) ? Math.max(tracking, joinedTime, exact ? graceUntil : -Infinity) : NaN;
        const eligibleFrom = Math.max(from, knownFrom);
        const eligibleDays = finite(eligibleFrom) ? Math.max(0, Math.ceil((now - eligibleFrom) / DAY)) : 0;
        const daysCovered = eligibleDays ? [...snapshots].filter(d => d >= day(eligibleFrom) && d <= day(now)).length : 0;
        // A whole observation window or a known shorter membership interval is required
        // before absence can be treated as evidence. Snapshot gaps cannot be zero-filled.
        const sufficient = observed && finite(eligibleFrom) && eligibleDays >= 7 &&
            (tracking <= from || (exact && joinedTime >= tracking && joinedTime >= from)) &&
            daysCovered >= Math.ceil(eligibleDays * 0.8);
        const ownWars = wars.flatMap(w => {
            const m = w.clan.members.find(p => p.tag === tag);
            return m ? [{ w, m }] : [];
        });
        // Individual archive records prove appearances for this clan, not a full
        // clan-wide opportunity. Match the official snapshot before counting.
        const archiveSeen=new Set();
        const archived=(has('archiveWars')&&data.clan?.tag?data.archiveWars||[]:[]).filter(a=>{
            const end=eventTime(a.date);
            if(a.tag!==tag||a.clan!==data.clan.tag||!a.enemy||!['CW','CWL'].includes(a.kind)||!between(end,from,now))return false;
            const key=[a.enemy,a.kind,end].join('|');
            if(archiveSeen.has(key)||ownWars.some(({w})=>w.opponent?.tag===a.enemy&&Math.abs(eventTime(w.endTime)-end)<1000))return false;
            archiveSeen.add(key);return true;
        });
        const archiveEligible=archived.filter(a=>!exact||eventTime(a.date)-DAY>=graceUntil);
        const archivedAttacks=archived.flatMap(a=>a.attacks||[]);
        const cwCount = ownWars.filter(x => x.w.kind !== 'cwl').length+archived.filter(a=>a.kind==='CW').length;
        const cwlCount = ownWars.filter(x => x.w.kind === 'cwl').length+archived.filter(a=>a.kind==='CWL').length;
        const allAttacks = [...ownWars.flatMap(({ m }) => Array.isArray(m.attacks) ? m.attacks : []),...archivedAttacks];
        const validAttacks = allAttacks.filter(a => finite(a.stars) && a.stars >= 0 && a.stars <= 3);
        const avgStars = validAttacks.length ? validAttacks.reduce((a,b) => a+b.stars,0) / validAttacks.length : null;
        const relevantWars = ownWars.filter(({w}) => finite(eligibleFrom) && eventTime(w.startTime) >= eligibleFrom);
        // A final CW/CWL lineup already proves that an attack was required.
        // With grace disabled, the start of roster tracking must not hide a
        // recorded miss. Still exclude wars before a known current membership
        // (e.g. a player who left and joined again). Grace-enabled rules keep
        // the conservative existing eligibility window.
        const eligibleAttackWars = rules.graceDays === 0
            ? ownWars.filter(({w}) => !exact || eventTime(w.startTime) >= joinedTime)
            : relevantWars;
        const relevantAttacks = [...eligibleAttackWars.flatMap(({m}) => Array.isArray(m.attacks) ? m.attacks : []),...archiveEligible.flatMap(a=>a.attacks||[])]
            .filter(a => finite(a.stars) && a.stars >= 0 && a.stars <= 3);
        const confirmedLineup=({w})=>!w.finalizedFromWarLog&&(!Number.isInteger(w.teamSize)||w.clan.members.length===w.teamSize)&&(!Number.isInteger(w.clan.attacks)||w.clan.members.reduce((n,m)=>n+(m.attacks?.length||0),0)===w.clan.attacks);
        const countMissed = entries => entries.filter(confirmedLineup).reduce((sum,{w,m}) => sum + Math.max(0, (w.attacksPerMember ?? (w.kind === 'cwl' ? 1 : 2)) - (m.attacks?.length ?? 0)), 0);
        const archiveMisses=a=>Number.isInteger(a.used)&&Number.isInteger(a.available)&&a.used>=0&&a.available>=a.used?a.available-a.used:null;
        // One rule violation per war or CWL round, regardless of unused attacks.
        const missed = eligibleAttackWars.filter(e=>countMissed([e])>0).length+archiveEligible.filter(a=>archiveMisses(a)>0).length;
        const missedEvents=ownWars.filter(e=>countMissed([e])>0).length+archived.filter(a=>archiveMisses(a)>0).length;
        const allMissed = countMissed(ownWars)+archived.reduce((n,a)=>n+(archiveMisses(a)??0),0);
        const eligibleRegular = wars.filter(w => w.kind !== 'cwl' && finite(eligibleFrom) && eventTime(w.startTime) >= eligibleFrom);
        // Recorded lineups prove participation even before daily roster tracking.
        // A known join/grace date still excludes earlier commitments.
        const participationWars = ownWars.filter(({w}) => !exact || eventTime(w.startTime) >= graceUntil);
        const enteredCwl = participationWars.filter(({w}) => w.kind === 'cwl').length+archiveEligible.filter(a=>a.kind==='CWL').length;
        const enteredWars = participationWars.length+archiveEligible.length;
        // Only selected CWL rounds are opportunities: benching must not raise the quota.
        const eligibleWarCount = eligibleRegular.length + enteredCwl+archiveEligible.filter(a=>a.kind==='CW'&&!eligibleRegular.some(w=>w.opponent?.tag===a.enemy&&Math.abs(eventTime(w.endTime)-eventTime(a.date))<1000)).length;
        // War log entries without detailed snapshots are not usable for participation.
        const missingWarDetails = (data.history?.warlog ?? []).some(log => {
            const end = eventTime(log.endTime);
            return finite(eligibleFrom) && between(end, eligibleFrom, now) &&
                !wars.some(w => Math.abs(eventTime(w.endTime) - end) < 3600000 &&
                    (!log.opponent?.tag || w.opponent?.tag === log.opponent.tag));
        });
        const eligibleRaids = raids.filter(r => finite(eligibleFrom) && eventTime(r.startTime) >= eligibleFrom);
        const tookPart = r => raidPlayerEvidence(r,tag,true)?.participated === true;
        const raidCount = raids.filter(tookPart).length;
        const raidParticipated = eligibleRaids.filter(tookPart).length;
        const raidCoverageComplete = !raidCandidates.some(r=>finite(eligibleFrom)&&eventTime(r.startTime)>=eligibleFrom&&!raids.includes(r));
        const raidRate = eligibleRaids.length && raidCoverageComplete ? raidParticipated / eligibleRaids.length * 100 : null;
        const latestPlayer = latestSeason?.players?.find(p => p.tag === tag);
        const game = gameObservation(latestPlayer,latestSeason);
        const currentPoints = game.points;
        const gamesTotal = lifetime[tag]?.value;
        const gamesPartial = !!latestPlayer && (!finite(timestamp(latestPlayer.startAt)) ||
            timestamp(latestPlayer.startAt) >= timestamp(latestSeason?.start));
        // Only a completed season inside the selected window, with a baseline
        // prior to its start and a reading at/after the last observed change.
        const gameEligible = latestSeason?.end && finite(eligibleFrom) &&
            timestamp(latestSeason.start) >= eligibleFrom &&
            between(timestamp(latestSeason.end), from, now) &&
            game.complete;
        const assessments = [];
        for (const [key, rule] of Object.entries(rules.rules)) {
            if (!rule.enabled) continue;
            const target = rule.value;
            let assessment = result(key,'unknown');
            if (inGrace) assessment = result(key,'grace');
            else if (key === 'games' && gameEligible)
                assessment = result(key,currentPoints >= target ? 'pass' : 'fail',currentPoints,target);
            // Completed weekends after known membership/grace are direct
            // opportunities. They don't require seven days of roster history
            // or any war data; evaluate the recorded eligible weekends.
            else if (key === 'raids' && has('raids') && raidRate!==null)
                assessment = result(key,raidRate >= target ? 'pass' : 'fail',raidRate,target);
            else if (key === 'cw' && has('wars')) {
                const fullNeed = Math.ceil(target * (exact ? Math.min(rules.periodDays, Math.max(0, Math.ceil((now-graceUntil)/DAY))) : rules.periodDays) / 30);
                const complete = sufficient && !missingWarDetails && eligibleWarCount > 0;
                const need = complete ? Math.min(eligibleWarCount, fullNeed) : fullNeed;
                // Positive evidence is valid independently of roster coverage.
                // Incomplete coverage must never turn a lower count into a breach.
                const value = enteredWars || complete ? enteredWars : null;
                assessment = result(key, value !== null && value >= need ? 'pass' : complete ? 'fail' : 'unknown', value, need);
            } else if (key === 'missed' && has('wars') && (eligibleAttackWars.length||archiveEligible.some(a=>archiveMisses(a)!==null))) {
                // A proven breach remains a breach even with gaps; a pass needs
                // complete coverage, otherwise additional missed attacks are unknown.
                assessment = result(key,missed > target ? 'fail' : sufficient && !missingWarDetails && eligibleAttackWars.every(confirmedLineup) && archiveEligible.every(a=>archiveMisses(a)!==null) ? 'pass' : 'unknown',missed,target);
            } else if (key === 'stars' && has('wars') && relevantAttacks.length >= 3) {
                // Three recorded attacks provide an observed average, even if
                // other criteria or earlier war history are not yet available.
                const avg = relevantAttacks.reduce((sum,a) => sum + a.stars,0) / relevantAttacks.length;
                assessment = result(key,avg >= target ? 'pass' : 'fail',avg,target);
            }
            assessments.push(assessment);
        }
        const failures = assessments.filter(a => a.status === 'fail').length;
        const unknown = assessments.filter(a => a.status === 'unknown').length;
        // Severity depends on enabled rules, not on how many rules exist.
        // Failing the only enabled rule is a full rule violation.
        const violation = failures >= 2 || (assessments.length === 1 && failures === 1);
        const status = !assessments.length ? 'unrated' : inGrace ? 'grace' : violation ? 'violation' :
            failures === 1 ? 'review' : unknown ? 'unknown' : 'active';
        return {
            tag, name: member.name, role: member.role, th: member.townHallLevel,
            missedWars: [...eligibleAttackWars.flatMap(({w,m})=>{
                const missing=countMissed([{w,m}]);
                return missing?[{id:w.id,kind:w.kind,opponent:w.opponent?.name,endTime:w.endTime,missing}]:[];
            }),...archiveEligible.filter(a=>archiveMisses(a)>0).map(a=>({kind:a.kind==='CWL'?'cwl':'regular',opponent:a.enemy,endTime:a.date,missing:archiveMisses(a)}))],

            joined: joined?.date ?? null, beforeTracking: joined?.beforeTracking ?? false,
            currentPoints, gamesPartial, lifetimePoints: finite(gamesTotal) ? gamesTotal : null,
            lifetimeAt: lifetime[tag]?.valueAt ?? null,
            raidCount: has('raids') && raids.length && raids.length===raidCandidates.length ? raidCount : null,
            raided: has('raids') && finite(eligibleFrom) && raidCoverageComplete ? raidParticipated : null,
            raidEligible: has('raids') && finite(eligibleFrom) && raidCoverageComplete ? eligibleRaids.length : null,
            raidRate, cw: has('wars') && (cwCount || sufficient) ? cwCount : null, cwl: has('wars') && (cwlCount || sufficient) ? cwlCount : null,
            attackCount: has('wars') && (ownWars.length || archived.length || sufficient) ? validAttacks.length : null,
            missed: has('wars') && (ownWars.some(confirmedLineup)||archived.some(a=>archiveMisses(a)!==null)) ? allMissed : null,
            missedEvents: has('wars') && (ownWars.some(confirmedLineup)||archived.some(a=>archiveMisses(a)!==null)) ? missedEvents : null,
            avgStars, assessments, failures, unknown, status
        };
    });
}
