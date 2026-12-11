import {confirmedCwlAttendance} from './cwl-planner.js';
import {normalizedDate,mergeAppearances,warKey} from './combat-evidence.js';
import {validCombatAttack,combatStatistics,confirmedWarSide,nominalCombatEvidence} from './combat-statistics.js';
import { t as tr } from "./i18n.js";
/**
 * Aggregations shared by views and reports.
 */
import { store, members } from './store.js';
import { parseCoc, cocDay, warPhase, warResult, scoreResult } from './util.js';

const DAY = 86400000;

/** Tracked wars inside a time range: 'all' | '7d' | '30d' | '90d' | 'month' */
export function inRange(wars, range) {
    if (!range || range === 'all') return wars;
    const now = Date.now();
    if (range === 'month') {
        const ym = new Date().toISOString().slice(0, 7).replace('-', '');
        return wars.filter(w => w.startTime.slice(0, 6) === ym);
    }
    const days = { '7d': 7, '30d': 30, '90d': 90 }[range];
    return wars.filter(w => parseCoc(w.startTime) >= now - days * DAY);
}

/** First day (YYYY-MM-DD, UTC) of a time range, matching inRange; null for all time. */
export function rangeStartDay(range) {
    if (!range || range === 'all') return null;
    if (range === 'month') return `${new Date().toISOString().slice(0, 7)}-01`;
    const days = { '7d': 7, '30d': 30, '90d': 90 }[range];
    return new Date(Date.now() - days * DAY).toISOString().slice(0, 10);
}

export const addDays = (iso, n) => new Date(Date.parse(`${iso}T00:00:00Z`) + n * DAY).toISOString().slice(0, 10);
export const daysBetween = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / DAY);

export const rangeOptions = [
    { value: '30d', label: tr("30 days") }, { value: '90d', label: tr("90 days") },
    { value: 'month', label: tr("This month") }, { value: 'all', label: tr("All time") }
];

/**
 * One list of every war we know about: tracked wars (with full detail) plus
 * war-log entries from before tracking or missed snapshots. Newest first.
 */
export function warHistory() {
    const logged = [];
    for (const w of store.history?.warlog || []) {
        const cwl = w.kind==='cwl'||w.attacksPerMember===1||!w.opponent?.name;
        logged.push({
            id: null, endTime: w.endTime, kind: cwl ? 'cwl' : 'regular', teamSize: w.teamSize,
            opponent: w.opponent || {}, clanStars: w.clan.stars, oppStars: w.opponent?.stars,
            clanDest: w.clan.destructionPercentage, oppDest: w.opponent?.destructionPercentage,
            phase: 'ended',
            result: w.result === 'win' ? 'win' : w.result === 'lose' ? 'loss' : w.result === 'tie' ? 'draw' : null
        });
    }
    // The log's end time can be a second off the war's; match on opponent + time instead.
    const near = (a, b) => Math.abs(parseCoc(a) - parseCoc(b)) < 3600000;
    const merged = [];
    for (const w of store.wars) {
        const phase = warPhase(w);
        const i = logged.findIndex(e => near(e.endTime, w.endTime) && e.kind===w.kind && (e.opponent?.tag ? e.opponent.tag === w.opponent.tag : w.kind === 'cwl'));
        const log = i >= 0 ? logged.splice(i, 1)[0] : null;
        merged.push({
            id: w.id, war: w, endTime: w.endTime, startTime: w.startTime, kind: w.kind, round: w.round, teamSize: w.teamSize,
            opponent: w.opponent, clanStars: w.clan.stars, oppStars: w.opponent.stars,
            clanDest: w.clan.destructionPercentage, oppDest: w.opponent.destructionPercentage, phase: phase === 'unconfirmed' && log?.result && log.opponent?.tag ? 'ended' : phase,
            // An anonymous CWL log entry is not a reliable individual-round result.
            // Prefer a complete round's actual scores, and use named logs for regular CWs.
            result: w.kind === 'cwl' && phase === 'ended' ? warResult(w) : log?.result ?? (phase === 'ended' ? warResult(w) : null),
            // Final score from the log when our last snapshot predates the end.
            ...(phase === 'unconfirmed' && log ? { clanStars: log.clanStars, oppStars: log.oppStars, clanDest: log.clanDest, oppDest: log.oppDest } : {})
        });
    }
    return [...merged, ...logged].sort((a, b) => b.endTime.localeCompare(a.endTime));
}

/** Wins/losses/draws and win rate over war-history entries. */
export function record(entries) {
    const r = { win: 0, loss: 0, draw: 0 };
    for (const e of entries) if (e.result) r[e.result]++;
    const total = r.win + r.loss + r.draw;
    return { ...r, total, winRate: total ? r.win / total : null };
}

/** Per-member attack and defense stats across tracked wars. */
export function memberWarStats(wars, archiveWars=[], {archiveScope=null}={}) {
    const map = new Map(), observations = new Map(), seen=new Set();
    const archiveByKey=new Map();
    for(const w of mergeAppearances(archiveWars))archiveByKey.set(warKey(w),w);
    const roster = new Map(members().map(m => [m.tag, m]));
    for (const war of wars) {
        const phase = warPhase(war);
        if (phase !== 'ended') continue;
        const identity=normalizedDate(war.endTime)&&war.clan?.tag&&war.opponent?.tag?[war.clan.tag,war.opponent.tag,normalizedDate(war.endTime),war.kind].join('|'):war.id;
        if(identity&&seen.has(identity))continue;
        if(identity)seen.add(identity);
        const apm = war.attacksPerMember || (war.kind==='cwl'?1:2);
        const side=war.clan;
        const complete=confirmedWarSide(war,side);
        const oppTh = new Map((war.opponent.members || []).map(m => [m.tag, m.townhallLevel]));
        for (const m of war.clan.members || []) {
            const p = map.get(m.tag) || {
                tag: m.tag, name: m.name, th: m.townhallLevel, wars: 0, used: 0, available: 0, missed: 0,
                stars: 0, triples: 0, twos: 0, ones: 0, zeros: 0, destruction: 0, thDiff: 0,
                defended: 0, starsConceded: 0, current: roster.has(m.tag)
            };
            p.name = m.name;
            p.th = Math.max(p.th, m.townhallLevel);
            p.wars++;
            const atks = (m.attacks || []).filter(a=>validCombatAttack({stars:a.stars,destruction:a.destructionPercentage}));
            const samples=observations.get(m.tag)||[];
            samples.push({tag:m.tag,clan:side.tag,enemy:war.opponent?.tag,date:war.endTime,kind:war.kind==='cwl'?'CWL':'CW',attacks:atks.map(a=>({stars:a.stars,destruction:a.destructionPercentage,order:a.order,defender:a.defenderTag,th:m.townhallLevel,target:oppTh.get(a.defenderTag)})),used:complete?atks.length:null,available:complete?apm:null,usageAvailable:complete?apm:null});
            observations.set(m.tag,samples);
            if (m.bestOpponentAttack) { p.defended++; p.starsConceded += m.bestOpponentAttack.stars; }
            map.set(m.tag, p);
        }
    }
    if(archiveScope)for(const a of archiveByKey.values()){
        if(!archiveScope(a))continue;
        if(!observations.has(a.tag))observations.set(a.tag,[]);
        if(!map.has(a.tag)){const m=roster.get(a.tag);map.set(a.tag,{tag:a.tag,name:m?.name??a.name??a.tag,th:m?.townHallLevel??a.th??null,current:!!m,defended:0,starsConceded:0});}
        const list=observations.get(a.tag);
        if(!list.some(w=>warKey(w)===warKey(a)))list.push(a);
    }
    return [...map.values()].map(p => {const local=observations.get(p.tag);
        const evidence=mergeAppearances(local.flatMap(w=>{const archived=archiveByKey.get(warKey(w));return archived?[archived]:[];}),local);
        const metrics=combatStatistics(nominalCombatEvidence(evidence));return ({
        ...p,wars:metrics.wars,knownUsed:metrics.knownUsed,used:metrics.used,available:metrics.available,missed:metrics.missed,stars:metrics.stars,destruction:metrics.destruction,triples:metrics.triples,zeros:metrics.distribution[0],ones:metrics.distribution[1],twos:metrics.distribution[2],
        avgStars: metrics.avgStars,
        tripleRate: metrics.tripleRate,
        avgDestruction: metrics.avgDestruction,
        usage: metrics.participation,
        avgThDiff: (()=>{const a=evidence.flatMap(w=>w.attacks||[]).filter(x=>validCombatAttack(x)&&Number.isInteger(x.th)&&Number.isInteger(x.target));return a.length?a.reduce((n,x)=>n+x.target-x.th,0)/a.length:null;})(),
        avgConceded: p.defended ? p.starsConceded / p.defended : null
    });});
}

/** Clan-level totals across tracked wars. */
export function clanWarTotals(wars, archiveWars=[], options={}) {
    const seen=new Set(),ended=[];
    for(const w of wars){
        if(warPhase(w)!=='ended')continue;
        const key=normalizedDate(w.endTime)&&w.clan?.tag&&w.opponent?.tag?[w.clan.tag,w.opponent.tag,normalizedDate(w.endTime),w.kind].join('|'):w.id;
        if(key&&seen.has(key))continue;
        if(key)seen.add(key);
        ended.push(w);
    }
    const rows=memberWarStats(ended,archiveWars,options), attacks=rows.reduce((n,r)=>n+r.used,0),stars=rows.reduce((n,r)=>n+r.stars,0),triples=rows.reduce((n,r)=>n+r.triples,0),dest=rows.reduce((n,r)=>n+r.destruction,0);
    const known=rows.filter(r=>r.missed!==null);
    const warIds=new Set(ended.map(w=>[w.clan?.tag,w.opponent?.tag,normalizedDate(w.endTime),w.kind==='cwl'?'CWL':'CW'].join('|')));
    if(options.archiveScope)for(const a of mergeAppearances(archiveWars).filter(options.archiveScope)){
        const key=[a.clan,a.enemy,normalizedDate(a.date),a.kind].join('|');
        if(!warIds.has(key)&&!ended.some(w=>w.clan?.tag===a.clan&&w.opponent?.tag===a.enemy&&(w.kind==='cwl'?'CWL':'CW')===a.kind&&Math.abs(Date.parse(normalizedDate(w.endTime))-Date.parse(a.date))<=1000))warIds.add(key);
    }
    return {wars:options.archiveScope?warIds.size:ended.length,attacks,stars,triples,avgStars:attacks?stars/attacks:null,tripleRate:attacks?triples/attacks:null,avgDestruction:attacks?dest/attacks:null,
        missed:known.length?known.reduce((n,r)=>n+r.missed,0):null,
        starRate:ended.length?ended.reduce((s,w)=>s+w.clan.stars/(w.teamSize*3),0)/ended.length:null};
}

/** Valid final scores from the deduplicated war history, not just full snapshots.
 * Anonymous CWL season totals include bonuses/multiple rounds and are not comparable.
 */
export function warStarHistory(entries) {
    return entries.filter(e => (e.phase === 'ended' || e.result) &&
        (e.kind !== 'cwl' || (e.id && e.opponent?.tag)) &&
        Number.isInteger(e.teamSize) && e.teamSize > 0 &&
        Number.isInteger(e.clanStars) && e.clanStars >= 0 && e.clanStars <= e.teamSize * 3 &&
        typeof e.endTime === 'string' && !!e.endTime && Number.isFinite(+parseCoc(e.endTime)))
        .map(e => ({...e, rate: e.clanStars / (e.teamSize * 3)}))
        .sort((a,b)=>+parseCoc(a.endTime)-+parseCoc(b.endTime));
}

/** War results grouped by month (YYYY-MM), oldest first. */
export function recordByMonth(entries) {
    const months = new Map();
    for (const e of [...entries].reverse()) {
        if (!e.result) continue;
        const date = parseCoc(e.endTime);
        if (!date || !Number.isFinite(+date)) continue;
        const ym = date.toISOString().slice(0, 7);
        const m = months.get(ym) || { win: 0, loss: 0, draw: 0 };
        m[e.result]++;
        months.set(ym, m);
    }
    return months;
}

/* ---------------- CWL ---------------- */

export const defaultWeights = {
    star: 2,          // points per star
    destruction: 0.02, // points per % destruction (100% = 2 pts)
    triple: 1,        // bonus for a three-star
    thDiff: 0.5,      // per Town Hall level attacked above own (negative when attacking down)
    missed: -4,       // per missed attack (war ended, no attack)
    conceded: 0       // per star conceded on own base (use a negative number to penalise)
};
export const weightLabels = {
    star: tr("Points per star"), destruction: tr("Points per % destruction"), triple: tr("Three-star bonus"),
    thDiff: tr("Per TH level attacked up"), missed: tr("Missed attack"), conceded: tr("Per star conceded on defense")
};

/**
 * Row per lineup slot per round: the attack (or miss) and the defense.
 * rows: { tag, name, th, round, opponent, mapPos, defPos, defTh, thDiff, stars, destruction, triple, missed, pending, conceded, concededDest, score }
 */
export function cwlAttackRows(season, weights = defaultWeights) {
    const rows = [];
    const ours = season.wars.filter(w => w.ours).sort((a, b) => a.round - b.round);
    for (const war of ours) {
        const phase = warPhase(war);
        if (phase === 'preparation') continue;
        const opp = new Map((war.opponent.members || []).map(m => [m.tag, m]));
        for (const m of war.clan.members || []) {
            const a = (m.attacks || [])[0];
            const def = a ? opp.get(a.defenderTag) : null;
            const row = {
                tag: m.tag, name: m.name, th: m.townhallLevel, round: war.round, opponent: war.opponent.name, warId: war.id,
                mapPos: m.mapPosition, defPos: def?.mapPosition ?? null, defTh: def?.townhallLevel ?? null,
                thDiff: def ? def.townhallLevel - m.townhallLevel : null,
                stars: a ? a.stars : null, destruction: a ? a.destructionPercentage : null,
                triple: a ? (a.stars === 3 ? 1 : 0) : 0,
                missed: !a && confirmedCwlAttendance(war) ? 1 : 0,
                pending: !a && phase !== 'ended',
                unknown: !a && phase === 'ended' && !confirmedCwlAttendance(war),
                conceded: m.bestOpponentAttack?.stars ?? 0,
                concededDest: m.bestOpponentAttack?.destructionPercentage ?? 0
            };
            row.score = scoreRow(row, weights);
            rows.push(row);
        }
    }
    return rows;
}

export function scoreRow(r, w) {
    return (r.stars || 0) * w.star + (r.destruction || 0) * w.destruction + r.triple * w.triple
        + (r.thDiff || 0) * w.thDiff + r.missed * w.missed + r.conceded * w.conceded;
}

/** Per-member totals from attack rows, with a per-round lookup. */
export function cwlSummary(rows) {
    const map = new Map();
    for (const r of rows) {
        const p = map.get(r.tag) || { tag: r.tag, name: r.name, th: r.th, wars: 0, attacks: 0, missed: 0, unknown: 0, stars: 0, triples: 0, destruction: 0, conceded: 0, score: 0, rounds: {} };
        p.wars++;
        if (r.stars != null) { p.attacks++; p.stars += r.stars; p.destruction += r.destruction; p.triples += r.triple; }
        p.missed += r.missed;
        p.unknown += Number(!!r.unknown);
        p.conceded += r.conceded;
        p.score += r.score;
        p.rounds[r.round] = r;
        map.set(r.tag, p);
    }
    return [...map.values()].map(p => ({ ...p, avgDestruction: p.attacks ? p.destruction / p.attacks : null }))
        .sort((a, b) => b.score - a.score);
}

/** Group standings: stars (+10 per war won) then total destruction. */
export function cwlStandings(season) {
    const table = new Map((season.group.clans || []).map(c => [c.tag, { ...c, stars: 0, destruction: 0, win: 0, loss: 0, draw: 0 }]));
    for (const war of season.wars) {
        const phase = warPhase(war);
        if (phase === 'preparation') continue;
        for (const [side, other] of [['clan', 'opponent'], ['opponent', 'clan']]) {
            const row = table.get(war[side].tag);
            if (!row) continue;
            row.stars += war[side].stars || 0;
            row.destruction += (war[side].destructionPercentage || 0) * (war.teamSize || 0);
            if (phase === 'preparation') continue;
            const res = scoreResult(war[side].stars, war[other].stars, war[side].destructionPercentage, war[other].destructionPercentage);
            row[res]++;
            if (res === 'win') row.stars += 10;
        }
    }
    return [...table.values()].sort((a, b) => b.stars - a.stars || b.destruction - a.destruction);
}

/* ---------------- Roster ---------------- */

export function membershipDelta(days) {
    const daily = store.history?.clanDaily || [];
    if (!daily.length) return null;
    const last = daily[daily.length - 1];
    const cutoff = new Date(Date.parse(`${last.date}T00:00:00Z`) - days * DAY).toISOString().slice(0, 10);
    const base = daily.find(d => d.date >= cutoff) || daily[0];
    return { now: last.member_count, delta: last.member_count - base.member_count, since: base.date };
}

/**
 * Troops donated and received between the first and last of a member's daily
 * snapshots ([[date, donated, received], ...], oldest first). The game resets
 * both counters each season, so a drop counts the new value as fresh troops.
 */
export function donationGain(days) {
    let donated = 0, received = 0;
    for (let i = 1; i < days.length; i++) {
        const d = days[i][1] ?? 0, r = days[i][2] ?? 0, pd = days[i - 1][1] ?? 0, pr = days[i - 1][2] ?? 0;
        donated += d >= pd ? d - pd : d;
        received += r >= pr ? r - pr : r;
    }
    return { donated, received, from: days[0]?.[0] ?? null, to: days.at(-1)?.[0] ?? null };
}

export function weekStart(iso) {
    const d = new Date(`${iso}T00:00:00Z`);
    d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
    return d.toISOString().slice(0, 10);
}

/** Our clan's war-log summary (same shape the Worker stores for opponents). */
export function ourWarLogSummary(entries = store.history?.warlog || []) {
    const wars = entries.filter(i => i.result && (i.attacksPerMember || 2) === 2 && i.teamSize).slice(-30);
    if (!wars.length) return null;
    const avg = (fn) => wars.reduce((s, w) => s + fn(w), 0) / wars.length;
    return {
        wars: wars.length,
        wins: wars.filter(w => w.result === 'win').length,
        losses: wars.filter(w => w.result === 'lose').length,
        ties: wars.filter(w => w.result === 'tie').length,
        starRate: avg(w => w.clan.stars / (w.teamSize * 3)),
        concededRate: avg(w => (w.opponent?.stars ?? 0) / (w.teamSize * 3)),
        attackUsage: avg(w => Math.min(1, (w.clan.attacks ?? w.teamSize * 2) / (w.teamSize * 2))),
        // Usage counting only needed attacks: a war with every star won used all it needed.
        neededUsage: avg(w => w.clan.stars >= w.teamSize * 3 ? 1 : Math.min(1, (w.clan.attacks ?? w.teamSize * 2) / (w.teamSize * 2))),
        destruction: avg(w => w.clan.destructionPercentage || 0),
        starRates: wars.map(w => w.clan.stars / (w.teamSize * 3)),
        concededRates: wars.map(w => (w.opponent?.stars ?? 0) / (w.teamSize * 3))
    };
}

export { cocDay };
