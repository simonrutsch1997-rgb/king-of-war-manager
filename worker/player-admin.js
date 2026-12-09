import {normalizeTag} from './coc.js';
import {isPrimaryAdmin,checkCsrf,readJson} from './auth.js';
const response=(body,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'private, no-store',Vary:'Cookie'}});
export async function handlePlayerAdmin(req,env,user,rawTag){
    if(!isPrimaryAdmin(user))return response({error:'Forbidden'},403);
    if(!['GET','PUT'].includes(req.method))return response({error:'Method not allowed'},405);
    let tag;try{tag=normalizeTag(decodeURIComponent(rawTag));}catch{}
    if(!tag)return response({error:'Invalid player tag.'},400);
    const db=env.DB;
    const current=await db.prepare('SELECT tag FROM member_daily WHERE date=(SELECT MAX(date) FROM member_daily) AND tag=?').bind(tag).first();
    if(!current)return response({error:'Only current clan members can be appointed.'},404);
    if(req.method==='GET')return response({admin:!!await db.prepare('SELECT tag FROM player_admins WHERE tag=?').bind(tag).first()});
    checkCsrf(req);
    const body=await readJson(req);
    if(typeof body.admin!=='boolean')return response({error:'Invalid administrator role.'},400);
    const at=new Date().toISOString();
    if(body.admin){
        await db.batch([
            db.prepare("INSERT INTO player_admin_audit(tag,action,at) SELECT tag,'grant',? FROM member_daily WHERE date=(SELECT MAX(date) FROM member_daily) AND tag=? AND NOT EXISTS(SELECT 1 FROM player_admins WHERE tag=?)").bind(at,tag,tag),
            db.prepare('INSERT OR IGNORE INTO player_admins(tag,granted_at) SELECT tag,? FROM member_daily WHERE date=(SELECT MAX(date) FROM member_daily) AND tag=?').bind(at,tag)
        ]);
    }else{
        await db.batch([
            db.prepare("INSERT INTO player_admin_audit(tag,action,at) SELECT tag,'revoke',? FROM player_admins WHERE tag=?").bind(at,tag),
            db.prepare('DELETE FROM player_admins WHERE tag=?').bind(tag)
        ]);
    }
    return response({admin:!!await db.prepare('SELECT tag FROM player_admins WHERE tag=?').bind(tag).first()});
}
