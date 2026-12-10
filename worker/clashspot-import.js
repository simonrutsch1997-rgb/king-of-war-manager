import {isPrimaryAdmin,checkCsrf} from './auth.js';
import {parseClashSpot} from './clashspot-reference.js';
const SOURCE='clashspot-manual-v1',PREFIX='@ranked-reference:',MAX=2_000_000,DAY=86400000;
const json=(body,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'private, no-store',Vary:'Cookie'}});
export async function readImportedReference(db,now=Date.now()){
    const row=await db.prepare('SELECT data,fetched_at FROM player_archive WHERE source=? ORDER BY fetched_at DESC LIMIT 1').bind(SOURCE).first();
    if(!row)return null;
    const r=JSON.parse(row.data);
    return {...r,stale:now-Date.parse(r.importedAt)>7*DAY};
}
async function status(db,now){
    const r=await readImportedReference(db,now);
    const history=await db.prepare('SELECT fetched_at,json_extract(data,\'$.total\') AS total FROM player_archive WHERE source=? ORDER BY fetched_at DESC LIMIT 30').bind(SOURCE).all();
    return {current:r?{importedAt:r.importedAt,total:r.total,activeTotal:r.activeTotal,tiers:r.tiers.length,stale:r.stale,minorDiscrepancies:r.minorDiscrepancies}:null,history:history.results||[]};
}
async function readHtml(req){
    if(Number(req.headers.get('Content-Length'))>MAX)throw new Error('File too large');
    const reader=req.body?.getReader(),decoder=new TextDecoder('utf-8',{fatal:true});
    let size=0,html='';
    if(reader)for(;;){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>MAX){await reader.cancel();throw new Error('File too large');}html+=decoder.decode(value,{stream:true});}
    return html+decoder.decode();
}
export async function handleClashSpotImport(req,env,user,now=Date.now()){
    if(!isPrimaryAdmin(user))return json({error:'Primary administrator required'},403);
    if(req.method==='GET')return json(await status(env.DB,now));
    if(req.method!=='POST')return json({error:'Method not allowed'},405);
    checkCsrf(req);
    if((req.headers.get('Content-Type')||'').split(';')[0].trim().toLowerCase()!=='text/plain')return json({error:'Upload HTML as plain text'},415);
    let r;
    try{r=parseClashSpot(await readHtml(req),now);}
    catch(e){const reason=e?.message==='File too large'?'File too large':/^ClashSpot: [a-zA-Z0-9 ]+$/.test(e?.message||'')?e.message:'Invalid HTML or UTF-8';return json({error:reason},reason==='File too large'?413:400);}
    const importedAt=new Date(now).toISOString();
    delete r.fetchedAt;
    r={...r,importedAt,manual:true};
    // One atomic row per UTC import day. The newest row is the current reference.
    // Keep only parsed aggregate data; never store the uploaded HTML.
    await env.DB.prepare('INSERT INTO player_archive (tag,source,data,fetched_at) VALUES (?,?,?,?) ON CONFLICT(tag,source) DO UPDATE SET data=excluded.data,fetched_at=excluded.fetched_at WHERE excluded.fetched_at>=player_archive.fetched_at').bind(PREFIX+importedAt.slice(0,10),SOURCE,JSON.stringify(r),importedAt).run();
    return json(await status(env.DB,now));
}
