import {clanBadgeHtml} from './clanCard.js';
import {playerIdentityHtml} from './playerCard.js';
import {townHallStats,rosterDistributionHtml} from './townHallSummary.js';
import {uiText} from '../i18n.js';
import {backHref,backLabel,viewState} from '../navigation-state.js';
import {forecastAttackHistory,defenseRisk} from '../matchup-history.js';
import {riskBadge} from './rushRisk.js';
import {leagueDisplay} from '../league-display.js';
import { t as tr } from '../i18n.js';
import { store } from '../store.js';
import { esc,  thImg, icons, num, warResult, parseCoc, warPhase } from '../util.js';
import {openLiveOpponent,rememberOpponentPerformance,cachedOpponentPerformance} from './liveOpponent.js';
import {memberOdds,predictWar} from '../predict.js';
import {warAttackSlots} from '../combat-statistics.js';
import { seg, bindToggle, select, bindSelect } from '../ui.js';
import { fetchClanProfile, loadOffense, rushBadge, RUSH_GREEN_MIN, offenseDetails, trackedPerformance, currentScouting } from '../scouting.js';

const percent=n=>Number.isFinite(n)&&n>=0&&n<=1?num(n*100,1)+'%':'—';
export const destructionPercent=n=>Number.isFinite(n)&&n>=0&&n<=100?num(n,1)+'%':'—';
const normalize=m=>({...m,townHallLevel:m.townHallLevel??m.townhallLevel});
const avgTh=rows=>{
    const known=rows.filter(m=>Number.isFinite(m.townHallLevel));
    return known.length?num(known.reduce((s,m)=>s+m.townHallLevel,0)/known.length,1):'—';
};
const distribution=rows=>{
    const stats=townHallStats(rows);
    return (rosterDistributionHtml(stats)||'<p class="note">'+tr('No data')+'</p>')+(stats.unknown?'<p class="note">'+tr('Town Hall unknown for {0} members',stats.unknown)+'</p>':'');
};
export function render(root,{tag,context,openProfile=openLiveOpponent}){
    let alive=true, profiles={}, status='loading', scope='clan', sort='position', filter='all', selected=null, generation=0;
    const allWars=[...store.wars,...store.cwl.flatMap(s=>s.wars||[])];
    const defenseHistory=forecastAttackHistory(allWars,new Date().toISOString(),{archiveWars:store.archiveWars,matchupProfiles:store.matchupProfiles}), defenseCache=new Map();
    const defenseFor=m=>{const key=m.tag+'|'+m.townHallLevel;if(!defenseCache.has(key))defenseCache.set(key,defenseRisk(defenseHistory,m.tag,m.townHallLevel));return defenseCache.get(key);};
    const war=allWars.find(w=>w.id===context&&(w.clan?.tag===tag||w.opponent?.tag===tag));
    const season=store.cwl.find(s=>s.season===(war?.season||context));
    const side=war&&(war.clan?.tag===tag?war.clan:war.opponent);
    const registered=season?.group?.clans?.find(c=>c.tag===tag);
    const historical=allWars.filter(w=>w.clan?.tag===tag||w.opponent?.tag===tag).sort((a,b)=>String(b.endTime||'').localeCompare(String(a.endTime||'')));
    const historicalSide=historical.map(w=>w.clan.tag===tag?w.clan:w.opponent).find(c=>c.members?.length);
    const savedProfile=historical.find(w=>w.opponentProfile?.tag===tag)?.opponentProfile;
    const logged=(store.history?.warlog||[]).filter(w=>w.opponent?.tag===tag&&['win','lose','tie'].includes(w.result)&&(w.attacksPerMember||2)===2);
    const fallback={...(logged[0]?.opponent||{tag,name:tag}),...historicalSide,...savedProfile,...registered,...side};
    let clan={...fallback,memberList:[]}, liveRoster=[], loaded=new Set(), resultKey=null;
    let warRoster=(side?.members?.length?side.members:!war?historicalSide?.members||[]:[]).map(normalize);
    const observedCwl=season ? [...new Map((season.wars||[]).slice().sort((a,b)=>(a.round||0)-(b.round||0)).flatMap(w=>{
        const s=w.clan?.tag===tag?w.clan:w.opponent?.tag===tag?w.opponent:null;
        return (s?.members||[]).map(m=>[m.tag,normalize(m)]);
    })).values()] : [];
    const cwlRoster=(registered?.members?.length?registered.members:observedCwl).map(normalize);
    const perf=trackedPerformance(allWars,tag,season?.season||null,{nominal:true});
    const external=new Map(warRoster.flatMap(m=>{const r=cachedOpponentPerformance(m.tag);return r?[[m.tag,r]]:[]}));
    const eligible=!!war?.id&&tag!==store.clan?.tag&&war.ours!==false;
    const statsFor=m=>external.get(m)?.stats??perf.get(m);
    const historyLabel=m=>{const e=external.get(m);return e?.stats?(e.stale||e.unavailable?uiText("Archiv · teilweise verfügbar"):'Archiv · 90 Tage'):e?.unavailable?uiText("Archiv nicht verfügbar"):eligible&&!e&&warRoster.some(x=>x.tag===m)?uiText("Kriegshistorie wird geladen…"):uiText("Keine Kriegshistorie");};
    const current=currentScouting(war,tag);
    let odds=null,forecast=null;try{if(war&&war.ours!==false){odds=memberOdds(war);if(war.startTime&&war.endTime)forecast=predictWar(war,store.wars,{sims:war.teamSize>30?1200:2000});}}catch{}
    const [ownSide,enemySide]=war?[side,side===war.clan?war.opponent:war.clan]:[null,null];
    if(warRoster.length) scope='war'; else if(cwlRoster.length)scope='cwl';
    const rowsNow=()=>scope==='war'?warRoster:scope==='cwl'?cwlRoster:liveRoster;
    const back=context==='history'?'#/wars/history':context==='overview'?'#/':war?'#/wars/'+encodeURIComponent(war.id):season?'#/cwl/'+encodeURIComponent(season.season):'#/wars';
    root.innerHTML=`<a class="back-link" href="${esc(backHref(back))}">${icons.back}${backLabel(context==='history'?uiText("Kriegshistorie"):context==='overview'?tr('Overview'):war?tr('War details'):season?'CWL':'CW',tr('Back'))}</a>
        <div class="page-head"><div class="row clan-card-identity"><span id="scoutBadge">${clanBadgeHtml(clan,{variant:'header',size:'medium'})}</span><div class="min-w-0"><h1 class="page-title" id="scoutName">${esc(clan.name)}</h1><div id="scoutLeagues" class="row-wrap"></div><p class="page-sub" id="scoutSubtitle">${esc(tag)}</p></div></div></div>
        <div class="stack">
            <section class="card scout-history"><h2 class="card-title">${uiText("Historische Kampfleistung")}</h2><div id="scoutKpis" class="scout-kpis"></div><div id="scoutLogNote" class="note"></div><div id="scoutResults"></div></section>
            <div id="scoutWar"></div><section class="card"><h2 class="card-title">${uiText("Taktische Einschätzung")}</h2><div id="scoutInsights"></div></section>
            <section class="card"><div class="card-head"><div><h2 class="card-title">${tr('Roster')}</h2><p class="card-sub">${tr('Live offense levels; historical war lineups are shown separately.')}</p><p class="card-sub">${eligible?uiText("Spielerleistung: letzte 90 Tage (CW und CWL, clanübergreifend); lokale Daten als Rückfall."):season?tr('Player statistics: selected CWL season {0}',esc(season.season)):tr('Player statistics: all recorded CW and CWL')}</p></div></div>
                <div id="scoutScopeControls">${seg('scoutScope',tr('Roster'),[{value:'clan',label:tr('Clan members')},...(warRoster.length?[{value:'war',label:war?tr('War lineup'):uiText("Letzter erfasster Kriegskader")}]:[]),...(cwlRoster.length?[{value:'cwl',label:tr(registered?.members?.length?'CWL registered roster':'Observed CWL roster')}]:[])],scope,{submenu:true})}</div>
                <div class="scout-structure"><div><h3 class="card-title">${uiText("TH-Verteilung")}</h3><div id="scoutDistribution" class="scout-ths"></div></div><div><h3 class="card-title">${uiText("Offensiver Ausbauzustand")}</h3><div id="scoutRush"></div></div></div><div class="controls">${seg('scoutFilter',uiText("Spielerfilter"),[{value:'all',label:uiText("Alle")},{value:'strong',label:uiText("Starke Angreifer")},{value:'rush',label:uiText("Rush-Verdacht")}],'all')}${select('scoutSort',uiText("Sortierung"),[{value:'position',label:'Kartenposition / TH'},{value:'stars',label:uiText("Ø Sterne")},{value:'triples',label:uiText("Dreisternequote")},{value:'usage',label:uiText("Angriffsquote")},{value:'offense',label:uiText("Offensiver Ausbaugrad")}],sort)}</div><p id="scoutProgress" class="note" aria-live="polite"></p><div id="scoutDetails"></div><div id="scoutTable" class="scout-roster-cards"></div>
                <p class="note">${uiText("Bestätigte Angriffe auch aus unvollständigen Kriegsdaten. Teilnahme und verpasste Angriffe nur bei vollständiger Angriffserfassung.")}</p>
            </section>

        </div>`;
    const el=id=>root.querySelector('#'+id);
    function draw(){
        const rows=rowsNow();
        const completed=allWars.filter(w=>w.state==='warEnded'&&w.kind==='regular'&&(w.clan?.tag===tag||w.opponent?.tag===tag));
        const distinct=[...new Map(completed.map(w=>[w.id,w])).values()];
        const logOnly=logged.filter(l=>!distinct.some(w=>Math.abs(+parseCoc(w.endTime)- +parseCoc(l.endTime))<3600000));
        const count=distinct.length+logOnly.length;
        const sideOf=w=>w.clan.tag===tag?w.clan:w.opponent;
        const knownSlots=distinct.map(w=>({w,s:sideOf(w),slots:warAttackSlots(w,sideOf(w))})).filter(x=>x.slots.remaining!==null);
        const destruction=[...distinct.map(w=>sideOf(w).destructionPercentage),...logOnly.map(w=>w.opponent.destructionPercentage)].filter(v=>Number.isFinite(v)&&v>=0&&v<=100);
        const logUsage=logOnly.filter(w=>Number.isInteger(w.teamSize)&&w.teamSize>0&&Number.isInteger(w.opponent.attacks)&&w.opponent.attacks>=0&&w.opponent.attacks<=w.teamSize*2).map(w=>w.opponent.attacks/(w.teamSize*2));
        const usage=[...knownSlots.map(x=>x.s.attacks/(x.w.teamSize*x.slots.limit)),...logUsage];
        const localRecent=count?{wars:count,wins:distinct.filter(w=>warResult(w)===(w.clan.tag===tag?'win':'loss')).length+logOnly.filter(w=>w.result==='lose').length,attackUsage:usage.length?usage.reduce((a,b)=>a+b,0)/usage.length:null,attackUsageWars:usage.length,destruction:destruction.length?destruction.reduce((a,b)=>a+b,0)/destruction.length:null,destructionWars:destruction.length}:null;
        const recent=clan.recent||localRecent, logSource=clan.recent?uiText("öffentliches Log"):uiText("lokal erfasst · direkte Begegnungen");
        const compareBar=(label,a,b,max,format,sub='')=>{
            const bar=(v,cls)=>`<div class="scout-bar-track"><i class="${cls}" style="width:${Number.isFinite(v)?Math.max(0,Math.min(100,100*v/max)):0}%"></i></div>`;
            return `<div class="scout-compare-metric"><strong>${label}</strong><div class="scout-dual-bar"><b>${format(a)}</b>${bar(a,'scout-own')}${bar(b,'scout-enemy')}<b>${format(b)}</b></div>${sub?'<small class="note">'+sub+'</small>':''}</div>`;
        };
        const compareSide=s=>{const slots=warAttackSlots(war,s,{preparation:war.state==='preparation'});return {remaining:slots.remaining,roster:(s.members||[]).map(normalize)};};
        const compareHistory=s=>{
            const cutoff=Date.now()-90*86400000;
            const filtered=allWars.filter(w=>w.state==='warEnded'&&w.kind===war.kind&&w.id!==war.id&&(!war.season||w.season===war.season)&&+parseCoc(w.endTime)>=cutoff);
            const stats=[...trackedPerformance(filtered,s.tag,null,{nominal:true}).values()];
            const used=stats.reduce((n,x)=>n+x.used,0), available=stats.reduce((n,x)=>n+x.available,0);
            return {used,available,destruction:used?stats.reduce((n,x)=>n+x.destruction,0)/used:null,avg:used?stats.reduce((n,x)=>n+x.stars,0)/used:null,p3:used?stats.reduce((n,x)=>n+x.triples,0)/used:null,usage:available?stats.reduce((n,x)=>n+x.knownUsed,0)/available:null};
        };
        el('scoutWar').innerHTML=war?(()=>{
            const us=compareSide(enemySide),them=compareSide(ownSide),a=compareHistory(enemySide),b=compareHistory(ownSide);
            const offense=roster=>{const values=roster.map(m=>{const p=profiles[m.tag];if(p?.th===m.townHallLevel&&Number.isFinite(p.score))return p.score;return [...(store.matchupProfiles||[])].filter(p=>p.tag===m.tag&&p.th===m.townHallLevel&&Number.isFinite(p.score)&&Date.parse(p.at)<=Date.now()).sort((a,b)=>Date.parse(b.at)-Date.parse(a.at))[0]?.score;}).filter(Number.isFinite);return {value:values.length?values.reduce((n,x)=>n+x,0)/values.length:null,n:values.length};};
            const ownIsClan=enemySide.tag===war.clan.tag, phase=warPhase(war);
            const live=['preparation','inWar'].includes(phase), f=live?forecast:null;
            const fmt=v=>Number.isFinite(v)?num(v,1):'—', fmt2=v=>Number.isFinite(v)?num(v,2):'—';
            const oa=offense(us.roster),ob=offense(them.roster);
            const th=r=>{const n=r.filter(m=>Number.isFinite(m.townHallLevel));return n.length?n.reduce((v,m)=>v+m.townHallLevel,0)/n.length:null;};
            const win=f?(ownIsClan?f.pWin:f.pLoss):null,loss=f?(ownIsClan?f.pLoss:f.pWin):null;
            return `<div class="stack">
            <section class="card scout-war-summary"><h2 class="card-title">${live?uiText("Aktueller Krieg"):uiText("Kriegsergebnis")} · ${war.kind==='cwl'?'CWL':'CW'}</h2>
            <div class="scout-score-line"><div><strong>${esc(enemySide.name||uiText("Eigener Clan"))}</strong><b>${enemySide.stars??'—'} ★</b><span>${destructionPercent(enemySide.destructionPercentage)}</span><small>${us.remaining??'—'} ${phase==='ended'?uiText("verpasste"):uiText("offene")} ${uiText("Angriffe")}</small></div><span class="note">:</span><div><strong>${esc(ownSide.name||uiText("Gegner"))}</strong><b>${ownSide.stars??'—'} ★</b><span>${destructionPercent(ownSide.destructionPercentage)}</span><small>${them.remaining??'—'} ${phase==='ended'?uiText("verpasste"):uiText("offene")} ${uiText("Angriffe")}</small></div></div>
            ${f?`<div class="scout-forecast"><h3 class="card-title">${uiText("Siegprognose")}</h3><div class="scout-forecast-labels"><b>${percent(win)}</b><span>${uiText("Unentschieden")} ${percent(f.pDraw)}</span><b>${percent(loss)}</b></div><div class="scout-probability"><i class="scout-own" style="width:${win*100}%"></i><i style="width:${f.pDraw*100}%"></i><i class="scout-enemy" style="width:${loss*100}%"></i></div>${compareBar(uiText("Erwartete Sterne"),(ownIsClan?f.us:f.them).mean,(ownIsClan?f.them:f.us).mean,f.maxStars,fmt,(uiText("Maximal")+" ")+f.maxStars+(" "+uiText("Sterne")))}<p class="note">${uiText("Gemeinsame Kriegsprognose · keine separate Berechnung.")}</p></div>`:''}</section>
            <section class="card"><h2 class="card-title">${uiText("Direkter Kräftevergleich")}</h2><p class="card-sub">${uiText("Historische Leistung · abgeschlossene")} ${war.kind==='cwl'?'CWL':'CW'} ${uiText("der letzten 90 Tage")}${war.season?(" "+uiText("· gewählte Saison")):''}</p>
            <div class="scout-legend"><span><i class="scout-own"></i>${esc(enemySide.name||uiText("Eigener Clan"))}</span><span><i class="scout-enemy"></i>${esc(ownSide.name||uiText("Gegner"))}</span></div>
            ${compareBar(uiText("Angriffsquote"),a.usage,b.usage,1,percent,a.available+' / '+b.available+(" "+uiText("erfasste Angriffsplätze")))}
            ${compareBar(uiText("Dreisternequote"),a.p3,b.p3,1,percent,a.used+' / '+b.used+(" "+uiText("bestätigte Angriffe")))}
            ${compareBar(uiText("Ø Sterne pro Angriff"),a.avg,b.avg,3,fmt2)}
            ${compareBar(uiText("Ø Zerstörung pro Angriff"),a.destruction,b.destruction,100,destructionPercent)}
            <p class="card-sub">${uiText("Aktuelle Kriegskader ·")} ${us.roster.length} : ${them.roster.length} ${uiText("Spieler")}</p>
            ${compareBar(uiText("Ø offensiver Ausbaugrad"),oa.value,ob.value,100,destructionPercent,oa.n+'/'+us.roster.length+' · '+ob.n+'/'+them.roster.length+(" "+uiText("bewertet")))}
            ${compareBar(uiText("Ø TH"),th(us.roster),th(them.roster),Math.max(1,...[...us.roster,...them.roster].map(m=>m.townHallLevel||0)),fmt)}
            <details class="scout-more"><summary>${uiText("TH-Verteilung beider Kader")}</summary><div class="scout-compare-distributions"><div><h3 class="card-title">${esc(enemySide.name||uiText("Eigener Clan"))}</h3>${distribution(us.roster)}</div><div><h3 class="card-title">${esc(ownSide.name||uiText("Gegner"))}</h3>${distribution(them.roster)}</div></div></details></section></div>`;
        })():'';


        el('scoutName').textContent=clan.name||tag;
        el('scoutBadge').innerHTML=clanBadgeHtml(clan,{variant:'header',size:'medium',registered:registered?[registered]:[]});
        el('scoutSubtitle').textContent=tag+' · '+tr('Level {0}',clan.clanLevel??'—')+(clan.memberList?.length?' · '+tr('{0} members',clan.memberList.length):'')+(clan.rosterIsSample?' · '+tr('Demo roster'):'');
        const rated=rows.filter(m=>Number.isFinite(profiles[m.tag]?.score)&&profiles[m.tag].th===m.townHallLevel);
        const rushed=rated.filter(m=>profiles[m.tag].score<RUSH_GREEN_MIN).length;
        el('scoutLeagues').innerHTML=[clan.warLeague?leagueDisplay(clan.warLeague,'cwl',24):'',clan.capitalLeague?leagueDisplay(clan.capitalLeague,'capital',24):''].filter(Boolean).join('');
        const uniqueStats=[...perf.values()], attacks=uniqueStats.reduce((s,m)=>s+m.used,0), triples=uniqueStats.reduce((s,m)=>s+m.triples,0), stars=uniqueStats.reduce((s,m)=>s+m.stars,0);
        const tile=(label,value,sub,ratio)=>`<div class="scout-kpi"><span class="note">${label}</span><strong>${value}</strong>${Number.isFinite(ratio)?`<div class="scout-bar-track"><i class="scout-own" style="width:${Math.max(0,Math.min(100,ratio*100))}%"></i></div>`:''}<small class="note">${sub}</small></div>`;
        el('scoutKpis').innerHTML=[
            tile(uiText("Angriffsquote"),percent(recent?.attackUsage),recent?.attackUsageWars!=null?recent.attackUsageWars+' CW · '+logSource:uiText("Keine belegte Angriffsquote"),recent?.attackUsage),
            tile(uiText("Siegquote"),percent(recent?.wars?recent.wins/recent.wars:null),recent?.wars?recent.wins+(" "+uiText("Siege /")+" ")+recent.wars+' CW · '+logSource:uiText("Keine belegten Ergebnisse"),recent?.wars?recent.wins/recent.wars:null),
            tile(uiText("Dreisternequote"),percent(attacks?triples/attacks:null),attacks+' lokale Einzelangriffe'+(season?' · CWL-Saison':''),attacks?triples/attacks:null),
            tile(uiText("Ø Sterne pro Angriff"),attacks?num(stars/attacks,2):'—',attacks+' lokale Einzelangriffe',attacks?stars/attacks/3:null),
            tile(uiText("Ø Kriegszerstörung"),destructionPercent(recent?.destruction),recent?.destructionWars!=null?recent.destructionWars+' CW · '+logSource:uiText("Keine belegten Werte"),Number.isFinite(recent?.destruction)?recent.destruction/100:null)
        ].join('');
        const strong=rows.filter(m=>{const s=statsFor(m.tag);return s?.used>=5&&s.triples/s.used>=0.65;});
        const unknown=rows.length-rated.length, healthy=rated.length-rushed, severe=rated.filter(m=>profiles[m.tag].score<60).length;
        const groups=[[uiText("Gut ausgebaut"),healthy,'scout-good'],[uiText("Ausbaurückstand"),rushed-severe,'scout-warn'],[uiText("Starker Rush-Verdacht"),severe,'scout-bad'],[uiText("Unbekannt"),unknown,'scout-unknown']];
        el('scoutRush').innerHTML=`<div class="scout-rush-bar">${groups.filter(g=>g[1]).map(g=>`<i class="${g[2]}" style="width:${100*g[1]/Math.max(1,rows.length)}%" title="${g[0]}: ${g[1]}"></i>`).join('')}</div><div class="scout-rush-legend">${groups.map(g=>`<div><i class="${g[2]}"></i><span>${g[0]}</span><b>${g[1]}</b></div>`).join('')}</div><p class="note">${rated.length}/${rows.length} ${uiText("bewertet · Ø")} ${rated.length?num(rated.reduce((n,m)=>n+profiles[m.tag].score,0)/rated.length,1)+'%':'—'} ${uiText("· nur Offensive")}</p>`;
        el('scoutInsights').innerHTML=[
            Number.isFinite(recent?.attackUsage)?[uiText("Angriffsdisziplin"),percent(recent.attackUsage)+(" "+uiText("genutzte Angriffe ·")+" ")+recent.attackUsageWars+' CW',recent.attackUsage>=.9?'warn':'']:[uiText("Angriffsdisziplin"),uiText("Keine belastbare Teilnahmequote"),''],
            [uiText("Offensiver Ausbau"),rated.length?rushed+(" "+uiText("von")+" ")+rated.length+(" "+uiText("bewerteten Spielern unter 85 % Ausbaugrad.")):uiText("Ausbaudaten noch nicht verfügbar"),rushed?'win':''],
            [uiText("Starke Einzelspieler"),strong.length?strong.length+(" "+uiText("Spieler mit mindestens 65 % Dreisternequote und mindestens 5 bestätigten Angriffen.")):uiText("Keine entsprechend belegten Spieler in dieser Auswahl."),strong.length?'warn':'']
        ].map(([label,detail,tone])=>`<div class="scout-insight"><span class="badge ${tone}">${label}</span><p>${esc(detail)}</p></div>`).join('');
        const trackedResults=[...distinct.filter(w=>w.endTime).map(w=>({endTime:w.endTime,result:warResult(w)==='draw'?'tie':(warResult(w)==='win')===(w.clan.tag===tag)?'win':'lose'})),...logOnly.map(w=>({endTime:w.endTime,result:w.result==='win'?'lose':w.result==='lose'?'win':'tie'}))].sort((a,b)=>String(b.endTime).localeCompare(String(a.endTime))).map(w=>w.result);
        const publicResults=(clan.results||[]).filter(r=>['win','lose','tie'].includes(r));
        const latest=(publicResults.length?publicResults:trackedResults).slice(0,10).reverse();
        const key=latest.join(',');
        el('scoutLogNote').textContent=latest.length?tr('Last {0} available CW',latest.length)+' · '+tr('Oldest to newest')+(publicResults.length?(" "+uiText("· öffentliches CW-Log")):(" "+uiText("· lokal erfasst"))):tr('No public CW log available.');
        if(key!==resultKey){
            resultKey=key;
            el('scoutResults').innerHTML=latest.length?`<div class="scout-result-chart" role="img" aria-label="Kriegsverlauf: ${latest.map(r=>r==='win'?uiText("Sieg"):r==='lose'?uiText("Niederlage"):uiText("Unentschieden")).join(', ')}"><div class="scout-result-axis"><span>${uiText("Sieg")}</span><span>${uiText("Unentschieden")}</span><span>${uiText("Niederlage")}</span></div><div class="scout-result-plot">${latest.map((r,i)=>`<div class="scout-result-column"><i class="scout-result-${r}" title="Krieg ${i+1}: ${r==='win'?uiText("Sieg"):r==='lose'?uiText("Niederlage"):uiText("Unentschieden")}"></i><small>${i+1}</small></div>`).join('')}</div></div><p class="note">${uiText("Kriege in chronologischer Reihenfolge · ältester links, neuester rechts")}</p>`:("<p class=\"note\">"+uiText("Keine Kriegsergebnisse verfügbar.")+"</p>");

        }
        el('scoutDistribution').innerHTML=distribution(rows);
        el('scoutProgress').textContent=(clan.snapshot&&!rows.length?(uiText("In der Testdatenbank ist für diesen Gegner kein Kader gespeichert. Das importierte Kriegslog enthält keine Spielernamen; Live-Abfragen sind deaktiviert.")+" "):scope==='clan'&&clan.rosterSource==='cached-clan'?(uiText("Gespeicherte Clan-Mitgliederliste (kein Live-Stand).")+" "):'')+(status==='error'?tr('Live clan profile unavailable. Recorded lineups are still available.')+' ':clan.stale?tr('Outdated')+' · ':'')+(rows.length?tr('{0} of {1} profiles loaded',rows.filter(m=>loaded.has(m.tag)).length,rows.length):status==='loading'?tr('Loading…'):tr('No roster available.'));
        const sortValue=m=>sort==='stars'?m.stats?.avgStars:sort==='triples'?m.stats?.tripleRate:sort==='usage'?m.stats?.participation:sort==='offense'?profiles[m.tag]?.score:null;
        const tableRows=rows.filter(m=>filter==='all'||(filter==='strong'?strong.some(x=>x.tag===m.tag):rated.some(x=>x.tag===m.tag)&&profiles[m.tag].score<RUSH_GREEN_MIN)).map(m=>({...m,stats:statsFor(m.tag)})).sort((a,b)=>(sort!=='position'?(sortValue(b)??-1)-(sortValue(a)??-1):0)||(b.townHallLevel-a.townHallLevel||(a.mapPosition??999)-(b.mapPosition??999)));
        el('scoutTable').innerHTML=tableRows.map(r=>{
            const s=r.stats, c=scope==='war'?current.get(r.tag):null, defense=defenseFor(r);
            return `<button type="button" class="scout-roster-card" data-player="${esc(r.tag)}" aria-pressed="${selected===r.tag}">
                <div class="scout-card-top">${playerIdentityHtml({name:r.name,tag:r.tag,th:r.townHallLevel,nameHtml:(scope==='war'&&r.mapPosition?'#'+r.mapPosition+' · ':'')+esc(r.name),meta:`${Number.isInteger(r.townHallLevel)&&r.townHallLevel>0?'TH '+r.townHallLevel+' · ':''} ${s?s.wars+(" "+uiText("Kriege ·")+" ")+s.used+(" "+uiText("Angriffe"))+(external.get(r.tag)?.stats?' · '+historyLabel(r.tag):' · lokal'):historyLabel(r.tag)}`})}${rushBadge(profiles[r.tag],r.townHallLevel).replace((">"+uiText("Rush")+" "), (">"+uiText("Ausbau")+" "))}</div>
                <div class="row-wrap"><span class="note">${uiText("Defensivrisiko")}</span>${riskBadge(defense)}<b>${defense.score==null?'—':defense.score+'/100'}</b></div><div class="scout-card-metrics"><span><small>${uiText("Ø Sterne")}</small><b>${s?.used?num(s.stars/s.used,2):'—'}</b></span><span><small>${uiText("3-Sterne")}</small><b>${percent(s?.used?s.triples/s.used:null)}</b></span><span><small>${uiText("Angriffsquote")}</small><b>${s?.available?percent(s.knownUsed/s.available):'—'}</b></span></div>
                ${c?`<div class="scout-card-live"><span>${c.used} ${uiText("Angriffe genutzt")}</span><span>${c.remaining===null?uiText("Daten unvollständig"):c.remaining+' '+(war.state==='warEnded'?uiText("verpasst"):uiText("offen"))}</span></div>`:''}
            </button>`;
        }).join('')||("<p class=\"note\">"+uiText("Keine Aufstellung verfügbar.")+"</p>");
    }
    function fetchRows(){
        const request=++generation;
        const remaining=rowsNow().filter(m=>!loaded.has(m.tag));
        loadOffense(remaining,data=>{Object.assign(profiles,data);Object.keys(data).forEach(t=>loaded.add(t));draw();},()=>alive&&request===generation);
    }
    const bindScope=()=>bindToggle(root,'scoutScope',v=>{scope=v;selected=null;el('scoutDetails').innerHTML='';draw();fetchRows();});
    bindScope();
    bindSelect(root,'scoutSort',v=>{sort=v;draw();});
    bindToggle(root,'scoutFilter',v=>{filter=v;draw();});
    el('scoutTable').addEventListener('click',e=>{
        const btn=e.target.closest('[data-player]');if(!btn)return;
        const m=rowsNow().find(x=>x.tag===btn.dataset.player);if(!m)return;
        const contextWar=scope==='war'&&war?.opponent?.tag===tag?war:null;
        const player={...m,townhallLevel:m.townHallLevel};
        openProfile(contextWar,m.tag,null,{player,defense:defenseFor(m),clanName:clan.name,stats:statsFor(m.tag),source:external.get(m.tag)?.stats?(external.get(m.tag)?.stale||external.get(m.tag)?.unavailable?uiText("Archiv und lokale Angriffe · 90 Tage · teilweise verfügbar"):uiText("Archiv und lokale Angriffe · 90 Tage")):season?uiText("Lokal erfasste CWL-Saison"):uiText("Lokal erfasste CW/CWL"),profile:profiles[m.tag]});
    });
    el('scoutDetails').addEventListener('click',e=>{if(e.target.closest('#scoutClose')){selected=null;el('scoutDetails').innerHTML='';}});
    draw();fetchRows();
    if(eligible)void (async()=>{
        for(let i=0;i<warRoster.length;i+=2){
            if(!alive)break;
            const batch=warRoster.slice(i,i+2).map(m=>m.tag).filter(t=>!external.has(t));if(!batch.length)continue;
            try{
                const res=await fetch('api/scouting/opponent-performance?'+new URLSearchParams({war:war.id,tags:batch.join(',')}),{cache:'no-store'});
                if(!res.ok)throw Error('Archive '+res.status);
                const results=await res.json();
                if(!alive)break;
                const evidence=[];
                for(const tag of batch){
                    const result=results[tag]||{unavailable:true};
                    external.set(tag,result);rememberOpponentPerformance(tag,result);
                    if(Array.isArray(result.evidence))evidence.push(...result.evidence.filter(w=>w.tag===tag));
                }
                if(evidence.length){
                    const key=w=>[w.tag,w.date,w.clan,w.enemy,w.kind].join('|');
                    store.archiveWars=[...new Map([...(store.archiveWars||[]),...evidence].map(w=>[key(w),w])).values()];
                }
            }catch{for(const tag of batch)external.set(tag,{unavailable:true});}
            if(alive)draw();
        }
        if(alive&&war?.startTime&&war?.endTime){try{odds=memberOdds(war);forecast=predictWar(war,store.wars,{sims:war.teamSize>30?1200:2000});draw();}catch{}}
    })();
    fetchClanProfile(tag).then(p=>{if(!alive)return;clan={...clan,...Object.fromEntries(Object.entries(p||{}).filter(([,v])=>v!=null))};liveRoster=(p?.memberList||[]).map(normalize);
        if(!warRoster.length&&p?.recordedRoster?.length){warRoster=p.recordedRoster.map(normalize);if(!liveRoster.length)scope='war';
            el('scoutScopeControls').innerHTML=seg('scoutScope',tr('Roster'),[{value:'clan',label:tr('Clan members')},{value:'war',label:uiText("Letzter erfasster Kriegskader")},...(cwlRoster.length?[{value:'cwl',label:uiText("CWL-Kader")}]:[])],scope,{submenu:true});bindScope();}
        status='ok';draw();fetchRows();}).catch(()=>{if(alive){status='error';draw();}});
    return ()=>{alive=false;};
}
