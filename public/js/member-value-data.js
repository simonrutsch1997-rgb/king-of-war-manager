import {store,members,canViewMemberValue} from './store.js';
import {validateValueSettings} from './member-value-settings.js';
import {valueContext,memberValue} from './member-value.js';

export const valueLabels={combat:'Combat strength',reliability:'Attack reliability',participation:'CW and CWL participation',raids:'Raid weekends',games:'Clan Games'};
export async function readValueSettings(){
    if(!canViewMemberValue())throw Error("Forbidden");
    const res=await fetch('api/member-value',{cache:'no-store',credentials:'same-origin'});
    if(!res.ok)throw Error('Could not load member value settings.');
    const data=await res.json();
    if(!validateValueSettings(data.settings)||!Number.isSafeInteger(data.revision))throw Error('Invalid member value settings.');
    try{const r=await fetch('api/village-scores',{cache:'no-store',credentials:'same-origin'});if(r.ok)data.villageScores=await r.json();}catch{}
    return data;
}
export function currentValueContext(settings,villageScores={}){
    return valueContext({clan:store.clan,members:members(),wars:store.wars,foreignWars:store.cwl.flatMap(s=>s.wars||[]),archiveWars:store.archiveWars,matchupProfiles:store.matchupProfiles,warPlans:store.warPlans,
        villageScores,history:store.history,memberDates:store.memberDates,raids:store.raids,games:store.games,available:store.dataAvailability},settings);
}
export {memberValue};
