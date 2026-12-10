export const rankedTier=id=>Number.isInteger(id)&&id>=105000001&&id<=105000035;
export const comparisonTier=id=>rankedTier(id)||id===105000036;
export function distributionForTH(reference,th,id){
    if(!reference?.complete||!comparisonTier(id)||!Number.isInteger(th)||(id===105000036&&!['clashspot','demo'].includes(reference.source)))return null;
    const rows=reference.tiers.map(t=>({id:t.id,name:t.name,n:t.counts[th]||0})).sort((a,b)=>a.id-b.id);
    const total=rows.reduce((s,r)=>s+r.n,0);
    if(!total||!rows.some(r=>r.id===id))return null;
    let cum=0,median=null;
    for(const r of rows){cum+=r.n;if(median===null&&cum>=total/2)median=r.id;}
    const lower=rows.filter(r=>r.id<id).reduce((s,r)=>s+r.n,0),equal=rows.find(r=>r.id===id).n;
    return {rows,total,median,lower:100*lower/total,equal:100*equal/total,higher:100*(total-lower-equal)/total,top:100*(total-lower)/total,mean:rows.reduce((s,r)=>s+(r.id-105000000)*r.n,0)/total};
}

/** Reuse the official leagueTier names and icon URLs already present in roster
 * and historical snapshots. Never assign an icon from a different tier. */
export function leagueCatalog(roster=[],daily=[],current){
    const map=new Map();
    const add=(id,name,icon)=>{
        if(!Number.isInteger(id)||id<=0)return;
        const old=map.get(id)||{};
        map.set(id,{id,name:typeof name==='string'&&name.trim()?name:old.name,icon:typeof icon==='string'&&icon.startsWith('https://api-assets.clashofclans.com/')?icon:old.icon});
    };
    for(const d of daily)add(d.league_id,d.league_name,d.league_icon);
    for(const m of roster){const l=m.leagueTier||m.league;add(l?.id,l?.name,l?.iconUrls?.small||l?.iconUrls?.medium);}
    add(current?.id,current?.name,current?.iconUrls?.small||current?.iconUrls?.medium);
    return map;
}

/** Trim only empty outer tiers; internal zero-count tiers retain their positions. */
export function visibleLeagueRows(rows){
    const first=rows.findIndex(r=>r.n>0);
    if(first<0)return [];
    let last=rows.length-1;
    while(last>first&&rows[last].n<=0)last--;
    return rows.slice(first,last+1);
}
