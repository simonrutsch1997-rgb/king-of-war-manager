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
export function recordedCombat(wars,tag,kind){
    let attacks=0,stars=0,dest=0,triples=0;
    for(const w of wars||[]){
        if(w.state!=='warEnded'||(kind==='cwl'?w.kind!=='cwl':w.kind==='cwl')||w.clan?.tag!==tag)continue;
        for(const m of w.clan.members||[])for(const a of m.attacks||[]){
            if(!Number.isInteger(a.stars)||a.stars<0||a.stars>3||!Number.isFinite(a.destructionPercentage)||a.destructionPercentage<0||a.destructionPercentage>100)continue;
            attacks++;stars+=a.stars;dest+=a.destructionPercentage;triples+=a.stars===3?1:0;
        }
    }
    return {attacks,stars:attacks?stars/attacks:null,dest:attacks?dest/attacks:null,triples:attacks?100*triples/attacks:null};
}
