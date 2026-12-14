import {attackSlots,slotOwn,slotBinding} from './war-slots.js';
/** Regular CW plans: two explicit attack slots per member; chronological rules and revisions. */
import { parseCoc, warResult } from './util.js';
import {confirmedWarSide} from './combat-statistics.js';

export const DEFAULT_RULES = { secondAttack: 'free', firstAttack:'assigned', targetRelease:'never', planPenalty:'loss', recommendations:true, manualBinding:'advisory',liveEdits:'allowed' };

export const byPos = (list) => [...list].sort((a, b) => a.mapPosition - b.mapPosition);

/** Plans apply to regular wars with two attacks per member. */
export const planApplies = (war) => war.kind !== 'cwl' && (war.attacksPerMember || 2) === 2;

/** Normalize only the current CW rule fields. */
function cleanRules(r) {
    return {
        firstAttack:r.firstAttack==='free'?'free':'assigned',
        targetRelease:['never','any','three'].includes(r.targetRelease)?r.targetRelease:'never',
        planPenalty:['loss','always','never'].includes(r.planPenalty)?r.planPenalty:'loss',
        recommendations:r.recommendations!==false,
        manualBinding:r.manualBinding==='binding'?'binding':'advisory',liveEdits:['allowed','second','never'].includes(r.liveEdits)?r.liveEdits:'allowed',
        secondAttack: ['free','assigned','cleanup'].includes(r.secondAttack)?r.secondAttack:'free'
    };
}

export const SECOND_ATTACK_LABELS={free:'Freie Zielwahl',assigned:'Nur zugewiesene Ziele',cleanup:'Nur Aufräumangriffe'};
export function warRuleDescription(rules,localize=x=>x){
    const mode=rules?.secondAttack||'free';
    const first=rules?.firstAttack==='free'?localize('Erster Angriff frei.'):localize('Erster Angriff auf ein zugewiesenes Ziel')+(rules?.targetRelease==='any'?localize(', frei nach Fremdangriff'):rules?.targetRelease==='three'?localize(', frei nach fremden 3★'):'')+'.';
    return first+' '+localize('Zweiter Angriff:')+' '+localize(SECOND_ATTACK_LABELS[mode]||SECOND_ATTACK_LABELS.free)+'; '+localize(mode==='assigned'?'Pflichtangriff.':'Bei Bedarf.');
}
export function effectivePlan(stored, defaults) {
    return {
        rules: cleanRules({ ...DEFAULT_RULES, ...(stored?stored.rules:defaults?.rules) }),
        slots:stored?.slots?structuredClone(stored.slots):null,
        revisions:stored?.revisions||[],
        saved: !!stored?.slots&&!stored.frozen,
        updatedAt: stored?.updatedAt || null
    };
}

/** Only a saved, chronologically proven version from before the battle can
 * constrain historical forecasts. Later edits and frozen defaults are excluded. */
export function preBattlePlan(war,stored){
    if(!stored?.slots||stored.frozen||!planApplies(war))return null;
    const start=+parseCoc(war.startTime);
    const versions=[...(stored.revisions||[]),{at:stored.updatedAt,slots:stored.slots,rules:stored.rules}];
    const times=versions.map(v=>Date.parse(v.at));
    if(!Number.isFinite(start)||times.some((t,i)=>!Number.isFinite(t)||(i>0&&t<=times[i-1])))return null;
    const v=versions.filter((v,i)=>times[i]<start).at(-1);
    return v?.slots&&v.rules?{slots:v.slots,rules:v.rules,updatedAt:v.at}:null;
}

/** Derived mirror reference and display-only base coverage. */
export function mirrorOwners(war) {
    const ours = new Map(war.clan.members.map(m => [m.mapPosition, m.tag]));
    return new Map(byPos(war.opponent.members).map(e=>[e.tag,ours.get(e.mapPosition)||null]));
}
export function baseOwners(war,plan) {
    const owners=new Map(byPos(war.opponent.members).map(e=>[e.tag,null]));
    for(const [tag,slots] of Object.entries(attackSlots(war,plan)))for(const slot of slots)if(slot.target&&owners.has(slot.target))owners.set(slot.target,tag);
    return owners;
}
/** Attacker tag -> [enemy base tags] from baseOwners(). */
export function targetsByAttacker(owners) {
    const map = new Map();
    for (const [base, attacker] of owners) if (attacker) map.set(attacker, [...(map.get(attacker) || []), base]);
    return map;
}

function freeSelected(war, owners, selected) {
    const picked = byPos(war.clan.members).filter(m => selected.has(m.tag));
    const tags = new Set(picked.map(m => m.tag));
    const next = new Map(owners);
    const before = new Map(picked.map(m => [m.tag, []]));
    for (const [b, a] of next) if (tags.has(a)) { before.get(a).push(b); next.set(b, null); }
    return { picked, next, before };
}

/** Each selected member's targets move `by` bases: up toward #1 when positive, down when negative. */
// Reserve requested destinations first, then relocate displaced owners to the
// vacated targets. Out-of-range moves retain the old target when possible.
function bulkReassign(war,owners,selected,destinations){
    const {picked,next,before}=freeSelected(war,owners,selected);
    const valid=new Set(war.opponent.members.map(e=>e.tag));
    const requested=new Map(), missed=[], displaced=[];
    for(const m of picked){
        const targets=destinations(m,before.get(m.tag)).filter(t=>valid.has(t)&&!requested.has(t)).slice(0,1);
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
export function moveSelected(war,owners,selected,by){
    const pos=new Map(war.opponent.members.map(e=>[e.tag,e.mapPosition]));
    const at=new Map(war.opponent.members.map(e=>[e.mapPosition,e.tag]));
    return bulkReassign(war,owners,selected,(m,previous)=>(previous.length?previous:[at.get(m.mapPosition)]).map(t=>at.get(pos.get(t)-by)));
}
export function mirrorSelected(war,owners,selected){
    const at=new Map(war.opponent.members.map(e=>[e.mapPosition,e.tag]));
    return bulkReassign(war,owners,selected,m=>[at.get(m.mapPosition)]);
}

/**
 * When the attack with this order happened, from the hourly timeline: after the
 * last snapshot with a lower order and no later than the first one that includes it.
 * Returns { from, to } in ms, or null when the war has no timeline.
 */
export function attackWindow(war, order) {
    const tl = war.timeline || [];
    const start=+parseCoc(war.startTime),end=+parseCoc(war.endTime);
    if(!tl.length||!Number.isInteger(order)||order<1||!Number.isFinite(start)||!Number.isFinite(end)||end<=start)return null;
    let from=start,to=end,lastTime=start,lastOrder=0;
    // Regressing counters, contradictory times or invalid snapshots cannot
    // establish a narrower legal window for a historical sanction.
    for(const snap of tl){
        const t=Date.parse(snap.at),n=snap.order;
        if(!Number.isFinite(t)||t<lastTime||!Number.isInteger(n)||n<lastOrder)return null;
        lastTime=t;lastOrder=n;
        if(t>end)continue;
        if(n<order)from=Math.max(from,t);else to=Math.min(to,t);
    }
    return from<=to?{from,to}:null;
}

export const VERDICTS = {
    onTarget: { label: 'On target', tone: 'win' },
    open: { label: 'Allowed: open base', tone: 'prep' },
    free: { label: 'Freie Zielwahl', tone: 'prep' },
    cleanup: { label: 'Allowed: clean-up', tone: 'prep' },
    violation: { label: 'Violation', tone: 'loss' },
    unclear: { label: "Can't tell", tone: 'warn' },
    missed: { label: 'Missed attack', tone: 'loss' },
    excused: { label: 'Allowed', tone: 'prep' }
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
    const versions=[...(plan.revisions||[]),{at:plan.updatedAt,slots:plan.slots,rules:plan.rules}];
    const times=versions.map(v=>Date.parse(v.at));
    if(times.some((t,i)=>!Number.isFinite(t)||i>0&&t<=times[i-1]))return null;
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
                return JSON.stringify([rules.firstAttack,rules.targetRelease,rules.secondAttack,rules.planPenalty,rules.manualBinding,slotOwn(x,member.tag,nth),slotBinding({...x,rules},member.tag,nth)]);
            };
            if(signature(selected)!==signature(v))return null;
        }
    }
    return selected?{...selected,rules:cleanRules({...DEFAULT_RULES,...selected.rules})}:null;
}
export function classifyWar(war, plan, { now = Date.now() } = {}) {
    plan={...plan,slots:attackSlots(war,plan)};
    const owners = baseOwners(war, plan);
    const targets = targetsByAttacker(owners);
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
        const own=slotOwn(version,m.tag,nth);
        if(own.some(t=>!enemy.has(t)))return {verdict:"unclear",reason:"Historisches Ziel nicht im bestätigten Gegnerkader."};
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
            tag: m.tag, name: m.name, th: m.townhallLevel, pos: m.mapPosition,
            targets: (plan.slots[m.tag]?.map(s=>s.target).filter(Boolean)||[]).map(t => enemy.get(t)?.mapPosition),
            attacks: (m.attacks || []).length, onTarget: count('onTarget'), allowed: count('open', 'free', 'cleanup'),
            violations: count('violation'), unclear: count('unclear'), missed: count('missed')
        };
    });
    return { owners, targets, rows, members, hasTimeline, ended };
}

/** Whether the binding target version was demonstrably in force for this attack. */
export function planAttackProven(war,stored,attack){
    if(!stored?.slots||stored.frozen||!attack)return false;
    const saved=Date.parse(stored.updatedAt),start=+parseCoc(war.startTime);
    if(!Number.isFinite(saved)||!Number.isFinite(start))return false;
    if(stored.revisions?.length)return !!revisionForAttack(war,effectivePlan(stored),attack);
    const window=attackWindow(war,attack.order);
    return saved<=start||!!(window&&Number.isFinite(window.from)&&saved<=window.from);
}

/** Report uses the same tactical classifier and management sanction; an absent
 * plan or uncertain revision must never masquerade as an enforceable target. */
/** Rule outcome, not physical attack usage. Null means missing outcome evidence. */
export function cwMissedAttackDecision(war,member,stored,nth){
    if(nth===1||war.kind==='cwl')return 'missed';
    if(nth!==2)return 'unclear';
    const proven=preBattlePlan(war,stored);
    const plan=proven?effectivePlan(proven):null;
    const binding=plan&&(plan.rules.secondAttack==='assigned'||slotBinding(plan,member.tag,2));
    const current=stored?.slots&&!stored.frozen?effectivePlan(stored):null;
    const currentBinding=current&&(current.rules.secondAttack==='assigned'||slotBinding(current,member.tag,2));
    // A changed binding cannot be assumed to have applied throughout the opportunity.
    if(plan&&current&&!!binding!==!!currentBinding)return 'unclear';
    if(binding)return 'missed';
    const clear=Number.isInteger(war.teamSize)&&war.teamSize>0&&war.clan?.stars===war.teamSize*3&&war.clan?.destructionPercentage===100;
    if(stored?.slots&&!stored.frozen&&!proven)return 'unclear';
    if(clear)return 'excused';
    if(![war.clan?.stars,war.opponent?.stars,war.clan?.destructionPercentage,war.opponent?.destructionPercentage].every(Number.isFinite))return 'unclear';
    return warResult(war)==='win'?'excused':'missed';
}
export function auditWarPlan(war,stored,defaults){
    const plan=effectivePlan(stored,defaults),classified=classifyWar(war,plan);
    const confirmed=confirmedWarSide(war,war.clan);
    const penalties=lossPlanPenalties(war,stored);
    const sanctionsConfirmed=confirmed&&confirmedWarSide(war,war.opponent)&&[war.clan.stars,war.opponent.stars,war.clan.destructionPercentage,war.opponent.destructionPercentage].every(Number.isFinite);
    const rows=classified.rows.map(r=>!r.attack&&r.verdict==='missed'?(()=>{const verdict=cwMissedAttackDecision(war,r.attacker,stored,r.nth);return {...r,verdict,reason:verdict==='excused'?'Optionaler Zweitangriff nicht erforderlich.':verdict==='unclear'?'Pflicht oder Kriegsergebnis nicht sicher belegt.':r.reason};})():r.attack&&((war.state==='warEnded'&&!confirmed)||!planAttackProven(war,stored,r.attack))?
        {...r,verdict:'unclear',reason:stored&&!stored.frozen?'Plan zum Angriffszeitpunkt nicht sicher belegt.':'Kein verbindlicher historischer Plan belegt.'}:{...r,provisional:!confirmed&&r.verdict==='violation'});
    const members=classified.members.map(m=>{
        const mine=rows.filter(r=>r.attacker.tag===m.tag),count=(...v)=>mine.filter(r=>v.includes(r.verdict)).length;
        const missed=confirmed?Math.max(0,(war.attacksPerMember||2)-m.attacks):null;
        const penalty=penalties.get(m.tag)||0;
        const slotLabels=[1,2].map(nth=>{const assigned=slotOwn({...plan,slots:attackSlots(war,plan)},m.tag,nth);const positions=assigned.map(t=>war.opponent.members.find(e=>e.tag===t)?.mapPosition).filter(Number.isInteger);const mode=nth===1?plan.rules.firstAttack:plan.rules.secondAttack;return mode==='cleanup'?'Nur Aufräumangriff':mode==='free'&&!slotBinding(plan,m.tag,nth)?'Freie Zielwahl':positions.length?positions.map(p=>'#'+p).join(', '):'Freie Zielwahl';});
        return {...m,slotLabels,onTarget:count('onTarget'),allowed:count('open','free','cleanup'),violations:count('violation'),unclear:count('unclear'),missed,penalty,managementEvents:confirmed?Number(count('missed')+penalty>0):null,ruleMissed:confirmed?count('missed'):null,excused:count('excused')};
    });
    return {...classified,plan,rows,members,confirmed,sanctionsConfirmed,penalties,source:stored?.frozen?'frozen':stored?'saved':'missing'};
}

/** Management penalty only for a provable breach of a saved plan in a verified loss.
 * The last saved plan must predate the attack; a frozen default is not evidence.
 * One penalty per war, separate from actual attacks and stars. */
export function lossPlanPenalties(war,stored){
    const penalties=new Map();
    if(!stored?.slots||stored.frozen||!planApplies(war)||war.state!=='warEnded'||war.finalizedFromWarLog||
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

export function cwOpenAttackCount(w,m,stored,remaining){
 if(!planApplies(w)||!Number.isInteger(remaining)||remaining<=0||!Number.isInteger(w.teamSize)||w.teamSize<=0||w.clan?.stars!==w.teamSize*3||w.clan?.destructionPercentage!==100)return remaining;
 return cwMissedAttackDecision(w,m,stored,2)==='excused'?Math.max(0,remaining-1):remaining;
}

// Keep the nominal allowance in statistics. Only the reliability denominator
// uses the commitment at battle time. Never infer the enemy's private plan.
export function requiredAllowance(w,m,stored,side=w.clan){
    const limit=w.attacksPerMember??(w.kind==='cwl'?1:2);
    const used=m.attacks?.length||0;
    if(limit!==2||used>=2||w.state!=='warEnded')return limit;
    if(side!==w.clan)return side.stars===w.teamSize*3?Math.max(1,used):limit;
    const decision=cwMissedAttackDecision(w,m,stored,2);
    if(decision==='unclear')return side.stars===w.teamSize*3&&!stored?1:null;
    return decision==='excused'?1:2;
}
