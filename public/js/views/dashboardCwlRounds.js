import {leagueDisplay} from '../league-display.js';
import {cwlStandings} from '../stats.js';
import {absentWarMembers} from '../war-availability.js';
import {store} from '../store.js';
import {assetUrl,esc,warPhase,warResult,num,fmtSeason} from '../util.js';
import {forecastOpponent,memberTh,seasonRoster} from '../cwl-planner.js';
import {dashboardWarDetailsHtml,warHero,futureCwlHero,futureCwlProbabilityHtml,fillPredictions} from './warParts.js';
import {clanHref} from '../scouting.js';
import {mountTownHallSummary} from './townHallSummary.js';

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
    let selected=initialDashboardRound(rounds),cleanups=[],worker,alive=true,forecast=season.state==='ended'?{}:undefined;
    const published=store.warPlans?.cwlPublished?.[season.season.slice(0,7)]?.published;
    const standings=cwlStandings(season),pos=standings.findIndex(r=>r.tag===clan.tag),completed=rounds.filter(r=>r.phase==='ended'),wins=completed.filter(r=>warResult(r.war)==='win').length;
    const points=completed.reduce((sum,r)=>sum+(r.war.clan.stars??0)+(warResult(r.war)==='win'?10:0),0);
    const k=(label,value)=>'<div><span class="note">'+label+'</span><strong>'+value+'</strong></div>';
    root.innerHTML='<section class="card overview-round-selector dashboard-season-compact"><div class="card-head"><div><h2 class="card-title">CWL · '+esc(fmtSeason(season.season))+'</h2><p class="card-sub">'+leagueDisplay(clan.warLeague,'cwl',24)+(size?' · '+size+' vs. '+size:'')+'</p></div><a class="btn" href="#/cwl/'+encodeURIComponent(season.season)+'">Tabelle</a></div><div class="dashboard-season-kpis">'+k('Ligaplatz',pos<0?'—':(pos+1)+' / '+standings.length)+k('Runden',completed.length+' / '+rounds.length)+k('Siege',wins)+k('Ligasterne',completed.length?points:'—')+'</div><div data-dashboard-round-nav></div></section><div class="dashboard-round-panels" data-dashboard-round-body></div>';
    const nav=root.querySelector('[data-dashboard-round-nav]'),body=root.querySelector('[data-dashboard-round-body]');
    const opponentFor=r=>{
        if(r.opponent)return r.opponent;
        const candidate=forecast?.rounds?.find(x=>x.round===r.round)?.opponents?.[0];
        const tag=published?.tactics?.[r.round]?.opponentTag||candidate?.tag;
        return season.group.clans?.find(c=>c.tag===tag)||null;
    };
    const drawNav=()=>{nav.innerHTML='<div class="seg submenu cwl-round-tabs overview-round-tabs" role="group" aria-label="CWL-Rundenauswahl">'+rounds.map(r=>{
        const opponent=opponentFor(r);
        const tone=r.phase==='ended'?warResult(r.war):r.phase==='inWar'?'live':r.phase==='preparation'?'prep':'';
        return `<button type="button" class="round-${tone}" data-dashboard-round="${r.round}" aria-pressed="${selected===r.round}"><strong>R${r.round}</strong>${opponent?.badgeUrls?.small?`<img class="cwl-round-clan-badge" src="${esc(assetUrl(opponent.badgeUrls.small))}" alt="">`:'<span class="round-unknown">?</span>'}<small>${r.phase==='ended'?({win:'Sieg',loss:'Niederlage',draw:'Remis'}[tone]):r.phase==='inWar'?'Kampftag':r.phase==='preparation'?'Vorbereitung':r.phase==='unconfirmed'?'Unbestätigt':'Planung'}</small></button>`;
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
        const candidate=f?.opponents?.find(o=>o.tag===opponent?.tag);
        const actual=r.war?.teamSize&&r.war?.opponent?.members?.length===r.war.teamSize?r.war.opponent.members:null;
        const estimated=!actual?.length&&opponent&&size?forecastOpponent(opponent,season.wars,size,round).map(m=>({...m,townHallLevel:memberTh(m)})):[];
        const roster=actual?.length?actual:estimated;
        const registered=seasonRoster(clan,season);
        const ownRoster=(forecast?.dashboardLineups?.[round]||registered.filter(m=>published?.lineups?.[round]?.includes(m.tag)).map(m=>({...m,townHallLevel:m.th}))).slice().sort((a,b)=>memberTh(b)-memberTh(a));
        const realOwn=r.war?.clan?.members||[];
        const planned=published?.lineups?.[round];
        const lineup=r.war&&r.phase!=='preparation'&&realOwn.length===size?realOwn.map(m=>m.tag):planned?.length?planned:realOwn.length===size?realOwn.map(m=>m.tag):ownRoster.length===size?ownRoster.map(m=>m.tag):null;
        const rosterMap=new Map([...registered,...realOwn].map(m=>[m.tag,m]));
        const tactic=published?.tactics?.[round];
        const plannedPlayers=(lineup||[]).map(tag=>rosterMap.get(tag)).filter(Boolean);
        const comparison=roundComparison({fixed:!!r.war&&r.phase!=='preparation',war:r.war,scenarios:opponent?[{tag:opponent.tag,players:roster}]:[]},plannedPlayers,size||Math.max(plannedPlayers.length,roster.length));
        const selectedPersonal=personal&&lineup?.includes(personal.tag);const provisional=!(r.war&&r.phase!=='preparation'&&realOwn.length===size)&&!planned?.length;
        const match=selectedPersonal?memberCwlComparison({season,clan,war:r.war,opponent,lineup,roster:rosterMap,round:round,tag:personal.tag,tactic:tactic?.opponentTag===opponent?.tag?tactic:null,withPersonal:true,compactPersonal:true}).personal:'';
        const personalHtml=personal?`<section class="card dashboard-round-personal ${match?'has-match':'no-match'}"><div class="card-head"><h2 class="card-title">Mein Matchup</h2><span class="badge ${selectedPersonal?'win':'draw'}">${selectedPersonal?(r.phase==='ended'?'Beendet':realOwn.find(m=>m.tag===personal.tag)?.attacks?.length?'Erledigt':provisional||r.phase==='future'||r.phase==='preparation'?'Vorläufig':'Aufgestellt'):lineup?.length?(provisional?'Voraussichtlich nicht aufgestellt':'Nicht aufgestellt'):'Aufstellung offen'}</span></div>${match||'<p class="note">'+(selectedPersonal?'Kein festes Angriffsziel verfügbar.':lineup?.length?'Für diese Runde ist kein Angriff vorgesehen.':'Die Aufstellung ist noch nicht freigegeben.')+'</p>'}</section>`:'';
        const departed=store.session?.shared&&r.war?absentWarMembers(r.war,clan):null;
        panel.innerHTML=(r.war?warHero(r.war,{overview:true,combatDetail:true,roundDashboard:true,forecast:f,title:'Runde '+round,link:false}):futureCwlHero({round:round,clan,opponent,teamSize:size,season:season.season,ownRoster,enemyRoster:roster,forecast:f}))+personalHtml+
            (r.war?dashboardWarDetailsHtml(r.war,{comparison}):dashboardWarDetailsHtml({clan:{...clan,members:ownRoster},opponent:{...opponent,name:opponent?.name||'Gegner offen',members:roster},kind:'cwl',teamSize:size,id:'dashboard-'+season.season+'-'+round,startTime:new Date(now).toISOString().replace(/[-:]/g,''),state:'preparation'},{projected:true,comparison}))+(departed?.size?'<section class="card dashboard-round-departed"><strong class="down">Kriegsteilnehmer haben den Clan verlassen</strong><p class="note">'+r.war.clan.members.filter(m=>departed.has(m.tag)).map(m=>esc(m.name||m.tag)).join(', ')+(r.phase==='ended'||r.phase==='unconfirmed'?' · Aktuell nicht mehr im Clan.':'')+'</p></section>':'')+
            (opponent?'<section class="card dashboard-opponent-roster"><div class="card-head"><div><h2 class="card-title">Gegnerkader · '+esc(opponent.name)+'</h2><p class="card-sub">'+(actual?.length?'Spielaufstellung':estimated.length?'Voraussichtliche Aufstellung'+(!r.opponent&&candidate?' · Gegnerchance '+num(candidate.p*100,0)+'%':''):'Keine Aufstellung verfügbar')+'</p></div><a class="btn" href="'+esc(clanHref(opponent.tag,r.war?.id||season.season))+'">Clanprofil</a></div><div data-round-enemy></div></section>':'<section class="card dashboard-opponent-roster"><div class="card-head"><h2 class="card-title">Gegnerkader</h2></div><p class="note">Gegnerclan noch nicht bekannt.</p></section>');
        // A shared set of grid tracks, not just a shared outer height. Each
        // round has identical slots, even where no content is applicable.
        const hero=panel.querySelector('.war-hero');
        const status=document.createElement('div');
        status.className='dashboard-round-phase-slot';
        for(const node of hero.querySelectorAll(':scope > .dashboard-war-usage, :scope > .prob'))status.append(node);
        if(!status.children.length)status.innerHTML='<p class="note">Kein bestätigter Kriegsstand verfügbar.</p>';
        hero.querySelector('.scoreboard').after(status);
        hero.querySelector('.dashboard-war-comparison')?.classList.add('dashboard-round-comparison-slot');
        for(const [selector,slot] of [['.dashboard-round-personal','personal'],['.dashboard-war-details','details'],['.dashboard-round-departed','departed'],['.dashboard-opponent-roster','roster']]){
            let node=panel.querySelector(selector);
            if(!node){node=document.createElement('div');node.setAttribute('aria-hidden','true');panel.append(node);}
            node.dataset.roundSlot=slot;
        }
        if(!r.war){const slot=panel.querySelector('[data-cwl-hero-prob]');if(slot)slot.innerHTML=forecast?futureCwlProbabilityHtml(f,{bar:true}):'Prognose wird berechnet …';const score=panel.querySelector('[data-cwl-hero-score]');if(score&&f?.available)score.textContent=num(f.us.mean,1)+' – '+num(f.them.mean,1);const dest=panel.querySelector('[data-cwl-hero-dest]');if(dest&&f?.available&&Number.isFinite(f.us.dest)&&Number.isFinite(f.them.dest))dest.textContent=num(f.us.dest,1)+'% · '+num(f.them.dest,1)+'%';}
        if(opponent&&roster?.length)cleanups.push(mountTownHallSummary(panel.querySelector('[data-round-enemy]'),{clan:opponent,roster,href:clanHref(opponent.tag,r.war?.id||season.season),dashboard:true}));
        fillPredictions(panel);
    };
    // Every round shares the same eight intrinsic grid tracks. Hidden panels
    // contribute to each track, so section boundaries remain aligned.
    const draw=()=>{
        const wasOpen=body.querySelector('.is-active details.dashboard-war-details')?.open;
        cleanups.forEach(fn=>fn());cleanups=[];
        body.replaceChildren(...rounds.map(r=>{
            const panel=document.createElement('div');
            panel.className='stack dashboard-round-panel';
            panel.dataset.roundPanel=String(r.round);
            drawPanel(r,panel);
            return panel;
        }));
        selectPanel();
        if(wasOpen){const details=body.querySelector('.is-active details.dashboard-war-details');if(details)details.open=true;}
    };
    bindCwlOpponentProfiles(body,season);
    nav.addEventListener('click',e=>{const b=e.target.closest('[data-dashboard-round]');if(!b)return;selected=Number(b.dataset.dashboardRound);nav.querySelectorAll('[data-dashboard-round]').forEach(x=>x.setAttribute('aria-pressed',String(x===b)));selectPanel();b.focus({preventScroll:true});});
    drawNav();draw();
    if(season.state!=='ended')try{worker=new Worker(new URL('../cwl-simulation-worker.js',import.meta.url),{type:'module'});worker.onmessage=({data})=>{if(alive){forecast=data.result||{};drawNav();draw();}worker.terminate();};worker.onerror=()=>{if(alive){forecast={};draw();}worker.terminate();};worker.postMessage({overview:true,published,season,clan,historyWars:[...store.wars,...store.cwl.flatMap(s=>s.wars||[])],archiveWars:store.archiveWars,matchupProfiles:store.matchupProfiles});}catch{forecast={};draw();}
    else if(!rounds.find(r=>r.round===selected)?.war){forecast={};draw();}
    return ()=>{alive=false;cleanups.forEach(fn=>fn());worker?.terminate();};
}
