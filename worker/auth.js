/** Shared administrator password. All protected API routes require a live
 * server-side session. The password itself is configured only as a Worker secret. */
import { ensureSchema } from './schema.js';
import { isDemoPreview, ensurePreviewDemo, isSnapshotPreview } from './preview.js';
import { CocApi, encodeTag, normalizeTag } from './coc.js';
import {parseVillage,VillageError,VILLAGE_LIMIT} from './village.js';
import {demoVillageData} from './village-score.js';

const COOKIE = '__Host-kow-session';
const TTL = 7 * 86400000;
const LOG_TTL=90*86400000;
const WINDOW = 15 * 60000;
const encode = new TextEncoder();
const hex = a => Array.from(new Uint8Array(a), b=>b.toString(16).padStart(2,'0')).join('');
const secret = env => isDemoPreview(env) ? 'admin' : typeof env.SITE_PASSWORD === 'string' && env.SITE_PASSWORD.length >= 12 ? env.SITE_PASSWORD : null;
const guestSecret = env => {
    if (isDemoPreview(env)) return 'gast';
    const p = env.GUEST_PASSWORD;
    return typeof p === 'string' && p.length >= 12 && p !== secret(env) ? p : null;
};
const guest = {tag:'shared-guest',name:'Guest',role:'guest',shared:false};
const administrator = {tag:'shared-admin',name:'Admin',role:'leader',shared:true};
export const isPrimaryAdmin=user=>user?.shared===true&&user.tag==='shared-admin';
export const canSeeSignins=user=>user?.shared===true;
async function memberUser(db,tag,name,expires){
    const admin=await db.prepare('SELECT tag FROM player_admins WHERE tag=?').bind(tag).first();
    return {tag,name,role:admin?'leader':'member',shared:!!admin,expiresAt:new Date(expires).toISOString()};
}
const cookie = (value,age) => COOKIE+'='+value+'; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age='+age;
const token = req => {
    const value = (req.headers.get('Cookie') || '').split(';').map(x=>x.trim()).find(x=>x.startsWith(COOKIE+'='))?.slice(COOKIE.length+1);
    return /^[a-f0-9]{64}$/.test(value || '') ? value : null;
};
async function mac(key, value) {
    const k=await crypto.subtle.importKey('raw',encode.encode(key),{name:'HMAC',hash:'SHA-256'},false,['sign']);
    return hex(await crypto.subtle.sign('HMAC',k,encode.encode(value)));
}
async function matches(a,b) {
    // Compares fixed-size hashes in constant work, without a password length shortcut.
    const [x,y]=await Promise.all([mac(a,'kow-password-v1'),mac(b,'kow-password-v1')]);
    let diff=0; for(let i=0;i<x.length;i++)diff|=x.charCodeAt(i)^y.charCodeAt(i);
    return diff===0;
}
export class HttpError extends Error {
    constructor(status,message){super(message);this.status=status;}
}
export function checkCsrf(req) {
    if(req.method==='GET'||req.method==='HEAD')return;
    if(req.headers.get('Origin')!==new URL(req.url).origin)throw new HttpError(403,'Request blocked (cross-site).');
    if(req.headers.get('X-Requested-With')!=='fetch')throw new HttpError(403,'Request blocked (missing header).');
}
export async function readJson(req,limit=4096) {
    if((req.headers.get('Content-Type')||'').split(';')[0].trim().toLowerCase()!=='application/json')throw new HttpError(415,'Send JSON.');
    if(Number(req.headers.get('Content-Length'))>limit)throw new HttpError(413,'Request too large.');
    const reader=req.body?.getReader();let size=0;const chunks=[];
    if(reader)for(;;){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>limit){await reader.cancel();throw new HttpError(413,'Request too large.');}chunks.push(value);}
    const bytes=new Uint8Array(size);let offset=0;for(const c of chunks){bytes.set(c,offset);offset+=c.byteLength;}
    try {const body=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes));if(!body||typeof body!=='object'||Array.isArray(body))throw Error();return body;}
    catch{throw new HttpError(400,'Request body must be JSON.');}
}
async function reserve(db,scope,key,limit,now) {
    const result=await db.prepare(`INSERT INTO auth_limits (scope,key,win,sub,n) VALUES (?,?,?,'',1)
        ON CONFLICT(scope,key,win,sub) DO UPDATE SET n=n+1 WHERE n < ?`).bind(scope,key,Math.floor(now/WINDOW),limit).run();
    if(result.meta?.changes!==1)throw new HttpError(429,'Too many attempts. Try again in 15 minutes.');
}
export async function getSession(req,env,now=Date.now()) {
    const pass=secret(env),t=token(req);
    if(!pass||!t)return null;
    const id=await mac(pass,'session:'+t);
    const row=await env.DB.prepare('SELECT expires FROM shared_sessions WHERE id_hash=? AND expires>?').bind(id,now).first();
    if(row)return {...administrator};
    const gp=guestSecret(env);
    if(gp){
        const g=await env.DB.prepare('SELECT expires FROM shared_sessions WHERE id_hash=? AND expires>?').bind(await mac(gp,'guest-session:'+t),now).first();
        if(g)return {...guest,expiresAt:new Date(g.expires).toISOString()};
    }
    const memberId=await mac(pass,'member-session:'+t);
    const m=await env.DB.prepare('SELECT tag,name,expires,verified_at FROM member_sessions WHERE id_hash=? AND expires>?').bind(memberId,now).first();
    if(!m)return null;
    // The login checked the live API. Recheck against every newer collected roster.
    // An older roster may not yet include someone who has just joined.
    const latest=await env.DB.prepare('SELECT date,updated_at FROM clan_daily ORDER BY date DESC LIMIT 1').first();
    if(latest && latest.updated_at>=m.verified_at){
        const current=await env.DB.prepare('SELECT name FROM member_daily WHERE date=? AND tag=?').bind(latest.date,m.tag).first();
        if(!current){
            await env.DB.batch([
                env.DB.prepare("INSERT INTO player_admin_audit(tag,action,at) SELECT tag,'clan-exit',? FROM player_admins WHERE tag=?").bind(new Date(now).toISOString(),m.tag),
                env.DB.prepare('DELETE FROM player_admins WHERE tag=?').bind(m.tag),
                env.DB.prepare('DELETE FROM member_sessions WHERE tag=?').bind(m.tag)
            ]);
            return null;
        }
        return memberUser(env.DB,m.tag,current.name||m.name,m.expires);
    }
    return memberUser(env.DB,m.tag,m.name,m.expires);
}
export async function requireRole(req,env,roles) {
    checkCsrf(req);
    const user=await getSession(req,env);
    if(!user)throw new HttpError(401,'Sign in first.');
    if(!roles.includes(user.role))throw new HttpError(403,'Read-only access.');
    return user;
}
function response(data,status=200,sessionCookie) {
    const headers={'Cache-Control':'private, no-store',Vary:'Cookie'};
    if(sessionCookie)headers['Set-Cookie']=sessionCookie;
    if(status===429)headers['Retry-After']='900';
    return Response.json(data,{status,headers});
}
function loginEvent(db,user,now){
    return db.prepare('INSERT INTO login_events (tag,name,access,at) VALUES (?,?,?,?)').bind(user.tag,user.name,user.tag==='shared-admin'?'admin-password':user.tag==='shared-guest'?'guest-password':user.shared?'player-admin-token':'member-token',now);
}
export async function handleAuth(req,env,name,now=Date.now()) {
    try {
        if(!['me','demo-village','login','member-login','logout','logout-all','login-history'].includes(name))return response({error:'Not found.'},404);
        if(req.method!==(['me','login-history'].includes(name)?'GET':'POST'))return response({error:'Method not allowed.'},405);
        await ensureSchema(env.DB);
        const pass=secret(env);
        if(name==='me'){
            let demoTag,demoVillage;
            if(isDemoPreview(env)&&!isSnapshotPreview(env)){
                await ensurePreviewDemo(env);
                const demo=await env.DB.prepare('SELECT tag,town_hall FROM member_daily WHERE date=(SELECT MAX(date) FROM member_daily) ORDER BY tag LIMIT 1').first();
                demoTag=demo?.tag;
                if(demoTag)demoVillage=demoVillageData(demoTag,demo.town_hall);
            }
            return response({user:await getSession(req,env,now),signIn:!!pass,demoProtected:isSnapshotPreview(env),...(demoTag?{demoTag,demoVillage}:{})});
        }
        if(name==='login-history'){
            const user=await getSession(req,env,now);
            if(!user)throw new HttpError(401,'Sign in first.');
            if(!canSeeSignins(user))throw new HttpError(403,'Read-only access.');
            const rows=await env.DB.prepare('SELECT tag,name,access,at FROM login_events WHERE at>=? ORDER BY at DESC,id DESC LIMIT 200').bind(now-LOG_TTL).all();
            return response({events:rows.results||[]});
        }
        checkCsrf(req);
        if(name==='demo-village'){
            if(!isSnapshotPreview(env))throw new HttpError(404,'Not found.');
            const body=await readJson(req);
            await reserve(env.DB,'demo-village-ip',await mac(pass,'ip:'+(req.headers.get('CF-Connecting-IP')||'unknown')),8,now);
            if(typeof body.password!=='string'||body.password.length>512||!body.password||!await matches('demo',body.password))throw new HttpError(401,'Incorrect password.');
            const row=await env.DB.prepare('SELECT tag,town_hall FROM member_daily WHERE date=(SELECT MAX(date) FROM member_daily) ORDER BY tag LIMIT 1').first();
            if(!row)throw new HttpError(404,'No player available.');
            return response({demoTag:row.tag});
        }
        if(name==='login'){
            if(!pass)throw new HttpError(503,'Sign-in is not configured.');
            const body=await readJson(req);
            if(typeof body.password!=='string'||!body.password||body.password.length>512)throw new HttpError(400,'Enter the password.');
            const ip=req.headers.get('CF-Connecting-IP')||'unknown';
            await reserve(env.DB,'shared-login-ip',await mac(pass,'ip:'+ip),8,now);
            await reserve(env.DB,'shared-login-global','global',80,now);
            const gp=guestSecret(env);
            const [adminMatch,guestMatch]=await Promise.all([matches(pass,body.password),gp?matches(gp,body.password):false]);
            if(!adminMatch&&!guestMatch)throw new HttpError(401,'Incorrect password.');
            const old=token(req),fresh=hex(crypto.getRandomValues(new Uint8Array(32)));
            if(old)await clearSession(env,old);
            const user=adminMatch?administrator:{...guest,expiresAt:new Date(now+TTL).toISOString()};
            await env.DB.batch([env.DB.prepare('INSERT INTO shared_sessions (id_hash,expires) VALUES (?,?)').bind(await mac(adminMatch?pass:gp,(adminMatch?'session:':'guest-session:')+fresh),now+TTL),loginEvent(env.DB,user,now)]);
            return response({user,signIn:true},200,cookie(fresh,TTL/1000));
        }
        if(name==='member-login'){
            if(!pass)throw new HttpError(503,'Sign-in is not configured.');
            const ip=req.headers.get('CF-Connecting-IP')||'unknown';
            await reserve(env.DB,'member-login-ip',await mac(pass,'ip:'+ip),12,now);
            await reserve(env.DB,'member-login-global','global',200,now);
            const body=await readJson(req,VILLAGE_LIMIT);
            if(typeof body.playerToken!=='string'||!body.playerToken.trim()||body.playerToken.length>128)throw new HttpError(400,'Enter your player API token.');
            const village=body.village==null?null:parseVillage(body.village,now);
            const tag=body.tag==null||body.tag===''?village?.tag:normalizeTag(body.tag);
            if(!tag)throw new HttpError(400,'Enter a valid player tag.');
            if(isSnapshotPreview(env)&&village)throw new HttpError(400,'Village upload unavailable in snapshot preview.');
            if(village&&village.tag!==tag)throw new HttpError(400,'Player tag and village export do not match.');
            let player;
            if(isDemoPreview(env)){
                await ensurePreviewDemo(env);
                if(body.playerToken.trim()!==(isSnapshotPreview(env)?'demo':'KOW-Preview-Member'))throw new HttpError(401,'Invalid player API token.');
                const m=await env.DB.prepare('SELECT data FROM member_daily WHERE date=(SELECT MAX(date) FROM member_daily) AND tag=?').bind(tag).first();
                if(m)player=JSON.parse(m.data);
            }else{
                try{
                    const api=new CocApi(env);
                    // Token verification establishes ownership; never trust a tag in uploaded JSON alone.
                    if(await api.verifyPlayerToken(tag,body.playerToken.trim())!=='ok')throw new HttpError(401,'Invalid player API token.');
                    player=await api.get('/players/'+encodeTag(tag));
                    if(player?.tag!==tag||player?.clan?.tag!==env.CLAN_TAG)player=null;
                }catch(e){if(e instanceof HttpError)throw e;throw new HttpError(503,'Player verification unavailable. Try again later.');}
            }
            if(!player)throw new HttpError(403,'Only current clan members can sign in.');
            const fresh=hex(crypto.getRandomValues(new Uint8Array(32))),verifiedAt=new Date(now).toISOString();
            const old=token(req);
            if(old)await clearSession(env,old);
            // One timestamp = one snapshot. Repeated login with the same export does not duplicate it.
            const user=await memberUser(env.DB,tag,player.name||tag,now+TTL);
            await env.DB.batch([
                ...(village?[env.DB.prepare('INSERT OR IGNORE INTO village_snapshots (tag,exported_at,imported_at,th,data,summary) VALUES (?,?,?,?,?,?)')
                    .bind(tag,village.exportedAt,verifiedAt,player.townHallLevel??null,JSON.stringify(village.data),JSON.stringify(village.summary))]:[]),
                env.DB.prepare('INSERT INTO member_sessions (id_hash,tag,name,expires,verified_at) VALUES (?,?,?,?,?)')
                    .bind(await mac(pass,'member-session:'+fresh),tag,player.name||tag,now+TTL,verifiedAt),env.DB.prepare('INSERT OR IGNORE INTO member_first_signin(tag,at) VALUES (?,?)').bind(tag,now),loginEvent(env.DB,user,now)
            ]);
            return response({user,signIn:true},200,cookie(fresh,TTL/1000));
        }
        if(name==='logout-all'){
            const user=await getSession(req,env,now);
            if(!user)throw new HttpError(401,'Sign in first.');
            if(!isPrimaryAdmin(user))throw new HttpError(403,'Read-only access.');
            await env.DB.batch([env.DB.prepare('DELETE FROM shared_sessions'),env.DB.prepare('DELETE FROM member_sessions')]);
        }else if(pass&&token(req))await clearSession(env,token(req));
        return response({user:null},200,cookie('',0));
    } catch(e) {
        if(e instanceof HttpError||e instanceof VillageError)return response({error:e.message},e.status);
        console.error('authentication failed',e?.name);
        return response({error:'Something went wrong.'},500);
    }
}
async function clearSession(env,t){
    const pass=secret(env);
    const gp=guestSecret(env);
    await env.DB.batch([
        env.DB.prepare('DELETE FROM shared_sessions WHERE id_hash=?').bind(await mac(pass,'session:'+t)),
        ...(gp?[env.DB.prepare('DELETE FROM shared_sessions WHERE id_hash=?').bind(await mac(gp,'guest-session:'+t))]:[]),
        env.DB.prepare('DELETE FROM member_sessions WHERE id_hash=?').bind(await mac(pass,'member-session:'+t))
    ]);
}
export async function cleanupAuth(db,now=Date.now()){
    await db.batch([db.prepare('DELETE FROM shared_sessions WHERE expires<=?').bind(now),
        db.prepare('DELETE FROM member_sessions WHERE expires<=?').bind(now),
        db.prepare('DELETE FROM login_events WHERE at<?').bind(now-LOG_TTL),
        db.prepare('DELETE FROM auth_limits WHERE win<?').bind(Math.floor(now/WINDOW)-1)]);
}
