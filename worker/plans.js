import {reconcilePublishedRoster,registeredCwlRoster} from '../public/js/cwl-planner.js';
import {warAttackSlots} from '../public/js/combat-statistics.js';
import {effectivePlan,baseOwners} from '../public/js/warPlan.js';
import {attackSlots,slotEditable} from '../public/js/war-slots.js';
/**
 * War plans: who attacks which enemy base in a regular war, who sat it out and
 * the rule settings. All signed-in shared administrators may read and edit. The dashboard's public/js/warPlan.js
 * explains the plan format and checks attacks against it.
 *
 * Every saved plan records who saved it (updatedBy) and when (updatedAt).
 * Saves are optimistic: the client sends the updatedAt it loaded as
 * expectedUpdatedAt and gets 409 if someone else saved in between.
 *
 * Once a war ends its rules are frozen: a war without a saved plan gets a copy
 * of the default rules at that moment (frozen: true), so changing the defaults
 * later never rewrites past violation reports.
 */
import { getMeta } from './store.js';
import { parseCocDate } from './coc.js';

export const DEFAULT_RULES = { openHoursLeft: 8, cleanupSecondAttackOnly: true, secondAttack: 'free', firstAttack:'assigned', targetRelease:'never', planPenalty:'loss', recommendations:true, manualBinding:'advisory',liveEdits:'allowed' };
const MAX_BODY = 16 * 1024;
const MAX_TARGETS = 2;          // one enemy base per attack

export class HttpError extends Error {
    constructor(status, message) { super(message); this.status = status; }
}
const bad = (message) => new HttpError(400, message);
const isObj = (x) => x != null && typeof x === 'object' && !Array.isArray(x);
const short = (x) => JSON.stringify(x)?.slice(0, 24);

/** Date -> the CoC API's time format ("20261026T004506.000Z"), which sorts like the stored end_time. */
const cocTime = (d) => d.toISOString().replace(/[-:]/g, '');

async function getDefaults(db) {
    return (await getMeta(db, 'war_plan_defaults')) || { rules: { ...DEFAULT_RULES }, updatedAt: null, updatedBy: null };
}

/** { defaults: { rules, updatedAt, updatedBy }, plans: { [warId]: plan } } */
export async function getWarPlans(db) {
    const { results } = await db.prepare('SELECT war_id, data FROM war_plans').all();
    const cwl=(await db.prepare('SELECT season,data FROM cwl_plans').all()).results;
    const cwlPublished={};
    for(const r of cwl){
        const p=JSON.parse(r.data);let published=p.published||null;
        if(published){
            const group=await db.prepare('SELECT data FROM cwl_groups WHERE substr(season,1,7)=? ORDER BY season DESC LIMIT 1').bind(r.season.slice(0,7)).first();
            const clan=await db.prepare('SELECT data FROM clan_daily ORDER BY date DESC LIMIT 1').first();
            const wars=(await db.prepare("SELECT round,data FROM wars WHERE kind='cwl' AND ours=1 AND substr(season,1,7)=?").bind(r.season.slice(0,7)).all()).results;
            const actual=Object.fromEntries(wars.map(w=>[w.round,JSON.parse(w.data)]));
            const size=Object.values(actual).find(w=>[15,30].includes(w.teamSize))?.teamSize||published.teamSize;
            published=reconcilePublishedRoster(published,registeredCwlRoster(clan?JSON.parse(clan.data).tag:null,group?JSON.parse(group.data):null),size,actual);
        }
        cwlPublished[r.season]={published,history:p.publicationHistory||[]};
    }
    return { defaults: await getDefaults(db), plans: Object.fromEntries(results.map(r => [r.war_id, JSON.parse(r.data)])),cwlPublished };
}

/** { id, plan (null when none is saved), defaults }; 'defaults' returns just the defaults. */
export async function getWarPlan(db, id) {
    if (id === 'defaults') return getDefaults(db);
    const row = await db.prepare('SELECT data FROM war_plans WHERE war_id = ?').bind(id).first();
    return { id, plan: row ? JSON.parse(row.data) : null, defaults: await getDefaults(db) };
}

/** Reads a JSON object body of at most MAX_BODY bytes (streamed, so a lying Content-Length can't get past it). */
export async function readJson(req) {
    const type = (req.headers.get('Content-Type') || '').split(';')[0].trim().toLowerCase();
    if (type !== 'application/json') throw new HttpError(415, 'Send JSON (Content-Type: application/json).');
    if (Number(req.headers.get('Content-Length')) > MAX_BODY) throw new HttpError(413, 'Request body is too large.');
    let size = 0;
    const chunks = [];
    if (req.body) {
        const reader = req.body.getReader();
        for (;;) {
            const { done, value } = await reader.read();
            if (done) break;
            size += value.byteLength;
            if (size > MAX_BODY) { await reader.cancel().catch(() => {}); throw new HttpError(413, 'Request body is too large.'); }
            chunks.push(value);
        }
    }
    const bytes = new Uint8Array(size);
    let off = 0;
    for (const c of chunks) { bytes.set(c, off); off += c.byteLength; }
    try { return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes)); }
    catch { throw bad('Request body must be JSON.'); }
}

export function validateRules(r) {
    if (r === undefined) return { ...DEFAULT_RULES };
    if (!isObj(r)) throw bad('rules must be an object.');
    const hours = r.openHoursLeft ?? DEFAULT_RULES.openHoursLeft;
    if (typeof hours !== 'number' || !Number.isFinite(hours) || hours < 0 || hours > 24) throw bad('rules.openHoursLeft must be a number of hours from 0 to 24.');
    const cleanup = r.cleanupSecondAttackOnly ?? DEFAULT_RULES.cleanupSecondAttackOnly;
    if (typeof cleanup !== 'boolean') throw bad('rules.cleanupSecondAttackOnly must be true or false.');
    const secondAttack=r.secondAttack??'free';
    if(!['free','assigned','cleanup'].includes(secondAttack))throw bad('rules.secondAttack must be free, assigned or cleanup.');
    const modes={firstAttack:['assigned','free'],targetRelease:['never','any','three'],planPenalty:['loss','always','never'],manualBinding:['advisory','binding'],liveEdits:['allowed','second','never']};
    const extra={};
    for(const [key,allowed] of Object.entries(modes)){const value=r[key]??DEFAULT_RULES[key];if(!allowed.includes(value))throw bad('Ungültige Kriegsregel: '+key);extra[key]=value;}
    const recommendations=r.recommendations??true;
    if(typeof recommendations!=='boolean')throw bad('Ungültige Empfehlungseinstellung.');
    return { openHoursLeft: hours, cleanupSecondAttackOnly: cleanup, secondAttack,...extra,recommendations };
}

/**
 * Checks a plan against the war's line-ups and returns a clean copy (unknown
 * fields dropped). Every tag must be in this war, opted-out members can't have
 * targets, and each enemy base can be assigned to one member only.
 */
export function validatePlan(body, war) {
    if (!isObj(body)) throw bad('The plan must be a JSON object.');
    const ours = new Set((war.clan?.members || []).map(m => m.tag));
    const theirs = new Set((war.opponent?.members || []).map(m => m.tag));

    const strategy = body.strategy ?? 'mirror';
    if (strategy !== 'mirror' && strategy !== 'custom') throw bad('strategy must be "mirror" or "custom".');

    const optedOut = body.optedOut ?? [];
    if (!Array.isArray(optedOut) || optedOut.length > ours.size) throw bad('optedOut must be a list of line-up member tags.');
    for (const t of optedOut) if (typeof t !== 'string' || !ours.has(t)) throw bad(`optedOut: ${short(t)} is not in this war's line-up.`);
    const out = [...new Set(optedOut)];

    const raw = body.assignments ?? {};
    if (!isObj(raw)) throw bad('assignments must be an object of member tag -> enemy tags.');
    const assignments = {}, taken = new Set();
    for (const [attacker, bases] of Object.entries(raw)) {
        if (!ours.has(attacker)) throw bad(`assignments: ${short(attacker)} is not in this war's line-up.`);
        if (!Array.isArray(bases) || bases.length > theirs.size) throw bad(`assignments: ${short(attacker)} must have a list of enemy tags.`);
        if (!bases.length) continue;
        if (out.includes(attacker)) throw bad(`assignments: ${short(attacker)} is opted out and can't have targets.`);
        for (const b of bases) {
            if (typeof b !== 'string' || !theirs.has(b)) throw bad(`assignments: ${short(b)} is not an enemy base in this war.`);
            if (taken.has(b)) throw bad(`assignments: enemy base ${short(b)} is assigned more than once.`);
            taken.add(b);
        }
        assignments[attacker] = [...bases];
    }
    // One target per attack: count each member's bases, including a mirror base they keep.
    const count = new Map(Object.entries(assignments).map(([a, b]) => [a, b.length]));
    if (strategy === 'mirror') {
        const enemyAt = new Map(war.opponent.members.map(e => [e.mapPosition, e.tag]));
        for (const m of war.clan.members) {
            const base = enemyAt.get(m.mapPosition);
            if (base && !taken.has(base) && !out.includes(m.tag)) count.set(m.tag, (count.get(m.tag) || 0) + 1);
        }
    }
    for (const [a, n] of count) if (n > MAX_TARGETS) throw bad(`assignments: ${short(a)} has ${n} targets; the most is ${MAX_TARGETS}, one per attack.`);
    const rules=validateRules(body.rules);
    if(body.slots!=null){
        if(!isObj(body.slots)||Object.keys(body.slots).some(t=>!ours.has(t)))throw bad('Ungültige Angriffsplätze.');
        const slots={};
        for(const t of ours){
            const pair=body.slots[t];if(!Array.isArray(pair)||pair.length!==2)throw bad('Zwei Angriffsplätze erforderlich.');
            slots[t]=pair.map(x=>{if(!isObj(x)||(x.target!==null&&!theirs.has(x.target))||typeof x.locked!=='boolean'||typeof x.manual!=='boolean')throw bad('Ungültiges Angriffsziel.');return {target:x.target,locked:x.locked,manual:x.manual};});
            if(out.includes(t)&&slots[t].some(x=>x.target))throw bad('Ausgesetzte Spieler dürfen keine Ziele haben.');
        }
        return {strategy:'custom',optedOut:out,assignments:{},slots,rules};
    }
    return { strategy, optedOut: out, assignments, rules };
}

/** A war has ended when the API says so, or its end time has passed (the final snapshot may be missing). */
export const warHasEnded = (row, now = new Date()) =>
    row.state === 'warEnded' || (row.state !== 'preparation' && !!row.end_time && parseCocDate(row.end_time) <= now);


const conflict = () => new HttpError(409, 'Someone else saved this plan; reload to see their changes.');

/** A timestamp later than `previous` (so two saves never share one). */
function nextTimestamp(now, previous) {
    const iso = now.toISOString();
    return previous && iso <= previous ? new Date(Date.parse(previous) + 1).toISOString() : iso;
}

/**
 * PUT /api/war-plans/:id (regular wars only). `user` is requireRole's
 * { tag, name, role }. The body is the plan plus expectedUpdatedAt: the
 * updatedAt of the plan the client loaded, or null when it loaded no plan.
 * Returns the saved plan.
 */
export async function putWarPlan(db, id, req, user, now = new Date()) {
    const body = await readJson(req);
    if (!isObj(body)) throw bad('The plan must be a JSON object.');
    if (!Object.hasOwn(body, 'expectedUpdatedAt')) throw bad('expectedUpdatedAt is required: the updatedAt of the plan you loaded, or null for a new plan.');
    const expected = body.expectedUpdatedAt;
    if (expected !== null && (typeof expected !== 'string' || expected.length > 40)) throw bad('expectedUpdatedAt must be a timestamp or null.');

    const row = await db.prepare('SELECT kind, state, end_time, data FROM wars WHERE id = ? AND ours = 1').bind(id).first();
    if (!row) throw new HttpError(404, 'No tracked war with that id.');
    if (row.kind !== 'regular') throw bad('War plans are for regular wars only.');
    if (warHasEnded(row, now) && user?.role !== 'leader') {
        throw new HttpError(403, 'This war has ended, so only the Leader can change its plan.');
    }
    const war = JSON.parse(row.data);
    const plan = validatePlan(body, war);
    if(plan.optedOut.length)throw bad("Der Kriegskader ist verbindlich; Spieler können nicht ausgesetzt werden.");

    const current = await db.prepare('SELECT updated_at, data FROM war_plans WHERE war_id = ?').bind(id).first();
    if ((current?.updated_at ?? null) !== expected) throw conflict();
    const preparing=row.state==='preparation'&&+parseCocDate(war.startTime)>+now;
    const previous=current?validateRules(JSON.parse(current.data).rules):validateRules((await getDefaults(db)).rules);
    if(!preparing && ['firstAttack','targetRelease','secondAttack','planPenalty','recommendations','manualBinding','liveEdits'].some(k=>plan.rules[k]!==previous[k]))throw bad('Kriegsregeln können nur am Vorbereitungstag geändert werden.');
    const old=current?JSON.parse(current.data):null;
    let revisions=[];
    if(!preparing){
        if(!plan.slots){
            if(old?.slots)throw bad('Angriffsplätze dürfen nicht zurückgesetzt werden.');
            // Legacy payloads cannot bypass the slot-level locks or erase the revision history.
            const before=effectivePlan(old,{rules:previous});
            if(plan.strategy!==before.strategy||JSON.stringify(plan.assignments)!==JSON.stringify(before.assignments)||JSON.stringify(plan.optedOut)!==JSON.stringify(before.optedOut))throw bad('Zieländerungen erfordern einzelne Angriffsplätze.');
            if(old&&!old.frozen)return old;
            revisions=[...(old?.revisions||[])];
        }
        if(plan.slots){
            if(!warAttackSlots(war,war.clan).players)throw bad('Angriffsstand nicht eindeutig; bitte aktualisieren.');
            const before=effectivePlan(old,{rules:previous}), oldSlots=attackSlots(war,before,baseOwners(war,before));
            for(const m of war.clan.members)for(let i=0;i<2;i++){
                const a=oldSlots[m.tag][i],b=plan.slots[m.tag][i];
                if(JSON.stringify(a)===JSON.stringify(b))continue;
                if(!slotEditable(war,before,m,i,warHasEnded(row,now)?'ended':'inWar'))throw bad('Dieser Angriffsplatz ist gesperrt.');
                if(i===1&&b.target&&previous.secondAttack==='cleanup'&&m.attacks?.length===1){
                    const hits=war.clan.members.flatMap(p=>p.attacks||[]).filter(a=>a.defenderTag===b.target);
                    if(!hits.length||hits.some(a=>a.stars===3))throw bad('Nur offene Aufräumziele sind erlaubt.');
                }
            }
            revisions=[...(old?.revisions||[])];
            if(old&&!old.frozen)revisions.push({at:old.updatedAt,slots:old.slots||null,strategy:old.strategy,assignments:old.assignments,optedOut:old.optedOut,rules:previous});
            else if(!revisions.length)revisions.push({at:now.toISOString(),slots:oldSlots,strategy:'custom',assignments:{},optedOut:before.optedOut,rules:previous});
            if(revisions.length>100)throw bad('Maximale Anzahl an Planänderungen erreicht.');
        }
    }
    const saved = { ...plan, ...(revisions.length?{revisions}:{}), updatedAt: nextTimestamp(now, current?.updated_at), updatedBy: { tag: user.tag, name: user.name } };
    // The check above gives a clear answer; the conditional write makes it atomic.
    const r = expected === null
        ? await db.prepare('INSERT INTO war_plans (war_id, data, updated_at) VALUES (?, ?, ?) ON CONFLICT (war_id) DO NOTHING')
            .bind(id, JSON.stringify(saved), saved.updatedAt).run()
        : await db.prepare('UPDATE war_plans SET data = ?, updated_at = ? WHERE war_id = ? AND updated_at = ?')
            .bind(JSON.stringify(saved), saved.updatedAt, id, expected).run();
    if ((r?.meta?.changes ?? 0) !== 1) throw conflict();
    return saved;
}

/**
 * Statement that gives every ended regular war without a plan a frozen copy
 * of `rules` (mirror, nobody opted out). Wars that have a plan keep it.
 */
function freezeStatement(db, rules, now, existing=false) {
    const at = now.toISOString();
    const frozen = { strategy: 'mirror', optedOut: [], assignments: {}, rules, updatedAt: at, updatedBy: null, frozen: true };
    return db.prepare(`INSERT INTO war_plans (war_id, data, updated_at)
        SELECT w.id, ?, ? FROM wars w
        WHERE w.ours = 1 AND w.kind = 'regular'
          AND (? OR (w.state != 'preparation' AND (w.state = 'warEnded' OR w.end_time <= ?)))
          AND NOT EXISTS (SELECT 1 FROM war_plans p WHERE p.war_id = w.id)`)
        .bind(JSON.stringify(frozen), at, existing?1:0, cocTime(now));
}

/** Freezes the current default rules into every ended war without a plan (run by the collector). Returns how many. */
export async function freezeEndedWars(db, now = new Date()) {
    const { rules } = await getDefaults(db);
    const r = await freezeStatement(db, validateRules(rules), now).run();
    return r?.meta?.changes ?? 0;
}

/**
 * PUT /api/war-plans/defaults: the clan-wide default rules, body { rules }.
 * Wars that have ended first get the OLD rules frozen in (same batch), so the
 * new defaults only apply to wars not yet tracked. Existing wars retain their old rules.
 */
export async function putDefaults(db, req, user, now = new Date()) {
    const body = await readJson(req);
    if (!isObj(body)) throw bad('Body must be { "rules": { ... } }.');
    const rules = validateRules(body.rules ?? {});
    const old = await getDefaults(db);
    const defaults = { rules, updatedAt: nextTimestamp(now, old.updatedAt), updatedBy: user ? { tag: user.tag, name: user.name } : null };
    await db.batch([
        freezeStatement(db, validateRules(old.rules), now, true),
        db.prepare('INSERT OR REPLACE INTO meta (key, value) VALUES (?, ?)').bind('war_plan_defaults', JSON.stringify(defaults))
    ]);
    return defaults;
}

/** Members receive tactical rules, never internal sanctions. */
export function memberWarPlans(data){
    const safe=p=>{if(!p)return p;const {planPenalty,...rules}=p.rules||{};const {revisions,...rest}=p;return {...rest,rules};};
    if(data.plans)return {...data,cwlPublished:Object.fromEntries(Object.entries(data.cwlPublished||{}).map(([season,p])=>[season,{published:p.published}])),defaults:safe(data.defaults),plans:Object.fromEntries(Object.entries(data.plans).map(([id,p])=>[id,safe(p)]))};
    if(Object.hasOwn(data,'plan'))return {...data,plan:safe(data.plan),defaults:safe(data.defaults)};
    return safe(data);
}
