import {requiredAllowance} from './warPlan.js';
import {absenceAt} from './assessment-window.js';
import {cwlTacticalOdds} from './cwl-matchup.js';
import {effectivePlan,attackEligibility,validAttackOrder,preBattlePlan} from './warPlan.js';
import {slotOwn,slotBinding} from './war-slots.js';
import {cwlReleaseConfirmed} from './cwl-tactics.js';
import {departedWarMembers} from './war-availability.js';
/**
 * War outcome predictor.
 *
 * Simulates every remaining attack thousands of times and counts how often we
 * win, draw or lose. Each attack's star outcome depends on:
 *  - the attacker's skill: expected stars against an equal Town Hall.
 *      Our members: their tracked war attacks, shrunk toward the clan average.
 *      Opponents: their public war log (star rate converted to per-attack skill),
 *      else their win/loss record, else how our recent opponents did against us;
 *      with a private log, their war league (against ours) and win streak adjust it.
 *      Perfect wars only bound skill from below, so they're placed at the level
 *      that clears as often as the clan really does.
 *      Attacks made in this war refine each attacker further.
 *  - the Town Hall gap between attacker and target (attacking up is penalised
 *    and capped; attacking down helps a little).
 *  - attack usage: how often each side's members show up and use their attacks
 *    (counting only attacks that were needed: leftovers after a full clear aren't
 *    no-shows), allowing for how much of battle day is left and how many attacks
 *    are in so far. A member who shows up makes their clean-up attack too.
 * Each simulation draws both clans' level ("form") from their recent wars, so
 * good and bad days, perfect clears that end in draws, and upsets happen as
 * often as they really do. Once battle day starts, each level is weighted by
 * how well it explains the attacks already made, so the prediction follows
 * the war as it unfolds instead of sticking to the pre-war picture.
 * Across wars the model checks its own pre-war predictions against the
 * results and corrects for any systematic over- or under-estimate.
 * Stars and destruction already on the board are kept; only remaining attacks
 * are simulated. Targets are picked greedily for the most new stars, lower map
 * positions attacking first, which approximates mirror-then-cleanup play.
 */
import { warPhase, parseCoc, warResult } from './util.js';
import { t as tr } from './i18n.js';
import { store } from './store.js';
import { ourWarLogSummary } from './stats.js';
import { completeWar, forecastAttackHistory, matchupEvidence, destructionEvidence, learnedDestruction, learnedUsage } from './matchup-history.js';

import {PRIOR_SKILL,attackDistribution,estimateMatchup,neutralAttackStars} from './matchup-model.js';
export {starDist,matchupSkill} from './matchup-model.js';
const SHRINK = 5;             // pseudo-attacks pulling a member toward their clan average
const USAGE_SHRINK = 4;
// Prior chance a clan does most of its attacking at the last minute (ours: we
// know our own timing better; the opponent's habits are unknown).
const OUR_LATE = 0.15, THEIR_LATE = 0.35;
const CALIBRATION_SHRINK = 3; // pseudo-wars pulling learned corrections toward zero
const CALIBRATION_WARS = 20;
const FORM_BANDWIDTH = 0.12;
const LEVELS = Array.from({ length: 55 }, (_, i) => Math.round((0.3 + i * 0.05) * 100) / 100);
const clampSkill = (x) => Math.max(0.3, Math.min(3, x));

function rng(seed) {
    let a = seed >>> 0;
    return () => {
        a = (a + 0x6D2B79F5) >>> 0;
        let t = a;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}
const hash = (s) => [...s].reduce((h, c) => Math.imul(h ^ c.charCodeAt(0), 16777619), 2166136261);

function sampleDestruction(stars, r) {
    if (stars === 3) return 100;
    if (stars === 2) return 55 + 44 * r;
    if (stars === 1) return 30 + 40 * r;
    return 8 + 41 * r;
}

/**
 * Simulates one side attacking the other's bases.
 * attackers: [{ skill, th, usage, remaining, pos }]; defenders: [{ th, best, bestDest }]
 * Returns a per-simulation function (r, use?) -> [stars, destruction]; `use`
 * optionally replaces each attacker's usage for that simulation.
 */
export function makeSide(attackers, defenders, recordAttacks=false) {
    const A = attackers.length, D = defenders.length;
    // Cumulative star distributions per attacker/defender pair.
    const cdf = new Float64Array(A * D * 4);
    const gain = new Float64Array(A * D * 4); // expected new stars given the base's current best
    for (let a = 0; a < A; a++) for (let t = 0; t < D; t++) {
        const evidence = (attackers[a].evidence?.get(defenders[t].tag)??attackers[a].evidence?.get(defenders[t].th));
        const p = attackDistribution(attackers[a].skill,attackers[a].th-defenders[t].th,evidence);
        let c = 0;
        for (let k = 0; k < 4; k++) { c += p[k]; cdf[(a * D + t) * 4 + k] = c; }
        for (let b = 0; b < 4; b++) {
            let g = 0;
            for (let k = b + 1; k < 4; k++) g += (k - b) * p[k];
            gain[(a * D + t) * 4 + b] = g + p[3] * 0.01; // slight preference for clean triples
        }
    }
    // Lower map positions attack first; second attacks (cleanup) come after.
    const order = attackers.map((x, i) => i).sort((i, j) => attackers[j].pos - attackers[i].pos);

    const best = new Int8Array(D), dest = new Float64Array(D);
    const present = new Uint8Array(A);
    return (r, use = null) => {
        let attackCount=0,attackStars=0,triples=0;
        const prior = attackers[0]?.prior ? [...attackers[0].prior] : [];
        const usedTargets=attackers.map(a=>new Set(defenders.flatMap((d,i)=>a.attackedTargets?.includes(d.tag)?[i]:[])));
        for (let t = 0; t < D; t++) { best[t] = defenders[t].best; dest[t] = defenders[t].bestDest; }
        // Usage is whether a member shows up, drawn once per member: one who does makes
        // their remaining attacks, so clean-ups aren't skipped at random. (Skipping each
        // attack separately made clears, and so draws, far rarer than they are.)
        for (let a = 0; a < A; a++) present[a] = r() <= (use ? use[a] : attackers[a].usage) ? 1 : 0;
        for (let round = 0; round < 2; round++) {
            for (const a of order) {
                if (attackers[a].remaining <= round || !present[a]) continue;
                // Greedy target choice with a little noise for imperfect coordination.
                let bestT = attackers[a].targetTag?defenders.findIndex(d=>d.tag===attackers[a].targetTag):-1, bestG = -1;
                const assigned=bestT>=0;
                const allowed=attackers[a].eligible?.(round,prior);
                if(assigned&&(usedTargets[a].has(bestT)||allowed&&!allowed.has(defenders[bestT].tag)))continue;
                for (let t = 0; !assigned && t < D; t++) {
                    if(usedTargets[a].has(t)||allowed&&!allowed.has(defenders[t].tag))continue;
                    const g = gain[(a * D + t) * 4 + best[t]] * (0.9 + 0.2 * r());
                    if (g > bestG) { bestG = g; bestT = t; }
                }
                if (bestT < 0) continue;
                usedTargets[a].add(bestT);
                const u = r(), base = (a * D + bestT) * 4;
                const s = u < cdf[base] ? 0 : u < cdf[base + 1] ? 1 : u < cdf[base + 2] ? 2 : 3;
                if(recordAttacks){attackCount++;attackStars+=s;triples+=Number(s===3);}
                const evidence = (attackers[a].destruction?.get(defenders[bestT].tag)??attackers[a].destruction?.get(defenders[bestT].th));
                const random = s===3 ? 0 : r();
                const d = evidence ? learnedDestruction(s,random,evidence,sampleDestruction) : sampleDestruction(s,random);
                if(attackers[a].eligible)prior.push({attackerTag:attackers[a].tag,defenderTag:defenders[bestT].tag,stars:s});
                if (s > best[bestT] || (s === best[bestT] && d > dest[bestT])) { best[bestT] = s; dest[bestT] = d; }
            }
        }
        let stars = 0, dsum = 0;
        for (let t = 0; t < D; t++) { stars += best[t]; dsum += dest[t]; }
        return recordAttacks?[stars,dsum/D,attackCount,attackStars,triples]:[stars,dsum/D];
    };
}

/* ---- Converting a war-log star rate into per-attack skill ---- */
const grids = new Map();

/**
 * Star rate a clan of uniform skill reaches in an even 15 v 15 war, on a 0.05
 * skill grid: [skill, star rate, chance of winning every star].
 */
function rateGrid(usage) {
    const key = Math.round(usage * 50) / 50;
    if (grids.has(key)) return grids.get(key);
    const n = 15, runs = 120, grid = [];
    for (let skill = 0.3; skill <= 3.0001; skill += 0.05) {
        const attackers = Array.from({ length: n }, (_, i) => ({ skill, th: 16, usage: key, remaining: 2, pos: i + 1 }));
        const defenders = Array.from({ length: n }, () => ({ th: 16, best: 0, bestDest: 0 }));
        const sim = makeSide(attackers, defenders), r = rng(42);
        let total = 0, clears = 0;
        for (let i = 0; i < runs; i++) { const st = sim(r)[0]; total += st; clears += st === n * 3; }
        // Clear chance never falls as skill rises (smooths sampling noise).
        grid.push([skill, total / runs / (n * 3), Math.max(clears / runs, grid.at(-1)?.[2] ?? 0)]);
    }
    grids.set(key, grid);
    return grid;
}

/** What skill produces this star rate? (Interpolated on the calibration grid.) */
export function skillFromStarRate(rate, usage) {
    const grid = rateGrid(usage);
    if (rate <= grid[0][1]) return grid[0][0];
    for (let i = 1; i < grid.length; i++) {
        const [s1, r1] = grid[i];
        if (rate <= r1) {
            const [s0, r0] = grid[i - 1];
            return r1 === r0 ? s1 : s0 + (s1 - s0) * (rate - r0) / (r1 - r0);
        }
    }
    return 3;
}

/**
 * One skill level per war from per-war star rates. A perfect war only shows the
 * level was at least the one that usually clears, so a clan that clears often
 * would read too low (and the simulation would rarely clear, missing draws).
 * Perfect wars are placed instead at the level that clears as often as this
 * clan does (its share of perfect wars, kept off 100% with a half-war margin).
 * Returns { draws, skill } with skill the mean level.
 */
export function skillDraws(rates, usage) {
    if (!rates?.length) return null;
    const grid = rateGrid(usage);
    const perfect = rates.filter(r => r >= 0.999).length;
    const target = (perfect + 0.5) / (rates.length + 1);
    let clearSkill = 3;
    for (let i = 1; i < grid.length; i++) {
        const [s1, , c1] = grid[i], [s0, , c0] = grid[i - 1];
        if (c1 >= target) { clearSkill = c1 === c0 ? s1 : s0 + (s1 - s0) * (target - c0) / (c1 - c0); break; }
    }
    const draws = rates.map(r => r >= 0.999 ? Math.max(clearSkill, skillFromStarRate(r, usage)) : skillFromStarRate(r, usage));
    return { draws, skill: draws.reduce((a, b) => a + b, 0) / draws.length };
}

/** Attack-weighted average of TH-neutralised stars. */
function neutralStars(attacks) {
    if (!attacks.length) return null;
    return attacks.reduce((s, a) => s + neutralAttackStars(a.stars,a.d), 0) / attacks.length;
}

/** Every attack in a war, both sides, in the order they were made. */
function attacksOf(war) {
    return ['clan', 'opponent'].flatMap(side => (war[side].members || []).flatMap(m => m.attacks || []))
        .sort((a, b) => a.order - b.order);
}

/** The war as it stood after its first `k` attacks (both sides, by attack order). */
export function warAt(war, k) {
    const w = structuredClone(war);
    const keep = new Set(attacksOf(war).slice(0, k).map(a => a.order));
    w.state = k === 0 ? 'preparation' : 'inWar';
    for (const side of ['clan', 'opponent']) {
        for (const m of w[side].members || []) m.attacks = (m.attacks || []).filter(a => keep.has(a.order));
    }
    // A base's best attack and each side's score follow from the attacks kept.
    for (const [side, other] of [['clan', 'opponent'], ['opponent', 'clan']]) {
        const bases = new Map((w[other].members || []).map(m => [m.tag, m]));
        for (const b of bases.values()) delete b.bestOpponentAttack;
        let attacks = 0;
        for (const m of w[side].members || []) for (const a of m.attacks) {
            attacks++;
            const b = bases.get(a.defenderTag), best = b?.bestOpponentAttack;
            if (b && (!best || a.stars > best.stars || (a.stars === best.stars && a.destructionPercentage > best.destructionPercentage))) b.bestOpponentAttack = a;
        }
        const list = [...bases.values()];
        w[side].attacks = attacks;
        w[side].stars = list.reduce((s, b) => s + (b.bestOpponentAttack?.stars || 0), 0);
        w[side].destructionPercentage = list.reduce((s, b) => s + (b.bestOpponentAttack?.destructionPercentage || 0), 0) / (w.teamSize || 1);
    }
    return w;
}

/* ---- When attacks happen during battle day ---- */
const PRIOR_CURVE = (tau) => 1 - (1 - tau) ** 1.4;
const CURVE_BINS = 10, CURVE_PRIOR_WARS = 3;

/**
 * Share of a war's eventual attacks made by `tau` (share of battle day gone).
 * Learned from the hourly snapshots of past wars (war.timeline), blended with
 * a front-loaded prior while there are few of them.
 */
function attackCurve(wars) {
    const sums = new Float64Array(CURVE_BINS + 1);
    let n = 0;
    for (const w of wars) {
        if (warPhase(w) !== 'ended' || !(w.timeline?.length >= 3)) continue;
        const orders = attacksOf(w).map(a => a.order);
        if (!orders.length) continue;
        const start = parseCoc(w.startTime).getTime(), span = parseCoc(w.endTime).getTime() - start;
        const pts = [[0, 0], ...w.timeline
            .map(p => [(Date.parse(p.at) - start) / span, orders.filter(o => o <= p.order).length / orders.length])
            .filter(([t]) => t > 0 && t < 1), [1, 1]].sort((a, b) => a[0] - b[0]);
        for (let b = 0; b <= CURVE_BINS; b++) sums[b] += interpolate(pts, b / CURVE_BINS);
        n++;
    }
    const table = Array.from({ length: CURVE_BINS + 1 }, (_, b) => (PRIOR_CURVE(b / CURVE_BINS) * CURVE_PRIOR_WARS + sums[b]) / (CURVE_PRIOR_WARS + n));
    const pts = table.map((v, b) => [b / CURVE_BINS, v]);
    const fn = (tau) => interpolate(pts, Math.min(1, Math.max(0, tau)));
    fn.inverse = (share) => {
        let lo = 0, hi = 1;
        for (let i = 0; i < 30; i++) { const mid = (lo + hi) / 2; if (fn(mid) < share) lo = mid; else hi = mid; }
        return lo;
    };
    fn.wars = n;
    return fn;
}

/**
 * A clan can be behind the usual pace because it won't use its attacks, or
 * because it attacks late. Pace scenarios cover both: eventual usage U (a grid
 * around the clan's usual rate) times a timing curve (the learned one, or a
 * last-minute one), each weighted by how well it explains the attacks made so
 * far. Every simulation draws one scenario per clan, so a whole clan pushing
 * at the end (or not showing up) happens as often as the evidence allows,
 * instead of each attack being an independent coin flip.
 */
const LATE_CURVE = (tau) => tau ** 3;
const PACE_U = Array.from({ length: 10 }, (_, i) => 0.1 + i * 0.1);
const PACE_SPREAD = 0.15;     // spread of a clan's usage around its usual rate, war to war

export function paceScenarios(list, usual, apm, gLearned, gLate, pLate) {
    const n = list.length, slots = n * apm;
    const made = list.reduce((s, m) => s + (m.attacks || []).length, 0);
    const mean = n ? list.reduce((s, m) => s + usual(m), 0) / n : 0.9;
    // Members attack in pairs, so the evidence counts members, not attack slots.
    const k = made / apm;
    const out = [];
    for (const [g, pc] of [[gLearned, 1 - pLate], [gLate, pLate]]) {
        for (const U of PACE_U) {
            const z = (U - mean) / PACE_SPREAD;
            const q = Math.min(0.999, Math.max(1e-3, U * g));
            const logw = Math.log(pc) - 0.5 * z * z + (n ? k * Math.log(q) + (n - k) * Math.log(1 - q) : 0);
            out.push({ logw, U, g, prior: pc * Math.exp(-0.5 * z * z) });
        }
    }
    const max = Math.max(...out.map(o => o.logw));
    const total = out.reduce((s, o) => s + Math.exp(o.logw - max), 0);
    // The usage grid stops at 100%, so for a clan that nearly always attacks its
    // spread leans low. Scale by the grid's prior average instead of the clan's
    // rate, so before any evidence each member's expected usage is their own.
    const prior = out.map(o => o.prior), priorTotal = prior.reduce((a, b) => a + b, 0);
    const uBar = out.reduce((s, o, i) => s + o.U * prior[i], 0) / (priorTotal || 1) || mean || 1;
    const scenarios = out.map(o => {
        const use = Float64Array.from(list, m => {
            const u = Math.min(0.98, usual(m) / uBar * o.U);
            return u * (1 - o.g) / Math.max(1e-9, 1 - u * o.g);
        });
        return { w: Math.exp(o.logw - max) / total, use };
    }).filter(sc => sc.w > 1e-5);
    const wsum = scenarios.reduce((s, sc) => s + sc.w, 0);
    scenarios.forEach(sc => { sc.w /= wsum; });
    const slot = list.map((m, i) => scenarios.reduce((s, sc) => s + sc.w * sc.use[i], 0));
    const remaining = list.reduce((s, m, i) => s + (apm - (m.attacks || []).length) * slot[i], 0);
    let c = 0;
    const cdf = scenarios.map(sc => c += sc.w);
    return {
        expected: slots ? Math.min(1, (made + remaining) / slots) : mean,
        slot: (i) => slot[i],
        draw: (u) => { let i = 0; while (i < cdf.length - 1 && u > cdf[i]) i++; return scenarios[i].use; }
    };
}

/**
 * 'win' or 'loss' when no remaining attacks can change the result: even if
 * every attack left three-starred the best base still open, the trailing side
 * can't reach the leader's stars. Otherwise null.
 */
export function decidedResult(war) {
    const apm = war.attacksPerMember || (war.kind==='cwl'?1:2);
    const maxGain = (attackers, bases) => {
        const left = attackers.reduce((s, m) => s + Math.max(0, apm - (m.attacks || []).length), 0);
        const gains = bases.map(b => 3 - (b.bestOpponentAttack?.stars ?? 0)).sort((a, b) => b - a);
        return gains.slice(0, left).reduce((s, x) => s + x, 0);
    };
    const us = war.clan.members || [], them = war.opponent.members || [];
    const ours = war.clan.stars || 0, theirs = war.opponent.stars || 0;
    // Both sides have every star, so both are at 100% destruction too: a draw.
    const max = (war.teamSize || us.length) * 3;
    if (max && ours >= max && theirs >= max) return 'draw';
    if (ours > theirs + maxGain(them, us)) return 'win';
    if (theirs > ours + maxGain(us, them)) return 'loss';
    return null;
}

function interpolate(pts, x) {
    for (let i = 1; i < pts.length; i++) {
        const [x1, y1] = pts[i];
        if (x <= x1) {
            const [x0, y0] = pts[i - 1];
            return x1 === x0 ? y1 : y0 + (y1 - y0) * (x - x0) / (x1 - x0);
        }
    }
    return pts[pts.length - 1][1];
}

/* ---- Clan models ---- */

/** Every base three-starred: the attacks still unused at the end weren't needed. */
const cleared = (w) => (w.clan.stars || 0) >= (w.teamSize || Infinity) * 3;

/**
 * Attack usage counting only attacks that were needed. A war log's raw usage
 * reads low for clans that clear every base early (the leftover attacks were never
 * needed), and treating those as random no-shows makes the simulation miss clears
 * and draws. Older opponent summaries lack neededUsage: estimate it by counting
 * their perfect wars as fully used and the rest at their average usage.
 */
function neededUsage(summary) {
    if (!summary) return null;
    if (summary.neededUsage != null) return summary.neededUsage;
    const rates = summary.starRates || [];
    if (!rates.length || summary.attackUsage == null) return summary.attackUsage ?? null;
    const perfect = rates.filter(r => r >= 0.999).length / rates.length;
    return perfect + (1 - perfect) * summary.attackUsage;
}

/** Our members' skill and usage from tracked wars before this one. */
function ourMemberModel(wars, log) {
    const perMember = new Map();
    const all = [];
    let used = 0, available = 0;
    for (const w of wars) {
        const phase = warPhase(w);
        if (phase === 'preparation') continue;
        const oppTh = new Map((w.opponent.members || []).map(m => [m.tag, m.townhallLevel]));
        for (const m of w.clan.members || []) {
            const rec = perMember.get(m.tag) || { attacks: [], used: 0, available: 0 };
            for (const a of m.attacks || []) {
                const x = { stars: a.stars, d: m.townhallLevel - (oppTh.get(a.defenderTag) ?? m.townhallLevel) };
                rec.attacks.push(x); all.push(x);
            }
            if (phase === 'ended') {
                const made=m.attacks?.length||0;
                const expected=requiredAllowance(w,m,store.warPlans?.plans?.[w.id]);
                if(expected==null||absenceAt(store.warPlans?.availability?.absences,m.tag,w.startTime)){
                    perMember.set(m.tag,rec);
                    continue;
                }
                rec.used += made; rec.available += expected;
                used += made; available += expected;
            }
            perMember.set(m.tag, rec);
        }
    }
    // The clan's level comes from its war log (same measure as the opponent's);
    // tracked attacks only say how each member compares to the clan average.
    const attackAvg = all.length ? neutralStars(all) : null;
    const clanUsage = available >= 20 ? used / available : log?.neededUsage ?? log?.attackUsage ?? 0.9;
    const logUsage = log?.neededUsage || log?.attackUsage || clanUsage;
    const logDraws = log ? skillDraws(log.starRates, logUsage) : null;
    const clanSkill = logDraws ? logDraws.skill : attackAvg ?? PRIOR_SKILL;
    const relative = new Map(), usage = new Map();
    for (const [tag, rec] of perMember) {
        const n = rec.attacks.length;
        relative.set(tag, n && attackAvg != null ? (neutralStars(rec.attacks) - attackAvg) * n / (n + SHRINK) : 0);
        usage.set(tag, (rec.used + clanUsage * USAGE_SHRINK) / (rec.available + USAGE_SHRINK));
    }
    return {
        clanSkill, clanUsage, attackCount: all.length, source: log ? tr('Own war log: {0}, {1}% of available stars earned', tr('{0} wars', log.wars), Math.round(log.starRate * 100)) : all.length ? tr('Recorded individual attacks') : tr('League-average estimate (no recorded attacks)'),
        // One clan level per past war, so simulations reflect good and bad days.
        draws: logDraws ? logDraws.draws : [clanSkill],
        /** How far a member sits above or below the clan level. */
        relative: (tag) => relative.get(tag) ?? 0,
        usage: (tag) => usage.get(tag) ?? clanUsage
    };
}

/* ---- What a private war log still shows: war league and win streak ---- */

const LEAGUE_TIERS = ['Bronze', 'Silver', 'Gold', 'Crystal', 'Master', 'Champion', 'Titan', 'Legend'];
/** "Master League II" -> a number that rises one per league step (null when unranked or unknown). */
export function leagueRank(name) {
    const m = /^(\w+) League(?: (I{1,3}))?$/.exec(name || '');
    const tier = m ? LEAGUE_TIERS.indexOf(m[1]) : -1;
    if (tier < 0) return null;
    return tier * 3 + ({ III: 1, II: 2, I: 3 }[m[2]] ?? 3);
}
const LEAGUE_STEP = 0.12, LEAGUE_CAP = 0.36;   // skill per war league step above or below ours
const STREAK_FROM = 3, STREAK_STEP = 0.02, STREAK_CAP = 0.2;

/**
 * Skill adjustment for an opponent whose war log is private, relative to the clans
 * we usually meet: matchmaking pairs similar clans, so "typical" sits near our own
 * war league, and each league step above or below ours moves it. A long win streak
 * adds a little more: ties end streaks, so a dozen straight wins means they rarely
 * fail to clear and rarely get out-starred.
 */
function profileShift(p, ourLeague) {
    const notes = [];
    let shift = 0;
    const theirs = leagueRank(p?.warLeague), ours = leagueRank(ourLeague);
    if (theirs != null && ours != null && theirs !== ours) {
        shift += Math.max(-LEAGUE_CAP, Math.min(LEAGUE_CAP, LEAGUE_STEP * (theirs - ours)));
        notes.push(tr(theirs > ours ? 'Higher CWL league ({0} vs. {1})' : 'Lower CWL league ({0} vs. {1})', tr(p.warLeague), tr(ourLeague)));
    }
    if ((p?.warWinStreak || 0) > STREAK_FROM) {
        shift += Math.min(STREAK_CAP, STREAK_STEP * (p.warWinStreak - STREAK_FROM));
        notes.push(tr('{0} consecutive CW wins', p.warWinStreak));
    }
    return { shift, text: notes.length ? '. '+tr('Additional adjustments: {0}', notes.join(' · ')) : '' };
}

/**
 * Opponent clan skill: their war log > their win/loss record > how our recent
 * opponents have actually performed against us (matchmaking pairs similar clans).
 * `kind` names the source, so calibration can learn how reliable each one is.
 */
function opponentClanModel(war, ours, ourLeague) {
    const p = war.opponentProfile;
    const conceded = ours ? skillDraws(ours.concededRates, 0.9) : null;
    const typical = conceded ? {
        skill: conceded.skill,
        draws: conceded.draws,
        text: tr('In our last {0}, opponents earned {1}% of available stars', tr('{0} wars', ours.wars), Math.round(ours.concededRate * 100))
    } : null;
    // Spread around a point estimate: our past opponents' spread, re-centred.
    const spread = (skill) => typical ? typical.draws.map(d => clampSkill(d - typical.skill + skill)) : [skill];
    if (p?.recent?.wars >= 3) {
        const usage = Math.max(0.5, neededUsage(p.recent) || 0.9);
        const fromLog = skillDraws(p.recent.starRates, usage);
        const skill = fromLog ? fromLog.skill : skillFromStarRate(p.recent.starRate, usage);
        return {
            kind: 'log', skill, usage,
            draws: fromLog ? fromLog.draws : spread(skill),
            source: tr('Opponent war log: {0}, {1}% of available stars earned, {2}% adjusted attack usage', tr('{0} wars', p.recent.wars), Math.round(p.recent.starRate * 100), Math.round(usage * 100))
        };
    }
    // A private war log hides losses and ties (the API leaves them out), so a
    // win count alone says nothing about how often they win.
    const total = (p?.warWins || 0) + (p?.warLosses || 0) + (p?.warTies || 0);
    if (p?.warLosses != null && total >= 10) {
        // Shift the typical-opponent level by how their win rate compares with an even record.
        const wr = p.warWins / total;
        const base = typical?.skill ?? PRIOR_SKILL;
        const adj = profileShift(p, ourLeague);
        const skill = clampSkill(base + 0.6 * (wr - 0.5) + adj.shift);
        return { kind: 'record', skill, usage: 0.9, draws: spread(skill),
            source: tr('Baseline: {0}. Adjusted for war record: {1} wins, {2} losses ({3}% win rate)', typical ? typical.text : tr('League-average estimate'), p.warWins, p.warLosses, Math.round(wr * 100)) + adj.text };
    }
    const why = tr(p && !p.isWarLogPublic ? 'Opponent CW log is private' : 'No opponent history available yet');
    if (typical) {
        const adj = profileShift(p, ourLeague);
        return { kind: 'typical', skill: clampSkill(typical.skill + adj.shift), usage: 0.9,
            draws: typical.draws.map(d => clampSkill(d + adj.shift)), source: why+'. '+typical.text+adj.text };
    }
    return { kind: 'none', skill: PRIOR_SKILL, usage: 0.88, draws: [PRIOR_SKILL], source: why+'. '+tr('League-average estimate') };
}

/* ---- Form: each clan's level for this war ---- */

const normalize = (w) => { const s = w.reduce((a, b) => a + b, 0); return w.map(x => x / s); };
const levelMean = (w) => w.reduce((s, x, i) => s + x * LEVELS[i], 0);

/** Smoothed spread of a clan's level over its recent wars, shifted by a learned correction. */
function formPrior(draws, offset) {
    return normalize(LEVELS.map(L => draws.reduce((s, d) => {
        const z = (L - clampSkill(d + offset)) / FORM_BANDWIDTH;
        return s + Math.exp(-0.5 * z * z);
    }, 0) / draws.length + 1e-4));
}

/** Re-weights each level by how likely the attacks already made in this war are at that level. */
function formPosterior(prior, observed, skillAt, distribution = (o,L)=>attackDistribution(skillAt(o,L),o.d)) {
    if (!observed.length) return prior;
    const logw = LEVELS.map((L, i) => observed.reduce((ll, o) =>
        // A small floor: even a top clan sometimes fails an "easy" attack.
        ll + Math.log(0.95 * distribution(o,L)[o.stars] + 0.0125), Math.log(prior[i])));
    const max = Math.max(...logw);
    return normalize(logw.map(x => Math.exp(x - max)));
}

/* ---- Calibration: learning from past predictions ---- */

const memo = new Map();
const EMPTY_LOG=[];
const remember = (key, fn) => { if (!memo.has(key)) { if(memo.size>=4000)memo.delete(memo.keys().next().value);memo.set(key, fn()); } return memo.get(key); };
const identities = new WeakMap();let nextIdentity=0;
const identity = x => {if(!identities.has(x))identities.set(x,++nextIdentity);return identities.get(x);};
const dataKey = (allWars, warlog) => `${identity(store.clan||EMPTY_LOG)}:${identity(store.warPlans?.availability||EMPTY_LOG)}:${identity(allWars)}:${identity(warlog)}:${identity(store.cwl)}:${identity(store.archiveWars)}:${identity(store.matchupProfiles)}:${Object.entries(store.warPlans?.plans||{}).map(([id,p])=>id+":"+p.updatedAt).join(",")}`;

/** Uncalibrated pre-war prediction for a past war (what calibration is learned from). */
function basePrewar(war, allWars, warlog, model, foreignWars) {
    return remember(`base:${model}:${war.id}:${dataKey(allWars, warlog)}:${identity(foreignWars)}`, () =>
        predictWar(prewarSnapshot(war), allWars, { warlog, sims: 800, calibrate: false, model, foreignWars, historical:true, now: parseCoc(war.startTime).getTime() - 1 }));
}

/**
 * Skill corrections learned from up to 20 earlier tracked wars: how far each
 * side's actual stars landed from the pre-war projection, in skill terms,
 * weighted toward recent wars and shrunk toward zero while evidence is thin.
 * The opponent's correction is learned per source (public log, private log...),
 * since each source misjudges clans in its own way.
 */
function calibrationFor(war, allWars, warlog, kind, model, foreignWars) {
    return remember(`cal:${model}:${war.id}:${kind}:${dataKey(allWars, warlog)}:${identity(foreignWars)}`, () => {
        const past = allWars
            .filter(w => w.id !== war.id && w.startTime < war.startTime && w.endTime<war.startTime && warPhase(w) === 'ended' && completeWar(w))
            .sort((a, b) => b.startTime.localeCompare(a.startTime))
            .slice(0, CALIBRATION_WARS);
        const clip = (x) => Math.min(0.995, Math.max(0.2, x));
        let usW = 0, usSum = 0, themW = 0, themSum = 0, themWars = 0;
        past.forEach((w, j) => {
            const p = basePrewar(w, allWars, warlog, model, foreignWars);
            if (!p) return;
            const weight = 0.85 ** j, max = w.teamSize * 3;
            const offset = (actual, projected, usage) => skillFromStarRate(clip(actual / max), usage) - skillFromStarRate(clip(projected / max), usage);
            usW += weight; usSum += weight * offset(w.clan.stars, p.us.mean, p.inputs.ourUsage);
            if (p.inputs.theirKind === kind) {
                themW += weight; themWars++;
                themSum += weight * offset(w.opponent.stars, p.them.mean, p.inputs.theirUsage);
            }
        });
        const shrunk = (sum, w) => Math.max(-0.5, Math.min(0.5, sum / (w + CALIBRATION_SHRINK)));
        return { wars: past.length, us: shrunk(usSum, usW), them: shrunk(themSum, themW), themWars };
    });
}

/**
 * Predicts the result of a war that hasn't ended.
 * Uses only what was known before the war began (earlier wars, war-log
 * entries) plus this war's own attacks, so replaying a past war gives what the
 * model would have said at the time. Returns null for ended wars.
 * opts: { sims, now (ms), warlog, calibrate }
 */
let foreignSource, foreignCache=[];
const foreignHistory = () => {
    if(foreignSource!==store.cwl){foreignSource=store.cwl;foreignCache=(store.cwl||[]).flatMap(s=>s.wars||[]).filter(w=>w.ours===false);}
    return foreignCache;
};
function prewarSnapshot(war) {
    const snapshot=warAt(war,0);
    // A profile fetched after battle begins is not valid pre-battle evidence.
    if(!(Date.parse(snapshot.opponentProfile?.fetchedAt)<+parseCoc(war.startTime)))delete snapshot.opponentProfile;
    return snapshot;
}

export function predictWar(war, allWars, { sims = 2000, now = Date.now(), warlog = store.history?.warlog || EMPTY_LOG, calibrate = true, model='learned', foreignWars=foreignHistory(), historical=false, replay=false, cwPlan=null } = {}) {
    if(replay&&war.opponentProfile&&!(Date.parse(war.opponentProfile.fetchedAt)<=now))war={...war,opponentProfile:null};
    const asOfHistory=historical||replay;
    const phase = warPhase(war, now);
    if (phase === 'ended' || phase === 'unconfirmed') return null;
    const apm = war.attacksPerMember || (war.kind==='cwl'?1:2);

    const prior = allWars.filter(w => w.id !== war.id && w.startTime < war.startTime && w.state==='warEnded' && w.endTime<war.startTime);
    const log = ourWarLogSummary(warlog.filter(e => e.endTime < war.startTime));
    const ours = ourMemberModel(model==='learned'?prior.filter(completeWar):prior, log);
    const oppClan = opponentClanModel(war, log, asOfHistory ? null : store.clan?.warLeague?.name);
    const cal = calibrate ? calibrationFor(war, allWars, warlog, oppClan.kind, model, foreignWars) : null;

    const ourMembers = war.clan.members || [];
    const theirMembers = war.opponent.members || [];
    const history = model==='learned'?forecastAttackHistory([...prior,...foreignWars],historical?war.startTime:new Date(now).toISOString(),{archiveWars:store.archiveWars,defenseWars:!historical&&war.state==='inWar'?[war]:[]}):null;
    const evidence = new Map(), destruction = new Map();
    if(history) for(const [side,targets] of [[war.clan,theirMembers],[war.opponent,ourMembers]]){
        for(const m of side.members||[]){
            const pairs=new Map(), dest=new Map();
            for(const target of targets){
                const targetTh=target.townhallLevel,e=matchupEvidence(history,war,side.tag,m.tag,m.townhallLevel,targetTh,target.tag);
                if(e.personal.n||e.pool.n||e.rush||e.defense){pairs.set(target.tag,e);dest.set(target.tag,destructionEvidence(e));}
            }
            evidence.set(m.tag,pairs);destruction.set(m.tag,dest);
        }
    }
    const distribution=(skill,tag,d,targetTh,targetTag)=>{
        return attackDistribution(skill,d,evidence.get(tag)?.get(targetTag)??evidence.get(tag)?.get(targetTh));
    };
    const thOf = new Map([...ourMembers, ...theirMembers].map(m => [m.tag, m.townhallLevel]));
    const inWar = new Map([...ourMembers, ...theirMembers].map(m => [m.tag,
        (m.attacks || []).map(a => ({ tag: m.tag, stars: a.stars, targetTh: thOf.get(a.defenderTag), targetTag:a.defenderTag, d: m.townhallLevel - (thOf.get(a.defenderTag) ?? m.townhallLevel) }))]));
    // Attacks in this war refine each attacker's own skill.
    const refine = (base, tag) => {
        const atks = inWar.get(tag), n = atks.length;
        return n ? clampSkill(base + (neutralStars(atks) - base) * n / (n + SHRINK)) : base;
    };

    // Form: recent wars give the prior; attacks in this war update it.
    const ourPrior = formPrior(ours.draws, cal?.us ?? 0);
    const theirPrior = formPrior(oppClan.draws || [oppClan.skill], cal?.them ?? 0);
    const ourForm = formPosterior(ourPrior, ourMembers.flatMap(m => inWar.get(m.tag)), (o, L) => clampSkill(L + ours.relative(o.tag)), (o,L)=>distribution(clampSkill(L+ours.relative(o.tag)),o.tag,o.d,o.targetTh,o.targetTag));
    const theirForm = formPosterior(theirPrior, theirMembers.flatMap(m => inWar.get(m.tag)), (o, L) => L, (o,L)=>distribution(L,o.tag,o.d,o.targetTh,o.targetTag));

    // Usage: the chance an attack not made yet still gets made, per pace
    // scenario (see paceScenarios). Before battle it is the side's usual rate;
    // as battle day runs out it falls, unless the clan may be a late attacker.
    const start = parseCoc(war.startTime).getTime(), end = parseCoc(war.endTime).getTime();
    const tau = phase === 'inWar' ? Math.min(1, Math.max(0, (now - start) / (end - start))) : 0;
    const curve = attackCurve(prior);
    const departed=asOfHistory?new Set():departedWarMembers(war,store.clan,now);
    const ourUse = paceScenarios(ourMembers, m => (departed.has(m.tag)?0.2:1)*(history?learnedUsage(history,war,m.tag,ours.clanUsage):ours.usage(m.tag)), apm, curve(tau), LATE_CURVE(tau), OUR_LATE);
    const theirUse = paceScenarios(theirMembers, m => history?learnedUsage(history,war,m.tag,oppClan.usage):oppClan.usage, apm, curve(tau), LATE_CURVE(tau), THEIR_LATE);

    const release=!asOfHistory&&war.kind==='cwl'?store.warPlans?.cwlPublished?.[String(war.season).slice(0,7)]?.published:null;
    const tactic=release?.tactics?.[war.round],releasedLineup=release?.lineups?.[war.round];
    const targets=cwlReleaseConfirmed(war,release)&&tactic.strategy!=='free'?tactic.targets:{};
    const savedPlan=historical?preBattlePlan(war,cwPlan):!asOfHistory?cwPlan:null;
    const plan=war.kind==='regular'&&savedPlan?.slots&&!savedPlan.frozen?effectivePlan(savedPlan):null;
    const priorHits=plan?ourMembers.flatMap(m=>(m.attacks||[]).map(a=>({...a,attackerTag:m.tag}))):null;
    const enemyTags=theirMembers.map(m=>m.tag);
    const ourAttackersFor = (L) => ourMembers.map((m, i) => ({
        tag:m.tag,prior:priorHits,attackedTargets:(m.attacks||[]).map(a=>a.defenderTag),
        eligible:plan?(round,hits)=>{
            const nth=(m.attacks||[]).length+round+1;
            const own=slotOwn(plan,m.tag,nth);
            const rules=slotBinding(plan,m.tag,nth)?{...plan.rules,...(nth===1?{firstAttack:'assigned'}:{secondAttack:'assigned'})}:plan.rules;
            return attackEligibility(rules,own,m.tag,nth,hits,enemyTags).tags;
        }:null,
        targetTag:targets?.[m.tag],
        skill: refine(clampSkill(L + ours.relative(m.tag)), m.tag), th: m.townhallLevel,
        evidence:evidence.get(m.tag), destruction:destruction.get(m.tag),
        usage: ourUse.slot(i), remaining: !asOfHistory&&absenceAt(store.warPlans?.availability?.absences,m.tag,war.startTime)?0:apm - (m.attacks || []).length, pos: m.mapPosition
    }));
    const theirAttackersFor = (L) => theirMembers.map((m, i) => ({
        attackedTargets:(m.attacks||[]).map(a=>a.defenderTag),
        skill: refine(L, m.tag), th: m.townhallLevel,
        evidence:evidence.get(m.tag), destruction:destruction.get(m.tag),
        usage: theirUse.slot(i), remaining: apm - (m.attacks || []).length, pos: m.mapPosition
    }));

    // A base's best result so far is stored on the defender as bestOpponentAttack.
    const defendersOf = (list) => list.map(m => ({ tag:m.tag, th: m.townhallLevel, best: m.bestOpponentAttack?.stars ?? 0, bestDest: m.bestOpponentAttack?.destructionPercentage ?? 0 }));
    const ourBases = defendersOf(ourMembers), theirBases = defendersOf(theirMembers);

    // Each simulation draws both clans' level from their form, which is what
    // produces realistic numbers of perfect clears, draws and upsets.
    const cumulative = (w) => { let c = 0; return w.map(x => c += x); };
    const ourCdf = cumulative(ourForm), theirCdf = cumulative(theirForm);
    const pick = (cdf, u) => { let i = 0; while (i < cdf.length - 1 && u > cdf[i]) i++; return i; };
    const cache = new Map();
    const side = (who, i) => {
        const key = `${who}:${i}`;
        if (!cache.has(key)) cache.set(key, who === 'us'
            ? makeSide(ourAttackersFor(LEVELS[i]), theirBases,true)
            : makeSide(theirAttackersFor(LEVELS[i]), ourBases,true));
        return cache.get(key);
    };

    const r = rng(hash(`${war.id}:${war.clan.attacks}:${war.opponent.attacks}:${Math.round(tau * 48)}`));
    let win = 0, draw = 0;
    const usStars = [], themStars = [];
    let usDest = 0, themDest = 0;
    const combat=[ourMembers,theirMembers].map(list=>{
        const attacks=list.flatMap(m=>m.attacks||[]).filter(a=>Number.isInteger(a.stars)&&a.stars>=0&&a.stars<=3);
        return {count:attacks.length*sims,stars:attacks.reduce((sum,a)=>sum+a.stars,0)*sims,triples:attacks.filter(a=>a.stars===3).length*sims};
    });
    const addCombat=(i,count,stars,triples)=>{combat[i].count+=count;combat[i].stars+=stars;combat[i].triples+=triples;};
    for (let i = 0; i < sims; i++) {
        const [s1, d1,c1,g1,t1] = side('us', pick(ourCdf, r()))(r, ourUse.draw(r()));
        const [s2, d2,c2,g2,t2] = side('them', pick(theirCdf, r()))(r, theirUse.draw(r()));
        addCombat(0,c1,g1,t1);addCombat(1,c2,g2,t2);
        usStars.push(s1); themStars.push(s2); usDest += d1; themDest += d2;
        if (s1 > s2 || (s1 === s2 && d1 - d2 > 0.005)) win++;
        else if (s1 === s2 && Math.abs(d1 - d2) <= 0.005) draw++;
    }
    const ourAttackers = ourAttackersFor(levelMean(ourForm)), theirAttackers = theirAttackersFor(levelMean(theirForm));
    const stat = (arr) => {
        const s = [...arr].sort((a, b) => a - b);
        return { mean: arr.reduce((a, b) => a + b, 0) / arr.length, lo: s[Math.floor(s.length * 0.1)], hi: s[Math.floor(s.length * 0.9)] };
    };
    let pWin = win / sims, pDraw = draw / sims, pLoss = Math.max(0, 1 - pWin - pDraw);
    // Only a result no remaining attack can change is certain (see decidedResult).
    const decided = decidedResult(war);
    if (decided) [pWin, pDraw, pLoss] = decided === 'win' ? [1, 0, 0] : decided === 'draw' ? [0, 1, 0] : [0, 0, 1];
    const outcome = pWin >= pLoss && pWin >= pDraw ? 'win' : pLoss >= pDraw ? 'loss' : 'draw';

    const avg = (list, k) => list.reduce((s, x) => s + x[k], 0) / (list.length || 1);
    const madeBy = (list) => list.reduce((s, m) => s + (m.attacks || []).length, 0);
    const toCome = (list) => list.reduce((s, x) => s + x.remaining * x.usage, 0);
    const metrics=i=>({avgStars:combat[i].count?combat[i].stars/combat[i].count:null,tripleRate:combat[i].count?combat[i].triples/combat[i].count:null});
    return {
        pWin, pDraw, pLoss, outcome, decided, simulations:sims,
        us: { ...stat(usStars), dest: usDest / sims,...metrics(0) },
        them: { ...stat(themStars), dest: themDest / sims,...metrics(1) },
        maxStars: war.teamSize * 3,
        expectedAttacks: madeBy(ourMembers) + madeBy(theirMembers) + toCome(ourAttackers) + toCome(theirAttackers),
        calibration: cal,
        inputs: {
            ourSkill: avg(ourAttackers, 'skill'), ourUsage: ourUse.expected, ourAttacksTracked: ours.attackCount, ourSource: ours.source,
            theirSkill: avg(theirAttackers, 'skill'), theirUsage: theirUse.expected, theirSource: oppClan.source, theirKind: oppClan.kind,
            ourAvgTh: avg(ourAttackers, 'th'), theirAvgTh: avg(theirAttackers, 'th'),
            // Form before and after this war's attacks, so the page can say what changed.
            ourForm: { before: levelMean(ourPrior), now: levelMean(ourForm), attacks: madeBy(ourMembers) },
            theirForm: { before: levelMean(theirPrior), now: levelMean(theirForm), attacks: madeBy(theirMembers) },
            battleDayGone: tau, attackCurveWars: curve.wars, model,
            ourMatchupPlayers:ourMembers.filter(m=>[...(evidence.get(m.tag)?.values()||[])].some(e=>e.personal.n)).length,
            theirMatchupPlayers:theirMembers.filter(m=>[...(evidence.get(m.tag)?.values()||[])].some(e=>e.personal.n)).length
        }
    };
}

/** What the model said before battle day, using only what was known then. */
export function prewarPrediction(war, allWars, { sims = 2000, warlog = store.history?.warlog || EMPTY_LOG, model='learned', foreignWars=foreignHistory(), cwPlan=null } = {}) {
    const proven=preBattlePlan(war,cwPlan);
    return remember(`pre:${model}:${war.id}:${sims}:${dataKey(allWars, warlog)}:${identity(foreignWars)}:${JSON.stringify(proven)}`, () =>
        predictWar(prewarSnapshot(war), allWars, { sims, warlog, model, foreignWars, cwPlan:proven, historical:true, now: parseCoc(war.startTime).getTime() - 1 }));
}

/**
 * When the k-th attack (1-based) was made: from the hourly snapshots when we
 * have them (attacks between two snapshots are spread evenly), otherwise
 * estimated from the usual attack pace.
 */
function attackTime(war, orders, k, curve, expectedAttacks) {
    const start = parseCoc(war.startTime).getTime(), end = parseCoc(war.endTime).getTime();
    const snaps = (war.timeline || []).map(p => ({ t: Date.parse(p.at), order: p.order })).filter(p => p.t > start && p.t < end);
    if (warPhase(war) === 'ended') snaps.push({ t: end, order: Infinity });
    const order = orders[k - 1];
    const i = snaps.findIndex(p => p.order >= order);
    const estimate = start + curve.inverse(Math.min(0.97, k / Math.max(k, expectedAttacks))) * (end - start);
    if (i < 0) return Math.max(estimate, snaps.length ? snaps[snaps.length - 1].t : start);
    const prev = i > 0 ? snaps[i - 1] : { t: start, order: 0 };
    const before = orders.filter(o => o <= prev.order).length, upto = orders.filter(o => o <= snaps[i].order).length;
    // No snapshot before this one: the estimate is a better guess within the gap.
    if (i === 0 && !war.timeline?.length) return estimate;
    return prev.t + (snaps[i].t - prev.t) * (k - before) / Math.max(1, upto - before);
}

/**
 * Lets the page paint and respond between steps of a long calculation.
 * A message channel isn't slowed down the way timers are in background tabs,
 * so a replay started before switching tabs or apps still finishes.
 */
export function yieldToPage() {
    return new Promise(res => {
        const ch = new MessageChannel();
        ch.port1.onmessage = () => res();
        ch.port2.postMessage(0);
    });
}

/**
 * Win/draw/loss chances through a war: before battle, then after each attack
 * (sampled down to `maxPoints` for long wars), replayed from the attack order.
 * Ends with the live prediction, or the result once the war is over.
 * Yields to the page between points; returns null if `cancelled()` turns true.
 */
export async function predictionTimeline(war, allWars, { sims = 400, maxPoints = 40, cancelled = () => false, onProgress = () => {}, warlog = store.history?.warlog || EMPTY_LOG } = {}) {
    const attacks=attacksOf(war);
    if(!validAttackOrder(attacks))return null;
    const orders = attacks.map(a => a.order);
    const total = orders.length;
    const start = parseCoc(war.startTime).getTime();
    const pre = prewarPrediction(war, allWars, { sims: 2000, warlog });
    if (!pre) return null;
    const points = [{ k: 0, t: start, p: pre }];
    const curve = attackCurve(allWars.filter(w => w.id !== war.id && w.startTime < war.startTime));
    const step = Math.max(1, Math.ceil(total / maxPoints));
    for (let k = step; k < total; k += step) {
        onProgress(k / total);
        await yieldToPage();
        if (cancelled()) return null;
        const t = attackTime(war, orders, k, curve, pre.expectedAttacks);
        const p = predictWar(warAt(war, k), allWars, { sims, warlog, now: t, replay:true });
        if (p) points.push({ k, t, p });
    }
    await yieldToPage();
    if (cancelled()) return null;
    const phase = warPhase(war);
    if (phase === 'ended') points.push({ k: total, t: parseCoc(war.endTime).getTime(), result: warResult(war) });
    else if (phase === 'inWar' && total) {
        const p = predictWar(war, allWars, { sims: war.teamSize > 30 ? 1200 : 2000, warlog });
        if (p) points.push({ k: total, t: Date.now(), p });
    }
    return points;
}

/**
 * How each of our members is likely to do against each enemy base in `war`,
 * from the same member model the predictor uses (clan level from the war log,
 * each member's tracked attacks relative to it, refined by attacks in this war).
 * Returns (memberTag, ourTh, enemyTh) -> { mu, p3, d, attacks }: expected stars,
 * chance of three stars, Town Hall gap (ours - theirs) and tracked attacks behind it.
 */
export function prewarMemberOdds(war){
    if(!war?.startTime||!war.clan?.members||!war.opponent?.members)return null;
    return memberOdds(prewarSnapshot(war),store.wars,store.history?.warlog||EMPTY_LOG,{historical:true});
}

export function memberOdds(war, allWars = store.wars || [], warlog = store.history?.warlog || EMPTY_LOG,{historical=false}={}) {
    if(war.kind==='cwl'){
        const past=historical||war.state==='warEnded'||war.state==='inWar'&&warPhase(war)==='unconfirmed';
        const start=+parseCoc(war.startTime);
        const cutoff=past||war.state==='preparation'&&Number.isFinite(start)&&start<Date.now()?war.startTime:null;
        const wars=[...allWars,...(store.cwl||[]).flatMap(s=>s.wars||[]),war];
        const options={archiveWars:store.archiveWars,matchupProfiles:store.matchupProfiles,historical:past,cutoff};
        const ours=cwlTacticalOdds(wars,war.clan.tag,options),theirs=cwlTacticalOdds(wars,war.opponent.tag,options);
        const opponents=new Set((war.opponent.members||[]).map(m=>m.tag));
        return (tag,th,target,targetTag)=>(opponents.has(tag)?theirs:ours)(tag,th,target,targetTag);
    }
    const model = remember(`odds:${historical}:${war.id}:${dataKey(allWars, warlog)}`, () => {
        const prior = allWars.filter(w => w.id !== war.id && w.state==='warEnded' && w.endTime < war.startTime);
        const ours = ourMemberModel(prior.filter(completeWar), ourWarLogSummary(warlog.filter(e => e.endTime < war.startTime)));
        const counts = new Map();
        for (const w of prior.filter(completeWar)) for (const m of w.clan.members || []) counts.set(m.tag, (counts.get(m.tag) || 0) + (m.attacks || []).length);
        const active=war.state==='inWar'&&warPhase(war)!=='ended';
        return { ours, counts, history:forecastAttackHistory([...prior,...foreignHistory()],active?new Date().toISOString():war.startTime,{archiveWars:store.archiveWars,defenseWars:active&&war.state==='inWar'?[war]:[]}) };
    });
    const thOf = new Map(war.opponent.members.map(m => [m.tag, m.townhallLevel]));
    const own = new Map(war.clan.members.map(m => [m.tag,
        (m.attacks || []).map(a => ({ stars: a.stars, d: m.townhallLevel - (thOf.get(a.defenderTag) ?? m.townhallLevel) }))]));
    const enemyTags=new Set(war.opponent.members.map(m=>m.tag));
    const opponent=opponentClanModel(war,ourWarLogSummary(warlog.filter(e=>e.endTime<war.startTime)),historical||warPhase(war)==='ended'?null:store.clan?.warLeague?.name);
    return (tag, th, enemyTh,targetTag=null) => {
        if(!Number.isInteger(th)||th<=0||!Number.isInteger(enemyTh)||enemyTh<=0)return null;
        const enemy=enemyTags.has(tag);
        let skill = enemy?opponent.skill:clampSkill(model.ours.clanSkill + model.ours.relative(tag));
        const atks = own.get(tag) || [];
        if (atks.length) skill = clampSkill(skill + (neutralStars(atks) - skill) * atks.length / (atks.length + SHRINK));
        const d = th - enemyTh;
        const e=estimateMatchup(model.history,war,enemy?war.opponent.tag:war.clan.tag,tag,th,enemyTh,war.kind==='cwl'?PRIOR_SKILL:skill,targetTag);
        return { mu:e.mu,p3:e.p3,distribution:e.distribution,d,matchupAttacks:e.n,matchupWeight:e.evidence.personal.weight,poolAttacks:e.evidence.pool.n,poolWeight:e.evidence.pool.weight,attacks:(model.counts.get(tag)||0)+atks.length };
    };
}
