import {departedWarMembers} from '../war-availability.js';
import {store} from '../store.js';
import {assetUrl,esc,warPhase,warResult,num} from '../util.js';
import {forecastOpponent,memberTh,seasonRoster} from '../cwl-planner.js';
import {dashboardWarDetailsHtml,warHero,futureCwlHero,futureCwlProbabilityHtml,fillPredictions} from './warParts.js';
import {clanHref} from '../scouting.js';
import {mountTownHallSummary,townHallStats} from './townHallSummary.js';

import {memberCwlHtml,bindCwlOpponentProfiles} from './memberCwl.js';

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
    let selected=initialDashboardRound(rounds),cleanup=()=>{},worker,alive=true,forecast=season.state==='ended'?{}:undefined;
    const published=store.warPlans?.cwlPublished?.[season.season.slice(0,7)]?.published;
    root.innerHTML='<section class="card overview-round-selector"><h2 class="card-title">CWL · Rundenübersicht</h2><div data-dashboard-round-nav></div></section><div class="stack" data-dashboard-round-body></div>';
    const nav=root.querySelector('[data-dashboard-round-nav]'),body=root.querySelector('[data-dashboard-round-body]');
    const opponentFor=r=>r.opponent|| (forecast?.rounds?.find(x=>x.round===r.round)?.opponents?.length===1?season.group.clans.find(c=>c.tag===forecast.rounds.find(x=>x.round===r.round).opponents[0].tag):null);
    const drawNav=()=>{nav.innerHTML='<div class="seg submenu cwl-round-tabs overview-round-tabs" role="group" aria-label="CWL-Rundenauswahl">'+rounds.map(r=>{
        const opponent=opponentFor(r);
        const tone=r.phase==='ended'?warResult(r.war):r.phase==='inWar'?'live':r.phase==='preparation'?'prep':'';
        return `<button type="button" class="round-${tone}" data-dashboard-round="${r.round}" aria-pressed="${selected===r.round}"><strong>R${r.round}</strong>${opponent?.badgeUrls?.small?`<img class="cwl-round-clan-badge" src="${esc(assetUrl(opponent.badgeUrls.small))}" alt="">`:'<span class="round-unknown">?</span>'}<small>${r.phase==='ended'?({win:'Sieg',loss:'Niederlage',draw:'Remis'}[tone]):r.phase==='inWar'?'Kampftag':r.phase==='preparation'?'Vorbereitung':r.phase==='unconfirmed'?'Unbestätigt':'Planung'}</small></button>`;
    }).join('')+'</div>';};
    const draw=()=>{
        cleanup();
        const r=rounds.find(x=>x.round===selected);if(!r)return;
        const f=forecast?.rounds?.find(x=>x.round===selected);
        const opponent=opponentFor(r);
        const actual=r.war?.teamSize&&r.war?.opponent?.members?.length===r.war.teamSize?r.war.opponent.members:null;
        const estimated=!actual?.length&&opponent&&size?forecastOpponent(opponent,season.wars,size,selected).map(m=>({...m,townHallLevel:memberTh(m)})):[];
        const roster=actual?.length?actual:estimated;const stats=townHallStats(roster||[]);
        const registered=seasonRoster(clan,season);
        const ownRoster=forecast?.dashboardLineups?.[selected]||registered.filter(m=>published?.lineups?.[selected]?.includes(m.tag)).map(m=>({...m,townHallLevel:m.th}));
        const personalHtml=personal&&(!r.war||!['preparation','inWar'].includes(r.phase))?memberCwlHtml(season,clan,store.session,published,forecast??null,selected):'';
        const departed=store.session?.shared&&r.war?departedWarMembers(r.war,clan,now):null;
        body.innerHTML=personalHtml+(r.war?warHero(r.war,{overview:true,combatDetail:true,title:'Runde '+selected,link:false}):futureCwlHero({round:selected,clan,opponent,teamSize:size,season:season.season,ownRoster,enemyRoster:roster,forecast:f}))+
            (r.war?dashboardWarDetailsHtml(r.war):dashboardWarDetailsHtml({clan:{...clan,members:ownRoster},opponent:{...opponent,name:opponent?.name||'Gegner offen',members:roster}},{projected:true}))+(departed?.size?'<section class="card"><strong class="down">Kriegsteilnehmer haben den Clan verlassen</strong><p class="note">'+r.war.clan.members.filter(m=>departed.has(m.tag)).map(m=>esc(m.name)).join(', ')+'</p></section>':'')+
            (opponent?'<section class="card dashboard-opponent-roster"><div class="card-head"><div><h2 class="card-title">Gegnerkader · '+esc(opponent.name)+'</h2><p class="card-sub">'+(actual?.length?'Spielaufstellung':estimated.length?'Voraussichtliche Aufstellung':'Keine Aufstellung verfügbar')+(stats.average!=null?' · Ø RH '+num(stats.average,1)+' · '+stats.total+' Spieler':'')+'</p></div><a class="btn" href="'+esc(clanHref(opponent.tag,r.war?.id||season.season))+'">Clanprofil</a></div><div data-round-enemy></div></section>':'<section class="card dashboard-opponent-roster"><div class="card-head"><h2 class="card-title">Gegnerkader</h2></div><p class="note">Gegnerclan noch nicht bekannt.</p></section>');
        if(!r.war){const slot=body.querySelector('[data-cwl-hero-prob]');if(slot)slot.innerHTML=forecast?futureCwlProbabilityHtml(f):'Prognose wird berechnet …';const score=body.querySelector('[data-cwl-hero-score]');if(score&&f?.available)score.textContent=num(f.us.mean,1)+' – '+num(f.them.mean,1);}
        if(opponent&&roster?.length)cleanup=mountTownHallSummary(body.querySelector('[data-round-enemy]'),{clan:opponent,roster,href:clanHref(opponent.tag,r.war?.id||season.season),dashboard:true});
        fillPredictions(body);
    };
    bindCwlOpponentProfiles(body,season);
    nav.addEventListener('click',e=>{const b=e.target.closest('[data-dashboard-round]');if(!b)return;selected=Number(b.dataset.dashboardRound);drawNav();draw();nav.querySelector('[data-dashboard-round="'+selected+'"]')?.focus({preventScroll:true});});
    drawNav();draw();
    if(season.state!=='ended')try{worker=new Worker(new URL('../cwl-simulation-worker.js',import.meta.url),{type:'module'});worker.onmessage=({data})=>{if(alive){forecast=data.result||{};drawNav();draw();}worker.terminate();};worker.onerror=()=>{if(alive){forecast={};draw();}worker.terminate();};worker.postMessage({overview:true,published,season,clan,historyWars:[...store.wars,...store.cwl.flatMap(s=>s.wars||[])],archiveWars:store.archiveWars,matchupProfiles:store.matchupProfiles});}catch{forecast={};draw();}
    else if(!rounds.find(r=>r.round===selected)?.war){forecast={};draw();}
    return ()=>{alive=false;cleanup();worker?.terminate();};
}
