import {handleMemberNotifications} from './member-notifications.js';
import {handleNotifications} from './notifications.js';
import {matchupProfiles,refreshMatchupOpponents} from './matchup-profiles.js';
import {isolatePreview} from './preview-isolation.js';
import {handleDiagnostics} from './diagnostics.js';
import {handleClanBenchmark} from './clan-benchmark.js';
import {handleActivityMonitor,saveMonitorSnapshot} from './activity-monitor.js';
import {memberActivity} from './member-activity.js';
import { overviewEvidence } from './overview.js';
import { getRaidParticipation } from './raid-participation.js';
/**
 * CoC Stats Worker
 * - Serves the static dashboard from ./public (via the ASSETS binding)
 * - Serves JSON from D1 under /api/*
 * - Collects fresh data from the Clash of Clans API on the hourly cron
 */
import { collect, warDeadlineSoon, halfHourWarDue, refreshMembers, raidRefreshDue, refreshRaids } from './collect.js';
import { ensureSchema } from './schema.js';
import { isDemoPreview, ensurePreviewDemo, previewScenario, previewClanTag, isSnapshotPreview } from './preview.js';
import { handleCwlPlan } from './cwl-plans.js';
import { handleMemberValue } from './member-value.js';
import { handleActivityRules } from './activity.js';
import { setMeta, tryLease } from './store.js';
import * as api from './api.js';
import * as plans from './plans.js';
import { normalizeTag } from './coc.js';
import { scoutClan, scoutPlayers, liveOpponent } from './scouting.js';
import {leagueReference,playerLeagueContext} from './league-context.js';
import {handleClashSpotImport} from './clashspot-import.js';
import { playerHistory, archiveEvidence, personalCombatEvidence, refreshRosterArchive, opponentPerformance, opponentPerformanceBatch } from './player-history.js';
import {importVillage} from './village-import.js';
import { villageHistory, memberSignins, villageScores } from './village.js';
import { MAX_REFERENCE_TH } from './offense.js';
import { refreshGames, getClanGames, saveGameRewardTiers } from './games.js';
import {handlePlayerAdmin} from './player-admin.js';
import { requireRole, getSession, handleAuth, cleanupAuth, checkCsrf, readJson, canSeeSignins } from './auth.js';

/** Protected data: never stored in browser or intermediary caches. */
const PUBLIC_CACHE = 'private, no-store';
const EDGE_TTL = 3600;
/** Anything that depends on who is signed in. */
const PRIVATE_HEADERS = { 'Cache-Control': 'private, no-store', Vary: 'Cookie' };

const MEMBER_ROLES = ['leader', 'coLeader', 'admin', 'member', 'guest'];
const EDITOR_ROLES = ['leader', 'coLeader'];

const bodyText = (body) => body instanceof api.RawJson ? body.text : JSON.stringify(body);

const json = (body, status = 200, headers = { 'Cache-Control': 'no-store' }) => new Response(bodyText(body), {
    status,
    headers: { 'Content-Type': 'application/json', ...headers }
});
const privateJson = (body, status = 200) => json(body, status, PRIVATE_HEADERS);

/**
 * Added to every /api response (static files get theirs from public/_headers).
 * JSON is never meant to be rendered or framed.
 */
const API_SECURITY_HEADERS = {
    'Content-Security-Policy': "default-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
    'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=(), usb=()',
    'Cross-Origin-Opener-Policy': 'same-origin',
    'Cross-Origin-Resource-Policy': 'same-origin',
    'Strict-Transport-Security': 'max-age=31536000'
};

function withSecurityHeaders(res) {
    const out = new Response(res.body, res);
    for (const [k, v] of Object.entries(API_SECURITY_HEADERS)) {
        if (k === 'Referrer-Policy' && out.headers.has(k)) continue;
        out.headers.set(k, v);
    }
    return out;
}

/** Errors whose message is meant for the user (validation, 401/403 from requireRole, 409, ...). */
const isClientError = (e) => Number.isInteger(e?.status) && e.status >= 400 && e.status < 600;

class BadRequest extends Error {
    constructor(message) { super(message); this.status = 400; }
}

/** decodeURIComponent for a path segment; a malformed escape is the client's mistake (400), not ours. */
function decodeParam(s) {
    try { return decodeURIComponent(s); }
    catch { throw new BadRequest('Malformed URL.'); }
}

/**
 * A roster date to serve: a real calendar date from 2012 (Clash of Clans' launch)
 * to today, else '' (the latest roster). Keeps junk dates out of D1 and the cache.
 */
function rosterDate(s) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return '';
    const t = Date.parse(`${s}T00:00:00Z`);
    if (Number.isNaN(t) || new Date(t).toISOString().slice(0, 10) !== s) return '';
    return s >= '2012-08-02' && t <= Date.now() ? s : '';
}

/**
 * Public, cookie-independent GET routes: path -> { key, load }. `key` lists
 * the only inputs the response depends on (the edge cache key).
 */
function publicRoute(path, url, db, scenario=null,clanTag=null) {
    const q = (k) => url.searchParams.get(k) || '';
    switch (path) {
        case 'clan': return { key: '', load: () => api.getClan(db) };
        case 'members': { const d = rosterDate(q('date')); return { key: `date=${d}`, load: () => api.getMembers(db, d) }; }
        case 'members/trends': return { key: '', load: () => api.getRosterTrends(db) };
        case 'members/dates': return { key: '', load: () => api.getMemberDates(db) };
        case 'wars': return { key: '', load: () => api.getWars(db,new Date(),scenario) };
        case 'raids': return { key: '', load: () => api.getRaids(db) };
        case 'raid-participation': return { key: '', load: () => getRaidParticipation(db) };
        case 'matchup-profiles': return { key: '', load: () => matchupProfiles(db) };
        case 'overview-evidence': return { key: '', load: () => overviewEvidence(db) };
        case 'cwl': return { key: '', load: () => api.getCwl(db,scenario,clanTag) };
        case 'history': return { key: '', load: () => api.getHistory(db) };
        case 'clan-games': return { key: '', load: () => getClanGames(db) };
        case 'donations': return { key: `from=${api.donationsSince(q('from'))}`, load: () => api.getDonations(db, q('from')) };
    }
    if (path.startsWith('players/')) {
        // Only well-formed tags reach D1 and the edge cache (random strings would each get an entry).
        const tag = normalizeTag(decodeParam(path.slice('players/'.length)));
        if (!tag) throw new BadRequest('That isn\'t a valid player tag.');
        return { key: `tag=${encodeURIComponent(tag)}`, load: () => api.getPlayer(db, tag) };
    }
    return null;
}

/**
 * Serves a public route through the Workers cache (caches.default), keyed by
 * the route, its inputs and the data version (bumped at the end of every
 * collection), so repeat page loads don't touch D1 until new data lands. The
 * key never includes cookies: these responses are the same for everyone.
 */
async function cachedPublic(url, path, route, version, ctx) {
    const cache = typeof caches !== 'undefined' ? caches.default : null;
    const key = new Request(`${url.origin}/__edge/private-v2/api/${path}?${route.key}&v=${encodeURIComponent(version)}`);
    if (cache) {
        const hit = await cache.match(key).catch(() => null);
        if (hit) {
            return new Response(hit.body, { status: 200, headers: { 'Content-Type': 'application/json', 'Cache-Control': PUBLIC_CACHE, 'X-Edge-Cache': 'HIT' } });
        }
    }
    const text = bodyText(await route.load());
    if (cache) {
        const copy = new Response(text, { headers: { 'Content-Type': 'application/json', 'Cache-Control': `public, max-age=${EDGE_TTL}` } });
        ctx.waitUntil(cache.put(key, copy).catch(e => console.error('cache put', e?.message)));
    }
    return new Response(text, { headers: { 'Content-Type': 'application/json', 'Cache-Control': PUBLIC_CACHE, ...(cache ? { 'X-Edge-Cache': 'MISS' } : {}) } });
}

async function handleApi(req, env, url, ctx, meta, user) {
    const db = env.DB;
    const path = url.pathname.replace(/^\/api\/?/, '');

    // (Accounts, /api/auth/*, are routed in fetch() before this.)
    if (path === 'war-plans' || path.startsWith('war-plans/')) return handlePlans(req, env, path);
    if (path === 'blacklist' || path.startsWith('blacklist/')) return privateJson({ error: 'not found' }, 404);
    if (req.method !== 'GET') return json({ error: 'method not allowed' }, 405);

    if (path.startsWith('scouting/live-opponent/')) {
        if (!user.shared && (!user.tag || user.role==='guest')) return privateJson({error:'Forbidden'},403);
        const tag=normalizeTag(decodeParam(path.slice('scouting/live-opponent/'.length)));
        const warId=url.searchParams.get('war');
        if(!tag||!warId||warId.length>200)throw new BadRequest('Invalid opponent or war.');
        try {
            const profile=await liveOpponent(env,warId,tag);
            return profile?privateJson(profile):privateJson({error:'Opponent unavailable.'},404);
        } catch {return privateJson({error:'Live profile unavailable.'},502);}
    }
    if (path.startsWith('scouting/clans/')) {
        const tag = normalizeTag(decodeParam(path.slice('scouting/clans/'.length)));
        if (!tag) throw new BadRequest('Invalid clan tag.');
        const clan = await scoutClan(env, tag);
        return clan ? privateJson(clan) : privateJson({error:'Clan unavailable.'},404);
    }
    if(path==='personal-combat-evidence'){
        if(user.role==='guest'||!user.tag?.startsWith('#'))return privateJson({error:'Forbidden'},403);
        return privateJson(await personalCombatEvidence(db,user.tag));
    }
    if(path==='scouting/archive-evidence')return privateJson(await archiveEvidence(env));
    if (path === 'village-scores') return user.shared ? privateJson(await villageScores(db)) : privateJson({error:'Forbidden'},403);
    if (path === 'member-activity-evidence') return privateJson(await memberActivity(db));
    if (path === 'member-signins') return privateJson(await memberSignins(db));
    if (path.startsWith('village-history/')) {
        const tag=normalizeTag(decodeParam(path.slice('village-history/'.length)));
        if(!tag)throw new BadRequest('Invalid player tag.');
        if (!user.shared && user.tag !== tag) return privateJson({error:'Forbidden'},403);
        return privateJson(await villageHistory(db,tag));
    }
    if(path==='scouting/league-reference')return privateJson(await leagueReference(env));
    if(path.startsWith('scouting/player-context/')){
        const tag=normalizeTag(decodeParam(path.slice('scouting/player-context/'.length)));
        if(!tag)return privateJson({error:'Invalid player tag'},400);
        return privateJson(await playerLeagueContext(env,tag));
    }
    if (path.startsWith('scouting/player-history/')) {
        const tag=normalizeTag(decodeParam(path.slice('scouting/player-history/'.length)));
        if(!tag)throw new BadRequest('Invalid player tag.');
        return privateJson(await playerHistory(env,tag));
    }
    if(path==='scouting/opponent-performance'){
        const tags=(url.searchParams.get('tags')||'').split(',').map(normalizeTag);
        if(tags.length>2||tags.some(t=>!t)||new Set(tags).size!==tags.length)throw new BadRequest('Provide 1–2 unique player tags.');
        const row=await db.prepare("SELECT data FROM wars WHERE id=? AND ours=1").bind(url.searchParams.get('war')||'').first();
        const war=row?JSON.parse(row.data):null;
        const own=normalizeTag(previewClanTag(env));
        const opponent=war?.clan?.tag===own?war.opponent:war?.opponent?.tag===own?war.clan:null;
        if(!opponent||!tags.every(t=>opponent.members?.some(m=>m.tag===t)))return privateJson({error:'Not in opponent lineup'},403);
        return privateJson(await opponentPerformanceBatch(env,tags));
    }
    if(path.startsWith('scouting/opponent-performance/')){
        const tag=normalizeTag(decodeParam(path.slice('scouting/opponent-performance/'.length)));
        if(!tag)throw new BadRequest('Invalid player tag.');
        const id=url.searchParams.get('war')||'';
        const row=await db.prepare("SELECT data FROM wars WHERE id=? AND ours=1").bind(id).first();
        const war=row?JSON.parse(row.data):null;
        const opponent=war?.clan?.tag===previewClanTag(env)?war.opponent:war?.opponent?.tag===previewClanTag(env)?war.clan:null;
        if(!opponent?.members?.some(m=>m.tag===tag))return privateJson({error:'Not in opponent lineup'},403);
        return privateJson(await opponentPerformance(env,tag));
    }
    if (path === 'scouting/players') {
        const tags = (url.searchParams.get('tags') || '').split(',').map(normalizeTag);
        const ths = (url.searchParams.get('ths') || '').split(',').map(Number);
        if (tags.length > 5 || tags.some(t=>!t) || new Set(tags).size !== tags.length) throw new BadRequest('Provide 1–5 unique player tags.');
        const comparison=url.searchParams.get('comparison')==='1';
        const entries=tags.map((tag,i)=>({tag,th:Number.isInteger(ths[i])&&ths[i]>=2&&ths[i]<=MAX_REFERENCE_TH?ths[i]:null}));
        const scores=await scoutPlayers(env,entries,{comparison});
        if(!comparison)return privateJson(scores);
        return privateJson(Object.fromEntries(tags.map(tag=>{
            const p=scores[tag];
            return [tag,p?{score:p.score,th:p.th,fetchedAt:p.fetchedAt,stale:!!p.stale}:null];
        })));
    }
    if (path === 'status') return json(await api.getStatus(db));
    if (path === 'clan-badge') return clanBadge(db);
    // Historical roster snapshots must not expose donation history to read-only sessions.
    // Keep the latest roster and its in-game counters available to everyone.
    if (!user.shared && path === 'members' && rosterDate(url.searchParams.get('date') || '')) {
        const data = await api.getMembers(db, rosterDate(url.searchParams.get('date')));
        return privateJson({...data,members:data.members.map(({donations,donationsReceived,donations_received,...member})=>member)});
    }
    if (!user.shared && path.startsWith('players/')) {
        const tag=normalizeTag(decodeParam(path.slice('players/'.length)));
        if(!tag)throw new BadRequest('Invalid player tag.');
        const data=await api.getPlayer(db,tag,user.role!=='guest'&&user.tag===tag);
        if(user.role!=='guest'&&user.tag===tag)return privateJson(data);
        return privateJson({tag:data.tag,daily:data.daily.map(({donations,donations_received,...row})=>row)});
    }
    const route = publicRoute(path, url, db, previewScenario(env),previewClanTag(env));
    if (!route) return json({ error: 'not found' }, 404);
    let version = meta.data_version || meta.last_success || 'none';
    if(isSnapshotPreview(env)) version += '|snapshot-v1';
    if(env.PREVIEW_ANONYMOUS==='1'&&isDemoPreview(env)) version += '|anonymous-v1';
    if (['raids','raid-participation','clan-games'].includes(path)) version += '|event-cohort-v2';
    if (path === 'cwl') version += '|historical-league-v2';
    // Preview scenario data must never reuse a pre-scenario edge cache entry.
    if (isDemoPreview(env) && ['wars','cwl'].includes(path)) version += '|preview-scenario-v3-'+previewScenario(env)+(previewScenario(env)==='snapshot-cwl'?'|'+new Date().toISOString().slice(0,10):'');
    // Clan Games readings land between collections (see games.js).
    if (path === 'clan-games') version += `|cg-evidence-v2|${meta.games_version || ''}`;
    return cachedPublic(url, path, route, String(version), ctx);
}

const BADGE_ORIGIN = 'https://api-assets.clashofclans.com/';

/**
 * The clan's own badge, same-origin, so exports can draw it into PDFs and
 * workbooks (the asset CDN sends no CORS headers). Only ever this one image:
 * the URL comes from the stored clan profile, never from the request.
 */
async function clanBadge(db) {
    const row = await db.prepare('SELECT data FROM clan_daily ORDER BY date DESC LIMIT 1').first();
    const urls = row ? JSON.parse(row.data).badgeUrls || {} : {};
    const src = urls.medium || urls.large || urls.small;
    if (typeof src !== 'string' || !src.startsWith(BADGE_ORIGIN)) return json({ error: 'not found' }, 404);
    const res = await fetch(src, { cf: { cacheTtl: 86400, cacheEverything: true } });
    if (!res.ok || !(res.headers.get('Content-Type') || '').startsWith('image/png')) return json({ error: 'badge unavailable' }, 502);
    return new Response(res.body, { headers: { 'Content-Type': 'image/png', 'Cache-Control': 'private, no-store' } });
}

/**
 * War plans are private to the clan: GET /api/war-plans[/:id] for signed-in
 * clan members; PUT /api/war-plans/:id (or /defaults) for signed-in Leaders
 * and Co-Leaders (plans of ended wars: the Leader only, checked in plans.js).
 * Never cached anywhere (private, no-store, Vary: Cookie).
 */
async function handlePlans(req, env, path) {
    const db = env.DB;
    const id = path === 'war-plans' ? null : decodeParam(path.slice('war-plans/'.length));
    if (req.method !== 'GET' && (req.method !== 'PUT' || !id)) return privateJson({ error: 'method not allowed' }, 405);
    try {
        if (req.method === 'GET') {
            // GET: requireRole checks the session only (CSRF applies to writes).
            const user=await requireRole(req, env, MEMBER_ROLES);
            if(!user.shared&&(!user.tag?.startsWith('#')||user.role==='guest'))return privateJson({error:'Forbidden'},403);
            const result=id ? await plans.getWarPlan(db, id) : await plans.getWarPlans(db);
            if(!id&&user.shared)result.availability=await plans.planningAvailability(db);
            return privateJson(user.shared?result:plans.memberWarPlans(result));
        }
        const user = await requireRole(req, env, EDITOR_ROLES);
        return privateJson(id === 'defaults' ? await plans.putDefaults(db, req, user) : await plans.putWarPlan(db, id, req, user));
    } catch (e) {
        if (isClientError(e)) return privateJson({ error: e.message }, e.status);
        throw e;
    }
}

/** The meta values every API request needs, in one query. */
async function readMeta(db) {
    const { results } = await db.prepare("SELECT key, value FROM meta WHERE key IN ('last_success', 'data_version', 'games_version')").all();
    return Object.fromEntries(results.map(r => [r.key, JSON.parse(r.value)]));
}

/**
 * Until the first successful collection (new deployment, or a token that was
 * just added), requests start a collection at most every 5 minutes so data
 * shows up without waiting for the top of the hour. The 5-minute lease is
 * taken atomically, so a burst of requests starts one collection, not many.
 * After that only the cron collects.
 */
async function bootstrap(env, ctx, meta) {
    if (meta.last_success) return;
    if (!(await tryLease(env.DB, 'bootstrap_lease', 5 * 60_000))) return;
    // Marks a collection as running, so the dashboard polls until it finishes.
    await setMeta(env.DB, 'last_collect', { startedAt: new Date().toISOString(), steps: {}, bootstrap: true });
    ctx.waitUntil(collect(env, { bootstrap: true }).catch(e => console.error('bootstrap collect', e?.message)));
}

export default {
    async fetch(req, env, ctx) {
        env=isolatePreview(env);
        const url = new URL(req.url);
        if(url.pathname==='/api/diagnostics/combat')return withSecurityHeaders(await handleDiagnostics(req,env));
        // Authentication endpoints are reachable without a session. All other APIs require one.
        if (url.pathname.startsWith('/api/auth/')) return withSecurityHeaders(await handleAuth(req, env, url.pathname.slice('/api/auth/'.length)));
        if (url.pathname.startsWith('/api/')) {
            try {
                await ensureSchema(env.DB);
                const user=await getSession(req,env);
                if (!user) return withSecurityHeaders(privateJson({error:'Sign in first.'},401));
                if (req.method==='POST' && url.pathname.startsWith('/api/village-history/')) {
                    if (isDemoPreview(env)) await ensurePreviewDemo(env);
                    return withSecurityHeaders(privateJson(await importVillage(req,env,user,decodeParam(url.pathname.slice('/api/village-history/'.length)))));
                }
                if(url.pathname==='/api/my-target-changes'){if(isDemoPreview(env))await ensurePreviewDemo(env);return withSecurityHeaders(await handleMemberNotifications(req,env,user));}
                if (!user.shared && !['GET','HEAD'].includes(req.method)) return withSecurityHeaders(privateJson({error:'Read-only access.'},403));
                if (isDemoPreview(env)) await ensurePreviewDemo(env);
                if (url.pathname === '/api/clan-games/reward-tiers') {
                    if(req.method!=='POST')return withSecurityHeaders(privateJson({error:'Method not allowed.'},405));
                    checkCsrf(req);
                    const {season,tiers,bonusPoints,maxPoints}=await readJson(req);
                    if(!await saveGameRewardTiers(env.DB,season,tiers,bonusPoints==null&&maxPoints==null?null:{bonusPoints,maxPoints}))throw new BadRequest('Invalid season or reward thresholds.');
                    return withSecurityHeaders(privateJson({ok:true}));
                }
                if (url.pathname === '/api/clan-benchmark') return withSecurityHeaders(await handleClanBenchmark(req,env,user));
                if (url.pathname === '/api/admin/clashspot-import') return withSecurityHeaders(await handleClashSpotImport(req,env,user));
                if (['/api/member-signins','/api/member-activity-evidence','/api/member-value','/api/activity-monitor'].includes(url.pathname) && !canSeeSignins(user)) return withSecurityHeaders(privateJson({error:'Forbidden'},403));
                if (url.pathname.startsWith('/api/player-admin/')) return withSecurityHeaders(await handlePlayerAdmin(req,env,user,url.pathname.slice('/api/player-admin/'.length)));
                if (url.pathname === '/api/refresh-members' || url.pathname === '/api/refresh-members/profiles') {
                    if (req.method !== 'POST') return withSecurityHeaders(privateJson({error:'Method not allowed.'},405));
                    checkCsrf(req);
                    if (url.pathname.endsWith('/profiles')) {
                        const {tags} = await readJson(req);
                        if (!Array.isArray(tags) || !tags.length || tags.length>5 || tags.some(t=>typeof t!=='string'||normalizeTag(t)!==t) || new Set(tags).size!==tags.length)
                            throw new BadRequest('Provide 1–5 unique player tags.');
                        if (isDemoPreview(env)) {
                            const clan=await api.getClan(env.DB);
                            if (tags.some(t=>!clan?.memberList.some(m=>m.tag===t))) return withSecurityHeaders(privateJson({error:'Roster changed. Refresh again.'},409));
                            return withSecurityHeaders(privateJson({updated:tags.length,failed:0,gamesMissing:0,demo:true}));
                        }
                        const result=await refreshGames(env,new Date(),{tags});
                        if (result?.busy) return withSecurityHeaders(privateJson({error:'Player refresh already running.',busy:true},409));
                        if (result?.changedRoster) return withSecurityHeaders(privateJson({error:'Roster changed. Refresh again.'},409));
                        return withSecurityHeaders(privateJson(result));
                    }
                    if (isDemoPreview(env)) return withSecurityHeaders(privateJson({tags:(await api.getClan(env.DB))?.memberList.map(m=>m.tag)||[],demo:true}));
                    const result=await refreshMembers(env);
                    if (result.busy) return withSecurityHeaders(privateJson({error:'Collection already running.',busy:true},409));
                    if (result.cooldown) return withSecurityHeaders(privateJson({error:'Please wait 30 seconds before refreshing again.'},429));
                    return withSecurityHeaders(privateJson(result));
                }
                if (!user.shared && (url.pathname.startsWith('/api/cwl-plans/') || url.pathname === '/api/donations')) return withSecurityHeaders(privateJson({error:'Forbidden'},403));
                if (url.pathname.startsWith('/api/cwl-bonus/')) return withSecurityHeaders(privateJson({error:'Not found'},404));
                if (url.pathname.startsWith('/api/cwl-published/')) return withSecurityHeaders(privateJson(await handleCwlPlan(req,env,url.pathname.slice('/api/cwl-published/'.length),user,env.DB,true)));
                if (url.pathname.startsWith('/api/cwl-plans/')) return withSecurityHeaders(privateJson(await handleCwlPlan(req,env,url.pathname.slice('/api/cwl-plans/'.length),user)));
                if (url.pathname === '/api/notifications') return withSecurityHeaders(await handleNotifications(req,env,user));
                if (url.pathname === '/api/activity-monitor') return withSecurityHeaders(await handleActivityMonitor(req,env,user));
                if (url.pathname === '/api/member-value') return withSecurityHeaders(await handleMemberValue(req, env));
                if (url.pathname === '/api/clan-rules') return withSecurityHeaders(await handleActivityRules(req, env, ctx));
                const meta = await readMeta(env.DB);
                if (!isDemoPreview(env)) await bootstrap(env, ctx, meta);
                return withSecurityHeaders(await handleApi(req, env, url, ctx, meta, user));
            } catch (e) {
                if (isClientError(e)) return withSecurityHeaders(json({ error: e.message }, e.status));
                // Details go to the logs only; the client gets a generic message.
                console.error('api error', url.pathname, e?.name, e?.message, e?.stack);
                return withSecurityHeaders(json({ error: 'Something went wrong.' }, 500));
            }
        }
        return env.ASSETS.fetch(req);
    },

    // Fires every 5 minutes: the full collection (and auth cleanup) on the hour,
    // otherwise a war-only refresh when a war is near a deadline, plus a batch
    // of members' Clan Games achievement readings when any are due (games.js).
    async scheduled(event, env, ctx) {
        if (isDemoPreview(env)) return;
        ctx.waitUntil(ensureSchema(env.DB).then(async () => {
            const at = new Date(event.scheduledTime);
            const onTheHour = at.getUTCMinutes() < 5;
            if (onTheHour) await cleanupAuth(env.DB).catch(e => console.error('auth cleanup', e?.message));
            const halfHour = !onTheHour && await halfHourWarDue(env.DB,at);
            const r = onTheHour ? await collect(env)
                : halfHour || await warDeadlineSoon(env.DB, at) ? await collect(env, { warOnly: true }) : null;
            if(!r)await refreshMatchupOpponents(env).catch(e=>console.error('matchup profile refresh',e?.message));
            if (r) console.log('collect', r.skipped || JSON.stringify(r.steps));
            if (onTheHour && r && !r.skipped) await saveMonitorSnapshot(env).catch(e=>console.error('activity monitor',e?.message));
            if(!onTheHour&&raidRefreshDue(at))await refreshRaids(env).catch(e=>console.error('raid refresh',e?.message));
            if (!onTheHour) {
                const g = await refreshGames(env, at).catch(e => `error: ${e?.message}`);
                if (g) console.log('clan games', g);
            }
            const archived=r||at.getUTCMinutes()%15!==0?0:await refreshRosterArchive(env,at).catch(e=>{console.error('archive refresh',e?.message);return 0;});
            if(archived)console.log('ClashKing archive',archived,'players');

        }).catch(e => console.error('scheduled', e?.message)));
    }
};
