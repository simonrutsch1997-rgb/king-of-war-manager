import {isDemoPreview} from './preview.js';
import {isPrimaryAdmin,checkCsrf} from './auth.js';
import {tryLease} from './store.js';
import {fetchClashSpotReference} from './clashspot-reference.js';
const json=(body,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'private, no-store',Vary:'Cookie'}});
/** Manual connectivity check, not a feed. Preview only, one attempt per 24h,
 * including failures. Do not release the lease early or store the raw data. */
export async function handleClashSpotProbe(req,env,user,{fetcher=globalThis.fetch,lease=tryLease,now=Date.now()}={}){
    if(!isDemoPreview(env))return json({error:'Not found'},404);
    if(!isPrimaryAdmin(user))return json({error:'Primary administrator required'},403);
    if(req.method!=='POST')return json({error:'Method not allowed'},405);
    checkCsrf(req);
    if(!await lease(env.DB,'clashspot-manual-probe-v1',86400000,now))return json({error:'One test per 24 hours; no new request was made.'},429);
    try{
        const r=await fetchClashSpotReference(fetcher,now);
        return json({ok:true,source:r.source,checkedAt:r.fetchedAt,tiers:r.tiers.length,townHallLevels:Object.keys(r.tiers[0].counts).length,activeTotal:r.activeTotal,rankedTotal:r.total,minorDiscrepancies:r.minorDiscrepancies});
    }catch(e){
        const reason=/^ClashSpot: [a-zA-Z0-9 ]+$/.test(e?.message||'')?e.message:e?.name==='AbortError'?'ClashSpot: timeout':'ClashSpot: connection failed';
        return json({ok:false,checkedAt:new Date(now).toISOString(),reason},502);
    }
}
