import {slotOwn,slotBinding} from './war-slots.js';
/**
 * War plans and rule checks for regular wars (pure functions, no DOM).
 *
 * A plan says who attacks which enemy base:
 * - strategy 'mirror': each line-up member's target is the enemy base at the same map position
 * - optedOut: members sitting the war out; their mirror base has nobody until it is reassigned
 * - assignments: { attackerTag: [enemyTag] } bases given to someone explicitly. With 'mirror'
 *   they replace the mirror attacker of those bases; with 'custom' they are the whole plan.
 * Each enemy base has at most one assigned attacker; a member may have several bases.
 *
 * Rules checked per attack (2 attacks per member):
 * - the first attack must be on an assigned target, if one exists
 * - the second attack is unrestricted but must be made
 * - a member with no assigned target may choose freely
 * The API gives attacks an order but no time, so timing comes from the war's hourly
 * timeline ({ at, order }); without one, time-dependent cases are reported as unknown.
 */
import { parseCoc, warResult } from './util.js';
import {confirmedWarSide} from './combat-statistics.js';

export const DEFAULT_RULES = { openHoursLeft: 8, cleanupSecondAttackOnly: true, secondAttack: 'free', firstAttack:'assigned', targetRelease:'never', planPenalty:'loss', recommendations:true, manualBinding:'advisory',liveEdits:'allowed' };

export const byPos = (list) => [...list].sort((a, b) => a.mapPosition - b.mapPosition);

/** Plans apply to regular wars with two attacks per member. */
export const planApplies = (war) => war.kind !== 'cwl' && (war.attacksPerMember || 2) === 2;

/** A stored plan (or none) with the clan's default rules filled in. */
/** Stored rules may hold anything: hours become a number in 0-24, the clean-up flag a boolean. */
function cleanRules(r) {
    const hours = r.openHoursLeft == null || r.openHoursLeft === '' ? NaN : Number(r.openHoursLeft);
    return {
        ...r,
        firstAttack:r.firstAttack==='free'?'free':'assigned',
        targetRelease:['never','any','three'].includes(r.targetRelease)?r.targetRelease:'never',
        planPenalty:['loss','always','never'].includes(r.planPenalty)?r.planPenalty:'loss',
        recommendations:r.recommendations!==false,
        manualBinding:r.manualBinding==='binding'?'binding':'advisory',liveEdits:['allowed','second','never'].includes(r.liveEdits)?r.liveEdits:'allowed',
        secondAttack: ['free','assigned','cleanup'].includes(r.secondAttack)?r.secondAttack:'free',
        openHoursLeft: Number.isFinite(hours) ? Math.min(24, Math.max(0, hours)) : DEFAULT_RULES.openHoursLeft,
        cleanupSecondAttackOnly: r.cleanupSecondAttackOnly === true || r.cleanupSecondAttackOnly === 'true'
    };
}

export const SECOND_ATTACK_LABELS={free:'Freie Zielwahl',assigned:'Nur zugewiesene Ziele',cleanup:'Nur Aufräumangriffe'};
export function warRuleDescription(rules){
    const mode=rules?.secondAttack||'free';
    const first=rules?.firstAttack==='free'?'Erster Angriff frei.':'Erster Angriff auf ein zugewiesenes Ziel'+(rules?.targetRelease==='any'?', frei nach Fremdangriff':rules?.targetRelease==='three'?', frei nach fremden 3★':'')+'.';
    return first+' Zweiter Angriff: '+(SECOND_ATTACK_LABELS[mode]||SECOND_ATTACK_LABELS.free)+'; Pflichtangriff.';
}
export function effectivePlan(stored, defaults) {
    return {
        strategy: stored?.strategy === 'custom' ? 'custom' : 'mirror',
        optedOut: [...(stored?.optedOut || [])],
        assignments: Object.fromEntries(Object.entries(stored?.assignments || {}).map(([k, v]) => [k, [...v]])),
        // Existing legacy plans retain the formerly fixed free-second-attack rule.
        rules: cleanRules({ ...DEFAULT_RULES, ...(stored?stored.rules:defaults?.rules) }),
        slots:stored?.slots?structuredClone(stored.slots):null,
        revisions:stored?.revisions||[],
        saved: !!stored,
        updatedAt: stored?.updatedAt || null
    };
}

/** Enemy base tag -> our member at the same map position (null when opted out or missing). */
export function mirrorOwners(war, optedOut = []) {
    const out = new Set(optedOut);
    const ours = new Map(war.clan.members.map(m => [m.mapPosition, m]));
    return new Map(byPos(war.opponent.members).map(e => {
        const m = ours.get(e.mapPosition);
        return [e.tag, m && !out.has(m.tag) ? m.tag : null];
    }));
}

/** The plan as enemy base tag -> assigned attacker tag (or null), in map order. */
export function baseOwners(war, plan) {
    if(plan.slots){const owners=new Map(byPos(war.opponent.members).map(e=>[e.tag,null]));for(const [tag,slots] of Object.entries(plan.slots))for(const slot of slots)if(slot.target&&owners.has(slot.target)&&!plan.optedOut.includes(tag))owners.set(slot.target,tag);return owners;}
    const owners = plan.strategy === 'custom'
        ? new Map(byPos(war.opponent.members).map(e => [e.tag, null]))
        : mirrorOwners(war, plan.optedOut);
    const out = new Set(plan.optedOut);
    for (const [attacker, bases] of Object.entries(plan.assignments || {})) {
        if (out.has(attacker)) continue;
        for (const b of bases) if (owners.has(b)) owners.set(b, attacker);
    }
    return owners;
}

/** Attacker tag -> [enemy base tags] from baseOwners(). */
export function targetsByAttacker(owners) {
    const map = new Map();
    for (const [base, attacker] of owners) if (attacker) map.set(attacker, [...(map.get(attacker) || []), base]);
    return map;
}

/** The smallest `assignments` that give these owners under the plan's strategy. */
export function ownersToAssignments(war, plan, owners) {
    const start = plan.strategy === 'custom' ? new Map() : mirrorOwners(war, plan.optedOut);
    const out = {};
    for (const [base, attacker] of owners) if (attacker && start.get(base) !== attacker) (out[attacker] ??= []).push(base);
    return out;
}

/** Most bases one member can be given: one per attack. */
export const MAX_TARGETS = 2;

/*
 * Bulk edits on a selection of our members. Each returns { owners, missed }:
 * the new base owners, and the selected members left without a target
 * because the base they'd move to has someone who isn't selected.
 * Opted-out members are never moved. Selected members' bases are freed
 * first, so the selection moves together.
 */
function freeSelected(war, owners, selected, optedOut) {
    const out = new Set(optedOut);
    const picked = byPos(war.clan.members).filter(m => selected.has(m.tag) && !out.has(m.tag));
    const tags = new Set(picked.map(m => m.tag));
    const next = new Map(owners);
    const before = new Map(picked.map(m => [m.tag, []]));
    for (const [b, a] of next) if (tags.has(a)) { before.get(a).push(b); next.set(b, null); }
    return { picked, next, before };
}

/** Each selected member's targets move `by` bases: up toward #1 when positive, down when negative. */
// Reserve requested destinations first, then relocate displaced owners to the
// vacated targets. Out-of-range moves retain the old target when possible.
function bulkReassign(war,owners,selected,optedOut,destinations){
    const {picked,next,before}=freeSelected(war,owners,selected,optedOut);
    const valid=new Set(war.opponent.members.map(e=>e.tag));
    const requested=new Map(), missed=[], displaced=[];
    for(const m of picked){
        const targets=destinations(m,before.get(m.tag)).filter(t=>valid.has(t)&&!requested.has(t)).slice(0,MAX_TARGETS);
        for(const t of targets)requested.set(t,m.tag);
        if(!targets.length)missed.push(m.tag);
    }
    for(const [t,m] of requested){
        const previous=next.get(t);
        if(previous&&previous!==m)displaced.push(previous);
        next.set(t,m);
    }
    const free=()=>[...next].filter(([t,m])=>!m&&valid.has(t)).map(([t])=>t);
    // Keep unselected members assigned by swapping into a vacated base.
    for(const m of displaced){const t=free().find(t=>before.size&&[...before.values()].some(list=>list.includes(t)))||free()[0];if(t)next.set(t,m);}
    // Preserve a target on boundary moves where there is still a free base.
    for(const m of missed){const t=before.get(m).find(t=>!next.get(t))||free()[0];if(t)next.set(t,m);}
    return {owners:next,missed};
}
export function moveSelected(war,owners,selected,optedOut,by){
    const pos=new Map(war.opponent.members.map(e=>[e.tag,e.mapPosition]));
    const at=new Map(war.opponent.members.map(e=>[e.mapPosition,e.tag]));
    return bulkReassign(war,owners,selected,optedOut,(m,previous)=>(previous.length?previous:[at.get(m.mapPosition)]).map(t=>at.get(pos.get(t)-by)));
}
export function mirrorSelected(war,owners,selected,optedOut){
    const at=new Map(war.opponent.members.map(e=>[e.mapPosition,e.tag]));
    return bulkReassign(war,owners,selected,optedOut,m=>[at.get(m.mapPosition)]);
}

/**
 * How to store these owners: as mirror plus changes when every mirror base
 * still has someone, otherwise as a custom plan listing every target.
 */
export function planFromOwners(war, optedOut, owners) {
    const mirror = mirrorOwners(war, optedOut);
    const coversMirror = [...mirror].every(([b, a]) => !a || owners.get(b));
    const strategy = coversMirror ? 'mirror' : 'custom';
    return { strategy, assignments: ownersToAssignments(war, { strategy, optedOut }, owners) };
}

/** One-line description: "Mirror · 2 opted out · 3 bases moved · open with ≤8 h left · …". */
export function planSummary(war, plan) {
    const owners = baseOwners(war, plan);
    const plain = mirrorOwners(war, []);
    const moved = [...owners].filter(([b, a]) => a && a !== plain.get(b)).length;
    const none = [...owners.values()].filter(a => !a).length;
    const parts = [plan.strategy === 'custom' ? 'Custom targets' : 'Mirror',
        plan.optedOut.length ? `${plan.optedOut.length} opted out` : 'nobody opted out'];
    if (moved && plan.strategy === 'mirror') parts.push(`${moved} base${moved === 1 ? '' : 's'} reassigned`);
    if (none) parts.push(`${none} base${none === 1 ? '' : 's'} unassigned`);
    return parts.join(' · ');
}

/**
 * When the attack with this order happened, from the hourly timeline: after the
 * last snapshot with a lower order and no later than the first one that includes it.
 * Returns { from, to } in ms, or null when the war has no timeline.
 */
export function attackWindow(war, order) {
    const tl = war.timeline || [];
    if (!tl.length) return null;
    let from = parseCoc(war.startTime).getTime(), to = parseCoc(war.endTime).getTime();
    for (const s of tl) {
        const t = Date.parse(s.at);
        if (s.order < order) from = Math.max(from, t);
        else { to = Math.min(to, t); break; }
    }
    return { from, to: Math.max(from, to) };
}

export const VERDICTS = {
    onTarget: { label: 'On target', tone: 'win' },
    open: { label: 'Allowed: open base', tone: 'prep' },
    free: { label: 'Freie Zielwahl', tone: 'prep' },
    cleanup: { label: 'Allowed: clean-up', tone: 'prep' },
    violation: { label: 'Violation', tone: 'loss' },
    unclear: { label: "Can't tell", tone: 'warn' },
    optedOut: { label: 'Opted out, attacked', tone: 'warn' },
    missed: { label: 'Missed attack', tone: 'loss' }
};


export const validAttackOrder=all=>all.every(x=>Number.isInteger(x.order)&&x.order>0)&&new Set(all.map(x=>x.order)).size===all.length;

/** Shared eligibility for historical checks and live recommendations. Prior attacks only. */
export function attackEligibility(raw,own,tag,nth,prior,enemyTags,reliable=true){
    const rules=cleanRules(raw||{});
    const free=reason=>({free:true,tags:new Set(enemyTags),reason,uncertain:false});
    if((nth===1&&rules.firstAttack==='free')||(nth===2&&rules.secondAttack==='free'))return free('Freie Zielwahl.');
    if(nth===2&&rules.secondAttack==='cleanup'){
        const tags=new Set(enemyTags.filter(t=>{const hits=prior.filter(a=>a.defenderTag===t);return reliable&&hits.length&&hits.every(a=>Number.isInteger(a.stars)&&a.stars>=0&&a.stars<3);}));
        return {free:false,tags,reason:'Aufräumangriff auf offene Basis.',uncertain:!reliable||prior.some(a=>!Number.isInteger(a.stars))};
    }
    if(!own.length)return free('Kein Ziel zugewiesen, freie Zielwahl.');
    const release=nth===1&&rules.targetRelease!=='never';
    if(release&&reliable&&own.every(t=>prior.some(a=>a.attackerTag!==tag&&a.defenderTag===t&&(rules.targetRelease==='any'||a.stars===3))))return free('Zugewiesene Ziele bereits fremd angegriffen – freie Zielwahl.');
    return {free:false,tags:new Set(own),reason:'Zugewiesenes Ziel.',uncertain:release&&(!reliable||(rules.targetRelease==='three'&&prior.some(a=>!Number.isInteger(a.stars))))};
}

/**
 * Checks every attack of our clan in `war` against `plan` (from effectivePlan).
 * Returns { owners, targets, rows, members, hasTimeline, ended }:
 * rows: one per attack (plus one per missed attack once the war is over) with
 * { verdict, reason }; members: per-member counts in map order.
 */
export function revisionForAttack(war,plan,attack){
    const versions=[...plan.revisions,{at:plan.updatedAt,slots:plan.slots,strategy:plan.strategy,assignments:plan.assignments,optedOut:plan.optedOut,rules:plan.rules}];
    const start=+parseCoc(war.startTime),window=attackWindow(war,attack.order);
    let selected=null;
    for(const v of versions){
        const at=Date.parse(v.at);
        if(at<=start||(window&&at<=window.from))selected=v;
        else if(window&&at>window.to)break;
        else {
            // An uncertain change to another player's slot does not invalidate
            // this attack if its own applicable rules and targets are unchanged.
            if(!selected)return null;
            const member=war.clan.members.find(m=>(m.attacks||[]).some(a=>a.order===attack.order));
            if(!member)return null;
            const nth=(member.attacks||[]).filter(a=>a.order<=attack.order).length;
            const signature=x=>{
                const rules=cleanRules({...DEFAULT_RULES,...x.rules});
                return JSON.stringify([rules.firstAttack,rules.targetRelease,rules.secondAttack,rules.planPenalty,rules.manualBinding,x.optedOut?.includes(member.tag)||false,slotOwn(x,member.tag,nth,targetsByAttacker(baseOwners(war,x)).get(member.tag)||[]),slotBinding({...x,rules},member.tag,nth)]);
            };
            if(signature(selected)!==signature(v))return null;
        }
    }
    return selected?{...selected,rules:cleanRules({...DEFAULT_RULES,...selected.rules})}:null;
}
export function classifyWar(war, plan, { now = Date.now() } = {}) {
    const owners = baseOwners(war, plan);
    const targets = targetsByAttacker(owners);
    const out = new Set(plan.optedOut);
    const ours = new Map(war.clan.members.map(m => [m.tag, m]));
    const enemy = new Map(war.opponent.members.map(e => [e.tag, e]));
    const end = parseCoc(war.endTime).getTime();
    const ended = war.state === 'warEnded' || now >= end;
    const hasTimeline = !!war.timeline?.length;
    const apm = war.attacksPerMember || 2;

    const all = war.clan.members.flatMap(m => (m.attacks || []).map(a => ({ ...a, attackerTag: m.tag }))).sort((a, b) => a.order - b.order);

    const judge = (a,m,nth,base,ownerTag) => {
        if(!enemy.has(a.defenderTag)||!Number.isInteger(a.order)||a.order<=0||!Number.isInteger(nth)||nth<1||nth>apm)
            return {verdict:'unclear',reason:'Angriffsziel oder Angriffsreihenfolge nicht eindeutig.'};
        const reliable=validAttackOrder(all);
        const version=plan.revisions?.length?revisionForAttack(war,plan,a):plan;
        if(!version)return {verdict:'unclear',reason:'Zeitpunkt der Zieländerung nicht eindeutig.'};
        if(version.optedOut?.includes(m.tag))return {verdict:'optedOut',reason:'Historische Planausnahme.'};
        const own=slotOwn(version,m.tag,nth,targetsByAttacker(baseOwners(war,version)).get(m.tag)||[]);
        const rules=slotBinding(version,m.tag,nth)&&own.length?{...version.rules,...(nth===1?{firstAttack:'assigned'}:{secondAttack:'assigned'})}:version.rules;
        const allowed=attackEligibility(rules,own,m.tag,nth,all.filter(x=>x.order<a.order),[...enemy.keys()],reliable);
        if(allowed.free)return {verdict:'free',reason:allowed.reason};
        if(allowed.tags.has(a.defenderTag))return {verdict:nth===2&&rules?.secondAttack==='cleanup'?'cleanup':'onTarget',reason:allowed.reason};
        if(allowed.uncertain||(!confirmedWarSide(war,war.clan)&&war.state==='warEnded'&&(version.rules?.targetRelease!=='never'||version.rules?.secondAttack==='cleanup')))return {verdict:'unclear',reason:'Angriffsreihenfolge oder Zielstatus nicht eindeutig.'};
        return {verdict:'violation',reason:'Angriff außerhalb der zum Angriffszeitpunkt erlaubten Ziele.'};
    };

    const rows = all.map(a => {
        const m = ours.get(a.attackerTag);
        const mine=m.attacks||[];
        const validOrder=mine.every(x=>Number.isInteger(x.order)&&x.order>0)&&new Set(mine.map(x=>x.order)).size===mine.length;
        const nth = validOrder?mine.filter(x=>x.order<=a.order).length:null;
        const base = enemy.get(a.defenderTag) || { mapPosition: '?', name: 'Unknown', tag: a.defenderTag };
        const ownerTag = owners.get(a.defenderTag) ?? null;
        return { war, attacker: m, nth, base, owner: ours.get(ownerTag) || null, attack: a, ...judge(a, m, nth, base, ownerTag) };
    });

    if (ended && confirmedWarSide(war,war.clan)) {
        for (const m of byPos(war.clan.members)) {
            for (let nth = (m.attacks || []).length + 1; nth <= apm; nth++) {
                rows.push({ war, attacker: m, nth, base: null, owner: null, attack: null, verdict: 'missed',
                    reason: nth === 1 ? `Kein Angriff ausgeführt (${apm} Angriffe verpasst).` : 'Zweiter Pflichtangriff nicht ausgeführt.' });
            }
        }
    }

    const members = byPos(war.clan.members).map(m => {
        const mine = rows.filter(r => r.attacker === m);
        const count = (...v) => mine.filter(r => v.includes(r.verdict)).length;
        return {
            tag: m.tag, name: m.name, th: m.townhallLevel, pos: m.mapPosition, optedOut: out.has(m.tag),
            targets: (plan.slots?plan.slots[m.tag]?.map(s=>s.target).filter(Boolean)||[]:targets.get(m.tag) || []).map(t => enemy.get(t)?.mapPosition),
            attacks: (m.attacks || []).length, onTarget: count('onTarget'), allowed: count('open', 'free', 'cleanup'),
            violations: count('violation'), unclear: count('unclear'), missed: count('missed'), optedOutAttacks: count('optedOut')
        };
    });
    return { owners, targets, rows, members, hasTimeline, ended };
}

/** Whether the binding target version was demonstrably in force for this attack. */
export function planAttackProven(war,stored,attack){
    if(!stored||stored.frozen||!attack)return false;
    const saved=Date.parse(stored.updatedAt),start=+parseCoc(war.startTime);
    if(!Number.isFinite(saved)||!Number.isFinite(start))return false;
    if(stored.revisions?.length)return !!revisionForAttack(war,effectivePlan(stored),attack);
    const window=attackWindow(war,attack.order);
    return saved<=start||!!(window&&Number.isFinite(window.from)&&saved<=window.from);
}

/** Report uses the same tactical classifier and management sanction; an absent
 * plan or uncertain revision must never masquerade as an enforceable target. */
export function auditWarPlan(war,stored,defaults){
    const plan=effectivePlan(stored,defaults),classified=classifyWar(war,plan);
    const confirmed=confirmedWarSide(war,war.clan);
    const penalties=lossPlanPenalties(war,stored);
    const rows=classified.rows.map(r=>r.attack&&((war.state==='warEnded'&&!confirmed)||!planAttackProven(war,stored,r.attack))?
        {...r,verdict:'unclear',reason:stored&&!stored.frozen?'Plan zum Angriffszeitpunkt nicht sicher belegt.':'Kein verbindlicher historischer Plan belegt.'}:r);
    const members=classified.members.map(m=>{
        const mine=rows.filter(r=>r.attacker.tag===m.tag),count=(...v)=>mine.filter(r=>v.includes(r.verdict)).length;
        const missed=confirmed?Math.max(0,(war.attacksPerMember||2)-m.attacks):null;
        const penalty=penalties.get(m.tag)||0;
        const slotLabels=[1,2].map(nth=>{const assigned=slotOwn(plan,m.tag,nth,classified.targets.get(m.tag)||[]);const positions=assigned.map(t=>war.opponent.members.find(e=>e.tag===t)?.mapPosition).filter(Number.isInteger);const mode=nth===1?plan.rules.firstAttack:plan.rules.secondAttack;return mode==='cleanup'?'Nur Aufräumangriff':mode==='free'&&!slotBinding(plan,m.tag,nth)?'Freie Zielwahl':positions.length?positions.map(p=>'#'+p).join(', '):'Freie Zielwahl';});
        return {...m,slotLabels,onTarget:count('onTarget'),allowed:count('open','free','cleanup'),violations:count('violation'),unclear:count('unclear'),optedOutAttacks:count('optedOut'),missed,penalty,managementEvents:confirmed?Number(missed+penalty>0):null};
    });
    return {...classified,plan,rows,members,confirmed,penalties,source:stored?.frozen?'frozen':stored?'saved':'missing'};
}

/** Management penalty only for a provable breach of a saved plan in a verified loss.
 * The last saved plan must predate the attack; a frozen default is not evidence.
 * One penalty per war, separate from actual attacks and stars. */
export function lossPlanPenalties(war,stored){
    const penalties=new Map();
    if(!stored||stored.frozen||!planApplies(war)||war.state!=='warEnded'||war.finalizedFromWarLog||
        !confirmedWarSide(war,war.clan)||!confirmedWarSide(war,war.opponent)||
        ![war.clan.stars,war.opponent.stars,war.clan.destructionPercentage,war.opponent.destructionPercentage].every(Number.isFinite))return penalties;
    const saved=Date.parse(stored.updatedAt),start=+parseCoc(war.startTime);
    if(!Number.isFinite(saved)||!Number.isFinite(start))return penalties;
    for(const row of classifyWar(war,effectivePlan(stored)).rows){
        if(row.verdict!=='violation'||!row.attack||!row.base?.tag||!war.opponent.members.some(m=>m.tag===row.base.tag))continue;
        if(!planAttackProven(war,stored,row.attack))continue;
        const effective=effectivePlan(stored);
        const rules=effective.revisions.length?revisionForAttack(war,effective,row.attack)?.rules:effective.rules;
        const mode=cleanRules(rules||{}).planPenalty;
        if(mode==='never'||mode==='loss'&&warResult(war)!=='loss')continue;
        penalties.set(row.attacker.tag,1);
    }
    return penalties;
}

/** "a", "a and b", "a, b, and c". */
const listText = (xs) => xs.length < 3 ? xs.join(' and ') : `${xs.slice(0, -1).join(', ')}, and ${xs.at(-1)}`;

/** "hit your mirror", "hit 2 down", "hit 1 up": a target `k` map positions below the attacker's own. */
export const offsetText = (k) => k === 0 ? 'hit your mirror' : `hit ${Math.abs(k)} ${k > 0 ? 'down' : 'up'}`;

/**
 * The plan as one paragraph to paste into the clan chat, e.g.
 * "Clan War plan: Ann takes enemy #22, Bo takes enemies #24 and #25. Everyone else, hit 2 down, then use the mandatory second attack on any target."
 * Members sharing the most common shift from their own position are "everyone else";
 * anyone else is named with their bases.
 */
export function planMessage(war, plan) {
    const owners = baseOwners(war, plan);
    const targets = targetsByAttacker(owners);
    const enemyPos = new Map(war.opponent.members.map(e => [e.tag, e.mapPosition]));
    const out = new Set(plan.optedOut);
    const ours = byPos(war.clan.members);
    const active = ours.filter(m => !out.has(m.tag));
    const posOf = (m) => (targets.get(m.tag) || []).map(t => enemyPos.get(t)).sort((a, b) => a - b);

    // The shift most members follow (ties: mirror first, then the smallest shift).
    const shifts = new Map();
    for (const m of active) {
        const p = posOf(m);
        if (p.length === 1) shifts.set(p[0] - m.mapPosition, (shifts.get(p[0] - m.mapPosition) || 0) + 1);
    }
    const [common] = [...shifts].sort((a, b) => b[1] - a[1] || Math.abs(a[0]) - Math.abs(b[0]) || b[0] - a[0])[0] || [0];
    const follows = (m) => { const p = posOf(m); return p.length === 1 && p[0] - m.mapPosition === common; };
    const followers = active.filter(follows);
    // A shared shift is only worth naming when at least two members follow it.
    const useCommon = followers.length >= 2 || (followers.length === active.length && followers.length > 0);

    const named = active.filter(m => !useCommon || !follows(m)).map(m => {
        const p = posOf(m);
        if (!p.length) return `${m.name} has no assigned base`;
        return `${m.name} takes ${p.length === 1 ? 'enemy' : 'enemies'} ${listText(p.map(x => `#${x}`))}`;
    });
    const sitting = ours.filter(m => out.has(m.tag)).map(m => m.name);
    const free = byPos(war.opponent.members).filter(e => !owners.get(e.tag)).map(e => `#${e.mapPosition}`);

    const parts = [];
    if (named.length) parts.push(`${listText(named)}.`);
    if (sitting.length) parts.push(`${listText(sitting)} ${sitting.length === 1 ? 'is' : 'are'} sitting this war out.`);
    if (free.length) parts.push(`${free.length === 1 ? 'Enemy' : 'Enemies'} ${listText(free)} ${free.length === 1 ? 'has' : 'have'} no assigned attacker, so anyone can hit ${free.length === 1 ? 'it' : 'them'}.`);
    if (useCommon) parts.push(`${named.length || sitting.length ? 'Everyone else' : 'Everyone'}, ${offsetText(common)}, then use the mandatory second attack on any target.`);
    else parts.push('The second attack is mandatory and may target any base.');
    return `Clan War plan: ${parts.join(' ')}`;
}
