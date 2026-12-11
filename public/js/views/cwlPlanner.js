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
import {nextSeason,seasonRoster,plannerDisplayRoster,seasonRounds,makeCwlRating,optimizeCwl,bestTargets,seasonProgress,REWARD_STARS,competitiveBaseline,missedCwlRounds,isAutoBlocked,sortLineup} from '../cwl-planner.js';

const rounds=[1,2,3,4,5,6,7];
const planPath=s=>'api/cwl-plans/'+encodeURIComponent(s);
const selectedSeason=s=>store.cwl.find(x=>x.season===s);
const today=()=>new Date().toISOString().slice(0,7);
const formatDate=d=>d.toISOString().replace(/[-:]/g,'');
const ratingCutoff=league=>formatDate(new Date(league?.state==='ended'?Math.min(Date.now(),...((league?.wars||[]).filter(w=>w.ours).map(w=>Date.parse(w.startTime?.replace(/^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})/,'$1-$2-$3T$4:$5:$6'))).filter(Number.isFinite))):Date.now()));
// Compare all historical war snapshots, not only the selected league. A
// newly completed regular CW changes the upcoming CWL rating too.
export const warEvidenceSignature=wars=>JSON.stringify([...new Map(wars.map(w=>[w.id,w])).values()].sort((a,b)=>a.id.localeCompare(b.id)));
const empty=(size=15)=>({teamSize:size,minRounds:3,selected:[],unavailable:{},lineups:{},reinstatedMisses:{}});
const message=(root,s)=>{const e=root.querySelector('#cwlPlannerMessage');if(e)e.textContent=s;};
const request=async(s,body)=>{
    const res=await fetch(planPath(s),body?{method:'PUT',headers:{'Content-Type':'application/json','X-Requested-With':'fetch'},body:JSON.stringify(body),cache:'no-store'}:{cache:'no-store'});
    const data=await res.json().catch(()=>({}));
    if(!res.ok)throw Error(data.error||tr('Could not load CWL plan.'));
    return data;
};

// Preserve a visible, identifiable control across full redraws and simulation
// height changes. Restoring scrollY alone would still move the clicked row.
export function preservePlannerViewport(content, update){
    const selector='[data-planner-tab],[data-player],[data-availability],[data-focus-round],[data-reinstate],[data-swap],#cwlTeamSize,#cwlMinRounds,#cwlGenerate,#cwlSave,#cwlPublish,#cwlSelectAll,#cwlClear,#cwlOpponentChoice,#cwlRosterTable,#cwlAvailability,#cwlRoundSimulation,#cwlLeagueSimulation';
    const key=e=>e.id?'id:'+e.id:JSON.stringify([e.tagName,e.dataset.player,e.dataset.availability,e.dataset.round,e.dataset.focusRound,e.dataset.reinstate,e.dataset.swap]);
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

export function renderPlanner(root,seasonParam){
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
    let {rating,profile}=makeCwlRating(simulationHistory,identity,before,plannerDisplayRoster(store.clan,league),store.archiveWars);
    let doc=null,draft=empty(actualSize||15),dirty=false,generated=false,alive=true,saving=false,focusedRound=league?.wars?.find(w=>w.ours&&w.state==='inWar')?.round||league?.wars?.find(w=>w.ours&&w.state==='preparation')?.round||1,solution=null,refreshing=false;
    let simWorker=null,simKey='',simResult=null,archiveRevision=0;
    const opponentChoice={};
    let rosterTable=null,activePlannerTab="roster";
    const rosterColumns=['','Player','TH','CWL stars','Attacks','Attack usage','Expected stars vs same TH','Planned rounds','Planning status','Availability'].map((label,i)=>({
        key:'col'+i,label:label?tr(label):'',sortable:false,render:r=>label&&i>=2&&i<=7?`<span class="cwl-mobile-label">${tr(label)}</span>${r.cells[i]}`:r.cells[i]
    }));
    const plannerTabs=[['roster','Kader & Verfügbarkeit'],['rounds','Runden & Angriffsplanung'],['forecast','Saisonprognose']];
    function switchPlannerTab(tab){
        if(!plannerTabs.some(([id])=>id===tab))return;
        activePlannerTab=tab;
        for(const button of content.querySelectorAll('[data-planner-tab]')){
            const selected=button.dataset.plannerTab===tab;
            button.setAttribute('aria-selected',String(selected));
            button.setAttribute('aria-pressed',String(selected));
            button.tabIndex=selected?0:-1;
        }
        for(const panel of content.querySelectorAll('[data-planner-panel]'))panel.hidden=panel.dataset.plannerPanel!==tab;
    }
    function drawSimulation(){
        const leagueBox=content.querySelector('#cwlLeagueSimulation'),roundBox=content.querySelector('#cwlRoundSimulation');
        if(leagueBox)leagueBox.innerHTML=leagueSimulationHtml(simResult,identity,league?.group?.clans||[],season);
        if(roundBox)roundBox.innerHTML=roundSimulationHtml(simResult,focusedRound,league?.group?.clans||[]);
    }
    function updateSimulation(lineups){
        const key=JSON.stringify([league,lineups,draft.teamSize,archiveRevision]);
        if(key===simKey){drawSimulation();return;}
        simKey=key;simWorker?.terminate();simWorker=null;simResult=null;
        if(!league?.group?.clans?.length){simResult={reason:'No opponent group known yet.'};drawSimulation();return;}
        drawSimulation();
        try{
            const job=simWorker=new Worker(new URL('../cwl-simulation-worker.js',import.meta.url),{type:'module'});
            job.onmessage=({data})=>{if(!alive||simWorker!==job)return;simResult=data.result||{reason:'CWL simulation unavailable.'};job.terminate();simWorker=null;preservePlannerViewport(content,drawSimulation);};
            job.onerror=()=>{if(!alive||simWorker!==job)return;simResult={reason:'CWL simulation unavailable.'};job.terminate();simWorker=null;preservePlannerViewport(content,drawSimulation);};
            job.postMessage({season:league,ownTag:identity,roster,lineups,teamSize:draft.teamSize,historyWars:simulationHistory,archiveWars:store.archiveWars,matchupProfiles:store.matchupProfiles,now:Date.now(),sims:1200});
        }catch(e){simResult={reason:'CWL simulation unavailable.'};drawSimulation();}
    }
    root.innerHTML=`<div class="page-head"><div><h1 class="page-title">${tr('Clan War League')}</h1><p class="page-sub">${tr('CWL lineup planner')} · ${fmtSeason(season)}</p>${store.clan.warLeague?`<p class="page-sub league-context">${tr("Current CWL league")}: ${leagueDisplay(store.clan.warLeague,"cwl",32)}</p>`:''}</div><div class="controls">${select('planner-season',tr('Season'),seasons.map(s=>({value:s,label:fmtSeason(s)})),season,{hideLabel:true})}</div></div>
        <div class="stack">${cwlNav('planner',season)}
        <div id="cwlPlannerContent" class="stack cwl-planner-layout"><p class="note">${tr('Loading…')}</p></div></div>`;
    bindSelect(root,'planner-season',v=>location.hash='#/cwl/planner/'+v);
    const content=root.querySelector('#cwlPlannerContent');
    const eligible=new Set(roster.map(m=>m.tag));
    const fixedRounds=()=>seasonRounds(league,identity,draft.teamSize,roster);
    const missed=()=>missedCwlRounds(league,identity);
    const blocked=(tag,misses=missed())=>isAutoBlocked(tag,misses,draft.reinstatedMisses);
    const currentLineups=()=>{const misses=missed();return Object.fromEntries(fixedRounds().map(r=>[r.round,r.fixed?r.actual:sortLineup((draft.lineups[r.round]||[]).filter(t=>draft.selected.includes(t)&&!blocked(t,misses)&&!(draft.unavailable[t]||[]).includes(r.round)),roster)]));};
    const reinstate=t=>{draft.reinstatedMisses={...draft.reinstatedMisses,[t]:missed()[t]||[]};};
    const editable=()=>edit&&doc?.canEdit===true&&!saving;
    const progress=()=>seasonProgress(league,identity);
    const recalculate=()=>{solution=optimizeCwl({...draft,roster,rounds:fixedRounds(),rating,progress:progress(),missedRounds:missed()});draft.lineups=solution.lineups;generated=true;};
    const mark=()=>{dirty=true;solution=null;generated=false;draft.lineups={};draw();};
    function draw(){
        if(!alive)return;
        preservePlannerViewport(content,drawContent);
    }
    function drawContent(){
        const oldRoster=content.querySelector('#cwlRosterTable');
        const scroll=oldRoster?.querySelector('.cwl-planner-scroll')?.scrollLeft||0;
        const rewardOpen=content.querySelector('#cwlRewardDetails')?.open||false;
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
        const unavailable=automatic.filter(needsReward).some(m=>rr.filter(r=>r.fixed?r.actual.includes(m.tag):!(draft.unavailable[m.tag]||[]).includes(r.round)).length<draft.minRounds);
        const planned=filled>0||generated;
        const active=rr.find(r=>r.round===focusedRound)||rr[0];
        const playerByTag=new Map(roster.map(m=>[m.tag,m]));
        const rm=lineups[active.round].map(t=>playerByTag.get(t)||{tag:t,name:active.war?.clan?.members?.find(m=>m.tag===t)?.name||t,th:active.war?.clan?.members?.find(m=>m.tag===t)?.townhallLevel});
        const expected=bestTargets(rm.filter(m=>m.th),active.targets,rating);
        const protection=!active.fixed&&rm.length?competitiveBaseline(automatic.filter(m=>!(draft.unavailable[m.tag]||[]).includes(active.round)),active,draft.teamSize,rating):null;
        const core=new Set(protection?.core||[]);
        const hints=[];
        if(protection&&rm.length&&(protection.core.some(t=>!lineups[active.round].includes(t))||expected.stars<protection.benchmark.stars-protection.limits.stars-1e-8||rm.reduce((n,m)=>n+(m.th||0),0)<protection.benchmark.th-protection.limits.th-1e-8))hints.push(tr('The manual lineup is weaker than the protected competitive recommendation.'));
        if(need>slots||unavailable)hints.push(tr('The minimum cannot be met for everyone with these settings.'));
        if(automatic.length<draft.teamSize&&rr.some(r=>!r.fixed))hints.push(tr('Select at least the team size in players.'));
        const belowMinimum=automatic.filter(m=>needsReward(m)&&count(m.tag)<draft.minRounds).length;
        if(planned&&belowMinimum)hints.push(tr('{0} selected players are below the minimum.',belowMinimum));
        if(planned&&deficits.length)hints.push(tr('{0} players may not get enough opportunities for eight stars.',deficits.length));
        if(planned&&filled<slots)hints.push(tr('{0} lineup slots remain empty.',slots-filled));
        if(!league)hints.push(tr('No opponent group known yet; expected stars use our roster as a reference.'));
        if(chosen.length>automatic.length&&rr.some(r=>!r.fixed))hints.push(tr('{0} players excluded from automatic planning after missed CWL attacks.',chosen.length-automatic.length));
        const displayRoster=plannerDisplayRoster(store.clan,league).sort((a,b)=>Number(b.eligible)-Number(a.eligible)||b.th-a.th||a.name.localeCompare(b.name));
        const rows=displayRoster.map(m=>{
            const sel=draft.selected.includes(m.tag),p=profile.get(m.tag),c=count(m.tag),stars=earned[m.tag]?.stars||0,excluded=blocked(m.tag,misses);
            return {selected:sel,cells:[
                `<input aria-label="${esc(m.name)}" type="checkbox" data-player="${esc(m.tag)}" ${sel?'checked':''} ${editable()&&m.eligible?'':'disabled'}>`,
                `<a class="cell-player player-link" href="#/members/${encodeURIComponent(m.tag.slice(1))}"><img src="${thImg(m.th)}" alt=""><span>${esc(m.name)}${!m.current?' · '+tr('Former member'):''}</span></a>`,
                'TH'+m.th,
                `<b class="${stars>=8?'up':''}">${stars} / 8 ★</b>`,
                earned[m.tag]?.attacks||0,
                p?.available?num(100*p.usage,0)+'% ('+p.used+'/'+p.available+')':'—',
                num(rating(m.tag,m.th,m.th).stars,2)+(rating(m.tag,m.th,m.th).n?'':' ~'),
                c,
                !m.eligible?`<span class="badge draw">${tr('Not registered for CWL')}</span>`:excluded?`<span class="badge loss">${tr('Excluded · missed attack')}</span> <span class="note">${(misses[m.tag]||[]).map(r=>'R'+r).join(', ')}</span>${sel&&editable()&&rr.some(r=>!r.fixed)?` <button type="button" class="btn" data-reinstate="${esc(m.tag)}">${tr('Reinstate player')}</button>`:''}`:misses[m.tag]?.length?`<span class="badge prep">${tr('Manually reinstated')}</span>`:(league?.group?.clans?.find(c=>c.tag===identity)?.members?.length?tr('Registered for CWL'):'—'),
                `<div class="cwl-availability-days" aria-label="Verfügbarkeit ${esc(m.name)}">${rr.map(r=>{const off=(draft.unavailable[m.tag]||[]).includes(r.round),available=r.fixed?r.actual.includes(m.tag):sel&&!off;return `<label class="cwl-availability-day ${r.fixed?'is-fixed':''}" title="Runde ${r.round}${r.fixed?' · bestätigt':''}"><span>R${r.round}</span><input type="checkbox" data-availability="${esc(m.tag)}" data-round="${r.round}" aria-label="${esc(m.name)} · Runde ${r.round}" ${available?'checked':''} ${editable()&&sel&&m.eligible&&!r.fixed?'':'disabled'}></label>`;}).join('')}</div>`
            ]};
        });
        const comparison=roundComparison(active,rm,draft.teamSize,opponentChoice[active.round]);
        const clans=league?.group?.clans||[];
        const registered=clans.find(c=>c.tag===identity)?.members;
        const summary=roundSummaryHtml({comparison,clans,ownClan:store.clan,ownRoster:registered?.length?registered:chosen,registered:!!registered?.length,usage:summaryUsage,season,teamSize:draft.teamSize,round:active});
        const opponentName=comparison.opponent?.name||comparison.opponent?.tag||tr('Opponent not yet known');
        const opponentLabel=comparison.opponent?.tag?'<a class="player-link" href="'+esc(clanHref(comparison.opponent.tag,season))+'">'+esc(opponentName)+'</a>':esc(opponentName);
        const offOptions=chosen.filter(m=>!(active.actual||[]).includes(m.tag)&&!rm.some(x=>x.tag===m.tag)&&!(draft.unavailable[m.tag]||[]).includes(active.round));
        const swapOptions=offOptions.map(x=>`<option value="${esc(x.tag)}">${esc(x.name)} · TH${x.th}${blocked(x.tag,misses)?' · '+tr('Reinstate player'):''}</option>`).join('');
        const activeRows=comparison.rows.map(({position,ours:m,enemy})=>{
            const a=m&&expected.assignments.find(a=>a.tag===m.tag),member=m&&active.war?.clan?.members?.find(x=>x.tag===m.tag);
            const attack=member?.attacks?.[0],stars=m?(earned[m.tag]?.stars||0):null;
            return `<article class="cw-combat-card cwl-planner-match"><div class="cw-matchup-title"><span>Eigener Clan</span><strong>Aufstellungsplatz #${position}</strong><span>Gegner</span></div><div class="cw-matchup-grid"><div class="cwl-planner-match-side">${lineupPlayerHtml(m,{own:true,core:core.has(m?.tag),showPosition:comparison.compacted})}</div><div class="cwl-planner-match-side">${lineupPlayerHtml(enemy,{showPosition:comparison.compacted})}</div></div><div class="cwl-planner-match-metrics"><div><span class="note">CWL-Sterne</span><strong>${m?stars+'/8 ★':'—'}</strong></div><div><span class="note">${active.fixed?tr('Attack result'):tr('Suggested target TH')}</span><strong>${!m?'—':active.fixed?attack?attack.stars+' ★':tr('No attack recorded'):a?(a.targetPosition?'#'+a.targetPosition+' · ':'')+'TH'+a.target:'—'}</strong></div><div><span class="note">${tr('Expected stars')}</span><strong>${!m||active.fixed?'—':a?num(a.stars,2):'—'}</strong></div></div>${!active.fixed&&editable()&&offOptions.length?`<label class="field"><span>${tr(m?'Replace player':'Add player')}</span><select class="select" data-swap="${esc(m?.tag||'')}" aria-label="${esc(tr(m?'Replace player':'Add player'))}"><option value="">${tr(m?'Replace player':'Add player')}</option>${swapOptions}</select></label>`:''}</article>`;

        }).join('');
        content.innerHTML=`<section class="card cwl-planner-overview"><div class="card-head"><div><h2 class="card-title">Saisonübersicht</h2><p class="card-sub">${fmtSeason(season)} · ${draft.teamSize} vs ${draft.teamSize}</p></div><span class="badge ${filled===slots&&chosen.length?'win':'prep'}">${filled===slots&&chosen.length?'Aufstellung vollständig':'Planung offen'}</span></div>        <div class="kpis">${kpi(tr('Selected players'),chosen.length,roster.length+' '+tr('Eligible players'))}${kpi(tr('Planned slots'),filled+' / '+slots)} ${kpi('Mindesteinsätze',draft.minRounds,'Bis acht Sterne erreicht sind')}${kpi(tr('Fixed rounds'),rr.filter(r=>r.fixed).length+' / 7')}</div><div class="controls cwl-planner-global-actions">            <button type="button" class="btn" id="cwlSave" ${editable()&&dirty?'':'disabled'}>${tr('Save plan')}</button><button type="button" class="btn btn-primary" id="cwlPublish" ${editable()&&(filled>0||rr.some(r=>r.fixed&&r.actual.length))?'':'disabled'}>Aufstellung freigeben</button></div><p class="note">${doc?.plan?.published?'Freigabe: '+esc(doc.plan.published.at):'Noch keine Aufstellung für Mitglieder freigegeben.'} · Speichern allein ändert die Freigabe nicht.</p>
            <p class="note" role="status" id="cwlPlannerMessage">${dirty?tr('Unsaved changes.'):doc?.plan?tr('Saved plan'):tr('No saved plan yet.')}</p>
</section>
<div class="seg submenu cwl-planner-tabs" role="tablist" aria-label="CWL-Planer">${plannerTabs.map(([id,label])=>`<button type="button" id="planner-tab-${id}" data-planner-tab="${id}" role="tab" tabindex="${activePlannerTab===id?0:-1}" aria-controls="planner-panel-${id}" aria-selected="${activePlannerTab===id}" aria-pressed="${activePlannerTab===id}">${label}</button>`).join('')}</div>
<div class="stack cwl-planner-panel" id="planner-panel-roster" role="tabpanel" aria-labelledby="planner-tab-roster" data-planner-panel="roster" ${activePlannerTab==='roster'?'':'hidden'}>
<section class="card"><div class="card-head"><div><h2 class="card-title">${tr('CWL planning settings')}</h2><p class="card-sub">${tr('Competitive lineup first; rotate for eight stars where team strength permits.')}</p></div><span class="badge ${editable()?'win':'draw'}">${tr(edit?'Editable':'Read only')}</span></div>
            <div class="cwl-planner-settings"><label class="field"><span>${tr('Team size')}</span><select id="cwlTeamSize" class="input" ${!editable()||actualSize?'disabled':''}><option value="15" ${draft.teamSize===15?'selected':''}>15 vs 15</option><option value="30" ${draft.teamSize===30?'selected':''}>30 vs 30</option></select></label>
            <label class="field"><span>${tr('Minimum opportunities until eight stars')}</span><input id="cwlMinRounds" class="input" type="number" min="0" max="7" value="${draft.minRounds}" ${editable()?'':'disabled'}></label>
            <button type="button" class="btn btn-primary" id="cwlGenerate" ${editable()&&chosen.length?'':'disabled'}>${tr('Generate lineup')}</button>
</div>
            ${hints.map(h=>`<p class="note down">${esc(h)}</p>`).join('')}</section>

        <section class="card"><div class="card-head"><div><h2 class="card-title">${tr('Roster and availability')} · ${displayRoster.length}</h2><p class="card-sub">${tr('All clan members are shown. Only eligible players can be selected; round availability applies to selected players.')}</p></div></div>
        <div class="controls cwl-roster-actions"><button type="button" class="btn" id="cwlSelectAll" ${editable()?'':'disabled'}>${tr('Select all eligible players')}</button><button type="button" class="btn" id="cwlClear" ${editable()?'':'disabled'}>${tr('Clear selection')}</button></div>
        <div id="cwlRosterTable"></div><p class="note">R1–R7: Häkchen = verfügbar; ausgegraute Runden sind bereits bestätigt.</p></section>
        <section class="card cwl-reward-progress"><div class="card-head"><div><h2 class="card-title">Spielereinsatz und Belohnungsfortschritt</h2><p class="card-sub">Bestätigte Sterne und geplante Einsätze getrennt – acht Sterne für die volle Belohnung.</p></div></div><div class="kpis">${kpi('Belohnungsziel erreicht',rewarded.length+' / '+chosen.length)}${kpi('Unter Mindesteinsätzen',belowMinimum)}${kpi('Offene Einsatzplätze',Math.max(0,slots-filled))}</div><details id="cwlRewardDetails" ${rewardOpen?'open':''}><summary>Fortschritt je Spieler · ${chosen.length}</summary><div class="cwl-reward-grid">${chosen.map(m=>{const stars=earned[m.tag]?.stars||0,played=earned[m.tag]?.attacks||0,c=count(m.tag);return `<article class="cwl-reward-card"><div class="row"><img class="th-sm" src="${thImg(m.th)}" alt=""><strong title="${esc(m.name)}">${esc(m.name)}</strong></div><div class="row-wrap"><span class="note">Einsätze</span><strong>${played} Angriffe · ${c} Einsätze gesamt</strong></div><div class="scout-bar-track"><i class="scout-own" style="width:${draft.minRounds?Math.min(100,100*c/draft.minRounds):100}%"></i></div><div class="row-wrap"><span class="note">Sterne</span><strong>${stars} / 8 ★</strong></div><div class="scout-bar-track"><i class="scout-own" style="width:${Math.min(100,100*stars/8)}%"></i></div></article>`;}).join('')}</div></details></section>
</div>
<div class="stack cwl-planner-panel" id="planner-panel-rounds" role="tabpanel" aria-labelledby="planner-tab-rounds" data-planner-panel="rounds" ${activePlannerTab==='rounds'?'':'hidden'}>
        <section class="card"><div class="card-head"><div><h2 class="card-title">${tr('Round lineups')}</h2><p class="card-sub">${tr('Forecasts use historical matchups and likely opponent rosters. Real lineups supersede forecasts.')}</p></div></div>
        <div class="seg submenu cwl-round-tabs" role="tablist" aria-label="${tr('Round lineups')}">${rr.map(r=>`<button role="tab" aria-selected="${r.round===focusedRound}" aria-pressed="${r.round===focusedRound}" type="button" data-focus-round="${r.round}"><strong>R${r.round}</strong><small>${r.war?.state==='warEnded'?'Beendet':r.war?.state==='inWar'?'Kampftag':r.war?.state==='preparation'?'Vorbereitung':r.fixed?'Bestätigt':'Planung'}</small></button>`).join('')}</div>
        <div role="tabpanel" class="stack cwl-round-panel">
        <h3 class="card-title">R${active.round} · ${opponentLabel}</h3><div class="kpis">${kpi('Aufstellung',comparison.ourCount+' / '+draft.teamSize)}${kpi('Gegnerkader',comparison.enemyCount+' / '+draft.teamSize)}</div>
        <p class="note">${active.fixed?tr('Real game lineup'):active.estimated?tr('Predicted opponent lineup'):tr('Known opponent TH distribution')}${!active.fixed&&rm.length?' · '+tr('Expected stars')+': '+num(expected.stars,1):''}</p>
        <div id="cwlRoundSimulation" class="cwl-round-prognosis"></div>
        ${!active.fixed&&protection&&rm.length?`<p class="note">${tr('Strongest lineup reference')}: ${num(protection.benchmark.stars,1)} ★ · ${tr('Protected core')}: ${core.size} · ${tr('Rotation budget: up to {0} expected stars and {1} total TH levels below reference.',num(protection.limits.stars,1),num(protection.limits.th,0))}</p>`:''}
        <div class="cwl-comparison-head"><div><h3 class="card-title">${tr('Lineup comparison')}</h3><p class="note">${tr(comparison.mode==='actual'?'Confirmed opposing lineup':comparison.mode==='forecast'?'Estimated opposing lineup':'No opposing lineup available yet.')}${comparison.mode==='forecast'?' · '+tr('Order is estimated, not actual map positions.'):''}</p></div>
        ${comparison.candidates.length>1?`<label class="field"><span>${tr('Possible opponent')}</span><select class="input" id="cwlOpponentChoice">${comparison.candidates.map(c=>`<option value="${esc(c.tag)}" ${c.tag===comparison.scenario?.tag?'selected':''}>${esc(c.name||c.tag)}</option>`).join('')}</select></label>`:''}</div>
        ${summary}
        <div class="cwl-planner-match-grid">${activeRows}</div>
        <p class="note">${tr(comparison.compacted?'Rows are consecutive lineup slots; each player retains their original CWL position.':'Lineups are compared by position; suggested attack targets are separate.')}${comparison.candidates.length>1?' '+tr('Suggested targets and the plan still consider all possible opponents.'):''}</p>
</div>
        ${!rm.length?`<p class="note">${tr('No lineup planned yet.')}</p>`:''}</section>

</div>
<div class="stack cwl-planner-panel" id="planner-panel-forecast" role="tabpanel" aria-labelledby="planner-tab-forecast" data-planner-panel="forecast" ${activePlannerTab==='forecast'?'':'hidden'}>
        <section class="card"><div class="card-head"><div><h2 class="card-title">${tr('CWL league simulation')}</h2><p class="card-sub">${tr('Simulates all group matches, including opposing clans playing each other.')}</p></div></div><div id="cwlLeagueSimulation"></div></section></div>
`;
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
        if(e.target.id==='cwlOpponentChoice'){opponentChoice[focusedRound]=e.target.value;draw();return;}
        if(!editable())return;
        if(e.target.matches('[data-player]')){
            const t=e.target.dataset.player;if(!roster.some(m=>m.tag===t))return;
            if(e.target.checked)draft.selected.push(t);else{draft.selected=draft.selected.filter(x=>x!==t);delete draft.unavailable[t];delete draft.reinstatedMisses[t];}mark();
        }else if(e.target.dataset.availability){
            const t=e.target.dataset.availability,r=Number(e.target.dataset.round),a=draft.unavailable[t]||[];if(!draft.selected.includes(t)||!roster.some(m=>m.tag===t)||fixedRounds().find(x=>x.round===r)?.fixed)return;
            draft.unavailable[t]=e.target.checked?a.filter(x=>x!==r):[...new Set([...a,r])];dirty=true;recalculate();draw();
        }else if(e.target.matches('[data-swap]')&&e.target.value){
            const r=focusedRound,t=e.target.value,old=e.target.dataset.swap,existing=currentLineups()[r];
            if(fixedRounds().find(x=>x.round===r)?.fixed||!draft.selected.includes(t)||existing.includes(t)||(draft.unavailable[t]||[]).includes(r))return;
            if(blocked(t))reinstate(t);
            draft.lineups[r]=sortLineup(old?existing.map(x=>x===old?t:x):[...existing,t].slice(0,draft.teamSize),roster);dirty=true;solution=null;draw();
        }else if(e.target.id==='cwlTeamSize'){draft.teamSize=Number(e.target.value);mark();}
        else if(e.target.id==='cwlMinRounds'){draft.minRounds=Math.max(0,Math.min(7,Math.round(Number(e.target.value)||0)));mark();}
    });
    content.addEventListener('click',async e=>{
        const target=e.target.closest('button');if(!target)return;
        if(target.dataset.plannerTab){switchPlannerTab(target.dataset.plannerTab);return;}
        if(target.dataset.focusRound){focusedRound=Number(target.dataset.focusRound);draw();return;}
        if(!editable())return;
        if(target.dataset.reinstate&&draft.selected.includes(target.dataset.reinstate)&&blocked(target.dataset.reinstate)){
            reinstate(target.dataset.reinstate);recalculate();dirty=true;draw();
        }else if(target.id==='cwlSelectAll'){draft.selected=roster.map(m=>m.tag);mark();}
        else if(target.id==='cwlClear'){draft.selected=[];draft.unavailable={};draft.reinstatedMisses={};mark();}
        else if(target.id==='cwlGenerate'){
            recalculate();dirty=true;draw();
        }else if(['cwlSave','cwlPublish'].includes(target.id)){
            saving=true;draw();
            try{
                doc=await request(season,{...draft,lineups:currentLineups(),expectedRevision:doc.revision,publish:target.id==='cwlPublish'});
                if(!alive)return;draft=doc.plan;dirty=false;generated=true;
            }catch(err){if(!alive)return;saving=false;draw();message(root,tr(err.message));return;}
            saving=false;draw();
        }
    });
    request(season).then(data=>{
        if(!alive)return;doc=data;
        if(data.plan){
            draft={...data.plan,reinstatedMisses:data.plan.reinstatedMisses||{},selected:data.plan.selected.filter(t=>eligible.has(t))};
            draft.unavailable=Object.fromEntries(Object.entries(draft.unavailable).filter(([t])=>draft.selected.includes(t)));
            draft.reinstatedMisses=Object.fromEntries(Object.entries(draft.reinstatedMisses).filter(([t])=>draft.selected.includes(t)));
            if(actualSize&&actualSize!==draft.teamSize){draft.teamSize=actualSize;draft.lineups={};dirty=true;}
            generated=Object.values(draft.lineups).some(a=>a.length);
            if(league&&league.state!=='ended'&&draft.selected.length){recalculate();dirty=edit;}
        }
        draw();
    }).catch(err=>{if(alive)content.innerHTML='<p class="note down">'+esc(tr(err.message))+'</p>';});
    // Poll stored snapshots, not the game API. Replan only when the actual
    // league snapshot changes; never overwrite a plan in the database.
    let archiveFetchedAt=Date.now();
    const timer=setInterval(async()=>{
        if(!alive||refreshing||saving||!doc||document.hidden)return;
        refreshing=true;
        try{
            const refreshArchive=Date.now()-archiveFetchedAt>=300000;
            const responses=await Promise.all(['api/cwl','api/wars',...(refreshArchive?['api/scouting/archive-evidence','api/matchup-profiles']:[])].map(path=>fetch(path,{cache:'no-store'})));
            if(responses.slice(0,2).some(r=>!r.ok))return;
            const [seasons,wars,archives,profiles]=await Promise.all(responses.map((r,i)=>i>=2&&!r.ok?null:r.json()));
            if(Array.isArray(archives))archiveFetchedAt=Date.now();
            if(!alive||saving)return;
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
            const valid=new Set(roster.map(m=>m.tag));draft.selected=draft.selected.filter(t=>valid.has(t));
            draft.unavailable=Object.fromEntries(Object.entries(draft.unavailable).filter(([t])=>valid.has(t)));
            draft.reinstatedMisses=Object.fromEntries(Object.entries(draft.reinstatedMisses).filter(([t])=>valid.has(t)));
            const size=league?.wars?.find(w=>w.ours&&[15,30].includes(w.teamSize))?.teamSize;
            if(size){actualSize=size;draft.teamSize=size;}
            simulationHistory=history;
            summaryUsage=cwlUsageIndex(simulationHistory,season);
            ({rating,profile}=makeCwlRating(simulationHistory,identity,ratingCutoff(league),plannerDisplayRoster(store.clan,league),store.archiveWars));
            if(draft.selected.length&&league?.state!=='ended'){recalculate();dirty=edit;}
            draw();
        }catch(e){if(alive)message(root,tr('Could not refresh CWL data.'));}finally{refreshing=false;}
    },60000);
    return ()=>{alive=false;clearInterval(timer);simWorker?.terminate();};
}
