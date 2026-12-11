import {warPhase,warResult} from './util.js';
import {confirmedCwlSeason} from './cwl-confirmed-history.js';

const tiers=['Bronze','Silver','Gold','Crystal','Master','Champion','Titan'];
const clamp=n=>Math.max(0,Math.min(1,n));
export const bonusDefaults={quality:50,appearances:25,stars:15,reliability:10,minAttacks:3,excludeMissed:true};

/** Season league, never the league after promotion. Placement does not affect bonus slots. */
export function bonusRules(league,size){
    const name=typeof league==='string'?league:league?.name;
    const match=/^(Bronze|Silver|Gold|Crystal|Master|Champion|Titan) League (III|II|I)$/.exec(name||'');
    const tier=name==='Legend League'?7:match?tiers.indexOf(match[1]):-1;
    if(tier<0||![15,30].includes(size)||(size===30&&tier>=5))return null;
    const division=match?['III','II','I'].indexOf(match[2]):0;
    const base=[1,1,2,2,3,4,5,6][tier];
    return {base:size===30?base*2:base,medals:42+3*(tier*3+division)};
}
export function bonusBudget(season,tag){
    const wars=season.wars.filter(w=>w.ours);
    const sizeSet=new Set(wars.map(w=>w.teamSize).filter(Boolean));
    const size=sizeSet.size===1?[...sizeSet][0]:null;
    const league=confirmedCwlSeason(tag,season.season)?.warLeague||season.group.warLeague;
    const rules=bonusRules(league,size);
    const total=season.group.rounds?.length||7;
    const ended=wars.filter(w=>warPhase(w)==='ended');
    const wins=ended.filter(w=>warResult(w)==='win').length;
    const complete=season.state==='ended'&&ended.length===total;
    return {size,league,total,ended:ended.length,wins,complete,...(rules?{...rules,secured:rules.base+wins,max:rules.base+wins+(complete?0:Math.max(0,total-ended.length))}:{secured:null,max:null})};
}
/** Bounded normalized metrics: pending attacks are not misses; actual appearances only. */
export function rankBonuses(summary,total,settings=bonusDefaults){
    const w={...bonusDefaults,...settings};
    const keys=['quality','appearances','stars','reliability'];
    const denominator=keys.reduce((s,k)=>s+Math.max(0,Number(w[k])||0),0)||1;
    return summary.map(p=>{
        const quality=p.attacks?clamp(.65*p.stars/(3*p.attacks)+.2*(p.avgDestruction||0)/100+.15*clamp(.5+(p.vsExpectedAvg??0)/3)):0;
        const metrics={quality,appearances:clamp(p.wars/total),stars:clamp(p.stars/(3*total)),reliability:p.attacks+p.missed?p.attacks/(p.attacks+p.missed):0};
        const bonusScore=100*keys.reduce((s,k)=>s+metrics[k]*Math.max(0,Number(w[k])||0),0)/denominator;
        const eligible=p.attacks>=w.minAttacks&&(!w.excludeMissed||!p.missed);
        return {...p,metrics,bonusScore,eligible};
    }).sort((a,b)=>Number(b.eligible)-Number(a.eligible)||b.bonusScore-a.bonusScore||b.stars-a.stars||b.wars-a.wars||a.tag.localeCompare(b.tag));
}
