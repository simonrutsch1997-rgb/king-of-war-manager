import {isDemoPreview} from './preview.js';
import {fetchClashSpotReference,leagueNames} from './clashspot-reference.js';
const ROOT='https://api.clashk.ing/v2/';
const DAY=86400000, HOUR=3600000;
const validCount=n=>Number.isSafeInteger(n)&&n>=0;
export const rankedTier=id=>Number.isInteger(id)&&id>=105000001&&id<=105000035;
export const seasonTime=id=>typeof id==='string'&&/^\d{10}$/.test(id)?Number(id)*1000:NaN;
async function get(path,fetcher=globalThis.fetch){
    const c=new AbortController(),timer=setTimeout(()=>c.abort(),12000);
    try{const r=await fetcher(ROOT+path,{headers:{Accept:'application/json','User-Agent':'King-of-War-Manager/1.0'},signal:c.signal,redirect:'manual'});
        if(!r.ok)throw Error('ClashKing HTTP '+r.status);return await r.json();
    }finally{clearTimeout(timer);}
}
export function normalizeTier(body,season,id){
    if(String(body?.seasonId)!==season||body?.league?.id!==id||!validCount(body.playerCount)||!Array.isArray(body.townHallDistribution))return null;
    const counts={},seen=new Set();
    for(const r of body.townHallDistribution){
        if(!Number.isInteger(r.level)||r.level<1||r.level>100||!validCount(r.count)||seen.has(r.level))return null;
        seen.add(r.level);counts[r.level]=r.count;
    }
    if(Object.values(counts).reduce((a,b)=>a+b,0)!==body.playerCount)return null;
    return {id,name:String(body.league.name||id).slice(0,80),counts};
}
export {distributionForTH} from '../public/js/league-reference.js';
export async function fetchReference(fetcher=globalThis.fetch,now=Date.now()){
    const rates=await get('stats/league/hit-rates?mode=ranked&time%5Bafter%5D='+encodeURIComponent(new Date(now-35*DAY).toISOString())+'&time%5Bbefore%5D='+encodeURIComponent(new Date(now).toISOString()),fetcher);
    if(!Array.isArray(rates?.items))throw Error('Invalid season list');
    const season=[...new Set(rates.items.filter(r=>r.mode==='ranked').map(r=>String(r.seasonId)))].filter(s=>Number.isFinite(seasonTime(s))&&seasonTime(s)<=now-7*DAY).sort((a,b)=>Number(b)-Number(a))[0];
    if(!season)throw Error('No completed ranked reference');
    // Ranked tiers 1–35; Legend I is a separate competition (ID 36).
    const ids=Array.from({length:35},(_,i)=>105000001+i),tiers=[],missing=[];
    for(let i=0;i<ids.length;i+=5){
        const group=ids.slice(i,i+5);
        const results=await Promise.all(group.map(async id=>{try{return normalizeTier(await get('stats/league/tournaments/'+season+'/tiers/'+id,fetcher),season,id);}catch{return null;}}));
        results.forEach((r,j)=>r?tiers.push(r):missing.push(group[j]));
    }
    return {season,tiers,missing,complete:missing.length===0,fetchedAt:new Date(now).toISOString()};
}
async function cached(db,tag,source,loader,ttl=6*HOUR){
    const row=await db.prepare('SELECT data,fetched_at FROM player_archive WHERE tag=? AND source=?').bind(tag,source).first();
    const old=row?JSON.parse(row.data):null;
    if(old&&Date.now()-Date.parse(row.fetched_at)<(old.unavailable||old.complete===false||old.stale?HOUR:ttl))return old;
    let data;
    try{data=await loader();if(data.complete===false&&old?.complete)data={...old,stale:true};}
    catch(e){
        if(source==='clashspot-tier-distribution-v1'){
            const reason=/^ClashSpot: [a-zA-Z0-9 ]+$/.test(e?.message||'')?e.message:e?.name==='AbortError'?'ClashSpot: timeout':'ClashSpot: connection failed';
            console.error('League reference',reason);
            data=old?.complete?{...old,stale:true,reason}:{source:'clashspot',unavailable:true,reason};
        }else data=old?{...old,stale:true}:{unavailable:true};
    }
    await db.prepare('INSERT OR REPLACE INTO player_archive (tag,source,data,fetched_at) VALUES (?,?,?,?)').bind(tag,source,JSON.stringify(data),new Date().toISOString()).run();
    return data;
}
export async function leagueReference(env){
    if(isDemoPreview(env)){
        const counts=[1,2,4,7,11,17,20,17,10,6,3,1,1];
        return {demo:true,source:'demo',complete:true,fetchedAt:new Date().toISOString(),tiers:leagueNames.map((name,i)=>({id:105000001+i,name,counts:Object.fromEntries(Array.from({length:19},(_,j)=>[j+1,counts[i-21]||0]))}))};
    }
    // Explicit opt-in only after the provider's automated-use terms are clarified.
    if(env.CLASHSPOT_REFERENCE_ENABLED==='1')return cached(env.DB,'@ranked-reference','clashspot-tier-distribution-v1',()=>fetchClashSpotReference(),24*HOUR);
    return cached(env.DB,'@ranked-reference','clashking-tier-distribution-v1',()=>fetchReference(),12*HOUR);
}
export function normalizeRanked(items,tag,now=Date.now()){
    if(!Array.isArray(items))throw Error('Invalid ranked history');
    return [...new Map(items.filter(r=>r.tag===tag&&rankedTier(r.league?.id)&&Number.isFinite(seasonTime(String(r.seasonId)))&&seasonTime(String(r.seasonId))<=now-7*DAY&&Number.isInteger(r.townHallLevel)).map(r=>[String(r.seasonId),{season:String(r.seasonId),id:r.league.id,name:String(r.league.name||r.league.id).slice(0,80),th:r.townHallLevel,placement:validCount(r.placement)?r.placement:null}])).values()].sort((a,b)=>Number(a.season)-Number(b.season)).slice(-52);
}
export function normalizeClanEvents(items,tag){
    if(!Array.isArray(items))throw Error('Invalid clan history');
    return [...new Map(items.filter(r=>r.tag===tag&&['join','leave'].includes(r.type)&&typeof r.clan?.tag==='string'&&/^#[PYLQGRJCUV0289]{3,15}$/.test(r.clan.tag)&&Number.isFinite(Date.parse(r.time))).map(r=>[r.time+'|'+r.type+'|'+r.clan.tag,{date:new Date(r.time).toISOString(),type:r.type,tag:r.clan.tag,name:String(r.clan.name||r.clan.tag).slice(0,80)}])).values()].sort((a,b)=>a.date.localeCompare(b.date)||(a.type===b.type?0:a.type==='leave'?-1:1));
}
export async function playerLeagueContext(env,tag){
    if(isDemoPreview(env)){
        const row=await env.DB.prepare('SELECT town_hall FROM member_daily WHERE tag=? ORDER BY date DESC LIMIT 1').bind(tag).first();
        if(!row)return {demo:true,ranked:{items:[]},clans:{items:[]}};
        const now=Date.now(),th=row.town_hall,tier=Math.min(34,Math.max(22,th+14)),id=105000000+tier;
        const items=[-3,-2,-2,-1,-1,1,0,0].map((delta,i)=>({season:String(Math.floor((now-(8-i)*7*DAY)/1000)),id:id+delta,name:'Liga '+(tier+delta),th,placement:10-i}));
        const event=(type,tag,name,days)=>({type,tag,name,date:new Date(now-days*DAY).toISOString()});
        return {demo:true,current:{id,name:'Liga '+tier},ranked:{items},clans:{items:[event('join','#PYP','Demo North',340),event('leave','#PYP','Demo North',210),event('join','#QQQ','Demo West',205),event('leave','#QQQ','Demo West',8),event('join',env.CLAN_TAG,'Seeded Clan',7)]}};
    }
    const root='player/'+encodeURIComponent(tag)+'/';
    const [ranked,clans]=await Promise.all([
        cached(env.DB,tag,'ranked-history-v1',async()=>({items:normalizeRanked((await get(root+'ranked/history')).items,tag)})),
        cached(env.DB,tag,'clan-events-v1',async()=>{const r=await get(root+'join-leave?limit=500&time%5Bafter%5D='+encodeURIComponent(new Date(Date.now()-366*DAY).toISOString()));return {items:normalizeClanEvents(r.items,tag),truncated:r.items.length>=500};})
    ]);
    return {ranked,clans};
}
