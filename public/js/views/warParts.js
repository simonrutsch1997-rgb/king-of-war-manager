import {cwlMatchupListHtml,cwlRoundOdds} from './cwlMatchupList.js';
import {cwlTacticalOdds} from '../cwl-simulation.js';
import { t as tr } from "../i18n.js";
/**
 * War building blocks shared by Overview, Wars and War detail.
 */
import { esc, assetUrl, parseCoc, warPhase, countdown, fmtDate, num, resultLabel, scoreResult, warResult, chance, thImg, starsHtml } from '../util.js';
import { memberOdds, predictWar, prewarPrediction, predictionTimeline, yieldToPage } from '../predict.js';
import { completeWar } from '../matchup-history.js';
import { chart, cssVar } from '../charts.js';
import { store } from '../store.js';
import {townHallStats} from './townHallSummary.js';
import {attackStatistics} from '../combat-statistics.js';
import { clanHref } from '../scouting.js';
import {warAttackSlots} from '../combat-statistics.js';
import {roundComparison} from './cwlLineups.js';

export function phaseBadge(phase, kind, round, dashboard=false) {
    const cwl = kind === 'cwl' ? `<span class="badge gold">${tr("CWL")}${round ? tr(" · Round {0}", round) : ''}</span>` : dashboard?'<span class="badge gold">CW</span>':'';
    const map = {
        preparation: ("<span class=\"badge prep\">" + tr("Preparation day") + "</span>"),
        inWar: ("<span class=\"badge live\"><span class=\"dot live\" aria-hidden=\"true\"></span>" + tr("Battle day") + "</span>"),
        ended: ("<span class=\"badge\">" + tr("Ended") + "</span>"),
        unconfirmed: ("<span class=\"badge warn\" title=\"" + tr("The last snapshot was taken before the war ended.") + "\">" + tr("Final not captured") + "</span>")
    };
    return `<span class="row-wrap">${cwl}${map[phase] || ''}</span>`;
}

export function resultBadge(result) {
    return result ? `<span class="badge ${result}">${resultLabel[result]}</span>` : '';
}

export function dashboardDepartedPlayersHtml(players,{season=false}={}){
    if(!players?.length)return '';
    const identity=player=>{
        const tag=player.tag;
        const history=store.history?.lastTownHalls?.[tag];
        const hall=[player.townhallLevel,player.townHallLevel,player.th,history?.level].find(n=>Number.isInteger(n)&&n>0);
        const event=(store.history?.events||[]).filter(e=>e.tag===tag&&e.name).at(-1);
        const name=player.name&&player.name!==tag?player.name:event?.name||tag;
        return {...player,name,hall};
    };
    const rows=players.map(identity).sort((a,b)=>(b.hall??0)-(a.hall??0)||a.name.localeCompare(b.name,'de'));
    return '<section class="card dashboard-round-departed"><div class="raid-week-heading"><div><h2 class="card-title down">Kriegsteilnehmer haben den Clan verlassen</h2>'+
        '<p class="card-sub">'+(season?'CWL-Kader · gesamte Saison':'Offene Angriffe bleiben verpflichtend.')+'</p></div><span class="badge loss">'+rows.length+' Spieler</span></div>'+
        '<div class="dashboard-departed-players">'+rows.map(m=>'<article class="dashboard-departed-player">'+
        (Number.isInteger(m.hall)&&m.hall>0?'<img src="'+thImg(m.hall)+'" alt="">':'')+
        '<div><strong>'+esc(m.name)+'</strong>'+(Number.isInteger(m.hall)&&m.hall>0?'<small class="note">Rathaus '+m.hall+'</small>':'')+'</div>'+
        '<span class="badge loss">Ausgetreten</span></article>').join('')+'</div></section>';
}

export function dashboardOpponentRosterHtml({opponent,warId,roster=[],subtitle='',containerId=null}){
    const title='Gegnerkader'+(opponent?' · '+esc(opponent.name):'');
    const label=subtitle||(roster.length?'Spielaufstellung':'Keine Aufstellung verfügbar');
    return '<section class="card dashboard-opponent-roster"><div class="card-head"><div><h2 class="card-title">'+title+'</h2><p class="card-sub">'+esc(label)+'</p></div>'+
        (opponent?.tag?'<a class="btn" href="'+esc(clanHref(opponent.tag,warId))+'">Clanprofil</a>':'')+'</div>'+
        (roster.length?'<div '+(containerId?'id="'+esc(containerId)+'"':'data-round-enemy')+'></div>':'<p class="note">'+(opponent?'Keine Kaderdaten erfasst.':'Gegnerclan noch nicht bekannt.')+'</p>')+'</section>';
}

function dashboardAttackUsage(war,phase){
    const pending=['future','preparation'].includes(phase);
    const total=war.teamSize?war.teamSize*(war.attacksPerMember??(war.kind==='regular'?2:1)):null;
    return '<div class="dashboard-war-usage"><div class="dashboard-war-metric-label">Angriffsnutzung</div><div class="cw-hero-progress">'+
        [[war.clan,'scout-own'],[war.opponent,'scout-enemy']].map(([side,cls])=>{
            const used=pending?0:side?.attacks;
            const known=Number.isInteger(used)&&total>0&&used>=0&&used<=total;
            return '<div><div class="scout-bar-track">'+(known&&!pending?'<i class="'+cls+'" style="width:'+100*used/total+'%"></i>':'')+'</div>'+
                '<div class="dashboard-war-usage-label"><strong>'+(pending?'Nicht begonnen':known?used+' / '+total:'—')+'</strong></div></div>';
        }).join('')+'</div></div>';
}

const dashboardPhaseHtml=(war,phase,prediction)=>'<div class="dashboard-round-phase-slot">'+prediction+dashboardAttackUsage(war,phase)+'</div>';

const dashboardMetricRow=(label,a,b)=>'<div class="dashboard-war-metric"><strong>'+a+'</strong><span class="note">'+label+'</span><strong>'+b+'</strong></div>';

/**
 * Scoreboard card for one war. Countdown elements update via startCountdowns().
 * `review`: also show the pre-war prediction once the war has ended (war detail).
 */
export function warHero(war, { link = true, title = '', review = false, combatDetail=false, overview=false,roundDashboard=false,forecast=undefined,roundData=null,forecastSource=null } = {}) {
    const phase = warPhase(war);
    const total = war.teamSize * (war.attacksPerMember ?? (war.kind==='cwl'?1:2));
    const target = phase === 'preparation' ? parseCoc(war.startTime) : phase === 'inWar' ? parseCoc(war.endTime) : null;
    const res = phase === 'ended' ? scoreResult(war.clan.stars, war.opponent.stars, war.clan.destructionPercentage, war.opponent.destructionPercentage) : null;
    const scoreClass = res === 'win' ? 'up' : res === 'loss' ? 'down' : '';
    const label = phase === 'preparation' ? tr("Battle starts in") : tr("Ends in");
    const predicted = phase === 'preparation' || phase === 'inWar' || ((roundDashboard || (store.session?.shared===true && review)) && phase === 'ended') || (roundDashboard && phase==='unconfirmed');

    const resolved=roundDashboard&&roundData&&['preparation','inWar'].includes(phase);
    const activeForecast=resolved&&forecast?.available&&!forecast.observed?forecast:null;
    const comparisonWar=roundData?{...war,clan:{...war.clan,members:roundData.own},opponent:{...war.opponent,members:roundData.enemy}}:war;
    const source=forecastSource||(phase==='inWar'?'Live-Prognose':'Vorbereitung · '+(roundData?.ownSource==='released'?'freigegebener Kader':'Spielaufstellung'));
    const predictionSlot=resolved?'<div class="prob">'+dashboardForecastHtml(activeForecast,forecast===undefined?'Prognose wird berechnet …':source,true,null,phase==='preparation')+'</div>':predicted ? `<div class="prob" data-prediction="${esc(war.id)}" ${roundDashboard&&phase==='preparation'?'data-round-forecast-bar':''}>${roundDashboard?dashboardForecastHtml(null,'Prognose wird berechnet …',true,null,phase==='preparation'):'<p class="note">'+(phase === 'ended' ? tr("Checking the pre-war prediction…") : tr("Calculating win probability…"))+'</p>'}</div>` : '';
    return `<section class="card war-hero ${roundDashboard?'dashboard-unified-war':''}" aria-label="${esc(title || tr("War against {0}", war.opponent.name))}">
        <div class="war-hero-top">
            <div class="row-wrap">${phaseBadge(phase, war.kind, war.round,roundDashboard)}${roundDashboard?'':resultBadge(res)}</div>
            <span class="countdown">${target ? `${label} <span data-countdown="${target.getTime()}">${countdown(target)}</span>` : fmtDate(parseCoc(war.endTime))}</span>
        </div>
        <div class="scoreboard">
            <div class="team">
                <img src="${esc(assetUrl(war.clan.badgeUrls?.small))}" alt="">
                <div class="min-w-0"><p class="team-name">${esc(war.clan.name)}</p><p class="team-sub">${roundDashboard?'':tr("{0}/{1} attacks", war.clan.attacks ?? '—', total)}</p></div>
            </div>
            <div class="score">
                <p class="score-num ${scoreClass}" aria-label="${tr("Score {0} to {1}", war.clan.stars, war.opponent.stars)}">${overview&&phase==='preparation'?(activeForecast?num(activeForecast.us.mean,1):'—'):war.clan.stars}<span class="muted" style="color:var(--muted)"> – </span>${overview&&phase==='preparation'?(activeForecast?num(activeForecast.them.mean,1):'—'):war.opponent.stars}</p>
                ${roundDashboard&&phase==='ended'?'<div class="score-sub">'+resultBadge(res)+'</div>':roundDashboard&&['inWar','unconfirmed'].includes(phase)?'<p class="score-sub">'+(phase==='unconfirmed'?'Endstand unbestätigt':'Aktueller Stand')+'</p>':''}
                <p class="score-sub">${overview&&phase==='preparation'?tr('Expected final score'):num(war.clan.destructionPercentage, 1)+'% · '+num(war.opponent.destructionPercentage, 1)+'%'}</p>
                ${roundDashboard&&phase==='preparation'?'<p class="score-sub" data-prep-dest>'+(activeForecast?num(activeForecast.us.dest,1)+'% · '+num(activeForecast.them.dest,1)+'%':'—')+'</p>':''}
                <p class="score-sub">${war.teamSize} v ${war.teamSize}</p>
            </div>
            <a class="team right scout-clan-link" href="${clanHref(war.opponent.tag,war.id)}" title="${tr("Open clan profile")}">
                <img src="${esc(assetUrl(war.opponent.badgeUrls?.small))}" alt="">
                <div class="min-w-0"><p class="team-name">${esc(war.opponent.name)}</p><p class="team-sub">${roundDashboard?'':tr("{0}/{1} attacks", war.opponent.attacks ?? '—', total)}</p></div>
            </a>
        </div>
        ${roundDashboard?dashboardPhaseHtml(war,phase,predictionSlot):''}
        ${!roundDashboard&&combatDetail&&phase!=='preparation'?`<div class="cw-hero-progress">${[[war.clan,'scout-own'],[war.opponent,'scout-enemy']].map(([side,cls])=>`<div><div class="row"><span>${esc(side.name)}</span><strong>${side.attacks??'—'} / ${total}</strong></div><div class="scout-bar-track"><i class="${cls}" style="width:${Number.isInteger(side.attacks)&&total>0?Math.min(100,Math.max(0,100*side.attacks/total)):0}%"></i></div></div>`).join('')}</div>`:''}

        ${overview?overviewWarComparison(comparisonWar,phase,forecast,roundDashboard):''}
        ${roundDashboard?'':predictionSlot}
        ${link ? `<div class="prob" style="padding-top:0;border-top:0"><a class="btn" href="#/wars/${encodeURIComponent(war.id)}">${tr("Open war details")}</a></div>` : ''}
    </section>`;
}

export function dashboardWarDetailsHtml(war,{projected=false,comparison=null,roundData=null,season=null,round=null}={}){
    if(roundData){
        const data=roundData,actual=data.war;
        const odds=cwlRoundOdds({war:actual,clan:war.clan,opponent:data.opponent,own:data.own,enemy:data.enemy,round,season});
        return '<details class="card overview-context dashboard-war-details"><summary>Aufstellungen &amp; Kriegsdetails</summary>'+cwlMatchupListHtml({comparison:data.comparison,war:actual,clan:war.clan,opponent:data.opponent,tactic:data.tactic,ownSource:data.ownSource,enemySource:data.enemySource,phase:data.phase,odds})+'</details>';
    }

    const sides=[war.clan,war.opponent],phase=projected?'future':warPhase(war);
    // Use the planner's canonical lineup slots, not the raw registered CWL
    // roster positions. Confirmed CW positions remain authoritative.
    const size=war.teamSize||Math.max(...sides.map(side=>side.members?.length||0));
    const slots=comparison??roundComparison(projected?{fixed:false,scenarios:[{tag:war.opponent?.tag,players:war.opponent?.members||[]}]}:{fixed:true,war},projected?war.clan.members||[]:[],size);
    const sorted=[slots.rows.flatMap(r=>r.ours?[r.ours]:[]),slots.rows.flatMap(r=>r.enemy?[r.enemy]:[])];
    let odds=null;if(projected&&war.clan?.tag&&war.opponent?.tag&&sorted.every(l=>l.length)){const opts={archiveWars:store.archiveWars,matchupProfiles:store.matchupProfiles};const history=[...store.wars,...store.cwl.flatMap(s=>s.wars||[])];const own=cwlTacticalOdds(history,war.clan.tag,opts),enemy=cwlTacticalOdds(history,war.opponent.tag,opts),tags=new Set(sorted[1].map(m=>m.tag));odds=(tag,...args)=>(tags.has(tag)?enemy:own)(tag,...args);}else if(sorted.every(l=>l.length)&&war.startTime)try{odds=memberOdds({...war,clan:{...war.clan,members:sorted[0].map(m=>({...m,townhallLevel:m.townhallLevel??m.townHallLevel??m.th}))},opponent:{...war.opponent,members:sorted[1].map(m=>({...m,townhallLevel:m.townhallLevel??m.townHallLevel??m.th}))}});}catch{}
    const th=m=>m?.townhallLevel??m?.townHallLevel??m?.th;
    const matchup=(a,b)=>a&&b&&odds&&Number.isFinite(th(a))&&Number.isFinite(th(b))?odds(a.tag,th(a),th(b),b.tag):null;
    const known=warAttackSlots(war,war.clan,{preparation:phase==='preparation'}).players!==null;
    const enemyByTag=new Map(sorted[1].map(m=>[m.tag,m]));
    const pairs=slots.rows.filter(r=>r.ours||r.enemy).map(({ours:a,enemy:b,position})=>{const fit=phase==='ended'?null:matchup(a,b);return {a,b,position,fit,quality:fit?fit.p3>=.6?'good':fit.p3>=.3?'fair':'critical':'unknown',done:phase==='ended'&&known?true:phase==='inWar'&&known&&a?((a.attacks||[]).length>=(war.attacksPerMember??(war.kind==='cwl'?1:2))):null};});
    // Rows stay in the same slot order as the plan and the game lineup.
    const qualityCounts=['good','fair','critical','unknown'].map(k=>pairs.filter(p=>p.quality===k).length);
    const fmt=v=>v==null?'—':num(v,1);
    const cell=(m,position)=>{
        if(!m)return '<div class="note">Nicht erfasst</div>';
        const lv=th(m),attacks=m.attacks||[];
        return '<div class="dashboard-detail-player"><div class="dashboard-detail-identity">'+(lv?'<img src="'+thImg(lv)+'" alt="">':'')+'<div><small>#'+position+' · RH '+(lv??'—')+'</small><strong>'+esc(m.name||m.tag)+'</strong></div></div>'+(!projected&&phase!=='preparation'?'<small class="note">'+attacks.length+' / '+(war.attacksPerMember??(war.kind==='cwl'?1:2))+' Angriffe</small>':'')+'</div>';
    };
    const middle=(a,fit,quality)=>{
        const attacks=(a?.attacks||[]).filter(x=>Number.isInteger(x.stars)&&Number.isFinite(x.destructionPercentage));
        if(!projected&&attacks.length)return '<div class="dashboard-lineup-center">'+attacks.map(x=>'<strong>'+x.stars+' ★ <small>'+fmt(x.destructionPercentage)+'%</small></strong><small class="note">gegen '+esc(enemyByTag.get(x.defenderTag)?.name||x.defenderTag||'nicht erfasst')+'</small>').join('')+'<small class="note">'+(phase==='ended'?'Endergebnis · tatsächliches Ziel':'Angriffsergebnis · tatsächliches Ziel')+'</small></div>';
        if(phase==='ended'||phase==='unconfirmed')return '<div class="dashboard-lineup-center"><span class="note">'+(known?'Kein Angriff erfasst':'Angriffsstatus nicht erfasst')+'</span></div>';
        return '<div class="dashboard-lineup-center '+quality+'"><strong>'+ (fit?num(fit.p3*100,0)+'%':'—')+'</strong><div class="overview-meter">'+(fit?'<i style="width:'+Math.max(0,Math.min(100,fit.p3*100))+'%"></i>':'')+'</div><small class="note">'+(fit?fmt(fit.mu)+' ★ erw.':'Keine Prognose')+'</small></div>';
    };
    return `<details class="card overview-context dashboard-war-details"><summary>Aufstellungen &amp; Kriegsdetails</summary>${phase==='ended'?'':`<div class="dashboard-matchup-kpis">${[['Vorteilhaft',qualityCounts[0],'up'],['Ausgeglichen',qualityCounts[1],''],['Kritisch',qualityCounts[2],'down']].map(([label,n,tone])=>`<div><span class="note">${label}</span><strong class="${tone}">${qualityCounts[3]===pairs.length?'—':n}</strong></div>`).join('')}</div>${qualityCounts[3]?'<p class="note">Nicht bewertbar: '+qualityCounts[3]+'</p>':''}<div class="seg dashboard-matchup-filters">${[['all','Alle'],['critical','Kritisch'],...(projected||phase==='preparation'?[]:[['open','Offen'],['done','Abgeschlossen']])].map(([key,label])=>`<button type="button" data-matchup-filter="${key}" aria-pressed="${key==='all'}">${label}</button>`).join('')}</div>` }<div class="dashboard-detail-head"><strong>${esc(sides[0].name)}</strong><span class="note">${phase==='ended'?'Ergebnis':'3★-Chance / Ergebnis'}</span><strong>${esc(sides[1].name)}</strong></div><div class="dashboard-detail-matchups">${pairs.map(({a,b,position,fit,quality,done})=>`<article class="dashboard-detail-matchup" data-matchup-quality="${quality}" ${a?.tag===store.session?.tag?'data-own-matchup':''} data-matchup-done="${done}">${cell(a,position)}${middle(a,fit,quality)}${cell(b,position)}</article>`).join('')}</div><p class="note">Vergleich nach Aufstellungsreihenfolge, keine verbindliche Zielzuweisung. Angriffschancen sind Prognosen; Ergebnisse zeigen bestätigte eigene Angriffe.</p></details>`;
}

/** Future CWL matchup: same scoreboard layout, without invented live war data. */
export function futureCwlHero({round,clan,opponent,teamSize,season,ownRoster=[],enemyRoster=[],forecast=undefined,forecastSource=null}){
    return `<section class="card war-hero cwl-future-hero dashboard-unified-war" aria-label="${esc(tr('Round {0}',round))} · ${esc(tr('CWL forecast'))}">
        <div class="war-hero-top"><div class="row-wrap"><span class="badge gold">CWL · ${tr('Round {0}',round)}</span><span class="badge prep">Planung</span></div><span class="countdown">${tr('Not started')}</span></div>
        <div class="scoreboard">
            <div class="team"><img src="${esc(assetUrl(clan.badgeUrls?.small))}" alt=""><div class="min-w-0"><p class="team-name">${esc(clan.name)}</p><p class="team-sub">${tr('Estimated lineup')}</p></div></div>
            <div class="score"><p class="score-num" data-cwl-hero-score="${round}">${forecast?.available?num(forecast.us.mean,1)+' – '+num(forecast.them.mean,1):'— – —'}</p><p class="score-sub">${tr('Expected final score')}</p><p class="score-sub" data-cwl-hero-dest="${round}">${forecast?.available?num(forecast.us.dest,1)+'% · '+num(forecast.them.dest,1)+'%':'—'}</p><p class="score-sub">${teamSize?teamSize+' v '+teamSize:''}</p></div>
            ${opponent?`<a class="team right scout-clan-link" href="${esc(clanHref(opponent.tag,season))}" title="${tr('Open clan profile')}"><img src="${esc(assetUrl(opponent.badgeUrls?.small))}" alt=""><div class="min-w-0"><p class="team-name">${esc(opponent.name)}</p><p class="team-sub">${tr('Estimated lineup')}</p></div></a>`:`<div class="team right"><p class="team-name">${tr('Opponent not yet known')}</p></div>`}
        </div>

        ${dashboardPhaseHtml({teamSize,kind:'cwl',clan,opponent},'future',`<div class="prob" data-cwl-hero-prob="${round}">${dashboardForecastHtml(forecast?.available?forecast:null,forecast===undefined?'Prognose wird berechnet …':forecastSource||(forecast?.opponents?.length>1?'Planung · mehrere Gegnerszenarien':'Planung · voraussichtliche Aufstellungen'),true,null,true)}</div>`)}
        ${overviewWarComparison({teamSize,clan:{members:ownRoster},opponent:{members:enemyRoster}},'future',forecast,true)}
    </section>`;
}
export function futureCwlProbabilityHtml(r,{bar=false}={}){
    return dashboardForecastHtml(r?.available?r:null,'Planung · voraussichtliche Aufstellungen',bar,null,true);
}

function dashboardForecastHtml(p,source,bar=true,result=null,upcoming=false){
    const heading='<div class="dashboard-forecast-head"><strong>Prognose</strong><span class="note">'+esc(source)+'</span></div>';
    const value=(side,field,unit)=>Number.isFinite(side?.[field])?num(side[field],1)+unit:'—';
    const range=side=>Number.isFinite(side?.lo)&&Number.isFinite(side?.hi)?side.lo+'–'+side.hi+' ★':'—';
    return heading+(p?(bar?probBar(p,{result}):'')+probLegend(p,result):(bar?'<div class="prob-bar" aria-label="Prognose nicht verfügbar"></div>':'')+'<p class="note dashboard-forecast-unavailable">Prognose nicht verfügbar</p>')+
        '<div class="dashboard-forecast-grid">'+(upcoming?'':dashboardMetricRow('Erwartete Sterne',value(p?.us,'mean',' ★'),value(p?.them,'mean',' ★'))+
        dashboardMetricRow('Erw. Zerstörung',value(p?.us,'dest',' %'),value(p?.them,'dest',' %')))+
        dashboardMetricRow('80-%-Intervall',range(p?.us),range(p?.them))+'</div>';
}

/**
 * Fills [data-prediction] placeholders after first paint (the simulation takes a moment).
 * Live wars get the current prediction plus the one made before battle day;
 * on the war page (`detailed`) the chance is also charted through the war.
 */
export function fillPredictions(root, { detailed = false } = {}) {
    const slots = root.querySelectorAll('[data-prediction]');
    if (!slots.length) return;
    setTimeout(() => {
        for (const slot of slots) {
            const war = store.wars.find(w => w.id === slot.dataset.prediction) ?? store.cwl.flatMap(s=>s.wars||[]).find(w=>w.id===slot.dataset.prediction);
            if (!war || !slot.isConnected) continue;
            try {
                const phase = warPhase(war);
                const live = ['ended','unconfirmed'].includes(phase) ? null : predictWar(war, store.wars, { sims: war.teamSize > 30 ? 1200 : 2000 });
                const dashboard=!!slot.closest('.dashboard-unified-war');
                const pre = ['ended','unconfirmed'].includes(phase) || (!dashboard && phase === 'inWar') ? prewarPrediction(war, store.wars) : null;
                if(dashboard){
                    const source=['ended','unconfirmed'].includes(phase)?'Vor Kampfbeginn · rekonstruiert':phase==='inWar'?'Live-Prognose':'Vorbereitung';
                    slot.innerHTML=dashboardForecastHtml(live??pre,source,true,phase==='ended'?warResult(war):null,phase==='preparation');
                }else if(live||pre){
                    slot.innerHTML=live?predictionHtml(live,war,detailed,pre,{bar:slot.hasAttribute('data-round-forecast-bar')}):reviewHtml(pre,war,detailed);
                }else{slot.innerHTML='';continue;}
                if(live&&phase==='preparation'){const hero=slot.closest('.war-hero');if(hero?.classList.contains('dashboard-unified-war')){const score=hero.querySelector('.score-num');if(score)score.textContent=num(live.us.mean,1)+' – '+num(live.them.mean,1);const dest=hero.querySelector('[data-prep-dest]');if(dest)dest.textContent=num(live.us.dest,1)+'% · '+num(live.them.dest,1)+'%';}const comparison=slot.closest('.war-hero')?.querySelector('.dashboard-war-comparison');if(comparison){const holder=document.createElement('div');holder.innerHTML=overviewWarComparison(war,phase,{...live,available:true},comparison.classList.contains('dashboard-round-comparison-slot'));comparison.replaceWith(holder.firstElementChild);}}
                const saved=store.warPlans?.plans?.[war.id];
                if(live&&detailed&&war.kind==='regular'&&saved&&!saved.frozen&&store.session?.shared===true){
                    const planned=predictWar(war,store.wars,{sims:war.teamSize>30?1200:2000,cwPlan:saved});
                    if(planned)(dashboard?slot.closest('.war-hero'):slot).insertAdjacentHTML(dashboard?'afterend':'beforeend',`<div class="scout-kpis cw-plan-metrics"><div class="scout-kpi"><span class="note">Ohne feste Zielvorgaben</span><strong>${esc(chance(live.pWin,live.decided))}</strong><small class="note">${num(live.us.mean,1)} ★ erwartet</small></div><div class="scout-kpi"><span class="note">Mit veröffentlichtem Plan</span><strong>${esc(chance(planned.pWin,planned.decided))}</strong><small class="note">${num(planned.us.mean,1)} ★ erwartet · verbindliche Ziele berücksichtigt</small></div></div>`);
                }
                if(detailed&&dashboard&&(live||pre)){
                    const detail=live||pre;
                    if(detail.inputs)slot.closest('.war-hero').insertAdjacentHTML('afterend','<section class="card war-analysis-detail">'+explainHtml(detail,war)+'</section>');
                    if(phase!=='preparation'){const hero=slot.closest('.war-hero');hero.insertAdjacentHTML('afterend','<details class="card war-analysis-detail"><summary>Prognoseverlauf</summary><div data-timeline></div></details>');drawTimeline(hero.nextElementSibling,war);}
                }else if (detailed && phase !== 'preparation') drawTimeline(slot, war);
            } catch (e) {
                console.error(tr("Prediction failed"), e);
                slot.innerHTML = ("<p class=\"note\">" + tr("The prediction couldn’t be worked out for this war.") + "</p>");
            }
        }
    }, 30);
}

const pc = (x) => `${Math.round(x * 100)}%`;
const verdicts = { win: tr("Likely win"), loss: tr("Likely loss"), draw: tr("Likely draw") };
/** Shown when no remaining attack can change the result (predict.js decidedResult). */
const decidedVerdicts = { win: tr("Win secured"), draw: tr("Draw certain"), loss: tr("Loss certain") };

const CHECK = '<svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';
const outcomes = [['win', 'pWin', 'w', tr("Win"), '--chart-good'], ['draw', 'pDraw', 'd', tr("Draw"), '--chart-neutral'], ['loss', 'pLoss', 'l', tr("Loss"), '--chart-bad']];

/** Win/draw/loss bar; `result` outlines the segment that actually happened. */
export function probBar(p, { thin = false, result = null } = {}) {
    const label = outcomes.map(([k, f, , name]) => `${name} ${chance(p[f], p.decided)}`).join(', ') + (result ? tr("; result: {0}", resultLabel[result].toLowerCase()) : '');
    return `<div class="prob-bar${thin ? ' thin' : ''}" role="img" aria-label="${label}">
            ${outcomes.map(([k, f, cls]) => p[f] > 0.005 ? `<span class="${cls}${k === result ? ' hit' : ''}" style="width:${p[f] * 100}%"></span>` : '').join('')}
        </div>`;
}

/** Legend under a bar; the actual result gets a check mark. */
export function probLegend(p, result = null) {
    return `<div class="prob-legend" aria-hidden="true">
            ${outcomes.map(([k, f, , name, color]) => `<span class="${k === result ? 'hit' : ''}"><i style="background:var(${color})"></i>${name} <b>${chance(p[f], p.decided)}</b>${k === result ? CHECK : ''}</span>`).join('')}
        </div>`;
}

/** "Likely draw  74%" on the left, optional badge on the right. */
function probHead(p, right = '') {
    return `<div class="prob-head">
            <p class="prob-title">${p.decided ? decidedVerdicts[p.decided] : verdicts[p.outcome]} <span class="prob-pct">${chance(Math.max(p.pWin, p.pDraw, p.pLoss), p.decided)}</span></p>
            ${right}
        </div>`;
}

const stars = (a, b) => `<b>${a}–${b}</b>`;

/** The pre-war chances under a live prediction, kept small. */
function prewarLine(pre) {
    return `<div class="prewar">
            <div class="prob-head"><p class="prob-label">${tr("Before battle")}</p><p class="prob-stats">${resultLabel[pre.outcome]} ${chance(Math.max(pre.pWin, pre.pDraw, pre.pLoss))} · ${tr("projected")} ${stars(Math.round(pre.us.mean), Math.round(pre.them.mean))}</p></div>

        </div>`;
}

export function predictionHtml(p, war, detailed, pre = null,{bar=false}={}) {
    const phase = warPhase(war);
    return `${probHead(p)}
        ${bar?probBar(p):''}
        ${probLegend(p)}
        <p class="prob-stats">${tr("Projected {0} stars", stars(Math.round(p.us.mean), Math.round(p.them.mean)))}</p>
        ${pre && phase === 'inWar' ? prewarLine(pre) : ''}
        ${detailed ? `<details class="scout-more"><summary>Prognoseverlauf</summary><div data-timeline></div></details>${explainHtml(p, war)}` : ''}`;
}

/** Ended war: what we predicted before battle day against what happened. */
function reviewHtml(pre, war, detailed) {
    const result = warResult(war);
    const called = pre.outcome === result;
    const badge = called
        ? `<span class="badge win" title="${tr("The result was the most likely one before battle")}">${CHECK}${tr("Called it")}</span>`
        : ("<span class=\"badge warn\" title=\"" + tr("The result was not the most likely one before battle") + "\">" + tr("Upset") + "</span>");
    return `<p class="prob-label">${tr("Before battle")}</p>
        ${probHead(pre, badge)}
        ${probLegend(pre, result)}
        <p class="prob-stats">${tr("Projected {0} · Final {1}", stars(Math.round(pre.us.mean), Math.round(pre.them.mean)), stars(war.clan.stars, war.opponent.stars))}</p>
        ${detailed ? `<div data-timeline></div>${explainHtml(pre, war)}` : ''}`;
}

export function explainHtml(p, war) {
    const i = p.inputs, cal = p.calibration;
    const skillChange = (f) => Math.abs(f.now - f.before) < 0.01 ? tr("no change yet") : `${num(f.before,2)} → ${num(f.now,2)}`;
    const signedSkill = (x) => `${x >= 0 ? '+' : '−'}${num(Math.abs(x),2)}`;
    const kindText = { log: tr('Public CW log'), record: tr('Win/loss record'), typical: tr('Comparable opponents'), none: tr('No opponent history') }[i.theirKind] || tr('No opponent history');
    return `
        <details class="disclosure" style="margin-top:12px">
            <summary>${tr("How this is calculated")}</summary>
            <div class="stack" style="gap:10px">
                <p class="note"><b>${tr("Initial estimate:")}</b> ${tr("The starting strength comes from the clan’s CW log and recorded individual attacks. If the opponent’s CW log is not accessible, its war record or the performance of comparable past opponents provides a baseline; if nothing is available, a league-average estimate is used.")}</p>
                <p class="note"><b>${tr("Individual TH matchups:")}</b> ${tr("For each player on both sides, the model uses individual attacks from fully recorded CW and CWL that ended before this battle began, including recorded CWL battles between other clans. Verified historic ClashKing attacks supplement personal records without double counting. It learns the chances of 0, 1, 2 and 3 stars for the exact TH difference, as well as destruction for each star result. For example, a TH16 player who regularly earns two stars against TH18 receives a different estimate from a TH16 player who rarely succeeds at that matchup.")}</p>
                <p class="note"><b>${tr("Weighting and missing data:")}</b> ${tr("Matchup evidence loses half its weight every 90 days. Attacks in the other war format count for 35% and each level of difference from the player’s current TH halves the weight again. Attacks from more than two TH levels away are excluded from matchup evidence. Personal results are combined with comparable attacks by clanmates and the baseline estimate; the more relevant data is available, the more it influences the result. A new player is not automatically rated poorly.")}</p>
                <p class="note"><b>${tr("Attack participation:")}</b> ${tr("The model estimates whether each player uses the available attacks, based on their past participation and the clan rate. Recent attacks and the same war format count more. Unused cleanup attacks in a fully cleared CW are not treated as missed attacks.")}</p>
                <p class="note"><b>${tr("Simulation:")}</b> ${tr("The remaining war is simulated {0} times. In each simulation, both clans have a sampled form and attack participation. Targets are selected for the greatest expected gain in new stars, with some variation. The model samples stars and destruction for the remaining attacks; only the best result per base counts. Existing results are retained. The proportions of simulated wins, draws and losses give the forecast; destruction breaks ties on stars.", num(p.simulations ?? (war.teamSize > 30 ? 1200 : 2000)))}</p>
                <p class="note"><b>${tr("During battle day:")}</b> ${tr("The forecast updates after each recorded attack. The model adjusts both clans’ form and individual players’ strength based on their performance so far. The less time remains, the lower the chance of unused attacks being made. A late offensive remains possible: the model also simulates clans that attack towards the end of battle day.")}${i.attackCurveWars ? ' '+tr("Attack timing is estimated from earlier snapshots of {0}.", tr('{0} wars',i.attackCurveWars)) : ''}</p>
                <p class="note">${tr("Reading the forecast values: the model strength is a baseline parameter, not a player’s actual average or the final matchup expectation. The personal matchup count shows how many lineup members have relevant individual observations. The projected attack usage includes attacks already made and those still expected. The star interval shows the central 80% of simulated final scores.")}</p>
                <div class="table-wrap"><table class="table">
                    <thead><tr><th scope="col"></th><th scope="col" class="num">${tr("Us")}</th><th scope="col" class="num">${tr("Opponent")}</th></tr></thead>
                    <tbody>
                        <tr><td>${tr("Skill (expected stars vs. equal TH)")}</td><td class="num">${num(i.ourSkill,2)}</td><td class="num">${num(i.theirSkill,2)}</td></tr>
                        ${i.ourForm.attacks || i.theirForm.attacks ? `<tr><td>${tr("Form from attacks in this war")}</td><td class="num">${skillChange(i.ourForm)}</td><td class="num">${skillChange(i.theirForm)}</td></tr>` : ''}
                        <tr><td>${tr("Players with personal matchup data")}</td><td class="num">${i.ourMatchupPlayers}/${war.teamSize}</td><td class="num">${i.theirMatchupPlayers}/${war.teamSize}</td></tr>
                        <tr><td>${tr("Attack usage")}</td><td class="num">${pc(i.ourUsage)}</td><td class="num">${pc(i.theirUsage)}</td></tr>
                        <tr><td>${tr("Average Town Hall")}</td><td class="num">${num(i.ourAvgTh,1)}</td><td class="num">${num(i.theirAvgTh,1)}</td></tr>
                        <tr><td>${tr("Projected stars (80% range)")}</td><td class="num">${Math.round(p.us.mean)} (${p.us.lo}–${p.us.hi})</td><td class="num">${Math.round(p.them.mean)} (${p.them.lo}–${p.them.hi})</td></tr>
                        <tr><td>${tr("Projected destruction")}</td><td class="num">${num(p.us.dest,1)}%</td><td class="num">${num(p.them.dest,1)}%</td></tr>
                    </tbody>
                </table></div>
                <p class="note"><b>${tr("Us:")}</b> ${esc(i.ourSource)}.${i.ourAttacksTracked ? ' '+tr("Individual forecast uses {0} recorded attacks and their TH matchups.",num(i.ourAttacksTracked)) : ''}</p>
                <p class="note"><b>${tr("Opponent:")}</b> ${esc(i.theirSource)}.</p>
                <p class="note">${tr("Rush and upgrade evidence can adjust the matchup distribution when sufficiently many dated local observations exist. Opponent offensive progress is only a proxy, not a measured defense level. The forecast does not assume a binding attack plan.")}</p>
                ${cal ? `<p class="note"><b>${tr("Learning from past predictions:")}</b> ${cal.wars
                    ? tr("Calibration from {0}: our model strength is adjusted by {1}.",tr('{0} wars',cal.wars),signedSkill(cal.us))+' '+(cal.themWars
                        ? tr("Opponent model: adjustment of {0} based on {1} with the same data source ({2}).",signedSkill(cal.them),tr('{0} wars',cal.themWars),kindText)
                        : tr("No comparable past wars for opponent data source ({0}); no opponent adjustment yet.",kindText))+' '+tr("Up to 20 earlier fully recorded wars are used to compare recalculated pre-war forecasts with the actual stars. Recent wars have more weight; the correction changes the baseline strength, not the final score directly.")
                    : tr("no earlier tracked wars to learn from yet; corrections start after the first one ends.")}</p>` : ''}
            </div>
        </details>`;
}

/** Replays already worked out this visit, by war and number of attacks. */
const timelines = new Map();

/** Charts win/draw/loss chances through the war (computed in the background). */
export function drawTimeline(slot, war) {
    const box = slot.querySelector('[data-timeline]');
    if (!box) return;
    const key = `${war.id}:${(war.clan.attacks || 0) + (war.opponent.attacks || 0)}:${warPhase(war)}`;
    box.innerHTML = ("<p class=\"note\" style=\"margin-top:12px\" aria-live=\"polite\">" + tr("Replaying the war attack by attack…") + " <span data-progress></span></p>");
    const progress = box.querySelector('[data-progress]');
    // A replay keeps running if you leave the page, so coming back shows it straight away.
    const run = timelines.get(key) || predictionTimeline(war, store.wars, {
        onProgress: (f) => { if (progress.isConnected) progress.textContent = `${Math.round(f * 100)}%`; }
    });
    timelines.set(key, run);
    run.then(points => {
        if (!points) { timelines.delete(key); return; }
        if (!box.isConnected) return;
        const ended = points[points.length - 1].result;
        const series = points.filter(x => x.p);
        if (series.length < 2) { box.innerHTML = ''; return; }
        const timeOf = (t) => new Date(t).toLocaleString(undefined, { weekday: 'short', hour: 'numeric', minute: '2-digit' });
        const first = series[0].p, last = series[series.length - 1].p;
        const summary = `Win chance ${chance(first.pWin)} before battle, ${chance(last.pWin, last.decided)} ${ended ? `after ${series[series.length - 1].k} attacks; result: ${resultLabel[ended].toLowerCase()}` : 'now'}.`;
        box.innerHTML = `<div style="margin-top:14px">
                <p class="card-title" style="font-size:14px">${tr("Chances through the war")}</p>
                <p class="note">${war.timeline?.length ? tr("Replayed attack by attack against the hourly snapshots.") : tr("Replayed attack by attack; times are estimated (hourly snapshots are recorded from now on).")}</p>
                <div class="chart-box sm" style="margin-top:8px"><canvas role="img" aria-label="${esc(summary)}"></canvas></div>
            </div>`;
        const pct100 = (k) => series.map(x => Math.round(x.p[k] * 1000) / 10);
        const area = (label, data, color, fill) => ({ label, data, borderColor: color, backgroundColor: color + '99', borderWidth: 1.5, fill, pointRadius: 0, pointHoverRadius: 3, tension: 0.2 });
        chart(box.querySelector('canvas'), {
            type: 'line',
            data: {
                labels: series.map(x => x.k === 0 ? 'Start' : `${x.k}`),
                datasets: [area(tr("Win"), pct100('pWin'), cssVar('--chart-good'), 'origin'), area(tr("Draw"), pct100('pDraw'), cssVar('--chart-neutral'), '-1'), area(tr("Loss"), pct100('pLoss'), cssVar('--chart-bad'), '-1')]
            },
            options: {
                scales: {
                    x: { grid: { display: false }, title: { display: true, text: tr("Attacks made") }, ticks: { maxTicksLimit: 8, maxRotation: 0 } },
                    y: { stacked: true, min: 0, max: 100, ticks: { stepSize: 25, callback: (v) => `${v}%` } }
                },
                plugins: { tooltip: { callbacks: {
                    title: (items) => { const x = series[items[0].dataIndex]; return x.k === 0 ? tr("Before battle") : `After ${x.k} attacks · ${timeOf(x.t)}${war.timeline?.length ? '' : ' (est.)'}`; },
                    label: (item) => `${item.dataset.label} ${item.parsed.y}%`
                } } }
            }
        });
    }).catch(e => {
        console.error(tr("War replay failed"), e);
        timelines.delete(key);
        if (box.isConnected) box.innerHTML = ("<p class=\"note\" style=\"margin-top:12px\">" + tr("The replay couldn’t be worked out. Reload the page to try again.") + "</p>");
    });
}

/** Pre-war predictions for ended tracked wars, newest first: [{ war, pre, result }] (computed in the background). */
export async function predictionRecord(wars, { limit = 10, cancelled = () => false, compare = false } = {}) {
    const list = wars.filter(w => warPhase(w) === 'ended' && completeWar(w)).sort((a, b) => b.startTime.localeCompare(a.startTime)).slice(0, limit);
    const out = [];
    for (const war of list) {
        await yieldToPage();
        if (cancelled()) return null;
        const pre = prewarPrediction(war, store.wars,{model:'learned'});
        if (pre) {
            const legacy=compare?prewarPrediction(war,store.wars,{model:'legacy'}):null;
            out.push({ war, pre, legacy, result: warResult(war) });
        }
    }
    return out;
}

/**
 * How the pre-war predictions in `rows` (from predictionRecord) did: right calls,
 * Brier score (squared error of the three chances; 0 is perfect, a third each scores 0.67)
 * and the average chance given to what actually happened.
 */
export function recordAccuracy(rows) {
    const n = rows.length;
    if (!n) return { n, hits: 0, brier: null, given: null };
    const hits = rows.filter(r => r.pre.outcome === r.result).length;
    const brier = rows.reduce((s, { pre, result }) => s
        + (pre.pWin - (result === 'win')) ** 2 + (pre.pDraw - (result === 'draw')) ** 2 + (pre.pLoss - (result === 'loss')) ** 2, 0) / n;
    const given = rows.reduce((s, { pre, result }) => s + ({ win: pre.pWin, draw: pre.pDraw, loss: pre.pLoss }[result] ?? 0), 0) / n;
    return { n, hits, brier, given };
}

/** Ticks every [data-countdown] once a second; returns a stop function. */
export function startCountdowns(root) {
    const tick = () => root.querySelectorAll('[data-countdown]').forEach(el => {
        el.textContent = countdown(new Date(+el.dataset.countdown));
    });
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
}

/** One line of war history (links to detail when we tracked the war). */
export function warRow(e,{visual=false}={}) {
    const date = fmtDate(parseCoc(e.endTime));
    // War-log CWL entries are whole-season totals, not single wars.
    const opp = e.opponent?.name ? esc(e.opponent.name) : (e.kind === 'cwl' ? tr("CWL season total") : tr("Unknown"));
    const status = e.phase === 'preparation' || e.phase === 'inWar' ? phaseBadge(e.phase) : resultBadge(e.result) || (e.phase === 'unconfirmed' ? ("<span class=\"badge warn\">" + tr("Unconfirmed") + "</span>") : '');
    const scoreBars=visual&&Number.isFinite(e.teamSize)&&e.teamSize>0?`<div class="cw-history-bars"><div><span>Wir</span><div class="scout-bar-track"><i class="scout-own" style="width:${Number.isFinite(e.clanStars)?Math.min(100,100*e.clanStars/(e.teamSize*3)):0}%"></i></div><b>${e.clanStars??'—'} ★</b></div><div><span>Gegner</span><div class="scout-bar-track"><i class="scout-enemy" style="width:${Number.isFinite(e.oppStars)?Math.min(100,100*e.oppStars/(e.teamSize*3)):0}%"></i></div><b>${e.oppStars??'—'} ★</b></div><p class="note">Zerstörung: ${Number.isFinite(e.clanDest)?num(e.clanDest,1)+'%':'—'} : ${Number.isFinite(e.oppDest)?num(e.oppDest,1)+'%':'—'} · ${e.id?'Kriegsdetails':'Öffentliches Kriegslog'}</p></div>`:'';
    const inner = `
        <img class="th-sm" src="${esc(assetUrl(e.opponent?.badgeUrls?.small))}" alt="" ${e.opponent?.badgeUrls?.small ? '' : 'style="visibility:hidden"'}>
        <div class="li-main">
            <p class="li-title">${opp}</p>
            <p class="li-sub">${date} · ${e.teamSize} v ${e.teamSize}${e.kind === 'cwl' ? (e.id ? ` · CWL${e.round ? ` R${e.round}` : ''}` : ' · all 7 rounds') : ''}</p>
        </div>
        <div class="result-col">
            <p class="war-score">${e.clanStars ?? '—'} – ${e.oppStars ?? '—'}</p>
            <div style="margin-top:2px">${status}</div>
        </div>${scoreBars}`;
    if (e.id) return `<a class="war-row${visual?' cw-history-card':''}" href="#/wars/${encodeURIComponent(e.id)}">${inner}</a>`;
    // A CWL season total opens that season's rounds when they were tracked.
    const season = e.kind === 'cwl' ? `${e.endTime.slice(0, 4)}-${e.endTime.slice(4, 6)}` : null;
    if (season && store.cwl.some(s => s.season === season)) return `<a class="war-row" href="#/cwl/${season}">${inner}</a>`;
    if (e.opponent?.tag && e.opponent?.name) return `<a class="war-row scout-clan-link${visual?' cw-history-card':''}" href="${clanHref(e.opponent.tag,visual?'history':'')}">${inner}</a>`;
    return `<div class="war-row${visual?' cw-history-card':''}">${inner}</div>`;
}

export function overviewWarComparison(war,phase,forecast=null,dashboard=false){
    const sides=[war.clan,war.opponent],th=sides.map(s=>townHallStats(s.members||[]));
    const stats=sides.map(s=>attackStatistics((s.members||[]).flatMap(m=>(m.attacks||[]).map(a=>({...a,destruction:a.destructionPercentage})))));
    const format=v=>v==null?'—':num(v,1);
    const row=dashboardMetricRow;
    const upcoming=['future','preparation'].includes(phase);
    const now=Date.now(),cutoff=phase==='ended'?+parseCoc(war.startTime):now;
    const profiles=store.matchupProfiles||[];
    const offense=sides.map(side=>{
        const values=(side.members||[]).map(m=>profiles.filter(p=>p.tag===m.tag&&p.th===(m.townhallLevel??m.townHallLevel??m.th)&&Number.isFinite(p.score)&&Date.parse(p.at)<=cutoff&&cutoff-Date.parse(p.at)<=6*86400000).sort((a,b)=>Date.parse(b.at)-Date.parse(a.at))[0]?.score).filter(Number.isFinite);
        return values.length?num(values.reduce((a,b)=>a+b,0)/values.length,1)+' % <small class="note">('+values.length+'/'+war.teamSize+')</small>':'—';
    });
    const metrics=upcoming?[forecast?.us,forecast?.them]:stats.map((stat,i)=>Number.isInteger(sides[i].attacks)&&stat.used===sides[i].attacks?stat:null);
    return '<div class="dashboard-war-comparison'+(dashboard?' dashboard-round-comparison-slot':'')+'"><div class="dashboard-war-metric-label">Kadervergleich</div>'+
        row('Ø Rathaus',...th.map(t=>war.teamSize&&t.known===war.teamSize?format(t.average):'—'))+
        row('Offensivausbau',...offense)+
        row(upcoming?'Ø Sterne / Angriff · Prognose':'Ø Sterne / Angriff',...metrics.map(t=>format(t?.avgStars)))+
        row(upcoming?'Dreierquote · Prognose':'Dreierquote',...metrics.map(t=>Number.isFinite(t?.tripleRate)?num(t.tripleRate*100,1)+'%':'—'))+'</div>';
}
