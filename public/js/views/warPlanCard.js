import {departedWarMembers} from '../war-availability.js';
import {attackSlots,slotOwn,slotBinding,slotEditable,optimizeSlots,optimizePreparation,combineStars,expectedGain} from '../war-slots.js';
import {warAttackSlots} from '../combat-statistics.js';
import {openLiveOpponent} from './liveOpponent.js';
import {openAttackMessage} from '../operational.js';
import { t as tr } from "../i18n.js";
/**
 * War plan card on the war page: who attacks which enemy base, who sat the war
 * out and the rule settings. Plans are private to the clan: signed-in clan
 * members can read them; Leaders and Co-Leaders can edit them (once a war has
 * ended, only the Leader), and saves go to the Worker for the whole clan.
 */
import { store, saveWarPlan, loadWarPlans, reloadWarPlan } from '../store.js';
import { esc, warPhase, timeAgo, fmtDate, thImg, num, chance } from '../util.js';
import { effectivePlan, baseOwners, moveSelected, mirrorSelected, planFromOwners, targetsByAttacker, planSummary, planMessage, byPos, MAX_TARGETS, mirrorOwners, SECOND_ATTACK_LABELS, warRuleDescription, attackEligibility, validAttackOrder } from '../warPlan.js';
import {bestTargets} from '../cwl-planner.js';
import { memberOdds, predictWar } from '../predict.js';



export function planCardHtml(war,{embedded=false}={}) {
    return `<section ${embedded?'style="margin-top:16px"':'class="card"'} aria-labelledby="plan-h" data-plan-card>
        <div class="card-head">
            <div><h2 class="${embedded?'sr-only':'card-title'}" id="plan-h">${tr("War plan")}</h2><p class="card-sub" data-plan-sub></p></div>
            ${store.session?.shared===true && warPhase(war) !== 'preparation' ? `<a class="btn no-print" href="#/wars/analysis/war-plan/${encodeURIComponent(war.id)}">${tr("Check violations")}</a>` : ''}
        </div>
        <div class="stack" style="gap:12px" data-plan-body></div>
        <p class="note plan-status" role="status" aria-live="polite" data-plan-status></p>
        <p class="note no-print" data-plan-signin style="margin-top:12px"></p>
    </section>`;
}


/** Shown instead of the plan when it can't be read: signed out, not a clan member, loading or failed. */
export function plansLockedHtml(state) {
    if (state === 'loading' || state === 'unloaded') return ("<p class=\"note\">" + tr("Loading war plans…") + "</p>");
    if (state === 'forbidden') return ("<p class=\"note\">" + tr("War plans are only for current clan members, and your account's player isn't in the clan right now.") + "</p>");
    if (state === 'error') return ("<p class=\"note\">" + tr("Couldn't load war plans. Use the reload button at the top to try again.") + "</p>");
    return ("<p class=\"note\"><a href=\"#/account\">" + tr("Sign in as a clan member to see war plans.") + "</a> " + tr("Who attacks which base is only shared inside the clan.") + "</p>");
}

/** store.warPlansState, treating a missing session as signed out. */
export const plansState = () => store.session ? store.warPlansState : 'signedOut';

export function targetDifficulty(m,e,odds=null){
        const shift = e.mapPosition - m.mapPosition;
        const where = shift === 0 ? 'mirror' : `${Math.abs(shift)} ${shift > 0 ? 'nach unten' : 'nach oben'}`;
        const d = m.townhallLevel - e.townhallLevel;
        const th = `TH${e.townhallLevel}${d === 0 ? ' (gleich)' : ` (${Math.abs(d)} ${d > 0 ? 'unter' : 'über'} TH${m.townhallLevel})`}`;
        const best = e.bestOpponentAttack;
        const taken = best ? (best.stars === 3 ? 'Bereits 3★' : `${best.stars}★ ${best.destructionPercentage}% bisher`) : '';
        const o = odds?.(m.tag, m.townhallLevel, e.townhallLevel,e.tag);
        if (!o) {
            const [label, tone] = ["Nur RH-Vergleich", "prep"];
            return { attacker:{tag:m.tag,name:m.name,position:m.mapPosition,th:m.townhallLevel}, label, tone, where, th, taken, odds: '', pct: null, d };
        }
        const [label, tone] = o.p3 >= 0.6 ? [tr("Easy"), 'win'] : o.p3 >= 0.3 ? [tr("Fair"), 'prep'] : o.mu >= 1.8 ? [tr("Tough"), 'warn'] : [tr("Too tough"), 'loss'];
        return { attacker:{tag:m.tag,name:m.name,position:m.mapPosition,th:m.townhallLevel}, label, tone, where, th, taken, odds: `${Math.round(o.p3 * 100)}% 3★ · ~${o.mu.toFixed(1)}★ Ø`, attacks: o.attacks, matchupAttacks:o.matchupAttacks,matchupWeight:o.matchupWeight,poolAttacks:o.poolAttacks,poolWeight:o.poolWeight, pct: Math.round(o.p3 * 100), mu: o.mu, d };
}

/** First-pass assignment: one target per available player; follow-up attacks stay free. */
export function optimizeWarTargets(war,optedOut,odds){
    if(!odds)return null;
    const players=byPos(war.clan.members).filter(m=>!optedOut.includes(m.tag)).map(m=>({tag:m.tag,th:m.townhallLevel}));
    const targets=byPos(war.opponent.members).map(m=>({tag:m.tag,th:m.townhallLevel,position:m.mapPosition}));
    const result=bestTargets(players,targets,(tag,th,target,targetTag)=>({stars:odds(tag,th,target,targetTag)?.mu??0}));
    const owners=new Map(targets.map(t=>[t.tag,null]));
    for(const a of result.assignments){const target=targets.find(t=>t.position===a.targetPosition);if(target)owners.set(target.tag,a.tag);}
    return owners;
}

/** Conditional first-target score; unassigned bases contribute zero, unknown odds remain unknown. */
export function planMetrics(war,owners,odds){
    const members=new Map(war.clan.members.map(m=>[m.tag,m]));
    const targets=new Map(war.opponent.members.map(m=>[m.tag,m]));
    const pairs=[...owners].filter(([e,m])=>targets.has(e)&&members.has(m)).map(([e,m])=>targetDifficulty(members.get(m),targets.get(e),odds));
    const known=!!odds&&pairs.every(f=>Number.isFinite(f.mu));
    return {coverage:pairs.length,stars:known?pairs.reduce((s,f)=>s+f.mu,0):null,critical:known?pairs.filter(f=>['warn','loss'].includes(f.tone)).length:null,p3:known&&pairs.length?pairs.reduce((s,f)=>s+f.pct,0)/pairs.length:null};
}
export function slotExpectedStars(war,slots,odds){
 if(!odds)return null;
 const distributions=new Map(war.opponent.members.map(b=>[b.tag,[1,0,0,0]]));
 for(const m of war.clan.members)for(const slot of slots[m.tag]||[]){
    const b=war.opponent.members.find(x=>x.tag===slot.target);if(!b)continue;
    const p=odds(m.tag,m.townhallLevel,b.townhallLevel,b.tag)?.distribution;if(!p)return null;
    distributions.set(b.tag,combineStars(distributions.get(b.tag),p));
 }
 return [...distributions.values()].reduce((s,p)=>s+p.reduce((v,n,i)=>v+i*n,0),0);
}
export function swapPlanTarget(owners,attacker,oldTarget,newTarget){
    const next=new Map(owners);
    if(next.get(oldTarget)!==attacker||!next.has(newTarget)||oldTarget===newTarget||next.get(newTarget)===attacker)return next;
    const displaced=next.get(newTarget);
    next.set(oldTarget,displaced||null);next.set(newTarget,attacker);
    return next;
}
export function planComparisonHtml(war,owners,odds,optedOut=[],slots=null){
    const a=planMetrics(war,owners,odds),b=planMetrics(war,mirrorOwners(war,optedOut),odds);
    if(slots){
        const pairs=war.clan.members.flatMap(m=>(slots[m.tag]||[]).map(s=>war.opponent.members.find(e=>e.tag===s.target)).filter(Boolean).map(e=>targetDifficulty(m,e,odds)));
        a.stars=slotExpectedStars(war,slots,odds);
        a.critical=odds&&pairs.every(f=>Number.isFinite(f.mu))?pairs.filter(f=>['warn','loss'].includes(f.tone)).length:null;
        a.p3=odds&&pairs.length&&pairs.every(f=>Number.isFinite(f.pct))?pairs.reduce((n,f)=>n+f.pct,0)/pairs.length:null;
    }
    const fmt=v=>v==null?'—':num(v,1),delta=a.stars==null||b.stars==null?null:a.stars-b.stars;
    const signed=v=>v==null?'—':(v>0?'+':'')+num(v,1);
    const tile=(label,value,sub)=>`<div class="card"><p class="note">${label}</p><strong>${value}</strong><p class="note">${sub}</p>${label==='Kritische Matchups'&&a.critical>0?'<button type="button" class="btn btn-sm" data-critical-targets>Matchups ansehen</button>':''}</div>`;
    return `<div class="kpis cw-plan-metrics">${tile(slots?'Erwartete Zielsterne':'Zielsterne (ohne Folgeangriffe)',fmt(a.stars),signed(delta)+' gegenüber Spiegel')}${tile('Zielabdeckung',a.coverage+' / '+war.teamSize,'Spiegel: '+b.coverage)}${tile('Kritische Matchups',a.critical==null?'—':a.critical,a.critical==null||b.critical==null?'Keine Prognosedaten':String(a.critical-b.critical)+' gegenüber Spiegel')}${tile('Ø Dreisternechance',a.p3==null?'—':num(a.p3,0)+'%','Über zugewiesene Ziele')}</div><div class="cw-plan-comparison"><strong>Qualität der Zielzuordnung</strong>${[['Spiegelstrategie',b.stars],['Aktueller Kriegsplan',a.stars]].map(([label,v])=>`<div class="row"><span>${label}</span><strong>${fmt(v)} ★</strong></div><div class="atk-bar"><span style="width:${v==null?0:Math.min(100,v/(war.teamSize*3)*100)}%"></span></div>`).join('')}</div><p class="note">${slots?'Erwartetes bestes Ergebnis pro Basis aus allen zugewiesenen Angriffen, einschließlich Folgeangriffen.':'Summe der erwarteten Sterne aus je einem Angriff pro zugewiesener Basis (Mehrfachziele zählen hier nur einmal).'} Alle geplanten Angriffe werden als ausgeführt angenommen. Die Endstandprognose im Dashboard und oben simuliert dagegen auch Zweitangriffe, Aufräumangriffe, Teilnahme und bestehende Ergebnisse. Die Basisprognose ist unabhängig von dieser Zielzuordnung; die zusätzliche Planprognose berücksichtigt verbindliche veröffentlichte Ziele. Die Teilnahme bleibt für alle Kriegsteilnehmer verpflichtend.</p>${war.state==='inWar'?`<p class="note">Kampfstand: ${war.opponent.members.filter(e=>e.bestOpponentAttack?.stars===3).length} / ${war.teamSize} Basen bereits mit 3★ abgeschlossen. Offene Basen werden bei Alternativvorschlägen priorisiert.</p>`:''}`;
}

/** One distinct next target per available player; maximize incremental expected stars. */
function liveTargetContext(war,plan,odds){
    
    if(warPhase(war)!=='inWar'||plan.rules.recommendations===false||!odds)return null;
    const slots=warAttackSlots(war,war.clan);
    if(!slots.players)return null;
    const prior=war.clan.members.flatMap(m=>(m.attacks||[]).map(a=>({...a,attackerTag:m.tag})));
    if(!prior.length||!validAttackOrder(prior)||prior.some(a=>!Number.isInteger(a.stars)||a.stars<0||a.stars>3))return null;
    const targets=targetsByAttacker(baseOwners(war,plan));
    const bases=war.opponent.members.map(e=>({tag:e.tag,th:e.townhallLevel,position:e.mapPosition,hit:prior.some(a=>a.defenderTag===e.tag),best:Math.max(0,...prior.filter(a=>a.defenderTag===e.tag).map(a=>a.stars))}));
    const players=slots.players.filter(m=>m.remaining>0&&!departedWarMembers(war,store.clan).has(m.tag)).map(m=>({tag:m.tag,th:m.townhallLevel,allowed:attackEligibility(slotBinding(plan,m.tag,slots.limit-m.remaining+1)?{...plan.rules,...(m.remaining===2?{firstAttack:'assigned'}:{secondAttack:'assigned'})}:plan.rules,slotOwn(plan,m.tag,slots.limit-m.remaining+1,targets.get(m.tag)||[]),m.tag,slots.limit-m.remaining+1,prior,bases.map(b=>b.tag))}));
    return {slots,players,bases};
}
export function liveTargetOptions(war,plan,odds){
    const c=liveTargetContext(war,plan,odds);if(!c)return [];
    return c.bases.filter(b=>b.best<3).map(b=>({...b,options:c.players.filter(p=>!p.allowed.uncertain&&p.allowed.tags.has(b.tag)).map(p=>{
        const m=c.slots.players.find(m=>m.tag===p.tag),slot=plan.slots?.[p.tag]?.[c.slots.limit-m.remaining];
        if(slot?.target&&(slot.manual||slot.locked)&&!(m.remaining===2&&p.allowed.free&&plan.rules.firstAttack==='assigned')&&slot.target!==b.tag)return null;
        const o=odds(p.tag,p.th,b.th,b.tag);
        if(!Array.isArray(o?.distribution)||o.distribution.length!==4)return null;
        const gain=o.distribution.reduce((n,v,i)=>n+Math.max(0,i-b.best)*v,0);
        return gain>0?{m,gain,p3:o.p3}:null;
    }).filter(Boolean).sort((a,b)=>b.gain-a.gain)})).sort((a,b)=>(b.options[0]?.gain||0)-(a.options[0]?.gain||0)||a.position-b.position);
}
function tacticalOverview(war,plan,odds){
    const phase=warPhase(war);if(!['preparation','inWar'].includes(phase))return '';
    const slots=warAttackSlots(war,war.clan,{preparation:phase==='preparation'}),departed=departedWarMembers(war,store.clan);
    const all=war.clan.members.flatMap(m=>m.attacks||[]),complete=slots.players!==null;
    const bases=war.opponent.members||[];
    const known=complete&&bases.length===war.teamSize;
    const untouched=known?bases.filter(b=>!all.some(a=>a.defenderTag===b.tag)).length:null;
    const cleanup=known?bases.filter(b=>all.some(a=>a.defenderTag===b.tag)&&!all.some(a=>a.defenderTag===b.tag&&a.stars===3)).length:null;
    const k=(label,n)=>`<div class="scout-kpi"><span class="note">${label}</span><strong>${n??'—'}</strong></div>`;
    return `<section class="card cw-tactical"><h3 class="card-title">Aktueller Handlungsbedarf</h3><div class="scout-kpis">${k('Offene Angriffe',slots.remaining)}${k('Unberührte Basen',untouched)}${k('Aufräumziele',cleanup)}</div>${departed.size?`<p class="note down">Clan verlassen: ${war.clan.members.filter(m=>departed.has(m.tag)).map(m=>esc(m.name)).join(', ')} · offene Angriffe bleiben verpflichtend.</p>`:''}</section>`;
}
function openTargetsHtml(war,plan,odds){
    const rows=liveTargetOptions(war,plan,odds);if(!rows.length)return '';
    return `<section class="card"><h3 class="card-title">Priorisierte offene Gegnerbasen</h3><p class="card-sub">Alternativen je Basis · jeweils nächster erlaubter Angriff · unverbindlich</p><div class="cw-open-targets">${rows.map(b=>{
        const enemy=war.opponent.members.find(m=>m.tag===b.tag);
        return `<details class="cw-open-target"><summary><img class="th-sm" src="${thImg(b.th)}" alt=""><span><strong>#${b.position} · ${esc(enemy?.name||'')}</strong><small class="note">RH ${b.th} · ${b.hit?b.best+'★ bisher':'Unangegriffen'}</small></span><span class="badge prep">${b.hit?'Aufräumen':'Erstangriff'}</span></summary><div class="cw-target-options">${b.options.slice(0,3).map(o=>`<div class="cw-target-option"><img class="th-sm" src="${thImg(o.m.townhallLevel)}" alt=""><div><button class="player-link" type="button" data-live-opponent="${esc(b.tag)}" data-attacker="${esc(o.m.tag)}">${esc(o.m.name)}</button><div class="scout-bar-track"><i class="scout-own" style="width:${100*o.p3}%"></i></div></div><strong>+${num(o.gain,2)} ★<small class="note">${num(o.p3*100,0)}% 3★</small></strong></div>`).join('')||'<p class="note">Kein bestätigter zulässiger Angreifer.</p>'}</div></details>`;
    }).join('')}</div></section>`;
}
export function liveRecommendations(war,plan,odds){
    const result=new Map(), context=liveTargetContext(war,plan,odds);
    if(!context)return result;
    const {slots,players,bases}=context;
    const reserved=new Set();
    for(const p of players){const m=slots.players.find(x=>x.tag===p.tag),s=plan.slots?.[p.tag]?.[slots.limit-m.remaining];if(s?.target&&(s.manual||s.locked)&&!(m.remaining===2&&p.allowed.free&&plan.rules.firstAttack==='assigned')){const b=bases.find(x=>x.tag===s.target);if(b&&p.allowed.tags.has(b.tag)){reserved.add(b.tag);p.fixed=true;}}}
    for(const group of [players.filter(p=>!p.fixed&&!p.allowed.free&&p.allowed.reason==='Zugewiesenes Ziel.'),players.filter(p=>!p.fixed&&(p.allowed.free||p.allowed.reason!=='Zugewiesenes Ziel.'))]){
        const available=bases.filter(b=>b.best<3&&!reserved.has(b.tag));
        const score=(tag,th,target,targetTag)=>{
            const p=group.find(x=>x.tag===tag),b=available.find(x=>x.tag===targetTag);
            const d=b&&p.allowed.tags.has(b.tag)&&!p.allowed.uncertain?odds(tag,th,target,targetTag)?.distribution:null;
            return {stars:Array.isArray(d)&&d.length===4?d.reduce((sum,v,i)=>sum+Math.max(0,i-b.best)*v,0):0};
        };
        for(const a of bestTargets(group,available,score).assignments){
            const b=available.find(x=>x.position===a.targetPosition);
            if(!b||a.stars<=0)continue;
            reserved.add(b.tag);result.set(a.tag,{target:b.tag,gain:a.stars,best:b.best,hit:b.hit});
        }
    }
    return result;
}
function liveAttackHtml(war,m,recommendations,plan=null){
    const recommendation=recommendations.get(m.tag),target=war.opponent.members.find(e=>e.tag===recommendation?.target);
    const actual=(m.attacks||[]).slice().sort((a,b)=>a.order-b.order).map((a,i)=>{const e=war.opponent.members.find(x=>x.tag===a.defenderTag);return `<p class="note">Angriff ${i+1}: #${e?.mapPosition??'—'} · ${a.stars??'—'}★ · ${a.destructionPercentage??'—'}%</p>`;}).join('');
    const next=target?`<div class="member-plan-target"><img class="th-sm" src="${thImg(target.townhallLevel)}" alt=""><div class="li-main"><strong>Empfohlenes nächstes Ziel</strong><button type="button" class="player-link opponent-link" data-live-opponent="${esc(target.tag)}" data-attacker="${esc(m.tag)}">#${target.mapPosition} · ${esc(target.name)}</button><p class="note">RH ${target.townhallLevel} · ${recommendation.hit? 'Aufräumen':'Erstangriff auf Basis'} · +${num(recommendation.gain,1)}★ erwartet · unverbindlich</p></div></div>`:'';
    const slots=warAttackSlots(war,war.clan);
    const player=slots.players?.find(p=>p.tag===m.tag);
    let status='';
    if(plan&&warPhase(war)==='inWar'&&player&&!plan.optedOut.includes(m.tag)){
        const prior=war.clan.members.flatMap(p=>(p.attacks||[]).map(a=>({...a,attackerTag:p.tag})));
        const own=targetsByAttacker(baseOwners(war,plan)).get(m.tag)||[];
        const allowed=attackEligibility(plan.rules,own,m.tag,slots.limit-player.remaining+1,prior,war.opponent.members.map(e=>e.tag),validAttackOrder(prior));
        status=player.remaining===0?'<span class="badge win">Beide Angriffe erledigt</span>':`<p class="note">${player.remaining} Angriff(e) offen · ${esc(allowed.uncertain?'Zielstatus nicht eindeutig':allowed.reason)}</p>`;
    }
    return actual+status+next;
}
const info=(label,help)=>`<details class="cw-info"><summary aria-label="${esc(label)} – Informationen" title="${esc(label)}">ⓘ</summary><p class="note">${esc(help)}</p></details>`;
const ruleHelp={
 firstAttack:'Zugewiesen: Erstziel ist Pflicht, sofern nicht freigegeben. Frei: jedes Ziel ist erlaubt.',
 targetRelease:'Nie: Erstziel bleibt Pflicht. Fremdangriff: bereits ein Angriff eines anderen Mitglieds genügt. Drei Sterne: erst nach fremden 3★. Nur frühere Angriffe zählen.',
 secondAttack:'Frei: jedes Ziel erlaubt. Zugewiesen: zweites Ziel ist Pflicht. Aufräumen: nur bereits angegriffene, nicht vollständig zerstörte Basen.',
 planPenalty:'Nur bestätigte Verstöße werden als verpasster Angriff gewertet: bei Niederlage, bei jedem Ergebnis oder nie. Maximal ein Bewertungsereignis pro Krieg.',
 recommendations:'Berechnet unverbindliche Ziele nach zusätzlichem Sterngewinn. Schaltet keine Verpflichtung ein.',
 manualBinding:'Empfehlung: freie Zielwahl bleibt frei. Verbindlich: eine manuelle Einzelanweisung kann freie Zielwahl aufheben; automatische Vorschläge bleiben unverbindlich.',
 liveEdits:'Erlaubt Änderungen an beiden offenen Angriffen, nur dem zweiten oder keinem. Abgeschlossene Angriffe bleiben unveränderlich.'
};
function slotRecommendations(war,plan,slots,odds){
    // No speculative follow-up recommendations before real attacks arrive.
    // Once combat starts, the common allocator recommends only the next open
    // attack, not a fictional second attack before the first has been made.
    return liveRecommendations(war,plan,odds);
}

function slotCards(war,m,plan,slots,odds,recommendations,editing=false){
 const departed=departedWarMembers(war,store.clan).has(m.tag);
 const phase=warPhase(war),actual=(m.attacks||[]).slice().sort((a,b)=>a.order-b.order);
 const all=war.clan.members.flatMap(p=>(p.attacks||[]).map(a=>({...a,attackerTag:p.tag})));
 const pair=slots[m.tag]||[{target:null},{target:null}];
 return '<div class="cw-slot-grid">'+pair.map((slot,i)=>{
    const a=actual[i],next=i===actual.length,rule=i===0?plan.rules.firstAttack:plan.rules.secondAttack;
    const allowed=attackEligibility(slotBinding(plan,m.tag,i+1)?{...plan.rules,...(i===0?{firstAttack:'assigned'}:{secondAttack:'assigned'})}:plan.rules,slotOwn({...plan,slots},m.tag,i+1,[]),m.tag,i+1,all,war.opponent.members.map(e=>e.tag),validAttackOrder(all));
    const rec=a?null:recommendations.get(m.tag+':'+i)||(next?recommendations.get(m.tag):null);
    const fixed=(slot.manual||slot.locked)&&!(i===0&&allowed.free&&plan.rules.firstAttack==='assigned')||!allowed.free&&rule==='assigned';
    const planned=slot.target&&(!all.length||!next)&&!all.some(x=>x.defenderTag===slot.target&&x.stars===3)?slot.target:null;
    const id=a?.defenderTag||(!departed&&(fixed?slot.target:phase==='preparation'?slot.target:rec?.target||planned));
    const e=war.opponent.members.find(b=>b.tag===id),f=e?targetDifficulty(m,e,odds):null;
    const editable=editing&&!departed&&slotEditable(war,plan,m,i,phase);
    const badge=a?'Erledigt':departed?'Clan verlassen':phase==='ended'?'Nicht ausgeführt':allowed.free?'Freie Zielwahl':rule==='cleanup'?'Aufräumangriff':'Verpflichtend';
    return `<div class="cw-slot ${!a&&f?.tone==='loss'?'plan-critical':''}"><div class="cw-slot-head"><strong>Angriff ${i+1}</strong><span class="badge ${a?'win':departed?'loss':'prep'}">${badge}</span></div>${e?`<div class="member-plan-target"><img class="th-sm" src="${thImg(e.townhallLevel)}" alt=""><div class="li-main"><button class="player-link opponent-link" type="button" data-live-opponent="${esc(e.tag)}" data-attacker="${esc(m.tag)}">#${e.mapPosition} · ${esc(e.name)}</button><p class="note">RH ${e.townhallLevel}</p></div>${!a&&f?`<span class="badge ${f.tone}">${esc(f.label)}</span>`:''}</div>`:departed?'<p class="note">Offener Angriff · nicht eingeplant</p>':'<p class="note">Angriffsziel frei</p>'}
    ${!a&&f?.odds?`<div class="cw-slot-forecast">${esc(f.odds)}</div>`:''}${a?`<strong>${a.stars??'—'}★ · ${a.destructionPercentage??'—'}%</strong>`:`<p class="note">${slot.manual?'Manuell zugewiesen':slot.locked?'Fixiert':rec&&id===rec.target?(rec.provisional?'Vorläufiger Folgevorschlag':'Automatischer Vorschlag')+' · +'+num(rec.gain,1)+'★ gegenüber aktuellem Stand':id&&slot.target?(rule==='cleanup'?'Geplantes Aufräumziel · nur falls zuvor angegriffen und offen':'Geplantes Ziel'):phase==='preparation'||!all.length||!next?'Empfehlung erst nach aktuellen Angriffen':'Kein zusätzliches Ziel empfohlen'}${!a&&e?.bestOpponentAttack?.stars===3?' · Bereits 3★, Ziel prüfen':''}</p>`}
    ${editable?`${allowed.free&&!slot.target?'<details class="cw-info"><summary>Optionales Ziel zuweisen</summary>':''}<label class="sr-only" for="slot-${esc(m.tag)}-${i}">Ziel Angriff ${i+1}</label><select class="select" id="slot-${esc(m.tag)}-${i}" data-slot-target="${esc(m.tag)}" data-index="${i}"><option value="">Kein festes Ziel / automatisch</option>${byPos(war.opponent.members).map(b=>`<option value="${esc(b.tag)}" ${slot.target===b.tag?'selected':''}>#${b.mapPosition} · ${esc(b.name)} · RH ${b.townhallLevel}</option>`).join('')}</select><div class="cw-slot-actions"><label><input type="checkbox" data-slot-lock="${esc(m.tag)}" data-index="${i}" ${slot.locked?'checked':''} ${!slot.target?'disabled':''}> Fixieren</label>${info('Fixieren','Schützt das Ziel bei der Optimierung. Ändert die Verpflichtung nicht; manuelle Änderungen sind weiterhin möglich.')}</div>${allowed.free&&!slot.target?'</details>':''}`:''}</div>`;
 }).join('')+'</div>';
}
export function personalSlotsHtml(war,m,plan,odds){
    const slots=attackSlots(war,plan,baseOwners(war,plan));
    return slotCards(war,m,plan,slots,odds,slotRecommendations(war,plan,slots,odds));
}
export function memberPlanHtml(war,targets,odds=null,plan=null){
    const p=plan||effectivePlan({strategy:'custom',assignments:Object.fromEntries(targets)}),slots=attackSlots(war,p,baseOwners(war,p));
    const recommendations=slotRecommendations(war,p,slots,odds);
    return '<section class="card"><h3 class="card-title">Gesamter Angriffsplan</h3><div class="member-plan-list">'+byPos(war.clan.members).map(m=>`<article class="member-plan-row"><div class="row"><img class="th-sm" src="${thImg(m.townhallLevel)}" alt=""><div class="li-main"><strong>#${m.mapPosition} · ${esc(m.name)}</strong><p class="note">RH ${m.townhallLevel}</p></div></div>${slotCards(war,m,p,slots,odds,recommendations)}</article>`).join('')+'</div></section>';
}

export function targetSummaryHtml(war,own,ids,odds=null){
    if(!own||!ids?.length)return '';
    return '<div class="stack member-target-summaries">'+ids.map(id=>{
        const m=war.opponent.members.find(x=>x.tag===id);
        if(!m)return '';
        const th=m.townhallLevel,gap=Number.isFinite(th)&&Number.isFinite(own.townhallLevel)?th-own.townhallLevel:null;
        const best=m.bestOpponentAttack;
        const fit=targetDifficulty(own,m,odds);
        const complete=warAttackSlots(war,war.clan).players!==null;
        const already=own.attacks?.some(a=>a.defenderTag===id);
        const metric=(label,value)=>`<div><span class="note">${label}</span><strong>${value}</strong></div>`;
        return `<article class="card member-target-card"><div class="row"><img class="th-img" src="${thImg(th)}" alt=""><div class="li-main"><h4 class="card-title">#${m.mapPosition} · ${esc(m.name)}</h4><p class="note">${esc(war.opponent.name||'Gegner')} · RH ${th??'—'}</p></div><button type="button" class="btn" data-live-opponent="${esc(m.tag)}" data-attacker="${esc(own.tag)}">Profil</button></div><div class="member-performance-metrics">${metric('Schwierigkeit',`<span class="badge ${fit.tone}">${esc(fit.label)}</span>${fit.odds?' · '+esc(fit.odds):''}`)}${metric('Rathausvergleich',gap==null?'—':gap===0?'Gleiches RH':(gap>0?'+':'')+gap+' RH')}${metric('Beste Zerstörung',best?num(best.destructionPercentage,0)+'%':complete?'Noch nicht angegriffen':'—')}${metric('Erzielte Sterne',best?num(best.stars)+' / 3':complete?'0 / 3':'—')}${metric('Eigener Angriff',already?'Erledigt':'Nicht erfasst')}</div></article>`;
    }).join('')+'</div>';
}

export function mountPlanCard(root, war, {readOnly=false}={}) {
    const card = root.querySelector('[data-plan-card]');
    if (!card) return;
    const $ = (s) => card.querySelector(s);
    const state = plansState();
    if (state !== 'ok') {
        $('[data-plan-sub]').textContent = tr("Private to clan members");
        $('[data-plan-body]').innerHTML = plansLockedHtml(state);
        $('[data-plan-signin]').textContent = '';
        // Signed in but not loaded yet (e.g. just signed in): load, then show the plan.
        if (state === 'unloaded' || state === 'loading') {
            loadWarPlans().then(() => { if (card.isConnected) mountPlanCard(root, war,{readOnly}); });
        }
        return;
    }
    if(readOnly||!store.session?.shared){
        const stored=store.warPlans.plans[war.id];
        const body=$('[data-plan-body]');
        $('[data-plan-sub]').textContent=warRuleDescription(effectivePlan(stored,store.warPlans.defaults).rules);
        if((!stored||stored.frozen)&&!store.session?.shared){body.innerHTML='<p class="note">Noch kein Angriffsplan freigegeben.</p>';return;}
        const targets=targetsByAttacker(baseOwners(war,effectivePlan(stored,store.warPlans.defaults)));
        if(!stored)$('[data-plan-sub]').textContent='Spiegelvorschlag · noch nicht gespeichert · '+warRuleDescription(effectivePlan(null,store.warPlans.defaults).rules);
        const tag=store.session?.tag, own=war.clan.members.find(m=>m.tag===tag);
        let odds=null;try{odds=memberOdds(war);}catch(err){console.warn('War plan odds unavailable',err);}
        
        body.innerHTML=`${store.session?.shared?tacticalOverview(war,effectivePlan(stored,store.warPlans.defaults),odds):''}${store.session?.shared?'<details class="scout-more"><summary>Planvergleich und Prognose</summary>'+planComparisonHtml(war,baseOwners(war,effectivePlan(stored,store.warPlans.defaults)),odds,stored?.optedOut||[],attackSlots(war,effectivePlan(stored,store.warPlans.defaults),baseOwners(war,effectivePlan(stored,store.warPlans.defaults))))+'</details>':''}${own?'<section class="card"><h3 class="card-title">Meine Angriffsziele</h3>'+personalSlotsHtml(war,own,effectivePlan(stored,store.warPlans.defaults),odds)+'</section>':''}${memberPlanHtml(war,targets,odds,effectivePlan(stored,store.warPlans.defaults))}${openTargetsHtml(war,effectivePlan(stored,store.warPlans.defaults),odds)}${store.session?.shared && ['preparation','inWar'].includes(warPhase(war))?'<div class="row-wrap"><a class="btn" href="#/wars/plan">Kriegsplan bearbeiten</a></div>':''}`;
        if(store.session?.shared&&warPhase(war)==='inWar'){
            const reminder=openAttackMessage(war);
            if(reminder)body.innerHTML+=`<section class="card"><h3 class="card-title">Nachricht für den Clanchat</h3><textarea class="input" rows="3" data-cw-reminder>${esc(reminder)}</textarea><button type="button" class="btn" data-cw-copy>Nachricht kopieren</button><p class="note" role="status" data-cw-copy-status></p></section>`;
        }
        body.onclick=async event=>{
            if(event.target.closest('[data-cw-copy]')){const field=body.querySelector('[data-cw-reminder]'),status=body.querySelector('[data-cw-copy-status]');try{await navigator.clipboard.writeText(field.value);status.textContent='Kopiert.';}catch{field.focus();field.select();status.textContent='Text ausgewählt – bitte manuell kopieren.';}return;}

            if(event.target.closest('[data-critical-targets]')){body.querySelector('.plan-critical')?.scrollIntoView({block:'center',behavior:'smooth'});return;}
            const button=event.target.closest('[data-live-opponent]');
            if(!button)return;
            const enemy=war.opponent.members.find(m=>m.tag===button.dataset.liveOpponent);
            const attacker=war.clan.members.find(m=>m.tag===button.dataset.attacker);
            if(enemy)openLiveOpponent(war,enemy.tag,attacker?targetDifficulty(attacker,enemy,odds):null);
        };
        return;
    }
    const ours = byPos(war.clan.members), theirs = byPos(war.opponent.members);
    const enemy = new Map(theirs.map(e => [e.tag, e]));
    const member = new Map(ours.map(m => [m.tag, m]));
    // Each member's chances against each enemy base, from the war predictor's member model.
    let odds = null;
    try { if(store.session?.shared===true) odds = memberOdds(war); } catch (err) { console.warn(tr("War plan odds unavailable"), err); }
    /** How hard enemy base `e` is for member `m`: a label, a tone and the numbers behind it. */
    const fit = (m,e) => targetDifficulty(m,e,odds);
    const fitTitle = (f) => f.odds ? `${f.matchupAttacks??0} persönliche und ${f.poolAttacks??0} vergleichbare Clanangriffe · Modellwerte bei geringer Datenbasis.` : tr("Based on the Town Hall gap only.");
    // Plans of ended wars: only the Leader may change them (the Worker enforces it too).
    const ended = () => ['ended', 'unconfirmed'].includes(warPhase(war));
    const canEdit = () => store.session?.shared === true;
    const savedNote = () => {
        const stored = store.warPlans.plans[war.id];
        if (!stored) return '<p class="note">Spiegelvorschlag · noch nicht gespeichert.</p>';
        if (stored.frozen) return ("<p class=\"note\">" + tr("No plan was saved for this war: everyone attacked their mirror base and nobody was opted out.") + "</p>");
        const when = stored.updatedAt ? `<span title="${esc(fmtDate(new Date(stored.updatedAt)))}">${esc(timeAgo(stored.updatedAt))}</span>` : '';
        return `<p class="note" data-plan-saved>${stored.updatedBy?.name ? tr("Saved by {0}", `<b>${esc(stored.updatedBy.name)}</b>`) : tr("Saved")}${when ? `, ${when}` : ''}.</p>`;
    };

    let draft = effectivePlan(store.warPlans.plans[war.id], store.warPlans.defaults);
    if(warPhase(war)==='preparation'||warPhase(war)==='inWar')draft.optedOut=[];
    // The editor works on "who has which base" and turns it back into a plan on every change.
    let owners = baseOwners(war, draft);
    let dirty = false;
    let rulesOpen=false, ruleScope='current', defaultRules=effectivePlan(null,store.warPlans.defaults).rules, rulesStatus='';
    const rulesEditable=()=>warPhase(war)==='preparation';
    const fields=[
        ['firstAttack','Erster Angriff',{assigned:'Zugewiesenes Ziel verpflichtend',free:'Freie Zielwahl'}],
        ['targetRelease','Freigabe des Erstangriffs',{never:'Keine automatische Freigabe',any:'Nach jedem Fremdangriff',three:'Nach fremden 3 Sternen'}],
        ['secondAttack','Zweiter Angriff',SECOND_ATTACK_LABELS],
        ['planPenalty','Bewertung von Planverstößen',{loss:'Nur bei Niederlage',always:'Bei jedem Kriegsergebnis',never:'Keine negative Bewertung'}],
        ['recommendations','Dynamische Zielempfehlungen',{true:'Aktiv',false:'Deaktiviert'}],
        ['manualBinding','Manuelle Zielzuweisung bei freier Wahl',{advisory:'Unverbindliche Empfehlung',binding:'Verbindliche Einzelanweisung'}],
        ['liveEdits','Zieländerungen in der Kampfphase',{allowed:'Beide offenen Angriffe',second:'Nur Zweitangriff',never:'Keine Änderungen'}]
    ];
    const controls=(scope,rules,disabled)=>fields.filter(([k])=>k!=='targetRelease'||rules.firstAttack==='assigned').map(([key,label,values])=>`<div class="cw-rule-item"><div class="cw-rule-label"><label for="cw-rule-${scope}-${key}">${label}</label>${info(label,ruleHelp[key])}</div><select class="select" id="cw-rule-${scope}-${key}" data-cw-rule="${scope}" data-rule-key="${key}" ${disabled?'disabled':''}>${Object.entries(values).map(([v,l])=>`<option value="${v}" ${v===String(rules[key])?'selected':''}>${esc(l)}</option>`).join('')}</select></div>`).join('');
    const rulesPanel=()=>`<details class="cw-rules-panel" data-cw-rules ${rulesOpen?'open':''}>
        <summary><strong>2 · Kriegsregeln</strong><span class="note">${esc(warRuleDescription(draft.rules))}</span></summary>
        <div class="cw-rules-content"><div class="row-wrap" role="group" aria-label="Regelbereich"><button type="button" class="btn ${ruleScope==='current'?'btn-primary':''}" data-plan-act="rulesCurrent" aria-pressed="${ruleScope==='current'}">Dieser Krieg</button><button type="button" class="btn ${ruleScope==='default'?'btn-primary':''}" data-plan-act="rulesDefault" aria-pressed="${ruleScope==='default'}">Clanstandard</button></div>
        <p class="note">${ruleScope==='current'?'Gilt nur für diesen Krieg. Bei freier Zielwahl sind Vorschläge unverbindlich, sofern keine verbindliche Einzelanweisung erlaubt ist.':'Gilt ausschließlich für zukünftige Kriege. Bereits bestehende Kriege behalten ihre Regeln.'}</p>
        <div class="cw-rule-items">${controls(ruleScope,ruleScope==='current'?draft.rules:defaultRules,ruleScope==='current'&&!rulesEditable())}</div>
        ${ruleScope==='default'?'<button type="button" class="btn btn-primary" data-plan-act="saveDefaults">Clanstandard speichern</button>':`<p class="note">${rulesEditable()?'Änderungen werden zusammen mit dem Kriegsplan gespeichert.':'Regeln sind nach Kampfbeginn gesperrt.'}</p>`}
        <p class="note" role="status" data-cw-rule-status>${esc(rulesStatus)}</p></div></details>`;

    let replaceTarget=null, activeOpener=null;
    let menuFor = null;   // member whose "Add target" menu is open
    // Bulk edits: the selected members, the last checkbox clicked (for Shift-click ranges)
    // and the move controls' values.
    const selected = new Set();
    let rangeFrom=ours[0]?.mapPosition,rangeTo=ours.at(-1)?.mapPosition;
    let lastPicked = null, moveDir = 'up', moveBy = 1;

    const setStatus = (text, tone = '') => {
        const el = $('[data-plan-status]');
        el.textContent = text;
        el.className = `note plan-status ${tone}`;
    };
    const commit = (focus) => {
        if(!draft.slots)Object.assign(draft, planFromOwners(war, draft.optedOut, owners));else owners=baseOwners(war,draft);
        if (!dirty) setStatus(tr("Unsaved changes."));
        dirty = true;
        draw(focus);
    };
    let message = null;   // the clan-chat message as edited here (null: generated)
    const reset = (plan) => { draft = plan; if(['preparation','inWar'].includes(warPhase(war)))draft.optedOut=[]; owners = baseOwners(war, draft); message = null; };


    /** A chosen target in a member's Targets field; editors get an × to remove it. */
    const targetChip = (m, e, editing) => `<div class="cw-target-action-row"><span class="tf-chip" title="#${e.mapPosition} ${esc(e.name)} · TH${e.townhallLevel} · ${esc(fit(m, e).label)}">
            <span class="tf-dot ${fit(m, e).tone}" aria-hidden="true"></span>
            <button type="button" class="player-link tf-chip-text" data-live-opponent="${esc(e.tag)}" data-attacker="${esc(m.tag)}">#${e.mapPosition} ${esc(e.name)}</button>
            ${editing ? `<button type="button" class="tf-remove" data-remove="${esc(e.tag)}" data-member="${esc(m.tag)}" aria-label="Entferne #${e.mapPosition} ${esc(e.name)} von ${esc(m.name)}">×</button>` : ''}
        </span>${editing ? `<button type="button" class="cw-target-change" data-tf-open="${esc(m.tag)}" data-replace="${esc(e.tag)}" aria-haspopup="listbox" aria-expanded="false" aria-label="Alternative für #${e.mapPosition} wählen">Ändern</button>` : ''}</div>`;

    const active = () => ours.filter(m => !departedWarMembers(war,store.clan).has(m.tag));
    const selectRange = () => {
        const [a,b] = [rangeFrom,rangeTo].sort((x,y)=>x-y);
        selected.clear();
        for(const m of active()) if(m.mapPosition>=a && m.mapPosition<=b) selected.add(m.tag);
        lastPicked=null;
    };
    const nameList = (tags) => tags.map(t => { const m = member.get(t); return `#${m.mapPosition} ${m.name}`; }).join(', ');

    /** Range picker and the actions for the selected members. */
    const bulkBar = () => {
        const n = [...selected].filter(t => !draft.optedOut.includes(t)).length;
        const posOptions = (sel) => ours.map(m => `<option value="${m.mapPosition}" ${m.mapPosition === sel ? 'selected' : ''}>#${m.mapPosition}</option>`).join('');
        const dis = n ? '' : 'disabled';
        return `<div class="plan-bulk" role="group" aria-label="${tr("Change several members at once")}">
            <div class="plan-bulk-row">
                <span class="plan-bulk-count" aria-live="polite">${n ? `<b>${n}</b> ausgewählt` : "Positionsbereich auswählen oder Spieler markieren"}</span>
                <span class="plan-bulk-range">
                    <label><span class="sr-only">${tr("Select from position")}</span><select class="select" data-range="from">${posOptions(rangeFrom)}</select></label>
                    <span class="muted">bis</span>
                    <label><span class="sr-only">${tr("Select to position")}</span><select class="select" data-range="to">${posOptions(rangeTo)}</select></label>
                    <button type="button" class="btn btn-sm" data-plan-act="range" aria-label="${tr("Select members in this range")}">${tr("Select")}</button><button type="button" class="btn btn-sm" data-plan-act="clearSelection" ${dis}>Auswahl aufheben</button>
                </span>
            </div>
            <div class="plan-bulk-row">
                <label><span class="sr-only">${tr("Direction")}</span><select class="select" data-move="dir" ${dis}>
                    <option value="up" ${moveDir === 'up' ? 'selected' : ''}>${tr("Move up")}</option>
                    <option value="down" ${moveDir === 'down' ? 'selected' : ''}>${tr("Move down")}</option></select></label>
                <label class="plan-bulk-by"><span>um</span><input class="input input-num" type="number" min="1" max="${war.teamSize - 1}" step="1" data-move="by" value="${moveBy}" ${dis} aria-label="${tr("Number of bases")}"></label>
                <button type="button" class="btn btn-sm" data-plan-act="move" ${dis}>${tr("Apply")}</button>
                <button type="button" class="btn btn-sm" data-plan-act="mirrorSel" ${dis}>${tr("Reset to mirror")}</button>
            </div>
        </div>`;
    };

    const targetsTable = (editing) => {
        const recommendations=dirty?new Map():liveRecommendations(war,draft,odds);
        const targets = targetsByAttacker(owners);
        const out = departedWarMembers(war,store.clan);
        const free = theirs.filter(e => !owners.get(e.tag));
        const rows = ours.map(m => {
            const mine = (targets.get(m.tag) || []).map(t => enemy.get(t)).filter(Boolean).sort((a, b) => a.mapPosition - b.mapPosition);
            const isOut = out.has(m.tag);
            const optCell = editing
                ? `<label class="plan-opt"><input type="checkbox" class="check-input" data-opt="${esc(m.tag)}" ${isOut ? 'checked' : ''} aria-label="${esc(m.name)} setzt aus"></label>`
                : isOut ? ("<span class=\"badge warn\">" + tr("Opted out") + "</span>") : '<span class="muted">—</span>';
            const canAdd = editing && !isOut && mine.length < MAX_TARGETS && free.some(e=>e.bestOpponentAttack?.stars!==3);
            const field = isOut ? ("<span class=\"muted\">" + tr("Sitting out") + "</span>")
                : `<div class="tf${editing ? ' editing' : ''}">
                    ${mine.map(e => {const f=fit(m,e);return '<div class="cw-plan-target-group">'+targetChip(m,e,editing)+'<div class="cw-plan-target-mobile note">RH '+e.townhallLevel+' · '+esc(f.where==='mirror'?'Spiegel':f.where)+' · '+esc(f.odds||'Keine Prognosedaten')+' · '+esc(f.label)+' '+esc(f.taken||'')+'<br>'+esc(fitTitle(f))+'</div></div>';}).join('')}
                    ${!mine.length && !canAdd ? ("<span class=\"down\">" + tr("No target") + "</span>") : ''}
                    ${canAdd ? `<button type="button" class="tf-add" data-tf-open="${esc(m.tag)}" aria-haspopup="listbox" aria-expanded="${menuFor === m.tag}" aria-label="Ziel hinzufügen für #${m.mapPosition} ${esc(m.name)}">${tr("+ Add target")}</button>` : ''}
                </div>`;
            // One line per target in each detail column, level with its chip.
            const lines = (fn) => `<div class="plan-lines">${mine.map(e => `<div class="plan-line">${fn(e, fit(m, e))}</div>`).join('')}</div>`;
            const thLine = (e, f) => `TH${e.townhallLevel}${f.d ? ` <span class="${f.d < 0 ? 'down' : 'muted'}">(${f.d < 0 ? '+' : '−'}${Math.abs(f.d)})</span>` : ''}`;
            const p3Line = (e, f) => `<span class="plan-p3 ${f.tone}" title="${esc(`${f.label}. ${f.odds || tr("No attack history.")}${f.taken ? ` · ${f.taken}` : ''}. ${fitTitle(f)}`)}">${f.pct == null ? '—' : `${f.pct}%`}</span>`;
            const selCell = editing ? `<td class="center" data-label="Auswahl"><input type="checkbox" class="check-input" data-sel="${esc(m.tag)}" ${selected.has(m.tag) && !isOut ? 'checked' : ''} ${isOut ? 'disabled' : ''} aria-label="Auswählen #${m.mapPosition} ${esc(m.name)}"></td>` : '';
            return `<tr class="${isOut ? 'plan-out' : ''}${mine.some(e=>['warn','loss'].includes(fit(m,e).tone))?' plan-critical':''}${selected.has(m.tag) && !isOut ? ' plan-sel' : ''}">
                ${selCell}
                <td class="num plan-pos" data-label="Position">${m.mapPosition}</td>
                <td class="name sticky-col">${esc(m.name)}</td>
                <td class="num plan-th" data-label="Eigenes RH">${m.townhallLevel}</td>
                <td class="center plan-optcell" data-label="Setzt aus">${optCell}</td>
                <td class="plan-targets" data-label="Ziele">${field}${liveAttackHtml(war,m,recommendations,draft)}</td>
                <td class="plan-c plan-c-th" data-label="Gegner-RH">${isOut ? '' : lines(thLine)}</td>
                <td class="plan-c plan-c-shift" data-label="Vom Spiegel">${isOut ? '' : lines((e, f) => f.where === 'mirror' ? tr("Mirror") : esc(f.where))}</td>
                <td class="plan-c plan-c-p3 num" data-label="3★ Chance">${isOut ? '' : lines(p3Line)}</td>
                <td class="plan-c plan-c-avg num" data-label="Ø Sterne">${isOut ? '' : lines((e, f) => f.mu == null ? '—' : `${f.mu.toFixed(1)}★`)}</td>
                <td class="plan-c plan-c-rate" data-label="Bewertung">${isOut ? '' : lines((e, f) => `<span class="badge ${f.tone}">${f.label}</span>${f.taken ? ` <span class="muted">${esc(f.taken)}</span>` : ''}`)}</td>
            </tr>`;
        }).join('');
        return `<div class="table-wrap" data-plan-scroll><table class="table plan-table${editing ? ' editing' : ''}">
                <caption class="sr-only">${tr("Our line-up and each member's targets")}</caption>
                <thead><tr>${editing ? (() => {
                    const n = active().filter(m => selected.has(m.tag)).length, all = active().length;
                    return `<th scope="col" class="center"><input type="checkbox" class="check-input" data-sel-all ${n && n === all ? 'checked' : ''} ${n && n < all ? 'data-mixed' : ''} aria-label="${tr("Select everyone who isn't setzt aus")}"></th>`;
                })() : ''}<th scope="col" class="num plan-pos">${tr("Pos")}</th><th scope="col" class="sticky-col">${tr("Name")}</th><th scope="col" class="num plan-th">TH</th><th scope="col" class="center">${tr("Out")}</th><th scope="col">${tr("Targets")}</th><th scope="col" class="plan-c-th">${tr("Their TH")}</th><th scope="col" class="plan-c-shift">${tr("From mirror")}</th><th scope="col" class="num plan-c-p3" title="${tr("Chance of three stars")}">3★</th><th scope="col" class="num plan-c-avg" title="${tr("Average stars expected for this member on this base")}">${tr("Avg ★")}</th><th scope="col" class="plan-c-rate">${tr("Rating")}</th></tr></thead>
                <tbody>${rows}</tbody>
            </table></div>
            ${free.length ? `<div class="plan-free">
                <p class="plan-free-title"><span class="badge warn">${free.length}</span> ${tr("Enemy bases without an attacker")}</p>
                <div class="table-wrap"><table class="table">
                    <caption class="sr-only">${tr("Enemy bases without an attacker")}</caption>
                    <thead><tr><th scope="col" class="num">${tr("Pos")}</th><th scope="col">${tr("Name")}</th><th scope="col" class="num">TH</th></tr></thead>
                    <tbody>${free.map(e => `<tr><td class="num">${e.mapPosition}</td><td class="name">${esc(e.name)}</td><td class="num">${e.townhallLevel}</td></tr>`).join('')}</tbody>
                </table></div>
            </div>` : ''}`;
    };

    /*
     * The "Add target" menu floats over the page (fixed position), so it isn't
     * cut off by the table's sideways scroll and doesn't push rows down.
     */
    const menu = document.createElement('div');
    menu.className = 'tf-menu';
    menu.setAttribute('role', 'listbox');
    menu.hidden = true;
    card.append(menu);
    const closeMenu = (refocus = true) => {
        if (!menuFor) return;
        const tag = menuFor;
        menuFor = null;
        menu.hidden = true;
        const btn = activeOpener;
        activeOpener=null;
        btn?.setAttribute('aria-expanded', 'false');
        if (refocus) btn?.focus();
    };
    /** Under the button, or above it when there isn't room; kept on screen. */
    const place = (btn) => {
        const r = btn.getBoundingClientRect(), w = Math.min(360, innerWidth - 16);
        menu.style.width = `${w}px`;
        menu.style.left = `${Math.max(8, Math.min(r.left, innerWidth - w - 8))}px`;
        const h = menu.offsetHeight, below = innerHeight - r.bottom - 8;
        menu.style.top = `${below >= Math.min(h, 240) || r.top < below ? r.bottom + 4 : Math.max(8, r.top - h - 4)}px`;
    };
    const openMenu = (btn) => {
        const m = member.get(btn.dataset.tfOpen);
        replaceTarget=btn.dataset.replace||null;
        activeOpener=btn;
        const free = theirs.filter(e => replaceTarget ? owners.get(e.tag)!==m.tag && e.bestOpponentAttack?.stars!==3 : !owners.get(e.tag) && e.bestOpponentAttack?.stars!==3);
        menuFor = m.tag;
        btn.setAttribute('aria-expanded', 'true');
        menu.setAttribute('aria-label', `Alternative Ziele für #${m.mapPosition} ${m.name}`);
        menu.innerHTML = (free.length?'':'<p class="note">Keine offenen Alternativen verfügbar.</p>')+free.map(e => {
            const f = fit(m, e);
            const next=replaceTarget?swapPlanTarget(owners,m.tag,replaceTarget,e.tag):new Map(owners).set(e.tag,m.tag);
            const a=planMetrics(war,owners,odds).stars,b=planMetrics(war,next,odds).stars;
            const impact=a==null||b==null?'':`Zielsterne: ${b-a>=0?'+':''}${num(b-a,1)} ★`;
            const displaced=replaceTarget?member.get(owners.get(e.tag)):null;
            return `<button type="button" role="option" class="tf-option" data-choose="${esc(e.tag)}" title="${esc(fitTitle(f))}">
                <span class="tf-opt-pos">#${e.mapPosition}</span>
                <span class="tf-opt-main"><span class="tf-opt-name">${esc(e.name)}</span><span class="tf-opt-sub">${esc([`TH${e.townhallLevel}`, f.where, f.odds, f.taken, impact, displaced?'Tausch mit '+displaced.name:''].filter(Boolean).join(' · '))}</span></span>
                <span class="badge ${f.tone}">${f.label}</span>
            </button>`;
        }).join('');
        menu.hidden = false;
        place(btn);
        // Start on the free base closest to the member's own position.
        const near = free.reduce((a, e) => Math.abs(e.mapPosition - m.mapPosition) < Math.abs(a.mapPosition - m.mapPosition) ? e : a, free[0]);
        const opt = near && menu.querySelector(`[data-choose="${near.tag}"]`);
        opt?.focus({ preventScroll: true });
        if (opt) menu.scrollTop = Math.max(0, opt.offsetTop - 4);
    };
    menu.addEventListener('click', (e) => {
        const opt = e.target.closest('[data-choose]');
        if (!opt || !menuFor) return;
        const tag = menuFor;
        closeMenu(false);
        owners=replaceTarget?swapPlanTarget(owners,tag,replaceTarget,opt.dataset.choose):new Map(owners).set(opt.dataset.choose,tag);
        replaceTarget=null;
        commit(`[data-tf-open="${tag}"], [data-member="${tag}"][data-remove]`);
    });
    menu.addEventListener('keydown', (e) => {
        const opts = [...menu.querySelectorAll('.tf-option')];
        const i = opts.indexOf(document.activeElement);
        if (e.key === 'ArrowDown') { e.preventDefault(); opts[Math.min(opts.length - 1, i + 1)]?.focus(); }
        else if (e.key === 'ArrowUp') { e.preventDefault(); opts[Math.max(0, i - 1)]?.focus(); }
        else if (e.key === 'Home') { e.preventDefault(); opts[0]?.focus(); }
        else if (e.key === 'End') { e.preventDefault(); opts.at(-1)?.focus(); }
        else if (e.key === 'Escape' || e.key === 'Tab') { if (e.key === 'Escape') e.preventDefault(); closeMenu(e.key === 'Escape'); }
    });
    // Close when clicking elsewhere. On scroll or resize (phones resize as the
    // address bar moves) the menu follows its button, closing once it's off screen.
    const onDocClick = (e) => { if (menuFor && !menu.contains(e.target) && !e.target.closest('[data-tf-open]')) closeMenu(false); };
    const onMove = (e) => {
        if (!menuFor || (e.target instanceof Node && menu.contains(e.target))) return;
        const btn = activeOpener;
        const r = btn?.getBoundingClientRect();
        if (!r || r.bottom < 0 || r.top > innerHeight || r.right < 0 || r.left > innerWidth) closeMenu(false);
        else place(btn);
    };
    document.addEventListener('click', onDocClick, true);
    document.addEventListener('scroll', onMove, true);
    addEventListener('resize', onMove);
    const stopWatching = () => {
        document.removeEventListener('click', onDocClick, true);
        document.removeEventListener('scroll', onMove, true);
        removeEventListener('resize', onMove);
    };

    /** The saved plan as one paragraph for the clan chat, editable before copying. */
    const messageBox = () => {
        const stored = store.warPlans.plans[war.id];
        const live=warPhase(war)==='inWar';
        const reminder=live?openAttackMessage(war):null;
        if(ended())return '';
        if(live&&reminder===null)return '<p class="note">Offene Angriffe können aktuell nicht zuverlässig ermittelt werden.</p>';
        if(live&&!reminder)return '<p class="note">Alle Angriffe erledigt.</p>';
        if(!live&&(!stored||stored.frozen))return '';
        if (!live&&dirty) return ("<p class=\"note\">" + tr("Save the plan to get a message for the clan chat.") + "</p>");
        const text = message ?? (live?reminder:'Clankriegsplan: '+active().map(m=>'@'+m.name+': '+attackSlots(war,draft,owners)[m.tag].map((s,i)=>'A'+(i+1)+' '+(s.target?'#'+enemy.get(s.target)?.mapPosition:'frei')).join(', ')).join('; ')+'. '+warRuleDescription(draft.rules));
        return `<div class="plan-msg">
            <label class="plan-msg-title" for="plan-msg-${esc(war.id)}">${live?'Erinnerung an offene Angriffe':tr("Message for the clan chat")}</label>
            <textarea class="input plan-msg-text" id="plan-msg-${esc(war.id)}" rows="4" data-plan-msg spellcheck="false">${esc(text)}</textarea>
            <div class="row-wrap">
                <button type="button" class="btn btn-primary" data-plan-act="copy">${tr("Copy message")}</button>
                <button type="button" class="btn" data-plan-act="msgReset" ${message == null ? 'hidden' : ''}>${tr("Reset text")}</button>
            </div>
        </div>`;
    };

    /** The message box grows to show the whole paragraph. */
    const fitMessage = () => {
        const box = card.querySelector('[data-plan-msg]');
        if (box) { box.style.height = 'auto'; box.style.height = `${box.scrollHeight + 2}px`; }
    };

    let strategyMode='balanced';
    const slotEditor=()=>{
        const slots=attackSlots(war,draft,owners),recs=dirty?new Map():slotRecommendations(war,draft,slots,odds);
        const first=Object.entries(slots).filter(([tag])=>!departedWarMembers(war,store.clan).has(tag)).map(([,s])=>s[0].target).filter(Boolean);
        const duplicates=[...new Set(first.filter((t,i)=>first.indexOf(t)!==i))];
        const warning=duplicates.length?'<p class="note down">Doppelte Erstziele: '+duplicates.map(t=>'#'+(enemy.get(t)?.mapPosition??'?')).join(', ')+'. Bitte prüfen. Manuell fixierte Ziele werden nicht automatisch verändert.</p>':'';
        return warning+'<div class="member-plan-list">'+ours.map(m=>`<article class="member-plan-row"><div class="row"><img class="th-sm" src="${thImg(m.townhallLevel)}" alt=""><div class="li-main"><strong>#${m.mapPosition} · ${esc(m.name)}</strong><p class="note">RH ${m.townhallLevel}</p></div>${rulesEditable()?`<label><input type="checkbox" data-sel="${esc(m.tag)}" ${selected.has(m.tag)?'checked':''} ${departedWarMembers(war,store.clan).has(m.tag)?'disabled':''}> Auswahl</label>`:''}</div>${slotCards(war,m,draft,slots,odds,recs,true)}</article>`).join('')+'</div>';
    };
    const strategySummary=()=> {
        const slots=attackSlots(war,draft,owners), count=Object.values(slots).flat(), coverage=new Set(count.map(s=>s.target).filter(Boolean)).size;
        const expected=slotExpectedStars(war,slots,odds);
        const tile=(label,value,sub)=>`<div class="scout-kpi"><span class="note">${label}</span><strong>${value}</strong><small class="note">${sub}</small></div>`;
        const choices=[['mirror','Spiegel','Eigene Nummer als Erstziel.'],['balanced','Ausgewogen','Optimiert die Erstziele gleichmäßig; freie Zweitangriffe bleiben offen.'],['max','Maximale Sterneausbeute','Verteilt Erst- und Folgeziele nach zusätzlichem erwartetem Sterngewinn. Ohne Mehrwert bleiben Angriffe frei.']];
        return `<section class="cw-editor-step"><h3 class="card-title">1 · Strategie und Zielabdeckung</h3>${warPhase(war)==='preparation'&&odds?`<p class="card-sub">Strategie wählen und Vorschlag berechnen. Erst Speichern veröffentlicht den Plan.</p><div class="cw-strategy-grid" role="group" aria-label="Planungsstrategie">${choices.map(([value,label,desc])=>`<button type="button" class="cw-strategy-choice" data-plan-act="strategy" data-strategy="${value}" aria-pressed="${strategyMode===value}"><strong>${label}</strong><span class="note">${desc}</span></button>`).join('')}</div><button type="button" class="btn btn-primary" data-plan-act="optimize">Zielvorschlag berechnen</button>`:'<p class="note">In der Kampfphase werden nur zulässige offene Angriffsplätze manuell geändert.</p>'}
        <div class="scout-kpis">${tile('Zielabdeckung',coverage+' / '+war.teamSize,'Unterschiedliche Gegnerbasen')}${tile('Zugewiesene Angriffe',count.filter(s=>s.target).length+' / '+count.length,'Beide Angriffsplätze')}${tile('Erwartete Zielsterne',expected==null?'—':num(expected,1)+' ★','Geplante Ziele, keine Endstandprognose')}</div><details class="scout-more"><summary>Spiegelvergleich und Prognosedetails</summary>${planComparisonHtml(war,owners,odds,draft.optedOut,slots)}</details>${['preparation','inWar'].includes(warPhase(war))&&odds?'<div class="row-wrap"><button type="button" class="btn" data-plan-act="forecast">Planprognose berechnen</button><span class="note">Vergleicht den aktuellen Entwurf mit freier Zielwahl; ohne Veröffentlichung.</span></div><div data-draft-forecast aria-live="polite"></div>':''}</section>`;
    };

    const draw = (focus) => {
        if (!card.isConnected) { stopWatching(); return; }
        rulesOpen=card.querySelector('[data-cw-rules]')?.open??rulesOpen;
        const bulkOpen=card.querySelector('[data-bulk-panel]')?.open??false;
        closeMenu(false);
        // Re-rendering would jump the table back to its left edge and move the page; keep both.
        const sx = card.querySelector('[data-plan-scroll]')?.scrollLeft || 0;
        const y = scrollY;
        const editing = canEdit();
        $('[data-plan-sub]').textContent = (draft.strategy==='custom'?'Individuelle Ziele':'Spiegelstrategie')+' · '+ours.length+' Kriegsteilnehmer';
        $('[data-plan-body]').innerHTML = `
            ${savedNote()}
            ${strategySummary()}
            ${editing?rulesPanel():''}
            <section data-plan-details>
                <h3 class="card-title">3 · Angriffsziele</h3>
                <div class="stack" style="gap:12px">
                    ${editing ? `
                        <p class="note">Jeden Angriff separat planen. Fixierte Ziele bleiben bei der automatischen Planung erhalten. Manuelle Zuweisungen in der Kampfphase bleiben bis zur Freigabe bestehen. ${esc(warRuleDescription(draft.rules))}</p>
                        ` : ''}
                    ${rulesEditable()?'<details class="scout-more" data-bulk-panel><summary>Mehrere Erstziele bearbeiten</summary>'+bulkBar()+'<p class="note">Mehrfachbearbeitung betrifft nur Erstziele.</p><p class="note" data-bulk-status></p></details>':''}
                    ${slotEditor()}
                    ${editing ? `<div class="cw-editor-save"><div class="row-wrap">
                            <button type="button" class="btn btn-primary" data-plan-act="save">${tr("Save plan")}</button>
                            <span class="note">${dirty?'Ungespeicherte Änderungen':'Keine ungespeicherten Änderungen'}</span>
                            ${dirty ? ("<button type=\"button\" class=\"btn\" data-plan-act=\"undo\">" + tr("Undo changes") + "</button>") : ''}
                        </div></div>` : ''}
                </div>
            </section>
            ${messageBox()}`;
        $('[data-plan-signin]').textContent = editing ? tr("Editing as administrator.") : '';
        // Some but not all selected: show the top box as partly ticked.
        const bp=card.querySelector('[data-bulk-panel]');if(bp)bp.open=bulkOpen;
        const all = card.querySelector('[data-sel-all]');
        if (all) all.indeterminate = all.hasAttribute('data-mixed');
        fitMessage();
        const wrap = card.querySelector('[data-plan-scroll]');
        if (wrap) wrap.scrollLeft = sx;
        if (focus) card.querySelector(focus)?.focus({ preventScroll: true });
        if (scrollY !== y) scrollTo(scrollX, y);
    };

    // All controls are re-rendered on change, so listen once on the card.

    card.addEventListener('input', (e) => {
        if (!e.target.matches('[data-plan-msg]')) return;
        message = e.target.value;
        fitMessage();
        const undo = card.querySelector('[data-plan-act="msgReset"]');
        if (undo) undo.hidden = false;
    });
    card.addEventListener('change', (e) => {
        const t = e.target;
        if(t.matches('[data-slot-strategy]')){strategyMode=t.value;return;}
        if(t.dataset.slotTarget||t.dataset.slotLock){
            const tag=t.dataset.slotTarget||t.dataset.slotLock,m=member.get(tag),i=Number(t.dataset.index);
            if(!m)return;
            draft.slots=attackSlots(war,draft,owners);
{if(departedWarMembers(war,store.clan).has(tag)||!slotEditable(war,draft,m,i,warPhase(war)))return;const slot=draft.slots[tag][i];if(t.dataset.slotTarget){slot.target=t.value||null;slot.manual=!!slot.target;slot.locked=!!slot.target&&slot.locked;}else slot.locked=t.checked;}
            draft.strategy='custom';draft.assignments={};message=null;commit();return;
        }
        if(t.dataset.cwRule==='current'){
            if(!rulesEditable())return;
            const key=t.dataset.ruleKey;draft.rules={...draft.rules,[key]:key==='recommendations'?t.value==='true':t.value};message=null;commit('#'+t.id);return;
        }
        if(t.dataset.cwRule==='default'){const key=t.dataset.ruleKey;defaultRules={...defaultRules,[key]:key==='recommendations'?t.value==='true':t.value};draw('#'+t.id);return;}
        if (t.dataset.opt) {
            const tag = t.dataset.opt;
            draft.optedOut = t.checked ? [...draft.optedOut, tag] : draft.optedOut.filter(x => x !== tag);
            // Opting out frees the member's bases; opting back in returns their mirror base if it's free.
            if (t.checked) {
                for (const [b, a] of owners) if (a === tag) owners.set(b, null);
                selected.delete(tag);
            } else {
                const mirror = theirs.find(x => x.mapPosition === member.get(tag)?.mapPosition);
                if (mirror && !owners.get(mirror.tag)) owners.set(mirror.tag, tag);
            }
            commit(`[data-opt="${tag}"]`);
        } else if(t.dataset.range){
            if(t.dataset.range==='from')rangeFrom=Number(t.value);
            else rangeTo=Number(t.value);
            selectRange();
            draw('[data-range="'+t.dataset.range+'"]');
        } else if (t.dataset.move === 'dir') {
            moveDir = t.value === 'down' ? 'down' : 'up';
        } else if (t.dataset.move === 'by') {
            const v = Number(t.value);
            if (!Number.isInteger(v) || v < 1 || v >= war.teamSize) { setStatus(`Bitte eine ganze Zahl zwischen 1 und ${war.teamSize - 1} wählen.`, 'down'); return; }
            moveBy = v;
        }
    });
    card.addEventListener('click', async (e) => {
        if(e.target.closest('[data-critical-targets]')){card.querySelector('.plan-critical')?.scrollIntoView({block:'center',behavior:'smooth'});return;}
        const sel = e.target.closest('[data-sel], [data-sel-all]');
        if (sel) {
            if (sel.matches('[data-sel-all]')) {
                const all = active();
                const every = all.every(m => selected.has(m.tag));
                selected.clear();
                if (!every) for (const m of all) selected.add(m.tag);
                lastPicked = null;
            } else {
                const tag = sel.dataset.sel;
                const on = sel.checked;
                // Shift-click: everything between the last ticked box and this one follows it.
                if (e.shiftKey && lastPicked && lastPicked !== tag) {
                    const [a, b] = [member.get(lastPicked).mapPosition, member.get(tag).mapPosition].sort((x, y) => x - y);
                    for (const m of active()) if (m.mapPosition >= a && m.mapPosition <= b) on ? selected.add(m.tag) : selected.delete(m.tag);
                } else on ? selected.add(tag) : selected.delete(tag);
                lastPicked = tag;
            }
            draw(sel.matches('[data-sel-all]') ? '[data-sel-all]' : `[data-sel="${sel.dataset.sel}"]`);
            return;
        }
        const opener = e.target.closest('[data-tf-open]');
        if (opener) {
            if (activeOpener === opener) closeMenu();
            else { closeMenu(false); openMenu(opener); }
            return;
        }
        const remove = e.target.closest('[data-remove]');
        if (remove) {
            owners.set(remove.dataset.remove, null);
            const tag = remove.dataset.member;
            commit(`[data-tf-open="${tag}"], [data-member="${tag}"][data-remove]`);
            return;
        }
        const profile=e.target.closest('[data-live-opponent]');
        if(profile){const m=member.get(profile.dataset.attacker),target=enemy.get(profile.dataset.liveOpponent);if(target)openLiveOpponent(war,target.tag,m?fit(m,target):null,{matchupContext:'Geplanter Angreifer',plan:{...draft}});return;}
        const btn = e.target.closest('[data-plan-act]');
        if (!btn) return;
        const act = btn.dataset.planAct;
        if(act==='rulesCurrent'||act==='rulesDefault'){ruleScope=act==='rulesCurrent'?'current':'default';draw();return;}
        if(act==='clearSelection'){selected.clear();lastPicked=null;draw();return;}
        if(act==='saveDefaults'){
            btn.disabled=true;
            try{
                await saveWarPlan('defaults',{rules:defaultRules});
                await reloadWarPlan(war.id);
                rulesStatus='Clanstandard gespeichert. Die Regeln dieses Krieges bleiben unverändert.';
            }catch(err){rulesStatus='Clanstandard konnte nicht bestätigt werden: '+err.message;}
            $('[data-cw-rule-status]').textContent=rulesStatus;
            btn.disabled=false;return;
        }
        const bulk = (fn,label) => {
            if(!rulesEditable())return;
            const slots=attackSlots(war,draft,owners), first=new Map(theirs.map(b=>[b.tag,null]));
            for(const m of ours){const s=slots[m.tag][0];if(s.target)first.set(s.target,m.tag);}
            const {owners:next,missed}=fn(first);
            for(const m of ours){const target=[...next].find(([,tag])=>tag===m.tag)?.[0]||null;if(target!==slots[m.tag][0].target)slots[m.tag][0]={target,locked:false,manual:!!target};}
            draft.slots=slots;draft.strategy='custom';draft.assignments={};commit();
            const status=label+(missed.length?' · Grenzposition bei '+nameList(missed):'')+' · Noch nicht gespeichert.';
            setStatus(status);$('[data-bulk-status]').textContent=status;
        };
        if(act==='forecast'){
            const box=card.querySelector('[data-draft-forecast]');
            if(!box)return;
            btn.disabled=true;box.textContent='Prognose wird berechnet …';
            const snapshot=structuredClone(draft);
            await new Promise(resolve=>setTimeout(resolve,30));
            if(!box.isConnected)return;
            try{
                const opts={sims:war.teamSize>30?600:1000};
                const baseline=predictWar(war,store.wars,opts),planned=predictWar(war,store.wars,{...opts,cwPlan:snapshot});
                if(!baseline||!planned){box.textContent='Keine belastbare Prognose verfügbar.';return;}
                const tile=(label,p)=>`<div class="scout-kpi"><span class="note">${label}</span><strong>${esc(chance(p.pWin,p.decided))} Sieg</strong><small class="note">${num(p.us.mean,1)} ★ erwartet</small></div>`;
                box.innerHTML=`<div class="scout-kpis">${tile('Freie Zielwahl',baseline)}${tile('Mit Entwurf',planned)}</div><p class="note">Simulation der verbindlichen Regeln und Zielvorgaben. Freie Angriffe bleiben dynamisch. Änderungen am Entwurf erfordern eine neue Berechnung.</p>`;
            }catch(err){box.textContent='Prognose konnte nicht berechnet werden.';console.warn(err);}
            finally{btn.disabled=false;}
            return;
        }
        if(act==='strategy'){strategyMode=btn.dataset.strategy;draw();return;}
        if(act==='optimize'){draft.slots=optimizePreparation(war,draft,attackSlots(war,draft,owners),odds,strategyMode,departedWarMembers(war,store.clan));draft.strategy='custom';draft.assignments={};commit();setStatus('Optimierter Vorschlag – noch nicht gespeichert.');return;}
        if (act === 'copy') {
            const box = card.querySelector('[data-plan-msg]');
            const text = box.value;
            try {
                await navigator.clipboard.writeText(text);
            } catch {
                // Older browsers or no clipboard permission: copy the selected text instead.
                box.select();
                if (!document.execCommand?.('copy')) { setStatus('Automatisches Kopieren nicht möglich. Der Text ist markiert.', 'down'); return; }
            }
            setStatus(tr("Message copied. Paste it into the clan chat."), 'up');
            return;
        }
        if (act === 'msgReset') {
            message = null;
            draw('[data-plan-act="copy"]');
            return;
        }
        if (act === 'range') {
            selectRange();
            draw('[data-plan-act="range"]');
        } else if (act === 'move') {
            const by = Number(card.querySelector('[data-move="by"]').value);
            if (!Number.isInteger(by) || by < 1 || by >= war.teamSize) { setStatus(`Bitte eine ganze Zahl zwischen 1 und ${war.teamSize - 1} wählen.`, 'down'); return; }
            moveBy = by;
            moveDir = card.querySelector('[data-move="dir"]').value === 'down' ? 'down' : 'up';
            bulk(first => moveSelected(war, first, selected, draft.optedOut, moveDir === 'up' ? by : -by),
                `${selected.size} Spieler um ${by} Positionen verschoben`);
        } else if (act === 'mirrorSel') {
            bulk(first => mirrorSelected(war, first, selected, draft.optedOut), tr("Selected members are back on their mirror base"));
        } else if (act === 'undo') {
            reset(effectivePlan(store.warPlans.plans[war.id], store.warPlans.defaults));
            dirty = false;
            setStatus(tr("Changes undone."));
            draw('[data-plan-act="save"]');
        } else if (act === 'save') {
            btn.disabled = true;
            setStatus(tr("Saving…"));
            try {
                const { strategy, optedOut, assignments } = draft;
                const saved = await saveWarPlan(war.id, { strategy, optedOut, assignments, slots:draft.slots, rules: draft.rules });
                reset(effectivePlan(saved, store.warPlans.defaults));
                dirty = false;
                setStatus(tr("Plan saved for the whole clan. Copy the message above for the clan chat."), 'up');
                draw(`[data-plan-act="${act}"]`);
                card.querySelector('.plan-msg')?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
            } catch (err) {
                const why = err.status === 401 ? 'you are signed out. Sign in again and retry.' : err.message;
                setStatus(`Not saved: ${why}`, 'down');
                if (err.status === 409) {
                    // Someone else saved first: offer their version (this discards the edits here).
                    const reload = document.createElement('button');
                    reload.type = 'button';
                    reload.className = 'btn';
                    reload.dataset.planAct = 'reload';
                    reload.textContent = tr("Load the latest plan");
                    $('[data-plan-status]').append(' ', reload);
                }
                btn.disabled = false;
            }
        } else if (act === 'reload') {
            btn.disabled = true;
            try {
                await reloadWarPlan(war.id);
                reset(effectivePlan(store.warPlans.plans[war.id], store.warPlans.defaults));
                dirty = false;
                    setStatus(tr("Loaded the latest plan. Your unsaved changes were discarded."));
                draw('[data-plan-act="save"]');
            } catch (err) {
                setStatus(`${err.message}. Use the reload button at the top.`, 'down');
                btn.disabled = false;
            }
        }
    });
    draw();
}
