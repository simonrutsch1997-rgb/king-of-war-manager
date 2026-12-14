import {memberTier} from './assessment-status.js';
import {scoreSettings} from './member-value-settings.js';
/** Shared assessment for management surfaces and the daily archive.
 * Recommendations are advisory; approved absences exempt obligations, warnings do not rewrite performance. */
import {recruitmentAssessments} from './recruitment-assessment.js';
import {activityRows} from './activity-model.js';
import {activityAssessment} from './member-activity.js';
import {valueContext,memberValue} from './member-value.js';
import {forecastAttackHistory,defenseRisk} from './matchup-history.js';
import {isNewMember} from './member-new.js';
import {addDays} from './stats.js';
import {donationRange,donationAssessable} from './donations.js';

export function donationMetrics(history,row,start){
    const baseline=addDays(start,-1),from=row.donationWindow?.from??(row.joined&&!row.beforeTracking&&row.joined>baseline?row.joined:baseline);
    const records=history?.players?.[row.tag]||[],to=row.donationWindow?.to??(Object.hasOwn(row,'donationWindow')?null:records.at(-1)?.[0]);
    const g=donationRange(records,from,to),known=donationAssessable(g);
    return {donated:known?g.donated:null,received:known?g.received:null,donationDays:g.days,donationRate:known?g.donated/g.days:null,donationFrom:from,donationTo:to,donationComplete:g.complete,donationAssessable:known,donationExpectedDays:g.expectedDays,donationResetDays:g.resetDays,donationMissingDays:g.missingDays};
}
import {managementDecision,managementObservation} from './management-policy.js';
export {recommendationLabels,recommendationTones,recommendationPriority} from './management-policy.js';
export function recommendation(row, history=[], now=Date.now(), notesKnown=true){
    return managementDecision(row,now,notesKnown).recommendation;
}
export function assessmentRows(data,rules,{settings,profiles={},evidence,donations,monitor,recruitmentReference,rulesRevision=null}={},now=Date.now()){
    data={...data,scoreSettings:settings?scoreSettings(settings,rules):null,absences:monitor?.notes??data.absences??[],graceDays:rules.graceDays};
    const wars=data.available?.wars===false?[]:[...new Map([...(data.foreignWars||[]),...(data.activityWars||data.wars||[])].filter(w=>w.id).map(w=>[w.id,w])).values()];
    const history=forecastAttackHistory(wars,new Date(now).toISOString(),{warPlans:data.warPlans,absences:data.absences,archiveWars:data.available?.archiveWars===false?[]:data.archiveWars||[],matchupProfiles:data.matchupProfiles});
    const context=settings?valueContext(data,data.scoreSettings,now,history):null;
    const roster=new Map(data.members.map(m=>[m.tag,m]));
    const recruitment=recruitmentAssessments(data,recruitmentReference,now,history);
    const date=new Date(now).toISOString().slice(0,10);
    return activityRows({...data,donations,ruleOverrides:monitor?.ruleOverrides??data.ruleOverrides},rules,now).map(r=>{
        const a=activityAssessment(r.tag,evidence?.[r.tag],{...data,wars:data.activityWars||data.wars},now);
        const m=roster.get(r.tag),level=m?.townHallLevel??m?.townhallLevel;
        const defense=context?.defenses.get(r.tag)??defenseRisk(history,r.tag,level);
        const profile=profiles[r.tag],offense=profile?.th===level&&Number.isFinite(profile.score)?profile.score:null;
        const village=data.villageScores?.[r.tag], actual=village?.th===level&&Number.isFinite(village.defense)?village.defense:null;
        const policy=rules.rushReview??{enabled:true,offenseMin:60};
        const newcomer=isNewMember(data.history?.joinedAt?.[r.tag],now);
        const recruitReject=policy.enabled&&newcomer&&(offense!==null&&offense<policy.offenseMin||defense.status==='severe');
        const rush={enabled:policy.enabled,offense,actual,defense,recruitReject};
        const row={...r,rush,recruitment:recruitment.get(r.tag)||null,...donationMetrics(donations,r,addDays(date,-rules.periodDays)),inactivity:a.activity,managementCoverage:a.covered===true&&data.available?.clan!==false&&data.available?.history!==false,days:a.daysWithoutEvidence,lastEvidence:a.lastEvidence,
            value:context?memberValue(roster.get(r.tag),profiles[r.tag],context,r.scoreBasis):null,
            notes:monitor?.notes?.filter(n=>n.tag===r.tag)||[]};
        const observation=managementObservation(row,now,rulesRevision);
        const decision=managementDecision(row,now,!!monitor,observation);
        return {...row,observation,...decision,status:memberTier(row,decision)};
    });
}
