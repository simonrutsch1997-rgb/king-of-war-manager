import {knownParticipation} from './combat-statistics.js';
// Canonical identity uses normalized UTC end time and both clan tags.
export function normalizedDate(v){
    if(typeof v!=='string')return null;
    const t=Date.parse(v.replace(/^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})/,'$1-$2-$3T$4:$5:$6'));
    return Number.isFinite(t)?new Date(t).toISOString():null;
}
export const warKey=w=>[w.tag,normalizedDate(w.date),w.clan,w.enemy,w.kind].join('|');
// Within a single source, only a known attack order proves duplication.
function uniqueOrdered(items=[]){
    const out=[], positions=new Map();
    for(const a of items||[]){
        if(a.order==null){out.push(a);continue;}
        if(!positions.has(a.order)){positions.set(a.order,out.length);out.push(a);continue;}
        const i=positions.get(a.order);
        out[i]={...out[i],...Object.fromEntries(Object.entries(a).filter(([,v])=>v!=null))};
    }
    return out;
}
export function mergeAppearances(...groups){
    const rows=new Map();
    for(const raw of groups.flat()){
        const date=normalizedDate(raw.date);
        if(!date)continue;
        const row={...raw,date,attacks:uniqueOrdered(raw.attacks),defenses:uniqueOrdered(raw.defenses)};
        let k=warKey(row);
        // Only reconcile a near timestamp when the player, clans, format and
        // a recorded attack agree. Never merge merely because opponents match.
        if(!rows.has(k)){
            const candidates=[...rows.entries()].filter(([,old])=>old.tag===row.tag&&old.clan===row.clan&&old.enemy===row.enemy&&old.kind===row.kind&&
                Math.abs(Date.parse(old.date)-Date.parse(row.date))<=1000&&row.attacks.some(a=>a.order!=null&&a.defender&&old.attacks.some(b=>b.order===a.order&&b.defender===a.defender)));
            if(candidates.length===1)k=candidates[0][0];
        }
        const old=rows.get(k);
        if(!old){rows.set(k,row);continue;}
        // Preserve recorded attacks missing from either source, while preferring
        // the latest local snapshot for overlapping details.
        const merge=(a,b)=>{
            const out=[...(a||[])], originalLength=out.length, matched=new Set();
            // Match explicit orders first, then pair remaining signatures once.
            const incoming=[...(b||[])].sort((x,y)=>Number(y.order!=null)-Number(x.order!=null));
            for(const x of incoming){
                let i=x.order==null?-1:out.findIndex((y,j)=>j<originalLength&&!matched.has(j)&&y.order===x.order);
                if(i<0)i=out.findIndex((y,j)=>j<originalLength&&!matched.has(j)&&(x.order==null||y.order==null)&&
                    x.defender===y.defender&&x.stars===y.stars&&x.destruction===y.destruction);
                if(i<0)out.push(x);
                else {matched.add(i);out[i]={...out[i],...Object.fromEntries(Object.entries(x).filter(([,v])=>v!=null))};}
            }
            return out;
        };
        const participation=knownParticipation(row)?row:knownParticipation(old)?old:null;
        rows.set(k,{...old,...Object.fromEntries(Object.entries(row).filter(([,v])=>v!=null)),used:participation?.used??null,available:participation?.available??null,usageAvailable:participation?(participation.usageAvailable??participation.available):null,
            attacks:merge(old.attacks,row.attacks),defenses:merge(old.defenses,row.defenses)});
    }
    return [...rows.values()].sort((a,b)=>b.date.localeCompare(a.date));
}
export function combineCombatEvidence(tag,external=[],local=[],legacy=[]){
    const appearances=mergeAppearances(external.filter(w=>w.tag==null||w.tag===tag).map(w=>({...w,tag})),local.filter(w=>w.tag==null||w.tag===tag).map(w=>({...w,tag})));
    const byWar=new Map(appearances.map(w=>[warKey(w),w]));
    for(const a of legacy){
        if((a.tag!=null&&a.tag!==tag)||!a.date||!a.clan||!a.enemy||!['CW','CWL'].includes(a.kind)||!Number.isInteger(a.stars)||a.stars<0||a.stars>3||!Number.isFinite(a.destruction)||a.destruction<0||a.destruction>100||(a.stars===3&&a.destruction!==100))continue;
        const row={tag,date:a.date,clan:a.clan,enemy:a.enemy,kind:a.kind,attacks:[],defenses:[]};
        row.date=normalizedDate(row.date);
        if(!row.date)continue;
        const k=warKey(row),w=byWar.get(k)||row;
        if(!w.attacks.some(x=>x.order!=null&&a.order!=null?x.order===a.order:x.defender===a.defender&&x.stars===a.stars&&x.destruction===a.destruction)){
            byWar.set(k,{...w,attacks:[...w.attacks,a]});
        }
    }
    return [...byWar.values()].sort((a,b)=>b.date.localeCompare(a.date));
}
