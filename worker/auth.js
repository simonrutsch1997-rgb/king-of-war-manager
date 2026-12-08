/** Shared administrator password. All protected API routes require a live
 * server-side session. The password itself is configured only as a Worker secret. */
import { ensureSchema } from './schema.js';
import { isDemoPreview } from './preview.js';

const COOKIE = '__Host-kow-session';
const TTL = 7 * 86400000;
const WINDOW = 15 * 60000;
const encode = new TextEncoder();
const hex = a => Array.from(new Uint8Array(a), b=>b.toString(16).padStart(2,'0')).join('');
const secret = env => isDemoPreview(env) ? 'KOW-Preview-Demo' : typeof env.SITE_PASSWORD === 'string' && env.SITE_PASSWORD.length >= 12 ? env.SITE_PASSWORD : null;
const guestSecret = env => {
    const p = isDemoPreview(env) ? 'KOW-Preview-Guest' : env.GUEST_PASSWORD;
    return typeof p === 'string' && p.length >= 12 && p !== secret(env) ? p : null;
};
const guest = {tag:'shared-guest',name:'Guest',role:'guest',shared:false};
const administrator = {tag:'shared-admin',name:'Admin',role:'leader',shared:true};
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
export async function readJson(req) {
    if((req.headers.get('Content-Type')||'').split(';')[0].trim().toLowerCase()!=='application/json')throw new HttpError(415,'Send JSON.');
    if(Number(req.headers.get('Content-Length'))>4096)throw new HttpError(413,'Request too large.');
    const reader=req.body?.getReader();let size=0;const chunks=[];
    if(reader)for(;;){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>4096){await reader.cancel();throw new HttpError(413,'Request too large.');}chunks.push(value);}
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
    if(!gp)return null;
    const g=await env.DB.prepare('SELECT expires FROM shared_sessions WHERE id_hash=? AND expires>?').bind(await mac(gp,'guest-session:'+t),now).first();
    return g?{...guest}:null;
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
export async function handleAuth(req,env,name,now=Date.now()) {
    try {
        if(!['me','login','logout','logout-all'].includes(name))return response({error:'Not found.'},404);
        if(req.method!==(name==='me'?'GET':'POST'))return response({error:'Method not allowed.'},405);
        await ensureSchema(env.DB);
        const pass=secret(env);
        if(name==='me')return response({user:await getSession(req,env,now),signIn:!!pass});
        checkCsrf(req);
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
            const user=adminMatch?administrator:guest;
            const key=adminMatch?pass:gp, prefix=adminMatch?'session:':'guest-session:';
            const old=token(req),fresh=hex(crypto.getRandomValues(new Uint8Array(32)));
            if(old)await clearSession(env,old);
            await env.DB.prepare('INSERT INTO shared_sessions (id_hash,expires) VALUES (?,?)').bind(await mac(key,prefix+fresh),now+TTL).run();
            return response({user,signIn:true},200,cookie(fresh,TTL/1000));
        }
        if(name==='logout-all'){
            const user=await getSession(req,env,now);
            if(!user)throw new HttpError(401,'Sign in first.');
            if(!user.shared)throw new HttpError(403,'Read-only access.');
            await env.DB.prepare('DELETE FROM shared_sessions').run();
        }else if(pass&&token(req))await clearSession(env,token(req));
        return response({user:null},200,cookie('',0));
    } catch(e) {
        if(e instanceof HttpError)return response({error:e.message},e.status);
        console.error('authentication failed',e?.name);
        return response({error:'Something went wrong.'},500);
    }
}
async function clearSession(env,t){
    const gp=guestSecret(env);
    const ids=[await mac(secret(env),'session:'+t)];
    if(gp)ids.push(await mac(gp,'guest-session:'+t));
    await env.DB.batch(ids.map(id=>env.DB.prepare('DELETE FROM shared_sessions WHERE id_hash=?').bind(id)));
}
export async function cleanupAuth(db,now=Date.now()){
    await db.batch([db.prepare('DELETE FROM shared_sessions WHERE expires<=?').bind(now),
        db.prepare('DELETE FROM auth_limits WHERE win<?').bind(Math.floor(now/WINDOW)-1)]);
}
