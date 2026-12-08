/** Cloudflare Access authentication for shared activity settings.
 * Static asset Workers may not receive ctx.access, so validate the signed
 * assertion against a configured issuer, audience and explicit editor list.
 * Never trust the plain email header or a domain supplied by a token. */
import { isDemoPreview } from './preview.js';

const decoder = new TextDecoder();
const bytes = s => {
    if (typeof s !== 'string' || !/^[A-Za-z0-9_-]+$/.test(s)) throw new Error('Invalid JWT segment');
    return Uint8Array.from(atob(s.replace(/-/g,'+').replace(/_/g,'/').padEnd(Math.ceil(s.length/4)*4,'=')), c => c.charCodeAt(0));
};
const parse = s => JSON.parse(decoder.decode(bytes(s)));
const keySets = new Map();
const TTL = 5 * 60_000;

async function signingKey(issuer,kid,fetcher,now) {
    const cached = keySets.get(issuer);
    if (cached && cached.until > now) {
        const key = cached.keys.find(k => k.kid === kid);
        if (key) return key;
    }
    const response = await fetcher(issuer + '/cdn-cgi/access/certs', { redirect:'error', signal:AbortSignal.timeout(5000) });
    if (!response.ok) return null;
    const data = await response.json();
    if (!Array.isArray(data.keys)) return null;
    const keys = data.keys.filter(k => k.kty === 'RSA' && typeof k.kid === 'string' &&
        (!k.alg || k.alg === 'RS256') && (!k.use || k.use === 'sig'));
    keySets.set(issuer,{keys,until:now+TTL});
    return keys.find(k => k.kid === kid) ?? null;
}

export async function canEditActivity(req,env,ctx,{fetcher=fetch,now=Date.now()}={}) {
    // Demo only; this setting is never present in the production config.
    if (isDemoPreview(env)) return true;
    const issuer = String(env.ACTIVITY_ACCESS_TEAM_DOMAIN ?? '').trim().replace(/\/$/,'');
    const audience = String(env.ACTIVITY_ACCESS_AUD ?? '').trim();
    const editors = String(env.ACTIVITY_EDITOR_EMAILS ?? '').split(/[,\n]/).map(s=>s.trim().toLowerCase()).filter(Boolean);
    if (!/^https:\/\/[a-z0-9-]+\.cloudflareaccess\.com$/i.test(issuer) || !audience || !editors.length) return false;
    const token = req.headers.get('Cf-Access-Jwt-Assertion');
    if (!token || token.length > 16384) return false;
    try {
        const parts = token.split('.');
        if (parts.length !== 3) return false;
        const [h,p,s] = parts;
        const header = parse(h), payload = parse(p);
        if (header.alg !== 'RS256' || typeof header.kid !== 'string' || !header.kid ||
            payload.iss !== issuer ||
            !(Array.isArray(payload.aud) ? payload.aud.includes(audience) : payload.aud === audience) ||
            !Number.isFinite(payload.exp) || payload.exp <= now/1000 ||
            (payload.nbf !== undefined && (!Number.isFinite(payload.nbf) || payload.nbf > now/1000)) ||
            typeof payload.email !== 'string' || !editors.includes(payload.email.toLowerCase())) return false;
        const jwk = await signingKey(issuer,header.kid,fetcher,now);
        if (!jwk) return false;
        const key = await crypto.subtle.importKey('jwk',jwk,{name:'RSASSA-PKCS1-v1_5',hash:'SHA-256'},false,['verify']);
        return await crypto.subtle.verify('RSASSA-PKCS1-v1_5',key,bytes(s),new TextEncoder().encode(h+'.'+p));
    } catch { return false; }
}
