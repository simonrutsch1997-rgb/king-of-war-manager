import seedReference from './clan-benchmark-seed.js';
import {isPrimaryAdmin,checkCsrf} from './auth.js';
import {unwrapSource} from './clashspot-reference.js';
const SOURCE='clashspot-clan-benchmark-v1',MAX=2_000_000;
const names=['Bronze','Silver','Gold','Crystal','Master','Champion','Titan'].flatMap(n=>['III','II','I'].map(r=>n+' League '+r)).concat('Legend League');
const normalize=s=>String(s??'').trim().toLowerCase().replace(/\s+league\s+/,' ').replace(/\b3\b/g,'iii').replace(/\b2\b/g,'ii').replace(/\b1\b/g,'i');
const leagueOrder=new Map(names.map((name,i)=>[normalize(name),i]));
const count=n=>Number.isSafeInteger(n)&&n>=0;
const validMean=n=>Number.isFinite(n)&&n>=1&&n<=30;
const json=(body,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'private, no-store',Vary:'Cookie'}});
const error=()=>{throw Error('Invalid or incomplete benchmark reference');};
export function validateBenchmark(input,now=Date.now()){
    if(!/^20\d\d-(0[1-9]|1[0-2])$/.test(input?.season||'')||!Array.isArray(input.leagues)||input.leagues.length<2||input.leagues.length>24)error();
    if(input.season>new Date(now).toISOString().slice(0,7))error();
    const seen=new Set(),leagues=input.leagues.map(row=>{
        const order=leagueOrder.get(normalize(row.name));
        if(order==null||seen.has(order)||!count(row.clans)||row.clans===0||!validMean(row.meanTH))error();
        seen.add(order);return {name:names[order],order,clans:row.clans,meanTH:row.meanTH};
    }).sort((a,b)=>a.order-b.order);
    // Percentiles require complete, contiguous tiers and an explicitly complete population.
    const complete=input.complete===true&&input.expectedLeagueCount===leagues.length&&leagues[0].order===0&&leagues.every((r,i)=>r.order===i)&&leagues.at(-1).order>=17;
    return {source:'clashspot',season:input.season,format:input.format===15||input.format===30?input.format:null,complete,leagues,importedAt:new Date(now).toISOString()};
}
const decode=s=>s.replace(/&quot;/gi,'"').replace(/&#34;/g,'"').replace(/&apos;|&#39;/gi,"'").replace(/&amp;/gi,'&');
/** Only explicit, uniquely identified count and average series; do not infer units from values. */
export function parseClanBenchmark(text,now=Date.now()){
    if(typeof text!=='string'||text.length>MAX)error();
    if(text.trim().startsWith('{'))return validateBenchmark(JSON.parse(text),now);
    const html=unwrapSource(text),season=html.match(/<link\b[^>]*rel=["']canonical["'][^>]*href=["'][^"']*\/stats\/clan-war-leagues\/view\/(20\d\d-\d\d)/i)?.[1]||html.match(/\bdata-season=["'](20\d\d-\d\d)/)?.[1];
    if(!season)error();
    const counts=[],means=[],charts=[];
    for(const m of html.matchAll(/<canvas\b[^>]*?\bdata-chart\s*=\s*(["'])(.*?)\1/gs)){
        let chart;try{chart=JSON.parse(decode(m[2]));}catch{continue;}
        if(chart?.data?.labels&&chart?.data?.datasets)charts.push(chart.data);
        const opt=chart?.options,labels=opt?.labels;
        if(!Array.isArray(labels)||!labels.length||!labels.every(l=>leagueOrder.has(normalize(l))))continue;
        for(const row of opt.data||[]){
            if(!Array.isArray(row.values)||row.values.length!==labels.length)continue;
            const label=String(row.label||'').trim();
            if(/^(?:number of clans|clans|clan count)$/i.test(label)&&row.values.every(count))counts.push({labels,values:row.values});
            if(/^(?:average town hall(?: level)?|avg\.? town hall(?: level)?|mean town hall(?: level)?)$/i.test(label)&&row.values.every(validMean))means.push({labels,values:row.values});
        }
    }
    if(charts.length){
        // The season detail chart reports groups, not clan counts. TH percentages describe CWL participants.
        const format=Number(html.match(/<select\b[^>]*name=["']size["'][^>]*>([\s\S]*?)<\/select>/i)?.[1]?.match(/<option\b[^>]*value=["'](15|30)["'][^>]*selected/i)?.[1]);
        if(format!==15&&format!==30)error();
        const sameLabels=labels=>Array.isArray(labels)&&labels.length===names.length&&labels.every((l,i)=>normalize(l)===normalize(names[i]));
        const groups=charts.filter(c=>sameLabels(c.labels)&&c.datasets.length===1&&c.datasets[0].label==='Groups '+format);
        const th=charts.filter(c=>sameLabels(c.labels)&&c.datasets.length>=18&&c.datasets.every((r,i)=>r.label==='TH '+(i+1)));
        const stars=charts.filter(c=>sameLabels(c.labels)&&c.datasets.map(r=>r.label).join('|')==="didn't attack|0 star|1 star|2 stars|3 stars");
        if(groups.length!==1||th.length!==1||stars.length!==1)error();
        const percentages=(c,i)=>{const a=c.datasets.map(r=>Number(r.data[i]));const sum=a.reduce((s,n)=>s+n,0);if(a.some(n=>!Number.isFinite(n)||n<0||n>100)||Math.abs(sum-100)>.2)error();return a;};
        const leagues=names.map((name,i)=>{
            const groupsCount=groups[0].datasets[0].data[i],p=percentages(th[0],i),a=percentages(stars[0],i);
            if(!count(groupsCount)||groupsCount===0)error();
            const attacks=a.slice(1).reduce((s,n)=>s+n,0);
            return {name,order:i,groups:groupsCount,meanTH:p.reduce((s,n,j)=>s+n*(j+1),0)/p.reduce((s,n)=>s+n,0),missed:a[0],stars:attacks?(a[2]+2*a[3]+3*a[4])/attacks:null,triples:attacks?100*a[4]/attacks:null};
        });
        return {source:'clashspot',season,format,complete:true,countUnit:'groups',leagues,importedAt:new Date(now).toISOString()};
    }
    if(counts.length!==1||means.length!==1)error();
    const th=new Map(means[0].labels.map((l,i)=>[normalize(l),means[0].values[i]]));
    if(th.size!==counts[0].labels.length)error();
    return validateBenchmark({season,complete:false,leagues:counts[0].labels.map((name,i)=>({name,clans:counts[0].values[i],meanTH:th.get(normalize(name))}))},now);
}
export async function readClanBenchmark(db){
    const row=await db.prepare('SELECT data FROM player_archive WHERE source=? ORDER BY fetched_at DESC LIMIT 1').bind(SOURCE).first();
    return row?JSON.parse(row.data):seedReference;
}
export async function handleClanBenchmark(req,env,user,now=Date.now()){
    if(req.method==='GET')return json({reference:await readClanBenchmark(env.DB)});
    if(!isPrimaryAdmin(user))return json({error:'Primary administrator required'},403);
    if(req.method!=='POST')return json({error:'Method not allowed'},405);
    checkCsrf(req);
    if(Number(req.headers.get('Content-Length'))>MAX)return json({error:'File too large'},413);
    let reference;
    try{
        const reader=req.body.getReader(),decoder=new TextDecoder('utf-8',{fatal:true});let size=0,body='';
        for(;;){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>MAX){await reader.cancel();return json({error:'File too large'},413);}body+=decoder.decode(value,{stream:true});}
        reference=parseClanBenchmark(body+decoder.decode(),now);
    }catch{return json({error:'Invalid or incomplete benchmark reference'},400);}
    await env.DB.prepare('INSERT INTO player_archive(tag,source,data,fetched_at) VALUES (?,?,?,?) ON CONFLICT(tag,source) DO UPDATE SET data=excluded.data,fetched_at=excluded.fetched_at').bind('@clan-benchmark:'+reference.season,SOURCE,JSON.stringify(reference),reference.importedAt).run();
    return json({reference});
}
