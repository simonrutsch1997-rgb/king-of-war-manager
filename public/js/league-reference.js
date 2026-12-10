export const rankedTier=id=>Number.isInteger(id)&&id>=105000001&&id<=105000035;
export function distributionForTH(reference,th,id){
    if(!reference?.complete||!rankedTier(id)||!Number.isInteger(th))return null;
    const rows=reference.tiers.map(t=>({id:t.id,name:t.name,n:t.counts[th]||0})).sort((a,b)=>a.id-b.id);
    const total=rows.reduce((s,r)=>s+r.n,0);
    if(!total||!rows.some(r=>r.id===id))return null;
    let cum=0,median=null;
    for(const r of rows){cum+=r.n;if(median===null&&cum>=total/2)median=r.id;}
    const lower=rows.filter(r=>r.id<id).reduce((s,r)=>s+r.n,0);
    return {rows,total,median,lower:100*lower/total,mean:rows.reduce((s,r)=>s+(r.id-105000000)*r.n,0)/total};
}
