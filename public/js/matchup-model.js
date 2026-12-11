import {applyRushAdjustment} from './rush-matchup.js';
import {learnedDistribution,matchupEvidence,completeWar} from './matchup-history.js';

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

export {thShift,matchupSkill} from './matchup-prior.js';
import {thShift,matchupSkill} from './matchup-prior.js';

// Single conditional distribution for every matchup consumer. Usage is separate.
export function attackDistribution(skill,gap,evidence){
    const prior=starDist(matchupSkill(skill,gap));
    const base=evidence?applyRushAdjustment(learnedDistribution(prior,evidence),evidence.rush):prior;
    const delta=evidence?.defense?.delta||0;
    if(!delta)return base;
    // The residual is measured in stars, not a probability fraction.
    // Move mass toward the relevant endpoint to realize that expected-star
    // correction even for severely rushed targets, keeping probabilities valid.
    const mean=expectedFromDistribution(base);
    // Rush and observed defense can describe the same weakness; blend rather
    // than applying the full overlapping correction twice.
    const correction=delta*(evidence.rush?.some(v=>v!==0)?0.75:1);
    const target=Math.max(0,Math.min(3,mean+correction));
    const endpoint=target>mean?3:0;
    const fraction=Math.abs(endpoint-mean)>1e-9?Math.abs(target-mean)/Math.abs(endpoint-mean):0;
    const adjusted=base.map((v,i)=>v*(1-fraction)+(i===endpoint?fraction:0));
    return adjusted;
}
export const expectedFromDistribution=p=>p.reduce((sum,v,i)=>sum+i*v,0);
export const neutralAttackStars=(stars,gap)=>Math.min(3,Math.max(0,stars-thShift(gap)));

/** Conditional odds, independent of whether the attacker shows up. */
export function estimateMatchup(history,context,clan,tag,level,target,skill=PRIOR_SKILL,targetTag=null){
    const evidence=matchupEvidence(history,context,clan,tag,level,target,targetTag);
    const distribution=attackDistribution(skill,level-target,evidence);
    return {distribution,mu:expectedFromDistribution(distribution),p3:distribution[3],n:evidence.personal.n,evidence};
}

const sum=a=>a.reduce((s,n)=>s+n,0);
const clamp=(v,l,h)=>Math.max(l,Math.min(h,v));
export function observedForm(history,tag,known,cutoff=null){
    const attacks=history.attacks.filter(a=>!a.external&&a.clan===tag);
    const neutral=a=>neutralAttackStars(a.stars,a.gap);
    const groups=new Map();
    for(const a of attacks){const row=groups.get(a.end)||[];row.push(neutral(a));groups.set(a.end,row);}
    const recent=attacks.slice().sort((a,b)=>b.end.localeCompare(a.end)).slice(0,180);
    const weight=a=>a.kind==='cwl'?1:.35;
    let skillSum=sum(recent.map(a=>neutral(a)*weight(a))),skillWeight=sum(recent.map(weight));
    let extraUsed=0,extraSlots=0;
    for(const w of new Map(known.map(w=>[w.id||[w.clan?.tag,w.opponent?.tag,w.round].join('|'),w])).values()){
        if(cutoff&&String(w.endTime||'').replace(/[-:]/g,'')>=String(cutoff).replace(/[-:]/g,'')&&w.state==='warEnded')continue;
        if(cutoff&&String(w.startTime||'').replace(/[-:]/g,'')>=String(cutoff).replace(/[-:]/g,''))continue;
        const side=w.clan?.tag===tag?w.clan:w.opponent?.tag===tag?w.opponent:null;
        if(!side||completeWar(w)||side.members?.length||!(side.attacks>0)||!Number.isFinite(side.stars))continue;
        // Score-only observations can still inform rough strength/usage,
        // but are downweighted because matchup and cleanup are unknown.
        const n=.25*side.attacks;
        skillSum+=n*clamp(side.stars/side.attacks,0,3);skillWeight+=n;
        if(w.state==='warEnded'){extraUsed+=side.attacks;extraSlots+=w.teamSize||side.attacks;}
    }
    const skill=(skillSum+12*PRIOR_SKILL)/(skillWeight+12);
    const daily=[...groups.values()].filter(a=>a.length>=4).map(a=>sum(a)/a.length);
    const variance=daily.length>1?sum(daily.map(x=>(x-skill)**2))/daily.length:.04;
    const spread=clamp(Math.sqrt(variance),.10,.35);
    const appearances=history.appearances.filter(a=>!a.external&&a.clan===tag&&a.kind==='cwl');
    const usage=clamp((sum(appearances.map(a=>a.used))+extraUsed+8*.9)/(sum(appearances.map(a=>a.available))+extraSlots+8),0,1);
    return {skill,spread,usage,n:attacks.length};
}


// Conditional CWL odds: the same weighted form distribution used by the
// league simulator. Attendance is applied separately by the caller.
export function cwlConditionalOdds(history,context,clan,tag,level,target,form,targetTag=null){
    if(!Number.isInteger(level)||level<=0||!Number.isInteger(target)||target<=0)return null;
    const estimates=[-1,0,1].map(offset=>estimateMatchup(history,context,clan,tag,level,target,clamp(form.skill+offset*form.spread,.3,3),targetTag));
    const distribution=[0,1,2,3].map(i=>.25*estimates[0].distribution[i]+.5*estimates[1].distribution[i]+.25*estimates[2].distribution[i]);
    const e=estimates[1];
    return {distribution,mu:expectedFromDistribution(distribution),p3:distribution[3],n:e.n,matchupAttacks:e.n,matchupWeight:e.evidence.personal.weight,poolAttacks:e.evidence.pool.n,poolWeight:e.evidence.pool.weight};
}
