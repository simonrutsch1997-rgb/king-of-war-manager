import {compactKpi,seg,bindToggle} from '../ui.js';
import {leagueDisplay} from '../league-display.js';
import {forecastAttackHistory,defenseRisk} from '../matchup-history.js';
import {riskBadge} from './rushRisk.js';
import {t as tr} from '../i18n.js';

import {playerIdentityHtml} from './playerCard.js';
import {uiText,locale,language} from '../i18n.js';
import {esc,num} from '../util.js';
import {store} from '../store.js';
import {memberOdds} from '../predict.js';
import {effectivePlan,planApplies} from '../warPlan.js';
import {attackSlots} from '../war-slots.js';
import {liveTargetOptions} from '../cw-live-targets.js';
import {departedWarMembers} from '../war-availability.js';
import {warAttackSlots,validCombatAttack} from '../combat-statistics.js';
import {categoryLabels,offenseScoreColor,rushBadge,trackedPerformance} from '../scouting.js';

const cache=new Map(), performanceCache=new Map();
export function rememberOpponentPerformance(tag,result){performanceCache.set(tag,{result,until:Date.now()+5*60*1000});}
export function cachedOpponentPerformance(tag){const entry=performanceCache.get(tag);return entry?.until>Date.now()?entry.result:null;}
const TTL=5*60*1000;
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
    return rows.length?("<p class=\"note\">"+uiText("Nach freien Angriffen und erwarteten Sternen sortiert. Kein neuer Aufstellungsvorschlag.")+"</p>")+rows.map(({m,o,assigned,free})=>`<div class="cw-profile-attack cw-alternative">${playerIdentityHtml({name:m.name,tag:m.tag,th:m.townhallLevel,size:'small',className:'cw-alternative-person',nameHtml:'#'+m.mapPosition+' · '+esc(m.name),meta:`TH ${m.townhallLevel} · ${m.remaining} ${m.remaining===1?l("Angriff offen ·","attack left ·"):uiText("Angriffe offen ·")} ${assigned} ${uiText("andere offene Ziele")}`})}<div class="cw-alternative-result"><strong>${num(o.p3*100,0)}% 3★ · ${num(o.mu,1)} ★</strong><p class="note">${free>0?uiText("Freie Kapazität"):uiText("Zielkonflikt prüfen")}</p></div></div>`).join(''):'';
}

const l=(de,en)=>language==='en'?en:de;
const note=text=>`<p class="note">${text}</p>`;
const section=(title,body,extra='')=>`<section class="cw-profile-section${extra?' '+extra:''}"><h3 class="card-title">${title}</h3>${body}</section>`;
const grid=(...items)=>`<div class="cw-profile-grid">${items.join('')}</div>`;
const bar=(n,color='var(--accent-solid)')=>Number.isFinite(n)
    ?`<div class="atk-bar" aria-hidden="true"><span style="width:${Math.max(0,Math.min(n,100))}%;background:${color}"></span></div>`:'';
const more=(title,body)=>body?`<details class="opp-more"><summary>${title}</summary>${body}</details>`:'';
const emptyHistory=()=>note(uiText('Keine belastbare Historie verfügbar.'));

function comparison(title,identity,badge,metrics,detail){
    return section(title,`<div class="opp-line">${identity}${badge}</div>`+metrics+detail,'opp-comparison');
}

function forecast(fit,options){
    if(!fit)return '';
    const m=fit.attacker;
    const attacker=m?playerIdentityHtml({name:m.name,th:m.th,size:'small',nameHtml:esc((m.position?'#'+m.position+' · ':'')+(m.name||m.tag)),meta:[options.matchupContext,m.th?'TH '+m.th:'',fit.d===0?tr('Equal'):Number.isFinite(fit.d)?l('Ziel ','Target ')+(fit.d<0?'+':'−')+Math.abs(fit.d)+' TH':''].filter(Boolean).join(' · ')}):'';
    const detail=fit.matchupAttacks!=null?more(l('Datenbasis','Evidence'),note(num(fit.matchupAttacks)+l(' persönliche und ',' personal and ')+num(fit.poolAttacks??0)+l(' vergleichbare Clanangriffe. ',' comparable clan attacks. ')+((fit.matchupWeight??0)>=6?uiText("Persönliche Daten tragen zur Schätzung bei."):uiText("Modellannahmen haben bei geringer persönlicher Datenbasis mehr Gewicht.")))):'';
    return comparison(l('Matchup · Prognose','Matchup · Forecast'),attacker,
        `<span class="badge ${esc(fit.tone)}">${esc(fit.label)}</span>`,
        (Number.isFinite(fit.mu)||Number.isFinite(fit.pct)?grid(
            compactKpi(uiText('Sternprognose'),Number.isFinite(fit.mu)?num(fit.mu,2)+' ★':'—',bar(fit.mu/3*100)),
            compactKpi(uiText('Dreisternechance'),Number.isFinite(fit.pct)?num(fit.pct)+'%':'—',bar(fit.pct))):''),detail);
}

function battle(war,enemy){
    const slots=warAttackSlots(war,war.opponent,{preparation:war.state==='preparation'});
    const remaining=slots.players?.find(m=>m.tag===enemy.tag)?.remaining;
    const attacks=(enemy.attacks||[]).filter(valid);
    const best=valid(enemy.bestOpponentAttack)?enemy.bestOpponentAttack:null;
    const targets=new Map((war.clan.members||[]).map(m=>[m.tag,m]));
    const title=war.state==='warEnded'?l('Ausgewählter Krieg','Selected war'):uiText('Aktueller Krieg');
    const result=a=>num(a.stars)+' ★ · '+num(a.destructionPercentage,1)+'%';
    const summary=section(title,grid(
        compactKpi(uiText('Angriffe erfasst'),num(attacks.length),remaining==null?uiText('Daten unvollständig'):num(remaining)+' '+(war.state==='warEnded'?uiText('verpasst'):uiText('offen'))),
        compactKpi(l('Bestes Ergebnis gegen diese Basis','Best hit on this base'),best?num(best.stars)+' / 3 ★':'—',best?num(best.destructionPercentage,1)+'%':l('Kein Ergebnis erfasst','No recorded result'))));
    const list=attacks.map(a=>{
        const target=targets.get(a.defenderTag);
        return `<div class="cw-profile-attack">${playerIdentityHtml({name:target?.name||a.defenderTag,th:target?.townhallLevel,size:'small'})}<strong>${result(a)}</strong></div>`;
    }).join('');
    return {summary,log:list?section(l('Angriffe im ausgewählten Krieg','Attacks in selected war'),list):''};
}

function historySummary(stats,source,full=false){
    const tiles=[];
    if(stats?.used){
        tiles.push(compactKpi(uiText('Ø Sterne'),num(stats.avgStars,2)+' ★'),compactKpi(uiText('Dreisternequote'),percent(stats.tripleRate)));
        if(full)tiles.push(compactKpi(uiText('Ø Zerstörung'),num(stats.avgDestruction,1)+'%'),compactKpi(uiText('Angriffe'),num(stats.used)));
    }
    if(full||!stats?.used){
        if(Number.isFinite(stats?.participation))tiles.push(compactKpi(uiText('Angriffsquote'),percent(stats.participation)));
        if(stats?.missed!=null)tiles.push(compactKpi(uiText('Verpasste Angriffe'),num(stats.missed)));
    }
    const label=[stats&&!(full&&stats.used)?num(stats.used)+' '+(stats.used===1?uiText('Angriff'):uiText('Angriffe')):'',esc(source)].filter(Boolean).join(' · ');
    return section(uiText('Historische Kampfleistung'),tiles.length?grid(...tiles)+note(label):emptyHistory());
}

export function opponentHistoryHtml(stats,source){
    const lines=Object.entries(stats?.matchups||{}).filter(([,v])=>v.n>0).map(([k,v])=>{
        const label=k==='higher'?uiText('Höheres TH'):k==='same'?uiText('Gleiches TH'):uiText('Niedrigeres TH');
        return `<div class="cw-matchup-bar"><div class="row"><span>${label} · ${num(v.n)} ${uiText('Angriffe')}</span><strong>${num(v.stars/v.n,2)} ★</strong></div>${bar(v.stars/v.n/3*100)}</div>`;
    }).join('');
    return historySummary(stats,source,true)+(lines?section(uiText('Angriffsleistung nach TH-Matchup'),lines):'');
}

export function opponentWarContextHtml(war,enemy,fit,history=[],options={}){
    const stats=trackedPerformance(history.filter(w=>w.id!==war.id),war.opponent.tag).get(enemy.tag);
    const source=l('CW und CWL in diesem Clan · ohne ausgewählten Krieg','CW and CWL in this clan · excluding selected war');
    const {summary,log}=battle(war,enemy);
    const forecastHtml=forecast(fit,options);
    const alternatives=alternativesHtml(war,enemy,fit,options);
    const overview=(war.state==='warEnded'?summary:forecastHtml)+'<div data-rating></div>'+
        (war.state==='warEnded'?'':summary)+historySummary(stats,source)+
        more(uiText('Mögliche Angreifer'),alternatives);
    const combat=log+opponentHistoryHtml(stats,source)+(war.state==='warEnded'?forecastHtml:'')+
        (options.stats?more(l('Zusätzliche Clanauswertung','Additional clan statistics'),opponentHistoryHtml(options.stats,options.source)):'');
    return {overview,combat};
}

function rating(profile,defense,th,loading,enemy){
    const score=profile?.th===th?profile?.score:null;
    const risk=defense.score;
    const color={normal:'var(--good)',watch:'var(--warn)',high:'var(--warn)',severe:'var(--bad)'}[defense.status]||'var(--muted)';
    const base=playerIdentityHtml({
        name:l('Gegnerbasis','Enemy base')+(enemy.mapPosition?' #'+enemy.mapPosition:''),
        th,size:'small',meta:[th?'TH '+th:'',defense.n?num(defense.n)+' '+(defense.n===1?l('Krieg','war'):l('Kriege','wars')):''].filter(Boolean).join(' · ')
    });
    const metric=(label,value,text,tone)=>compactKpi(label,
        Number.isFinite(value)?`<span style="color:${tone}">${text}</span>`:text,
        Number.isFinite(value)?bar(value,tone):'<span class="atk-bar" aria-hidden="true"></span>');
    const detail=note(l('Ein hoher Rush-Score steht für guten Offensivausbau. Ein höheres Defensivrisiko deutet auf eine schwächere Verteidigung hin.',
        'A high Rush score indicates strong offensive upgrades. Higher defensive risk suggests weaker defense.'));
    return comparison(l('Gegnerbewertung','Opponent assessment'),base,riskBadge(defense),grid(
        metric(l('Rush-Score','Rush score'),score,Number.isFinite(score)?num(score)+'%':loading?'…':'—',offenseScoreColor(score)),
        metric(uiText('Defensivrisiko'),risk,risk==null?'—':num(risk)+'/100',color)),
        more(l('Bewertung','Scoring'),detail));
}

export function opponentProfileHtml(p){
    const profile=p.offense;
    const pets=new Set(p.petNames||[]);
    const rows={heroes:p.heroes,troops:p.troops?.filter(t=>!pets.has(t.name)),pets:p.troops?.filter(t=>pets.has(t.name)),spells:p.spells,equipment:p.heroEquipment};
    const categories=Object.entries(categoryLabels).map(([key,label])=>{
        const score=profile?.categories?.[key]?.score;
        const list=rows[key]||[];
        if(!list.length&&!Number.isFinite(score))return '';
        const heading=`<span class="opp-line"><span>${tr(label)}</span><strong style="color:${offenseScoreColor(score)}">${Number.isFinite(score)?num(score)+'%':'—'}</strong></span>${bar(score,offenseScoreColor(score))}`;
        return list.length?more(heading,`<div class="opponent-levels">${list.map(r=>`<div><span>${esc(r.name)}</span><strong>Lv. ${esc(r.level??'—')} / ${esc(r.maxLevel??'—')}</strong></div>`).join('')}</div>`):`<div>${heading}</div>`;
    }).join('');
    const stamp=Date.parse(p.fetchedAt);
    const source=p.demo?uiText('Simulierte Demodaten'):p.snapshot?uiText('Gespeicherter Test-Datenstand'):l('Profilstand','Profile data');
    const info=[p.townHallLevel?'TH '+p.townHallLevel:'',source,Number.isFinite(stamp)?new Date(stamp).toLocaleString(locale):uiText('Zeitpunkt unbekannt'),profile?.stale?tr('Outdated'):''].filter(Boolean).join(' · ');
    return section(l('Offensivausbau','Offense'),
        note(esc(info))+(profile?`<div class="opp-line">${rushBadge(profile)}<span class="note">${tr('Reference: previous TH {0}',profile.target)}</span></div>${bar(profile.score,offenseScoreColor(profile.score))}`:'')+
        (categories||note(uiText('Keine Ausbaudaten verfügbar.')))+
        (profile?more(l('Bewertung und Referenz','Scoring and reference'),note(tr('Offense only; defenses, walls and traps are unavailable. L.A.S.S.I, Mighty Yak and Poison Lizard are excluded. Equipment is informational. Reference data: Goblins Farm, build {0}.',esc(profile.build??'—')))):''));
}

export function openLiveOpponent(war,tag,fit,options={}){
    const enemy=options.player||war?.opponent?.members?.find(m=>m.tag===tag);
    if(!enemy)return;
    const history=[...(store.wars||[]),...(store.cwl||[]).flatMap(s=>s.wars||[])];
    const th=enemy.townhallLevel??enemy.townHallLevel;
    const defense=options.defense??defenseRisk(forecastAttackHistory(history,new Date().toISOString(),{archiveWars:store.archiveWars,matchupProfiles:store.matchupProfiles}),tag,th);
    const parts=war?opponentWarContextHtml(war,enemy,fit,history,options):{
        overview:'<div data-rating></div>'+historySummary(options.stats,options.source),
        combat:opponentHistoryHtml(options.stats,options.source)
    };
    const dialog=document.createElement('dialog');
    dialog.className='live-opponent-dialog card';
    dialog.setAttribute('aria-label',l('Gegnerprofil','Opponent profile')+' · '+(enemy.name||tag));
    const identity=playerIdentityHtml({name:enemy.name,tag,th,
        nameHtml:esc((enemy.mapPosition?'#'+enemy.mapPosition+' · ':'')+(enemy.name||tag)),
        metaHtml:esc([th?(war?uiText('Kriegs-TH'):'TH')+' '+th:'',war?.opponent?.name||options.clanName].filter(Boolean).join(' · '))});
    const tabs=[{value:'overview',label:uiText('Übersicht')},{value:'combat',label:uiText('Kampfleistung')},{value:'progress',label:l('Ausbau','Upgrades')}];
    dialog.innerHTML=`<div class="cw-opponent-head">
        <div class="opp-line">${identity}<button class="btn" type="button" data-close aria-label="${uiText('Schließen')}">×</button></div>
        <div class="opp-line note"><span>${esc(tag)}</span><span data-league></span></div>
        ${seg('opponent',l('Gegnerprofil','Opponent profile'),tabs,'overview')}
        </div><div class="cw-opponent-scroll">
        <div data-panel="overview" class="opp-overview">${parts.overview}</div>
        <div data-panel="combat" hidden>${parts.combat}</div>
        <div data-panel="progress" hidden aria-live="polite"></div></div>`;
    const scroller=dialog.querySelector('.cw-opponent-scroll');
    bindToggle(dialog,'opponent',value=>{
        for(const panel of scroller.children)panel.hidden=panel.dataset.panel!==value;
        scroller.scrollTop=0;
    });
    const opener=document.activeElement;
    document.body.append(dialog);
    dialog.addEventListener('close',()=>{dialog.remove();if(opener?.isConnected)opener.focus({preventScroll:true});},{once:true});
    dialog.querySelector('[data-close]').onclick=()=>dialog.close();
    dialog.showModal();
    const body=dialog.querySelector('[data-panel="progress"]');
    const key=war?.id+'|'+tag;
    const fallback=options.profile?{offense:options.profile,townHallLevel:options.profile.th,fetchedAt:options.profile.fetchedAt,demo:options.profile.demo}:null;
    function draw(p,state){
        if(!dialog.isConnected)return;
        const league=p?.league?{name:p.league,id:p.leagueId}:enemy.leagueTier||enemy.league;
        dialog.querySelector('[data-league]').innerHTML=league?leagueDisplay(typeof league==='string'?{name:league}:league,'player',20):'';
        dialog.querySelector('[data-rating]').innerHTML=rating(p?.offense,defense,th,state==='loading',enemy);
        const changed=[p?.name&&p.name!==enemy.name?p.name:'',p?.clan?.name&&p.clan.name!==war?.opponent?.name?p.clan.name:''].filter(Boolean);
        body.innerHTML=(changed.length?note(l('Aktuell · ','Current · ')+esc(changed.join(' · '))):'')+
            (p?opponentProfileHtml(p):'')+
            (state==='loading'?note(uiText('Live-Profil wird geladen …')):
            state==='failed'?note(uiText('Live-Profil momentan nicht verfügbar.'))+`<button class="btn" type="button" data-retry>${uiText('Erneut versuchen')}</button>`:
            state==='guest'?note(l('Live-Profildaten sind für Gäste gesperrt.','Live profile data is restricted for guests.')):
            !p?note(uiText('Keine Ausbaudaten verfügbar.')):'');
        const retry=body.querySelector('[data-retry]');
        if(retry)retry.onclick=load;
    }
    async function load(){
        if(!war)return draw(fallback);
        if(store.session?.role==='guest')return draw(fallback,'guest');
        const entry=cache.get(key);
        if(entry?.until>Date.now())return draw(entry.profile);
        draw(fallback,'loading');
        try{
            const res=await fetch('api/scouting/live-opponent/'+encodeURIComponent(tag)+'?'+new URLSearchParams({war:war.id}),{cache:'no-store'});
            if(!res.ok)return draw(fallback,res.status===403?'guest':'failed');
            const profile=await res.json();
            if(profile.tag!==tag)throw Error('Profile mismatch');
            const saved={profile,until:Date.now()+TTL};
            cache.set(key,saved);
            setTimeout(()=>{if(cache.get(key)===saved)cache.delete(key);},TTL);
            draw(profile);
        }catch{draw(fallback,'failed');}
    }
    void load();
}
