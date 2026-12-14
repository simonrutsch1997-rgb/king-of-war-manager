import {absenceAt} from '../assessment-window.js';
import {setDropdownOptionsProvider} from '../dropdown.js';
import {choiceRowContent,choiceGradeTone,targetChoiceLabel,targetChoiceMetrics} from '../select-options.js';
import {cwlRoundNavHtml} from './cwlRoundNav.js';
import {uiText,locale} from '../i18n.js';
import {navigation,viewState} from '../navigation-state.js';
import {warPlayerCell,warMatchupRow,warMatchupMetric,warMatchupQuality,warPlannerPlayer,warPlannerSlotIdentity,warPlannerTargetLock} from './warMatchupRow.js';
import {cwlMatchupListHtml,bindCwlLineupFilters} from './cwlMatchupList.js';
import {prewarMemberOdds} from '../predict.js';
import {warHero,futureCwlHero,fillPredictions} from './warParts.js';
import {tacticalWarMessage} from '../operational.js';
import {cwlReleaseConfirmed,cwlReleaseStatus,cwlTacticPlan,cwlProjectedStars,defaultCwlTactic,cwlDynamicSuggestion,assessCwlTargets,cwlTacticAfterSwap} from '../cwl-tactics.js';
import {cwlTacticalOdds} from '../cwl-simulation.js';
import {targetDifficulty} from './warPlanCard.js';
import {leagueDisplay} from '../league-display.js';
import {cwlNav} from './war-nav.js';
import {t as tr} from '../i18n.js';
import {store} from '../store.js';
import {leagueSimulationHtml,roundSimulationHtml} from './cwlSimulation.js';
import {roundComparison,lineupPlayerHtml} from './cwlLineups.js';
import {cwlUsageIndex,roundSummaryHtml} from './cwlRoundSummary.js';
import {clanHref} from '../scouting.js';
import {esc,fmtSeason,num,thImg} from '../util.js';
import {kpi,seg,bindToggle,select,bindSelect,noDataMessage,mountTable} from '../ui.js';
import {reconcileRegisteredRoster,reconcilePublishedRoster,registeredCwlRoster,cwlPlanningGate,nextSeason,seasonRoster,plannerDisplayRoster,seasonRounds,makeCwlRating,optimizeCwl,bestTargets,seasonProgress,REWARD_STARS,competitiveBaseline,assessCwlSwap,completeCwlLineups,cwlPlanWritePayload,missedCwlRounds,isAutoBlocked,sortLineup} from '../cwl-planner.js';

const rounds=[1,2,3,4,5,6,7];
const planPath=s=>'api/cwl-plans/'+encodeURIComponent(s);
const selectedSeason=s=>store.cwl.find(x=>x.season===s);
const today=()=>new Date().toISOString().slice(0,7);
const formatDate=d=>d.toISOString().replace(/[-:]/g,'');
const ratingCutoff=league=>formatDate(new Date(league?.state==='ended'?Math.min(Date.now(),...((league?.wars||[]).filter(w=>w.ours).map(w=>Date.parse(w.startTime?.replace(/^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})/,'$1-$2-$3T$4:$5:$6'))).filter(Number.isFinite))):Date.now()));
// Compare all historical war snapshots, not only the selected league. A
// newly completed regular CW changes the upcoming CWL rating too.
export const warEvidenceSignature=wars=>JSON.stringify([...new Map(wars.map(w=>[w.id,w])).values()].sort((a,b)=>a.id.localeCompare(b.id)));
const empty=(size=15)=>({teamSize:size,minRounds:3,excludeMissed:true,selected:[],unavailable:{},lineups:{},reinstatedMisses:{},tactics:{},lineupLocks:{},manualRoster:null});
const message=(root,s)=>{for(const e of root.querySelectorAll('#cwlPlannerMessage,#cwlRoundMessage'))e.textContent=s;};
const request=async(s,body)=>{
    const res=await fetch(planPath(s),body?{method:'PUT',headers:{'Content-Type':'application/json','X-Requested-With':'fetch'},body:JSON.stringify(cwlPlanWritePayload(body)),cache:'no-store'}:{cache:'no-store'});
    const data=await res.json().catch(()=>({}));
    if(!res.ok)throw Object.assign(Error(data.error||tr('Could not load CWL plan.')),{status:res.status});
    return data;
};

// Preserve a visible, identifiable control across full redraws and simulation
// height changes. Restoring scrollY alone would still move the clicked row.
export function cwlTargetMenu(tag,choices,current,strategy){
    return `<div class="cwl-choice-control"><button type="button" class="btn" data-cwl-open-choice data-cwl-target="${esc(tag)}">${uiText("Ziel bearbeiten")}</button><dialog class="cwl-choice-dialog" aria-label="${uiText("Angriffsziel auswählen")}"><div class="cwl-choice-head"><strong>${uiText("Angriffsziel auswählen")}</strong><button type="button" class="btn" data-cwl-close-choice autofocus>${uiText("Schließen")}</button></div><div class="cwl-choice-body"><p class="note">${uiText("Bewertung für diesen Spieler und den angezeigten Gegner. Fixierte Ziele bleiben erhalten; übrige Ziele folgen der Strategie.")}</p><div class="cwl-swap-options"><button type="button" class="btn" data-cwl-target-choice="" data-cwl-target="${esc(tag)}">${strategy==='manual'?uiText("Freie Zielwahl"):uiText("Automatisch")}</button>${choices.map(c=>{const tone=choiceGradeTone[c.grade],label=targetChoiceLabel(c.grade),b=c.base;return `<button type="button" class="btn cwl-swap-choice choice-row" data-cwl-target-choice="${esc(b.tag)}" data-cwl-target="${esc(tag)}" aria-pressed="${current===b.tag}">${choiceRowContent({label:'#'+b.mapPosition+' · '+b.name+' · TH '+b.townhallLevel,status:label,tone})}<span class="note">${targetChoiceMetrics(c)}${current===b.tag?(" "+uiText("· Aktuelles Ziel")):''}</span></button>`;}).join('')}</div></div></dialog></div>`;
}

export function cwlSwapMenu(out,options,isBlocked=()=>false,{count=options.length,free=false}={}){
    const labels={better:tr('Better'),neutral:tr('Equivalent'),tradeoff:tr('Trade-off'),risk:tr('Risk'),unknown:uiText('Keine Prognose')};
    const signed=v=>Number.isFinite(v)?(v>=0?'+':'')+num(v,2):'—';
    return `<div class="cwl-choice-control"><button type="button" class="btn" data-cwl-open-choice data-swap="${esc(out)}">${tr(out?'Replace player':'Add player')} · ${count}</button><dialog class="cwl-choice-dialog" aria-label="${uiText("Spieler auswählen")}"><div class="cwl-choice-head"><strong>${uiText("Spieler auswählen")}</strong><button type="button" class="btn" data-cwl-close-choice autofocus>${uiText("Schließen")}</button></div><div class="cwl-choice-body"><p class="note">${uiText(free?"Kadervergleich anhand empfohlener Ziele; freie Zielwahl bleibt bestehen.":"Teamprognose für den angezeigten Gegner mit aktueller Strategie und fixierten Zielen.")}</p><div class="cwl-swap-options">${options.map(({x,a})=>{const tone=choiceGradeTone[a.grade],label=labels[a.grade]||labels.unknown;return `<button type="button" class="btn cwl-swap-choice choice-row" data-swap-choice="${esc(x.tag)}" data-swap="${esc(out)}">${choiceRowContent({label:x.name+' · TH '+x.th,status:label,tone})}<span class="note">${uiText("Team")} ${signed(a.starDelta)} ★${a.marginDelta===null?'':' · '+tr('Margin')+' '+signed(a.marginDelta)} · ${a.rewardLeft?(uiText("noch")+" ")+a.rewardLeft+(" "+uiText("★ bis Bonus")):uiText("Bonus erreicht")}${a.removedCore?" · "+uiText("Stammspieler geschützt"):a.weakened?" · "+uiText("Kadergrenze überschritten"):""}${isBlocked(x)?(" "+uiText("· verpasster Angriff")):''}</span></button>`;}).join('')}</div></div></dialog></div>`;
}

export function preservePlannerViewport(content, update){
    const selector='#cwlReleaseLineup,#cwlReleaseTactics,#cwlAdoptActual,[data-cwl-open-choice],[data-cwl-target],[data-cwl-lock],[data-lineup-lock],#cwlTacticStrategy,#cwlTacticBinding,#cwlTacticUpdateMode,#cwlRefreshRound,#cwlOptimizeLive,[data-planner-tab],[data-player],[data-availability],[data-focus-round],[data-reinstate],[data-swap],#cwlTeamSize,#cwlMinRounds,#cwlGenerate,#cwlConfirmRoster,#cwlSave,#cwlSaveRound,#cwlPublish,#cwlSelectAll,#cwlClear,#cwlOpponentChoice,#cwlRosterTable,#cwlAvailability,#cwlRoundSimulation,#cwlLeagueSimulation';
    const key=e=>e.id?'id:'+e.id:JSON.stringify([e.tagName,e.dataset.player,e.dataset.availability,e.dataset.round,e.dataset.focusRound,e.dataset.reinstate,e.dataset.swap,e.dataset.cwlOpenChoice!==undefined,e.dataset.cwlTarget,e.dataset.cwlLock,e.dataset.lineupLock]);
    const controls=[...content.querySelectorAll(selector)];
    const active=document.activeElement;
    const focus=controls.includes(active)?key(active):null;
    const visible=controls.map(e=>({e,key:key(e),rect:e.getBoundingClientRect()})).filter(({rect})=>rect.bottom>0&&rect.top<window.innerHeight);
    // Prioritize the actual checkbox, even when a section above changes height.
    const anchor=visible.find(a=>a.e===active)||visible.find(a=>a.e.matches('input,button,select')&&a.rect.top>=0)||visible[0];
    const x=window.scrollX,y=window.scrollY;
    update();
    const next=[...content.querySelectorAll(selector)];
    const focused=focus&&next.find(e=>key(e)===focus);
    if(focused&&focused!==document.activeElement&&!focused.disabled)focused.focus({preventScroll:true});
    const restored=anchor&&next.find(e=>key(e)===anchor.key);
    const targetY=restored?window.scrollY+restored.getBoundingClientRect().top-anchor.rect.top:y;
    if(window.scrollX!==x||Math.abs(window.scrollY-targetY)>0.5)window.scrollTo({left:x,top:targetY,behavior:'instant'});
}

export function renderPlanner(root,seasonParam,initialTab='roster',initialRound=null){
    if(!store.clan){root.innerHTML=noDataMessage();return;}
    const existing=store.cwl.map(s=>s.season);
    const seasons=[...new Set([...existing,...[nextSeason(),today()].filter(m=>!existing.some(s=>s.slice(0,7)===m))])].sort().reverse();
    const season=seasons.includes(seasonParam)?seasonParam:(store.cwl.find(s=>s.state!=='ended')?.season||nextSeason());
    let league=selectedSeason(season);
    const identity=store.clan.tag;
    const roster=seasonRoster(store.clan,league).sort((a,b)=>b.th-a.th||a.name.localeCompare(b.name));
    let actualSize=league?.wars?.find(w=>w.ours&&[15,30].includes(w.teamSize))?.teamSize;
    const edit=store.session?.shared===true;
    const before=ratingCutoff(league);
    let simulationHistory=[...store.wars,...store.cwl.flatMap(s=>s.wars||[])];
    let summaryUsage=cwlUsageIndex(simulationHistory,season);
    let {rating,profile}=makeCwlRating(simulationHistory,identity,before,plannerDisplayRoster(store.clan,league),store.archiveWars,{clanForm:true,matchupProfiles:store.matchupProfiles});
    const remembered=viewState('planner-round:'+season,()=>({round:null}));
    let doc=null,draft=empty(actualSize||15),dirty=false,generated=false,alive=true,saving=false,focusedRound=(rounds.includes(remembered.round)?remembered.round:null)||(rounds.includes(initialRound)?initialRound:null)||league?.wars?.find(w=>w.ours&&w.state==='inWar')?.round||league?.wars?.find(w=>w.ours&&w.state==='preparation')?.round||1,solution=null,refreshing=false;
    let simWorker=null,simKey='',simResult=null,archiveRevision=0;
    const opponentChoice={},releaseFeedback={};
    let rosterSynced=false;
    let choiceFactories=new Map(),comparisonOpen=true;
    let rosterTable=null,activePlannerTab=initialTab,tacticalContext=null,effectiveTactics={},dynamicSuggestion=null;
    const rosterColumns=['','Player','TH','CWL stars','Attacks','Attack usage','Expected stars vs same TH','Planned rounds','Planning status','Availability'].map((label,i)=>({
        key:'col'+i,label:label?tr(label):'',sortable:false,render:r=>label&&i>=2&&i<=7?`<span class="cwl-mobile-label">${tr(label)}</span>${r.cells[i]}`:r.cells[i]
    }));
    const plannerTabs=[['roster',uiText("Kader & Verfügbarkeit")],['rounds',uiText("Runden & Angriffsplanung")],['forecast',uiText("Saisonprognose")]];
    function switchPlannerTab(tab){
        if(!plannerTabs.some(([id])=>id===tab))return;
        activePlannerTab=tab;
        const path='#/cwl/'+(tab==='roster'?'planner':tab)+'/'+encodeURIComponent(season);
        if(location.hash!==path)history.replaceState(navigation.replaceRoute(path,history.state),'',path);
        root.querySelectorAll('nav[aria-label="CWL"] a').forEach(a=>{if(a.getAttribute('href')===path)a.setAttribute('aria-current','page');else a.removeAttribute('aria-current');});
        for(const button of content.querySelectorAll('[data-planner-tab]')){
            const selected=button.dataset.plannerTab===tab;
            button.setAttribute('aria-selected',String(selected));
            button.setAttribute('aria-pressed',String(selected));
            button.tabIndex=selected?0:-1;
        }
        for(const panel of content.querySelectorAll('[data-planner-panel]'))panel.hidden=panel.dataset.plannerPanel!==tab;
        const overview=content.querySelector('.cwl-planner-overview');if(overview)overview.hidden=tab!=='roster';
    }
    function drawSimulation(){
        const leagueBox=content.querySelector('#cwlLeagueSimulation'),roundBox=content.querySelector('#cwlRoundSimulation');
        if(leagueBox)leagueBox.innerHTML=leagueSimulationHtml(simResult,identity,league?.group?.clans||[],season);
        if(roundBox){
            const rd=fixedRounds().find(r=>r.round===focusedRound);
            const cmp=roundComparison(rd,(currentLineups()[focusedRound]||[]).map(t=>roster.find(m=>m.tag===t)).filter(Boolean),draft.teamSize,opponentChoice[focusedRound]||effectiveTactics[focusedRound]?.opponentTag);
            const data={own:cmp.rows.map(r=>r.ours).filter(Boolean),enemy:cmp.rows.map(r=>r.enemy).filter(Boolean),ownSource:rd.fixed?'actual':'released'};
            const forecast=simResult?.rounds?.find(r=>r.round===focusedRound)??(simResult?null:undefined);
            roundBox.innerHTML=rd.war?warHero(rd.war,{link:false,overview:true,roundDashboard:true,roundData:data,forecast,forecastSource:rd.fixed?'Live-Prognose · Planer':uiText("Vorbereitung · Admin-Entwurf")}):futureCwlHero({round:focusedRound,clan:store.clan,opponent:cmp.opponent,teamSize:draft.teamSize,season,ownRoster:data.own,enemyRoster:data.enemy,roundData:data,forecast,forecastSource:uiText("Planung · Admin-Entwurf")});
            fillPredictions(roundBox);
        }
    }
    function updateSimulation(lineups){
        const key=JSON.stringify([league,lineups,draft.teamSize,archiveRevision,effectiveTactics]);
        if(key===simKey){drawSimulation();return;}
        simKey=key;simWorker?.terminate();simWorker=null;simResult=null;
        if(!league?.group?.clans?.length){simResult={reason:'No opponent group known yet.'};drawSimulation();return;}
        drawSimulation();
        try{
            const job=simWorker=new Worker(new URL('../cwl-simulation-worker.js',import.meta.url),{type:'module'});
            job.onmessage=({data})=>{if(!alive||simWorker!==job)return;simResult=data.result||{reason:'CWL simulation unavailable.'};job.terminate();simWorker=null;preservePlannerViewport(content,drawSimulation);};
            job.onerror=()=>{if(!alive||simWorker!==job)return;simResult={reason:'CWL simulation unavailable.'};job.terminate();simWorker=null;preservePlannerViewport(content,drawSimulation);};
            job.postMessage({warPlans:store.warPlans,season:league,ownTag:identity,roster,lineups,teamSize:draft.teamSize,tactics:effectiveTactics,historyWars:simulationHistory,archiveWars:store.archiveWars,matchupProfiles:store.matchupProfiles,now:Date.now(),sims:1200});
        }catch(e){simResult={reason:'CWL simulation unavailable.'};drawSimulation();}
    }
    root.innerHTML=`<div class="page-head"><div><h1 class="page-title">${tr('Clan War League')}</h1><p class="page-sub">${tr('CWL lineup planner')} · ${fmtSeason(season)}</p>${store.clan.warLeague?`<p class="page-sub league-context">${tr("Current CWL league")}: ${leagueDisplay(store.clan.warLeague,"cwl",32)}</p>`:''}</div><div class="controls">${select('planner-season',tr('Season'),seasons.map(s=>({value:s,label:fmtSeason(s)})),season,{hideLabel:true})}</div></div>
        <div class="stack">${cwlNav(activePlannerTab,season)}
        <div id="cwlPlannerContent" class="stack cwl-planner-layout"><p class="note">${tr('Loading…')}</p></div></div>`;
    bindSelect(root,'planner-season',v=>location.hash='#/cwl/'+(activePlannerTab==='roster'?'planner':activePlannerTab)+'/'+v);
    const content=root.querySelector('#cwlPlannerContent');
    root.querySelector('nav[aria-label="CWL"]')?.addEventListener('click',e=>{const a=e.target.closest('a');const tab=a?.getAttribute('href')?.match(/^#\/cwl\/(planner|rounds|forecast)\//)?.[1];if(tab&&!e.ctrlKey&&!e.metaKey&&!e.shiftKey){e.preventDefault();switchPlannerTab(tab==='planner'?'roster':tab);}});
    let eligible=new Set(roster.map(m=>m.tag));
    const fixedRounds=()=>seasonRounds(league,identity,draft.teamSize,roster);
    const availability=store.warPlans?.availability;
    const missed=()=>missedCwlRounds(league,identity,availability);
    const absent=(tag,r)=>absenceAt(availability?.absences,tag,league?.wars?.find(w=>w.ours&&w.round===r)?.startTime);
    const offDay=(tag,r)=>absent(tag,r)||(draft.unavailable[tag]||[]).includes(r);
    const planningInput=()=>({...draft,unavailable:Object.fromEntries(draft.selected.map(t=>[t,rounds.filter(r=>offDay(t,r))]))});
    const blocked=(tag,misses=missed())=>draft.excludeMissed!==false&&isAutoBlocked(tag,misses,draft.reinstatedMisses);
    const currentLineups=()=>{const misses=missed();return Object.fromEntries(fixedRounds().map(r=>[r.round,r.fixed?r.actual:sortLineup((draft.lineups[r.round]??(r.war?.state==='preparation'?r.actual:[])).filter(t=>draft.selected.includes(t)&&!blocked(t,misses)&&!offDay(t,r.round)),roster)]));};
    const reinstate=t=>{draft.reinstatedMisses={...draft.reinstatedMisses,[t]:missed()[t]||[]};};
    const editable=()=>edit&&doc?.canEdit===true&&!saving&&league?.state!=='ended';
    const progress=()=>seasonProgress(league,identity);
    const syncOfficialRoster=()=>{const registered=registeredCwlRoster(identity,league?.group),roundWars=Object.fromEntries((league?.wars||[]).filter(w=>w.ours).map(w=>[w.round,w]));if(doc?.plan?.published)doc.plan.published=reconcilePublishedRoster(doc.plan.published,registered,draft.teamSize,roundWars);const next=reconcileRegisteredRoster(draft,identity,league?.group,roundWars);if(next===draft)return false;draft=next;rosterSynced=true;dirty=edit;solution=null;generated=Object.values(draft.lineups).some(a=>a.length);return true;};
    const planningGate=()=>cwlPlanningGate({clanTag:identity,group:league?.group,...draft});
    const recalculate=()=>{if(!planningGate().open)return;solution=optimizeCwl({...planningInput(),roster,rounds:fixedRounds(),rating,progress:progress(),missedRounds:missed()});draft.lineups=solution.lineups;generated=true;};
    const completeMissingRounds=()=>{
        if(!editable()||!planningGate().open||draft.selected.length<draft.teamSize)return;
        const existing=currentLineups();
        const next=completeCwlLineups({...planningInput(),roster,rounds:fixedRounds(),rating,progress:progress(),missedRounds:missed()},existing);
        if(next===existing)return;
        if(JSON.stringify(next)!==JSON.stringify(existing)){draft.lineups=next;generated=Object.values(next).some(a=>a.length);dirty=true;solution=null;}
    };
    const refreshAffected=(affected)=>{
        if(!planningGate().open)return;
        for(const rd of fixedRounds().filter(r=>!r.fixed&&affected.includes(r.round))){
            const existing=currentLineups();
            const next=optimizeCwl({...planningInput(),roster,rounds:fixedRounds(),rating,progress:progress(),missedRounds:missed(),onlyRound:rd.round,existingLineups:existing});
            draft.lineups={...existing,[rd.round]:next.lineups[rd.round]||[]};
        }
        generated=Object.values(draft.lineups).some(a=>a.length);solution=null;
    };
    const mark=(affected=[])=>{dirty=true;solution=null;refreshAffected(affected);completeMissingRounds();draw();};
    function draw(){
        if(!alive)return;
        preservePlannerViewport(content,drawContent);
    }
    function drawContent(){
        choiceFactories=new Map();
        const previousComparison=content.querySelector('#cwlRosterComparison');
        if(previousComparison)comparisonOpen=previousComparison.open;
        const gate=planningGate();
        const oldRoster=content.querySelector('#cwlRosterTable');
        const scroll=oldRoster?.querySelector('.cwl-planner-scroll')?.scrollLeft||0;

        const rr=fixedRounds(),lineups=currentLineups(),chosen=roster.filter(m=>draft.selected.includes(m.tag)),misses=missed();
        const automatic=chosen.filter(m=>!blocked(m.tag,misses));
        const count=t=>rounds.filter(r=>lineups[r].includes(t)).length;
        const filled=rr.filter(r=>!r.fixed).reduce((n,r)=>n+lineups[r.round].length,0);
        const slots=rr.filter(r=>!r.fixed).length*draft.teamSize;
        const earned=progress();
        const rewarded=chosen.filter(m=>(earned[m.tag]?.stars||0)>=REWARD_STARS);
        const deficits=solution?.deficits||[];
        const needsReward=m=>(earned[m.tag]?.stars||0)<REWARD_STARS;
        const need=automatic.filter(needsReward).reduce((n,m)=>n+Math.max(0,draft.minRounds-rr.filter(r=>r.fixed&&r.actual.includes(m.tag)).length),0);
        const unavailable=automatic.filter(needsReward).some(m=>rr.filter(r=>r.fixed?r.actual.includes(m.tag):!offDay(m.tag,r.round)).length<draft.minRounds);
        const planned=filled>0||generated;
        const active=rr.find(r=>r.round===focusedRound)||rr[0];
        const playerByTag=new Map(roster.map(m=>[m.tag,m]));
        const rm=lineups[active.round].map(t=>playerByTag.get(t)||{tag:t,name:active.war?.clan?.members?.find(m=>m.tag===t)?.name||t,th:active.war?.clan?.members?.find(m=>m.tag===t)?.townhallLevel});
        const expected=bestTargets(rm.filter(m=>m.th),active.targets,rating);
        const protection=!active.fixed&&rm.length?competitiveBaseline(automatic.filter(m=>!offDay(m.tag,active.round)),active,draft.teamSize,rating):null;
        const core=new Set(protection?.core||[]);
        const hints=[];
        if(protection&&rm.length&&(protection.core.some(t=>!lineups[active.round].includes(t))||expected.stars<protection.benchmark.stars-protection.limits.stars-1e-8||protection.benchmark.margin!=null&&protection.score(rm).margin<protection.benchmark.margin-protection.limits.stars-1e-8||rm.reduce((n,m)=>n+(m.th||0),0)<protection.benchmark.th-protection.limits.th-1e-8))hints.push(tr('The manual lineup is weaker than the protected competitive recommendation.'));
        if(need>slots||unavailable)hints.push(tr('The minimum cannot be met for everyone with these settings.'));
        if(automatic.length<draft.teamSize&&rr.some(r=>!r.fixed))hints.push(tr('Select at least the team size in players.'));
        const belowMinimum=automatic.filter(m=>needsReward(m)&&count(m.tag)<draft.minRounds).length;
        if(planned&&belowMinimum)hints.push(tr('{0} selected players are below the minimum.',belowMinimum));
        if(planned&&deficits.length)hints.push(tr('{0} players may not get enough opportunities for eight stars.',deficits.length));
        if(planned&&filled<slots)hints.push(tr('{0} lineup slots remain empty.',slots-filled));
        if(!league)hints.push(tr('No opponent group known yet; expected stars use our roster as a reference.'));
        if(chosen.length>automatic.length&&rr.some(r=>!r.fixed))hints.push(tr('{0} players excluded from automatic planning after missed CWL attacks.',chosen.length-automatic.length));
        const displayRoster=plannerDisplayRoster(store.clan,league).sort((a,b)=>b.th-a.th||Number(b.eligible)-Number(a.eligible)||a.name.localeCompare(b.name));
        const rows=displayRoster.map(m=>{
            const sel=draft.selected.includes(m.tag),p=profile.get(m.tag),c=count(m.tag),stars=earned[m.tag]?.stars||0,excluded=blocked(m.tag,misses);
            return {selected:sel,cells:[
                `<input aria-label="${esc(m.name)}" type="checkbox" data-player="${esc(m.tag)}" ${sel?'checked':''} ${editable()&&m.eligible?'':'disabled'}>`,
                `<a class="cell-player player-link" href="#/members/${encodeURIComponent(m.tag.slice(1))}"><img src="${thImg(m.th)}" alt=""><span>${esc(m.name)}${!m.current?' · '+tr('Former member'):''}</span></a>`,
                'TH '+m.th,
                `<b class="${stars>=8?'up':''}">${stars} / 8 ★</b>`,
                earned[m.tag]?.attacks||0,
                p?.available?num(100*p.usage,0)+'% ('+p.used+'/'+p.available+')':'—',
                num(rating(m.tag,m.th,m.th).stars,2)+(rating(m.tag,m.th,m.th).n?'':' ~'),
                c,
                !m.eligible?`<span class="badge draw">${tr('Not registered for CWL')}</span>`:excluded?`<span class="badge loss">${tr('Excluded · missed attack')}</span> <span class="note">${(misses[m.tag]||[]).map(r=>'R'+r).join(', ')}</span>${sel&&editable()&&rr.some(r=>!r.fixed)?` <button type="button" class="btn" data-reinstate="${esc(m.tag)}">${tr('Reinstate player')}</button>`:''}`:misses[m.tag]?.length?`<span class="badge prep">${tr('Manually reinstated')}</span>`:(league?.group?.clans?.find(c=>c.tag===identity)?.members?.length?tr('Registered for CWL'):'—'),
                `<div class="cwl-availability-days" aria-label="Verfügbarkeit ${esc(m.name)}">${rr.map(r=>{const off=offDay(m.tag,r.round),available=r.fixed?r.actual.includes(m.tag):sel&&!off;return `<label class="cwl-availability-day ${r.fixed?'is-fixed':''}" title="Runde ${r.round}${r.fixed?(" "+uiText("· bestätigt")):''}"><span>R${r.round}</span><input type="checkbox" data-availability="${esc(m.tag)}" data-round="${r.round}" aria-label="${esc(m.name)} ${uiText("· Runde")} ${r.round}" ${available?'checked':''} ${editable()&&sel&&m.eligible&&!r.fixed&&!absent(m.tag,r.round)?'':'disabled'}></label>`;}).join('')}</div>`
            ]};
        });
        const comparison=roundComparison(active,rm,draft.teamSize,opponentChoice[active.round]||draft.tactics?.[active.round]?.opponentTag);
        const odds=cwlTacticalOdds(simulationHistory,identity,{archiveWars:store.archiveWars,matchupProfiles:store.matchupProfiles});
        const normalized=(m,i)=>({...m,townhallLevel:m.th??m.townhallLevel??m.townHallLevel,mapPosition:i+1});
        const currentTags=new Set((store.clan.memberList||[]).map(m=>m.tag));
        const buildTactic=(rd,cmp,settings)=>{
            const players=cmp.rows.filter(x=>x.ours).map(x=>normalized(x.ours,x.position-1));
            const bases=cmp.rows.filter(x=>x.enemy).map(x=>normalized(x.enemy,x.position-1));
            const departed=rd.war?.state==='inWar'&&currentTags.size?new Set(players.filter(p=>!currentTags.has(p.tag)).map(p=>p.tag)):new Set();
            const plan=cwlTacticPlan({players,bases,odds,settings,opponentTag:cmp.opponent?.tag||null,confirmed:cmp.mode==='actual'&&players.length===draft.teamSize&&players.every(p=>rd.actual.includes(p.tag)),departed});
            if(rd.war?.state==='inWar'&&settings.opponentTag===plan.opponentTag&&settings.strategy!=='free'&&Object.keys(settings.targets||{}).length){const validPlayers=new Set(players.map(p=>p.tag)),validBases=new Set(bases.map(b=>b.tag));plan.targets=Object.fromEntries(Object.entries(settings.targets).filter(([tag,target])=>validPlayers.has(tag)&&validBases.has(target)));plan.locks=(settings.locks||[]).filter(t=>plan.targets[t]);}
            return {players,bases,plan,departed,odds};
        };
        effectiveTactics={};
        for(const rd of rr){
            const saved=draft.tactics?.[rd.round]||(lineups[rd.round]?.length&&!rd.fixed?defaultCwlTactic():null);
            if(!saved)continue;
            if(rd.war?.state==='warEnded'){effectiveTactics[rd.round]=saved;continue;}
            const cmp=rd.round===active.round?comparison:roundComparison(rd,lineups[rd.round].map(t=>playerByTag.get(t)).filter(Boolean),draft.teamSize,opponentChoice[rd.round]||saved.opponentTag);
            effectiveTactics[rd.round]=buildTactic(rd,cmp,saved).plan;
        }
        tacticalContext=buildTactic(active,comparison,draft.tactics?.[active.round]||defaultCwlTactic());
        const tactic=tacticalContext.plan,players=tacticalContext.players,bases=tacticalContext.bases;
        const ended=active.war?.state==='warEnded'||league?.state==='ended';
        const live=active.war?.state==='inWar';
        const released=doc?.plan?.published, releasedLineup=released?.lineups?.[active.round]||[],releasedTactic=released?.tactics?.[active.round];
        const lineupMatches=releasedLineup.length===draft.teamSize&&releasedLineup.every(t=>lineups[active.round].includes(t));
        const targetsMatch=!!releasedTactic&&JSON.stringify(Object.entries(releasedTactic).sort())===JSON.stringify(Object.entries(tactic).sort());
        const tacticalEditable=editable()&&!ended&&planningGate().open;
        dynamicSuggestion=live&&lineupMatches&&releasedTactic?.opponentTag===tactic.opponentTag&&tactic.updateMode!=='static'?cwlDynamicSuggestion({players,bases,odds,published:releasedTactic,departed:tacticalContext.departed}):null;
        const suggestion=dynamicSuggestion&&dynamicSuggestion.changes.some(c=>(tactic.targets[c.tag]||null)!==c.to)?dynamicSuggestion:null;
        const suggestionHtml=suggestion?`<section class="cwl-round-release"><div class="card-head"><div><h3 class="card-title">${uiText("Verbesserte Angriffsstrategie verfügbar")}</h3><p class="card-sub">${uiText("Aktueller Spielstand · nur offene, nicht fixierte Angriffe")}</p></div><span class="badge win">+${num(suggestion.after-suggestion.before,2)} ★</span></div><div class="kpis">${kpi(uiText("Veröffentlichter Plan"),num(suggestion.before,1)+' ★')}${kpi(uiText("Dynamischer Vorschlag"),num(suggestion.after,1)+' ★')}${kpi(uiText("Geänderte Ziele"),suggestion.changes.length)}</div><details><summary>${uiText("Änderungen vergleichen")}</summary><div class="stack">${suggestion.changes.map(c=>`<div class="row-wrap"><strong>${esc(players.find(p=>p.tag===c.tag)?.name||c.tag)}</strong><span>${esc(bases.find(b=>b.tag===c.from)?.name||uiText("Frei"))} → ${esc(bases.find(b=>b.tag===c.to)?.name||uiText("Frei"))}</span></div>`).join('')}</div></details><p class="note">${uiText("Übernahme ändert den Entwurf. Anschließend Angriffsplan veröffentlichen.")}</p></section>`:'';
        const completeLineup=lineups[active.round].length===draft.teamSize&&new Set(lineups[active.round]).size===draft.teamSize;
        const canReleaseLineup=planningGate().open&&completeLineup;
        const canReleaseTactics=canReleaseLineup&&players.length===draft.teamSize&&(!live||tactic.confirmed);
        const prepMismatch=active.war?.state==='preparation'&&active.actual.length===draft.teamSize&&completeLineup&&!active.actual.every(t=>lineups[active.round].includes(t));
        const mirror=cwlTacticPlan({players,bases,odds,settings:{strategy:'mirror'},opponentTag:tactic.opponentTag,departed:tacticalContext.departed});
        const recommendation=tactic.strategy==='free'?cwlTacticPlan({players,bases,odds,settings:{strategy:'max'},opponentTag:tactic.opponentTag,departed:tacticalContext.departed}):null;
        const projected=cwlProjectedStars(players,bases,tactic.targets,odds),mirrorStars=cwlProjectedStars(players,bases,mirror.targets,odds);
        const offOptions=chosen.filter(m=>!rm.some(x=>x.tag===m.tag)&&!offDay(m.tag,active.round));
        const swapControl=m=>{
            if(ended||active.fixed||!editable()||!offOptions.length||(draft.lineupLocks?.[active.round]||[]).includes(m?.tag))return '';
            const key=m?.tag||'',out=rm.find(x=>x.tag===key);
            choiceFactories.set('swap:'+key,()=>{
                const free=tactic.strategy==='free';
                const scoreContext=ctx=>{
                    if(ctx.bases.length!==draft.teamSize)return null;
                    const plan=free?cwlTacticPlan({...ctx,settings:{...ctx.plan,strategy:'max'},opponentTag:ctx.plan.opponentTag,confirmed:ctx.plan.confirmed}):ctx.plan;
                    return cwlProjectedStars(ctx.players,ctx.bases,plan.targets,odds);
                };
                const tactical={
                    before:scoreContext(tacticalContext),
                    round:{...active,scenarios:comparison.opponent&&bases.length===draft.teamSize?[{tag:comparison.opponent.tag,players:bases}]:[]},
                    score:next=>{
                        const cmp=roundComparison(active,next,draft.teamSize,comparison.opponent?.tag);
                        const ctx=buildTactic(active,cmp,cwlTacticAfterSwap(tactic,key,next.find(p=>!rm.some(old=>old.tag===p.tag))?.tag));
                        return scoreContext(ctx);
                    }
                };
                const options=offOptions.map(x=>({x,a:assessCwlSwap({lineup:rm,out,incoming:x,round:active,teamSize:draft.teamSize,rating,protection,progress:earned,tactical})})).sort((a,b)=>({better:0,neutral:1,tradeoff:2,risk:3,unknown:4}[a.a.grade]-{better:0,neutral:1,tradeoff:2,risk:3,unknown:4}[b.a.grade])||Number(blocked(a.x.tag,misses))-Number(blocked(b.x.tag,misses))||((b.a.marginDelta??b.a.starDelta??-Infinity)-(a.a.marginDelta??a.a.starDelta??-Infinity))||b.a.rewardLeft-a.a.rewardLeft);
                return cwlSwapMenu(key,options,x=>blocked(x.tag,misses),{free});
            });
            return cwlSwapMenu(key,[],undefined,{count:offOptions.length,free:tactic.strategy==='free'});
        };
        const rotationInfo=p=>`<div class="cwl-planner-match-metrics"><div><span class="note">${uiText("CWL-Sterne")}</span><strong>${earned[p.tag]?.stars||0}/8 ★</strong></div>${!active.fixed&&protection?`<div class="cwl-rotation-value"><span class="note">Rotation</span><span class="badge ${core.has(p.tag)?'win':protection.baseline.includes(p.tag)?'prep':'draw'}">${core.has(p.tag)?uiText("Stammspieler"):protection.baseline.includes(p.tag)?uiText("Empfohlen"):uiText("Rotierbar")}</span></div>`:''}</div>`;
        const playerLock=p=>!active.fixed&&editable()?`<label class="cwl-plan-lock"><input type="checkbox" data-lineup-lock="${esc(p.tag)}" ${(draft.lineupLocks?.[active.round]||[]).includes(p.tag)?'checked':''}> ${uiText("Spieler fixieren")}</label>`:'';
        const historicalOdds=players.some(p=>p.attacks?.length)&&active.war?prewarMemberOdds(active.war):null;
        const tacticalCard=p=>{
            const attack=p.attacks?.[0],target=bases.find(b=>b.tag===(attack?.defenderTag||tactic.targets[p.tag]||recommendation?.targets[p.tag])),fit=target?targetDifficulty(p,target,attack?historicalOdds:odds):null;
            const mirrorBase=bases.find(b=>b.mapPosition===p.mapPosition),departed=tacticalContext.departed.has(p.tag);
            const locked=tactic.locks.includes(p.tag),canChange=tacticalEditable&&bases.length>0&&!attack&&!departed&&tactic.strategy!=='free';
            const choices=()=>assessCwlTargets({players,bases,targets:tactic.targets,odds,attacker:p,departed:tacticalContext.departed,candidatePlan:target=>buildTactic(active,comparison,{...tactic,targets:{...tactic.targets,[p.tag]:target},locks:[...new Set([...tactic.locks,p.tag])]}).plan.targets});
            if(canChange)choiceFactories.set('target:'+p.tag,choices);
            const controls=canChange?`<select class="select" aria-label="${uiText("Angriffsziel auswählen")}" data-cwl-target="${esc(p.tag)}"><option value="">${uiText("Kein festes Ziel / automatisch")}</option>${bases.map(b=>`<option value="${esc(b.tag)}" ${tactic.targets[p.tag]===b.tag?'selected':''}>#${b.mapPosition} · ${esc(b.name||b.tag)} · TH ${b.townhallLevel}</option>`).join('')}</select>`+warPlannerTargetLock('data-cwl-lock="'+esc(p.tag)+'"',locked,!tactic.targets[p.tag]):'';
            const mirror=mirrorBase?`<p class="note cwl-mirror-reference">${mirrorBase.tag===target?.tag?uiText("Spiegelgegner = Angriffsziel"):`${uiText("Spiegelgegner: #")}${mirrorBase.mapPosition} · ${esc(mirrorBase.name||mirrorBase.tag)} · TH ${mirrorBase.townhallLevel}`}</p>`:'';
            const link='<a class="player-link" href="#/members/'+encodeURIComponent(p.tag.replace(/^#/,''))+'">'+esc(p.name||p.tag)+'</a>';
            const slot=warMatchupRow({own:warPlannerSlotIdentity(1,attack?uiText("Erledigt"):departed?uiText("Clan verlassen"):uiText("Angriffsziel"),attack?'win':departed?'loss':fit?.tone||'prep'),enemy:warPlayerCell(target,target?.mapPosition,{enemy:true,empty:bases.length?uiText("Freie Zielwahl"):uiText("Gegner unbekannt")}),center:warMatchupMetric({attack,fit:departed&&!attack?null:fit,label:attack?uiText("Tatsächliches Ziel"):recommendation?uiText("Empfehlung"):uiText("Angriffsziel"),empty:departed?uiText("Clan verlassen"):uiText("Kein verbindliches Ziel")}),quality:attack||departed?'unknown':warMatchupQuality(fit),done:!!attack,extra:mirror+rotationInfo(p)+(departed&&!attack?'<p class="note down">'+uiText("Clan verlassen · nicht automatisch eingeplant")+'</p>':'')+(controls?'<div class="war-planner-target-control">'+controls+'</div>':'')});
            return warPlannerPlayer({player:p,position:p.mapPosition,capacity:1,link,slots:slot,actions:!attack?playerLock(p)+swapControl(p):''});
        };
        const emptyCards=comparison.rows.filter(r=>!r.ours).map(({position,enemy})=>warMatchupRow({own:warPlayerCell(null,position,{empty:'Freier Platz #'+position}),enemy:warPlayerCell(enemy,position,{enemy:true}),center:("<span class=\"note\">"+uiText("Spiegelgegner")+"</span>"),extra:swapControl(null)})).join('');
        const tacticalCards=players.filter(p=>!p.attacks?.length).map(tacticalCard).join('')+emptyCards;
        const completedCards=players.filter(p=>p.attacks?.length).map(tacticalCard).join('');
        bindCwlLineupFilters(root);
        const tacticalHtml=`<div class="war-planner-module war-planner-controls"><div class="card-head"><div><h3 class="card-title">${uiText("Strategie und Zielabdeckung")}</h3><p class="card-sub">${uiText("Aufstellung und Angriffsziele gemeinsam bearbeiten · ein Angriff pro Spieler.")}</p></div><span class="badge ${tactic.confirmed?'win':'prep'}">${tactic.confirmed?uiText("Bestätigte Aufstellungen"):comparison.mode==='actual'?uiText("Gegner bestätigt · eigene Planung vorläufig"):(comparison.mode==='forecast'?uiText("Prognostizierter Gegnerkader"):uiText("Gegner noch unbekannt"))}</span></div><div class="cwl-planner-settings cwl-tactic-settings war-planner-group"><label class="field"><span>${uiText("Angriffsstrategie")}</span><select class="select" id="cwlTacticStrategy" ${tacticalEditable?'':'disabled'}>${[['mirror',uiText("Spiegelangriff")],['max',uiText("Maximale Sterneausbeute")],['manual',uiText("Manuelle Zielzuweisung")],['free',uiText("Freie Zielwahl (ohne Zuweisung)")]].map(([id,label])=>`<option value="${id}" ${tactic.strategy===id?'selected':''}>${label}</option>`).join('')}</select></label><label class="field"><span>${uiText("Verbindlichkeit")}</span><select class="select" id="cwlTacticBinding" ${tacticalEditable&&tactic.strategy!=='free'?'':'disabled'}><option value="false" ${!tactic.binding?'selected':''}>${uiText("Empfehlung")}</option><option value="true" ${tactic.binding?'selected':''}>${uiText("Verbindlich nach Freigabe")}</option></select></label><label class="field"><span>${uiText("Plananpassung")}</span><select class="select" id="cwlTacticUpdateMode" ${tacticalEditable?'':'disabled'}><option value="suggest" ${tactic.updateMode!=='static'?'selected':''}>${uiText("Dynamisch · mit Bestätigung")}</option><option value="static" ${tactic.updateMode==='static'?'selected':''}>${uiText("Statisch")}</option></select></label></div><p class="note">${tactic.confirmed?uiText("Änderungen werden erst durch Freigabe für Member sichtbar."):uiText("Vorläufige Ziele werden bei bestätigter Aufstellung neu geprüft; keine Regelverstöße aus Schätzungen.")}</p><div class="kpis">${kpi(uiText("Spiegelangriff"),num(mirrorStars,1)+' ★')}${kpi(uiText("Geplante Ziele"),tactic.strategy==='free'?'Frei · Empfehlung '+num(cwlProjectedStars(players,bases,recommendation.targets,odds),1)+' ★':num(projected,1)+' ★')}</div></div><div class="war-planner-module"><h3 class="card-title">${uiText("Angriffsziele")}</h3><div class="cwl-planner-match-grid war-shared-planner-grid">${tacticalCards||("<p class=\"note\">"+uiText("Keine offenen Angriffe.")+"</p>")}</div>${completedCards?`<details><summary>${uiText("Absolvierte Angriffe ·")} ${players.filter(p=>p.attacks?.length).length}</summary><div class="cwl-planner-match-grid war-shared-planner-grid">${completedCards}</div></details>`:''}</div>`;
        const clans=league?.group?.clans||[];
        const registered=clans.find(c=>c.tag===identity)?.members;
        const summary=roundSummaryHtml({comparison,clans,ownClan:store.clan,ownRoster:registered?.length?registered:chosen,registered:!!registered?.length,usage:summaryUsage,season,teamSize:draft.teamSize,round:active});
        const opponentName=comparison.opponent?.name||comparison.opponent?.tag||tr('Opponent not yet known');
        const ownLabel=esc(store.clan.name||identity);
        const opponentLabel=comparison.opponent?.tag?'<a class="player-link" href="'+esc(clanHref(comparison.opponent.tag,season))+'">'+esc(opponentName)+'</a>':esc(opponentName);
        content.innerHTML=`<section class="card cwl-planner-overview" ${activePlannerTab==='roster'?'':'hidden'}><div class="card-head"><div><h2 class="card-title">${uiText("Planungsstand")}</h2><p class="card-sub">${fmtSeason(season)} · ${draft.teamSize} vs ${draft.teamSize}</p></div><span class="badge ${filled===slots&&chosen.length?'win':'prep'}">${filled===slots&&chosen.length?uiText("Aufstellung vollständig"):uiText("Planung offen")}</span></div>        <div class="kpis" ${activePlannerTab==='roster'?'':'hidden'}>${kpi(tr('Selected players'),chosen.length,roster.length+' '+tr('Eligible players'))}${kpi(tr('Planned slots'),filled+' / '+slots)} ${kpi(uiText("Mindesteinsätze"),draft.minRounds,uiText("Bis acht Sterne erreicht sind"))}${kpi(tr('Fixed rounds'),rr.filter(r=>r.fixed).length+' / 7')}</div><div class="controls cwl-planner-global-actions">            <button type="button" class="btn" id="cwlSave" ${editable()&&dirty?'':'disabled'}>${uiText("Entwurf speichern")}</button></div><p class="note">${doc?.plan?.published?(uiText("Letzte Freigabe:")+" ")+esc(new Date(doc.plan.published.at).toLocaleString(locale)):uiText("Noch keine Aufstellung für Mitglieder freigegeben.")} ${uiText("· Speichern allein ändert die Freigabe nicht.")}</p>
            <p class="note" role="status" id="cwlPlannerMessage">${dirty?tr('Unsaved changes.'):doc?.plan?tr('Saved plan'):tr('No saved plan yet.')}</p>
</section>
<div class="stack cwl-planner-panel" id="planner-panel-roster"  data-planner-panel="roster" ${activePlannerTab==='roster'?'':'hidden'}>
<section class="card"><div class="card-head"><div><h2 class="card-title">${tr('CWL planning settings')}</h2><p class="card-sub">${tr('Competitive lineup first; rotate for eight stars where team strength permits.')}</p></div><span class="badge ${editable()?'win':'draw'}">${tr(edit?'Editable':'Read only')}</span></div>
            <div class="cwl-planner-settings"><label class="field"><span>${tr('Team size')}</span><select id="cwlTeamSize" class="select" ${!editable()||actualSize?'disabled':''}><option value="15" ${draft.teamSize===15?'selected':''}>15 vs 15</option><option value="30" ${draft.teamSize===30?'selected':''}>30 vs 30</option></select></label>
            <label class="field"><span>${tr('Minimum opportunities until eight stars')}</span><input id="cwlMinRounds" class="input" type="number" min="0" max="7" value="${draft.minRounds}" ${editable()?'':'disabled'}></label>
            <label class="field"><span>${uiText("Rotation nach Nichtangriff")}</span><select id="cwlExcludeMissed" class="select" ${editable()?'':'disabled'}><option value="true" ${draft.excludeMissed!==false?'selected':''}>${uiText("Über CWL-Grenze ausschließen")+" ("+(availability?.limit===null?uiText("Deaktiviert"):"> "+(availability?.limit??0))+")"}</option><option value="false" ${draft.excludeMissed===false?'selected':''}>${uiText("Weiter einplanen")}</option></select></label><button type="button" class="btn" id="cwlConfirmRoster" ${editable()&&chosen.length>=draft.teamSize&&gate.source!=='api'?'':'disabled'}>${gate.source==='manual'?uiText("Kader erneut bestätigen"):uiText("Manuellen Kader bestätigen")}</button><button type="button" class="btn btn-primary" id="cwlGenerate" ${editable()&&gate.open&&chosen.length?'':'disabled'}>${uiText("Vorläufige Aufstellung berechnen")}</button><p class="note">${uiText("Erstellt einen Entwurf für alle noch offenen Kriegstage anhand der aktuell verfügbaren Daten. Manuell fixierte Spieler bleiben erhalten.")}</p>
</div>
            <p class="note">${gate.source==='api'?(uiText("Offizieller CWL-Kader per API erkannt ·")+" ")+gate.registered.length+(" "+uiText("Spieler")):gate.source==='manual'?uiText("Manueller Kader bestätigt · Kriegstagsplanung vorläufig verfügbar"):uiText("Kriegstagsplanung gesperrt: Kader auswählen und bestätigen oder auf die API-Anmeldung warten.")}</p>${gate.source==='api'&&rosterSynced?("<p class=\"note down\">"+uiText("Manueller Kader wurde automatisch durch den offiziellen API-Kader ersetzt. Bitte betroffene Kriegstage erneut prüfen.")+"</p>"):''}${hints.map(h=>`<p class="note down">${esc(h)}</p>`).join('')}</section>

        <section class="card"><div class="card-head"><div><h2 class="card-title">${tr('Roster and availability')} · ${displayRoster.length}</h2><p class="card-sub">${tr('All clan members are shown. Only eligible players can be selected; round availability applies to selected players.')}</p></div></div>
        <div class="controls cwl-roster-actions"><button type="button" class="btn" id="cwlSelectAll" ${editable()?'':'disabled'}>${tr('Select all eligible players')}</button><button type="button" class="btn" id="cwlClear" ${editable()?'':'disabled'}>${tr('Clear selection')}</button></div>
        <div id="cwlRosterTable"></div><p class="note">${uiText("R1–R7: Häkchen = verfügbar; ausgegraute Runden sind bereits bestätigt.")}</p></section>
        <section class="card cwl-reward-progress"><div class="card-head"><div><h2 class="card-title">${uiText("Belohnungsfortschritt")}</h2><p class="card-sub">${uiText("Individuelle Einsätze und Sterne stehen in der Kadertabelle.")}</p></div></div><div class="kpis">${kpi(uiText("Belohnungsziel erreicht"),rewarded.length+' / '+chosen.length)}${kpi(uiText("Unter angestrebten Einsätzen"),belowMinimum)}${kpi(uiText("Offene Einsatzplätze"),Math.max(0,slots-filled))}</div></section>
</div>
<div class="stack cwl-planner-panel" id="planner-panel-rounds"  data-planner-panel="rounds" ${activePlannerTab==='rounds'?'':'hidden'}>
        ${gate.open?`<section class="war-planner-layout"><div class="card-head"><div><h2 class="card-title">${tr('Round lineups')}</h2><p class="card-sub">${tr('Forecasts use historical matchups and likely opponent rosters. Real lineups supersede forecasts.')}</p></div></div>
        ${cwlRoundNavHtml(rr.map(r=>{
            const scheduled=league?.group?.schedule?.find(m=>m.round===r.round&&[m.clanTag,m.opponentTag].includes(identity));
            const opponent=clans.find(c=>c.tag===(scheduled?.clanTag===identity?scheduled?.opponentTag:scheduled?.clanTag));
            return {round:r.round,war:r.war,opponent:r.war?.opponent||opponent||(r.scenarios?.length===1?r.scenarios[0]:null),release:cwlReleaseStatus(r.war,doc?.plan?.published,r.round)};
        }),{selected:focusedRound,context:'planner',clans,seasonEnded:league?.state==='ended'})}
        <div class="stack cwl-round-panel">
        <p class="note">${active.war?.state==='preparation'?uiText("Vorbereitung · geplante Änderungen müssen im Spiel übernommen werden"):active.fixed?tr('Real game lineup'):active.estimated?tr('Predicted opponent lineup'):tr('Known opponent TH distribution')}</p>
        <div id="cwlRoundSimulation" class="cwl-round-prognosis"></div>
        ${ended?'':`<section class="cwl-roster-comparison war-planner-module"><div class="cwl-comparison-head"><div><h3 class="card-title">${uiText("Gegnerdaten")}</h3><p class="note">${tr(comparison.mode==='actual'?'Confirmed opposing lineup':comparison.mode==='forecast'?'Estimated opposing lineup':'No opposing lineup available yet.')}${comparison.mode==='forecast'?' · '+tr('Order is estimated, not actual map positions.'):''}</p></div>
        ${comparison.candidates.length>1?`<label class="field"><span>${tr('Possible opponent')}</span><select class="select" id="cwlOpponentChoice">${comparison.candidates.map(c=>`<option value="${esc(c.tag)}" ${c.tag===comparison.scenario?.tag?'selected':''}>${esc(c.name||c.tag)}</option>`).join('')}</select></label>`:''}</div>
        <details id="cwlRosterComparison" ${comparisonOpen?'open':''}><summary>${uiText("Kadervergleich & Angriffsquoten")}</summary>${summary}</details></section>`}
        ${ended?'':`<section class="cwl-round-release war-planner-module war-planner-controls" aria-label="${uiText("Kriegstag steuern")}"><div class="card-head"><div><h3 class="card-title">${uiText("Kriegstag steuern · R")}${active.round}</h3><p class="card-sub">${uiText("Nur freigegebene Inhalte sind für Member sichtbar. Prognose im Planer basiert auf dem Entwurf.")}</p></div></div><div class="cwl-release-grid war-planner-actions"><article class="cwl-release-item"><div class="row-wrap"><strong>${uiText("Aufstellung")}</strong><span class="badge ${lineupMatches?'win':'prep'}">${lineupMatches?(live?uiText("Freigegeben"):uiText("Vorläufig freigegeben")):releasedLineup.length?uiText("Änderungen offen"):uiText("Entwurf")}</span></div><div class="cwl-release-copy"><p class="note">${lineupMatches?uiText("Die aktuelle Spielerliste ist bereits veröffentlicht. Nach einem Spielertausch kannst du sie erneut veröffentlichen."):releasedLineup.length?uiText("Member sehen bis zur erneuten Freigabe die bisherige Liste."):lineups[active.round].length!==draft.teamSize?(uiText("Aufstellung vervollständigen ·")+" ")+lineups[active.round].length+' / '+draft.teamSize:uiText("Geplante Teilnehmer veröffentlichen. Die Aufstellung bleibt danach bearbeitbar.")}</p>${!completeLineup&&releasedLineup.length?`<p class="note down">${uiText("Aufstellung vervollständigen ·")} ${lineups[active.round].length} / ${draft.teamSize}</p>`: ''}${releasedLineup.length&&!lineupMatches?("<p class=\"note down\">"+uiText("Eine geänderte Aufstellung zieht bisherige Angriffsziele zurück.")+"</p>"):''}</div><button type="button" class="btn ${!lineupMatches?'btn-primary':''}" id="cwlReleaseLineup" ${editable()&&!lineupMatches&&canReleaseLineup?'':'disabled'}>${lineupMatches?uiText("Aufstellung freigegeben"):releasedLineup.length?uiText("Aufstellung aktualisieren"):live?uiText("Aufstellung freigeben"):uiText("Kader vorläufig freigeben")}</button></article><article class="cwl-release-item"><div class="row-wrap"><strong>${uiText("Angriffsplan")}</strong><span class="badge ${targetsMatch&&lineupMatches?'win':'prep'}">${targetsMatch&&lineupMatches?(tactic.confirmed?uiText("Freigegeben"):uiText("Vorläufig freigegeben")):releasedTactic?uiText("Änderungen offen"):uiText("Entwurf")}</span></div><div class="cwl-release-copy"><p class="note">${!tactic.confirmed?(canReleaseTactics?uiText("Strategie und verfügbare Zielprognosen vorläufig veröffentlichen. Nach dem Spielabgleich erneut bestätigen."):!completeLineup?uiText("Aufstellung vervollständigen ·")+" "+lineups[active.round].length+" / "+draft.teamSize:uiText("Spielaufstellung und Ziele bestätigen.")):!lineupMatches?uiText("Veröffentlicht die bestätigte Aufstellung und die Ziele gemeinsam."):targetsMatch?uiText("Die aktuellen Ziele sind veröffentlicht."):releasedTactic?uiText("Member sehen bis zur erneuten Freigabe den bisherigen Plan."):uiText("Ziele und Verbindlichkeit für Member veröffentlichen.")}</p></div><button type="button" class="btn ${canReleaseTactics&&(!targetsMatch||!lineupMatches)?'btn-primary':''}" id="cwlReleaseTactics" ${editable()&&canReleaseTactics&&(!targetsMatch||!lineupMatches)?'':'disabled'}>${targetsMatch&&lineupMatches?(tactic.confirmed?uiText("Angriffsplan freigegeben"):uiText("Vorläufig freigegeben")):!tactic.confirmed?(!lineupMatches?uiText("Rundenplan vorl. freigeben"):uiText("Plan vorl. freigeben")):!lineupMatches&&canReleaseTactics?uiText("Rundenplan freigeben"):releasedTactic?uiText("Angriffsplan aktualisieren"):uiText("Angriffsplan freigeben")}</button></article></div><p class="note ${releaseFeedback[active.round]?.error?'down':''}" role="status" data-cwl-release-feedback>${esc(releaseFeedback[active.round]?.text||'')}</p>` }

        ${prepMismatch?`<div class="cwl-round-action-block"><strong>${uiText("Spielaufstellung optional übernehmen")}</strong><p class="note">${uiText("Bis zum Kampftag kannst du den Kader im Spiel ändern. Dein vorläufiger Plan bleibt gültig.")}</p><button class="btn" type="button" id="cwlAdoptActual" ${editable()?'':'disabled'}>${uiText("Spielaufstellung übernehmen")}</button></div>`:''}
        ${!ended&&active.war?.state==='preparation'?`<details><summary>${uiText("Aktuelle Spielaufstellung ·")} ${active.actual.length} ${uiText("Spieler")}</summary><div class="cwl-reward-grid">${roundComparison({fixed:true,war:active.war},[],draft.teamSize).rows.filter(r=>r.ours).map(r=>lineupPlayerHtml(r.ours,{own:true,showPosition:true,position:r.position})).join('')}</div></details>`:''}
        ${!ended&&!active.fixed?`<div class="cwl-round-action-block"><div class="card-head"><div><h3 class="card-title">${uiText("Kriegstag optimieren")}</h3><p class="card-sub">${uiText("Aktuelle Gegnerdaten, CWL-Sterne, Verfügbarkeit, Stammspieler und übrige geplante Einsätze berücksichtigen. Nur diese Runde wird geändert.")}</p></div><button type="button" class="btn btn-primary" id="cwlRefreshRound" ${editable()&&chosen.length?'':'disabled'}>${uiText("Kriegstag optimieren")}</button></div><p class="note">${uiText("Spielerwechsel: besser · gleichwertig · Kompromiss · Risiko. Sternänderung und erwartete Bilanz beziehen sich auf die gesamte Aufstellung.")}</p></div>`:''}
        ${!ended&&live?`<div class="cwl-round-action-block"><div class="card-head"><div><h3 class="card-title">${uiText("Offene Angriffe optimieren")}</h3><p class="card-sub">${uiText("Die Spielaufstellung ist fest. Berechnet offene Angriffsziele nach maximaler zusätzlicher Sterneausbeute, ohne fixierte Ziele oder ausgeführte Angriffe zu ändern.")}</p></div><button type="button" class="btn btn-primary" id="cwlOptimizeLive" ${tacticalEditable&&tactic.strategy!=='free'&&players.some(p=>!p.attacks?.length&&!tactic.locks.includes(p.tag)&&!tacticalContext.departed.has(p.tag))?'':'disabled'}>${uiText("Angriffsziele optimieren")}</button></div>${suggestionHtml}<p class="note">${uiText("Setzt die Angriffsstrategie auf maximale Sterneausbeute. Bei freier Zielwahl bleibt die Empfehlung unverbindlich.")}</p></div>`:''}
        ${ended?'':'</section>'}
        ${!active.fixed&&protection?.core.some(t=>!lineups[active.round].includes(t))?`<p class="note down">${uiText("Aufstellung prüfen: empfohlene Stammspieler fehlen –")} ${protection.core.filter(t=>!lineups[active.round].includes(t)).map(t=>esc(playerByTag.get(t)?.name||t)).join(', ')}.</p>`:''}${!active.fixed&&protection&&rm.length?`<p class="note">${tr('Strongest lineup reference')}: ${num(protection.benchmark.stars,1)} ★ · ${tr('Protected core')}: ${core.size} · ${tr('Rotation budget: up to {0} expected stars and {1} total TH levels below reference.',num(protection.limits.stars,1),num(protection.limits.th,0))}</p>`:''}

        ${ended?`<p class="note">${uiText("Abgeschlossen · keine Planung mehr möglich.")}</p>${active.war?cwlMatchupListHtml({comparison,war:active.war,clan:active.war.clan,opponent:active.war.opponent,ownSource:"actual",enemySource:"actual",phase:"ended",odds:null}):""}${active.war?.id?`<a class="btn" href="#/wars/${encodeURIComponent(active.war.id)}">${uiText("Kriegsdetails öffnen")}</a>`:''}`:tacticalHtml}
        ${!ended&&active.war&&releasedTactic&&cwlReleaseConfirmed(active.war,released)?(()=>{const msg=tacticalWarMessage(active.war,m=>({id:releasedTactic.strategy==='free'?null:releasedTactic.targets?.[m.tag],binding:releasedTactic.strategy!=='free'&&releasedTactic.binding===true,free:releasedTactic.strategy==='free',departed:tacticalContext.departed.has(m.tag)}),{preparation:true});return msg?'<section class="war-planner-module plan-msg"><h3 class="card-title">'+uiText("Nachricht für den Clanchat")+'</h3><textarea class="input plan-msg-text" rows="4" data-cwl-chat>'+esc(msg)+'</textarea><button type="button" class="btn btn-primary" data-cwl-chat-copy>'+uiText("Nachricht kopieren")+'</button><p class="note" role="status" data-cwl-chat-status></p></section>':'';})():''}
        ${ended?'':`<p class="note">${uiText("Die Karten zeigen das zugewiesene Angriffsziel, nicht automatisch den Spiegelgegner.")}${comparison.candidates.length>1?' '+tr('Suggested targets and the plan still consider all possible opponents.'):''}</p>`}
</div>
        <div class="war-planner-actions war-planner-group row-wrap"><button type="button" class="btn btn-primary" id="cwlSaveRound" ${editable()&&dirty?'':'disabled'}>${uiText("Entwurf speichern")}</button><p class="note" role="status" id="cwlRoundMessage">${dirty?tr('Unsaved changes.'):doc?.plan?tr('Saved plan'):tr('No saved plan yet.')}</p></div>
        ${!rm.length?`<p class="note">${tr('No lineup planned yet.')}</p>`:''}</section>`:`<section class="card"><h2 class="card-title">${uiText("Kriegstagsplanung noch nicht verfügbar")}</h2><p class="note">${uiText("Bestätige zunächst den manuellen Kader oder warte auf den offiziell registrierten CWL-Kader.")}</p><button class="btn" type="button" data-planner-tab="roster">${uiText("Zur Kaderplanung")}</button></section>`}

</div>
<div class="stack cwl-planner-panel" id="planner-panel-forecast"  data-planner-panel="forecast" ${activePlannerTab==='forecast'?'':'hidden'}>
        <p class="note">${uiText("Prognosegrundlage: aktueller Admin-Entwurf; ab Kampftag tatsächliche Spielaufstellung.")}</p><div id="cwlLeagueSimulation" class="stack cwl-season-forecast"></div></div>
`;
        for(const select of content.querySelectorAll('select[data-cwl-target]')){
            setDropdownOptionsProvider(select,()=>{
                const byTag=new Map((choiceFactories.get('target:'+select.dataset.cwlTarget)?.()||[]).map(c=>[c.base.tag,c]));
                return [...select.options].map(o=>{const c=byTag.get(o.value);return c?{value:o.value,label:o.textContent,sub:targetChoiceMetrics(c),status:targetChoiceLabel(c.grade),tone:choiceGradeTone[c.grade],disabled:o.disabled}:{value:o.value,label:o.textContent,disabled:o.disabled||!!o.value};});
            });
        }
        // Reattach the same table host so paging state survives selection,
        // round changes and background refreshes without duplicate listeners.
        const newRoster=content.querySelector('#cwlRosterTable');
        if(rosterTable&&oldRoster){newRoster.replaceWith(oldRoster);rosterTable.setRows(rows,{preservePage:true});}
        else rosterTable=mountTable(newRoster,{columns:rosterColumns,rows,rowClass:r=>r.selected?'cwl-selected':'',caption:tr('Roster and availability'),noun:'players',tableClass:'cwl-planner-table',wrapClass:'cwl-planner-scroll'});
        const sc=content.querySelector('.cwl-planner-scroll');if(sc)sc.scrollLeft=scroll;
        updateSimulation(lineups);
    }
    content.addEventListener('keydown',e=>{
        const tab=e.target.closest('[data-planner-tab]');
        if(!tab||!['ArrowLeft','ArrowRight','Home','End'].includes(e.key))return;
        e.preventDefault();
        const index=plannerTabs.findIndex(([id])=>id===tab.dataset.plannerTab);
        const next=e.key==='Home'?0:e.key==='End'?plannerTabs.length-1:(index+(e.key==='ArrowRight'?1:-1)+plannerTabs.length)%plannerTabs.length;
        const id=plannerTabs[next][0];switchPlannerTab(id);
        content.querySelector('#planner-tab-'+id)?.focus();
    });
    content.addEventListener('change',e=>{
        if(e.target.id==='cwlOpponentChoice'){opponentChoice[focusedRound]=e.target.value;dirty=true;draw();return;}
        if(!editable())return;
        if(e.target.id==='cwlTacticStrategy'||e.target.id==='cwlTacticBinding'||e.target.id==='cwlTacticUpdateMode'||e.target.dataset.cwlTarget||e.target.dataset.cwlLock){
            const t=structuredClone(tacticalContext.plan);
            if(e.target.id==='cwlTacticStrategy'){t.strategy=e.target.value;t.targets=Object.fromEntries(Object.entries(t.targets).filter(([tag])=>t.locks.includes(tag)||tacticalContext.players.some(p=>p.tag===tag&&p.attacks?.length)));if(t.strategy==='free'){t.binding=false;t.locks=[];}const reset=cwlTacticPlan({...tacticalContext,settings:t,opponentTag:t.opponentTag,confirmed:t.confirmed});Object.assign(t,reset);}
            if(e.target.id==='cwlTacticUpdateMode')t.updateMode=e.target.value;
            if(e.target.id==='cwlTacticBinding')t.binding=e.target.value==='true';
            if(e.target.dataset.cwlTarget){const tag=e.target.dataset.cwlTarget;if(t.strategy==='free'||!tacticalContext.players.some(p=>p.tag===tag&&!p.attacks?.length)||tacticalContext.departed.has(tag)||e.target.value&&!tacticalContext.bases.some(b=>b.tag===e.target.value))return;if(e.target.value){t.targets[tag]=e.target.value;t.locks=[...new Set([...t.locks,tag])];}else{delete t.targets[tag];t.locks=t.locks.filter(x=>x!==tag);}}
            if(e.target.dataset.cwlLock){const tag=e.target.dataset.cwlLock;t.locks=e.target.checked?[...new Set([...t.locks,tag])]:t.locks.filter(x=>x!==tag);}
            draft.tactics={...draft.tactics,[focusedRound]:t};dirty=true;draw();return;
        }
        if(e.target.dataset.lineupLock){const tag=e.target.dataset.lineupLock,old=draft.lineupLocks?.[focusedRound]||[];draft.lineupLocks={...draft.lineupLocks,[focusedRound]:e.target.checked?[...new Set([...old,tag])]:old.filter(t=>t!==tag)};dirty=true;draw();return;}
        if(e.target.matches('[data-player]')){
            const t=e.target.dataset.player;if(!roster.some(m=>m.tag===t))return;const affected=rounds.filter(r=>draft.lineups[r]?.includes(t));
            if(e.target.checked)draft.selected.push(t);else{draft.selected=draft.selected.filter(x=>x!==t);delete draft.unavailable[t];delete draft.reinstatedMisses[t];for(const r of rounds)if(draft.lineupLocks?.[r])draft.lineupLocks[r]=draft.lineupLocks[r].filter(x=>x!==t);}mark(affected);
        }else if(e.target.dataset.availability){
            const t=e.target.dataset.availability,r=Number(e.target.dataset.round),a=draft.unavailable[t]||[];if(!draft.selected.includes(t)||!roster.some(m=>m.tag===t)||fixedRounds().find(x=>x.round===r)?.fixed)return;
            draft.unavailable[t]=e.target.checked?a.filter(x=>x!==r):[...new Set([...a,r])];if(!e.target.checked&&draft.lineupLocks?.[r])draft.lineupLocks[r]=draft.lineupLocks[r].filter(x=>x!==t);dirty=true;if(draft.lineups[r]?.length&&(!e.target.checked&&draft.lineups[r].includes(t)||draft.lineups[r].length<draft.teamSize))refreshAffected([r]);completeMissingRounds();draw();
        }else if(e.target.id==='cwlTeamSize'){draft.teamSize=Number(e.target.value);draft.lineups={};draft.tactics={};draft.lineupLocks={};generated=false;mark();}
        else if(e.target.id==='cwlExcludeMissed'){draft.excludeMissed=e.target.value==='true';mark(rounds.filter(r=>draft.lineups[r]?.some(t=>blocked(t))));}
        else if(e.target.id==='cwlMinRounds'){draft.minRounds=Math.max(0,Math.min(7,Math.round(Number(e.target.value)||0)));mark();}
    });
    content.addEventListener('click',async e=>{
        const target=e.target.closest('button');if(!target)return;
        if(target.matches('[data-cwl-chat-copy]')){const field=content.querySelector('[data-cwl-chat]'),status=content.querySelector('[data-cwl-chat-status]');try{await navigator.clipboard.writeText(field.value);status.textContent=uiText('Kopiert.');}catch{field.focus();field.select();status.textContent=uiText('Text ausgewählt – bitte manuell kopieren.');}return;}
        if(target.dataset.plannerTab){switchPlannerTab(target.dataset.plannerTab);return;}
        if(target.dataset.focusRound){focusedRound=Number(target.dataset.focusRound);remembered.round=focusedRound;draw();return;}
        if(target.hasAttribute('data-cwl-open-choice')){
            const key=target.hasAttribute('data-swap')?'swap:'+target.dataset.swap:'target:'+target.dataset.cwlTarget;
            const factory=choiceFactories.get(key);
            let control=target.parentElement;
            if(factory){
                const tpl=document.createElement('template');tpl.innerHTML=factory();
                const next=tpl.content.firstElementChild;control.replaceWith(next);control=next;
                control.querySelector('button')?.focus();
                choiceFactories.delete(key);
            }
            control.querySelector('dialog')?.showModal();return;
        }
        if(target.hasAttribute('data-cwl-close-choice')){target.closest('dialog')?.close();return;}
        if(!editable())return;
        if(target.hasAttribute('data-cwl-target-choice')){
            const tag=target.dataset.cwlTarget,value=target.dataset.cwlTargetChoice,t=structuredClone(tacticalContext.plan);
            if(t.strategy==='free'||!tacticalContext.players.some(p=>p.tag===tag&&!p.attacks?.length)||tacticalContext.departed.has(tag)||value&&!tacticalContext.bases.some(b=>b.tag===value))return;
            if(value){t.targets[tag]=value;t.locks=[...new Set([...t.locks,tag])];}else{delete t.targets[tag];t.locks=t.locks.filter(x=>x!==tag);}
            draft.tactics={...draft.tactics,[focusedRound]:t};target.closest('dialog')?.close();dirty=true;draw();return;
        }
        if(target.dataset.swapChoice){
            const r=focusedRound,t=target.dataset.swapChoice,old=target.dataset.swap,existing=currentLineups()[r];
            if(fixedRounds().find(x=>x.round===r)?.fixed||!draft.selected.includes(t)||existing.includes(t)||offDay(t,r)||(old&&!existing.includes(old))||(draft.lineupLocks?.[r]||[]).includes(old))return;
            if(blocked(t))reinstate(t);
            draft.tactics={...draft.tactics,[r]:cwlTacticAfterSwap(tacticalContext.plan,old,t)};
            draft.lineups[r]=sortLineup(old?existing.map(x=>x===old?t:x):[...existing,t].slice(0,draft.teamSize),roster);generated=true;dirty=true;solution=null;target.closest('dialog')?.close();draw();return;
        }
        if(target.id==='cwlAdoptActual'){const rd=fixedRounds().find(r=>r.round===focusedRound);if(rd?.war?.state!=='preparation'||rd.actual.length!==draft.teamSize||rd.actual.some(t=>!eligible.has(t)||absent(t,rd.round)))return;for(const t of rd.actual){if(!draft.selected.includes(t))draft.selected.push(t);if(blocked(t))reinstate(t);draft.unavailable[t]=(draft.unavailable[t]||[]).filter(r=>r!==focusedRound);}draft.lineups[focusedRound]=rd.actual.slice();draft.lineupLocks={...draft.lineupLocks,[focusedRound]:(draft.lineupLocks?.[focusedRound]||[]).filter(t=>rd.actual.includes(t))};dirty=true;generated=true;solution=null;draw();return;}
        if(target.id==='cwlRefreshRound'){
            const rd=fixedRounds().find(r=>r.round===focusedRound);if(!rd||rd.fixed)return;
            const existing=currentLineups(),next=optimizeCwl({...planningInput(),roster,rounds:fixedRounds(),rating,progress:progress(),missedRounds:missed(),onlyRound:focusedRound,existingLineups:existing});
            draft.lineups={...existing,[focusedRound]:next.lineups[focusedRound]||[]};generated=true;dirty=true;solution=null;draw();message(root,uiText("Kriegstag optimiert · andere Runden unverändert."));return;
        }
        if(target.id==='cwlOptimizeLive'){
            const rd=fixedRounds().find(r=>r.round===focusedRound),t=tacticalContext.plan;
            if(rd?.war?.state!=='inWar'||t.strategy==='free')return;
            const next=cwlTacticPlan({...tacticalContext,settings:{...t,strategy:'max'},opponentTag:t.opponentTag,confirmed:t.confirmed});
            draft.tactics={...draft.tactics,[focusedRound]:next};dirty=true;draw();message(root,uiText("Offene Angriffsziele optimiert · Freigabe weiterhin erforderlich."));return;
        }

        if(target.dataset.reinstate&&draft.selected.includes(target.dataset.reinstate)&&blocked(target.dataset.reinstate)){
            reinstate(target.dataset.reinstate);dirty=true;completeMissingRounds();draw();
        }else if(target.id==='cwlSelectAll'){draft.selected=roster.map(m=>m.tag);mark();}
        else if(target.id==='cwlClear'){draft.selected=[];draft.unavailable={};draft.reinstatedMisses={};draft.lineupLocks={};draft.lineups={};draft.tactics={};generated=false;mark();}
        else if(target.id==='cwlGenerate'){
            recalculate();dirty=true;draw();
        }else if(['cwlSave','cwlSaveRound','cwlConfirmRoster','cwlReleaseLineup','cwlReleaseTactics'].includes(target.id)){
            const canSavePlan=planningGate().open||target.id==='cwlConfirmRoster';
            const round=focusedRound,releaseId=target.id,release=['cwlReleaseLineup','cwlReleaseTactics'].includes(releaseId);
            const lineups=canSavePlan?currentLineups():{};
            const payload={...draft,lineups,tactics:canSavePlan?{...effectiveTactics,...(releaseId==='cwlReleaseTactics'?{[round]:tacticalContext.plan}:{})}:{},lineupLocks:canSavePlan?Object.fromEntries(Object.entries(draft.lineupLocks||{}).map(([r,tags])=>[r,tags.filter(t=>lineups[r]?.includes(t))])):{},expectedRevision:doc.revision,confirmRoster:releaseId==='cwlConfirmRoster',release:release?{round,kind:releaseId==='cwlReleaseLineup'?'lineup':'round'}:undefined};
            if(release)releaseFeedback[round]={text:uiText("Freigabe wird gespeichert …")};
            saving=true;draw();
            try{
                const result=await request(season,payload);
                if(result.plan.published){store.warPlans.cwlPublished??={};store.warPlans.cwlPublished[season.slice(0,7)]={published:result.plan.published,history:result.plan.publicationHistory||[]};}
                if(!alive)return;
                doc=result;draft=doc.plan;dirty=false;generated=Object.values(draft.lineups).some(a=>a.length);
                if(release)releaseFeedback[round]={text:result.plan.published?.lineups?.[round]?.length===draft.teamSize&&(releaseId!=='cwlReleaseTactics'||result.plan.published?.tactics?.[round])?uiText("Freigabe gespeichert."):uiText("Freigabe nicht bestätigt."),error:!result.plan.published?.lineups?.[round]};
            }catch(err){
                if(!alive)return;
                if(release)releaseFeedback[round]={error:true,text:uiText("Freigabe fehlgeschlagen:")+" "+tr(err.message)};
                saving=false;draw();message(root,tr(err.message));return;
            }
            saving=false;if(releaseId==='cwlConfirmRoster')completeMissingRounds();draw();
            if(doc.deferredRounds?.length)message(root,uiText("Freigegeben. Taktik bitte prüfen · R")+doc.deferredRounds.join(", R"));
        }
    });
    request(season).then(data=>{
        if(!alive)return;doc=data;
        if(data.plan){
            draft={...data.plan,tactics:data.plan.tactics||{},lineupLocks:data.plan.lineupLocks||{},reinstatedMisses:data.plan.reinstatedMisses||{},selected:data.plan.selected.slice()};
            syncOfficialRoster();
            draft.selected=draft.selected.filter(t=>eligible.has(t));
            draft.unavailable=Object.fromEntries(Object.entries(draft.unavailable).filter(([t])=>draft.selected.includes(t)));
            draft.reinstatedMisses=Object.fromEntries(Object.entries(draft.reinstatedMisses).filter(([t])=>draft.selected.includes(t)));
            if(actualSize&&actualSize!==draft.teamSize){draft.teamSize=actualSize;draft.lineups={};dirty=true;}
            generated=Object.values(draft.lineups).some(a=>a.length);
        }
        if(planningGate().source==='api'&&!draft.selected.length&&league?.state!=='ended'){draft.selected=roster.map(m=>m.tag);dirty=edit;}
        completeMissingRounds();
        draw();
    }).catch(err=>{if(alive)content.innerHTML='<p class="note down">'+esc(tr(err.message))+'</p>';});
    // Poll stored snapshots, not the game API. Replan only when the actual
    // league snapshot changes; never overwrite a plan in the database.
    let archiveFetchedAt=Date.now();
    const timer=setInterval(async()=>{
        if(!alive||refreshing||saving||!doc||document.hidden||(content.querySelector('.cwl-choice-dialog[open]')||document.querySelector('.choice-popup')))return;
        refreshing=true;
        try{
            const refreshArchive=Date.now()-archiveFetchedAt>=300000;
            const responses=await Promise.all(['api/cwl','api/wars',...(refreshArchive?['api/scouting/archive-evidence','api/matchup-profiles']:[])].map(path=>fetch(path,{cache:'no-store'})));
            if(responses.slice(0,2).some(r=>!r.ok))return;
            const [seasons,wars,archives,profiles]=await Promise.all(responses.map((r,i)=>i>=2&&!r.ok?null:r.json()));
            if(Array.isArray(archives))archiveFetchedAt=Date.now();
            if(!alive||saving||(content.querySelector('.cwl-choice-dialog[open]')||document.querySelector('.choice-popup')))return;
            const fresh=seasons.find(s=>s.season===season||s.season.slice(0,7)===season.slice(0,7));
            for(const s of seasons)s.wars=[...wars.filter(w=>w.kind==='cwl'&&w.season===s.season).map(w=>({...w,ours:true})),...(s.wars||[]).filter(w=>!w.ours)];
            const stable=s=>JSON.stringify([s?.state,s?.group,s?.wars?.slice().sort((a,b)=>a.id.localeCompare(b.id))]);
            const archiveChanged=Array.isArray(archives)&&JSON.stringify(archives)!==JSON.stringify(store.archiveWars);
            if(archiveChanged){store.archiveWars=archives;archiveRevision++;}
            const profilesChanged=Array.isArray(profiles)&&JSON.stringify(profiles)!==JSON.stringify(store.matchupProfiles);
            if(profilesChanged){store.matchupProfiles=profiles;archiveRevision++;}
            const history=[...wars,...seasons.flatMap(s=>s.wars||[])];
            const historyChanged=warEvidenceSignature(history)!==warEvidenceSignature(simulationHistory);
            if(stable(fresh)===stable(league)&&!archiveChanged&&!profilesChanged&&!historyChanged)return;
            league=fresh;
            store.wars=[...wars].reverse();
            store.cwl=seasons;
            const updated=seasonRoster(store.clan,league).sort((a,b)=>b.th-a.th||a.name.localeCompare(b.name));
            roster.splice(0,roster.length,...updated);
            eligible=new Set(roster.map(m=>m.tag));
            const freshSize=league?.wars?.find(w=>w.ours&&[15,30].includes(w.teamSize))?.teamSize;
            if(freshSize&&freshSize!==draft.teamSize){draft.teamSize=freshSize;draft.lineups={};draft.tactics={};draft.lineupLocks={};generated=false;dirty=edit;}
            syncOfficialRoster();
            const valid=new Set(roster.map(m=>m.tag));draft.selected=draft.selected.filter(t=>valid.has(t));if(planningGate().source==='api'&&!draft.selected.length)draft.selected=roster.map(m=>m.tag);
            draft.unavailable=Object.fromEntries(Object.entries(draft.unavailable).filter(([t])=>valid.has(t)));
            draft.reinstatedMisses=Object.fromEntries(Object.entries(draft.reinstatedMisses).filter(([t])=>valid.has(t)));
            const size=league?.wars?.find(w=>w.ours&&[15,30].includes(w.teamSize))?.teamSize;
            if(size){actualSize=size;draft.teamSize=size;}
            simulationHistory=history;
            summaryUsage=cwlUsageIndex(simulationHistory,season);
            ({rating,profile}=makeCwlRating(simulationHistory,identity,ratingCutoff(league),plannerDisplayRoster(store.clan,league),store.archiveWars,{clanForm:true,matchupProfiles:store.matchupProfiles}));
            completeMissingRounds();
            draw();
        }catch(e){if(alive)message(root,tr('Could not refresh CWL data.'));}finally{refreshing=false;}
    },60000);
    return ()=>{alive=false;clearInterval(timer);simWorker?.terminate();};
}
