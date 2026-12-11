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
    const available={...store.dataAvailability};
    const steps=store.status?.lastCollect?.steps||{};
    for(const [key,step] of [['clan','clan'],['wars','currentWar'],['wars','cwl'],['raids','raids'],['games','games']])if(String(steps[step]||'').startsWith('error'))available[key]=false;
    for(const w of [...store.cwl.flatMap(s=>s.wars||[]),...store.wars])if(w.id)wars.set(w.id,w);
    return {clan:store.clan,members:members(),wars:store.wars,activityWars:[...wars.values()],foreignWars:store.cwl.flatMap(s=>s.wars||[]),archiveWars:store.archiveWars,matchupProfiles:store.matchupProfiles,warPlans:store.warPlans,villageScores,
        history:store.history,memberDates:store.memberDates,raids:store.raids,games:store.games,available,status:store.status};
}
export async function readManagementAssessment(){
    if(!canViewMemberValue())throw Error('Forbidden');
    const now=Date.now(), doc=await readRules(), errors=[];
    const available=managementData().available;
    for(const key of ['clan','wars','raids','games','history','archiveWars'])if(available[key]===false)errors.push('Datenquelle eingeschränkt: '+key);
    if(!store.status?.lastSuccess||now-Date.parse(store.status.lastSuccess)>24*3600000)errors.push('Letzte erfolgreiche Datenerfassung nicht aktuell oder unbekannt');
    const attempt=(p,label)=>p.catch(()=>{errors.push(label);return null;});
    const [donations,evidence,valueDoc,monitor,profileDoc,recruitmentReference]=await Promise.all([
        attempt(fetchDonations(addDays(new Date(now).toISOString().slice(0,10),-doc.settings.periodDays-1)),'Could not load donation history'),
        attempt(readMemberActivity(),'Activity evidence unavailable'),
        attempt(readValueSettings(),'Could not load member value settings.'),
        attempt(readMonitor(),'Monitoring unavailable'),
        attempt(fetchOverviewEvidence(),'Data unavailable'),
        attempt(fetch('api/clan-benchmark',{cache:'no-store'}).then(async r=>{if(!r.ok)throw Error('CWL reference unavailable');const data=await r.json();if(!data?.reference)throw Error('CWL reference unavailable');return data;}),'CWL reference unavailable')
    ]);
    if(!canViewMemberValue())throw Error('Forbidden');
    const build=(updated=monitor)=>assessmentRows(managementData(valueDoc?.villageScores),doc.settings,{settings:valueDoc?.settings,profiles:profileDoc?.scores,evidence,donations,monitor:updated,recruitmentReference,rulesRevision:doc.revision},now);
    return {doc,valueDoc,monitor,donations,evidence,errors,rows:build(),build};
}
