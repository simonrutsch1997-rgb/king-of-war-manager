// Acknowledgement is not completion. Only advisory/decision cases can be
// acknowledged; operational work remains visible until its source resolves it.
export const notificationModes=Object.freeze({watch:'acknowledge',warn:'decision',kickReview:'decision',recruitKick:'decision',new:'acknowledge',recruitment:'decision',optimization:'decision'});
// Record explicit choices in the existing audit reason field, without free text.
export const notificationDecisionReasons=Object.freeze({accept:'Vorschlag bestätigt',reject:'Vorschlag abgelehnt'});
export function notificationIdentity(type,subject,evidence){
    if(!Object.hasOwn(notificationModes,type)||typeof subject!=='string'||!subject||!evidence)return null;
    return {type,key:type+':'+subject,revision:JSON.stringify(evidence)};
}
export function acknowledged(identity,records=[]){
    return !!identity&&records.some(r=>r.key===identity.key&&r.revision===identity.revision&&r.type===identity.type);
}
export function visibleNotifications(items,records=[]){
    return items.filter(item=>!acknowledged(item.notification,records));
}

// Stable evidence rather than a daily timestamp or a fluctuating score.
export function managementNotificationEvidence(row){
    const observation=row.observation||{};
    return {revision:observation.revision??null,reasons:[...new Set(row.reasons||[])].sort(),
        events:[...new Set((observation.events||[]).map(e=>e.key))].sort(),
        warnings:(row.warningDetails||[]).filter(n=>n.status==='active').map(n=>n.id).sort((a,b)=>a-b),
        groups:{...observation.groups,recruitment:row.recruitment?.status==='fit'?'pass':['reject','review'].includes(row.recruitment?.status)?'fail':'unknown',
            recruitRush:row.rush?.recruitReject===true?'fail':row.rush?.offense!=null&&row.rush?.defense?.status==='normal'?'pass':'unknown',
            defense:['severe','high','watch'].includes(row.rush?.defense?.status)?'fail':row.rush?.defense?.status==='normal'?'pass':'unknown'}};
}
export function managementNotification(row,joined,records=[],history=[]){
    const evidence={...managementNotificationEvidence(row),membership:joined?.date??null};
    const identity=notificationIdentity(row.recommendation,row.tag,evidence);
    if(!identity)return null;
    const old=records.find(r=>r.key===identity.key);
    if(!old)return identity;
    let prior;try{prior=JSON.parse(old.revision);}catch{return identity;}
    if(!prior||typeof prior!=='object')return identity;
    const added=(current,previous)=>current.some(x=>!(Array.isArray(previous)?previous:[]).includes(x));
    let durable=[];try{durable=JSON.parse(old.recovered_groups||'[]');}catch{}
    const recovered=(Array.isArray(durable)?durable:[]).some(k=>evidence.groups[k]==='fail')||history.some(h=>{
        const r=h.rows?.find(r=>r.tag===row.tag),o=r?.observation;
        if(!o||Date.parse(o.at)<=Date.parse(old.created_at)||o.revision!==evidence.revision)return false;
        const groups=r.notificationGroups||o.groups||{};
        return Object.keys(evidence.groups).some(k=>prior.groups?.[k]==='fail'&&evidence.groups[k]==='fail'&&groups[k]==='pass');
    });
    if(prior.membership!==evidence.membership||prior.revision!==evidence.revision||
        added(evidence.reasons,prior.reasons)||added(evidence.events,prior.events)||added(evidence.warnings,prior.warnings)||
        added(Object.keys(evidence.groups).filter(k=>evidence.groups[k]==='fail'),Object.keys(prior.groups||{}).filter(k=>prior.groups[k]==='fail'))||recovered)
        return notificationIdentity(row.recommendation,row.tag,{...evidence,after:old.id});
    // Aging events and numeric drift do not create a new case.
    return {...identity,revision:old.revision};
}
