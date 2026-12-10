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
import { seg, bindToggle, select, bindSelect, exportButtons, noDataMessage, mountTable } from '../ui.js';
import { cwlStandings, warHistory } from '../stats.js';
import { bindExports, exportExcel, exportPdf } from '../export.js';
import { warHero, futureCwlHero, futureCwlProbabilityHtml, phaseBadge, resultBadge, fillPredictions, startCountdowns } from './warParts.js';
import {renderPlanner} from './cwlPlanner.js';
import { scorecardHtml, mountScorecard } from './cwlScorecard.js';

function leagueTransition(from,to){
    return to?`<div class="cwl-league-transition">${leagueDisplay(from,'cwl',36)}<span aria-label="${tr('Promotion')}">→</span>${leagueDisplay(to,'cwl',36)}</div>`:leagueDisplay(from,'cwl',40);
}

function ordinal(n) {
    if (language === 'de') return n + '.';
    const s = ['th', 'st', 'nd', 'rd'], v = n % 100;
    return n + (s[(v - 20) % 10] || s[v] || s[0]);
}

export function render(root, { season: seasonParam, tab = 'standings' }) {
    if(seasonParam==='planner'){if(store.session?.shared!==true){root.innerHTML='<p class="note">'+tr('Forbidden')+'</p>';return;}return renderPlanner(root,tab==='standings'?undefined:tab);}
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
                const from=confirmed?.warLeague||s.group.warLeague,to=confirmed?.resultLeague||s.group.resultLeague;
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
    const ourWars = season.wars.filter(w => w.ours).sort((a, b) => a.round - b.round);
    const table = cwlStandings(season);
    const rank = table.findIndex(r => r.tag === ourTag) + 1;
    const live = ourWars.filter(w => ['preparation', 'inWar'].includes(warPhase(w)));
    const scheduledOpponent=round=>{
        const m=season.group.schedule?.find(m=>m.round===round&&[m.clanTag,m.opponentTag].includes(ourTag));
        return m&&season.group.clans.find(c=>c.tag===(m.clanTag===ourTag?m.opponentTag:m.clanTag));
    };
    const future=season.state==='ended'?[]:Array.from({length:season.group.rounds?.length||7},(_,i)=>i+1).filter(r=>!ourWars.some(w=>w.round===r));
    const teamSize=ourWars.find(w=>[15,30].includes(w.teamSize))?.teamSize;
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
        body.innerHTML = `<section class="card" aria-labelledby="sc-h"><div class="card-head"><div><h2 class="card-title" id="sc-h">${tr("Member scorecard")}</h2>
            <p class="card-sub">${tr("Every attack per round, scored with the rules below. Sort any column; export to Excel to keep tweaking the scoring.")}</p></div></div>
            <div class="stack">${scorecardHtml()}</div></section>`;
        exporters = mountScorecard(body, season, { summaryFirst: true });
    } else {
        body.innerHTML = `
            ${!store.session?.shared&&store.session?.tag?.startsWith('#')?'<div id="memberCwlLineup"></div>':''}
            ${live.length||future.length ? `<div class="stack">${live.map(w => taskCard(warTasks(w),{title:'War tasks',metric:'Open attacks',unit:'attacks',admin:store.session?.shared===true,link:store.session?.shared===true?'#/cwl/planner/'+encodeURIComponent(season.season):null,label:'CWL lineup planner'})+warHero(w, { title: tr("Round {0}", w.round) })).join('')}${future.map(round=>futureCwlHero({round,clan:store.clan,opponent:scheduledOpponent(round),teamSize,season:season.season})).join('')}</div>` : ''}
            <div class="grid-3" style="margin-top:${(live.length||future.length) ? '16px' : '0'}">
                <section class="card span-2" aria-labelledby="st-h"><div class="card-head"><div><h2 class="card-title" id="st-h">${tr("Group standings")}</h2>
                    <p class="card-sub">${tr("Stars include the +10 bonus for each war won; ties break on total destruction.")}</p></div></div><div id="standings"></div></section>
                <section class="card" aria-labelledby="rd-h"><div class="card-head"><div><h2 class="card-title" id="rd-h">${tr("Our rounds")}</h2>${season.state!=='ended'?'<p class="card-sub">'+tr('Forecast assumes the strongest estimated eligible lineup; actual lineups and results take precedence.')+'</p>':''}</div></div>
                    <div class="list">${Array.from({ length: (season.group.rounds || []).length || 7 }, (_, i) => {
                        const w = ourWars.find(x => x.round === i + 1);
                        if (!w) { const scheduled=season.group.schedule?.find(m=>m.round===i+1&&[m.clanTag,m.opponentTag].includes(ourTag)); const opponent=scheduled&&season.group.clans.find(c=>c.tag===(scheduled.clanTag===ourTag?scheduled.opponentTag:scheduled.clanTag)); return `<div class="war-row cwl-overview-round"><span class="badge">R${i + 1}</span><div class="li-main"><p class="li-title">${opponent?`<a href="${clanHref(opponent.tag,season.season)}">${esc(opponent.name)}</a>`:tr('Opponent not yet known')}</p><p class="li-sub">${tr("Not started")}</p></div><div class="cwl-overview-forecast" ${season.state!=='ended'?'data-cwl-forecast="'+(i+1)+'"':''}>${season.state!=='ended'?tr('Calculating CWL simulation…'):'—'}</div></div>`; }
                        const phase = warPhase(w);
                        // CWL's public war log can contain an anonymous season result.
                        // The individual round is authoritative, just like league standings.
                        const res = phase === 'ended' ? warResult(w) : null;
                        return `<a class="war-row cwl-overview-round" href="#/wars/${encodeURIComponent(w.id)}">
                            <span class="badge">R${w.round}</span>
                            <div class="li-main"><p class="li-title">${esc(w.opponent.name)}</p><p class="li-sub">${fmtDay(parseCoc(w.startTime))} · ${tr("{0}/{1} attacks used", w.clan.attacks || 0, w.teamSize)}</p></div>
                            <div class="result-col"><p class="war-score">${w.clan.stars} – ${w.opponent.stars}</p><div style="margin-top:2px">${res ? resultBadge(res) : phaseBadge(phase)}</div></div>${phase!=='ended'&&season.state!=='ended'?`<div class="cwl-overview-forecast" data-cwl-forecast="${w.round}">${tr('Calculating CWL simulation…')}</div>`:''}</a>`;
                    }).join('')}</div></section>
            </div>
`;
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
                for(const box of body.querySelectorAll('[data-cwl-hero-score]')){
                    const round=sim?.rounds?.find(r=>r.round===Number(box.dataset.cwlHeroScore));
                    box.textContent=round?.available?num(round.us.mean,1)+' – '+num(round.them.mean,1):'— – —';
                }
                for(const box of body.querySelectorAll('[data-cwl-hero-dest]')){
                    const round=sim?.rounds?.find(r=>r.round===Number(box.dataset.cwlHeroDest));
                    box.textContent=round?.available?num(round.us.dest,1)+'% · '+num(round.them.dest,1)+'%':'—';
                }
                for(const box of body.querySelectorAll('[data-cwl-hero-prob]')){
                    const round=sim?.rounds?.find(r=>r.round===Number(box.dataset.cwlHeroProb));
                    box.innerHTML=futureCwlProbabilityHtml(round);
                }
                for(const box of body.querySelectorAll('[data-cwl-forecast]')){
                    const round=sim?.rounds?.find(r=>r.round===Number(box.dataset.cwlForecast));
                    box.innerHTML=round?.available?`<p class="note">${tr('CWL forecast')} · <b>${num(round.us.mean,1)} – ${num(round.them.mean,1)} ★</b> · ${esc(chance(round.pWin))} ${tr('Win')}</p>`:`<p class="note">${tr('Forecast unavailable')}</p>`;
                }
            };
            try{
                forecastWorker=new Worker(new URL('../cwl-simulation-worker.js',import.meta.url),{type:'module'});
                forecastWorker.onmessage=({data})=>{renderForecast(data.result);forecastWorker.terminate();};
                forecastWorker.onerror=()=>{renderForecast(null);forecastWorker.terminate();};
                forecastWorker.postMessage({overview:true,season,clan:store.clan,historyWars:[...store.wars,...store.cwl.flatMap(s=>s.wars||[])],archiveWars:store.archiveWars,matchupProfiles:store.matchupProfiles});
            }catch{renderForecast(null);}
        }
    }
    bindExports(root, exporters);
    const stopCountdowns=startCountdowns(root);
    return ()=>{forecastWorker?.terminate();stopCountdowns?.();};
}
