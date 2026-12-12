import {subnav} from '../subnav.js';
import {setDropdownOptionsProvider} from '../dropdown.js';
import {choiceGradeTone,targetChoiceLabel,targetChoiceMetrics} from '../select-options.js';
import {uiText} from '../i18n.js';
import {prewarMemberOdds} from '../predict.js';
import {warPlayerCell,warMatchupRow,warMatchupMetric,warMatchupQuality} from './warMatchupRow.js';
import {liveRecommendations,resolveCwSlot,liveTargetOptions} from '../cw-live-targets.js';
export {liveRecommendations,liveTargetOptions} from '../cw-live-targets.js';
import {memberTh} from '../cwl-planner.js';
import {departedWarMembers} from '../war-availability.js';
import {attackSlots,slotOwn,slotBinding,slotEditable,optimizePreparation,combineStars,expectedGain,cwTargetProblem,applyCwFirstTargets,targetChoiceGrade} from '../war-slots.js';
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
import { effectivePlan, moveSelected, mirrorSelected, byPos, SECOND_ATTACK_LABELS, warRuleDescription, attackEligibility, validAttackOrder } from '../warPlan.js';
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
        m={...m,townhallLevel:memberTh(m)};e={...e,townhallLevel:memberTh(e)};
        const shift = e.mapPosition - m.mapPosition;
        const where = !Number.isFinite(shift)?uiText("Position unbekannt"):shift === 0 ? 'mirror' : `${Math.abs(shift)} ${shift > 0 ? uiText("nach unten") : uiText("nach oben")}`;
        const d = Number.isInteger(m.townhallLevel)&&m.townhallLevel>0&&Number.isInteger(e.townhallLevel)&&e.townhallLevel>0?m.townhallLevel-e.townhallLevel:null;
        const th = !Number.isFinite(d)?uiText("TH unbekannt"):`TH ${e.townhallLevel}${d === 0 ? ' (gleich)' : ` (${Math.abs(d)} ${d > 0 ? 'unter' : uiText("über")} TH ${m.townhallLevel})`}`;
        const best = e.bestOpponentAttack;
        const taken = best ? (best.stars === 3 ? 'Bereits 3★' : `${best.stars}★ ${best.destructionPercentage}% bisher`) : '';
        const o = Number.isInteger(m.townhallLevel)&&m.townhallLevel>0&&Number.isInteger(e.townhallLevel)&&e.townhallLevel>0?odds?.(m.tag, m.townhallLevel, e.townhallLevel,e.tag):null;
        if (!o||!Number.isFinite(o.p3)||!Number.isFinite(o.mu)) {
            const [label, tone] = [uiText("Nur TH-Vergleich"), "prep"];
            return { attacker:{tag:m.tag,name:m.name,position:m.mapPosition,th:m.townhallLevel}, label, tone, where, th, taken, odds: '', pct: null, d };
        }
        const [label, tone] = o.p3 >= 0.6 ? [tr("Easy"), 'win'] : o.p3 >= 0.3 ? [tr("Fair"), 'prep'] : o.mu >= 1.8 ? [tr("Tough"), 'warn'] : [tr("Too tough"), 'loss'];
        return { attacker:{tag:m.tag,name:m.name,position:m.mapPosition,th:m.townhallLevel}, label, tone, where, th, taken, odds: `${Math.round(o.p3 * 100)}% 3★ · ~${o.mu.toFixed(1)}★ Ø`, attacks: o.attacks, matchupAttacks:o.matchupAttacks,matchupWeight:o.matchupWeight,poolAttacks:o.poolAttacks,poolWeight:o.poolWeight, pct: Math.round(o.p3 * 100), mu: o.mu, d };
}

// The comparison is theoretical before combat. During combat count the
// observed board once, then model only remaining physically valid targets.
function planBoard(war,slots,rules={}){
    const live=war.state==='inWar',bases=new Map(war.opponent.members.map(b=>[b.tag,b])),pairs=[],hits=new Map();
    if(live){
        if(!warAttackSlots(war,war.clan).players)return null;
        for(const m of war.clan.members)for(const a of m.attacks||[]){
            if(!bases.has(a.defenderTag)||!Number.isInteger(a.stars)||a.stars<0||a.stars>3)return null;
            hits.set(a.defenderTag,Math.max(hits.get(a.defenderTag)||0,a.stars));
        }
    }
    const departed=live?departedWarMembers(war,store.clan):new Set();
    for(const m of war.clan.members){
        if(departed.has(m.tag))continue;
        const used=new Set(live?(m.attacks||[]).map(a=>a.defenderTag):[]);
        for(const [index,s] of (slots[m.tag]||[]).entries()){
            if(live&&index<(m.attacks||[]).length)continue;
            if(live&&cwTargetProblem(war,m,index,s.target,slots[m.tag],rules,{checkPair:false}))continue;
            if(!bases.has(s.target)||used.has(s.target)||hits.get(s.target)===3)continue;
            used.add(s.target);pairs.push({m,b:bases.get(s.target)});
        }
    }
    return {pairs,hits};
}
function slotDistributions(war,slots,odds,rules={}){
    const board=planBoard(war,slots,rules);if(!odds||!board)return null;
    const distributions=new Map(war.opponent.members.map(b=>[b.tag,[0,1,2,3].map(i=>Number(i===(board.hits.get(b.tag)||0)))]));
    for(const {m,b} of board.pairs){
        const p=odds(m.tag,memberTh(m),memberTh(b),b.tag)?.distribution;if(!Array.isArray(p)||p.length!==4||!p.every(Number.isFinite))return null;
        distributions.set(b.tag,combineStars(distributions.get(b.tag),p));
    }
    return distributions;
}
const expectedBoardStars=distributions=>distributions?[...distributions.values()].reduce((s,p)=>s+p.reduce((v,n,i)=>v+i*n,0),0):null;
export function slotExpectedStars(war,slots,odds,rules={}){
    return expectedBoardStars(slotDistributions(war,slots,odds,rules));
}
/** CW edits replace exactly one of two actual attack slots. Use the same
 * grade and existing board model as the plan KPI, without changing the other
 * slot or any other player's assignments. Enforce physical CW restrictions. */
export function assessCwTargets(war,plan,slots,m,index,odds,phase=warPhase(war)){
    if(!slotEditable(war,plan,m,index,phase)||departedWarMembers(war,store.clan).has(m.tag))return [];
    const pair=slots[m.tag];if(!pair)return [];
    const known=warAttackSlots(war,war.clan,{preparation:phase==='preparation'}).players!==null;
    const replace=target=>({...slots,[m.tag]:pair.map((s,i)=>i===index?{...s,target}:s)});
    const complete=known&&war.opponent.members.length===war.teamSize;
    const board=complete?slotDistributions(war,replace(null),odds,plan.rules):null;
    const without=expectedBoardStars(board),baseline=complete?slotExpectedStars(war,slots,odds,plan.rules):null;
    const choices=byPos(war.opponent.members).filter(b=>!cwTargetProblem(war,m,index,b.tag,pair,plan.rules,{phase,known})).map(b=>{
        const distribution=odds?.(m.tag,memberTh(m),memberTh(b),b.tag)?.distribution;
        const valid=Array.isArray(distribution)&&distribution.length===4&&distribution.every(Number.isFinite);
        // Remaining board is identical for every legal alternative.
        const score=valid&&board?.has(b.tag)?without+expectedGain(distribution,board.get(b.tag)):null;
        return {base:b,score,p3:valid?distribution[3]:null,mu:valid?distribution.reduce((n,p,i)=>n+p*i,0):null,
            contribution:score!==null&&without!==null?score-without:null,delta:score!==null&&baseline!==null?score-baseline:null};
    });
    const best=Math.max(-Infinity,...choices.filter(c=>c.score!==null).map(c=>c.score));
    return choices.map(c=>({...c,grade:targetChoiceGrade(c,best)}));
}
export function planMetrics(war,slots,odds,rules={}){
    const board=planBoard(war,slots,rules);
    if(!board)return {coverage:null,stars:null,critical:null,p3:null};
    const pairs=board.pairs.map(({m,b})=>targetDifficulty(m,b,odds)),known=!!odds&&pairs.every(f=>Number.isFinite(f.mu));
    return {coverage:new Set([...board.hits.keys(),...board.pairs.map(({b})=>b.tag)]).size,stars:slotExpectedStars(war,slots,odds,rules),critical:known?pairs.filter(f=>['warn','loss'].includes(f.tone)).length:null,p3:known&&pairs.length?pairs.reduce((n,f)=>n+f.pct,0)/pairs.length:null};
}
export function planComparisonHtml(war,slots,odds,rules={}){
    const a=planMetrics(war,slots,odds,rules),b=planMetrics(war,attackSlots(war,effectivePlan(null)),odds);
    const fmt=v=>v==null?'—':num(v,1),delta=a.stars==null||b.stars==null?null:a.stars-b.stars;
    const signed=v=>v==null?'—':(v>0?'+':'')+num(v,1);
    const tile=(label,value,sub)=>`<div class="card"><p class="note">${label}</p><strong>${value}</strong><p class="note">${sub}</p>${label==='Kritische Matchups'&&a.critical>0?("<button type=\"button\" class=\"btn btn-sm\" data-critical-targets>"+uiText("Matchups ansehen")+"</button>"):''}</div>`;
    return `<div class="kpis cw-plan-metrics">${tile(uiText("Erwartete Zielsterne"),fmt(a.stars),signed(delta)+(" "+uiText("gegenüber Spiegel")))}${tile(uiText("Zielabdeckung"),(a.coverage??'—')+' / '+war.teamSize,'Spiegel: '+(b.coverage??'—'))}${tile(uiText("Kritische Matchups"),a.critical==null?'—':a.critical,a.critical==null||b.critical==null?uiText("Keine Prognosedaten"):String(a.critical-b.critical)+(" "+uiText("gegenüber Spiegel")))}${tile('Ø Dreisternechance',a.p3==null?'—':num(a.p3,0)+'%',uiText("Über zugewiesene Ziele"))}</div><div class="cw-plan-comparison"><strong>${uiText("Qualität der Zielzuordnung")}</strong>${[[uiText("Spiegelstrategie"),b.stars],[uiText("Aktueller Kriegsplan"),a.stars]].map(([label,v])=>`<div class="row"><span>${label}</span><strong>${fmt(v)} ★</strong></div><div class="atk-bar"><span style="width:${v==null?0:Math.min(100,v/(war.teamSize*3)*100)}%"></span></div>`).join('')}</div><p class="note">${uiText("Erwartetes bestes Ergebnis pro Basis aus allen zugewiesenen Angriffen, einschließlich Folgeangriffen.")} ${war.state==='inWar'?uiText("Bereits erzielte Sterne gehen einmal ein, nur noch offene gültige Ziele werden modelliert."):uiText("Alle geplanten Angriffe werden als ausgeführt angenommen.")} ${uiText("Die Endstandprognose im Dashboard und oben simuliert dagegen auch Zweitangriffe, Aufräumangriffe, Teilnahme und bestehende Ergebnisse. Die Basisprognose ist unabhängig von dieser Zielzuordnung; die zusätzliche Planprognose berücksichtigt verbindliche veröffentlichte Ziele. Die Teilnahme bleibt für alle Kriegsteilnehmer verpflichtend.")}</p>${war.state==='inWar'?`<p class="note">Kampfstand: ${war.opponent.members.filter(e=>e.bestOpponentAttack?.stars===3).length} / ${war.teamSize} ${uiText("Basen bereits mit 3★ abgeschlossen. Offene Basen werden bei Alternativvorschlägen priorisiert.")}</p>`:''}`;
}

/** One distinct next target per available player; maximize incremental expected stars. */
function tacticalOverview(war,plan,odds){
    const phase=warPhase(war);if(!['preparation','inWar'].includes(phase))return '';
    const slots=warAttackSlots(war,war.clan,{preparation:phase==='preparation'}),departed=departedWarMembers(war,store.clan);
    const all=war.clan.members.flatMap(m=>m.attacks||[]),complete=slots.players!==null;
    const bases=war.opponent.members||[];
    const known=complete&&bases.length===war.teamSize;
    const untouched=known?bases.filter(b=>!all.some(a=>a.defenderTag===b.tag)).length:null;
    const cleanup=known?bases.filter(b=>all.some(a=>a.defenderTag===b.tag)&&!all.some(a=>a.defenderTag===b.tag&&a.stars===3)).length:null;
    const k=(label,n)=>`<div class="scout-kpi"><span class="note">${label}</span><strong>${n??'—'}</strong></div>`;
    return `<section class="card cw-tactical"><h3 class="card-title">${uiText("Aktueller Handlungsbedarf")}</h3><div class="scout-kpis">${k(uiText("Offene Angriffe"),slots.remaining)}${k(uiText("Unberührte Basen"),untouched)}${k(uiText("Aufräumziele"),cleanup)}</div>${departed.size?`<p class="note down">Clan verlassen: ${war.clan.members.filter(m=>departed.has(m.tag)).map(m=>esc(m.name)).join(', ')} ${uiText("· offene Angriffe bleiben verpflichtend.")}</p>`:''}</section>`;
}
function openTargetsHtml(war,plan,odds){
    const rows=liveTargetOptions(war,plan,odds);if(!rows.length)return '';
    return `<section class="card"><h3 class="card-title">${uiText("Priorisierte offene Gegnerbasen")}</h3><p class="card-sub">${uiText("Alternativen je Basis · jeweils nächster erlaubter Angriff · unverbindlich")}</p><div class="cw-open-targets">${rows.map(b=>{
        const enemy=war.opponent.members.find(m=>m.tag===b.tag);
        return `<details class="cw-open-target"><summary><img class="th-sm" src="${thImg(b.th)}" alt=""><span><strong>#${b.position} · ${esc(enemy?.name||'')}</strong><small class="note">TH ${b.th} · ${b.hit?b.best+'★ bisher':uiText("Unangegriffen")}</small></span><span class="badge prep">${b.hit?uiText("Aufräumen"):uiText("Erstangriff")}</span></summary><div class="cw-target-options">${b.options.slice(0,3).map(o=>`<div class="cw-target-option"><img class="th-sm" src="${thImg(o.m.townhallLevel)}" alt=""><div><button class="player-link" type="button" data-live-opponent="${esc(b.tag)}" data-attacker="${esc(o.m.tag)}">${esc(o.m.name)}</button><div class="scout-bar-track"><i class="scout-own" style="width:${100*o.p3}%"></i></div></div><strong>+${num(o.gain,2)} ★<small class="note">${num(o.p3*100,0)}% 3★</small></strong></div>`).join('')||("<p class=\"note\">"+uiText("Kein bestätigter zulässiger Angreifer.")+"</p>")}</div></details>`;
    }).join('')}</div></section>`;
}
const info=(label,help)=>`<details class="cw-info"><summary aria-label="${esc(label)} – Informationen" title="${esc(label)}">ⓘ</summary><p class="note">${esc(help)}</p></details>`;
const ruleHelp={
 firstAttack:uiText("Zugewiesen: Erstziel ist Pflicht, sofern nicht freigegeben. Frei: jedes Ziel ist erlaubt."),
 targetRelease:uiText("Nie: Erstziel bleibt Pflicht. Fremdangriff: bereits ein Angriff eines anderen Mitglieds genügt. Drei Sterne: erst nach fremden 3★. Nur frühere Angriffe zählen."),
 secondAttack:uiText("Frei: jedes Ziel erlaubt. Zugewiesen: zweites Ziel ist Pflicht. Aufräumen: nur bereits angegriffene, nicht vollständig zerstörte Basen."),
 planPenalty:uiText("Nur bestätigte Verstöße werden als verpasster Angriff gewertet: bei Niederlage, bei jedem Ergebnis oder nie. Maximal ein Bewertungsereignis pro Krieg."),
 recommendations:uiText("Berechnet unverbindliche Ziele nach zusätzlichem Sterngewinn. Schaltet keine Verpflichtung ein."),
 manualBinding:uiText("Empfehlung: freie Zielwahl bleibt frei. Verbindlich: eine manuelle Einzelanweisung kann freie Zielwahl aufheben; automatische Vorschläge bleiben unverbindlich."),
 liveEdits:uiText("Erlaubt Änderungen an beiden offenen Angriffen, nur dem zweiten oder keinem. Abgeschlossene Angriffe bleiben unveränderlich.")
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
 const historic=actual.length?prewarMemberOdds(war):null;
 const pair=slots[m.tag]||[{target:null},{target:null}];
 return '<div class="cw-slot-grid shared-war-slots">'+pair.map((slot,i)=>{
    const {a,next,rule,allowed,rec,id,known,invalidTarget,invalidReason,binding}=resolveCwSlot(war,m,plan,slots,recommendations,i);
    const e=war.opponent.members.find(b=>b.tag===id),f=e?targetDifficulty(m,e,a?historic:odds):null;
    const editable=editing&&!departed&&slotEditable(war,plan,m,i,phase);
    const badge=a?uiText("Erledigt"):!known?uiText("Nicht erfasst"):departed?uiText("Clan verlassen"):phase==='ended'?uiText("Nicht ausgeführt"):phase==='unconfirmed'?uiText("Endstand offen"):invalidTarget&&!id?uiText("Ziel neu zuweisen"):binding?uiText("Verpflichtend"):allowed.free?uiText("Freie Zielwahl"):rule==='cleanup'?uiText("Aufräumangriff"):uiText("Vorschlag");
        const controls=editable?`${allowed.free&&!slot.target?("<details class=\"cw-info\"><summary>"+uiText("Optionales Ziel zuweisen")+"</summary>"):''}<label class="sr-only" for="slot-${esc(m.tag)}-${i}">${uiText("Ziel Angriff")} ${i+1}</label><select class="select" id="slot-${esc(m.tag)}-${i}" data-slot-target="${esc(m.tag)}" data-index="${i}"><option value="">${uiText("Kein festes Ziel / automatisch")}</option>${byPos(war.opponent.members).filter(b=>!cwTargetProblem(war,m,i,b.tag,pair,plan.rules,{phase,known})).map(b=>`<option value="${esc(b.tag)}" ${slot.target===b.tag?'selected':''}>#${b.mapPosition} · ${esc(b.name)} · TH ${b.townhallLevel}</option>`).join('')}</select><div class="cw-slot-actions"><label><input type="checkbox" data-slot-lock="${esc(m.tag)}" data-index="${i}" ${slot.locked?'checked':''} ${!slot.target?'disabled':''}> ${uiText("Fixieren")}</label>${info(uiText("Fixieren"),uiText("Schützt das Ziel bei der Optimierung. Ändert die Verpflichtung nicht; manuelle Änderungen sind weiterhin möglich."))}</div>${allowed.free&&!slot.target?'</details>':''}`:'';
        const description=invalidTarget&&!id?invalidReason+(" "+uiText("Neues Ziel erforderlich.")):invalidTarget&&rec&&id===rec.target?invalidReason+(" "+uiText("Neuer Vorschlag · +"))+num(rec.gain,1)+'★':slot.manual?uiText("Manuell zugewiesen"):slot.locked?uiText("Fixiert"):rec&&id===rec.target?(rec.provisional?uiText("Vorläufiger Folgevorschlag"):uiText("Automatischer Vorschlag"))+' · +'+num(rec.gain,1)+uiText("★ gegenüber aktuellem Stand"):id&&slot.target?(rule==='cleanup'?uiText("Geplantes Aufräumziel · nur falls zuvor angegriffen und offen"):uiText("Geplantes Ziel")):phase==='preparation'||!all.length||!next?uiText("Empfehlung erst nach aktuellen Angriffen"):uiText("Kein zusätzliches Ziel empfohlen");
        const link=e?'<button class="player-link opponent-link" type="button" data-live-opponent="'+esc(e.tag)+'" data-attacker="'+esc(m.tag)+'">'+esc(e.name)+'</button>':'';
        const meta=("<small class=\"note\">"+uiText("Angriff")+" ")+(i+1)+'</small><span class="badge '+(a?'win':departed?'loss':'prep')+'">'+esc(badge)+'</span>';
        return warMatchupRow({own:warPlayerCell(m,m.mapPosition,{detail:meta,ownTag:store.session?.tag}),enemy:warPlayerCell(e,e?.mapPosition,{enemy:true,link,detail:!a&&f?'<span class="badge '+f.tone+'">'+esc(f.label)+'</span>':'',empty:departed?uiText("Nicht eingeplant"):uiText("Angriffsziel frei")}),center:warMatchupMetric({fit:f,attack:a,label:a?uiText("Tatsächliches Ziel"):f?.label,empty:badge,historical:phase==='ended'||phase==='unconfirmed'}),quality:!a?warMatchupQuality(f):'unknown',open:known&&!a&&phase==='inWar',done:!!a,ownMatchup:m.tag===store.session?.tag,extra:'<p class="note">'+esc(description)+(!a&&e?.bestOpponentAttack?.stars===3?(" "+uiText("· Bereits 3★, Ziel prüfen")):'')+'</p>'+controls});
 }).join('')+'</div>';
}
export function personalSlotsHtml(war,m,plan,odds){
    const slots=attackSlots(war,plan);
    return slotCards(war,m,plan,slots,odds,slotRecommendations(war,plan,slots,odds));
}
export function memberPlanHtml(war,plan,odds=null){
    const p=plan||effectivePlan(null),slots=attackSlots(war,p);
    const recommendations=slotRecommendations(war,p,slots,odds);
    return ("<section class=\"card\"><h3 class=\"card-title\">"+uiText("Gesamter Angriffsplan")+"</h3><div class=\"member-plan-list\">")+byPos(war.clan.members).map(m=>`<article class="member-plan-row"><div class="row"><img class="th-sm" src="${thImg(m.townhallLevel)}" alt=""><div class="li-main"><strong>#${m.mapPosition} · ${esc(m.name)}</strong><p class="note">TH ${m.townhallLevel}</p></div></div>${slotCards(war,m,p,slots,odds,recommendations)}</article>`).join('')+'</div></section>';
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
        const link='<button type="button" class="dashboard-matchup-name" data-live-opponent="'+esc(m.tag)+'" data-attacker="'+esc(own.tag)+'" title="'+esc(tr("Open opponent profile"))+'">'+esc(m.name||m.tag)+'</button>';
        const extra='<div class="member-performance-metrics war-target-evidence">'+metric(uiText("Schwierigkeit"),'<span class="badge '+fit.tone+'">'+esc(fit.label)+'</span>')+metric(uiText("TH-Vergleich"),gap==null?'—':gap===0?uiText("Gleiches TH"):(gap>0?'+':'')+gap+' TH')+metric(uiText("Beste Zerstörung"),best?num(best.destructionPercentage,0)+'%':complete?uiText("Noch nicht angegriffen"):'—')+metric(uiText("Erzielte Sterne"),best?num(best.stars)+' / 3':complete?'0 / 3':'—')+metric(uiText("Eigener Angriff"),already?uiText("Erledigt"):uiText("Nicht erfasst"))+'</div>';
        return warMatchupRow({own:warPlayerCell(own,own.mapPosition),enemy:warPlayerCell(m,m.mapPosition,{enemy:true,link,detail:'<small class="note">'+esc(war.opponent.name||uiText("Gegner"))+'</small>'}),center:warMatchupMetric({fit,empty:uiText("Keine Prognose")}),quality:already?'unknown':warMatchupQuality(fit),done:!!already,extra});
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
        $('[data-plan-sub]').textContent=warRuleDescription(effectivePlan(stored,store.warPlans.defaults).rules,uiText);
        if((!stored?.slots||stored.frozen)&&!store.session?.shared){body.innerHTML=("<p class=\"note\">"+uiText("Noch kein Angriffsplan freigegeben.")+"</p>");return;}
        if(!stored?.slots||stored.frozen)$('[data-plan-sub]').textContent=(uiText("Spiegelvorschlag · noch nicht gespeichert ·")+" ")+warRuleDescription(effectivePlan(null,store.warPlans.defaults).rules,uiText);
        const tag=store.session?.tag, own=war.clan.members.find(m=>m.tag===tag);
        let odds=null;try{odds=memberOdds(war);}catch(err){console.warn('War plan odds unavailable',err);}

        const plan=effectivePlan(stored,store.warPlans.defaults),slots=attackSlots(war,plan);
        body.innerHTML=`${store.session?.shared?tacticalOverview(war,plan,odds):''}${store.session?.shared?("<details class=\"scout-more\"><summary>"+uiText("Planvergleich und Prognose")+"</summary>")+planComparisonHtml(war,slots,odds,plan.rules)+'</details>':''}${own?("<section class=\"card\"><h3 class=\"card-title\">"+uiText("Meine Angriffsziele")+"</h3>")+personalSlotsHtml(war,own,plan,odds)+'</section>':''}${memberPlanHtml(war,plan,odds)}${openTargetsHtml(war,plan,odds)}${store.session?.shared && ['preparation','inWar'].includes(warPhase(war))?("<div class=\"row-wrap\"><a class=\"btn\" href=\"#/wars/plan\">"+uiText("Kriegsplan bearbeiten")+"</a></div>"):''}`;
        if(store.session?.shared&&warPhase(war)==='inWar'){
            const reminder=openAttackMessage(war);
            if(reminder)body.innerHTML+=`<section class="card"><h3 class="card-title">${uiText("Nachricht für den Clanchat")}</h3><textarea class="input" rows="3" data-cw-reminder>${esc(reminder)}</textarea><button type="button" class="btn" data-cw-copy>${uiText("Nachricht kopieren")}</button><p class="note" role="status" data-cw-copy-status></p></section>`;
        }
        body.onclick=async event=>{
            if(event.target.closest('[data-cw-copy]')){const field=body.querySelector('[data-cw-reminder]'),status=body.querySelector('[data-cw-copy-status]');try{await navigator.clipboard.writeText(field.value);status.textContent=uiText("Kopiert.");}catch{field.focus();field.select();status.textContent=uiText("Text ausgewählt – bitte manuell kopieren.");}return;}

            if(event.target.closest('[data-critical-targets]')){body.querySelector('.plan-critical,[data-matchup-quality=critical]')?.scrollIntoView({block:'center',behavior:'smooth'});return;}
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
    // Plans of ended wars: only the Leader may change them (the Worker enforces it too).
    const ended = () => ['ended', 'unconfirmed'].includes(warPhase(war));
    const canEdit = () => store.session?.shared === true;
    const savedNote = () => {
        const stored = store.warPlans.plans[war.id];
        if (!stored) return ("<p class=\"note\">"+uiText("Spiegelvorschlag · noch nicht gespeichert.")+"</p>");
        if (stored.frozen||!stored.slots) return ("<p class=\"note\">"+uiText("Kriegsregeln gespeichert · noch kein Angriffsplan veröffentlicht.")+"</p>");
        const when = stored.updatedAt ? `<span title="${esc(fmtDate(new Date(stored.updatedAt)))}">${esc(timeAgo(stored.updatedAt))}</span>` : '';
        return `<p class="note" data-plan-saved>${stored.updatedBy?.name ? tr("Saved by {0}", `<b>${esc(stored.updatedBy.name)}</b>`) : tr("Saved")}${when ? `, ${when}` : ''}.</p>`;
    };

    let draft = effectivePlan(store.warPlans.plans[war.id], store.warPlans.defaults);
    draft.slots=attackSlots(war,draft);
    // Explicit slots are the only editable state.
    let dirty = false;
    let rulesOpen=false, ruleScope='current', defaultRules=effectivePlan(null,store.warPlans.defaults).rules, rulesStatus='';
    const rulesEditable=()=>warPhase(war)==='preparation';
    const fields=[
        ['firstAttack',uiText("Erster Angriff"),{assigned:uiText("Zugewiesenes Ziel verpflichtend"),free:uiText("Freie Zielwahl")}],
        ['targetRelease',uiText("Freigabe des Erstangriffs"),{never:uiText("Keine automatische Freigabe"),any:uiText("Nach jedem Fremdangriff"),three:uiText("Nach fremden 3 Sternen")}],
        ['secondAttack',uiText("Zweiter Angriff"),Object.fromEntries(Object.entries(SECOND_ATTACK_LABELS).map(([k,v])=>[k,uiText(v)]))],
        ['planPenalty',uiText("Bewertung von Planverstößen"),{loss:uiText("Nur bei Niederlage"),always:uiText("Bei jedem Kriegsergebnis"),never:uiText("Keine negative Bewertung")}],
        ['recommendations',uiText("Dynamische Zielempfehlungen"),{true:uiText("Aktiv"),false:uiText("Deaktiviert")}],
        ['manualBinding',uiText("Manuelle Zielzuweisung bei freier Wahl"),{advisory:uiText("Unverbindliche Empfehlung"),binding:uiText("Verbindliche Einzelanweisung")}],
        ['liveEdits',uiText("Zieländerungen in der Kampfphase"),{allowed:uiText("Beide offenen Angriffe"),second:uiText("Nur Zweitangriff"),never:uiText("Keine Änderungen")}]
    ];
    const controls=(scope,rules,disabled)=>fields.filter(([k])=>k!=='targetRelease'||rules.firstAttack==='assigned').map(([key,label,values])=>`<div class="cw-rule-item"><div class="cw-rule-label"><label for="cw-rule-${scope}-${key}">${label}</label>${info(label,ruleHelp[key])}</div><select class="select" id="cw-rule-${scope}-${key}" data-cw-rule="${scope}" data-rule-key="${key}" ${disabled?'disabled':''}>${Object.entries(values).map(([v,l])=>`<option value="${v}" ${v===String(rules[key])?'selected':''}>${esc(l)}</option>`).join('')}</select></div>`).join('');
    const rulesPanel=()=>`<details class="cw-rules-panel" data-cw-rules ${rulesOpen?'open':''}>
        <summary><strong>${uiText("2 · Kriegsregeln")}</strong><span class="note">${esc(warRuleDescription(draft.rules,uiText))}</span></summary>
        <div class="cw-rules-content">${subnav(uiText("Regelbereich"),[{value:'rulesCurrent',label:uiText("Dieser Krieg")},{value:'rulesDefault',label:uiText("Clanstandard")}],ruleScope==='current'?'rulesCurrent':'rulesDefault',{hook:'data-plan-act'})}
        <p class="note">${ruleScope==='current'?uiText("Gilt nur für diesen Krieg. Bei freier Zielwahl sind Vorschläge unverbindlich, sofern keine verbindliche Einzelanweisung erlaubt ist."):uiText("Gilt ausschließlich für zukünftige Kriege. Bereits bestehende Kriege behalten ihre Regeln.")}</p>
        <div class="cw-rule-items">${controls(ruleScope,ruleScope==='current'?draft.rules:defaultRules,ruleScope==='current'&&!rulesEditable())}</div>
        ${ruleScope==='default'?("<button type=\"button\" class=\"btn btn-primary\" data-plan-act=\"saveDefaults\">"+uiText("Clanstandard speichern")+"</button>"):`<p class="note">${rulesEditable()?uiText("Änderungen werden zusammen mit dem Kriegsplan gespeichert."):uiText("Regeln sind nach Kampfbeginn gesperrt.")}</p>`}
        <p class="note" role="status" data-cw-rule-status>${esc(rulesStatus)}</p></div></details>`;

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
        if (!dirty) setStatus(tr("Unsaved changes."));
        dirty = true;
        draft.saved=false;
        draw(focus);
    };
    let message = null;   // the clan-chat message as edited here (null: generated)
    const reset = (plan) => { draft = {...plan,slots:attackSlots(war,plan)}; message = null; };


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
        const n = selected.size;
        const posOptions = (sel) => ours.map(m => `<option value="${m.mapPosition}" ${m.mapPosition === sel ? 'selected' : ''}>#${m.mapPosition}</option>`).join('');
        const dis = n ? '' : 'disabled';
        return `<div class="plan-bulk" role="group" aria-label="${tr("Change several members at once")}">
            <div class="plan-bulk-row">
                <span class="plan-bulk-count" aria-live="polite">${n ? `<b>${n}</b> ${uiText("ausgewählt")}` : uiText("Positionsbereich auswählen oder Spieler markieren")}</span>
                <span class="plan-bulk-range">
                    <label><span class="sr-only">${tr("Select from position")}</span><select class="select" data-range="from">${posOptions(rangeFrom)}</select></label>
                    <span class="muted">${uiText("bis")}</span>
                    <label><span class="sr-only">${tr("Select to position")}</span><select class="select" data-range="to">${posOptions(rangeTo)}</select></label>
                    <button type="button" class="btn btn-sm" data-plan-act="range" aria-label="${tr("Select members in this range")}">${tr("Select")}</button><button type="button" class="btn btn-sm" data-plan-act="clearSelection" ${dis}>${uiText("Auswahl aufheben")}</button>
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

    /** The saved plan as one paragraph for the clan chat, editable before copying. */
    const messageBox = () => {
        const stored = store.warPlans.plans[war.id];
        const live=warPhase(war)==='inWar';
        const reminder=live?openAttackMessage(war):null;
        if(ended())return '';
        if(live&&reminder===null)return ("<p class=\"note\">"+uiText("Offene Angriffe können aktuell nicht zuverlässig ermittelt werden.")+"</p>");
        if(live&&!reminder)return ("<p class=\"note\">"+uiText("Alle Angriffe erledigt.")+"</p>");
        if(!live&&(!stored||stored.frozen))return '';
        if (!live&&dirty) return ("<p class=\"note\">" + tr("Save the plan to get a message for the clan chat.") + "</p>");
        const text = message ?? (live?reminder:'Clankriegsplan: '+active().map(m=>'@'+m.name+': '+attackSlots(war,draft)[m.tag].map((s,i)=>'A'+(i+1)+' '+(s.target?'#'+enemy.get(s.target)?.mapPosition:'frei')).join(', ')).join('; ')+'. '+warRuleDescription(draft.rules,uiText));
        return `<div class="plan-msg">
            <label class="plan-msg-title" for="plan-msg-${esc(war.id)}">${live?uiText("Erinnerung an offene Angriffe"):tr("Message for the clan chat")}</label>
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
        const slots=attackSlots(war,draft),recs=dirty?new Map():slotRecommendations(war,draft,slots,odds);
        const first=Object.entries(slots).filter(([tag])=>!departedWarMembers(war,store.clan).has(tag)).map(([,s])=>s[0].target).filter(Boolean);
        const duplicates=[...new Set(first.filter((t,i)=>first.indexOf(t)!==i))];
        const warning=duplicates.length?'<p class="note down">Doppelte Erstziele: '+duplicates.map(t=>'#'+(enemy.get(t)?.mapPosition??'?')).join(', ')+(uiText(". Bitte prüfen. Manuell fixierte Ziele werden nicht automatisch verändert.")+"</p>"):'';
        return warning+'<div class="member-plan-list">'+ours.map(m=>`<article class="member-plan-row"><div class="row"><img class="th-sm" src="${thImg(m.townhallLevel)}" alt=""><div class="li-main"><strong>#${m.mapPosition} · ${esc(m.name)}</strong><p class="note">TH ${m.townhallLevel}</p></div>${rulesEditable()?`<label><input type="checkbox" data-sel="${esc(m.tag)}" ${selected.has(m.tag)?'checked':''} ${departedWarMembers(war,store.clan).has(m.tag)?'disabled':''}> ${uiText("Auswahl")}</label>`:''}</div>${slotCards(war,m,draft,slots,odds,recs,true)}</article>`).join('')+'</div>';
    };
    const strategySummary=()=> {
        const slots=attackSlots(war,draft), count=Object.values(slots).flat(), coverage=planMetrics(war,slots,odds,draft.rules).coverage;
        const expected=slotExpectedStars(war,slots,odds,draft.rules);
        const tile=(label,value,sub)=>`<div class="scout-kpi"><span class="note">${label}</span><strong>${value}</strong><small class="note">${sub}</small></div>`;
        const choices=[['mirror',uiText("Spiegel"),uiText("Eigene Nummer als Erstziel.")],['balanced',uiText("Ausgewogen"),uiText("Optimiert die Erstziele gleichmäßig; freie Zweitangriffe bleiben offen.")],['max',uiText("Maximale Sterneausbeute"),uiText("Verteilt Erst- und Folgeziele nach zusätzlichem erwartetem Sterngewinn. Ohne Mehrwert bleiben Angriffe frei.")]];
        return `<section class="cw-editor-step"><h3 class="card-title">${uiText("1 · Strategie und Zielabdeckung")}</h3>${warPhase(war)==='preparation'&&odds?`<p class="card-sub">${uiText("Strategie wählen und Vorschlag berechnen. Erst Speichern veröffentlicht den Plan.")}</p><div class="cw-strategy-grid" role="group" aria-label="${uiText("Planungsstrategie")}">${choices.map(([value,label,desc])=>`<button type="button" class="cw-strategy-choice" data-plan-act="strategy" data-strategy="${value}" aria-pressed="${strategyMode===value}"><strong>${label}</strong><span class="note">${desc}</span></button>`).join('')}</div><button type="button" class="btn btn-primary" data-plan-act="optimize">${uiText("Zielvorschlag berechnen")}</button>`:("<p class=\"note\">"+uiText("In der Kampfphase werden nur zulässige offene Angriffsplätze manuell geändert.")+"</p>")}
        <div class="scout-kpis">${tile(uiText("Zielabdeckung"),(coverage??'—')+' / '+war.teamSize,uiText("Unterschiedliche Gegnerbasen"))}${tile(uiText("Gespeicherte Ziele"),count.filter(s=>s.target).length+' / '+count.length,uiText("Beide Angriffsplätze"))}${tile(uiText("Erwartete Zielsterne"),expected==null?'—':num(expected,1)+' ★',uiText("Geplante Ziele, keine Endstandprognose"))}</div><details class="scout-more"><summary>${uiText("Spiegelvergleich und Prognosedetails")}</summary>${planComparisonHtml(war,slots,odds,draft.rules)}</details>${['preparation','inWar'].includes(warPhase(war))&&odds?("<div class=\"row-wrap\"><button type=\"button\" class=\"btn\" data-plan-act=\"forecast\">"+uiText("Planprognose berechnen")+"</button><span class=\"note\">"+uiText("Vergleicht den aktuellen Entwurf mit freier Zielwahl; ohne Veröffentlichung.")+"</span></div><div data-draft-forecast aria-live=\"polite\"></div>"):''}</section>`;
    };

    const draw = (focus) => {
        if (!card.isConnected) {  return; }
        rulesOpen=card.querySelector('[data-cw-rules]')?.open??rulesOpen;
        const bulkOpen=card.querySelector('[data-bulk-panel]')?.open??false;

        // Preserve the vertical scroll position across edits.
        const y = scrollY;
        const editing = canEdit();
        $('[data-plan-sub]').textContent = (dirty?uiText("Planentwurf"):draft.saved?uiText("Individuelle Ziele"):uiText("Spiegelvorschlag"))+' · '+ours.length+(" "+uiText("Kriegsteilnehmer"));
        $('[data-plan-body]').innerHTML = `
            ${savedNote()}
            ${strategySummary()}
            ${editing?rulesPanel():''}
            <section data-plan-details>
                <h3 class="card-title">${uiText("3 · Angriffsziele")}</h3>
                <div class="stack" style="gap:12px">
                    ${editing ? `
                        <p class="note">${uiText("Jeden Angriff separat planen. Fixierte Ziele bleiben bei der automatischen Planung erhalten. Manuelle Zuweisungen in der Kampfphase bleiben bis zur Freigabe bestehen.")} ${esc(warRuleDescription(draft.rules,uiText))}</p>
                        <p class="note">${uiText("Zielbewertung: Teamwirkung für diesen Angriff, übrige Ziele unverändert.")}</p>
                        ` : ''}
                    ${rulesEditable()?("<details class=\"scout-more\" data-bulk-panel><summary>"+uiText("Mehrere Erstziele bearbeiten")+"</summary>")+bulkBar()+("<p class=\"note\">"+uiText("Mehrfachbearbeitung betrifft nur Erstziele.")+"</p><p class=\"note\" data-bulk-status></p></details>"):''}
                    ${slotEditor()}
                    ${editing ? `<div class="cw-editor-save"><div class="row-wrap">
                            <button type="button" class="btn btn-primary" data-plan-act="save">${tr("Save plan")}</button>
                            <span class="note">${dirty?uiText("Ungespeicherte Änderungen"):uiText("Keine ungespeicherten Änderungen")}</span>
                            ${dirty ? ("<button type=\"button\" class=\"btn\" data-plan-act=\"undo\">" + tr("Undo changes") + "</button>") : ''}
                        </div></div>` : ''}
                </div>
            </section>
            ${messageBox()}`;
        $('[data-plan-signin]').textContent = editing ? tr("Editing as administrator.") : '';
        // Resolve tactical alternatives only when the common dropdown opens.
        // The native select remains the source of truth for the existing change
        // handler and its CW-specific validation.
        for(const select of card.querySelectorAll('[data-slot-target]')){
            setDropdownOptionsProvider(select,()=>{
                const m=member.get(select.dataset.slotTarget),index=Number(select.dataset.index);
                const slots=attackSlots(war,draft),choices=assessCwTargets(war,draft,slots,m,index,odds);
                const byTag=new Map(choices.map(c=>[c.base.tag,c]));
                return [...select.options].map(o=>{
                    const c=byTag.get(o.value);
                    return c?{value:o.value,label:o.textContent,sub:targetChoiceMetrics(c),status:targetChoiceLabel(c.grade),tone:choiceGradeTone[c.grade],disabled:o.disabled}:{value:o.value,label:o.textContent,disabled:o.disabled||!!o.value};
                });
            });
        }
        // Some but not all selected: show the top box as partly ticked.
        const bp=card.querySelector('[data-bulk-panel]');if(bp)bp.open=bulkOpen;
        const all = card.querySelector('[data-sel-all]');
        if (all) all.indeterminate = all.hasAttribute('data-mixed');
        fitMessage();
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
            draft.slots=attackSlots(war,draft);
{if(departedWarMembers(war,store.clan).has(tag)||!slotEditable(war,draft,m,i,warPhase(war)))return;const slot=draft.slots[tag][i];if(t.dataset.slotTarget){const problem=cwTargetProblem(war,m,i,t.value,draft.slots[tag],draft.rules,{phase:warPhase(war),known:warAttackSlots(war,war.clan).players!==null});if(problem){t.value=slot.target||'';setStatus(uiText(problem),'down');return;}slot.target=t.value||null;slot.manual=!!slot.target;slot.locked=!!slot.target&&slot.locked;}else slot.locked=t.checked;}
            message=null;commit();return;
        }
        if(t.dataset.cwRule==='current'){
            if(!rulesEditable())return;
            const key=t.dataset.ruleKey;draft.rules={...draft.rules,[key]:key==='recommendations'?t.value==='true':t.value};message=null;commit('#'+t.id);return;
        }
        if(t.dataset.cwRule==='default'){const key=t.dataset.ruleKey;defaultRules={...defaultRules,[key]:key==='recommendations'?t.value==='true':t.value};draw('#'+t.id);return;}
        if(t.dataset.range){
            if(t.dataset.range==='from')rangeFrom=Number(t.value);
            else rangeTo=Number(t.value);
            selectRange();
            draw('[data-range="'+t.dataset.range+'"]');
        } else if (t.dataset.move === 'dir') {
            moveDir = t.value === 'down' ? 'down' : 'up';
        } else if (t.dataset.move === 'by') {
            const v = Number(t.value);
            if (!Number.isInteger(v) || v < 1 || v >= war.teamSize) { setStatus(`${uiText("Bitte eine ganze Zahl zwischen 1 und")} ${war.teamSize - 1} ${uiText("wählen.")}`, 'down'); return; }
            moveBy = v;
        }
    });
    card.addEventListener('click', async (e) => {
        if(e.target.closest('[data-critical-targets]')){card.querySelector('.plan-critical,[data-matchup-quality=critical]')?.scrollIntoView({block:'center',behavior:'smooth'});return;}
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
        const profile=e.target.closest('[data-live-opponent]');
        if(profile){const m=member.get(profile.dataset.attacker),target=enemy.get(profile.dataset.liveOpponent);if(target)openLiveOpponent(war,target.tag,m?fit(m,target):null,{matchupContext:uiText("Geplanter Angreifer"),plan:{...draft}});return;}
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
                rulesStatus=uiText("Clanstandard gespeichert. Die Regeln dieses Krieges bleiben unverändert.");
            }catch(err){rulesStatus=(uiText("Clanstandard konnte nicht bestätigt werden:")+" ")+err.message;}
            $('[data-cw-rule-status]').textContent=rulesStatus;
            btn.disabled=false;return;
        }
        const bulk = (fn,label) => {
            if(!rulesEditable())return;
            const slots=attackSlots(war,draft), first=new Map(theirs.map(b=>[b.tag,null]));
            for(const m of ours){const s=slots[m.tag][0];if(s.target)first.set(s.target,m.tag);}
            const {owners:next,missed}=fn(first);
            const changed=applyCwFirstTargets(war,slots,next,departedWarMembers(war,store.clan));
            if(changed.error){setStatus(changed.error,'down');$('[data-bulk-status]').textContent=changed.error;return;}
            draft.slots=changed.slots;commit();
            const status=label+(missed.length?(" "+uiText("· Grenzposition bei")+" ")+nameList(missed):'')+(" "+uiText("· Noch nicht gespeichert."));
            setStatus(status);$('[data-bulk-status]').textContent=status;
        };
        if(act==='forecast'){
            const box=card.querySelector('[data-draft-forecast]');
            if(!box)return;
            btn.disabled=true;box.textContent=uiText("Prognose wird berechnet …");
            const snapshot=structuredClone(draft);
            await new Promise(resolve=>setTimeout(resolve,30));
            if(!box.isConnected)return;
            try{
                const opts={sims:war.teamSize>30?600:1000};
                const baseline=predictWar(war,store.wars,opts),planned=predictWar(war,store.wars,{...opts,cwPlan:snapshot});
                if(!baseline||!planned){box.textContent=uiText("Keine belastbare Prognose verfügbar.");return;}
                const tile=(label,p)=>`<div class="scout-kpi"><span class="note">${label}</span><strong>${esc(chance(p.pWin,p.decided))} ${uiText("Sieg")}</strong><small class="note">${num(p.us.mean,1)} ${uiText("★ erwartet")}</small></div>`;
                box.innerHTML=`<div class="scout-kpis">${tile(uiText("Freie Zielwahl"),baseline)}${tile(uiText("Mit Entwurf"),planned)}</div><p class="note">${uiText("Simulation der verbindlichen Regeln und Zielvorgaben. Freie Angriffe bleiben dynamisch. Änderungen am Entwurf erfordern eine neue Berechnung.")}</p>`;
            }catch(err){box.textContent=uiText("Prognose konnte nicht berechnet werden.");console.warn(err);}
            finally{btn.disabled=false;}
            return;
        }
        if(act==='strategy'){strategyMode=btn.dataset.strategy;draw();return;}
        if(act==='optimize'){draft.slots=optimizePreparation(war,draft,attackSlots(war,draft),odds,strategyMode,departedWarMembers(war,store.clan));commit();setStatus(uiText("Optimierter Vorschlag – noch nicht gespeichert."));return;}
        if (act === 'copy') {
            const box = card.querySelector('[data-plan-msg]');
            const text = box.value;
            try {
                await navigator.clipboard.writeText(text);
            } catch {
                // Older browsers or no clipboard permission: copy the selected text instead.
                box.select();
                if (!document.execCommand?.('copy')) { setStatus(uiText("Automatisches Kopieren nicht möglich. Der Text ist markiert."), 'down'); return; }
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
            if (!Number.isInteger(by) || by < 1 || by >= war.teamSize) { setStatus(`${uiText("Bitte eine ganze Zahl zwischen 1 und")} ${war.teamSize - 1} ${uiText("wählen.")}`, 'down'); return; }
            moveBy = by;
            moveDir = card.querySelector('[data-move="dir"]').value === 'down' ? 'down' : 'up';
            bulk(first => moveSelected(war, first, selected, moveDir === 'up' ? by : -by),
                `${selected.size} ${uiText("Spieler um")} ${by} ${uiText("Positionen verschoben")}`);
        } else if (act === 'mirrorSel') {
            bulk(first => mirrorSelected(war, first, selected), tr("Selected members are back on their mirror base"));
        } else if (act === 'undo') {
            reset(effectivePlan(store.warPlans.plans[war.id], store.warPlans.defaults));
            dirty = false;
            setStatus(tr("Changes undone."));
            draw('[data-plan-act="save"]');
        } else if (act === 'save') {
            btn.disabled = true;
            setStatus(tr("Saving…"));
            try {
                const saved = await saveWarPlan(war.id, {slots:draft.slots,rules:draft.rules});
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
