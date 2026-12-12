import {uiText} from '../i18n.js';
import {viewState} from '../navigation-state.js';
import {setCwlComparisonMode,setCwlComparisonFilter} from './cwlMatchupList.js';
import {resolveCwlRound} from '../cwl-round-data.js';
import {leagueDisplay} from '../league-display.js';
import {cwlStandings} from '../stats.js';
import {absentCwlPlayers} from '../war-availability.js';
import {store} from '../store.js';
import {assetUrl,esc,warPhase,warResult,num,fmtSeason} from '../util.js';
import {forecastOpponent,memberTh,seasonRoster} from '../cwl-planner.js';
import {dashboardDepartedPlayersHtml,dashboardWarDetailsHtml,dashboardOpponentRosterHtml,warHero,futureCwlHero,futureCwlProbabilityHtml,fillPredictions} from './warParts.js';
import {clanHref} from '../scouting.js';
import {mountTownHallSummary} from './townHallSummary.js';

import {dashboardPersonalMatchupHtml} from './matchupMetrics.js';
import {roundComparison} from './cwlLineups.js';
import {memberCwlComparison,bindCwlOpponentProfiles} from './memberCwl.js';

export function dashboardCwlRounds(season,tag,now=Date.now()){
    const wars=season.wars.filter(w=>w.clan?.tag===tag);
    const total=season.group.rounds?.length||7;
    return Array.from({length:total},(_,i)=>{
        const round=i+1,war=wars.find(w=>w.round===round);
        const match=season.group.schedule?.find(m=>m.round===round&&[m.clanTag,m.opponentTag].includes(tag));
        const scheduled=season.group.clans?.find(c=>c.tag===(match?.clanTag===tag?match.opponentTag:match?.clanTag));
        const opponent=war?.opponent||scheduled;
        const phase=war?warPhase(war,now):'future';
        return {round,war,opponent,phase};
    });
}
export function initialDashboardRound(rounds){
    return rounds.find(r=>r.phase==='inWar')?.round??rounds.find(r=>r.phase==='preparation')?.round??rounds.filter(r=>r.phase==='ended').at(-1)?.round??1;
}
export function mountDashboardCwlRounds(root,season,clan,personal,now=Date.now()){
    if(!root)return ()=>{};
    const rounds=dashboardCwlRounds(season,clan.tag,now),size=rounds.find(r=>r.war?.teamSize)?.war.teamSize||null;
    const remembered=viewState("dashboard-round:"+season.season,()=>({round:null}));
    let selected=rounds.some(r=>r.round===remembered.round)?remembered.round:initialDashboardRound(rounds),cleanups=[],worker,alive=true,forecast=season.state==='ended'?{}:undefined;
    const published=store.warPlans?.cwlPublished?.[season.season.slice(0,7)]?.published;
    const departureCard=store.session?.shared?dashboardDepartedPlayersHtml(absentCwlPlayers(season,clan,published),{season:true}):'';
    const standings=cwlStandings(season),pos=standings.findIndex(r=>r.tag===clan.tag),completed=rounds.filter(r=>r.phase==='ended'),wins=completed.filter(r=>warResult(r.war)==='win').length;
    const points=completed.reduce((sum,r)=>sum+(r.war.clan.stars??0)+(warResult(r.war)==='win'?10:0),0);
    const k=(label,value)=>'<div><span class="note">'+label+'</span><strong>'+value+'</strong></div>';
    root.innerHTML='<section class="card overview-round-selector dashboard-season-compact"><div class="card-head"><div><h2 class="card-title">CWL · '+esc(fmtSeason(season.season))+'</h2><p class="card-sub">'+leagueDisplay(clan.warLeague,'cwl',24)+(size?' · '+size+' vs. '+size:'')+'</p></div><a class="btn" href="#/cwl/'+encodeURIComponent(season.season)+("\">"+uiText("Tabelle")+"</a></div><div class=\"dashboard-season-kpis\">")+k(uiText("Ligaplatz"),pos<0?'—':(pos+1)+' / '+standings.length)+k(uiText("Runden"),completed.length+' / '+rounds.length)+k(uiText("Siege"),wins)+k(uiText("Ligasterne"),completed.length?points:'—')+'</div><div data-dashboard-round-nav></div></section><div class="dashboard-round-panels" data-dashboard-round-body></div>';
    const nav=root.querySelector('[data-dashboard-round-nav]'),body=root.querySelector('[data-dashboard-round-body]');
    const opponentFor=r=>{
        if(r.opponent)return r.opponent;
        const candidate=forecast?.rounds?.find(x=>x.round===r.round)?.opponents?.[0];
        const tag=published?.tactics?.[r.round]?.opponentTag||candidate?.tag;
        return season.group.clans?.find(c=>c.tag===tag)||null;
    };
    const drawNav=()=>{nav.innerHTML=("<div class=\"seg submenu cwl-round-tabs overview-round-tabs\" role=\"group\" aria-label=\""+uiText("CWL-Rundenauswahl")+"\">")+rounds.map(r=>{
        const opponent=opponentFor(r);
        const tone=r.phase==='ended'?warResult(r.war):r.phase==='inWar'?'live':r.phase==='preparation'?'prep':'';
        return `<button type="button" class="round-${tone}" data-dashboard-round="${r.round}" aria-pressed="${selected===r.round}"><strong>R${r.round}</strong>${opponent?.badgeUrls?.small?`<img class="cwl-round-clan-badge" src="${esc(assetUrl(opponent.badgeUrls.small))}" alt="">`:'<span class="round-unknown">?</span>'}<small>${r.phase==='ended'?({win:uiText("Sieg"),loss:uiText("Niederlage"),draw:uiText("Remis")}[tone]):r.phase==='inWar'?uiText("Kampftag"):r.phase==='preparation'?uiText("Vorbereitung"):r.phase==='unconfirmed'?uiText("Unbestätigt"):uiText("Planung")}</small></button>`;
    }).join('')+'</div>';};
    const selectPanel=()=>{
        for(const panel of body.children){
            const active=Number(panel.dataset.roundPanel)===selected;
            panel.classList.toggle('is-active',active);
            panel.inert=!active;
            if(!active)panel.querySelectorAll('details[open]').forEach(d=>d.open=false);
            panel.setAttribute('aria-hidden',String(!active));
        }
    };
    const drawPanel=(r,panel)=>{
        const round=r.round;
        const f=forecast?.rounds?.find(x=>x.round===round);
        const opponent=opponentFor(r);
        const data=resolveCwlRound({season,clan,round,published,forecast,now});
        const {comparison,own:ownRoster,enemy:roster,lineup,roster:rosterMap,tactic,ownSource,enemySource}=data;
        const actual=enemySource==='actual'?roster:null,estimated=enemySource==='forecast'?roster:[];
        const candidate=f?.opponents?.find(o=>o.tag===opponent?.tag);
        const realOwn=r.war?.clan?.members||[];
        const selectedPersonal=personal&&lineup.includes(personal.tag);
        const provisional=ownSource!=='actual'&&!data.fixed;
        const match=selectedPersonal?memberCwlComparison({season,clan,war:r.war,opponent:data.opponent,lineup,roster:rosterMap,round,tag:personal.tag,tactic,roundData:data,withPersonal:true,compactPersonal:true}).personal:'';
        const personalStatus=selectedPersonal?(r.phase==='ended'?uiText("Beendet"):realOwn.find(m=>m.tag===personal.tag)?.attacks?.length?uiText("Erledigt"):provisional||r.phase==='future'||r.phase==='preparation'?uiText("Vorläufig"):uiText("Aufgestellt")):lineup?.length===data.size?(provisional?uiText("Voraussichtlich nicht aufgestellt"):uiText("Nicht aufgestellt")):uiText("Aufstellung offen");
        const personalHtml=personal?dashboardPersonalMatchupHtml({round:true,status:personalStatus,selected:!!selectedPersonal,content:match,empty:selectedPersonal?uiText("Kein festes Angriffsziel verfügbar."):lineup?.length?uiText("Für diese Runde ist kein Angriff vorgesehen."):uiText("Die Aufstellung ist noch nicht freigegeben.")}):'';
        panel.innerHTML=(r.war?warHero(r.war,{overview:true,combatDetail:true,roundDashboard:true,forecast:forecast===undefined?undefined:f??null,roundData:data,title:(uiText("Runde")+" ")+round,link:false}):futureCwlHero({round:round,clan,opponent,teamSize:size,season:season.season,ownRoster,enemyRoster:roster,roundData:data,forecast:forecast===undefined?undefined:f??null}))+personalHtml+
            (r.war?dashboardWarDetailsHtml(r.war,{comparison,roundData:data,season:season.season,round}):dashboardWarDetailsHtml({clan:{...clan,members:ownRoster},opponent:{...opponent,name:opponent?.name||uiText("Gegner offen"),members:roster},kind:'cwl',teamSize:size,id:'dashboard-'+season.season+'-'+round,startTime:new Date(now).toISOString().replace(/[-:]/g,''),state:'preparation'},{projected:true,comparison,roundData:data,season:season.season,round}))+departureCard+
            dashboardOpponentRosterHtml({opponent,warId:r.war?.id||season.season,roster,subtitle:actual?.length?uiText("Spielaufstellung"):enemySource==='partial'?uiText("Teilweise erfasst"):estimated.length?uiText("Voraussichtliche Aufstellung")+(!r.opponent&&candidate?(" "+uiText("· Gegnerchance")+" ")+num(candidate.p*100,0)+'%':''):uiText("Keine Aufstellung verfügbar")});
        // A shared set of grid tracks, not just a shared outer height. Each
        // round has identical slots, even where no content is applicable.
        for(const [selector,slot] of [['.dashboard-round-personal','personal'],['.dashboard-war-details','details'],['.dashboard-round-departed','departed'],['.dashboard-opponent-roster','roster']]){
            let node=panel.querySelector(selector);
            if(!node){node=document.createElement('div');node.setAttribute('aria-hidden','true');panel.append(node);}
            node.dataset.roundSlot=slot;
        }

        if(opponent&&roster?.length)cleanups.push(mountTownHallSummary(panel.querySelector('[data-round-enemy]'),{clan:opponent,roster,href:clanHref(opponent.tag,r.war?.id||season.season),dashboard:true}));
        fillPredictions(panel);
    };
    // Every round shares the same eight intrinsic grid tracks. Hidden panels
    // contribute to each track, so section boundaries remain aligned.
    const draw=()=>{
        const wasOpen=body.querySelector('.is-active details.dashboard-war-details')?.open;
        const modes=new Map([...body.children].map(p=>[p.dataset.roundPanel,{mode:p.querySelector('[data-cwl-mode][aria-pressed="true"]')?.dataset.cwlMode,filter:p.querySelector('[data-cwl-filter][aria-pressed="true"]')?.dataset.cwlFilter}]));
        cleanups.forEach(fn=>fn());cleanups=[];
        body.replaceChildren(...rounds.map(r=>{
            const panel=document.createElement('div');
            panel.className='stack dashboard-round-panel';
            panel.dataset.roundPanel=String(r.round);
            drawPanel(r,panel);
            const prior=modes.get(panel.dataset.roundPanel),box=panel.querySelector('[data-cwl-comparison]');
            if(prior?.mode)setCwlComparisonMode(box,prior.mode);
            if(prior?.filter)setCwlComparisonFilter(box?.querySelector('[data-cwl-mode-panel="attack"]'),prior.filter);
            return panel;
        }));
        selectPanel();
        if(wasOpen){const details=body.querySelector('.is-active details.dashboard-war-details');if(details)details.open=true;}
    };
    bindCwlOpponentProfiles(body,season);
    nav.addEventListener('click',e=>{const b=e.target.closest('[data-dashboard-round]');if(!b)return;selected=Number(b.dataset.dashboardRound);remembered.round=selected;nav.querySelectorAll('[data-dashboard-round]').forEach(x=>x.setAttribute('aria-pressed',String(x===b)));selectPanel();b.focus({preventScroll:true});});
    drawNav();draw();
    if(season.state!=='ended')try{worker=new Worker(new URL('../cwl-simulation-worker.js',import.meta.url),{type:'module'});worker.onmessage=({data})=>{if(alive){forecast=data.result||{};drawNav();draw();}worker.terminate();};worker.onerror=()=>{if(alive){forecast={};draw();}worker.terminate();};worker.postMessage({overview:true,published,season,clan,historyWars:[...store.wars,...store.cwl.flatMap(s=>s.wars||[])],archiveWars:store.archiveWars,matchupProfiles:store.matchupProfiles});}catch{forecast={};draw();}
    else if(!rounds.find(r=>r.round===selected)?.war){forecast={};draw();}
    return ()=>{alive=false;cleanups.forEach(fn=>fn());worker?.terminate();};
}
