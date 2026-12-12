import {uiText,locale} from '../i18n.js';
import {esc,thImg,num} from '../util.js';
import {store} from '../store.js';
import {memberOdds} from '../predict.js';
import {effectivePlan,planApplies} from '../warPlan.js';
import {attackSlots} from '../war-slots.js';
import {liveTargetOptions} from '../cw-live-targets.js';
import {departedWarMembers} from '../war-availability.js';
import {warAttackSlots,validCombatAttack} from '../combat-statistics.js';
import {offenseDetails,trackedPerformance} from '../scouting.js';

const cache=new Map(), performanceCache=new Map();
export function rememberOpponentPerformance(tag,result){performanceCache.set(tag,{result,until:Date.now()+5*60*1000});}
export function cachedOpponentPerformance(tag){const entry=performanceCache.get(tag);return entry?.until>Date.now()?entry.result:null;}
const TTL=5*60*1000;
const metric=(label,value)=>`<div class="cw-profile-metric"><span class="note">${label}</span><strong>${value}</strong></div>`;
const percent=n=>Number.isFinite(n)?num(n*100,1)+'%':'—';
const valid=a=>validCombatAttack({stars:a?.stars,destruction:a?.destructionPercentage});
export function attackerAlternatives(war,enemy,odds,plan,limit=3,now=Date.now()){
    if(!odds||enemy.bestOpponentAttack?.stars===3||!['preparation','inWar'].includes(war.state))return [];
    const slots=warAttackSlots(war,war.clan,{preparation:war.state==='preparation'});
    if(!slots.players)return [];
    const targets=plan?attackSlots(war,plan):{};
    const departed=departedWarMembers(war,store.clan,now);
    // During CW combat use the same next-attack eligibility and fixed-target
    // reservations as the planner. An unpublished mirror is not binding.
    const live=war.kind==='regular'&&war.state==='inWar';
    const effective=plan?.saved?plan:effectivePlan(null,{rules:{firstAttack:'free',secondAttack:'free',recommendations:plan?.rules?.recommendations}});
    const options=live?new Map((liveTargetOptions(war,effective,odds,now).find(b=>b.tag===enemy.tag)?.options||[]).map(o=>[o.m.tag,o])):null;
    return slots.players.filter(m=>m.remaining>0&&!departed.has(m.tag)&&!(m.attacks||[]).some(a=>a.defenderTag===enemy.tag)&&(!options||options.has(m.tag))).flatMap(m=>{
        const o=odds(m.tag,m.townhallLevel,enemy.townhallLevel,enemy.tag);
        if(!o||!Number.isFinite(o.mu)||!Number.isFinite(o.p3))return [];
        const assigned=(targets[m.tag]||[]).slice((m.attacks||[]).length).map(s=>s.target).filter(t=>t&&t!==enemy.tag&&war.opponent.members.find(e=>e.tag===t)?.bestOpponentAttack?.stars!==3&&!m.attacks?.some(a=>a.defenderTag===t));
        return [{m,o,assigned:assigned.length,free:m.remaining-assigned.length}];
    }).sort((a,b)=>Number(b.free>0)-Number(a.free>0)||b.o.mu-a.o.mu||b.o.p3-a.o.p3).slice(0,limit);
}
function alternativesHtml(war,enemy,fit,options){
    if(!store.session?.shared||!fit?.attacker)return '';
    let odds;try{odds=memberOdds(war);}catch{return '';}
    const stored=store.warPlans?.plans?.[war.id];
    const plan=options.plan??(planApplies(war)?effectivePlan(stored,store.warPlans?.defaults):null);
    const rows=attackerAlternatives(war,enemy,odds,plan);
    return rows.length?("<h4 class=\"card-title\">"+uiText("Mögliche Angreifer")+"</h4><p class=\"note\">"+uiText("Nach freien Angriffen und erwarteten Sternen sortiert. Kein neuer Aufstellungsvorschlag.")+"</p>")+rows.map(({m,o,assigned,free})=>`<div class="cw-profile-attack cw-alternative"><div class="cw-alternative-person"><img class="th-sm" src="${thImg(m.townhallLevel)}" alt="TH ${esc(m.townhallLevel)}"><div class="min-w-0"><strong>#${m.mapPosition} · ${esc(m.name)}</strong><p class="note">TH ${m.townhallLevel} · ${m.remaining} ${uiText("Angriffe offen ·")} ${assigned} ${uiText("andere offene Ziele")}</p></div></div><div class="cw-alternative-result"><strong>${num(o.p3*100,0)}% 3★ · ${num(o.mu,1)} ★</strong><p class="note">${free>0?uiText("Freie Kapazität"):uiText("Zielkonflikt prüfen")}</p></div></div>`).join(''):'';
}
export function opponentWarContextHtml(war,enemy,fit,history=[],options={}){
    const slots=warAttackSlots(war,war.opponent,{preparation:war.state==='preparation'});
    const remaining=slots.players?.find(m=>m.tag===enemy.tag)?.remaining;
    const attacks=(enemy.attacks||[]).filter(valid);
    const best=valid(enemy.bestOpponentAttack)?enemy.bestOpponentAttack:null;
    const historic=trackedPerformance(history.filter(w=>w.id!==war.id),war.opponent.tag).get(enemy.tag);
    const count=historic?.used||0;
    const target=new Map((war.clan.members||[]).map(m=>[m.tag,m]));
    return `<section class="cw-profile-section"><h3 class="card-title">${uiText("Matchup und Kampfstand")}</h3>
    ${fit?`<p class="note">${fit.attacker?(options.matchupContext?esc(options.matchupContext)+' · ':'')+uiText("Angriff von #")+esc(fit.attacker.position??'—')+' · '+esc(fit.attacker.name||fit.attacker.tag)+' (TH '+esc(fit.attacker.th)+uiText(") auf diese Basis"):uiText("Angriffseinschätzung ohne zugeordneten Angreifer")}</p><div class="cw-profile-grid">${metric(uiText("Schwierigkeit"),`<span class="badge ${esc(fit.tone)}">${esc(fit.label)}</span>`)}${metric(uiText("Dreisternechance"),fit.pct==null?'—':num(fit.pct)+'%')}${metric(uiText("Erwartete Sterne"),Number.isFinite(fit.mu)?num(fit.mu,2)+' ★':'—')}${metric(uiText("TH-Differenz"),Number.isFinite(fit.d)?num(-fit.d)+' TH':'—')}</div><p class="note">${uiText("Prognose für dieses konkrete Angriffsziel, kein beobachtetes Ergebnis.")}</p>${fit.matchupAttacks!=null?`<p class="note">Datenbasis: ${num(fit.matchupAttacks)} ${uiText("persönliche,")} ${num(fit.poolAttacks??0)} ${uiText("vergleichbare Clanangriffe.")} ${(fit.matchupWeight??0)>=6?uiText("Persönliche Daten tragen zur Schätzung bei."):uiText("Modellannahmen haben bei geringer persönlicher Datenbasis mehr Gewicht.")}</p>`: ''}${alternativesHtml(war,enemy,fit,options)}`:''}
    <div class="cw-profile-grid">${metric(uiText("Angriffe erfasst"),num(attacks.length))}${metric(war.state==='warEnded'?uiText("Verpasste Angriffe"):uiText("Verbleibende Angriffe"),remaining==null?'—':num(remaining))}${metric(uiText("Beste erlittene Sterne"),best?num(best.stars)+' / 3':'—')}${metric(uiText("Beste erlittene Zerstörung"),best?num(best.destructionPercentage,1)+'%':'—')}</div>
    ${attacks.length?`<div class="stack">${attacks.map(a=>`<div class="cw-profile-attack"><span>${esc(target.get(a.defenderTag)?.name||a.defenderTag||'—')} · TH ${target.get(a.defenderTag)?.townhallLevel??'—'}</span><strong>${num(a.stars)} ★ · ${num(a.destructionPercentage,1)}%</strong></div>`).join('')}</div>`:("<p class=\"note\">"+uiText("Keine Angriffe erfasst.")+"</p>")}</section>
    ${options.hideHistory?'':opponentHistoryHtml(historic,uiText("Lokal erfasste CW/CWL-Auftritte in diesem Clan, ohne den ausgewählten Krieg."))}`;

}
export function opponentHistoryHtml(stats,source){
    const count=stats?.used||0;
    return `<section class="cw-profile-section"><h3 class="card-title">${uiText("Historische Kampfleistung")}</h3><p class="note">${esc(source)}</p>
    <div class="cw-profile-grid">${metric(uiText("Angriffe"),stats?num(count):'—')}${metric(uiText("Ø Sterne"),count?num(stats.avgStars,2):'—')}${metric(uiText("Dreisternequote"),percent(stats?.tripleRate))}${metric(uiText("Ø Zerstörung"),count?num(stats.avgDestruction,1)+'%':'—')}${metric(uiText("Angriffsquote"),percent(stats?.participation))}${metric(uiText("Verpasste Angriffe"),stats?.missed==null?'—':num(stats.missed))}</div>
    ${stats?("<h4 class=\"card-title\">"+uiText("Angriffsleistung nach TH-Matchup")+"</h4>")+Object.entries(stats.matchups||{}).map(([k,v])=>`<div class="cw-matchup-bar"><div class="row"><span>${k==='higher'?uiText("Höheres TH"):k==='same'?uiText("Gleiches TH"):uiText("Niedrigeres TH")}</span><strong>${v.n?num(v.stars/v.n,2)+' ★':'—'}</strong></div><div class="atk-bar"><span style="width:${v.n?Math.min(100,v.stars/v.n/3*100):0}%"></span></div><span class="note">${num(v.n)} ${uiText("erfasste Angriffe")}</span></div>`).join(''):("<p class=\"note\">"+uiText("Keine belastbare Historie verfügbar.")+"</p>")}</section>`;
}
export function opponentProfileHtml(p){
    const groups=[[uiText("Helden"),p.heroes],[uiText("Truppen, Belagerungsmaschinen und Begleiter"),p.troops],[uiText("Zauber"),p.spells],[uiText("Heldenausrüstung"),p.heroEquipment]];
    return `<div class="stack"><section class="cw-profile-section"><div class="row"><img class="th-img" src="${thImg(p.townHallLevel)}" alt=""><div class="min-w-0"><h3 class="card-title">${esc(p.name||p.tag)}</h3><p class="note">${esc(p.tag)} · Live-TH ${esc(p.townHallLevel)} · ${esc(p.clan?.name||'—')} · ${esc(p.league||uiText("Liga unbekannt"))}</p></div></div><p class="note">${p.demo?uiText("Simulierte Demodaten"):p.snapshot?uiText("Gespeicherter Test-Datenstand"):uiText("Live-Profil")} · ${esc(p.fetchedAt?new Date(p.fetchedAt).toLocaleString(locale):uiText("Zeitpunkt unbekannt"))}</p><h3 class="card-title">${uiText("Offensiver Ausbaugrad")}</h3>${offenseDetails(p.offense?{...p.offense,fetchedAt:p.fetchedAt}:null)}<p class="note">${uiText("Der Ausbaugrad beschreibt die Offensive, nicht die Verteidigungsstärke der Basis.")}</p></section><section class="cw-profile-section"><h3 class="card-title">${uiText("Ausrüstungs- und Truppendetails")}</h3>${groups.map(([label,rows])=>`<details class="card cw-profile-levels"><summary class="card-title">${label} <span class="note">· ${rows?.length??0} ${uiText("Einträge")}</span></summary><div class="opponent-levels">${rows?.length?rows.map(r=>`<div><span>${esc(r.name)}</span><strong>Lv. ${esc(r.level)} / ${esc(r.maxLevel??'—')}</strong></div>`).join(''):("<p class=\"note\">"+uiText("Keine Daten verfügbar.")+"</p>")}</div></details>`).join('')}</section></div>`;
}
export function openLiveOpponent(war,tag,fit,options={}){
    const cached=cachedOpponentPerformance(tag);
    if(cached?.stats&&!options.stats)options={...options,stats:cached.stats,source:uiText("Archiv und lokale Angriffe · 90 Tage")+(cached.stale||cached.unavailable?(" "+uiText("· teilweise verfügbar")):'')};
    const enemy=options.player||war?.opponent?.members?.find(m=>m.tag===tag);
    if(!enemy)return;
    const dialog=document.createElement('dialog');
    dialog.className='live-opponent-dialog card';
    const history=[...(store.wars||[]),...(store.cwl||[]).flatMap(s=>s.wars||[])];
    dialog.innerHTML=`<div class="card-head cw-opponent-head"><div class="row"><img class="th-img" src="${thImg(enemy.townhallLevel??enemy.townHallLevel)}" alt=""><div class="min-w-0"><h2 class="card-title">#${esc(enemy.mapPosition??'—')} · ${esc(enemy.name)}</h2><p class="note">${uiText("Gegnerprofil ·")} ${war?uiText("Kriegs-TH"):'TH'} ${esc(enemy.townhallLevel??enemy.townHallLevel)} · ${esc(war?.opponent?.name||options.clanName||'—')}</p></div></div><button class="btn" type="button" data-close>${uiText("Schließen")}</button></div><div class="stack cw-opponent-scroll">${war?opponentWarContextHtml(war,enemy,fit,history,{hideHistory:!!options.stats,matchupContext:options.matchupContext,plan:options.plan}):''}${options.stats?opponentHistoryHtml(options.stats,options.source||uiText("Erfasste Angriffe")):!war?opponentHistoryHtml(null,uiText("Keine bestätigten Daten")):''}<div data-live-body aria-live="polite">${uiText("Live-Profil wird geladen …")}</div></div>`;
    document.body.append(dialog);
    dialog.addEventListener('close',()=>dialog.remove(),{once:true});
    dialog.querySelector('[data-close]').onclick=()=>dialog.close();
    dialog.showModal();
    const body=dialog.querySelector('[data-live-body]');
    const key=(war?.id||'clan')+'|'+tag;
    if(options.profile){body.innerHTML=("<section class=\"cw-profile-section\"><h3 class=\"card-title\">"+uiText("Offensiver Ausbaugrad")+"</h3>")+offenseDetails(options.profile)+'</section>';if(!war)return;}
    if(!war){body.innerHTML=("<p class=\"note\">"+uiText("Keine Ausbaudaten verfügbar.")+"</p>");return;}
    async function load(){
        if(!options.profile)body.textContent=uiText("Live-Profil wird geladen …");
        try{
            let entry=cache.get(key);
            if(!entry||entry.until<=Date.now()){
                const res=await fetch('api/scouting/live-opponent/'+encodeURIComponent(tag)+'?'+new URLSearchParams({war:war.id}),{cache:'no-store'});
                if(!res.ok)throw Error();
                entry={profile:await res.json(),until:Date.now()+TTL};
                cache.set(key,entry);
                setTimeout(()=>{if(cache.get(key)===entry)cache.delete(key);},TTL);
            }
            if(dialog.isConnected)body.innerHTML=opponentProfileHtml(entry.profile);
        }catch{if(dialog.isConnected){body.innerHTML=(options.profile?offenseDetails(options.profile):'')+("<p class=\"note\">"+uiText("Live-Profil momentan nicht verfügbar.")+"</p><button class=\"btn\" type=\"button\">"+uiText("Erneut versuchen")+"</button>");body.querySelector('button').onclick=load;}}
    }
    void load();
}
