/** Shared assessment for management surfaces and the daily archive.
 * Recommendations are advisory; neither notes nor inactivity change the rules or score. */
import {recruitmentAssessments} from './recruitment-assessment.js';
import {activityRows} from './activity-model.js';
import {activityAssessment} from './member-activity.js';
import {valueContext,memberValue} from './member-value.js';
import {forecastAttackHistory,defenseRisk} from './matchup-history.js';
import {isNewMember} from './member-new.js';
import {donationGain,addDays,daysBetween} from './stats.js';

export function donationMetrics(history,row,start){
    const baseline=addDays(start,-1), from=row.joined&&!row.beforeTracking&&row.joined>baseline?row.joined:baseline;
    const records=(history?.players?.[row.tag]||[]).filter(d=>d[0]>=from&&Number.isFinite(d[1])&&Number.isFinite(d[2]));
    const g=donationGain(records),days=g.from?daysBetween(g.from,g.to):0;
    return {donated:days>0?g.donated:null,received:days>0?g.received:null,donationDays:days,donationRate:days>0?g.donated/days:null,donationFrom:g.from,donationTo:g.to};
}
export function recommendation(row, history=[], now=Date.now(), notesKnown=true){
    const today=new Date(now).toISOString().slice(0,10);
    const notes=row.notes||[];
    if(!notesKnown)return 'unknown';
    if(notes.some(n=>n.kind==='absence'&&n.start_date<=today&&n.end_date>=today))return 'absence';
    if(row.recruitment?.status==='reject'||row.rush?.recruitReject)return 'recruitKick';
    if(row.rush?.enabled&&row.rush.defense.status==='severe')return 'kickReview';
    if(row.status==='grace')return 'none';
    if(row.inactivity?.state==='flagged')return 'kickReview';
    const violations=row.assessments?.filter(a=>a.status==='fail')||[];
    const warnings=notes.filter(n=>n.kind==='warning');
    // A warning alone is not proof of a later breach. Require a later recorded violation.
    const repeated=violations.length&&warnings.some(w=>history.some(h=>h.date>String(w.created_at).slice(0,10)&&h.rows?.some(r=>r.tag===row.tag&&r.status==='violation')));
    if(repeated)return 'kickReview';
    if(violations.some(a=>a.rule==='missedCwl')||violations.length>1)return 'warn';
    if(violations.length===1)return 'watch';
    if(row.status==='review'||row.rush?.enabled&&['high','watch'].includes(row.rush.defense.status))return 'watch';
    if(row.status==='unknown'||row.status==='unrated'||row.inactivity?.state==='unknown')return 'unknown';
    return 'none';
}
export const recommendationLabels={recruitKick:'Remove new recruit',kickReview:'Review removal',warn:'Issue warning',watch:'Monitor member',absence:'Approved absence',unknown:'Insufficient data',none:'No action needed'};
export const recommendationTones={recruitKick:'loss',kickReview:'loss',warn:'warn',watch:'warn',absence:'prep',unknown:'draw',none:'win'};
export function assessmentRows(data,rules,{settings,profiles={},evidence,donations,monitor,recruitmentReference}={},now=Date.now()){
    const wars=[...new Map([...(data.foreignWars||[]),...(data.activityWars||data.wars||[])].filter(w=>w.id).map(w=>[w.id,w])).values()];
    const history=forecastAttackHistory(wars,new Date(now).toISOString(),{archiveWars:data.available?.archiveWars===false?[]:data.archiveWars||[],matchupProfiles:data.matchupProfiles});
    const context=settings?valueContext(data,settings,now,history):null;
    const roster=new Map(data.members.map(m=>[m.tag,m]));
    const recruitment=recruitmentAssessments(data,recruitmentReference,now,history);
    const date=new Date(now).toISOString().slice(0,10);
    return activityRows({...data,donations},rules,now).map(r=>{
        const a=activityAssessment(r.tag,evidence?.[r.tag],{...data,wars:data.activityWars||data.wars},now);
        const m=roster.get(r.tag),level=m?.townHallLevel??m?.townhallLevel;
        const defense=context?.defenses.get(r.tag)??defenseRisk(history,r.tag,level);
        const profile=profiles[r.tag],offense=profile?.th===level&&Number.isFinite(profile.score)?profile.score:null;
        const village=data.villageScores?.[r.tag], actual=village?.th===level&&Number.isFinite(village.defense)?village.defense:null;
        const policy=rules.rushReview??{enabled:true,offenseMin:60};
        const newcomer=isNewMember(data.history?.joinedAt?.[r.tag],now);
        const recruitReject=policy.enabled&&newcomer&&(offense!==null&&offense<policy.offenseMin||defense.status==='severe');
        const rush={enabled:policy.enabled,offense,actual,defense,recruitReject};
        const row={...r,rush,recruitment:recruitment.get(r.tag)||null,...donationMetrics(donations,r,addDays(date,-rules.periodDays)),inactivity:a.activity,days:a.daysWithoutEvidence,lastEvidence:a.lastEvidence,
            value:context?memberValue(roster.get(r.tag),profiles[r.tag],context):null,
            notes:monitor?.notes?.filter(n=>n.tag===r.tag)||[]};
        return {...row,recommendation:recommendation(row,monitor?.history,now,!!monitor)};
    });
}
