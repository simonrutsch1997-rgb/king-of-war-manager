import {warComparisonMetricHtml} from './warMatchupRow.js';
import {clanBadgeHtml,clanIdentityHtml} from './clanCard.js';
import {preBattlePlan} from '../warPlan.js';
import {warPhaseStatusBadge} from './warStatus.js';
import {playerCardHtml} from './playerCard.js';
import {uiText,locale,language} from '../i18n.js';
import {cwMatchupListHtml} from './cwMatchupList.js';
import {cwlMatchupListHtml,cwlRoundOdds} from './cwlMatchupList.js';
import { t as tr } from "../i18n.js";
/**
 * War building blocks shared by Overview, Wars and War detail.
 */
import { esc,  parseCoc, warPhase, countdown, fmtDate, num, resultLabel, scoreResult, warResult, chance, thImg, starsHtml } from '../util.js';
import { memberOdds, predictWar, prewarPrediction, predictionTimeline, yieldToPage } from '../predict.js';
import { completeWar } from '../matchup-history.js';
import { chart, cssVar } from '../charts.js';
import { store } from '../store.js';
import {townHallStats} from './townHallSummary.js';
import {attackStatistics} from '../combat-statistics.js';
import { clanHref } from '../scouting.js';
import {roundComparison} from './cwlLineups.js';

export function phaseBadge(phase, kind, round, dashboard=false) {
    const cwl = kind === 'cwl' ? `<span class="badge gold">${tr("CWL")}${round ? tr(" · Round {0}", round) : ''}</span>` : dashboard?'<span class="badge gold">CW</span>':'';
    return `<span class="row-wrap">${cwl}${warPhaseStatusBadge(phase)}</span>`;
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
    const rows=players.map(identity).sort((a,b)=>(b.hall??0)-(a.hall??0)||a.name.localeCompare(b.name,locale));
    return ("<section class=\"card dashboard-round-departed\"><div class=\"raid-week-heading\"><div><h2 class=\"card-title down\">"+uiText("Kriegsteilnehmer haben den Clan verlassen")+"</h2>")+
        '<p class="card-sub">'+(season?uiText("CWL-Kader · gesamte Saison"):uiText("Offene Angriffe bleiben verpflichtend."))+'</p></div><span class="badge loss">'+rows.length+(" "+uiText("Spieler")+"</span></div>")+
        '<div class="dashboard-departed-players">'+rows.map(m=>playerCardHtml({name:m.name,tag:m.tag,th:m.hall,className:'dashboard-departed-player',tone:'loss',resultHtml:'<span class="badge loss">'+esc(uiText("Ausgetreten"))+'</span>'})).join('')+'</div></section>';
}

export function dashboardOpponentRosterHtml({opponent,warId,roster=[],subtitle='',containerId=null}){
    const title=uiText("Gegnerkader")+(opponent?' · '+esc(opponent.name):'');
    const label=subtitle||(roster.length?uiText("Spielaufstellung"):uiText("Keine Aufstellung verfügbar"));
    return '<section class="card dashboard-opponent-roster"><div class="card-head"><div><h2 class="card-title">'+title+'</h2><p class="card-sub">'+esc(label)+'</p></div>'+
        (opponent?.tag?'<a class="btn" href="'+esc(clanHref(opponent.tag,warId))+("\">"+uiText("Clanprofil")+"</a>"):'')+'</div>'+
        (roster.length?'<div '+(containerId?'id="'+esc(containerId)+'"':'data-round-enemy')+'></div>':'<p class="note">'+(opponent?uiText("Keine Kaderdaten erfasst."):uiText("Gegnerclan noch nicht bekannt."))+'</p>')+'</section>';
}

function dashboardAttackUsage(war,phase){
    const pending=['future','preparation'].includes(phase);
    const total=war.teamSize?war.teamSize*(war.attacksPerMember??(war.kind==='regular'?2:1)):null;
    return ("<div class=\"dashboard-war-usage\"><div class=\"dashboard-war-metric-label\">"+uiText("Angriffsnutzung")+"</div><div class=\"cw-hero-progress\">")+
        [[war.clan,'scout-own'],[war.opponent,'scout-enemy']].map(([side,cls])=>{
            const used=pending?0:side?.attacks;
            const known=Number.isInteger(used)&&total>0&&used>=0&&used<=total;
            return '<div><div class="scout-bar-track">'+(known&&!pending?'<i class="'+cls+'" style="width:'+100*used/total+'%"></i>':'')+'</div>'+
                '<div class="dashboard-war-usage-label"><strong>'+(pending?uiText("Nicht begonnen"):known?used+' / '+total:'—')+'</strong></div></div>';
        }).join('')+'</div></div>';
}

const dashboardPhaseHtml=(war,phase,prediction)=>'<div class="dashboard-round-phase-slot">'+prediction+dashboardAttackUsage(war,phase)+'</div>';

const dashboardMetricRow=(label,a,b)=>'<div class="dashboard-war-metric"><strong>'+a+'</strong><span class="note">'+label+'</span><strong>'+b+'</strong></div>';

/** One scoreboard for CW, actual CWL and forecast CWL. The data source
 * changes, not the order or geometry of the displayed metrics. */
function unifiedWarHero({war,phase,roundData=null,forecast=undefined,forecastSource=null,title='',link=false,overview=true,season=null}){
    const upcoming=phase==='future'||phase==='preparation',future=phase==='future';
    const fixedForecast=upcoming||phase==='inWar'?forecast?.available&&!forecast.observed?forecast:null:null;
    const result=phase==='ended'?warResult(war):null;
    const own=war.clan,enemy=war.opponent;
    const comparisonWar=roundData?{...war,clan:{...own,members:roundData.own},opponent:{...enemy,members:roundData.enemy}}:war;
    const score=(side,key)=>upcoming?Number.isFinite(fixedForecast?.[key]?.mean)?num(fixedForecast[key].mean,1):'—':Number.isFinite(side?.stars)?num(side.stars):'—';
    const dest=(side,key)=>{const n=upcoming?fixedForecast?.[key]?.dest:side?.destructionPercentage;return Number.isFinite(n)?num(n,1)+'%':'—';};
    const source=forecastSource||(future?(forecast?.opponents?.length>1?uiText("Planung · mehrere Gegnerszenarien"):uiText("Planung · voraussichtliche Aufstellungen")):phase==='inWar'?uiText("Live-Prognose"):(uiText("Vorbereitung ·")+" ")+(roundData?.ownSource==='released'?uiText("freigegebener Kader"):uiText("Spielaufstellung")));
    const registered=(store.cwl||[]).find(s=>s.season===(war.season||season))?.group?.clans||[];
    const team=(side,right=false)=>{
        const type=right?roundData?.enemySource:roundData?.ownSource;
        const sub=type==='released'?uiText("Freigegebener Kader"):future||upcoming&&type==='forecast'?tr('Estimated lineup'):type==='partial'?uiText("Teilweise erfasst"):type==='unknown'?uiText("Aufstellung offen"):war.teamSize?war.teamSize+(" "+uiText("Spieler")):'';
        return clanIdentityHtml(side,{variant:'team',className:right?(side?.tag?'right scout-clan-link':'right'):'',registered,href:right&&side?.tag?clanHref(side.tag,war.id||season):null,linkTitle:right&&side?.tag?tr('Open clan profile'):'',fallback:tr('Opponent not yet known'),subtitle:side?.tag?sub:''});
    };
    const resolved=future||roundData&&['preparation','inWar'].includes(phase);
    const probability='<div class="prob" '+(future?'data-cwl-hero-prob="'+war.round+'"':resolved?'':'data-prediction="'+esc(war.id)+'"')+'>'+dashboardForecastHtml(resolved?fixedForecast:null,forecast===undefined?uiText("Prognose wird berechnet …"):source,true,result,upcoming)+'</div>';
    const target=phase==='preparation'&&war.startTime?+parseCoc(war.startTime):phase==='inWar'&&war.endTime?+parseCoc(war.endTime):null;
    const time=Number.isFinite(target)?(phase==='preparation'?tr('Battle starts in'):tr('Ends in'))+' <span data-countdown="'+target+'">'+countdown(target)+'</span>':future?tr('Not started'):war.endTime?fmtDate(parseCoc(war.endTime)):'—';
    const badge=phaseBadge(future?'future':phase,war.kind,war.round,true);
    const size=war.teamSize?war.teamSize+' v '+war.teamSize:'—';
    const scoreLabel=upcoming?tr('Expected final score'):phase==='ended'?resultBadge(result):phase==='unconfirmed'?uiText("Endstand unbestätigt"):uiText("Aktueller Stand");
    return '<section class="card war-hero'+(future?' cwl-future-hero':'')+' dashboard-unified-war'+'"'+(!future&&war.id?' data-war-hero-id="'+esc(war.id)+'"':'')+' aria-label="'+esc(title||tr('War against {0}',enemy?.name||'—'))+'">'+
        '<div class="war-hero-top"><div class="row-wrap">'+badge+'</div><span class="countdown">'+time+'</span></div>'+
        '<div class="scoreboard">'+team(own)+'<div class="score"><p class="score-num '+(result==='win'?'up':result==='loss'?'down':'')+'"'+(future?' data-cwl-hero-score="'+war.round+'"':'')+'>'+score(own,'us')+'<span class="muted"> – </span>'+score(enemy,'them')+'</p>'+
        '<div class="score-sub">'+scoreLabel+'</div><p class="score-sub"'+(phase==='preparation'?' data-prep-dest':future?' data-cwl-hero-dest="'+war.round+'"':'')+'>'+dest(own,'us')+' · '+dest(enemy,'them')+'</p><p class="score-sub">'+size+'</p></div>'+team(enemy,true)+'</div>'+
        dashboardPhaseHtml(war,phase,probability)+(overview?overviewWarComparison(comparisonWar,phase,forecast,true):'')+
        (link&&!future?'<div class="prob" style="padding-top:0;border-top:0"><a class="btn" href="#/wars/'+encodeURIComponent(war.id)+'">'+tr('Open war details')+'</a></div>':'')+'</section>';
}

/**
 * Scoreboard card for one war. Countdown elements update via startCountdowns().
 * `review`: also show the pre-war prediction once the war has ended (war detail).
 */
export function warHero(war, {link=true,title='',overview=false,forecast=undefined,roundData=null,forecastSource=null}={}) {
    return unifiedWarHero({war,phase:warPhase(war),roundData,forecast,forecastSource,title,link,overview});
}

export function dashboardWarDetailsHtml(war,{projected=false,comparison=null,roundData=null,season=null,round=null}={}){
    if(roundData){
        const data=roundData,actual=data.war;
        const odds=cwlRoundOdds({war:actual,clan:war.clan,opponent:data.opponent,own:data.own,enemy:data.enemy,round,season});
        return ("<details class=\"card overview-context dashboard-war-details\"><summary>"+uiText("Aufstellungen &amp; Kriegsdetails")+"</summary>")+cwlMatchupListHtml({comparison:data.comparison,war:actual,clan:war.clan,opponent:data.opponent,tactic:data.tactic,ownSource:data.ownSource,enemySource:data.enemySource,phase:data.phase,odds})+'</details>';
    }

    if(war.kind!=='cwl'&&!projected){let odds=null;try{odds=memberOdds(war);}catch{}return ("<details class=\"card overview-context dashboard-war-details\"><summary>"+uiText("Aufstellungen &amp; Kriegsdetails")+"</summary>")+cwMatchupListHtml(war,{odds})+'</details>';}
    const phase=projected?'future':warPhase(war),size=war.teamSize||Math.max(war.clan.members?.length||0,war.opponent.members?.length||0);
    const slots=comparison??roundComparison(projected?{fixed:false,scenarios:[{tag:war.opponent?.tag,players:war.opponent?.members||[]}]}:{fixed:true,war},projected?war.clan.members||[]:[],size);
    const own=slots.rows.flatMap(r=>r.ours?[r.ours]:[]),enemy=slots.rows.flatMap(r=>r.enemy?[r.enemy]:[]);
    const actual=projected?null:war,odds=cwlRoundOdds({war:actual,clan:war.clan,opponent:war.opponent,own,enemy,round,season});
    return ("<details class=\"card overview-context dashboard-war-details\"><summary>"+uiText("Aufstellungen &amp; Kriegsdetails")+"</summary>")+cwlMatchupListHtml({comparison:slots,war:actual,clan:war.clan,opponent:war.opponent,ownSource:projected?'forecast':own.length===size?'actual':'partial',enemySource:slots.mode,phase,odds})+'</details>';
}

/** Future CWL matchup: same scoreboard layout, without invented live war data. */
export function futureCwlHero({round,clan,opponent,teamSize,season,ownRoster=[],enemyRoster=[],forecast=undefined,forecastSource=null,roundData=null}){
    return unifiedWarHero({war:{kind:'cwl',round,teamSize,clan:{...clan,members:ownRoster},opponent:{...opponent,members:enemyRoster}},phase:'future',forecast,forecastSource,season,roundData,title:tr('Round {0}',round)+' · '+tr('CWL forecast')});
}
export function futureCwlProbabilityHtml(r,{bar=false}={}){
    return dashboardForecastHtml(r?.available?r:null,uiText("Planung · voraussichtliche Aufstellungen"),bar,null,true);
}

function dashboardForecastHtml(p,source,bar=true,result=null,upcoming=false){
    const heading=("<div class=\"dashboard-forecast-head\"><strong>"+uiText("Prognose")+"</strong><span class=\"note\">")+esc(source)+'</span></div>';
    const value=(side,field,unit)=>Number.isFinite(side?.[field])?num(side[field],1)+unit:'—';
    const range=side=>Number.isFinite(side?.lo)&&Number.isFinite(side?.hi)?side.lo+'–'+side.hi+' ★':'—';
    return heading+(p?(bar?probBar(p,{result}):'')+probLegend(p,result):(bar?("<div class=\"prob-bar\" aria-label=\""+uiText("Prognose nicht verfügbar")+"\"></div>"):'')+probLegend({pWin:null,pDraw:null,pLoss:null}))+
        '<div class="dashboard-forecast-grid">'+dashboardMetricRow(uiText("Erwartete Sterne"),value(p?.us,'mean',' ★'),value(p?.them,'mean',' ★'))+
        dashboardMetricRow(uiText("Erw. Zerstörung"),value(p?.us,'dest',' %'),value(p?.them,'dest',' %'))+
        dashboardMetricRow(uiText("80-%-Intervall"),range(p?.us),range(p?.them))+'</div>';
}

/**
 * Fills [data-prediction] placeholders after first paint (the simulation takes a moment).
 * Live wars get the current prediction plus the one made before battle day;
 * on the war page (`detailed`) the chance is also charted through the war.
 */
// Keep analysis in the existing comparison module, not inside the fixed
// scoreboard geometry. Replays are explicitly reconstructed and lazy.
function mountOverviewWarAnalysis(root){
    if(store.session?.shared!==true)return;
    const mounted=new Set();
    for(const box of [...root.querySelectorAll('[data-war-analysis-id]'),...root.querySelectorAll('[data-war-hero-id]')]){
        if(box.querySelector('[data-shared-war-analysis]'))continue;
        const id=box.dataset.warAnalysisId||box.dataset.warHeroId;
        if(mounted.has(id))continue;
        mounted.add(id);
        if([...root.querySelectorAll('[data-shared-war-analysis]')].some(e=>e.dataset.sharedWarAnalysis===id))continue;
        const war=store.wars.find(w=>w.id===id)??store.cwl.flatMap(s=>s.wars||[]).find(w=>w.id===id);
        if(!war||!['inWar','ended','unconfirmed'].includes(warPhase(war)))continue;
        const disclosure=document.createElement('details');
        disclosure.className='war-analysis-detail';
        disclosure.dataset.sharedWarAnalysis=id;
        disclosure.innerHTML='<summary>'+uiText("Prognoseverlauf")+' · '+uiText("Rekonstruktion")+'</summary><div data-timeline></div>';
        disclosure.addEventListener('toggle',()=>{if(disclosure.open&&!disclosure.dataset.loaded){disclosure.dataset.loaded='true';drawTimeline(disclosure,war);}});
        if(box.dataset.warHeroId){disclosure.classList.add('card');box.after(disclosure);}else box.append(disclosure);
    }
}
export function fillPredictions(root, { detailed = false } = {}) {
    bindCwlOffense(root);
    mountOverviewWarAnalysis(root);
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
                    const source=['ended','unconfirmed'].includes(phase)?uiText("Vor Kampfbeginn · rekonstruiert"):phase==='inWar'?uiText("Live-Prognose"):uiText("Vorbereitung");
                    slot.innerHTML=dashboardForecastHtml(live??pre,source,true,phase==='ended'?warResult(war):null,phase==='preparation');
                }else if(live||pre){
                    slot.innerHTML=live?predictionHtml(live,war,detailed,pre,{bar:slot.hasAttribute('data-round-forecast-bar')}):reviewHtml(pre,war,detailed);
                }else{slot.innerHTML='';continue;}
                if(live&&phase==='preparation'){const hero=slot.closest('.war-hero');if(hero?.classList.contains('dashboard-unified-war')){const score=hero.querySelector('.score-num');if(score)score.textContent=num(live.us.mean,1)+' – '+num(live.them.mean,1);const dest=hero.querySelector('[data-prep-dest]');if(dest)dest.textContent=num(live.us.dest,1)+'% · '+num(live.them.dest,1)+'%';}const comparison=slot.closest('.war-hero')?.querySelector('.dashboard-war-comparison');if(comparison){const holder=document.createElement('div');holder.innerHTML=overviewWarComparison(war,phase,{...live,available:true},comparison.classList.contains('dashboard-round-comparison-slot'));comparison.replaceWith(holder.firstElementChild);}}
                const saved=store.warPlans?.plans?.[war.id];
                if(live&&detailed&&war.kind==='regular'&&saved&&!saved.frozen&&store.session?.shared===true){
                    const planned=predictWar(war,store.wars,{sims:war.teamSize>30?1200:2000,cwPlan:saved});
                    if(planned)(dashboard?slot.closest('.war-hero'):slot).insertAdjacentHTML(dashboard?'afterend':'beforeend',`<div class="scout-kpis cw-plan-metrics"><div class="scout-kpi"><span class="note">${uiText("Ohne feste Zielvorgaben")}</span><strong>${esc(chance(live.pWin,live.decided))}</strong><small class="note">${num(live.us.mean,1)} ${uiText("★ erwartet")}</small></div><div class="scout-kpi"><span class="note">${uiText("Mit veröffentlichtem Plan")}</span><strong>${esc(chance(planned.pWin,planned.decided))}</strong><small class="note">${num(planned.us.mean,1)} ${uiText("★ erwartet · verbindliche Ziele berücksichtigt")}</small></div></div>`);
                }
                if(detailed&&dashboard&&(live||pre)){
                    const detail=live||pre;
                    if(detail.inputs)slot.closest('.war-hero').insertAdjacentHTML('afterend','<section class="card war-analysis-detail">'+explainHtml(detail,war)+'</section>');
                }else if (detailed && phase !== 'preparation') drawTimeline(slot, war);
            } catch (e) {
                console.error(tr("Prediction failed"), e);
                slot.innerHTML=slot.closest(".dashboard-unified-war")?dashboardForecastHtml(null,tr("The prediction couldn’t be worked out for this war."),true):("<p class=\"note\">"+tr("The prediction couldn’t be worked out for this war.")+"</p>");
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
            ${outcomes.map(([k, f, , name, color]) => `<span class="${k === result ? 'hit' : ''}"><i style="background:var(${color})"></i>${name} <b>${Number.isFinite(p[f])?chance(p[f], p.decided):'—'}</b>${k === result ? CHECK : ''}</span>`).join('')}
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
        ${detailed ? `<details class="scout-more"><summary>${uiText("Prognoseverlauf")}</summary><div data-timeline></div></details>${explainHtml(p, war)}` : ''}`;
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
        if (series.length < 2) { box.innerHTML = '<p class="note">'+tr('No forecast')+'</p>'; return; }
        const timeOf = (t) => new Date(t).toLocaleString(undefined, { weekday: 'short', hour: 'numeric', minute: '2-digit' });
        const first = series[0].p, last = series[series.length - 1].p;
        const summary = `Win chance ${chance(first.pWin)} before battle, ${chance(last.pWin, last.decided)} ${ended ? `after ${series[series.length - 1].k} attacks; result: ${resultLabel[ended].toLowerCase()}` : 'now'}.`;
        box.innerHTML = `<div style="margin-top:14px">
                <p class="card-title" style="font-size:14px">${tr("Chances through the war")}</p>
                <div class="dashboard-detail-head"><strong>${tr("Before battle")}</strong><span></span><strong>${uiText("Aktueller Stand")}</strong></div>
                <div class="dashboard-forecast-grid">${dashboardMetricRow(tr("Win"),chance(first.pWin),chance(last.pWin,last.decided))}
                ${dashboardMetricRow(tr("Draw"),chance(first.pDraw),chance(last.pDraw,last.decided))}
                ${dashboardMetricRow(tr("Loss"),chance(first.pLoss),chance(last.pLoss,last.decided))}</div>
                ${ended?'<p class="note">'+tr("Stars")+': '+esc(war.clan.stars??'—')+' – '+esc(war.opponent.stars??'—')+'</p>':''}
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
export async function predictionRecord(wars, { limit = 10, cancelled = () => false, compare = false, comparePlan=false } = {}) {
    const list = wars.filter(w => warPhase(w) === 'ended' && completeWar(w)&&[w.clan,w.opponent].every(side=>Number.isInteger(side.stars)&&side.stars>=0&&side.stars<=3*w.teamSize&&Number.isFinite(side.destructionPercentage)&&side.destructionPercentage>=0&&side.destructionPercentage<=100)).sort((a, b) => +parseCoc(b.endTime)-+parseCoc(a.endTime)).slice(0, limit);
    const out = [];
    for (const war of list) {
        await yieldToPage();
        if (cancelled()) return null;
        const pre = prewarPrediction(war, store.wars,{model:'learned'});
        if (pre) {
            const legacy=compare?prewarPrediction(war,store.wars,{model:'legacy'}):null;
            const saved=store.warPlans?.plans?.[war.id];
            const planned=comparePlan&&preBattlePlan(war,saved)?prewarPrediction(war,store.wars,{model:"learned",cwPlan:saved}):null;
            out.push({ war, pre, legacy, planned, result: warResult(war) });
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
    const scoreBars=visual&&Number.isFinite(e.teamSize)&&e.teamSize>0?`<div class="cw-history-bars"><div><span>${uiText("Wir")}</span><div class="scout-bar-track"><i class="scout-own" style="width:${Number.isFinite(e.clanStars)?Math.min(100,100*e.clanStars/(e.teamSize*3)):0}%"></i></div><b>${e.clanStars??'—'} ★</b></div><div><span>${uiText("Gegner")}</span><div class="scout-bar-track"><i class="scout-enemy" style="width:${Number.isFinite(e.oppStars)?Math.min(100,100*e.oppStars/(e.teamSize*3)):0}%"></i></div><b>${e.oppStars??'—'} ★</b></div><p class="note">${uiText("Zerstörung:")} ${Number.isFinite(e.clanDest)?num(e.clanDest,1)+'%':'—'} : ${Number.isFinite(e.oppDest)?num(e.oppDest,1)+'%':'—'} · ${e.id?uiText("Kriegsdetails"):uiText("Öffentliches Kriegslog")}</p></div>`:'';
    const inner = `
        ${clanBadgeHtml(e.opponent,{variant:'compact',className:'th-sm'})}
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

// Keep on-demand measurements separate from historical prediction inputs.
const recentCwlProfiles=new Map();
const profileAge=6*86400000;
function scoresAt(profiles,cutoff){
    const latest=new Map();
    for(const p of profiles){
        const at=Date.parse(p.at),key=p.tag+'|'+p.th;
        if(Number.isFinite(p.score)&&p.score>=0&&p.score<=100&&at<=cutoff&&cutoff-at<=profileAge&&at>(latest.get(key)?.at??-Infinity)){
            latest.set(key,{at,score:p.score});
        }
    }
    return latest;
}

function comparisonScores({rosters,phase,start,kind}){
    const now=Date.now(),profiles=store.matchupProfiles||[];
    const latest=scoresAt(profiles,phase==='ended'?+parseCoc(start):now);
    // Compare both sides at the same point in time. Keep even partial historical evidence.
    if(kind!=='cwl'||phase!=='ended'||rosters.some(side=>side.some(([tag,th])=>latest.has(tag+'|'+th)))){
        return {latest,current:false};
    }
    return {latest:scoresAt([...profiles,...recentCwlProfiles.values()],now),current:true};
}

export function offenseComparisonHtml(input){
    const {rosters,size,phase,start}=input;
    const pending=phase==='preparation'&&+parseCoc(start)>Date.now();
    const {latest,current}=comparisonScores(input);
    const de=language==='de';
    const sides=rosters.map((members,i)=>{
        const values=members.map(([tag,th])=>latest.get(tag+'|'+th)?.score).filter(Number.isFinite);
        const count=values.length;
        const mean=count?values.reduce((sum,n)=>sum+n,0)/count:null;
        const coverage='<small class="note">('+count+'/'+size+')</small>';
        const waiting=i===1&&pending&&members.length>0&&count<members.length;
        const text=count?num(mean,1)+' % '+coverage:current&&members.length?'— '+coverage:waiting?'<small>'+uiText("Erfassung läuft")+' '+coverage+'</small>':'—';
        return {text,ratio:mean===null?null:mean/100,waiting};
    });
    const label=uiText("Offensivausbau");
    const html=warComparisonMetricHtml(label,sides[0].text,sides[1].text,sides[0].ratio,sides[1].ratio,'dashboard-war-metric');
    if(current){
        const caption='<span>'+label+'</span><small>'+(de?'Aktueller Stand':'Current data')+'</small>';
        const hint=de?'Keine Messung vor Kampfbeginn. Aktuelle Profile der damaligen Aufstellung, höchstens sechs Tage alt und mit gleicher TH-Stufe.':'No pre-war measurements. Current profiles of the original lineup, up to six days old at the same TH.';
        const action=input.id&&store.session&&store.session.role!=='guest'&&rosters[1].some(([tag,th])=>tag&&th&&!latest.has(tag+'|'+th));
        const control=action?`<button type="button" class="cwl-offense-load" data-cwl-offense="${esc(JSON.stringify(input))}" aria-label="${de?'Aktuelle Gegnerprofile nachladen':'Load current opponent profiles'}">${caption.replace("</small>"," ↻</small>")}</button>`:caption;
        return html.replace('<span class="note">'+esc(label)+'</span>',()=>`<span class="note cwl-offense-now" title="${esc(hint)}">${control}</span>`);
    }
    // Preserve the exact comparison roster when refreshing an open plan in place.
    return sides[1].waiting?html.replace('<div ', '<div data-pending-offense="'+esc(JSON.stringify(input))+'" '):html;
}

function bindCwlOffense(root){
    for(const button of root.querySelectorAll('[data-cwl-offense]')){
        if(button.onclick)continue;
        button.onclick=async()=>{
            if(button.disabled||store.session?.role==='guest')return;
            const input=JSON.parse(button.dataset.cwlOffense);
            const {latest,current}=comparisonScores(input);
            if(!current)return;
            const missing=input.rosters[1].filter(([tag,th])=>tag&&th&&!latest.has(tag+'|'+th));
            button.disabled=true;
            button.textContent=language==='de'?'Lädt …':'Loading …';
            let loaded=0;
            // Use the existing read-only, war-scoped endpoint. Never write a historical score.
            for(let i=0;i<missing.length&&button.isConnected;i+=3){
                await Promise.allSettled(missing.slice(i,i+3).map(async ([tag,th])=>{
                    const res=await fetch('api/scouting/live-opponent/'+encodeURIComponent(tag)+'?'+new URLSearchParams({war:input.id}),{cache:'no-store'});
                    if(!res.ok)return;
                    const p=await res.json();
                    if(p.tag!==tag||p.offense?.th!==th||!Number.isFinite(p.offense.score))return;
                    recentCwlProfiles.set(tag,{tag,th,score:p.offense.score,at:p.fetchedAt});
                    loaded++;
                }));
            }
            if(!button.isConnected)return;
            const row=button.closest('.war-compare-metric');
            const parent=row.parentElement;
            row.outerHTML=offenseComparisonHtml(input);
            bindCwlOffense(parent);
            const retry=parent.querySelector('[data-cwl-offense]');
            if(retry&&loaded<missing.length){
                retry.querySelector('small').textContent=language==='de'?'Aktuell · Lücken':'Current · Gaps';
            }
        };
    }
}

export function overviewWarComparison(war,phase,forecast=null,dashboard=false){
    const sides=[war.clan,war.opponent],th=sides.map(s=>townHallStats(s.members||[]));
    const stats=sides.map(s=>attackStatistics((s.members||[]).flatMap(m=>(m.attacks||[]).map(a=>({...a,destruction:a.destructionPercentage})))));
    const format=v=>v==null?'—':num(v,1);
    const row=(label,a,b,x,y)=>warComparisonMetricHtml(label,a,b,x,y,'dashboard-war-metric');
    const upcoming=['future','preparation'].includes(phase);
    const rosters=sides.map(side=>(side.members||[]).map(m=>[m.tag,m.townhallLevel??m.townHallLevel??m.th]));
    const offense=offenseComparisonHtml({rosters,size:war.teamSize,phase,start:war.startTime,kind:war.kind,id:war.id});
    const metrics=upcoming?[forecast?.us,forecast?.them]:stats.map((stat,i)=>Number.isInteger(sides[i].attacks)&&stat.used===sides[i].attacks?stat:null);
    return '<div class="dashboard-war-comparison'+(dashboard?' dashboard-round-comparison-slot':'')+("\"><div class=\"dashboard-war-metric-label\">"+uiText("Kadervergleich")+"</div>")+
        row(uiText("Ø TH"),...th.map(t=>war.teamSize&&t.known===war.teamSize?format(t.average):'—'),...th.map(t=>war.teamSize&&t.known===war.teamSize?t.average/18:null))+
        offense+
        row(upcoming?uiText("Ø Sterne / Angriff · Prognose"):uiText("Ø Sterne / Angriff"),...metrics.map(t=>format(t?.avgStars)),...metrics.map(t=>Number.isFinite(t?.avgStars)?t.avgStars/3:null))+
        row(upcoming?uiText("Dreierquote · Prognose"):uiText("Dreierquote"),...metrics.map(t=>Number.isFinite(t?.tripleRate)?num(t.tripleRate*100,1)+'%':'—'),...metrics.map(t=>t?.tripleRate))+'</div>';
}
