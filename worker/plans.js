import {reconcilePublishedRoster,registeredCwlRoster} from '../public/js/cwl-planner.js';
import {warAttackSlots} from '../public/js/combat-statistics.js';
import {effectivePlan,DEFAULT_RULES} from '../public/js/warPlan.js';
import {attackSlots,slotEditable,cwTargetProblem} from '../public/js/war-slots.js';
/**
 * War plans: two attack slots per member in a regular war and the rule settings. All signed-in shared administrators may read and edit. The dashboard's public/js/warPlan.js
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

export {DEFAULT_RULES};
const MAX_BODY = 16 * 1024;

export class HttpError extends Error {
    constructor(status, message) { super(message); this.status = status; }
}
const bad = (message) => new HttpError(400, message);
const isObj = (x) => x != null && typeof x === 'object' && !Array.isArray(x);

/** Date -> the CoC API's time format ("20261026T004506.000Z"), which sorts like the stored end_time. */
const cocTime = (d) => d.toISOString().replace(/[-:]/g, '');

async function getDefaults(db) {
    const stored=await getMeta(db,'war_plan_defaults');
    return {updatedAt:stored?.updatedAt||null,updatedBy:stored?.updatedBy||null,rules:validateRules(stored?.rules)};
}

function currentPlan(data){
    if(!data)return null;
    const {slots,updatedAt,updatedBy,frozen,revisions}=data;
    return {rules:validateRules(data.rules),updatedAt,updatedBy,...(slots?{slots}:{}),...(frozen||!slots?{frozen:true}:{}),...(revisions?.length?{revisions:revisions.filter(v=>v.slots).map(v=>({at:v.at,slots:v.slots,rules:validateRules(v.rules)}))}:{})};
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
    return { defaults: await getDefaults(db), plans: Object.fromEntries(results.map(r => [r.war_id, currentPlan(JSON.parse(r.data))])),cwlPublished };
}

/** { id, plan (null when none is saved), defaults }; 'defaults' returns just the defaults. */
export async function getWarPlan(db, id) {
    if (id === 'defaults') return getDefaults(db);
    const row = await db.prepare('SELECT data FROM war_plans WHERE war_id = ?').bind(id).first();
    return { id, plan: row ? currentPlan(JSON.parse(row.data)) : null, defaults: await getDefaults(db) };
}

/** Reads a JSON object body of at most the endpoint limit in bytes (streamed, so a lying Content-Length can't get past it). */
export async function readJson(req, limit = MAX_BODY) {
    const type = (req.headers.get('Content-Type') || '').split(';')[0].trim().toLowerCase();
    if (type !== 'application/json') throw new HttpError(415, 'Send JSON (Content-Type: application/json).');
    if (Number(req.headers.get('Content-Length')) > limit) throw new HttpError(413, 'Request body is too large.');
    let size = 0;
    const chunks = [];
    if (req.body) {
        const reader = req.body.getReader();
        for (;;) {
            const { done, value } = await reader.read();
            if (done) break;
            size += value.byteLength;
            if (size > limit) { await reader.cancel().catch(() => {}); throw new HttpError(413, 'Request body is too large.'); }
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
    const secondAttack=r.secondAttack??'free';
    if(!['free','assigned','cleanup'].includes(secondAttack))throw bad('rules.secondAttack must be free, assigned or cleanup.');
    const modes={firstAttack:['assigned','free'],targetRelease:['never','any','three'],planPenalty:['loss','always','never'],manualBinding:['advisory','binding'],liveEdits:['allowed','second','never']};
    const extra={};
    for(const [key,allowed] of Object.entries(modes)){const value=r[key]??DEFAULT_RULES[key];if(!allowed.includes(value))throw bad('Ungültige Kriegsregel: '+key);extra[key]=value;}
    const recommendations=r.recommendations??true;
    if(typeof recommendations!=='boolean')throw bad('Ungültige Empfehlungseinstellung.');
    return {secondAttack,...extra,recommendations};
}

/**
 * Checks a plan against the war's line-ups and returns a clean copy (unknown
 * fields dropped). Every clan member has exactly two slots; each target belongs
 * to the opposing lineup. Multiple attacks on one base are supported.
 */
export function validatePlan(body, war) {
    if (!isObj(body)) throw bad('The plan must be a JSON object.');
    const ours = new Set((war.clan?.members || []).map(m => m.tag));
    const theirs = new Set((war.opponent?.members || []).map(m => m.tag));

    if(!isObj(body.slots)||Object.keys(body.slots).some(t=>!ours.has(t)))throw bad('Zwei Angriffsplätze pro Spieler erforderlich.');
    const slots={};
    for(const t of ours){
        const pair=body.slots[t];if(!Array.isArray(pair)||pair.length!==2)throw bad('Zwei Angriffsplätze erforderlich.');
        slots[t]=pair.map(x=>{if(!isObj(x)||(x.target!==null&&!theirs.has(x.target))||typeof x.locked!=='boolean'||typeof x.manual!=='boolean')throw bad('Ungültiges Angriffsziel.');return {target:x.target,locked:x.locked,manual:x.manual};});
    }
    return {slots,rules:validateRules(body.rules)};
}

/** A war has ended when the API says so, or its end time has passed (the final snapshot may be missing). */
export const warHasEnded = (row, now = new Date()) =>
    row.state === 'warEnded' || (!!row.end_time && parseCocDate(row.end_time) <= now);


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

    const current = await db.prepare('SELECT updated_at, data FROM war_plans WHERE war_id = ?').bind(id).first();
    if ((current?.updated_at ?? null) !== expected) throw conflict();
    const preparing=row.state==='preparation'&&+parseCocDate(war.startTime)>+now;
    const previous=current?validateRules(JSON.parse(current.data).rules):validateRules((await getDefaults(db)).rules);
    if(!preparing && ['firstAttack','targetRelease','secondAttack','planPenalty','recommendations','manualBinding','liveEdits'].some(k=>plan.rules[k]!==previous[k]))throw bad('Kriegsregeln können nur am Vorbereitungstag geändert werden.');
    const old=current?currentPlan(JSON.parse(current.data)):null;
    // Prevent new duplicate assignments without rewriting already released legacy plans.
    for(const m of war.clan.members){
        const pair=plan.slots[m.tag],oldPair=old?.slots?.[m.tag],used=m.attacks?.length||0;
        if(used===0&&pair[0].target&&pair[0].target===pair[1].target&&(!oldPair||pair.some((slot,i)=>slot.target!==oldPair[i]?.target)))
            throw bad('Ein Spieler kann dasselbe Ziel nicht zweimal angreifen.');
    }
    let revisions=[];
    if(!preparing){
        if(!warAttackSlots(war,war.clan).players)throw bad('Angriffsstand nicht eindeutig; bitte aktualisieren.');
        const before=effectivePlan(old,{rules:previous}), oldSlots=attackSlots(war,before);
        for(const m of war.clan.members)for(let i=0;i<2;i++){
            const a=oldSlots[m.tag][i],b=plan.slots[m.tag][i];
            if(JSON.stringify(a)===JSON.stringify(b))continue;
            if(!slotEditable(war,before,m,i,warHasEnded(row,now)?'ended':'inWar'))throw bad('Dieser Angriffsplatz ist gesperrt.');
            const problem=cwTargetProblem(war,m,i,b.target,plan.slots[m.tag],previous,{phase:'inWar'});
            if(problem)throw bad(problem);
        }
        revisions=[...(old?.revisions||[])];
        if(old?.slots&&!old.frozen)revisions.push({at:old.updatedAt,slots:old.slots,rules:previous});
        if(revisions.length>100)throw bad('Maximale Anzahl an Planänderungen erreicht.');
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
 * of `rules` only. Wars that have a plan keep it.
 */
function freezeStatement(db, rules, now, existing=false) {
    const at = now.toISOString();
    const frozen = { rules, updatedAt: at, updatedBy: null, frozen: true };
    return db.prepare(`INSERT INTO war_plans (war_id, data, updated_at)
        SELECT w.id, ?, ? FROM wars w
        WHERE w.ours = 1 AND w.kind = 'regular'
          AND (? OR w.state = 'warEnded' OR w.end_time <= ?)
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

// Shared-admin only. No note bodies, author details or warning history.
export async function planningAvailability(db){
    const [notes,doc,changes,plans]=await Promise.all([
        db.prepare("SELECT tag,kind,start_date,end_date FROM activity_monitor_notes WHERE kind='absence'").all(),
        db.prepare("SELECT data FROM clan_rules WHERE id=1").first(),
        db.prepare("SELECT event_key,action FROM rule_violation_overrides WHERE rule='missedCwl' ORDER BY id").all(),
        db.prepare("SELECT season,data FROM cwl_plans ORDER BY season DESC LIMIT 2").all()
    ]);
    const rule=doc&&JSON.parse(doc.data).rules?.missedCwl;
    const latest=new Map(changes.results.map(r=>[r.event_key,r.action]));
    const seasons=Object.fromEntries(plans.results.map(({season,data})=>{
        const {excludeMissed,reinstatedMisses,unavailable}=JSON.parse(data);
        return [season.slice(0,7),{excludeMissed,reinstatedMisses,unavailable}];
    }));
    return {absences:notes.results,seasons,limit:rule?.enabled===false?null:rule?.value??0,
        waived:[...latest].filter(([,action])=>action==='waive').map(([key])=>key)};
}
