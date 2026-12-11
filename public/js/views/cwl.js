import {matchupRow} from './war.js';
import {roundSimulationHtml,rankDistributionHtml} from './cwlSimulation.js';
import {mountMemberCwl} from './memberCwl.js';
import {confirmedCwlHistory,confirmedCwlSeason} from '../cwl-confirmed-history.js';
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
import { warHero, resultBadge, fillPredictions, startCountdowns, probBar, probLegend } from './warParts.js';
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
    const label=language==='de'?'Erzielte Sterne':'Stars scored';
    return `<p class="note">${label}</p><div class="prob-bar" role="img" aria-label="${esc(label)}: ${ours} – ${theirs}">${total?`<span class="w" style="width:${100*ours/total}%"></span><span class="l" style="width:${100*theirs/total}%"></span>`:'<span class="d" style="width:100%"></span>'}</div><div class="prob-legend"><span><i style="background:var(--chart-good)"></i>${language==='de'?'Wir':'Us'} <b>${ours} ★</b></span><span><i style="background:var(--chart-bad)"></i>${tr('Opponent')} <b>${theirs} ★</b></span></div>`;
}

export function cwlRoundHref(season,round,war){
    return war?'#/wars/'+encodeURIComponent(war.id):'#/cwl/'+encodeURIComponent(season)+'/round-'+round;
}
export function futureMatchupCards(comparison,matchupOdds={}){
    if(!comparison?.rows?.length)return '<p class="note">Keine belastbaren Aufstellungsdaten verfügbar.</p>';
    const normalize=(m,position)=>m?{...m,townhallLevel:m.th??m.townhallLevel??m.townHallLevel,mapPosition:position}:null;
    const odds=(tag,th,targetTh,target)=>matchupOdds[tag+'|'+target];
    return (comparison.strategy?'<p class="note">Vorläufig freigegeben · '+({mirror:'Spiegelangriff',max:'Maximale Sterneausbeute',manual:'Manuelle Zielzuweisung',free:'Freie Zielwahl'}[comparison.strategy]||'')+'</p>':'')+comparison.rows.map(r=>matchupRow(normalize(r.ours,r.position),normalize(r.enemy,r.enemy?.mapPosition??r.position),odds,{phase:'preparation',position:r.position,estimated:true})).join('');
}
function renderFutureRound(root,season,round){
    const base='#/cwl/'+encodeURIComponent(season.season),ownTag=store.clan.tag;
    const match=season.group.schedule?.find(m=>m.round===round&&[m.clanTag,m.opponentTag].includes(ownTag));
    const opponent=season.group.clans.find(c=>c.tag===(match?.clanTag===ownTag?match?.opponentTag:match?.clanTag));
    root.innerHTML=`<a class="back-link" href="${base}">← ${tr('Standings & rounds')}</a><div class="page-head"><div><h1 class="page-title">${tr('Round {0}',round)} · ${esc(opponent?.name||tr('Opponent not yet known'))}</h1><p class="page-sub">${fmtSeason(season.season)} · ${tr('Not started')}</p></div></div><div class="stack cwl-overview-layout">${cwlNav('standings',season.season)}<section class="card"><div class="card-head"><div><h2 class="card-title">${tr('CWL forecast')}</h2><p class="card-sub">Geschätzte Aufstellungen – noch keine bestätigten Angriffe oder Ergebnisse.</p></div>${opponent?`<a class="btn" href="${clanHref(opponent.tag,season.season)}">${tr('Open clan profile')}</a>`:''}</div><div id="futureRoundForecast" class="stack"><p class="note">${tr('Calculating CWL simulation…')}</p></div></section><section class="card"><div class="card-head"><div><h2 class="card-title">Voraussichtlicher Basisvergleich</h2><p class="card-sub">Voraussichtliche Aufstellungsplätze und beidseitige Angriffschancen. Keine verbindliche Aufstellung oder Zuweisung.</p></div></div><div id="futureRoundLineup" class="stack"><p class="note">${tr('Loading…')}</p></div></section></div>`;
    let worker;
    const show=result=>{
        root.querySelector('#futureRoundForecast').innerHTML=result?roundSimulationHtml(result,round,season.group.clans):`<p class="note">${tr('Forecast unavailable')}</p>`;
        const detail=result?.detail;
        const target=root.querySelector('#futureRoundLineup');
        if(!detail){target.innerHTML='<p class="note">Keine belastbaren Aufstellungsdaten verfügbar.</p>';return;}
        target.innerHTML=futureMatchupCards(detail.comparison,result.matchupOdds);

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
        const history=confirmedCwlHistory(store.clan.tag);
        const entries=[...seasons,...history.filter(h=>!seasons.some(s=>String(s.season).slice(0,7)===h.season)).map(h=>({season:h.season,confirmedOnly:true,group:h}))].sort((a,b)=>b.season.localeCompare(a.season));
        root.innerHTML=`<div class="page-head"><div><h1 class="page-title">${tr('Season history')}</h1><p class="page-sub">${tr('CWL results by season')}</p></div></div>${cwlNav('history',seasons[0]?.season)}
            <div class="cwl-history-grid">${entries.map(s=>{
                const confirmed=confirmedCwlSeason(store.clan.tag,s.season);
                const from=confirmed?.warLeague||s.group.warLeague,to=s.group.previewReplay?null:confirmed?.resultLeague||s.group.resultLeague;
                if(s.confirmedOnly)return `<section class="card cwl-history-card"><div class="cwl-history-head"><h2 class="card-title">${fmtSeason(s.season)}</h2><span class="badge win">${tr('Promotion')}</span></div>${leagueTransition(from,to)}<p class="note">${tr('League confirmed by clan leadership; detailed round data unavailable.')}</p></section>`;
                const table=cwlStandings(s),rank=table.findIndex(r=>r.tag===store.clan.tag)+1,row=table[rank-1];
                const completed=s.wars.filter(w=>w.ours&&warPhase(w)==='ended').length,total=s.group.rounds?.length||7;
                const final=s.state==='ended'&&completed===total&&s.wars.filter(w=>warPhase(w)==='ended').length===table.length*total/2;
                const rankLabel=final?tr('Final rank'):tr('Recorded rank');
                const hasResults=s.wars.some(w=>w.ours&&['ended','inWar'].includes(warPhase(w)));
                return `<a class="card cwl-history-card" href="#/cwl/${esc(s.season)}">
                    <div class="cwl-history-head"><div><h2 class="card-title">${fmtSeason(s.season)}</h2><div class="page-sub">${from?.name?leagueTransition(from,to):tr('Historical league not recorded')}</div></div><span class="badge ${to?'win':s.state==='ended'?'':'live'}">${to?tr('Promotion'):s.state==='ended'?tr('Finished'):tr('In progress')}</span></div>
                    <div class="cwl-history-metrics"><div><span class="note">${rankLabel}</span><b>${rank&&hasResults?ordinal(rank)+' / '+table.length:'—'}</b></div><div><span class="note">${tr('League stars incl. win bonus')}</span><b>${row&&hasResults?num(row.stars):'—'}</b></div><div><span class="note">${tr('W-L-D')}</span><b>${row&&hasResults?row.win+' – '+row.loss+' – '+row.draw:'—'}</b></div></div>
                    <div class="cwl-history-foot"><span class="note">${tr('Completed rounds')}: ${completed}/${total}</span><span class="note">${tr('Open season')} →</span></div>
                </a>`;
            }).join('')||`<section class="card"><p class="empty">${tr('No CWL season recorded yet')}</p></section>`}</div>
            ${logged.length?`<section class="card"><div class="card-head"><div><h2 class="card-title">${tr('Archived CWL log entries')}</h2><p class="card-sub">${tr('No complete season data for these entries.')}</p></div></div><div class="list">${logged.map(e=>`<div class="cwl-history-log"><div class="li-main"><p class="li-title">${fmtDay(parseCoc(e.endTime))}</p><p class="note">${tr('Historical league not recorded')}</p></div><b>${e.clanStars??'—'} – ${e.oppStars??'—'}</b></div>`).join('')}</div></section>`:''}`;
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
    const future=season.state==='ended'?[]:Array.from({length:season.group.rounds?.length||7},(_,i)=>i+1).filter(r=>!ourWars.some(w=>w.round===r));
    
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
        body.innerHTML = `<div class="stack"><div id="cwlBonusDashboard" class="stack"></div><details class="card disclosure cwl-member-details" aria-labelledby="sc-h"><summary id="sc-h">Mitgliederwertung im Detail</summary><div class="card-head"><div><h2 class="card-title">${tr("Member scorecard")}</h2>
            <p class="card-sub">${tr("Every attack per round, scored with the rules below. Sort any column; export to Excel to keep tweaking the scoring.")}</p></div></div>
            <div class="stack">${scorecardHtml()}</div></details></div>`;
        exporters = mountScorecard(body, season, { summaryFirst: true, bonusRoot: body.querySelector("#cwlBonusDashboard"), clanTag: ourTag, admin: !!store.session?.shared });
    } else {
        const completed=ourWars.filter(w=>warPhase(w)==='ended');
        const played=ourWars.filter(w=>['ended','inWar'].includes(warPhase(w)));
        const used=played.reduce((n,w)=>n+(w.clan.attacks||0),0),possible=played.reduce((n,w)=>n+w.teamSize,0);
        const total=season.group.rounds?.length||7;
        const roundCard=(round,w)=>{const opponent=w?.opponent||scheduledOpponent(round);return `<div class="war-row cwl-overview-round"><span class="badge">R${round}</span><div class="li-main"><p class="li-title">${opponent?`<a class="cell-player" href="${clanHref(opponent.tag,season.season)}"><img src="${esc(assetUrl(opponent.badgeUrls?.small))}" alt=""><span>${esc(opponent.name)}</span></a>`:tr('Opponent not yet known')}</p><p class="li-sub">${w?fmtDay(parseCoc(w.startTime))+' · '+tr("{0}/{1} attacks used",w.clan.attacks||0,w.teamSize):tr('Not started')}</p></div><div class="result-col">${w?`<a href="#/wars/${encodeURIComponent(w.id)}"><b>${w.clan.stars} – ${w.opponent.stars}</b><div>${resultBadge(warResult(w))}</div></a>`:'—'}</div>${!w?`<div class="cwl-overview-forecast" data-cwl-forecast="${round}">${tr('Calculating CWL simulation…')}</div>`:`<div class="cwl-overview-forecast">${cwlRoundResultBar(w)}</div>`}<div class="cwl-round-action"><a class="btn" href="${cwlRoundHref(season.season,round,w)}">${tr('Open war details')}</a></div></div>`;};
        body.innerHTML = `<div class="stack cwl-overview-layout">
            ${season.group.previewReplay?'<p class="note">Testsimulation · Kampftag 3 · historische Saison</p>':''}
            <div class="cwl-overview-kpis">${kpi('Platzierung',rank?ordinal(rank)+' / '+table.length:'—')}${kpi('Liga-Sterne',num(table[rank-1]?.stars||0))}${kpi('Angriffsquote',possible?Math.round(used/possible*100)+'%':'—',used+' / '+possible)}${kpi('Abgeschlossene Runden',completed.length+' / '+total)}</div>
            ${live.map(w=>`<div class="stack">${warHero(w,{title:warPhase(w)==='inWar'?'Kampftag '+w.round:'Vorbereitung · Runde '+w.round})}${store.session?.shared===true?taskCard(warTasks(w),{title:'War tasks',metric:'Open attacks',unit:'attacks',admin:true,link:'#/cwl/planner/'+encodeURIComponent(season.season),label:'CWL lineup planner'}):''}</div>`).join('')}
            ${!store.session?.shared&&store.session?.tag?.startsWith('#')?'<div id="memberCwlLineup"></div>':''}
            <section class="card" aria-labelledby="st-h"><div class="card-head"><div><h2 class="card-title" id="st-h">${tr("Group standings")}</h2><p class="card-sub">${tr("Stars include the +10 bonus for each war won; ties break on total destruction.")}</p></div></div><div id="standings"></div></section>
            ${season.state!=='ended'?'<section class="card"><h2 class="card-title">Saisonprognose</h2><div id="cwlSeasonForecast" class="note">Prognose wird berechnet …</div></section>':''}
            ${future.length?`<section class="card"><div class="card-head"><div><h2 class="card-title">Anstehende Runden</h2><p class="card-sub">${tr('Forecast assumes the strongest estimated eligible lineup; actual lineups and results take precedence.')}</p></div></div><div class="list">${future.map(r=>roundCard(r)).join('')}</div></section>`:''}
            ${completed.length?`<section class="card"><h2 class="card-title">Abgeschlossene Runden</h2><div class="list">${completed.map(w=>roundCard(w.round,w)).join('')}</div></section>`:''}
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
        fillPredictions(body);
        if(season.state!=='ended'){
            const renderForecast=sim=>{
                forecast=sim;
                updateMemberForecast?.(sim??null);
                const forecastBox=body.querySelector('#cwlSeasonForecast');
                const own=sim?.standings?.find(r=>r.tag===ourTag);
                if(forecastBox)forecastBox.innerHTML=own?`<div class="cwl-overview-kpis">${kpi('Erwarteter Platz',num(own.rank.mean,1))}${kpi('Erwartete Liga-Sterne',num(own.stars.mean,1))}</div>${rankDistributionHtml(own.rankProbabilities,sim.observedMatches===sim.possibleMatches)}`:'Keine belastbare Saisonprognose verfügbar.';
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
