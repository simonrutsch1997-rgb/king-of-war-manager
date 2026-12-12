import {uiText} from '../i18n.js';
import {backHref,backLabel,viewState} from '../navigation-state.js';
import {dashboardPersonalMatchupHtml} from './matchupMetrics.js';
import {warMatchupRow,warPlayerCell} from './warMatchupRow.js';
import {resolveCwlRound} from '../cwl-round-data.js';
import {cwlMatchupListHtml,cwlRoundOdds,bindCwlLineupFilters} from './cwlMatchupList.js';
import {roundSimulationHtml,rankDistributionHtml} from './cwlSimulation.js';
import {mountMemberCwl,memberCwlComparison,bindCwlOpponentProfiles} from './memberCwl.js';
import {seasonHistoryHtml} from './cwlHistory.js';
import {warTasks} from '../operational.js';
import {taskCard} from './operational.js';
import {leagueDisplay} from '../league-display.js';
import {cwlNav} from './war-nav.js';
import { t as tr, language } from "../i18n.js";
/**
 * Clan War League: standings, our rounds, and the member scorecard.
 * Routes: #/cwl, #/cwl/<season>, #/cwl/<season>/scorecard
 */
import { store } from '../store.js';
import { clanHref } from '../scouting.js';
import { esc, assetUrl, fmtSeason, fmtDay, parseCoc, warPhase, warResult, num, chance } from '../util.js';
import { seg, bindToggle, select, bindSelect, exportButtons, noDataMessage, mountTable, kpi } from '../ui.js';
import { cwlStandings, warHistory } from '../stats.js';
import { bindExports, exportExcel, exportPdf } from '../export.js';
import {futureCwlHero,warHero, resultBadge, fillPredictions, startCountdowns, probBar, probLegend } from './warParts.js';
import {renderPlanner} from './cwlPlanner.js';
import { scorecardHtml, mountScorecard } from './cwlScorecard.js';

// Use the shared live-war probability visual. Completed wars show actual
// stars, never a reconstructed probability presented as an observed result.
export function cwlRoundForecastBar(round){
    if(!round?.available)return `<p class="note">${tr('Forecast unavailable')}</p>`;
    return `<p class="note">${tr('Expected final score')} · <b>${num(round.us.mean,1)} – ${num(round.them.mean,1)} ★</b></p>${probBar(round)}${probLegend(round)}`;
}
export function cwlRoundResultBar(war){
    const ours=war.clan?.stars,theirs=war.opponent?.stars;
    if(!Number.isFinite(ours)||!Number.isFinite(theirs)||ours<0||theirs<0)return '';
    const total=ours+theirs;
    const label=language==='de'?uiText("Erzielte Sterne"):'Stars scored';
    return `<p class="note">${label}</p><div class="prob-bar" role="img" aria-label="${esc(label)}: ${ours} – ${theirs}">${total?`<span class="w" style="width:${100*ours/total}%"></span><span class="l" style="width:${100*theirs/total}%"></span>`:'<span class="d" style="width:100%"></span>'}</div><div class="prob-legend"><span><i style="background:var(--chart-good)"></i>${language==='de'?uiText("Wir"):'Us'} <b>${ours} ★</b></span><span><i style="background:var(--chart-bad)"></i>${tr('Opponent')} <b>${theirs} ★</b></span></div>`;
}

export function cwlRoundHref(season,round,war){
    return war?'#/wars/'+encodeURIComponent(war.id):'#/cwl/'+encodeURIComponent(season)+'/round-'+round;
}
export function futureMatchupCards(comparison,matchupOdds={}){
    if(!comparison?.rows?.length)return ("<p class=\"note\">"+uiText("Keine belastbaren Aufstellungsdaten verfügbar.")+"</p>");
    return cwlMatchupListHtml({comparison,phase:'future',ownSource:'forecast',enemySource:'forecast',odds:(tag,th,targetTh,target)=>matchupOdds[tag+'|'+target]});
}
function renderFutureRound(root,season,round){
    const base='#/cwl/'+encodeURIComponent(season.season),ownTag=store.clan.tag;
    const match=season.group.schedule?.find(m=>m.round===round&&[m.clanTag,m.opponentTag].includes(ownTag));
    const opponent=season.group.clans.find(c=>c.tag===(match?.clanTag===ownTag?match?.opponentTag:match?.clanTag));
    root.innerHTML=`<a class="back-link" href="${esc(backHref(base))}">← ${backLabel(tr('Standings & rounds'),tr('Back'))}</a><div class="page-head"><div><h1 class="page-title">${tr('Round {0}',round)} · ${esc(opponent?.name||tr('Opponent not yet known'))}</h1><p class="page-sub">${fmtSeason(season.season)} · ${tr('Not started')}</p></div></div><div class="stack cwl-overview-layout">${cwlNav('standings',season.season)}<section class="card"><div class="card-head"><div><h2 class="card-title">${tr('CWL forecast')}</h2><p class="card-sub">${uiText("Geschätzte Aufstellungen – noch keine bestätigten Angriffe oder Ergebnisse.")}</p></div>${opponent?`<a class="btn" href="${clanHref(opponent.tag,season.season)}">${tr('Open clan profile')}</a>`:''}</div><div id="futureRoundForecast" class="stack"><p class="note">${tr('Calculating CWL simulation…')}</p></div></section><section class="card"><div class="card-head"><div><h2 class="card-title">${uiText("Voraussichtlicher Basisvergleich")}</h2><p class="card-sub">${uiText("Voraussichtliche Aufstellungsplätze und beidseitige Angriffschancen. Keine verbindliche Aufstellung oder Zuweisung.")}</p></div></div><div id="futureRoundLineup" class="stack"><p class="note">${tr('Loading…')}</p></div></section></div>`;
    let worker;
    const show=result=>{
        const box=root.querySelector('#futureRoundForecast');if(!box)return;
        const data=resolveCwlRound({season,clan:store.clan,round,published:store.warPlans?.cwlPublished?.[season.season.slice(0,7)]?.published,forecast:result});
        box.innerHTML=futureCwlHero({round,clan:store.clan,opponent:data.opponent,teamSize:data.size,season:season.season,ownRoster:data.own,enemyRoster:data.enemy,roundData:data,forecast:result?.rounds?.find(r=>r.round===round)??null});
        const target=root.querySelector('#futureRoundLineup');
        target.innerHTML=memberCwlComparison({season,clan:store.clan,opponent:data.opponent,round,lineup:data.lineup,roster:data.roster,tactic:data.tactic,roundData:data});
        bindCwlLineupFilters(target);

    };
    try{worker=new Worker(new URL('../cwl-simulation-worker.js',import.meta.url),{type:'module'});worker.onmessage=({data})=>{show(data.result);worker.terminate();};worker.onerror=()=>{show(null);worker.terminate();};worker.postMessage({overview:true,published:store.warPlans?.cwlPublished?.[season.season.slice(0,7)]?.published,detailRound:round,season,clan:store.clan,historyWars:[...store.wars,...store.cwl.flatMap(s=>s.wars||[])],archiveWars:store.archiveWars,matchupProfiles:store.matchupProfiles});}catch{show(null);}
    return ()=>worker?.terminate();
}

function leagueTransition(from,to){
    return to?`<div class="cwl-league-transition">${leagueDisplay(from,'cwl',36)}<span aria-label="${tr('Promotion')}">→</span>${leagueDisplay(to,'cwl',36)}</div>`:leagueDisplay(from,'cwl',40);
}

function ordinal(n) {
    if (language === 'de') return n + '.';
    const s = ['th', 'st', 'nd', 'rd'], v = n % 100;
    return n + (s[(v - 20) % 10] || s[v] || s[0]);
}

export function render(root, { season: seasonParam, tab = 'standings', round: focusRound }) {
    if(['planner','rounds','forecast'].includes(seasonParam)){if(store.session?.shared!==true){root.innerHTML='<p class="note">'+tr('Forbidden')+'</p>';return;}return renderPlanner(root,tab==='standings'?undefined:tab,seasonParam==='planner'?'roster':seasonParam,Number(focusRound));}
    if (!store.clan) { root.innerHTML = `<h1 class="sr-only">${tr("CWL")}</h1>${noDataMessage()}`; return; }
    const seasons = store.cwl;
    if (seasonParam==='scorecard') { seasonParam=undefined; tab='scorecard'; }
    if (seasonParam==='history') {
        const logged=warHistory().filter(e=>e.kind==='cwl'&&!e.war);
        root.innerHTML=`<div class="page-head"><div><h1 class="page-title">${tr('Season history')}</h1><p class="page-sub">${tr('CWL results by season')}</p></div></div><div class="stack">${cwlNav('history',seasons[0]?.season)}${seasonHistoryHtml(seasons,store.clan,logged)}</div>`;
        return;
    }
    if (!seasons.length) {
        const logged = warHistory().filter(e => e.kind === 'cwl').length;
        root.innerHTML = `<div class="page-head"><div><h1 class="page-title">${tr("Clan War League")}</h1></div></div>
            ${cwlNav(tab)}
            <div class="card empty"><strong>${tr("No CWL season recorded yet")}</strong>
            ${tr("The Clash API only shows the current league group, so CWL is captured every hour during league week. Standings, rounds and the member scorecard appear here from the next CWL onward.")}${logged ? tr(" ({0} past CWL log entries are available in the season history.)", logged) : ''}</div>`;
        return;
    }
    const season = seasons.find(s => s.season === seasonParam) || seasons[0];
    const ourTag = store.clan.tag;
    const detailRound=Number(/^round-(\d+)$/.exec(tab)?.[1]);
    if(detailRound>=1&&detailRound<=(season.group.rounds?.length||7)){
        const war=season.wars.find(w=>w.ours&&w.round===detailRound);
        if(war){location.hash=cwlRoundHref(season.season,detailRound,war);return;}
        if(season.state==='ended'){
            root.innerHTML=cwlNav('standings',season.season)+("<section class=\"card\"><h2>"+uiText("Runde")+" ")+detailRound+("</h2><p>"+uiText("Rundendaten fehlen.")+"</p></section>");
            return;
        }
        return renderFutureRound(root,season,detailRound);
    }
    const ourWars = season.wars.filter(w => w.ours).sort((a, b) => a.round - b.round);
    const table = cwlStandings(season);
    const rank = table.findIndex(r => r.tag === ourTag) + 1;
    const live = ourWars.filter(w => ['preparation', 'inWar'].includes(warPhase(w))).sort((a,b)=>Number(warPhase(a)==='preparation')-Number(warPhase(b)==='preparation'));
    const scheduledOpponent=round=>{
        const m=season.group.schedule?.find(m=>m.round===round&&[m.clanTag,m.opponentTag].includes(ourTag));
        return m&&season.group.clans.find(c=>c.tag===(m.clanTag===ourTag?m.opponentTag:m.clanTag));
    };

    
    const stateLabel = { preparation: tr("Preparation"), inWar: tr("In progress"), ended: tr("Finished") }[season.state] || season.state;
    const go = (s, t) => { location.hash = `#/cwl/${s}${t && t !== 'standings' ? `/${t}` : ''}`; };

    root.innerHTML = `
        <div class="page-head">
            <div><h1 class="page-title">${tr("Clan War League")}</h1>
            <p class="page-sub">${fmtSeason(season.season)} · ${esc(stateLabel)}${rank ? tr(" · {0} of {1}", ordinal(rank), table.length) : ''}</p>${season.group.warLeague?.name?`<div class="page-sub league-context">${tr("Season league")}: ${leagueTransition(season.group.warLeague,season.group.resultLeague)}</div>`:''}</div>
            <div class="controls">
                ${select('season', tr("Season"), seasons.map(s => ({ value: s.season, label: fmtSeason(s.season) })), season.season, { hideLabel: true })}
                ${exportButtons()}
            </div>
        </div>
        <div class="stack">
            ${cwlNav(tab,season.season)}
            <div id="cwlBody"></div>
        </div>`;

    bindSelect(root, 'season', v => go(v, tab));
    const body = root.querySelector('#cwlBody');
    let exporters, forecastWorker, forecast;

    if (tab === 'scorecard') {
        body.innerHTML = `<div class="stack"><div id="cwlBonusDashboard" class="stack"></div><details class="card disclosure cwl-member-details" aria-labelledby="sc-h"><summary id="sc-h">${uiText("Mitgliederwertung im Detail")}</summary><div class="card-head"><div><h2 class="card-title">${tr("Member scorecard")}</h2>
            <p class="card-sub">${tr("Every attack per round, scored with the rules below. Sort any column; export to Excel to keep tweaking the scoring.")}</p></div></div>
            <div class="stack">${scorecardHtml()}</div></details></div>`;
        exporters = mountScorecard(body, season, { summaryFirst: true, bonusRoot: body.querySelector("#cwlBonusDashboard"), clanTag: ourTag, admin: !!store.session?.shared });
    } else {
        const completed=ourWars.filter(w=>warPhase(w)==='ended');
        const played=ourWars.filter(w=>['ended','inWar'].includes(warPhase(w)));
        const used=played.reduce((n,w)=>n+(w.clan.attacks||0),0),possible=played.reduce((n,w)=>n+w.teamSize,0);
        const total=season.group.rounds?.length||7;
        const remembered=viewState("cwl-round:"+season.season,()=>({round:null}));
        let selectedRound=Number.isInteger(remembered.round)&&remembered.round>=1&&remembered.round<=total?remembered.round:live[0]?.round??completed.at(-1)?.round??1;
        const personal=store.session?.role!=='guest'&&store.session?.tag?.startsWith('#');
        const roundNav=()=>`<div class="seg submenu cwl-round-tabs overview-round-tabs" role="group" aria-label="${uiText("Rundenauswahl")}">${Array.from({length:total},(_,i)=>{const round=i+1,w=ourWars.find(w=>w.round===round),opponent=resolveCwlRound({season,clan:store.clan,round,published:store.warPlans?.cwlPublished?.[season.season.slice(0,7)]?.published,forecast}).opponent,phase=w?warPhase(w):'future',tone=phase==='ended'?warResult(w):phase==='inWar'?'live':phase==='preparation'?'prep':'';return `<button type="button" data-overview-round="${round}" aria-pressed="${round===selectedRound}" class="round-${tone}"><strong>R${round}</strong>${opponent?.badgeUrls?.small?`<img class="cwl-round-clan-badge" src="${esc(assetUrl(opponent.badgeUrls.small))}" alt="">`:'<span class="round-unknown">?</span>'}<small>${phase==='ended'?({win:uiText("Sieg"),loss:uiText("Niederlage"),draw:uiText("Remis")}[tone]):phase==='inWar'?uiText("Kampftag"):phase==='preparation'?uiText("Vorbereitung"):phase==='unconfirmed'?uiText("Unbestätigt"):season.state==='ended'?uiText("Nicht erfasst"):uiText("Planung")}</small></button>`;}).join('')}</div>`;
        const drawRound=()=>{
            const w=ourWars.find(w=>w.round===selectedRound);
            const panel=body.querySelector('#cwlSelectedRound');
            if(!panel)return;
            const published=store.warPlans?.cwlPublished?.[season.season.slice(0,7)]?.published;
            const data=resolveCwlRound({season,clan:store.clan,round:selectedRound,published,forecast});
            const opponent=data.opponent, f=forecast?.rounds?.find(r=>r.round===selectedRound);
            if(season.state==='ended'){
                const actual=w?.clan?.members;
                const own=personal&&actual?.find(m=>m.tag===store.session.tag);
                const status=own?(own.attacks?.length?uiText("Erledigt"):uiText("Kein Angriff erfasst")):actual?.length===w?.teamSize&&actual?.length?uiText("Nicht aufgestellt"):uiText("Aufstellung nicht erfasst");
                const archivePlan=store.session?.shared&&published?.lineups?.[selectedRound];
                const players=new Map((season.group.clans||[]).flatMap(c=>(c.members||[]).map(m=>[m.tag,m])));
                const cards=w?memberCwlComparison({season,clan:store.clan,war:w,opponent:data.opponent,lineup:data.lineup,roster:data.roster,round:selectedRound,tag:personal?store.session.tag:null,tactic:data.tactic,roundData:data,withPersonal:true,compactPersonal:true}):null;
                panel.innerHTML=(w?warHero(w,{overview:true,roundDashboard:true,roundData:data,title:(uiText("Runde")+" ")+selectedRound,link:false})+'<a class="btn" href="'+cwlRoundHref(season.season,selectedRound,w)+("\">"+uiText("Rundenergebnis und Angriffe")+"</a>"):("<section class=\"card\"><h2>"+uiText("Runde")+" ")+selectedRound+("</h2><p>"+uiText("Rundendaten fehlen.")+"</p></section>"))+
                    (personal?dashboardPersonalMatchupHtml({status,selected:!!own,content:cards?.personal,empty:status}):'')+(cards?("<details class=\"card dashboard-war-details\"><summary>"+uiText("Aufstellungen &amp; Angriffsergebnisse")+"</summary>")+cards.comparison+'</details>':'')+
                    (archivePlan?("<details class=\"card dashboard-war-details\"><summary>"+uiText("Damaliger Rundenplan")+"</summary><p class=\"note\">"+uiText("Archivierte Freigabe · keine tatsächlichen Angriffe.")+"</p><div class=\"dashboard-detail-matchups\">")+archivePlan.map(t=>{const target=published.tactics?.[selectedRound]?.targets?.[t],a=actual?.find(m=>m.tag===t)||players.get(t)||{tag:t},b=w?.opponent?.members?.find(m=>m.tag===target)||players.get(target)||(target?{tag:target}:null);return warMatchupRow({own:warPlayerCell(a,a.mapPosition),enemy:warPlayerCell(b,b?.mapPosition,{enemy:true,empty:uiText("Kein Ziel zugeordnet")}),center:("<span class=\"note\">"+uiText("Damaliges Ziel")+"</span>")});}).join('')+'</div></details>':'');
                fillPredictions(panel);return;
            }
            const roster=new Map([...(store.clan.memberList||[]),...(season.group.clans.find(c=>c.tag===ourTag)?.members||[])].map(m=>[m.tag,m]));
            const lineup=data.lineup;
            const comparison=personal?'':memberCwlComparison({season,clan:store.clan,war:w,opponent,lineup,roster,round:selectedRound,tag:null,tactic:data.tactic,roundData:data});
            panel.innerHTML=`${w?warHero(w,{overview:true,roundDashboard:true,roundData:data,forecast:forecast===undefined?undefined:f??null,title:(uiText("Runde")+" ")+selectedRound,link:false}):futureCwlHero({round:selectedRound,clan:store.clan,opponent,teamSize:data.size,season:season.season,ownRoster:data.own,enemyRoster:data.enemy,roundData:data,forecast:forecast===undefined?undefined:f??null})}<a class="btn" href="${cwlRoundHref(season.season,selectedRound,w)}">${uiText("Rundendetails")}</a>${w&&store.session?.shared===true&&['preparation','inWar'].includes(warPhase(w))?taskCard(warTasks(w),{title:'War tasks',metric:'Open attacks',unit:'attacks',admin:true,link:'#/cwl/planner/'+encodeURIComponent(season.season),label:'CWL lineup planner'}):''}${comparison?`<details class="card dashboard-war-details" open><summary>${uiText("Aufstellungen &amp; Angriffschancen")}</summary>${comparison}</details>`:''}`;
            if(store.session?.shared && !personal){
                const summary=document.createElement('p');
                summary.className='note';
                summary.textContent=(uiText('Aufstellung:')+' ')+({actual:uiText("Spielaufstellung"),released:uiText("vorläufig freigegeben"),forecast:uiText("Prognose"),partial:uiText("teilweise erfasst"),unknown:uiText("offen")}[data.ownSource])+(" "+uiText("· Angriffsplan:")+" ")+(data.tactic?(data.confirmed?uiText("bestätigt"):uiText("vorläufig freigegeben")):uiText("offen"));
                panel.prepend(summary);
            }
            fillPredictions(panel);
        };
        body.innerHTML = `<div class="stack cwl-overview-layout">
            ${season.group.previewReplay?("<p class=\"note\">"+uiText("Testsimulation · Kampftag 3 · historische Saison")+"</p>"):''}
            <div class="cwl-overview-kpis">${kpi(uiText("Platzierung"),rank?ordinal(rank)+' / '+table.length:'—')}${kpi(uiText("Liga-Sterne"),num(table[rank-1]?.stars||0))}${kpi(uiText("Angriffsquote"),possible?Math.round(used/possible*100)+'%':'—',used+' / '+possible)}${kpi(uiText("Abgeschlossene Runden"),completed.length+' / '+total)}</div>
            <section class="card overview-round-selector"><h2 class="card-title">${uiText("Rundenübersicht")}</h2><div id="cwlRoundNav">${roundNav()}</div></section>
            <div class="stack" id="cwlSelectedRound"></div>
            ${personal&&season.state!=='ended'?'<div id="memberCwlLineup"></div>':''}
            <section class="card" aria-labelledby="st-h"><div class="card-head"><div><h2 class="card-title" id="st-h">${tr("Group standings")}</h2><p class="card-sub">${tr("Stars include the +10 bonus for each war won; ties break on total destruction.")}</p></div></div><div id="standings"></div></section>
            ${season.state!=='ended'?(("<section class=\"card\"><h2 class=\"card-title\">"+uiText("Saisonprognose")+"</h2><p class=\"note\">"+uiText("Grundlage: tatsächliche bzw. freigegebene Aufstellungen; ohne Freigabe geschätzter Kader.")+"</p><div id=\"cwlSeasonForecast\" class=\"note\">")+uiText("Prognose wird berechnet …")+"</div></section>"):''}
        </div>`;
        const columns = [
            { key: 'rank', label: '#', num: true, value: r => r.rank, sortable: false },
            { key: 'name', label: 'Clan', value: r => r.name, render: r => `<a class="cell-player scout-clan-link" href="${clanHref(r.tag,season.season)}"><img src="${esc(assetUrl(r.badgeUrls?.small))}" alt=""><span class="${r.tag === ourTag ? 'strong' : ''}" title="${esc(r.name)}">${esc(r.name)}</span></a>` },
            { key: 'level', label: 'Level', num: true, value: r => r.clanLevel },
            { key: 'wld', label: tr("W-L-D"), num: true, value: r => r.win, render: r => `${r.win}-${r.loss}-${r.draw}`, exportValue: r => `${r.win}-${r.loss}-${r.draw}` },
            { key: 'stars', label: tr("Stars"), num: true, value: r => r.stars, render: r => `<b>${r.stars}</b>` },
            { key: 'dest', label: tr("Destruction"), num: true, value: r => Math.round(r.destruction), render: r => `${Math.round(r.destruction).toLocaleString()}%` }
        ];
        const rows = table.map((r, i) => ({ ...r, rank: i + 1 }));
        mountTable(body.querySelector('#standings'), { columns, rows, rowClass: r => r.tag === ourTag ? 'highlight' : '', caption: tr("Group standings") });
        const header = [tr("Rank"), 'Clan', 'Level', tr("Wins"), tr("Losses"), tr("Draws"), tr("Stars"), tr("Destruction %")];
        const data = () => rows.map(r => [r.rank, r.name, r.clanLevel, r.win, r.loss, r.draw, r.stars, Math.round(r.destruction)]);
        const roundsHeader = [tr("Round"), tr("Opponent"), tr("Our stars"), tr("Their stars"), tr("Our destruction %"), tr("Their destruction %"), tr("Attacks used"), 'Status',tr('CWL forecast')+' · '+tr('Our stars'),tr('CWL forecast')+' · '+tr('Their stars'),tr('CWL forecast')+' · '+tr('Win')];
        const roundsData = () => Array.from({length:season.group.rounds?.length||7},(_,i)=>{
            const w=ourWars.find(w=>w.round===i+1),f=forecast?.rounds?.find(r=>r.round===i+1);
            const m=season.group.schedule?.find(m=>m.round===i+1&&[m.clanTag,m.opponentTag].includes(ourTag));
            const opponent=season.group.clans.find(c=>c.tag===(m?.clanTag===ourTag?m?.opponentTag:m?.clanTag));
            return [i+1,w?.opponent.name||opponent?.name||'',w?.clan.stars??'',w?.opponent.stars??'',w?.clan.destructionPercentage??'',w?.opponent.destructionPercentage??'',w?.clan.attacks??'',w?warPhase(w):tr('Not started'),f?.available&&!f.observed?f.us.mean:'',f?.available&&!f.observed?f.them.mean:'',f?.available&&!f.observed?chance(f.pWin):''];
        });
        exporters = {
            xlsx: () => exportExcel(tr("CWL standings {0}", season.season), [{ name: tr("Standings"), header, body: data() }, { name: tr("Our rounds"), header: roundsHeader, body: roundsData() }]),
            pdf: () => exportPdf(tr("CWL standings {0}", season.season), fmtSeason(season.season), [{ title: tr("Group standings"), header, body: data() }, { title: tr("Our rounds"), header: roundsHeader, body: roundsData() }])
        };
        const memberLineup=body.querySelector('#memberCwlLineup');const updateMemberForecast=memberLineup?mountMemberCwl(memberLineup,season,store.clan,store.session):null;
        updateMemberForecast?.selectRound(selectedRound);drawRound();bindCwlOpponentProfiles(body.querySelector('#cwlSelectedRound'),season);
        body.querySelector('#cwlRoundNav').addEventListener('click',e=>{const b=e.target.closest('[data-overview-round]');if(!b)return;selectedRound=Number(b.dataset.overviewRound);remembered.round=selectedRound;body.querySelector('#cwlRoundNav').innerHTML=roundNav();body.querySelector('[data-overview-round="'+selectedRound+'"]')?.focus();updateMemberForecast?.selectRound(selectedRound);drawRound();});
        if(season.state!=='ended'){
            const renderForecast=sim=>{
                forecast=sim??{};
                const nav=body.querySelector("#cwlRoundNav");if(nav)nav.innerHTML=roundNav();
                drawRound();
                updateMemberForecast?.(sim??null);
                const forecastBox=body.querySelector('#cwlSeasonForecast');
                const own=sim?.standings?.find(r=>r.tag===ourTag);
                if(forecastBox)forecastBox.innerHTML=own?`<div class="cwl-overview-kpis">${kpi(uiText("Erwarteter Platz"),num(own.rank.mean,1))}${kpi(uiText("Erwartete Liga-Sterne"),num(own.stars.mean,1))}</div>${rankDistributionHtml(own.rankProbabilities,sim.observedMatches===sim.possibleMatches)}`:uiText("Keine belastbare Saisonprognose verfügbar.");
                for(const box of body.querySelectorAll('[data-cwl-forecast]')){
                    const round=sim?.rounds?.find(r=>r.round===Number(box.dataset.cwlForecast));
                    box.innerHTML=cwlRoundForecastBar(round);
                }
            };
            try{
                forecastWorker=new Worker(new URL('../cwl-simulation-worker.js',import.meta.url),{type:'module'});
                forecastWorker.onmessage=({data})=>{renderForecast(data.result);forecastWorker.terminate();};
                forecastWorker.onerror=()=>{renderForecast(null);forecastWorker.terminate();};
                forecastWorker.postMessage({overview:true,published:store.warPlans?.cwlPublished?.[season.season.slice(0,7)]?.published,season,clan:store.clan,historyWars:[...store.wars,...store.cwl.flatMap(s=>s.wars||[])],archiveWars:store.archiveWars,matchupProfiles:store.matchupProfiles});
            }catch{renderForecast(null);}
        }
    }
    bindExports(root, exporters);
    const stopCountdowns=startCountdowns(root);
    return ()=>{forecastWorker?.terminate();stopCountdowns?.();};
}
