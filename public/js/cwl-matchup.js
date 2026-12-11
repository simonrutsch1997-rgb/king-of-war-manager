import {forecastAttackHistory,learnedUsage} from './matchup-history.js';
import {cwlConditionalOdds,observedForm} from './matchup-model.js';
import {normalizedDate} from './combat-evidence.js';

export const cwlWarEvidence=wars=>[...new Map(wars.filter(w=>w?.id).slice().reverse().map(w=>[w.id,w])).values()];
export function cwlTacticalOdds(wars,clanTag,{archiveWars=[],matchupProfiles=[],now=Date.now(),cutoff=null,historical=false}={}){
    const at=normalizedDate(cutoff??new Date(now).toISOString());
    const context={kind:'cwl',startTime:at?.replace(/[-:]/g,'')};
    const known=cwlWarEvidence(wars);
    const history=forecastAttackHistory(known,context.startTime,{includeLive:!historical,archiveWars,matchupProfiles});
    const form=observedForm(history,clanTag,known,context.startTime),cache=new Map();
    return (tag,level,target,targetTag)=>{
        const key=[tag,level,target,targetTag].join('|');
        if(!cache.has(key)){
            const o=cwlConditionalOdds(history,context,clanTag,tag,level,target,form,targetTag);
            cache.set(key,o?{...o,usage:learnedUsage(history,context,tag,form.usage)}:null);
        }
        return cache.get(key);
    };
}
