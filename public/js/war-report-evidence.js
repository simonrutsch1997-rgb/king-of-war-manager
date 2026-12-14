import {normalizedDate,warKey} from './combat-evidence.js';

/** This report consumes the current management observation; it never invents
 * a separate management policy or infers decisions from raw violation totals. */
export function reportManagementEvidence(results,members,assessment,now=Date.now()){
    const current=new Map((assessment?.rows||[]).map(r=>[r.tag,r]));
    const settings=assessment?.doc?.settings;
    const cutoff=now-(settings?.periodDays??0)*86400000;
    return members.map(m=>{
        const r=current.get(m.tag);
        const applicable=results.filter(x=>x.members.some(p=>p.tag===m.tag)&&x.confirmed&&
            Date.parse(normalizedDate(x.war.endTime))>=cutoff&&Date.parse(normalizedDate(x.war.endTime))<=now);
        const actual=new Map((r?.ruleEvents??[]).filter(e=>e.rule==='missed').map(e=>[e.event_key,e]));
        const matched=applicable.map(({war})=>actual.get('war:'+warKey({
            tag:m.tag, date:war.endTime, clan:war.clan?.tag??null,
            enemy:war.opponent?.tag??war.id, kind:'CW'
        }))).filter(Boolean);
        const events=matched.filter(e=>!e.waived).length;
        const rule=r?.assessments?.find(a=>a.rule==='missed');
        const known=!!r&&!!settings&&applicable.length>0&&(matched.length>0||!settings.rules?.missed?.enabled||['pass','fail','grace','na'].includes(rule?.status));
        return {...m,managementEvents:known?events:null,managementRecommendation:r?.recommendation??null,managementKnownWars:applicable.length};
    });
}

/** A single UTC end-date and clan scope across all CW statistical reports. */
export function reportWarScope({kind='regular',from=null,clan,now=Date.now()}={}){
    const dateMatches=value=>{
        const date=normalizedDate(value);
        return !!date&&Date.parse(date)<=now&&(!from||date.slice(0,10)>=from);
    };
    return {
        war:w=>dateMatches(w.endTime)&&(kind==='all'||w.kind===kind),
        archive:a=>a.clan===clan&&dateMatches(a.date)&&(kind==='all'||a.kind===(kind==='cwl'?'CWL':'CW')),
        date:dateMatches
    };
}
