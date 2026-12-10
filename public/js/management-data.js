import {store,members,canViewMemberValue,fetchDonations,fetchOverviewEvidence} from './store.js';
import {readRules} from './activity-data.js';
import {readMemberActivity} from './member-activity.js';
import {readValueSettings} from './member-value-data.js';
import {assessmentRows} from './management-assessment.js';
import {addDays} from './stats.js';

export async function readMonitor(){
    if(!canViewMemberValue())throw Error('Forbidden');
    const r=await fetch('api/activity-monitor',{cache:'no-store',credentials:'same-origin'});
    if(!r.ok)throw Error('Monitoring unavailable');
    return r.json();
}
export function managementData(villageScores={}){
    const wars=new Map();
    for(const w of [...store.cwl.flatMap(s=>s.wars||[]),...store.wars])if(w.id)wars.set(w.id,w);
    return {clan:store.clan,members:members(),wars:store.wars,activityWars:[...wars.values()],foreignWars:store.cwl.flatMap(s=>s.wars||[]),archiveWars:store.archiveWars,warPlans:store.warPlans,villageScores,
        history:store.history,memberDates:store.memberDates,raids:store.raids,games:store.games,available:store.dataAvailability,status:store.status};
}
export async function readManagementAssessment(){
    if(!canViewMemberValue())throw Error('Forbidden');
    const now=Date.now(), doc=await readRules(), errors=[];
    const attempt=(p,label)=>p.catch(()=>{errors.push(label);return null;});
    const [donations,evidence,valueDoc,monitor,profileDoc,recruitmentReference]=await Promise.all([
        attempt(fetchDonations(addDays(new Date(now).toISOString().slice(0,10),-doc.settings.periodDays-1)),'Could not load donation history'),
        attempt(readMemberActivity(),'Activity evidence unavailable'),
        attempt(readValueSettings(),'Could not load member value settings.'),
        attempt(readMonitor(),'Monitoring unavailable'),
        attempt(fetchOverviewEvidence(),'Data unavailable'),
        attempt(fetch('api/clan-benchmark',{cache:'no-store'}).then(r=>r.ok?r.json():null),'CWL reference unavailable')
    ]);
    if(!canViewMemberValue())throw Error('Forbidden');
    const build=(updated=monitor)=>assessmentRows(managementData(valueDoc?.villageScores),doc.settings,{settings:valueDoc?.settings,profiles:profileDoc?.scores,evidence,donations,monitor:updated,recruitmentReference},now);
    return {doc,valueDoc,monitor,donations,evidence,errors,rows:build(),build};
}
