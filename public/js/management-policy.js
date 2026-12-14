import {severeFailures} from './assessment-status.js';
// One administrative verdict, independent of factual rule/score metrics.
// Warnings are explicit admin decisions; observations never create a warning.
import {parseCoc} from './util.js';
const DAY=86400000;
const stamp=v=>typeof v==='string'&&/^\d{8}T/.test(v)?+parseCoc(v):Date.parse(v);
const iso=t=>new Date(t).toISOString();
const day=t=>iso(t).slice(0,10);
const groupFor=k=>['raidAttacks','raids'].includes(k)?'raid':['cw','missed','missedCwl','stars'].includes(k)?'war':k;
export const recommendationLabels={recruitKick:'Remove new recruit',kickReview:'Review removal',warn:'Issue warning',watch:'Monitor member',absence:'Approved absence',unknown:'Insufficient data',none:'No action needed'};
export const recommendationTones={recruitKick:'loss',kickReview:'loss',warn:'warn',watch:'warn',absence:'prep',unknown:'draw',none:'win'};
export const recommendationPriority={recruitKick:6,kickReview:5,warn:4,watch:3,absence:2,unknown:1,none:0};

export function addWarningMonths(at){
    const d=new Date(at),n=d.getUTCDate();
    d.setUTCDate(1);d.setUTCMonth(d.getUTCMonth()+2);
    const max=new Date(Date.UTC(d.getUTCFullYear(),d.getUTCMonth()+1,0)).getUTCDate();
    d.setUTCDate(Math.min(n,max));return +d;
}
export function managementObservation(row,now=Date.now(),revision=null){
    const groups={};
    for(const a of row.assessments||[]){
        if(a.status==='na'||a.status==='review')continue;
        const k=groupFor(a.rule||'rule');
        const old=groups[k];
        groups[k]=old==='fail'||a.status==='fail'?'fail':old==='unknown'||!['pass','fail'].includes(a.status)?'unknown':'pass';
    }
    groups.inactivity=row.inactivity?.state==='flagged'?'fail':row.inactivity?.state==='observed'?'pass':'unknown';
    const events=(row.managementEvents||[]).filter(e=>e.key&&Number.isFinite(stamp(e.at)));
    // Stable event identity, not the daily evaluation date.
    if((row.assessments||[]).some(a=>['missed','missedCwl'].includes(a.rule)&&a.status==='fail'))for(const w of row.missedWars||[]){
        if(!Number.isFinite(stamp(w.endTime))||!(w.missing>0||w.planPenalty>0))continue;
        const strict=(row.assessments||[]).some(a=>a.rule==='missedCwl'&&a.status==='fail'),general=(row.assessments||[]).some(a=>a.rule==='missed'&&a.status==='fail');
        if(!(w.kind==='cwl'&&strict&&w.cwlEligible!==false&&w.missing>0||general&&w.generalEligible!==false&&(w.kind!=='cwl'||w.planPenalty>0)))continue;
        events.push({key:'war:'+w.kind+':'+iso(stamp(w.endTime)),at:iso(stamp(w.endTime))});
    }
    return {at:iso(now),revision,groups,events:[...new Map(events.map(e=>[e.key,{...e,at:iso(stamp(e.at))}])).values()],covered:row.managementCoverage!==false&&groups.inactivity==='pass'&&Object.values(groups).every(v=>v!=='unknown')};
}
function savedState(note){
    try{return typeof note.warning_state==='string'?JSON.parse(note.warning_state):note.warning_state||null;}catch{return null;}
}
export function advanceWarning(note,observation){
    const issued=stamp(note.created_at),at=stamp(observation?.at);
    let state=savedState(note)||{lastIncidentAt:note.created_at,cleanSince:null,lastAt:null,groups:{},seen:[],revision:null};
    if(note.revoked_at||note.expired_at||state.expiredAt||!Number.isFinite(issued)||!Number.isFinite(at)||at<issued||at<=stamp(state.lastAt))return state;
    const seen=new Set(state.seen||[]),previous=state.groups||{},sameRevision=state.revision===observation.revision;
    let newIncident=false,latest=stamp(state.lastIncidentAt)||issued;
    for(const e of observation.events||[]){
        const t=stamp(e.at);
        if(t>issued&&t<=at&&!seen.has(e.key)){newIncident=true;latest=Math.max(latest,t);}
        if(t<=at)seen.add(e.key);
    }
    // Only a proven recovery followed by a new failure is a new rolling
    // episode. A rule revision or unknown observations never create a breach.
    if(sameRevision)for(const [k,v] of Object.entries(observation.groups||{})){
        if(v==='fail'&&previous[k]==='pass'&&!(observation.events||[]).some(e=>e.key.startsWith(k+':'))){
            newIncident=true;latest=Math.max(latest,at);
        }
    }
    const contiguous=state.lastAt?day(at)===day(stamp(state.lastAt))||day(at-DAY)===day(stamp(state.lastAt)):day(at)===day(issued)||day(at-DAY)===day(issued);
    // Complete data alone is not evidence of recovery. Every applicable group
    // must pass; missing coverage or a continuing fault interrupts the period.
    const clean=observation.covered&&Object.values(observation.groups||{}).every(v=>v==='pass');
    const previousClean=Object.values(previous).every(v=>v==='pass');
    const carry=contiguous&&sameRevision&&previousClean&&!newIncident;
    let cleanSince=clean?(carry?(state.cleanSince||(!state.lastAt?note.created_at:observation.at)):!state.lastAt&&contiguous&&!newIncident?note.created_at:observation.at):null;
    const groups=sameRevision?{...previous}:{};for(const [k,v] of Object.entries(observation.groups||{}))if(v!=='unknown')groups[k]=v;
    state={lastIncidentAt:iso(latest),cleanSince,lastAt:observation.at,groups,seen:[...seen],revision:observation.revision,expiredAt:cleanSince&&at>=addWarningMonths(stamp(cleanSince))?iso(at):null};
    return state;
}
export function warningDetails(row,now=Date.now(),observation=managementObservation(row,now)){
    return (row.notes||[]).filter(n=>n.kind==='warning').map(n=>{
        const state=advanceWarning(n,observation),status=n.revoked_at?'revoked':n.expired_at||state.expiredAt?'expired':'active';
        return {...n,status,state,expiresAt:status==='active'&&Number.isFinite(stamp(state.cleanSince))?iso(addWarningMonths(stamp(state.cleanSince))):null};
    });
}
export function managementDecision(row,now=Date.now(),notesKnown=true,observation=managementObservation(row,now)){
    const warnings=notesKnown?warningDetails(row,now,observation):[],active=warnings.filter(w=>w.status==='active');
    const latest=active.slice().sort((a,b)=>stamp(b.created_at)-stamp(a.created_at))[0];
    const newIncident=!!latest&&stamp(latest.state.lastIncidentAt)>stamp(latest.created_at);
    const absence=(row.notes||[]).some(n=>n.kind==='absence'&&n.start_date<=day(now)&&n.end_date>=day(now));
    const failed=(row.assessments||[]).filter(a=>a.status==='fail');
    const direct=row.recruitment?.status==='reject'||row.rush?.recruitReject;
    const severe=row.rush?.enabled&&row.rush.defense?.status==='severe';
    const inactive=row.inactivity?.state==='flagged';
    const reasons=[...(row.assessments?.some(a=>a.status==='review'&&a.rule==='cw')?['checkLineup']:[]),...(row.limitReached?['limitReached']:[]),...(row.repeated?['repeated']:[]),...(newIncident?['newIncident']:[]),...(active.length>=2?['twoWarnings']:[]),...(row.recruitment?.status==='reject'?['recruitment']:[]),...(row.rush?.recruitReject?['recruitRush']:[]),...(severe?['defense']:[]),...(inactive?['inactivity']:[]),...failed.map(a=>'rule:'+a.rule)];
    let recommendation='none';
    if(!notesKnown)recommendation='unknown';
    else if(active.length>=2)recommendation='recruitKick';
    else if(absence)recommendation='absence';
    else if(direct)recommendation='recruitKick';
    else if(latest)recommendation=newIncident?'warn':'watch';
    else if(severe)recommendation='kickReview';
    else if(row.status==='grace')recommendation='none';
    else if(inactive)recommendation='kickReview';
    else if(severeFailures(failed,row.repeated))recommendation='warn';
    else if(failed.length||row.status==='review'||row.recruitment?.status==='review'||row.rush?.enabled&&['high','watch'].includes(row.rush.defense?.status))recommendation='watch';
    else if(['unknown','unrated'].includes(row.status)||row.inactivity?.state==='unknown')recommendation='unknown';
    return {recommendation,reasons,warningDetails:warnings,activeWarningCount:active.length,requiresAction:['recruitKick','kickReview','warn','watch'].includes(recommendation)&&!(recommendation==='watch'&&active.length>0),newIncident};
}
