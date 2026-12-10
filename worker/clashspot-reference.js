// Read only the published aggregate chart data. Never execute page scripts.
export const CLASHSPOT_URL='https://clashspot.net/en/stats/players/home-village';
export const leagueNames=[...['Skeleton','Barbarian','Archer','Wizard','Valkyrie','Witch','Golem','P.E.K.K.A','Titan','Dragon','Electro'].flatMap((name,i)=>[1,2,3].map(n=>name+' '+(i*3+n))),'Legend III','Legend II','Legend I'];
const fail=reason=>{throw new Error('ClashSpot: '+reason);};
const count=n=>Number.isSafeInteger(n)&&n>=0;
const sum=ns=>ns.reduce((s,n)=>s+n,0);
const labelsMatch=labels=>Array.isArray(labels)&&labels.length===leagueNames.length&&labels.every((l,i)=>l===leagueNames[i]);
const decode=s=>s.replace(/&(?:quot|apos|amp|lt|gt|#\d+|#x[\da-f]+);/gi,m=>{
    const names={'&quot;':'"','&apos;':"'",'&amp;':'&','&lt;':'<','&gt;':'>'};
    if(names[m.toLowerCase()])return names[m.toLowerCase()];
    const n=m[2].toLowerCase()==='x'?parseInt(m.slice(3,-1),16):Number(m.slice(2,-1));
    if(!Number.isInteger(n)||n<0||n>0x10ffff)fail('invalid HTML entity');
    return String.fromCodePoint(n);
});
const values=(row,n)=>Array.isArray(row?.values)&&row.values.length===n&&row.values.every(count);
// Firefox saves view-source as escaped text in a syntax-highlighted wrapper.
export function unwrapSource(html){
    const wrapper=html.match(/<body\b(?=[^>]*\bid\s*=\s*["']viewsource["'])[^>]*>([\s\S]*?)<\/body\s*>/i);
    if(!wrapper)return html;
    return decode(wrapper[1].replace(/<[^>]*>/g,''));
}
export function parseClashSpot(html,now=Date.now()){
    if(typeof html!=='string'||html.length>2_000_000)fail('invalid HTML size');
    html=unwrapSource(html);
    const charts=[];
    for(const m of html.matchAll(/<canvas\b[^>]*?\bdata-chart\s*=\s*(["'])(.*?)\1/gs)){
        let chart;try{chart=JSON.parse(decode(m[2]));}catch{fail('invalid chart JSON');}
        if(chart?.chart==='CS.Charts.ChartBar')charts.push(chart.options);
    }
    const leagues=charts.filter(c=>labelsMatch(c?.labels)&&c.data?.length===1);
    const matrices=charts.filter(c=>labelsMatch(c?.labels)&&Array.isArray(c.data)&&c.data.length>1);
    const towns=charts.filter(c=>Array.isArray(c?.labels)&&c.labels.length>1&&c.labels.every(Number.isInteger)&&c.data?.length===1);
    if(leagues.length!==1||matrices.length!==1||towns.length!==1)fail('expected three unique count charts');
    const l=leagues[0],m=matrices[0],t=towns[0],n=leagueNames.length;
    if(!values(l.data[0],n)||!values(t.data[0],t.labels.length)||t.labels[0]!==6||t.labels.some((x,i)=>x!==6+i)||t.labels.at(-1)<19||t.labels.at(-1)>100)fail('invalid count totals');
    const byTH=new Map();
    for(const row of m.data){
        const th=Number(row.label);
        if(String(th)!==String(row.label)||!Number.isInteger(th)||th<7||!t.labels.includes(th)||byTH.has(th)||!values(row,n))fail('invalid TH row');
        if(sum(row.values)>t.data[0].values[t.labels.indexOf(th)])fail('TH exceeds active population');
        byTH.set(th,row.values);
    }
    if(t.labels.slice(1).some(th=>!byTH.has(th)))fail('missing TH row');
    const tiers=leagueNames.map((name,i)=>({id:105000001+i,name,counts:Object.fromEntries([...byTH].map(([th,row])=>[th,row[i]]))}));
    const diffs=tiers.map((tier,i)=>sum(Object.values(tier.counts))-l.data[0].values[i]);
    // The supplied snapshot differs by +1 and -1 in two adjacent league totals.
    // Permit only this scale of discrepancy, never redistribute players between THs.
    if(diffs.some(d=>Math.abs(d)>1)||sum(diffs.map(Math.abs))>2||sum(diffs)!==0)fail('league totals disagree');
    const total=sum(tiers.map(tier=>sum(Object.values(tier.counts)))),activeTotal=sum(t.data[0].values);
    if(!Number.isSafeInteger(total)||!Number.isSafeInteger(activeTotal)||total<=0||total>activeTotal)fail('invalid population');
    return {source:'clashspot',complete:true,tiers,activeTotal,total,minorDiscrepancies:diffs.filter(Boolean).length,fetchedAt:new Date(now).toISOString()};
}
export async function fetchClashSpotReference(fetcher=globalThis.fetch,now=Date.now()){
    const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),12000);
    try{
        const r=await fetcher(CLASHSPOT_URL,{headers:{Accept:'text/html','User-Agent':'King-of-War-Manager/1.0'},redirect:'manual',signal:controller.signal});
        if(!r.ok)fail('HTTP '+r.status);
        if(!/^text\/html\b/i.test(r.headers.get('content-type')||''))fail('unexpected content type');
        if(Number(r.headers.get('content-length'))>2_000_000)fail('response too large');
        return parseClashSpot(await r.text(),now);
    }finally{clearTimeout(timer);}
}
