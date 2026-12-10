import {recordedCombat} from '../public/js/clan-benchmark.js';
import {archiveEvidence} from './player-history.js';

const PATH='/api/diagnostics/combat';
const decode=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0));
const json=(body,status=200)=>new Response(JSON.stringify(body),{status,headers:{'Content-Type':'application/json','Cache-Control':'private, no-store'}});
export async function handleDiagnostics(req,env,now=Date.now()){
    // Disabled until the owner explicitly installs a public verification key.
    if(!env.DIAGNOSTICS_PUBLIC_KEY)return json({error:'Not found'},404);
    const url=new URL(req.url);
    if(req.method!=='GET'||url.pathname!==PATH||url.search)return json({error:'Not found'},404);
    const timestamp=req.headers.get('X-Diagnostics-Time')||'';
    const signature=req.headers.get('X-Diagnostics-Signature')||'';
    if(!/^\d{13}$/.test(timestamp)||Math.abs(now-Number(timestamp))>60000||signature.length>100)return json({error:'Unauthorized'},401);
    try{
        const key=await crypto.subtle.importKey('spki',decode(env.DIAGNOSTICS_PUBLIC_KEY),{name:'Ed25519'},false,['verify']);
        const message=new TextEncoder().encode(['GET',url.origin,PATH,timestamp].join('\n'));
        if(!await crypto.subtle.verify('Ed25519',key,decode(signature),message))return json({error:'Unauthorized'},401);
    }catch{return json({error:'Unauthorized'},401);}
    try{
        const db=env.DB;
        // Fixed SELECT statements only. No user-supplied SQL or access to auth tables.
        const [wars,archive,counts]=await Promise.all([
            db.prepare("SELECT kind, data FROM wars WHERE state='warEnded' ORDER BY end_time").all(),
            archiveEvidence(env),
            db.prepare('SELECT kind,state,COUNT(*) AS count,MIN(end_time) AS oldest,MAX(end_time) AS newest FROM wars WHERE ours=1 GROUP BY kind,state').all()
        ]);
        const snapshots=wars.results.map(r=>({...JSON.parse(r.data),kind:r.kind}));
        const tag=env.CLAN_TAG;
        const metrics=kind=>({snapshots:recordedCombat(snapshots,tag,kind,[],now),combined:recordedCombat(snapshots,tag,kind,archive,now)});
        return json({checkedAt:new Date(now).toISOString(),clan:tag,warCounts:counts.results,archiveAppearances:archive.filter(w=>w.clan===tag).length,cw:metrics('cw'),cwl:metrics('cwl')});
    }catch{return json({error:'Diagnostics unavailable'},503);}
}
