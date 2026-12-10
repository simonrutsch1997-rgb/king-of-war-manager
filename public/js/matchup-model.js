import {applyRushAdjustment} from './rush-matchup.js';
import {learnedDistribution,matchupEvidence} from './matchup-history.js';

export const PRIOR_SKILL=2.2;
/* P(0..3 stars) anchored by expected stars; linear in between. */
const ANCHORS = [
    [0.0, [1, 0, 0, 0]],
    [0.6, [0.45, 0.5, 0.05, 0]],
    [1.2, [0.15, 0.5, 0.33, 0.02]],
    [1.8, [0.05, 0.2, 0.65, 0.1]],
    [2.2, [0.02, 0.08, 0.56, 0.34]],
    [2.6, [0.01, 0.03, 0.28, 0.68]],
    [3.0, [0, 0, 0, 1]]
];

export function starDist(mu) {
    const m = Math.min(3, Math.max(0, mu));
    for (let i = 1; i < ANCHORS.length; i++) {
        const [x1, p1] = ANCHORS[i];
        if (m <= x1) {
            const [x0, p0] = ANCHORS[i - 1];
            const t = (m - x0) / (x1 - x0);
            return p0.map((p, k) => p + (p1[k] - p) * t);
        }
    }
    return ANCHORS[ANCHORS.length - 1][1];
}

/** Linear Town Hall effect; d = attacker TH - defender TH. */
export const thShift = (d) => d > 0 ? 0.25 * Math.min(d, 3) : 0.6 * d;

/** Expected stars for a matchup, with hard caps when attacking well above own TH. */
export function matchupSkill(skill, d) {
    const cap = d >= -1 ? 3 : d === -2 ? 2.4 : d === -3 ? 2.0 : 1.6;
    return Math.max(0.05, Math.min(cap, skill + thShift(d)));
}

// Single conditional distribution for every matchup consumer. Usage is separate.
export function attackDistribution(skill,gap,evidence){
    const prior=starDist(matchupSkill(skill,gap));
    return evidence?applyRushAdjustment(learnedDistribution(prior,evidence),evidence.rush):prior;
}
export const expectedFromDistribution=p=>p.reduce((sum,v,i)=>sum+i*v,0);
export const neutralAttackStars=(stars,gap)=>Math.min(3,Math.max(0,stars-thShift(gap)));

/** Conditional odds, independent of whether the attacker shows up. */
export function estimateMatchup(history,context,clan,tag,level,target,skill=PRIOR_SKILL,targetTag=null){
    const evidence=matchupEvidence(history,context,clan,tag,level,target,targetTag);
    const distribution=attackDistribution(skill,level-target,evidence);
    return {distribution,mu:expectedFromDistribution(distribution),p3:distribution[3],n:evidence.personal.n,evidence};
}
