import {attackStatistics,validCombatAttack} from './combat-statistics.js';
import {parseCoc} from './util.js';
const canonical=s=>String(s??'').trim().toLowerCase().replace(/\s+league\s+/,' ').replace(/\b3\b/g,'iii').replace(/\b2\b/g,'ii').replace(/\b1\b/g,'i');
export function meanTH(roster){
    if(!Array.isArray(roster)||!roster.length)return null;
    const levels=roster.map(r=>r.townHallLevel??r.townhallLevel);
    if(!levels.every(n=>Number.isInteger(n)&&n>0))return null;
    return levels.reduce((s,n)=>s+n,0)/levels.length;
}
export function benchmarkComparison(reference,league,roster){
    const mean=meanTH(roster),rows=reference?.leagues||[];
    const actual=rows.find(r=>canonical(r.name)===canonical(league));
    const total=rows.reduce((s,r)=>s+(reference?.countUnit==='groups'?r.groups:r.clans),0);
    const top=actual&&reference?.complete&&total>0?100*rows.filter(r=>r.order>=actual.order).reduce((s,r)=>s+(reference?.countUnit==='groups'?r.groups:r.clans),0)/total:null;
    const closest=mean==null||!rows.length?null:[...rows].sort((a,b)=>Math.abs(a.meanTH-mean)-Math.abs(b.meanTH-mean)||a.order-b.order)[0];
    return {mean,actual,closest,top,delta:actual&&mean!=null?mean-actual.meanTH:null};
}
export function latestCwlLineup(wars,clanTag){
    const eligible=(wars||[]).filter(w=>w.kind==='cwl'&&w.clan?.tag===clanTag&&w.clan.members?.length===w.teamSize&&w.teamSize>0).sort((a,b)=>String(b.startTime).localeCompare(String(a.startTime)));
    return eligible[0]||null;
}
export function recordedCombat(wars,tag,kind,archiveWars=[],now=Date.now()){
    const observations=[];
    const valid=(s,d)=>validCombatAttack({stars:s,destruction:d});
    const add=(s,d)=>{if(valid(s,d))observations.push({stars:s,destruction:d});};
    const key=(enemy,end)=>enemy&&Number.isFinite(end)?enemy+'|'+Math.floor(end/1000):null;
    const local=new Map(), seen=new Set(), appearances=new Map();
    for(const w of wars||[]){
        if(w.state!=='warEnded'||(kind==='cwl'?w.kind!=='cwl':w.kind==='cwl'))continue;
        const side=w.clan?.tag===tag?w.clan:w.opponent?.tag===tag?w.opponent:null;
        if(!side)continue;
        const enemy=side===w.clan?w.opponent:w.clan, end=w.endTime?+parseCoc(w.endTime):NaN;
        if(Number.isFinite(end)&&end>now)continue;
        const k=key(enemy?.tag,end)||w.id;
        const count=(side.members||[]).reduce((n,m)=>n+(m.attacks||[]).filter(a=>valid(a.stars,a.destructionPercentage)).length,0);
        if(k){const old=local.get(k);if(old&&old.count>=count)continue;local.set(k,{side,count,k});}
        else local.set(Symbol(),{side,count,k:null});
    }
    const signature=(def,s,d)=>[def,s,d].join('|');
    for(const {side,k} of local.values())for(const m of side.members||[]){
        const counts=new Map();
        for(const a of m.attacks||[]){
            if(!valid(a.stars,a.destructionPercentage))continue;
            add(a.stars,a.destructionPercentage);
            const sig=signature(a.defenderTag,a.stars,a.destructionPercentage);counts.set(sig,(counts.get(sig)||0)+1);
        }
        if(k&&m.tag)appearances.set(k+'|'+m.tag,counts);
    }
    for(const w of archiveWars||[]){
        if(w.clan!==tag||!w.tag||w.kind!==(kind==='cwl'?'CWL':'CW'))continue;
        const end=Date.parse(w.date),k=key(w.enemy,end);
        if(!k||end>now||seen.has(k+'|'+w.tag))continue;
        seen.add(k+'|'+w.tag);
        const counts=new Map(appearances.get(k+'|'+w.tag)||[]), orders=new Set();
        for(const a of w.attacks||[]){
            if(!valid(a.stars,a.destruction))continue;
            const sig=signature(a.defender,a.stars,a.destruction), order=a.order==null?null:a.order;
            if(order!=null&&orders.has(order))continue;
            if(order!=null)orders.add(order);
            if(counts.get(sig)>0){counts.set(sig,counts.get(sig)-1);continue;}
            add(a.stars,a.destruction);
        }
    }
    const stats=attackStatistics(observations);
    return {attacks:stats.used,stars:stats.avgStars,dest:stats.avgDestruction,triples:stats.tripleRate===null?null:100*stats.triples/stats.used};
}
