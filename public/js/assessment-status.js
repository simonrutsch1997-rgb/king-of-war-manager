// The persisted key "violation" remains the red tier for filter compatibility.
// A factual breach is always assessment.status === "fail", independent of colour.
export const STATUS_REVISION=3;
export const statusGroup=key=>['unknown','unrated'].includes(key)?'unratedGroup':key;
export const trackedRule=key=>key==='raidAttacks'?'raids':key;
export function severeFailures(failures,repeated=false){
    return repeated||failures.some(a=>a.rule==='missedCwl')||
        new Set(failures.map((a,i)=>trackedRule(a.rule)??i)).size>1;
}
export function ruleTier(assessments,events,inGrace){
    const failures=assessments.filter(a=>a.status==='fail');
    const limitReached=assessments.some(a=>a.status==='pass'&&['missed','missedCwl'].includes(a.rule)&&a.value>0&&a.value===a.limit);
    const repeated=failures.some(a=>new Set(events.filter(e=>e.rule===a.rule&&!e.waived).map(e=>e.event_key)).size>1);
    const critical=severeFailures(failures,repeated);
    const status=critical?'violation':failures.length?'review':!assessments.length?'unrated':inGrace?'grace':
        limitReached||assessments.some(a=>a.status==='review')?'review':assessments.some(a=>a.status==='unknown')?'unknown':
        assessments.every(a=>a.status==='na')?'unrated':'active';
    return {status,limitReached,repeated};
}

// Escalation affects the displayed tier only. Never feed it into a score,
// an attack probability, an eligibility rule, or a new warning observation.
export function memberTier(row,decision){
    if(decision.newIncident||decision.activeWarningCount>=2)return 'violation';
    if(row.status==='violation'||row.status==='grace')return row.status;
    return decision.activeWarningCount===1?'review':row.status;
}
