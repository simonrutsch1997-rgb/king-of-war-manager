import {makeCwlRating,memberTh} from './cwl-planner.js';

/** The same matchup and availability model used by lineup optimization.
 * A missing sample is displayed as unknown, not as the model prior. */
export function performanceProfiles(wars,clanTag,cutoff,roster,archiveWars=[]){
    const normalized=roster.map(m=>({...m,th:memberTh(m)}));
    const {rating,profile}=makeCwlRating(wars,clanTag,cutoff,normalized,archiveWars,{includePartial:true});
    return new Map(normalized.map(m=>{
        const p=profile.get(m.tag),r=rating(m.tag,m.th,m.th);
        return [m.tag,{...p,combat:r.n>0?r.conditionalStars:null,reliability:p.available>0?p.usage:null,
            expected:r.stars,matchupSamples:r.n}];
    }));
}
