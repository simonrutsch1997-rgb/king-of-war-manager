import {makeCwlRating,memberTh} from './cwl-planner.js';
import {localRows,dateMs} from './player-dashboard.js';
import {combineCombatEvidence} from './combat-evidence.js';
import {combatStatistics,nominalCombatEvidence} from './combat-statistics.js';

/** The same matchup and availability model used by lineup optimization.
 * A missing sample is displayed as unknown, not as the model prior. */
export function performanceProfiles(wars,clanTag,cutoff,roster,archiveWars=[],options={}){
    const normalized=roster.map(m=>({...m,th:memberTh(m)}));
    const {rating,profile}=makeCwlRating(wars,clanTag,cutoff,normalized,archiveWars,{clanForm:true,...options});
    return new Map(normalized.map(m=>{
        const p=profile.get(m.tag),r=rating(m.tag,m.th,m.th);
        const observed=combatStatistics(nominalCombatEvidence(combineCombatEvidence(m.tag,archiveWars,localRows(wars,m.tag))).filter(w=>dateMs(w.date)<=dateMs(cutoff)));
        return [m.tag,{...p,attacks:observed.used,avgStars:observed.avgStars,destruction:observed.avgDestruction,triples:observed.tripleRate,observedUsed:observed.knownUsed,observedAvailable:observed.available,observedUsage:observed.participation,observedWars:observed.knownWars,combat:r.n>0?r.conditionalStars:null,reliability:p.available>0?p.usage:null,
            expected:r.stars,matchupSamples:r.n}];
    }));
}
