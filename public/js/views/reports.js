import {analysisDetailsHtml} from './analysisDetails.js';
import {readManagementAssessment} from '../management-data.js';
import {recommendationLabels} from '../management-policy.js';
import {reportManagementEvidence,reportWarScope} from '../war-report-evidence.js';
import {frameSectionHeader} from '../section-header.js';
import {routeSubnav} from '../subnav.js';
import {warPhaseChoice} from './warStatus.js';
import {clanIdentityHtml} from './clanCard.js';
import {warPlayerCell,warMatchupRow,warMatchupMetric} from './warMatchupRow.js';
import {membershipStatus} from '../membership-status.js';
import {playerIdentityHtml,playerProfileHref,playerStatCardHtml,analyticalStatCardHtml} from './playerCard.js';
import {eventPlayerChoices,eventPlayerSummary} from './event-player-summary.js';
import {uiText} from '../i18n.js';
import {backHref,backLabel,viewState} from '../navigation-state.js';
import {leagueRank as capitalLeagueRank} from '../predict.js';
import {liveRaidMetrics,raidAttackLimit,confirmedRaidMembers} from '../event-evidence.js';
import {renderRosterAnalytics,renderDonationAnalytics} from './memberAnalytics.js';
import {leagueDisplay,leagueIconUrl} from '../league-display.js';
import {eventNav,raidPlayerStats} from './event-nav.js';
import {warNav} from './war-nav.js';
import {memberNav} from './member-nav.js';
import {renderActivityMonitor} from './activityMonitor.js';
import { t as tr } from "../i18n.js";
/**
 * Shared report renderers for the respective feature areas, with controls and
 * Excel/PDF export.
 */
import { store, members, fetchRaidParticipation } from '../store.js';
import { esc, assetUrl, BLANK_IMG, num, thImg, icons, roleNames, leagueName, fmtDate, fmtDay, fmtMonth, fmtSeason, parseCoc, cocDay, warPhase, starsHtml } from '../util.js';
import { seg, chips, bindToggle, select, bindSelect, kpi, mountTable, mountPagedList, tableData, exportButtons, noDataMessage } from '../ui.js';
import { inRange, rangeOptions, rangeStartDay, addDays, memberWarStats, clanWarTotals, summarizeMemberWarRows, warHistory, warStarHistory, record, recordByMonth, weekStart } from '../stats.js';
import { attackUsageRows, averageAttackUsage } from '../attack-usage.js';
import { chart, clearChart, lineConfig, cssVar } from '../charts.js';
import { exportExcel, exportPdf, bindExports } from '../export.js';
import { playerRows,raidTownHall,raidMemberCard,raidMembershipLabel,raidMembershipOrder } from './raids.js';
import { planApplies, auditWarPlan, VERDICTS, warRuleDescription } from '../warPlan.js';
import { loadWarPlans } from '../store.js';
import { predictionRecord, recordAccuracy, resultBadge, probBar, probLegend } from './warParts.js';
import { plansLockedHtml, plansState } from './warPlanCard.js';
import { render as renderGames } from './games.js';

function capitalCrestMarkers(markers) {
    const images=new Map();
    return {
        id:'capitalCrestMarkers',
        afterDatasetsDraw(chart){
            const ctx=chart.ctx, points=chart.getDatasetMeta(0).data;
            const size=chart.width<480?22:28;
            let right=Infinity;
            // Keep the most recent marker when neighboring crests would overlap.
            for(let i=markers.length-1;i>=0;i--){
                const {index,name}=markers[i],point=points[index];
                const url=leagueIconUrl({name},'capital');
                if(!url||!point||point.skip||right-point.x<size+6)continue;
                right=point.x;
                if(!images.has(url)){
                    const img=new Image();
                    images.set(url,img);
                    img.onload=()=>{if(chart.ctx&&chart.canvas?.isConnected)chart.draw();};
                    img.src=url;
                }
                const img=images.get(url);
                if(!img.complete||!img.naturalWidth)continue;
                const x=Math.max(0,Math.min(chart.width-size,point.x-size/2));
                const y=Math.max(0,point.y-size-6);
                ctx.drawImage(img,x,y,size,size);
            }
        }
    };
}

// Clan Capital thresholds (https://clashlevels.com/clan-capital), independent of player leagues.
const capitalTiers=[{name:'Unranked',min:0},
    ...[['Bronze',200,400,600],['Silver',800,1000,1200],['Gold',1400,1600,1800],
        ['Crystal',2000,2200,2400],['Master',2600,2800,3000],['Champion',3200,3500,3800],
        ['Titan',4100,4400,4700]].flatMap(([family,...limits])=>limits.map((min,i)=>({name:family+' League '+['III','II','I'][i],min}))),
    {name:'Legend League',min:5000}
];
const capitalTierFor=points=>Number.isFinite(points)?capitalTiers.findLast(tier=>points>=tier.min):null;

function mountCapitalHistory(body, raids) {
    const week=7*86400000;
    const samples=(store.history?.clanDaily||[]).filter(d=>Number.isFinite(d.capital_points)).map(d=>{
        const stamp=d.capital_observed_at;
        // Imported snapshots can have a write timestamp later than their historical date.
        const observed=stamp?.slice(0,10)===d.date?Date.parse(stamp):Date.parse(d.date);
        return {observed,points:d.capital_points};
    }).sort((a,b)=>a.observed-b.observed);
    const ends=[...new Set(raids.filter(r=>r.state==='ended'&&r.endTime).map(r=>+parseCoc(r.endTime)).filter(Number.isFinite))].sort((a,b)=>a-b);
    const weekends=ends.map((end,i)=>{
        const until=Math.min(end+week,ends[i+1]??Infinity);
        const sample=samples.find(s=>s.observed>=end&&s.observed<until);
        return {date:new Date(end).toISOString().slice(0,10),capital_points:sample?.points,
            capital_league:capitalTierFor(sample?.points)?.name};
    });
    const section=document.createElement('section');
    section.className='card raid-history-panel';
    body.append(section);
    if(!weekends.length){
        section.innerHTML=("<h2 class=\"card-title\">"+uiText("Clanstadt-Entwicklung")+"</h2><p class=\"note\">")+(store.dataAvailability.history===false?uiText("Clanhistorie konnte nicht geladen werden."):uiText("Noch kein abgeschlossenes Überfallwochenende erfasst."))+'</p>';
        return;
    }
    const byDate=new Map(weekends.map(d=>[d.date,d]));
    const dates=[];
    for(let date=weekends[0].date;date<=weekends.at(-1).date;date=addDays(date,7))dates.push(date);
    const scored=weekends.filter(d=>Number.isFinite(d.capital_points));
    const last=scored.at(-1),delta=scored.length>1?last.capital_points-scored[0].capital_points:null;
    const changes=[];
    let before=null;
    for(const d of scored){
        const rank=d.capital_league==='Unranked'?0:capitalLeagueRank(d.capital_league);
        if(rank==null)continue;
        if(before&&before.rank!==rank)changes.push({date:d.date,from:before.name,to:d.capital_league,up:rank>before.rank,adjacent:addDays(before.date,7)===d.date});
        before={rank,name:d.capital_league,date:d.date};
    }
    const low=capitalTierFor(scored.reduce((n,d)=>Math.min(n,d.capital_points),Infinity));
    const high=capitalTierFor(scored.reduce((n,d)=>Math.max(n,d.capital_points),-Infinity));
    const current=capitalTierFor(last?.capital_points);
    const next=current&&capitalTiers[capitalTiers.indexOf(current)+1];
    const families=capitalTiers.slice(1,-1).filter((_,i)=>i%3===0);
    const rows=families.map((first,i)=>{
        const tiers=capitalTiers.slice(1+i*3,4+i*3);
        const icon=leagueIconUrl({name:(tiers.includes(current)?current:first).name},'capital');
        return '<tr><th scope="row"><img alt="" width="20" height="20" src="'+esc(icon)+'"> '+esc(leagueName(first.name).replace(/ III$/,''))+'</th>'+
            tiers.map(t=>'<td'+(t===current?' class="is-current"':'')+'>'+num(t.min)+'</td>').join('')+'</tr>';
    }).join('');
    const legend=(("<details class=\"capital-limits\"><summary>"+uiText("Ligagrenzen")+"</summary><table><caption>")+uiText("Trophäen ab Ligastufe")+"</caption><thead><tr><th>"+uiText("Liga")+"</th><th>III</th><th>II</th><th>I</th></tr></thead><tbody>")+rows+("</tbody></table><p class=\"note\">"+uiText("Ohne Liga unter")+" ")+num(capitalTiers[1].min)+' · '+leagueDisplay({name:capitalTiers.at(-1).name},'capital',20)+' ab '+num(capitalTiers.at(-1).min)+'</p></details>';
    section.innerHTML=("<div class=\"raid-week-heading\"><div><h2 class=\"card-title\">"+uiText("Clanstadt-Entwicklung")+"</h2><span class=\"note\">")+fmtDate(dates[0])+' – '+fmtDate(dates.at(-1))+'</span></div></div>'+
        '<div class="raid-week-kpis">'+kpi(uiText("Trophäen"),num(last?.capital_points),last?fmtDate(last.date):'')+
        kpi(uiText("Veränderung"),delta==null?'—':(delta>0?'+':'')+num(delta),uiText("Erster bis letzter Messwert"))+
        kpi(uiText("Höchststand"),scored.length?num(scored.reduce((n,d)=>Math.max(n,d.capital_points),0)):'—')+
        kpi(uiText("Liga"),current?leagueDisplay({name:current.name},'capital',24):'—',next?num(next.min-last.capital_points)+(" "+uiText("bis")+" ")+leagueName(next.name):current?uiText("Höchste Liga"):'')+'</div>'+
        ("<div class=\"chart-box\"><canvas aria-label=\""+uiText("Clanstadt-Verlauf")+"\"></canvas></div><p class=\"note\" data-capital-note></p>")+legend+
        (changes.length?("<details><summary>"+uiText("Ligawechsel ·")+" ")+changes.length+'</summary>'+changes.slice().reverse().map(c=>'<div class="raid-week-heading"><strong>'+fmtDate(c.date)+' · '+(c.adjacent?(c.up?uiText("Aufstieg"):uiText("Abstieg")):uiText("Änderung seit letztem Ligastand"))+'</strong><span>'+leagueDisplay({name:c.from},'capital',20)+' → '+leagueDisplay({name:c.to},'capital',20)+'</span></div>').join('')+'</details>':'');
    const canvas=section.querySelector('canvas');
    const values=dates.map(date=>byDate.get(date)?.capital_points??null);
    const markers=[];
    let previousName=null,lastRanked;
    dates.forEach((date,index)=>{
        const name=byDate.get(date)?.capital_league;
        if(!name||!Number.isFinite(values[index]))return;
        lastRanked={index,name};
        if(previousName!==name)markers.push(lastRanked);
        previousName=name;
    });
    if(lastRanked&&markers.at(-1)?.index!==lastRanked.index)markers.push(lastRanked);
    canvas.parentElement.hidden=!scored.length;
    section.querySelector('[data-capital-note]').textContent=scored.length
        ?uiText("Stand je abgeschlossenem Wochenende")+(weekends.at(-1).capital_points==null?(" "+uiText("· Letzter Abschluss wartet auf Trophäenstand.")):'.')
        :uiText("Für die abgeschlossenen Wochenenden liegt noch kein Trophäenstand vor.");
    if(!scored.length)return;
    const config=lineConfig(dates.map(fmtDay),values,{label:uiText("Clanstadt-Trophäen"),yFormat:numValue=>num(numValue),tooltipTitle:items=>fmtDate(dates[items[0].dataIndex])});
    Object.assign(config.data.datasets[0],{tension:0,spanGaps:false,pointRadius:dates.length>45?1:3,pointHitRadius:10});
    if(low&&high){
        const y=config.options.scales.y;
        const upper=capitalTiers[capitalTiers.indexOf(high)+1];
        y.min=low.min;
        y.max=upper?.min??scored.reduce((n,d)=>Math.max(n,d.capital_points),high.min+200);
        const thresholds=capitalTiers.filter(t=>t.min>=y.min&&t.min<=y.max);
        y.afterBuildTicks=scale=>{scale.ticks=thresholds.map(t=>({value:t.min}));};
        y.ticks.callback=v=>leagueName(capitalTierFor(v)?.name);
        y.ticks.maxTicksLimit=8;
    }
    config.options.layout={padding:{top:34,right:12}};
    config.options.plugins.tooltip.callbacks.afterLabel=ctx=>{
        const name=byDate.get(dates[ctx.dataIndex])?.capital_league;
        return name?leagueName(name):uiText("Liga nicht erfasst");
    };
    config.plugins=[capitalCrestMarkers(markers)];
    chart(canvas,config);
}

function mountRaidHistory(body, raids, state) {
    if (!raids.length) {
        body.innerHTML='<p class="card">'+(store.dataAvailability.raids===false?uiText("Wochenenden konnten nicht geladen werden."):uiText("Noch kein abgeschlossenes Wochenende erfasst."))+'</p>';
        return ()=>{};
    }
    const metrics=[
        {value:'participationRate',label:uiText("Beteiligung")},
        {value:'attackUsage',label:uiText("Angriffsnutzung")},
        {value:'gold',label:'Gold'}
    ];
    const timeline=[];
    const week=7*86400000;
    for(const raid of raids){
        const date=parseCoc(raid.startTime);
        const previous=timeline.at(-1)?.date;
        if(previous)for(let ms=+previous+week;ms<+date-86400000;ms+=week)timeline.push({date:new Date(ms)});
        timeline.push({date,raid});
    }
    state.raidWeekend=raids.find(r=>r.startTime===state.raidWeekend)?.startTime || raids.at(-1).startTime;
    state.raidMetric??='participationRate';
    let evidence=new Map(), loadStatus='loading';
    body.innerHTML=("<section class=\"card raid-history-panel\"><div class=\"raid-week-heading\"><h2 class=\"card-title\">"+uiText("Überfallverlauf")+"</h2>")+
        seg('raidMetric',uiText("Kennzahl"),metrics,state.raidMetric)+'</div>'+
        ("<div class=\"chart-box\"><canvas id=\"rdChart\" aria-label=\""+uiText("Überfallverlauf")+"\"></canvas></div><p class=\"note\" role=\"status\" data-raid-note></p>")+
        ("<div class=\"raid-history-selection\"><div class=\"raid-week-heading\"><h3 class=\"card-title\">"+uiText("Wochenendergebnis")+"</h3><div class=\"controls\">")+
        select('raidWeekend',uiText("Wochenende"),[...raids].reverse().map(r=>({value:r.startTime,label:fmtDate(parseCoc(r.startTime))})),state.raidWeekend)+
        ("<a class=\"btn\" data-raid-link>"+uiText("Wochenende öffnen")+"</a></div></div><div class=\"raid-week-kpis\" data-raid-result></div></div></section>");
    const canvas=body.querySelector('#rdChart');
    function draw(){
        const key=state.raidMetric, gold=key==='gold';
        const selected=raids.find(r=>r.startTime===state.raidWeekend);
        const row=evidence.get(selected.startTime);
        const fraction=(n,d)=>n!=null && d!=null?num(n)+' / '+num(d):'—';
        body.querySelector('[data-raid-result]').innerHTML=kpi(uiText("Beteiligung"),fraction(row?.memberParticipants,row?.rosterCount),uiText("Mitglieder am Starttag"))+
            kpi(uiText("Angriffsnutzung"),fraction(row?.used,row?.available),uiText("Angriffe der Teilnehmer"))+
            kpi(uiText("Hauptstadtgold"),num(selected.capitalTotalLoot))+kpi(uiText("Hauptstädte geräumt"),num(selected.raidsCompleted));
        body.querySelector('[data-raid-link]').href='#/raids/'+encodeURIComponent(selected.startTime);
        body.querySelector('[data-select="raidWeekend"]').value=selected.startTime;
        const values=timeline.map(({raid})=>{
            const rate=evidence.get(raid?.startTime)?.[key];
            return gold?raid?.capitalTotalLoot??null:rate==null?null:rate*100;
        });
        const available=values.some(v=>v!=null);
        const note=gold?uiText("Hauptstadtgold des gesamten Wochenendes."):key==='participationRate'?uiText("Aktive Mitglieder im Verhältnis zum Kader am Starttag."):uiText("Genutzte Angriffe im Verhältnis zum verfügbaren Kontingent der Teilnehmer, auch bei Teilnahme außerhalb des Startkaders.");
        body.querySelector('[data-raid-note]').textContent=(store.dataAvailability.raids===false?(uiText("Wochenenden konnten nicht aktualisiert werden.")+" "):'')+
            (!gold&&loadStatus==='loading'?'Beteiligungsdaten werden geladen …':!gold&&loadStatus==='error'?uiText("Beteiligungsdaten konnten nicht geladen werden."):available?note:uiText("Für diese Kennzahl fehlen belegte Werte."));
        canvas.parentElement.hidden=!available;
        if(!available){clearChart(canvas);return;}
        const config=lineConfig(timeline.map(d=>fmtDay(d.date)),values,{label:metrics.find(m=>m.value===key).label,yMin:0,yMax:gold?undefined:100,yFormat:v=>gold?num(v):num(v)+' %',tooltipTitle:items=>fmtDate(timeline[items[0].dataIndex].date)});
        Object.assign(config.data.datasets[0],{spanGaps:false,tension:0,pointRadius:timeline.map(d=>d.raid?.startTime===selected.startTime?6:3)});
        config.options.onClick=(_,points)=>{
            const raid=timeline[points[0]?.index]?.raid;
            if(raid){state.raidWeekend=raid.startTime;draw();}
        };
        chart(canvas,config);
    }
    bindToggle(body,'raidMetric',key=>{state.raidMetric=key;draw();});
    bindSelect(body,'raidWeekend',start=>{state.raidWeekend=start;draw();});
    draw();
    return rows=>{
        if(!body.isConnected)return;
        loadStatus=Array.isArray(rows)?'ready':'error';
        evidence=new Map((rows||[]).map(r=>[r.startTime,r]));
        draw();
    };
}

function renderRaidPlayers(body, state) {
    if (!state.raidMode&&location.hash === '#/raids/players/open') {
        state.raidMode = 'week';
        state.raidFilter = 'open';
        state.playerWeekend = null;
    }
    const raids = store.raids || [];

    const history = raids.filter(r => r.state === 'ended').slice(0, 10).reverse();
    const options = (values) => values.map(([value, label]) => ({value, label}));
    const names = new Map(members().map(m => [m.tag, m.name]));
    for (const raid of raids) for (const m of raid.members || []) {
        if (!names.has(m.tag)) names.set(m.tag, m.name || m.tag);
    }
    for (const raid of history) for (const tag of raid.rosterTags || []) {
        if (!names.has(tag)) names.set(tag, tag);
    }
    let sheet;
    function draw() {
        const latest=raids.find(r=>r.startTime===state.playerWeekend)||raids[0];
        const live=latest?.state==='ongoing'&&+parseCoc(latest.endTime)>Date.now();
        let chartConfig;
        const mode = state.raidMode || 'week';
        const controls = seg('raidMode', uiText("Zeitraum"), options([['week',uiText("Wochenende")],['history',uiText("Verlauf")]]), mode, {submenu:true});
        let content = '';
        sheet = {name:uiText("Überfälle"), header:[], body:[]};
        if (store.dataAvailability.raids === false) content += ("<p class=\"note\">"+uiText("Raid-Daten konnten nicht aktualisiert werden.")+"</p>");
        if (!latest) content += ("<p class=\"card\">"+uiText("Kein Wochenende zur Anzeige verfügbar.")+"</p>");
        else if (mode === 'week') {
            const recorded = confirmedRaidMembers(latest.members, latest.totalAttacks);
            const metrics = live && recorded ? liveRaidMetrics(latest, members()) : null;
            const outsiders = metrics ? recorded.filter(m => !metrics.players.some(p => p.tag === m.tag)) : [];
            const rows = metrics ? [...metrics.players,...outsiders.map(m => ({...m,limit:raidAttackLimit(m),outside:true}))] :
                (recorded || []).map(m => ({...m,limit:raidAttackLimit(m)}));
            const status = m => m.outside ? uiText("Erfasst") : !live ? (m.limit==null?uiText("Limit offen"):m.attacks===m.limit?uiText("Fertig"):uiText("Erfasst")) : ({done:uiText("Fertig"),started:uiText("In Arbeit"),notStarted:uiText("Nicht begonnen")})[m.raidStatus] || uiText("Limit offen");
            const eligible=latest.state==='ended' && Array.isArray(latest.rosterTags)?new Set(latest.rosterTags):null;
            const played=recorded?.filter(m=>m.attacks>0);
            const finished=recorded?.filter(m=>m.attacks>0 && raidAttackLimit(m)===m.attacks).length;
            content += ("<section class=\"card\"><div class=\"raid-week-heading\"><div><h2 class=\"card-title\">"+uiText("Wochenendbilanz")+"</h2><span class=\"note\">")+(live?uiText("Laufend"):latest.state==='ended'?uiText("Abgeschlossen"):uiText("Endstand ausstehend"))+'</span></div>'+
                select('playerWeekend',uiText("Wochenende"),raids.map(r=>({value:r.startTime,label:fmtDate(parseCoc(r.startTime))})),latest.startTime)+'</div>';
            content += '<div class="raid-week-kpis raid-player-kpis">'+kpi(uiText("Teilnahme"),metrics?metrics.participants+' / '+metrics.rosterCount:eligible&&played?played.filter(m=>eligible.has(m.tag)).length+' / '+eligible.size:num(played?.length),metrics?uiText("Aktueller Kader"):eligible?uiText("Kader am Starttag"):uiText("Erfasste Angreifer"))+
                kpi(uiText("Fertig"),num(metrics?metrics.done:finished),uiText("Kontingent ausgeschöpft"))+
                (metrics?kpi(uiText("Angriffe offen"),(metrics.minimum&&metrics.remaining!=null?'≥ ':'')+num(metrics.remaining),uiText("Aktueller Kader")):kpi(uiText("Angriffe"),num(latest.totalAttacks),uiText("Gesamtes Wochenende")))+'</div></section>';
            content+=("<section class=\"card\"><div class=\"raid-week-heading\"><h2 class=\"card-title\">"+uiText("Spieler")+"</h2>");
            if(metrics)content+=seg('raidFilter',uiText("Spielerfilter"),options([['all',uiText("Alle")],['open',uiText("Offen")],['done',uiText("Fertig")]]),state.raidFilter||'all');
            content+='</div>';
            if(!recorded)content+=("<p class=\"note\">"+uiText("Teilnehmerdaten unvollständig.")+"</p>");
            const hall=m=>raidTownHall(m,latest)??0;
            const groupOrder=raidMembershipOrder(rows.map(m=>m.tag),latest);
            const visible = rows.filter(m => !metrics || !state.raidFilter || state.raidFilter==='all' || (state.raidFilter==='open'?m.remaining>0:m.raidStatus==='done'))
                .sort((a,b)=>groupOrder(a.tag,b.tag)||Number(b.tag===store.session?.tag)-Number(a.tag===store.session?.tag)||hall(b)-hall(a)||a.name.localeCompare(b.name));
            content += '<div class="raid-participants">'+visible.map(m=>raidMemberCard(m,latest,status(m))).join('')+'</div>';
            if (recorded && !visible.length) content += ("<p class=\"note\">"+uiText("Keine Spieler für diese Auswahl.")+"</p>");
            content+='</section>';
            sheet = {name:uiText("Wochenende"),header:[uiText("Spieler"),uiText("Mitgliedschaft"),'Status',uiText("Angriffe"),'Limit','Gold'],body:rows.map(m=>[m.name,uiText(raidMembershipLabel(m.tag,latest)),m.outside?uiText("Erfasst"):status(m),m.attacks,m.limit,m.capitalResourcesLooted])};
        } else if (!history.length) content += ("<p class=\"card\">"+uiText("Der Verlauf beginnt mit dem ersten abgeschlossenen Wochenende.")+"</p>");
        else {
            const players=eventPlayerChoices([...names].map(([tag,name])=>({tag,name})));
            const tag=[state.raidPlayer,store.session?.tag,players[0]?.tag].find(t=>names.has(t));
            const data = history.map(r=>{
                const records = confirmedRaidMembers(r.members,r.totalAttacks);
                const m = records?.find(p=>p.tag===tag);
                const eligible = Array.isArray(r.rosterTags)?r.rosterTags.includes(tag):null;
                const used = m?.attacks ?? (records && eligible ? 0 : null);
                return {date:fmtDate(parseCoc(r.startTime)),eligible,used,limit:m?raidAttackLimit(m):used===0&&eligible?5:null,gold:m?.capitalResourcesLooted};
            });
            const eligible = data.filter(d=>d.eligible && d.used!=null);
            const usage = data.filter(d=>d.used>0 && d.limit!=null);
            const gold = data.filter(d=>d.used>0 && d.gold!=null);
            const sum = (rows,key)=>rows.reduce((n,r)=>n+r[key],0);
            const player=players.find(p=>p.tag===tag);
            const membership=player?.membership??'Kaderstand offen';
            if(player)content+=eventPlayerSummary({player,players,selectName:'raidPlayer',period:history.length+" "+uiText("Wochenenden"),kpis:[
                kpi(uiText("Teilnahme"),eligible.length?eligible.filter(d=>d.used>0).length+' / '+eligible.length:'—',uiText("Belegte Kaderwochenenden")),
                kpi(uiText("Angriffe genutzt"),usage.length?sum(usage,'used')+' / '+sum(usage,'limit'):'—',uiText("Einsätze mit bekanntem Limit")),
                kpi(uiText("Gold je Angriff"),gold.length?num(sum(gold,'gold')/sum(gold,'used')):'—',uiText("Einsätze mit bekanntem Gold"))]});
            const status=d=>d.used==null?(d.eligible===false?uiText("Nicht im Kader"):uiText("Daten fehlen")):d.used===0?(d.eligible===true?uiText("Ausgesetzt"):d.eligible===false?uiText("Nicht im Kader"):uiText("Keine Angriffe erfasst")):d.eligible===false?uiText("Teilnahme außerhalb des Startkaders"):uiText("Teilgenommen");
            const any=data.some(d=>d.used!=null);
            content+=("<section class=\"card raid-history-panel\"><h2 class=\"card-title\">"+uiText("Angriffe je Wochenende")+"</h2>")+
                (any?("<div class=\"chart-box\"><canvas aria-label=\""+uiText("Genutzte und verbleibende Angriffe je Wochenende")+"\"></canvas></div>"):("<p class=\"note\">"+uiText("Keine belegten Angriffszahlen.")+"</p>"))+
                ("<details><summary>"+uiText("Wochenenden im Detail")+"</summary>")+data.map(d=>'<div class="raid-player-period"><span>'+d.date+'</span><span class="note">'+status(d)+'</span><strong>'+num(d.used)+' / '+num(d.limit)+'</strong></div>').join('')+'</details></section>';
            if(any)chartConfig={type:'bar',data:{labels:history.map(r=>fmtDay(parseCoc(r.startTime))),datasets:[
                {label:uiText("Genutzt"),data:data.map(d=>d.used),backgroundColor:cssVar('--series-1'),maxBarThickness:36},
                {label:uiText("Ungenutzt"),data:data.map(d=>d.limit!=null&&d.used!=null?d.limit-d.used:null),backgroundColor:cssVar('--chart-neutral'),maxBarThickness:36}
            ]},options:{scales:{x:{stacked:true,grid:{display:false}},y:{stacked:true,beginAtZero:true,suggestedMax:6,ticks:{stepSize:1}}},
                plugins:{legend:{display:true},tooltip:{callbacks:{afterBody:items=>status(data[items[0].dataIndex])}}}}};
            sheet = {name:uiText("Spielerverlauf"),header:[uiText("Spieler"),uiText("Wochenende"),uiText("Angriffe"),'Limit','Gold'],body:data.map(d=>[[names.get(tag),membership].filter(Boolean).join(' · '),d.date,d.used,d.limit,d.gold])};
        }
        body.innerHTML = controls + content;
        if(chartConfig)chart(body.querySelector('canvas'),chartConfig);
        bindSelect(body,'playerWeekend',v=>{state.playerWeekend=v;draw();});
        bindToggle(body,'raidMode',v=>{state.raidMode=v;draw();});
        bindToggle(body,'raidFilter',v=>{state.raidFilter=v;draw();});
        bindSelect(body,'raidPlayer',v=>{state.raidPlayer=v;draw();});
    }
    draw();
    return {xlsx:()=>exportExcel(uiText("Überfälle"),[sheet]),pdf:()=>exportPdf(uiText("Überfälle"),sheet.name,[{...sheet,title:sheet.name}])};
}

const pctCell = (v, digits = 0) => v == null ? '—' : `${(v * 100).toFixed(digits)}%`;
const fix = (v, d = 2) => v == null ? '—' : num(v, d);
const rangeLabel = (r) => rangeOptions.find(o => o.value === r)?.label || tr("All time");
const playerCell = r => playerIdentityHtml({name:r.name,tag:r.tag,th:r.th,nameHtml:`<a class="player-link" href="${esc(playerProfileHref(r.tag))}">${esc(r.name)}</a>`,size:"small"});
// Use the original stored API badges; never substitute another clan's emblem.
export function reportClanCell(clan, id, fallback='—', prefix='') {
    return clanIdentityHtml(clan,{href:id?'#/wars/'+encodeURIComponent(id):null,fallback,prefix});
}
function reportTargetCell(member, name) {
    return playerIdentityHtml({name,tag:member?.tag,th:member?.townhallLevel,size:'small'});
}

function reportCoverage(keys){
    const labels={wars:uiText("Kriegsdaten"),history:uiText("Kriegslog"),archiveWars:uiText("Spielerarchiv")};
    const missing=keys.filter(k=>store.dataAvailability?.[k]===false);
    return missing.length?'<p class="note">'+esc(uiText("Datenabruf fehlgeschlagen · letzte verfügbare Daten:")+' '+missing.map(k=>labels[k]).join(', '))+'</p>':'';
}
const warKinds = [{ value: 'all', label: tr("All wars") }, { value: 'regular', label: tr("Regular") }, { value: 'cwl', label: tr("CWL") }];
const kindLabel = (k) => k === 'all' ? tr("all wars") : k === 'cwl' ? tr("CWL wars") : tr("regular wars");

/** Visual data cards keep the report's existing column definitions and export data.
 * Detailed metrics remain available without horizontal scrolling. */
export function reportDataCard(row,columns,{variant='player'}={}){
    const visible=columns.filter(c=>!c.hidden&&!c.cardHidden);
    const value=c=>c.render?c.render(row):esc(String(c.value(row)??'—'));
    const col=k=>visible.find(c=>c.key===k);
    const metric=c=>`<div class="cw-report-metric"><span class="note">${esc(c.label)}</span><strong>${value(c)}</strong></div>`;
    const disclosure=keys=>{
        // Usage already shows both the denominator and the percentage.
        if(variant==='usage')return '';
        const remaining=visible.filter(c=>!keys.includes(c.key));
        if (!remaining.length) return '';
        const grid=`<div class="cw-report-data-grid">${remaining.map(metric).join('')}</div>`;
        if (variant==='attack') return `<details class="scout-more report-card-details"><summary>${uiText("Weitere Kennzahlen")}</summary>${grid}</details>`;
        const identity=col('name')||col('opp')||col('opponent');
        return analysisDetailsHtml(identity?.value(row),grid);
    };
    if(variant==='attack'){
        const a=row.attacker,b=row.base;
        const link=a?.tag?`<a class="player-link" href="${esc(playerProfileHref(a.tag))}">${esc(a.name||a.tag)}</a>`:'';
        const verdict=col('verdict'),reason=col('reason');
        const details=disclosure(['attacker','target','stars','verdict','reason']);
        const extra=`<div class="report-attack-verdict">${verdict?value(verdict):''}${reason?value(reason):''}</div>${details}`;
        return warMatchupRow({own:warPlayerCell(a,a?.mapPosition,{link}),enemy:warPlayerCell(b,b?.mapPosition,{enemy:true}),center:warMatchupMetric({attack:row.attack,historical:true,empty:row.verdict==='missed'?uiText('Nicht ausgeführt'):tr('Not recorded')}),extra,quality:'unknown',attributes:'data-report-attack'+(row.verdict==='violation'&&!row.provisional?' data-report-violation':'')});
    }
    const player=variant==='player'||variant==='plan-member';
    const mainKeys=variant==='player'?['usage','avg']:variant==='plan-member'?['violations','missed']:variant==='usage'?['rate','used']:variant==='prediction'?['proj','actual']:['stars','dest'];
    const selected=mainKeys.map(col).filter(Boolean);
    // A sparse report still has two slots; never convert unknown data to zero.
    const metrics=mainKeys.map(k=>{const c=col(k);return c?{label:c.label,valueHtml:value(c)}:{label:k==='avg'?tr('Avg stars'):tr('Attack usage'),value:'—'};});
    const footerKeys=variant==='player'?['wars','used','knownUsed','triple']:variant==='plan-member'?['provisionalViolations','penalty','managementEvents']:variant==='prediction'?['date','result','right']:['date','kind','size',...(variant==='stats'?['result']:[])];
    const footer=footerKeys.filter(k=>k!=='result').map(col).filter(Boolean).map(c=>`<span class="report-card-foot-item">${esc(c.label)}: ${value(c)}</span>`).join(' · ');
    const consumed=[...selected.map(c=>c.key),...footerKeys];
    if(player){
        const status=row.tag?membershipStatus(row.tag,store.clan,store.dataAvailability?.clan):null;
        const departed=status==='Ausgetreten';
        const metaHtml=(Number.isInteger(row.th)&&row.th>0?'TH '+row.th:'')+(departed?' <span class="player-card-status-loss">'+esc(uiText('Ausgetreten'))+'</span>':status==='Kaderstand offen'?' · '+esc(uiText(status)):'');
        return playerStatCardHtml({className:'cw-report-data-card report-player-stat',name:row.name,tag:row.tag,th:row.th,metaHtml,nameHtml:row.tag?`<a class="player-link" href="${esc(playerProfileHref(row.tag))}">${esc(row.name||row.tag)}</a>`:undefined,metrics,footerHtml:footer,detailHtml:disclosure([...consumed,'name']),tone:departed?'loss':null});
    }
    const heading=col('opp')||col('opponent');
    const result=col('result');
    const identity=heading?value(heading):'';
    const identityHtml=result?`<div class="report-clan-heading">${identity}<span class="report-outcome" aria-label="${esc(result.label)}">${value(result)}</span></div>`:identity;
    return analyticalStatCardHtml({className:'cw-report-data-card report-clan-stat',identityHtml,metrics,footerHtml:footer,detailHtml:disclosure([...consumed,heading?.key])});
}
function mountWarReportCards(container,{columns,rows,sort,caption,limit=10,noun='rows',variant='player',remember=null}){
    const sortable=columns.filter(c=>!c.hidden&&c.sortable!==false);
    let list=rows, key=(sortable.some(c=>c.key===remember?.key)?remember.key:null)||sort?.key||sortable[0]?.key,dir=remember?.dir||sort?.dir||'asc';
    container.innerHTML=`<div class="controls section-filters cw-report-sort">${select("report-sort",uiText("Sortieren nach"),sortable.map(c=>({value:c.key,label:c.label})),key)}<button class="btn" type="button" data-report-direction aria-label="${uiText("Sortierrichtung ändern")}">${dir==='desc'?uiText("Absteigend"):uiText("Aufsteigend")}</button></div><div data-report-cards aria-label="${esc(caption||'')}"></div>`;
    const reportCards=container.querySelector('[data-report-cards]');
    const paged=mountPagedList(reportCards,{className:'cw-report-card-list '+(variant==='attack'?'report-matchup-list':variant==='player'||variant==='plan-member'?'report-player-list':'report-clan-list'),pageSize:limit,noun,remember});
    const getSorted=()=>{const col=columns.find(c=>c.key===key);return [...list].sort((a,b)=>{const x=col?.value(a),y=col?.value(b);if(x==null)return y==null?0:1;if(y==null)return -1;return (typeof x==='number'&&typeof y==='number'?x-y:String(x).localeCompare(String(y),undefined,{numeric:true}))*(dir==='desc'?-1:1);});};
    const draw=()=>paged.setItems(getSorted().map(r=>reportDataCard(r,columns,{variant})));
    bindSelect(container,"report-sort",v=>{key=v;if(remember)remember.key=key;draw();});
    container.querySelector('[data-report-direction]').addEventListener('click',e=>{dir=dir==='desc'?'asc':'desc';if(remember)remember.dir=dir;e.target.textContent=dir==='desc'?uiText("Absteigend"):uiText("Aufsteigend");draw();});
    draw();return {getSorted,setRows(rows){list=rows;draw();}};
}
function drawReportChart(body,id,config) {
    const canvas=body.querySelector('#'+id);
    const hasData=!!config;
    canvas.parentElement.hidden=!hasData;
    body.querySelector('#'+id+'Empty').hidden=hasData;
    if(hasData)chart(canvas,config);
    else clearChart(canvas);
}
/* ---------------- Report definitions ---------------- */

const REPORTS = [
    {
        id: 'member-performance', icon: icons.user, title: tr("Member war performance"),
        desc: tr("Attacks used and missed, stars, three-star rate and defense for every member."),
        render(body, s) {
            s.range ??= 'all'; s.kind ??= 'regular'; s.current ??= 'current';
            body.innerHTML = `<section class="card summary-frame"><div class="card-head"><h2 class="card-title">${tr("Member war performance")}</h2></div><div class="section-filters">
                    ${select('range', tr("Time range"), rangeOptions, s.range)}
                    ${select('kind', tr("War type"), [{ value: 'all', label: tr("All wars") }, { value: 'regular', label: tr("Regular") }, { value: 'cwl', label: tr("CWL") }], s.kind)}
                    ${select('current', tr("Members"), [{ value: 'current', label: tr("Current members"),tone:'win' }, { value: 'everyone', label: tr("Include former") }], s.current)}
                </div>
                <div class="kpis five summary-frame-kpis" id="mpKpis"></div>${reportCoverage(["wars","archiveWars"])}<p class="note">${uiText("Angriffsquote nur aus bestätigter Teilnahme; Verteidigung: je Krieg stärkster erfasster Gegnerangriff.")}</p>
                <div class="summary-frame-detail" id="mpTable"></div></section>`;
            const columns = [
                { key: 'name', label: tr("Player"), sticky: true, value: r => r.name, render: r => playerCell(r) },
                { key: 'th', label: 'TH', cardHidden:true, num: true, value: r => r.th },
                { key: 'wars', label: tr("Wars"), num: true, value: r => r.wars },
                { key: 'used', label: tr("Attacks"), num: true, value: r => r.used },
                {key:'knownUsed',label:uiText("Bestätigte Angriffe"),num:true,value:r=>r.available?r.knownUsed:null,render:r=>r.available?`${r.knownUsed}/${r.available}`:'—',exportValue:r=>r.available?r.knownUsed:null},
                { key: 'available', label: tr("Available"), num: true, value: r => r.available||null, hidden: true },
                { key: 'missed', label: tr("Missed"), num: true, value: r => r.missed, render: r => r.missed==null?'—':r.missed ? `<span class="down">${r.missed}</span>` : '0' },
                { key: 'usage', label: tr("Usage"), num: true, value: r => r.usage, render: r => pctCell(r.usage), exportValue: r => r.usage == null ? '' : +(r.usage * 100).toFixed(1) },
                { key: 'stars', label: tr("Stars"), num: true, value: r => r.stars },
                { key: 'avg', label: tr("Avg stars"), num: true, value: r => r.avgStars, render: r => fix(r.avgStars), exportValue: r => r.avgStars == null ? '' : +r.avgStars.toFixed(2) },
                { key: 'triple', label: tr("3-star rate"), num: true, value: r => r.tripleRate, render: r => pctCell(r.tripleRate), exportValue: r => r.tripleRate == null ? '' : +(r.tripleRate * 100).toFixed(1) },
                { key: 'dest', label: tr("Avg %"), num: true, value: r => r.avgDestruction, render: r => r.avgDestruction == null ? '—' : `${r.avgDestruction.toFixed(1)}%`, exportValue: r => r.avgDestruction == null ? '' : +r.avgDestruction.toFixed(1) },
                { key: 'thdiff', label: tr("Avg TH hit"), num: true, title: tr("Average Town Hall difference of targets (+ = attacked up)"), value: r => r.avgThDiff, render: r => r.avgThDiff == null ? '—' : (r.avgThDiff > 0 ? '+' : '') + r.avgThDiff.toFixed(1), exportValue: r => r.avgThDiff == null ? '' : +r.avgThDiff.toFixed(2) },
                {key:'defended',label:uiText("Kriege mit Verteidigungsdaten"),num:true,value:r=>r.defended||null},
                { key: 'def', label: uiText("Ø gegnerische Sterne"), num: true, value: r => r.avgConceded, render: r => fix(r.avgConceded), exportValue: r => r.avgConceded == null ? '' : +r.avgConceded.toFixed(2) }
            ];
            const allColumns = columns;
            const visibleColumns = columns.filter(c => !c.hidden);
            let table;
            const data = () => {
                const scope=reportWarScope({kind:s.kind,from:rangeStartDay(s.range),clan:store.clan?.tag});
                const wars=store.wars.filter(scope.war);
                const rows=memberWarStats(wars,store.archiveWars,{archiveScope:scope.archive}).filter(r=>s.current==='everyone'||r.current);
                return rows;
            };
            const draw = () => {
                const rows=data();
                const t=summarizeMemberWarRows(rows);
                body.querySelector('#mpKpis').innerHTML = [
                    kpi(tr("Wars"), t.wars, rangeLabel(s.range)),
                    kpi(tr("Avg stars"), fix(t.avgStars), tr("{0} attacks", num(t.attacks))),
                    kpi(tr("3-star rate"), pctCell(t.tripleRate), tr("{0} triples", t.triples)),
                    kpi(tr("Missed attacks"), t.missed??"—", t.available?uiText("Bestätigte Angriffe")+": "+t.knownUsed+"/"+t.available:uiText("Teilnahme nicht bestätigt"), t.missed ? 'down' : ''),
                    kpi(tr("Avg destruction"), t.avgDestruction == null ? '—' : `${t.avgDestruction.toFixed(1)}%`)
                ].join('');
                if (!table) table = mountWarReportCards(body.querySelector('#mpTable'), { columns: visibleColumns, rows, sort: { key: 'stars', dir: 'desc' }, caption: tr("Member war performance"), noun: 'members',variant:'player',remember:s.memberCards??={} });
                else table.setRows(rows);
            };
            bindSelect(body, 'range', v => { s.range = v; draw(); });
            bindSelect(body, 'kind', v => { s.kind = v; draw(); });
            bindSelect(body, 'current', v => { s.current = v; draw(); });
            draw();
            const sub = () => `${rangeLabel(s.range)} · ${s.kind === 'all' ? tr("all wars") : s.kind === 'cwl' ? tr("CWL wars") : tr("regular wars")}`;
            return {
                xlsx: () => exportExcel(tr("Member war performance"), [{ name: tr("Members"), ...tableData(allColumns, table.getSorted()) }], { subtitle: sub() }),
                pdf: () => exportPdf(tr("Member war performance"), sub(), [tableData(visibleColumns, table.getSorted())])
            };
        }
    },
    {
        id: 'attack-usage', icon: icons.activity, title: tr("Attack usage per war"),
        desc: tr("Average attack usage and actual attacks per completed CW or CWL."),
        render(body, s) {
            s.kind ??= 'regular'; s.range ??= 'all';
            body.innerHTML = `<section class="card summary-frame"><div class="card-head"><div><h2 class="card-title">${tr("Attack usage per war")}</h2><p class="card-sub">${tr("Actual attacks divided by available attacks. Only confirmed final totals; each war has equal weight in the average.")}</p></div></div><div class="section-filters">
                ${select('range', tr("Time range"), rangeOptions, s.range)}
                ${select('kind',tr("War type"),warKinds,s.kind)}
                </div><div class="kpis summary-frame-kpis" id="auKpis"></div>${reportCoverage(["wars","history"])}
                <div class="summary-frame-detail">
                <div class="chart-box"><canvas id="auChart" aria-label="${tr('Attack usage per war')}"></canvas></div><p id="auChartEmpty" class="note" hidden>${tr("No data")}</p></div></section>
                <section class="card"><div class="card-head"><h2 class="card-title">${tr("All wars")}</h2></div><div id="auTable"></div></section>`;
            const cols=[
                {key:'date',label:tr('Date'),value:r=>r.endTime,render:r=>fmtDate(parseCoc(r.endTime)),exportValue:r=>cocDay(r.endTime)},
                {key:'opponent',label:tr('Opponent'),value:r=>r.enemy.name||r.enemy.tag,render:r=>reportClanCell(r.enemy,r.id)},
                {key:'kind',label:tr('Type'),value:r=>r.kind==='cwl'?'CWL':'CW'},
                {key:'size',label:tr('Size'),num:true,value:r=>r.teamSize,render:r=>`${r.teamSize}v${r.teamSize}`},
                {key:'used',label:tr('Attacks'),num:true,value:r=>r.used,render:r=>`${r.used}/${r.available}`},
                {key:'available',cardHidden:true,label:tr('Available'),num:true,value:r=>r.available},
                {key:'rate',label:tr('Attack usage'),num:true,value:r=>r.rate,render:r=>pctCell(r.rate,1),exportValue:r=>+(r.rate*100).toFixed(1)}
            ];
            let table;
            const draw=()=>{
                const scope=reportWarScope({kind:s.kind,from:rangeStartDay(s.range),clan:store.clan.tag});
                const rows=attackUsageRows(store.wars,store.history?.warlog||[],store.clan.tag).filter(scope.war);
                const avg=averageAttackUsage(rows);
                body.querySelector('#auKpis').innerHTML=[
                    kpi(tr('Avg attack usage'),pctCell(avg.rate,1),tr('{0} wars',avg.count)),
                    kpi(tr('Attacks'),rows.length?num(rows.reduce((n,r)=>n+r.used,0)):'—'),
                    kpi(tr('Available'),rows.length?num(rows.reduce((n,r)=>n+r.available,0)):'—'),
                    kpi(tr('Wars'),num(rows.length),rangeLabel(s.range))
                ].join('');
                const chronological=[...rows].reverse();
                if(rows.length){
                    const config=lineConfig(chronological.map(r=>fmtDay(parseCoc(r.endTime))),chronological.map(r=>r.rate*100),{label:tr('Attack usage'),yMin:0,yMax:100,yFormat:v=>v+'%',tooltipTitle:items=>fmtDate(parseCoc(chronological[items[0].dataIndex].endTime))+' · '+(chronological[items[0].dataIndex].enemy.name||chronological[items[0].dataIndex].enemy.tag)});
                    config.options.plugins.tooltip.callbacks.label=ctx=>{const r=chronological[ctx.dataIndex];return pctCell(r.rate,1)+' · '+r.used+'/'+r.available;};
                    drawReportChart(body,'auChart',config);
                } else drawReportChart(body,'auChart',null);
                if(!table)table=mountWarReportCards(body.querySelector('#auTable'),{columns:cols,rows,sort:{key:'date',dir:'desc'},caption:tr('Attack usage per war'),limit:15,noun:'wars',variant:'usage',remember:s.warCards??={}});
                else table.setRows(rows);
            };
            bindSelect(body,'range',v=>{s.range=v;draw();});
            bindSelect(body,'kind',v=>{s.kind=v;draw();});
            draw();
            const sub=()=>rangeLabel(s.range)+' · '+kindLabel(s.kind);
            return {
                xlsx:()=>exportExcel(tr('Attack usage per war'),[{name:tr('Attack usage'),...tableData(cols,table.getSorted())}],{subtitle:sub()}),
                pdf:()=>exportPdf(tr('Attack usage per war'),sub(),[tableData(cols,table.getSorted())],{charts:body.querySelector('#auChart').parentElement.hidden?[]:[body.querySelector('#auChart')]})
            };
        }
    },
    {
        id: 'war-stats', icon: icons.wars, title: tr("Clan war statistics"),
        desc: tr("Win/loss record by month, star rate per war, and every war result."),
        render(body, s) {
            s.kind ??= 'regular'; s.range ??= 'all';
            body.innerHTML = `<section class="card summary-frame"><div class="card-head"><h2 class="card-title">${tr("Clan war statistics")}</h2></div><div class="section-filters">${select("range",tr("Time range"),rangeOptions,s.range)} ${select('kind', tr("War type"), [{ value: 'all', label: tr("All wars") }, { value: 'regular', label: tr("Regular") }, { value: 'cwl', label: tr("CWL") }], s.kind)}</div>
                <div class="kpis five summary-frame-kpis" id="wsKpis"></div>${reportCoverage(["wars","history","archiveWars"])}<p class="note">${uiText("CWL-Saisonwerte ohne Einzelgegner ausgeschlossen. Kampfwerte basieren auf erfassten Angriffen.")}</p>
                <div class="grid-2 summary-frame-detail cw-report-charts">
                    <section><div class="card-head"><div><h2 class="card-title">${tr("Record by month")}</h2><p class="card-sub">${tr("Includes the clan's public war log")}</p></div></div>
                        <div class="chart-box"><canvas id="wsMonths" aria-label="${tr("Wins, losses and draws by month")}"></canvas></div><p id="wsMonthsEmpty" class="note" hidden>${tr("No data")}</p>
                        <div class="league-chart-legend"><span><i style="background:var(--chart-good)"></i>${tr("Wins")}</span><span><i style="background:var(--chart-bad)"></i>${tr("Losses")}</span><span><i style="background:var(--chart-neutral)"></i>${tr("Draws")}</span></div></section>
                    <section><div class="card-head"><div><h2 class="card-title">${tr("Stars won per war")}</h2><p class="card-sub">${tr("Share of available stars, confirmed war results")}</p></div></div>
                        <div class="chart-box"><canvas id="wsStars" aria-label="${tr("Share of stars won per war")}"></canvas></div><p id="wsStarsEmpty" class="note" hidden>${tr("No data")}</p></section>
                </div></section>
                <section class="card"><div class="card-head"><h2 class="card-title">${tr("All wars")}</h2></div><div id="wsTable"></div></section>`;
            const columns = [
                { key: 'date', label: tr("Date"), value: r => r.endTime, render: r => fmtDate(parseCoc(r.endTime)), exportValue: r => cocDay(r.endTime) },
                { key: 'opp', label: tr("Opponent"), value: r => r.opponent?.name || '', render: r => reportClanCell(r.opponent,r.id,r.kind === 'cwl' ? tr("CWL season total") : '—'), exportValue: r => r.opponent?.name || (r.kind === 'cwl' ? tr("CWL season total") : '') },
                { key: 'kind', label: tr("Type"), value: r => r.kind, render: r => r.kind === 'cwl' ? ("<span class=\"badge gold\">" + tr("CWL") + "</span>") : tr("Regular"), exportValue: r => r.kind === 'cwl' ? tr("CWL") : tr("Regular") },
                { key: 'size', label: tr("Size"), num: true, value: r => r.teamSize },
                { key: 'result', label: tr("Result"), value: r => r.result || '', render: r => r.result ? `<span class="badge ${r.result}">${{ win: tr("Win"), loss: tr("Loss"), draw: tr("Draw") }[r.result]}</span>` : '—', exportValue: r => ({ win: tr("Win"), loss: tr("Loss"), draw: tr("Draw") }[r.result] || '') },
                { key: 'stars', label: tr("Stars"), num: true, value: r => r.clanStars, render: r => `${r.clanStars ?? '—'} – ${r.oppStars ?? '—'}`, exportValue: r => r.clanStars },
                { key: 'oppStars', label: tr("Opp. stars"), num: true, value: r => r.oppStars, hidden: true },
                { key: 'dest', label: tr("Destruction"), num: true, value: r => r.clanDest, render: r => r.clanDest == null || (r.kind === 'cwl' && !r.id) ? '—' : `${r.clanDest.toFixed(1)}% – ${Number.isFinite(r.oppDest)?r.oppDest.toFixed(1)+'%':'—'}`, exportValue: r => r.clanDest == null || (r.kind === 'cwl' && !r.id) ? '' : +r.clanDest.toFixed(2) },
                { key: 'oppDest', label: tr("Opp. destruction"), num: true, value: r => r.oppDest, hidden: true }
            ];
            const visible = columns.filter(c => !c.hidden);
            let table;
            const entries = () => warHistory().filter(e => !e.aggregate&&(e.phase === 'ended' || e.result)&&reportWarScope({kind:s.kind,from:rangeStartDay(s.range),clan:store.clan.tag}).war(e));
            const draw = () => {
                const list = entries();
                const rec = record(list);
                const scores=warStarHistory(list);
                const scope=reportWarScope({kind:s.kind,from:rangeStartDay(s.range),clan:store.clan.tag});
                const tracked = store.wars.filter(scope.war);
                const t = clanWarTotals(tracked,store.archiveWars,{archiveScope:scope.archive});
                body.querySelector('#wsKpis').innerHTML = [
                    kpi(tr("Record"), rec.total?`${rec.win}–${rec.loss}–${rec.draw}`:'—', tr("{0} wars (W–L–D)", rec.total)),
                    kpi(tr("Win rate"), rec.total ? `${Math.round(rec.winRate * 100)}%` : '—'),
                    kpi(tr("Star rate"), pctCell(scores.length?scores.reduce((sum,e)=>sum+e.rate,0)/scores.length:null), tr("{0} wars",scores.length)),
                    kpi(tr("Avg stars / attack"), fix(t.avgStars),tr("{0} attacks",num(t.attacks))),
                    kpi(tr("3-star rate"), pctCell(t.tripleRate),tr("{0} triples",t.triples))
                ].join('');
                if (!table) table = mountWarReportCards(body.querySelector('#wsTable'), { columns: visible, rows: list, sort: { key: 'date', dir: 'desc' }, caption: tr("All wars"), noun: 'wars',variant:'stats',remember:s.warCards??={} });
                else table.setRows(list);

                const months = recordByMonth(list);
                const keys = [];
                const newest=[...months.keys()].at(-1),oldest=[...months.keys()][0];
                if(newest){const end=new Date(newest+'-01T00:00:00Z'),start=new Date(end);start.setUTCMonth(start.getUTCMonth()-17);
                    if(oldest>start.toISOString().slice(0,7))start.setTime(Date.parse(oldest+'-01T00:00:00Z'));
                    while(start<=end){keys.push(start.toISOString().slice(0,7));start.setUTCMonth(start.getUTCMonth()+1);}
                }
                const ds = (label, k, color) => ({ label, data: keys.map(m => months.get(m)?.[k]??null), backgroundColor: color, borderRadius: 3, stack: 's' });
                drawReportChart(body,'wsMonths',keys.length?{
                    type: 'bar',
                    data: { labels: keys.map(fmtMonth), datasets: [ds(tr("Wins"), 'win', cssVar('--chart-good')), ds(tr("Losses"), 'loss', cssVar('--chart-bad')), ds(tr("Draws"), 'draw', cssVar('--chart-neutral'))] },
                    options: { scales: { x: { stacked: true, grid: { display: false } }, y: { stacked: true, ticks: { precision: 0 } } } }
                }:null);
                const config=scores.length?lineConfig(scores.map(w=>fmtDay(parseCoc(w.endTime))),scores.map(w=>+(w.rate*100).toFixed(1)),
                    {label:tr("Stars won"),color:cssVar('--accent-solid'),yMin:0,yMax:100,yFormat:v=>`${v}%`,tooltipTitle:items=>{const w=scores[items[0]?.dataIndex];return w?fmtDate(parseCoc(w.endTime))+' · '+(w.opponent?.name||w.opponent?.tag||'—'):'';}}):null;
                if(config)config.options.plugins.tooltip.callbacks.label=ctx=>{const w=scores[ctx.dataIndex];return w?`${w.clanStars}/${w.teamSize*3} ★ · ${pctCell(w.rate,1)}`:'';};
                drawReportChart(body,'wsStars',config);
            };
            bindSelect(body, 'kind', v => { s.kind = v; draw(); });
            bindSelect(body, 'range', v => { s.range = v; draw(); });
            draw();
            return {
                xlsx: () => exportExcel(tr("Clan war statistics"), [
                    { name: tr("Wars"), ...tableData(columns, table.getSorted()) },
                    { name: tr("By month"), header: [tr("Month"), tr("Wins"), tr("Losses"), tr("Draws")], body: [...recordByMonth(entries())].map(([m, r]) => [m, r.win, r.loss, r.draw]) }
                ], { subtitle: rangeLabel(s.range)+" · "+kindLabel(s.kind) }),
                pdf: () => exportPdf(tr("Clan war statistics"), rangeLabel(s.range)+" · "+kindLabel(s.kind), [tableData(columns, table.getSorted())], { charts: ['wsMonths','wsStars'].map(id=>body.querySelector('#'+id)).filter(c=>!c.parentElement.hidden) })
            };
        }
    },
    {
        id: 'predictions', icon: icons.trend, title: tr("Prediction track record"),
        desc: tr("Retrospective predictions for tracked CW and CWL, compared with actual results."),
        render(body, s) {
            s.limit ??= '10';
            s.kind ??= 'regular';
            body.innerHTML = `<section class="card summary-frame"><div class="card-head"><h2 class="card-title">${tr("Prediction track record")}</h2></div><div class="section-filters">${select('limit', tr("Wars"), [{ value: '10', label: tr("Last 10") }, { value: '25', label: tr("Last 25") }, { value: 'all', label: tr("All tracked") }], s.limit)} ${select('kind',tr("War type"),warKinds,s.kind)}</div>
                <div class="kpis five summary-frame-kpis" id="prKpis" aria-live="polite"></div>
                <div class="summary-frame-detail"><h2 class="card-title">${tr("Model comparison")}</h2><p class="card-sub">${tr("Model comparison explanation")}</p><div id="prComparison" aria-live="polite"></div>${reportCoverage(["wars","history","archiveWars"])}<p class="note">${uiText("Das Referenzmodell verwendet die bisherige Grundsimulation ohne individuelle gelernte Matchup- und Rush-Korrektur. Es ist kein archivierter früherer Softwarestand.")}</p></div><div class="summary-frame-detail"><h2 class="card-title">${uiText("Planvergleich · CW")}</h2><p class="card-sub">${uiText("Gleiche Kriege, mit und ohne nachweisbaren Plan vor Kampfbeginn. Keine damals gespeicherte Prognose.")}</p><div id="prPlanComparison" aria-live="polite"></div></div></section>
                <section class="card"><div class="card-head"><div><h2 class="card-title">${uiText("Unser aktuelles Prognosemodell")}</h2><p class="card-sub">${uiText("Rückrechnung vor Kampfbeginn · keine gespeicherten damaligen Prognosen")}</p></div><span class="badge gold">${uiText("Matchup-Modell")}</span></div>
                    <div class="cw-report-data-grid cw-forecast-method">
                        <div class="cw-report-metric"><strong>1 · Matchups</strong><span class="note">${uiText("TH-Stufen, individuelle Stern- und Zerstörungsleistung gegen vergleichbare Ziele; Clanwerte als Rückfall bei wenig Daten.")}</span></div>
                        <div class="cw-report-metric"><strong>${uiText("2 · Ausbau &amp; Teilnahme")}</strong><span class="note">${uiText("Rush-Korrektur aus ausreichend datierten lokalen Messungen; erwartete Angriffsquote und Kriegsformat.")}</span></div>
                        <div class="cw-report-metric"><strong>3 · Simulation</strong><span class="note">${uiText("2.000 simulierte Verläufe, bestes Ergebnis jeder Basis zählt; bei Sterngleichheit entscheidet Zerstörung.")}</span></div>
                        <div class="cw-report-metric"><strong>${uiText("4 · Kalibrierung")}</strong><span class="note">${uiText("Bis zu 20 frühere vollständig erfasste Kriege korrigieren die Ausgangsstärke; nach Kampfbeginn fließen tatsächliche Angriffe ein.")}</span></div>
                    </div>
                    <details class="scout-more"><summary>${uiText("Wie wird die Prognose bewertet?")}</summary><div class="stack"><p class="note">${uiText("Richtig vorhergesagt bedeutet: Das wahrscheinlichste Einzelergebnis (Sieg, Unentschieden oder Niederlage) stimmt mit dem tatsächlichen Ergebnis überein. Das ist keine Garantie. Ein Sieg mit 60 % Wahrscheinlichkeit kann auch ausbleiben.")}</p><p class="note">${uiText("Der Brier-Score bewertet alle drei Wahrscheinlichkeiten: 0 ist perfekt, 0,67 entspricht je einem Drittel. Der mittlere absolute Sternfehler zählt die Abweichung der erwarteten Sterne beider Clans, ohne dass sich Über- und Unterschätzungen aufheben.")}</p><p class="note">${uiText("Die Rückrechnung verwendet datierte historische Informationen vor Kriegsbeginn, soweit verfügbar, und die rekonstruierte Aufstellung. Später erfasste historische Daten können inzwischen ergänzt worden sein. Das ist keine unveränderliche damalige Prognose.")}</p></div></details>
                </section>
                <section class="card"><div class="card-head"><div><h2 class="card-title">${tr("Pre-war prediction vs result")}</h2>
                    <p class="card-sub">${uiText("Aktuelles Modell gegen tatsächliches Ergebnis – Farbmarkierung und Haken kennzeichnen das eingetretene Ergebnis.")}</p></div></div>
                    <div id="prTable" aria-live="polite"><p class="note">${tr("Checking past predictions…")}</p></div></section>`;
            const call = { win: tr("Win"), draw: tr("Draw"), loss: tr("Loss") };
            const columns = [
                { key: 'date', label: tr("Date"), value: r => r.war.endTime, render: r => fmtDate(parseCoc(r.war.endTime)), exportValue: r => cocDay(r.war.endTime) },
                { key: 'opp', label: tr("Opponent"), value: r => r.war.opponent.name, render: r => `${reportClanCell(r.war.opponent,r.war.id)}<div class="cw-forecast-prob">${probBar(r.pre,{result:r.result})}${probLegend(r.pre,r.result)}</div>` },
                { key: 'oldWin', label: tr("Previous model: win"), num: true, value: r => r.legacy?.pWin, render:r=>pctCell(r.legacy?.pWin), exportValue:r=>r.legacy?+(r.legacy.pWin*100).toFixed(1):null },
                { key: 'win', cardHidden:true, label: tr("Win"), num: true, value: r => r.pre.pWin, render: r => r.pre.outcome === 'win' ? `<b>${pctCell(r.pre.pWin)}</b>` : pctCell(r.pre.pWin), exportValue: r => +(r.pre.pWin * 100).toFixed(1) },
                { key: 'draw', cardHidden:true, label: tr("Draw"), num: true, value: r => r.pre.pDraw, render: r => r.pre.outcome === 'draw' ? `<b>${pctCell(r.pre.pDraw)}</b>` : pctCell(r.pre.pDraw), exportValue: r => +(r.pre.pDraw * 100).toFixed(1) },
                { key: 'loss', cardHidden:true, label: tr("Loss"), num: true, value: r => r.pre.pLoss, render: r => r.pre.outcome === 'loss' ? `<b>${pctCell(r.pre.pLoss)}</b>` : pctCell(r.pre.pLoss), exportValue: r => +(r.pre.pLoss * 100).toFixed(1) },
                { key: 'proj', label: tr("Projected"), num: true, value: r => r.pre.us.mean - r.pre.them.mean, render: r => `${Math.round(r.pre.us.mean)}–${Math.round(r.pre.them.mean)}`, exportValue: r => `${Math.round(r.pre.us.mean)}-${Math.round(r.pre.them.mean)}` },
                { key: 'actual', label: tr("Actual"), num: true, value: r => r.war.clan.stars - r.war.opponent.stars, render: r => `${r.war.clan.stars}–${r.war.opponent.stars}`, exportValue: r => `${r.war.clan.stars}-${r.war.opponent.stars}` },
                { key: 'result', label: tr("Result"), value: r => r.result, render: r => resultBadge(r.result), exportValue: r => call[r.result] },
                { key: 'right', label: tr("Called it"), value: r => r.pre.outcome === r.result ? 1 : 0, render: r => `<span class="badge ${r.pre.outcome===r.result?'win':'loss'}">${r.pre.outcome===r.result?uiText("Richtig"):uiText("Falsch")}</span><div class="note">${uiText("Prognose")}: ${call[r.pre.outcome]} · ${pctCell(Math.max(r.pre.pWin,r.pre.pDraw,r.pre.pLoss),1)}</div>`, exportValue: r => r.pre.outcome === r.result ? tr("Yes") : tr("No (said {0})", call[r.pre.outcome]) },
                {key:'starError',label:tr("Mean absolute star error"),num:true,value:r=>(Math.abs(r.pre.us.mean-r.war.clan.stars)+Math.abs(r.pre.them.mean-r.war.opponent.stars))/2,render:r=>fix((Math.abs(r.pre.us.mean-r.war.clan.stars)+Math.abs(r.pre.them.mean-r.war.opponent.stars))/2,1)},
                {key:'coverage',label:uiText("Individuelle Matchup-Daten (wir / Gegner)"),value:r=>r.pre.inputs.ourMatchupPlayers,render:r=>`${r.pre.inputs.ourMatchupPlayers}/${r.war.teamSize} · ${r.pre.inputs.theirMatchupPlayers}/${r.war.teamSize}`,exportValue:r=>`${r.pre.inputs.ourMatchupPlayers}/${r.war.teamSize} · ${r.pre.inputs.theirMatchupPlayers}/${r.war.teamSize}`},
                {key:'reference',label:uiText("Referenzmodell · Prognose"),value:r=>r.legacy?call[r.legacy.outcome]:'—',render:r=>r.legacy?`${call[r.legacy.outcome]} · ${Math.round(r.legacy.us.mean)}–${Math.round(r.legacy.them.mean)} ★`:'—',exportValue:r=>r.legacy?`${call[r.legacy.outcome]} · ${Math.round(r.legacy.us.mean)}–${Math.round(r.legacy.them.mean)}`:'—'},
                {key:'planned',label:uiText("Mit historischem Plan"),value:r=>r.planned?call[r.planned.outcome]:null,render:r=>r.planned?`${call[r.planned.outcome]} · ${pctCell(r.planned.pWin)} · ${fix(r.planned.us.mean,1)}–${fix(r.planned.them.mean,1)} ★`:'—',exportValue:r=>r.planned?`${call[r.planned.outcome]} · ${pctCell(r.planned.pWin)} · ${fix(r.planned.us.mean,1)}–${fix(r.planned.them.mean,1)}`:null},
                {key:'interval',label:uiText("80 % Sternintervall (wir / Gegner)"),value:r=>r.pre.us.hi-r.pre.us.lo,render:r=>`${r.pre.us.lo}–${r.pre.us.hi} / ${r.pre.them.lo}–${r.pre.them.hi}`,exportValue:r=>`${r.pre.us.lo}–${r.pre.us.hi} / ${r.pre.them.lo}–${r.pre.them.hi}`}
            ];
            let table = null, rows = [], run = 0;
            const draw = () => {
                const id = ++run;
                const box = body.querySelector('#prTable');
                table=null;rows=[];box.innerHTML = ("<p class=\"note\">" + tr("Checking past predictions…") + "</p>");
                body.querySelector('#prKpis').innerHTML='';body.querySelector('#prComparison').innerHTML='';body.querySelector('#prPlanComparison').innerHTML='';
                const limit = s.limit === 'all' ? Infinity : Number(s.limit);
                Promise.resolve(store.session?.role&&store.warPlansState!=='ok'?loadWarPlans():null).then(()=>predictionRecord(store.wars.filter(w => s.kind==='all'||(s.kind==='cwl' ? w.kind==='cwl' : w.kind!=='cwl')), { limit, compare:true, comparePlan:store.warPlansState==='ok', cancelled: () => id !== run || !box.isConnected })).then(list => {
                    if (!list || id !== run || !box.isConnected) return;
                    rows = list;
                    const a = recordAccuracy(rows);
                    const paired=rows.filter(r=>r.legacy), latest=recordAccuracy(paired), old=recordAccuracy(paired.map(r=>({...r,pre:r.legacy})));
                    const error=(rs,key)=>rs.length?rs.reduce((sum,r)=>sum+Math.abs(r[key].us.mean-r.war.clan.stars)+Math.abs(r[key].them.mean-r.war.opponent.stars),0)/(2*rs.length):null;
                    const metrics=[
                        [tr("Called it"),old.n?`${old.hits}/${old.n}`:'—',latest.n?`${latest.hits}/${latest.n}`:'—'],
                        [tr("Brier score"),fix(old.brier,3),fix(latest.brier,3)],
                        [tr("Chance given to the result"),pctCell(old.given,1),pctCell(latest.given,1)],
                        [tr("Mean absolute star error"),fix(error(paired,'legacy'),2),fix(error(paired,'pre'),2)]
                    ];
                    body.querySelector('#prComparison').innerHTML=paired.length?`<p class="note">${tr("{0} wars",paired.length)} · ${tr("Retrospective comparison, not saved historical forecasts")}</p><div class="kpis summary-frame-kpis">${metrics.map(([label,old,current])=>kpi(label,current,tr("Previous model")+": "+old,"",{beforeSub:`<small class="note">${tr("New model")}</small>`})).join('')}</div>${paired.length<20?'<p class="note">'+tr("Small comparison sample")+'</p>':''}`:'<p class="note">'+tr("No finished tracked wars yet.")+'</p>';
                    const withPlan=rows.filter(r=>r.planned),baseline=recordAccuracy(withPlan),planned=recordAccuracy(withPlan.map(r=>({...r,pre:r.planned})));
                    body.querySelector('#prPlanComparison').innerHTML=withPlan.length?`<p class="note">${tr("{0} wars",withPlan.length)}</p><div class="kpis summary-frame-kpis">${[
                        [tr("Called it"),`${planned.hits}/${planned.n}`,`${baseline.hits}/${baseline.n}`],
                        [tr("Brier score"),fix(planned.brier,3),fix(baseline.brier,3)],
                        [tr("Chance given to the result"),pctCell(planned.given,1),pctCell(baseline.given,1)],
                        [tr("Mean absolute star error"),fix(error(withPlan,'planned'),2),fix(error(withPlan,'pre'),2)]
                    ].map(([label,v,base])=>kpi(label,v,uiText("Ohne Plan")+": "+base)).join('')}</div>${withPlan.length<20?'<p class="note">'+tr("Small comparison sample")+'</p>':''}`:'<p class="note">'+uiText("Kein historischer CW-Plan vor Kampfbeginn nachweisbar oder zugänglich.")+'</p>';
                    body.querySelector('#prKpis').innerHTML = [
                        kpi(tr("Called it"), a.n ? `${a.hits}/${a.n}` : '—', a.n ? tr("{0}% of wars", Math.round(a.hits / a.n * 100)) : uiText("Keine vollständig erfassten Kriege")),
                        kpi(tr("Chance given to the result"), a.given == null ? '—' : pctCell(a.given), uiText("Durchschnitt · höher ist besser")),
                        kpi(tr("Brier score"), a.brier == null ? '—' : a.brier.toFixed(2), uiText("0 ist optimal · 0,67 entspricht Raten")),
                        kpi(tr("Misses"), a.n ? a.n - a.hits : '—', a.n ? uiText("Kriege mit falscher Ergebnisprognose") : ''),
                        kpi(tr("Mean absolute star error"),fix(error(rows,'pre'),2),uiText("Pro Clan · niedriger ist besser"))
                    ].join('');
                    if (!rows.length) { box.innerHTML = ("<p class=\"empty\">" + tr("No finished tracked wars yet.") + "</p>"); table = null; return; }
                    if (!table) { box.innerHTML = ''; table = mountWarReportCards(box, { columns, rows, sort: { key: 'date', dir: 'desc' }, caption: tr("Pre-war prediction vs result"), noun: 'wars',variant:'prediction',remember:s.warCards??={} }); }
                    else table.setRows(rows);
                }).catch(error=>{if(id===run&&box.isConnected){console.error(error);table=null;rows=[];box.innerHTML=("<p class=\"note\">"+uiText("Prognoseauswertung konnte nicht berechnet werden.")+"</p>");body.querySelector('#prKpis').innerHTML='';body.querySelector('#prComparison').innerHTML='';body.querySelector('#prPlanComparison').innerHTML='';}});
            };
            bindSelect(body, 'limit', v => { s.limit = v; draw(); });
            bindSelect(body, 'kind', v => { s.kind = v; draw(); });
            draw();
            const sub = () => kindLabel(s.kind)+' · '+(s.limit==='all'?tr('All tracked'):tr('Last {0}',s.limit));
            return {
                xlsx: () => exportExcel(tr("Prediction track record"), [{ name: tr("Predictions"), ...tableData(columns, table ? table.getSorted() : []) }], { subtitle: sub() }),
                pdf: () => exportPdf(tr("Prediction track record"), sub(), [tableData(columns, table ? table.getSorted() : [])])
            };
        }
    },
    {
        id: 'war-plan', icon: icons.plan, title: tr("War plan violations"),
        desc: uiText("Historische Zielregeln, tatsächliche Pflichtangriffe und aktuelle Managementbewertung getrennt prüfen."),
        render(body, s) {
            const wars = store.wars.filter(w => planApplies(w) && warPhase(w) !== 'preparation').sort((a,b)=>+parseCoc(b.endTime)-+parseCoc(a.endTime));
            if (!wars.length) { body.innerHTML = ("<div class=\"card empty\"><strong>" + tr("No regular wars to check yet") + "</strong>" + tr("The report fills in once battle day starts.") + "</div>"); return null; }
            // War plans are private to signed-in clan members.
            const access = plansState();
            if (access !== 'ok') {
                body.innerHTML = `<section class="card"><h2 class="card-title">${tr("War plans are private")}</h2><div style="margin-top:6px">${plansLockedHtml(access)}</div></section>`;
                if (access === 'unloaded' || access === 'loading') loadWarPlans().then(() => { if (body.isConnected) s.rerender(); });
                return null;
            }
            // #/wars/analysis/war-plan/<war id> opens on that war (linked from the war page).
            if (s.arg) { s.scope = 'one'; s.war = s.arg; s.arg = null; }
            s.scope ??= 'one'; s.filter ??= 'all';
            if (!wars.some(w => w.id === s.war)) s.war = wars[0].id;
            const warLabel = (w) => `${fmtDate(parseCoc(w.startTime))} vs ${w.opponent.name}`;
            const single = s.scope === 'one';
            const list = single ? wars.filter(w => w.id === s.war) : s.scope === 'all' ? wars : wars.slice(0, +s.scope);
            const results = list.map(war => ({war,...auditWarPlan(war,store.warPlans.plans[war.id],store.warPlans.defaults)}));
            const rows = results.flatMap(r => r.rows).map((r, i) => ({ ...r, seq: i }));
            const byTag = new Map();
            for (const r of results) for (const m of r.members) {
                const x = byTag.get(m.tag) || { ...m, wars: 0, attacks: 0, onTarget: 0, allowed: 0, violations: 0, provisionalViolations:0, unclear: 0, missed: 0, penalty: 0, managementEvents: null, managementRecommendation:null, confirmedWars:0, sanctionWars:0 };
                x.wars++;
                for (const k of ['attacks','onTarget','allowed','unclear']) x[k] += m[k];
                if(r.confirmed)x.violations+=m.violations+(m.ruleMissed??0);else x.provisionalViolations+=m.violations;
                if(m.missed!==null){x.confirmedWars++;x.missed+=m.missed;}
                if(r.sanctionsConfirmed){x.sanctionWars++;x.penalty+=m.penalty;}
                byTag.set(m.tag, x);
            }
            let summary = [...byTag.values()];
            const one = results[0],unsaved=results.filter(r=>r.source!=='saved').length;
            const sourceLabel=r=>r.source==='saved'?uiText("Gespeicherter Kriegsplan"):r.source==='frozen'?uiText("Historische Standardregeln · kein verbindlicher Plan"):uiText("Kein historischer Plan belegt");
            const penaltyLabel=r=>({loss:uiText("Nur bei Niederlage"),always:uiText("Bei jedem Kriegsergebnis"),never:uiText("Keine negative Bewertung")}[r.plan.rules.planPenalty]);
            const rulesText=r=>r.source==='missing'?uiText("Historische Regeln nicht belegt"):warRuleDescription(r.plan.rules,uiText)+' · Management: '+penaltyLabel(r);
            const planCard=single?`<div class="card-head"><div><h2 class="card-title">${uiText("Regelgrundlage")}</h2><p class="card-sub">${sourceLabel(one)}</p></div><a class="btn" href="#/wars/${encodeURIComponent(s.war)}">${uiText("Krieg ansehen")}</a></div>
                <div class="stack">${reportClanCell(one.war.opponent,one.war.id)}<p class="note">${esc(rulesText(one))}</p><p class="note">${one.confirmed?uiText("Angriffserfassung bestätigt."):uiText("Teilnahme noch nicht abschließend belegt.")}</p></div>`:
                `<h2 class="card-title">${uiText("Regelgrundlage")}</h2><p class="note">${results.length} ${uiText("Kriege ·")} ${results.length-unsaved} ${uiText("gespeicherte Pläne ·")} ${unsaved} ${uiText("ohne verbindlichen Plan. Jeder Krieg wird anhand seiner eigenen historischen Regeln geprüft.")}</p>`;
            body.innerHTML = `<section class="card summary-frame"><div class="card-head"><h2 class="card-title">${tr("War plan violations")}</h2></div><div class="section-filters">
                    ${select('scope', tr("Wars"), [{ value: 'one', label: tr("One war") }, { value: '5', label: tr("Last 5") }, { value: '10', label: tr("Last 10") }, { value: 'all', label: tr("All tracked") }], s.scope)}
                    ${single ? select('war', tr("War"), wars.map(w => ({ value: w.id, label: warLabel(w),...warPhaseChoice(warPhase(w)) })), s.war) : ''}
                </div>
                <div class="kpis summary-frame-kpis" id="wpKpis"></div>${reportCoverage(["wars"])}<p id="wpManagementNotice" class="note" aria-live="polite"></p><div class="summary-frame-detail">${planCard}<details class="scout-more"><summary>${uiText("Wie wird bewertet?")}</summary><p class="note">${uiText("Freie Angriffe und freigegebene Ziele sind zulässig. Zieländerungen gelten nur ab dem nachweisbaren Zeitpunkt. Tatsächlich fehlende Angriffe werden erst nach bestätigtem Kriegsende gezählt. Ein bewerteter Planverstoß zählt nach den gespeicherten Regeln als verpasster Angriff. Management-Ereignisse stammen aus der aktuellen Mitgliederbewertung (Regelgrenzen, Schonfrist und Zeitraum); keine automatische Verwarnung.")}</p></details></div></section>
                <section class="card"><div class="card-head"><div><h2 class="card-title">${tr("By member")}</h2><p class="card-sub">${single ? uiText("Letzter gespeicherter Plan; Angriffe werden nach der jeweils gültigen Planversion geprüft.") : uiText("Summen über die gewählten Kriege")}</p></div></div><div id="wpMembersTable"></div></section>
                <section class="card"><div class="card-head"><div><h2 class="card-title">${tr("Every attack")}</h2><p class="card-sub">${uiText("Mit Begründung der Regelbewertung")}</p></div>
                    <div class="section-filters">${select('wpFilter', tr("Show attacks"), [{ value: 'all', label: tr("All") }, { value: 'issues', label: tr("Only issues"),tone:'warn' }], s.filter)}</div></div><div id="wpAttacksTable"></div></section>`;

            const count = (...v) => rows.filter(r => v.includes(r.verdict)&&!r.provisional).length;
            const made = rows.filter(r => r.attack).length;
            const violations = count('violation','missed');
            const drawKpis=()=>{body.querySelector('#wpKpis').innerHTML = [
                kpi(uiText("Plan eingehalten"), count('onTarget'), `${uiText("von")} ${made} ${uiText("erfassten Angriffen")}`),
                kpi(tr("Allowed"), count('open', 'free', 'cleanup'), uiText("Freie Zielwahl")),
                kpi(tr("Violations"), violations, uiText("Zielregelverstöße und fehlende Pflichtangriffe"), violations ? 'down' : ''),
                kpi(uiText("Vorläufige Verstöße"), rows.filter(r=>r.provisional).length, uiText("Kriegsende nicht bestätigt")),
                kpi(tr("Can’t tell"), count('unclear'), uiText("Angriffsdaten nicht eindeutig")),
                kpi(tr("Missed attacks"), results.some(r=>r.confirmed)?summary.reduce((n,m)=>n+m.missed,0):'—', uiText("Nur bestätigte Kriegsenden")),
                kpi(uiText("Bewertete Planverstöße"),results.some(r=>r.sanctionsConfirmed)?summary.reduce((n,m)=>n+m.penalty,0):"—",uiText("Nach gespeicherter Sanktionsregel")),
                kpi(uiText("Management-Ereignisse"),summary.some(m=>m.managementEvents!==null)?summary.reduce((n,m)=>n+(m.managementEvents??0),0):'—',uiText("Aktuelle Bewertung ·")+ " "+summary.filter(m=>m.managementEvents!==null).length+"/"+summary.length+" "+uiText("Spieler"))
            ].join('');};
            drawKpis();

            const flag = (n) => n ? `<b class="down">${n}</b>` : '0';
            const memberCols = [
                { key: 'name', label: tr("Player"), sticky: true, value: r => r.name, render: r => playerCell(r) },
                ...(single ? [
                    { key: 'pos', label: tr("Pos"), num: true, value: r => r.pos },
                    {key:'target1',label:uiText("Letzter Plan · Angriff 1"),value:r=>one.source==='saved'?r.slotLabels[0]:uiText("Nicht belegt")},
                    {key:'target2',label:uiText("Letzter Plan · Angriff 2"),value:r=>one.source==='saved'?r.slotLabels[1]:uiText("Nicht belegt")}
                ] : [{key:'wars',label:tr("Wars"),num:true,value:r=>r.wars}]),
                { key: 'attacks', label: tr("Attacks"), num: true, value: r => r.attacks },
                { key: 'onTarget', label: tr("On target"), num: true, value: r => r.onTarget },
                { key: 'allowed', label: tr("Allowed"), num: true, title: tr("Open bases and clean-ups"), value: r => r.allowed },
                { key: 'violations', label: tr("Violations"), num: true, value: r => r.violations, render: r => flag(r.violations) },
                {key:'provisionalViolations',label:uiText("Vorläufige Verstöße"),num:true,value:r=>r.provisionalViolations},
                { key: 'unclear', label: tr("Can’t tell"), num: true, value: r => r.unclear },
                {key:'missed',label:uiText("Nicht ausgeführt"),num:true,value:r=>r.confirmedWars?r.missed:null,render:r=>r.confirmedWars?flag(r.missed):'—'},
                {key:'penalty',label:uiText("Bewertete Planverstöße"),num:true,value:r=>r.sanctionWars?r.penalty:null,render:r=>r.sanctionWars?flag(r.penalty):'—'},
                {key:'managementEvents',label:uiText("Management-Ereignisse"),num:true,value:r=>r.managementEvents,render:r=>r.managementEvents===null?'—':flag(r.managementEvents)},
                {key:'managementRecommendation',label:uiText("Aktuelle Empfehlung"),value:r=>r.managementRecommendation?tr(recommendationLabels[r.managementRecommendation]):null},
                {key:'confirmedWars',label:uiText("Bestätigte Kriegsenden"),num:true,value:r=>r.confirmedWars}
            ];
            const who = (m) => m ? `#${m.mapPosition} ${m.name}` : '';
            const verdictLabels={onTarget:uiText("Plan eingehalten"),open:uiText("Offenes Ziel"),free:uiText("Freie Zielwahl"),cleanup:uiText("Erlaubter Aufräumangriff"),violation:uiText("Regelverstoß"),unclear:uiText("Nicht eindeutig prüfbar"),optedOut:uiText("Historische Ausnahme"),missed:uiText("Pflichtangriff verpasst"),excused:uiText("Erlaubt")};
            const attackCols = [
                ...(single ? [] : [{ key: 'war', label: tr("War"), value: r => r.war.startTime,
                    render: r => reportClanCell(r.war.opponent,r.war.id,'—',`${fmtDay(parseCoc(r.war.startTime))} · `), exportValue: r => warLabel(r.war) }]),
                { key: 'seq', label: tr("Order"), num: true, title: tr("Attack order in the war"), value: r => r.seq, render: r => r.attack ? r.attack.order : '—', exportValue: r => r.attack?.order ?? '' },
                { key: 'attacker', label: tr("Attacker"), sticky: true, value: r => r.attacker.name, render: r => playerCell({ tag: r.attacker.tag, name: who(r.attacker), th: r.attacker.townhallLevel }), exportValue: r => who(r.attacker) },
                { key: 'nth', label: tr("Attack"), num: true, value: r => r.nth, render: r => r.nth ? r.nth+uiText(". Angriff") : uiText("Unklar") },
                { key: 'target', label: tr("Target"), value: r => r.base ? r.base.mapPosition : null, render: r => r.base ? reportTargetCell(r.base,who(r.base)) : '—', exportValue: r => r.base ? `#${r.base.mapPosition} ${r.base.name}` : '' },
                { key: 'stars', label: tr("Result"), num: true, value: r => r.attack ? r.attack.stars * 1000 + r.attack.destructionPercentage : null,
                    render: r => r.attack ? `${starsHtml(r.attack.stars)} ${r.attack.destructionPercentage}%` : '—', exportValue: r => r.attack ? `${r.attack.stars} stars, ${r.attack.destructionPercentage}%` : '' },
                { key: 'verdict', label: tr("Verdict"), value: r => r.provisional?uiText("Vorläufiger Verstoß"):verdictLabels[r.verdict], render: r => `<span class="badge ${r.provisional?"warn":(VERDICTS[r.verdict]?.tone??"draw")}">${r.provisional?uiText("Vorläufiger Verstoß"):verdictLabels[r.verdict]}</span>` },
                { key: 'reason', label: tr("Why"), sortable: false, className: 'wrap', value: r => uiText(r.reason), render: r => `<div class="why">${esc(uiText(r.reason))}</div>` }
            ];
            const issues = new Set(['violation', 'unclear', 'optedOut', 'missed']);
            const shown = () => s.filter === 'issues' ? rows.filter(r => issues.has(r.verdict)) : rows;
            const members = mountWarReportCards(body.querySelector('#wpMembersTable'), { columns: memberCols, rows: summary, sort: single ? { key: 'pos', dir: 'asc' } : { key: 'violations', dir: 'desc' }, caption: tr("War plan results by member"), limit: 15, noun: 'members',variant:'plan-member',remember:s.memberCards??={} });
            const attacks = mountWarReportCards(body.querySelector('#wpAttacksTable'), { columns: attackCols, rows: shown(), sort: { key: 'seq', dir: 'asc' }, caption: tr("Every attack with its verdict"), limit: 15, noun: 'attacks',variant:'attack',remember:s.attackCards??={} });
            // Same current assessment used by roster/profile/dashboard; no per-war policy copy.
            const managementRequest=readManagementAssessment().catch(()=>null);
            managementRequest.then(assessment=>{
                if(!body.isConnected)return;
                body.querySelector("#wpManagementNotice").textContent=assessment?uiText("Management-Ereignisse beziehen sich auf die aktuell gültige Regelperiode."):uiText("Managementbewertung nicht verfügbar.");
                summary=reportManagementEvidence(results,summary,assessment);
                drawKpis();members.setRows(summary);
            });

            const go = () => {
                history.replaceState(null, '', s.scope === 'one' ? `#/wars/analysis/war-plan/${encodeURIComponent(s.war)}` : '#/wars/analysis/war-plan');
                s.rerender();
            };
            bindSelect(body, 'scope', v => { s.scope = v; go(); });
            bindSelect(body, 'war', v => { s.war = v; go(); });
            bindSelect(body, 'wpFilter', v => { s.filter = v; attacks.setRows(shown()); });

            const title = tr("War plan violations");
            const sub=()=>single?warLabel(one.war)+' · '+sourceLabel(one):results.length+(" "+uiText("Kriege ·")+" ")+unsaved+(" "+uiText("ohne verbindlichen Plan"));
            const planRows=()=>results.map(r=>[cocDay(r.war.startTime),r.war.opponent.name,sourceLabel(r),rulesText(r),r.confirmed?uiText("Ja"):uiText("Nein")]);
            return {
                xlsx: () => exportExcel(title, [
                    { name: tr("By member"), ...tableData(memberCols, members.getSorted()) },
                    { name: tr("Attacks"), ...tableData(attackCols, rows) },
                    { name: tr("Plans"), header: [tr("War start"), tr("Opponent"), uiText("Regelgrundlage"), uiText("Regeln"), uiText("Teilnahme bestätigt")], body: planRows() }
                ], { subtitle: sub() }),
                pdf: () => exportPdf(title, sub(), [
                    { title: tr("By member"), ...tableData(memberCols, members.getSorted()) },
                    { title: tr("Every attack"), ...tableData(attackCols, rows) }
                ])
            };
        }
    },
    {id:'membership',icon:icons.members,title:uiText("Kaderentwicklung"),desc:uiText("Kaderstruktur, Mitgliederwechsel und zeitliche Entwicklung"),render:renderRosterAnalytics},
    {id:'donations',icon:icons.gift,title:uiText("Spenden"),desc:uiText("Saisonspenden und beobachtete Entwicklung"),render:renderDonationAnalytics},
    {
        id: 'inactive', icon: icons.clock, title: uiText("Mitgliederbewertung"),
        desc: uiText("Regelstatus, Aktivität und Handlungsbedarf"),
        render: renderActivityMonitor
    },
    {
        id: 'raids', icon: icons.raids, title: tr("Raid Weekends"),
        desc: uiText("Teilnahme, Angriffe und Hauptstadtgold je Wochenende"),
        render(body,s) {
            if (s.eventTab === 'players') return renderRaidPlayers(body,s);
            const raids = [...store.raids].filter(r=>r.state==='ended').reverse();
            const recent = raids.slice(-10);
            const players = new Map();
            recent.forEach((r, i) => (confirmedRaidMembers(r.members,r.totalAttacks)?playerRows(r):[]).forEach(p => {
                const x = players.get(p.tag) || { tag: p.tag, name: p.name, th: p.th, gold: Array(recent.length).fill(null), total: 0, attacks: 0 };
                x.gold[i] = Number.isFinite(p.capitalResourcesLooted)?p.capitalResourcesLooted:null; if(x.gold[i]!==null)x.total += x.gold[i]; x.attacks += p.attacks; x.th ??= p.th;
                players.set(p.tag, x);
            }));
            const matrix = [...players.values()];
            const updateHistory=mountRaidHistory(body,raids,s);
            mountCapitalHistory(body,raids);
            const wkCols = [
                { key: 'date', label: tr("Weekend"), value: r => r.startTime, render: r => `<a class="player-link" href="#/raids/${encodeURIComponent(r.startTime)}">${fmtDate(parseCoc(r.startTime))}</a>`, exportValue: r => cocDay(r.startTime) },
                { key: 'gold', label: tr("Capital gold"), num: true, value: r => r.capitalTotalLoot, render: r => num(r.capitalTotalLoot) },
                { key: 'raiders', label: tr("Raiders"), num: true, value: r => confirmedRaidMembers(r.members,r.totalAttacks)?.filter(m=>m.attacks>0).length??null },
                { key: 'attacks', label: tr("Attacks"), num: true, value: r => r.totalAttacks },
                { key: 'raids', label: tr("Raids completed"), num: true, value: r => r.raidsCompleted },
                { key: 'districts', label: tr("Districts destroyed"), num: true, value: r => r.enemyDistrictsDestroyed }
            ];
            const mxCols = [
                { key: 'name', label: tr("Player"), sticky: true, value: r => r.name, exportValue:r=>[r.name,uiText(raidMembershipLabel(r.tag))].filter(Boolean).join(' · '), render: r => r.th ? playerCell(r) : `<div class="cell-player"><span title="${esc(r.name)}">${esc(r.name)}</span></div>` },
                ...recent.map((r, i) => ({ key: `w${i}`, label: fmtDay(parseCoc(r.startTime)), num: true, value: p => p.gold[i], render: p => p.gold[i] == null ? '<span class="muted">—</span>' : num(p.gold[i]) })),
                { key: 'total', label: tr("Total"), num: true, value: r => r.gold.some(v=>v!=null)?r.total:null, render: r => `<b>${num(r.gold.some(v=>v!=null)?r.total:null)}</b>` },
                {key:'attacks',label:tr('Attacks'),num:true,value:r=>r.attacks},
                {key:'avgGold',label:tr('Avg gold per weekend'),num:true,value:r=>r.gold.filter(v=>v!=null).length?r.total/r.gold.filter(v=>v!=null).length:null,render:r=>r.gold.filter(v=>v!=null).length?num(r.total/r.gold.filter(v=>v!=null).length):'—'},
                {key:'rate',label:tr('Participation rate'),num:true,value:r=>r.eligible?r.played/r.eligible:null,render:r=>r.eligible?pctCell(r.played/r.eligible,1)+' · '+r.played+'/'+r.eligible:'—'}
            ];
            fetchRaidParticipation().then(evidence=>{
                if(!body.isConnected)return;
                updateHistory(evidence);
                const stats=raidPlayerStats(evidence.filter(w=>recent.some(r=>r.startTime===w.startTime)));
                const names=new Map(members().map(m=>[m.tag,m]));
                for(const [tag,stat] of stats){let row=players.get(tag);if(!row){const m=names.get(tag);row={tag,name:m?.name||tag,th:m?.townHallLevel,gold:Array(recent.length).fill(null),total:0,attacks:0};players.set(tag,row);matrix.push(row);}Object.assign(row,stat);}
            }).catch(()=>updateHistory(null));
            return {
                xlsx: () => exportExcel(tr("Raid Weekends"), [{ name: tr("Weekends"), ...tableData(wkCols, [...raids].reverse()) }, { name: tr("Gold by player"), ...tableData(mxCols, matrix) }], { subtitle: tr("{0} weekends", raids.length) }),
                pdf: () => exportPdf(tr("Raid Weekends"), tr("{0} weekends", raids.length), [{ title: tr("Weekends"), ...tableData(wkCols, [...raids].reverse()) }, { title: tr("Gold by player"), ...tableData(mxCols, matrix) }], { charts: [body.querySelector('#rdChart')].filter(Boolean) })
            };
        }
    },
    {id:'roster',icon:icons.shield,title:uiText("Kaderentwicklung"),desc:uiText("Kaderstruktur, Mitgliederwechsel und zeitliche Entwicklung"),render:renderRosterAnalytics}

];



export function warAnalysisReports(shared=store.session?.shared===true){
    return REPORTS.filter(r=>['member-performance','attack-usage','war-stats','predictions','war-plan'].includes(r.id)&&(shared||!['predictions','war-plan'].includes(r.id)));
}
export function warAnalysisNavigation(id,shared=store.session?.shared===true){
    return warNav('analysis')+routeSubnav(tr('War analysis'),warAnalysisReports(shared).map(r=>[r.id,'#/wars/analysis/'+r.id,({'member-performance':uiText("Kampfleistung"),'attack-usage':tr("Attack usage"),'war-stats':uiText("Statistiken"),predictions:tr("Prediction track record"),'war-plan':tr("Violations")})[r.id]||r.title]),id);
}

export function render(root, { id, arg, memberSection = false, warSection = false, eventSection = null, eventTab = null }) {
    if(eventSection==='games')return renderGames(root,{tab:eventTab||'history'});
    if (!store.clan) { root.innerHTML = `<h1 class="sr-only">${tr("Reports")}</h1>${noDataMessage()}`; return; }
    const allowed = warSection ? ['member-performance','attack-usage','war-stats','predictions','war-plan'] : memberSection ? ['membership','inactive','roster','donations'] : eventSection === 'raids' ? ['raids'] : eventSection === 'games' ? ['clan-games'] : [];
    const visibleReports=warSection?warAnalysisReports():REPORTS.filter(r=>allowed.includes(r.id)&&(store.session?.shared===true||!['inactive','donations','predictions','war-plan'].includes(r.id)));
    const requestedReport = visibleReports.find(r => r.id === id);
    // The analysis entry now opens the first accessible report directly.
    // Its existing tab navigation is the sole report selector.
    const report = requestedReport || (warSection ? visibleReports[0] : null);
    if (!report) {
        root.innerHTML = noDataMessage();
        return;
    }
    id = report.id;

    root.innerHTML = `${warSection&&requestedReport?'<a class="back-link" href="'+esc(backHref('#/wars/analysis'))+'">'+icons.back+esc(backLabel(uiText("Kriegsanalyse"),tr('Back')))+'</a>':''}<div class="page-head"><div><h1 class="page-title">${eventSection==='raids'&&eventTab==='history'?uiText("Überfallhistorie"):eventSection==='raids'&&eventTab==='players'?uiText("Spielerstatistik"):report.title}</h1><p class="page-sub">${eventSection==='raids'&&eventTab==='history'?uiText("Abgeschlossene Wochenenden und Entwicklung der Clanstadt"):report.desc}</p></div>${exportButtons()}</div>
        ${warSection?warAnalysisNavigation(id):eventSection?eventNav(eventSection,eventTab):memberSection?memberNav(({inactive:'activity',roster:'composition',membership:'composition',donations:'donations'})[id]||'history'):''}
        <div id="reportBody" class="stack ${warSection?'cw-layout cw-report-body':''}"></div>`;
    const s = viewState("report:"+report.id+":"+String(eventTab),()=>({}));
    s.rerender = () => render(root, { id: requestedReport?.id, memberSection, warSection, eventSection, eventTab });
    s.eventTab=eventTab;
    if (arg) s.arg = arg;
    if(id==='inactive'&&s.monitorFilter===undefined)s.monitorFilter=arg||'all';
    const exporters = report.render(root.querySelector('#reportBody'), s);
    if (exporters) bindExports(root, exporters);
    else root.querySelector('[data-export]')?.parentElement.remove();
    frameSectionHeader(root);
}

