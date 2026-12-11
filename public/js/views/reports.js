import {leagueRank as capitalLeagueRank} from '../predict.js';
import {liveRaidMetrics,raidAttackLimit,confirmedRaidMembers,gameTotals,gameRewardTiers} from '../event-evidence.js';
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
import { inRange, rangeOptions, rangeStartDay, addDays, memberWarStats, clanWarTotals, warHistory, warStarHistory, record, recordByMonth, weekStart } from '../stats.js';
import { attackUsageRows, averageAttackUsage } from '../attack-usage.js';
import { chart, clearChart, lineConfig, cssVar } from '../charts.js';
import { exportExcel, exportPdf, bindExports } from '../export.js';
import { playerRows,raidTownHall,raidMembershipBadge,raidMemberCard,raidMembershipLabel,raidMembershipOrder } from './raids.js';
import { planApplies, auditWarPlan, VERDICTS, warRuleDescription } from '../warPlan.js';
import { loadWarPlans } from '../store.js';
import { predictionRecord, recordAccuracy, resultBadge, probBar, probLegend } from './warParts.js';
import { plansLockedHtml, plansState } from './warPlanCard.js';
import { playerRows as gamesRows, isLive, BONUS_POINTS, MAX_POINTS } from './games.js';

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
        section.innerHTML='<h2 class="card-title">Clanstadt-Entwicklung</h2><p class="note">'+(store.dataAvailability.history===false?'Clanhistorie konnte nicht geladen werden.':'Noch kein abgeschlossenes Überfallwochenende erfasst.')+'</p>';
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
    const legend='<details class="capital-limits"><summary>Ligagrenzen</summary><table><caption>Trophäen ab Ligastufe</caption><thead><tr><th>Liga</th><th>III</th><th>II</th><th>I</th></tr></thead><tbody>'+rows+'</tbody></table><p class="note">Ohne Liga unter '+num(capitalTiers[1].min)+' · '+leagueDisplay({name:capitalTiers.at(-1).name},'capital',20)+' ab '+num(capitalTiers.at(-1).min)+'</p></details>';
    section.innerHTML='<div class="raid-week-heading"><div><h2 class="card-title">Clanstadt-Entwicklung</h2><span class="note">'+fmtDate(dates[0])+' – '+fmtDate(dates.at(-1))+'</span></div></div>'+
        '<div class="raid-week-kpis">'+kpi('Trophäen',num(last?.capital_points),last?fmtDate(last.date):'')+
        kpi('Veränderung',delta==null?'—':(delta>0?'+':'')+num(delta),'Erster bis letzter Messwert')+
        kpi('Höchststand',scored.length?num(scored.reduce((n,d)=>Math.max(n,d.capital_points),0)):'—')+
        kpi('Liga',current?leagueDisplay({name:current.name},'capital',24):'—',next?num(next.min-last.capital_points)+' bis '+leagueName(next.name):current?'Höchste Liga':'')+'</div>'+
        '<div class="chart-box"><canvas aria-label="Clanstadt-Verlauf"></canvas></div><p class="note" data-capital-note></p>'+legend+
        (changes.length?'<details><summary>Ligawechsel · '+changes.length+'</summary>'+changes.slice().reverse().map(c=>'<div class="raid-week-heading"><strong>'+fmtDate(c.date)+' · '+(c.adjacent?(c.up?'Aufstieg':'Abstieg'):'Änderung seit letztem Ligastand')+'</strong><span>'+leagueDisplay({name:c.from},'capital',20)+' → '+leagueDisplay({name:c.to},'capital',20)+'</span></div>').join('')+'</details>':'');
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
        ?'Stand je abgeschlossenem Wochenende'+(weekends.at(-1).capital_points==null?' · Letzter Abschluss wartet auf Trophäenstand.':'.')
        :'Für die abgeschlossenen Wochenenden liegt noch kein Trophäenstand vor.';
    if(!scored.length)return;
    const config=lineConfig(dates.map(fmtDay),values,{label:'Clanstadt-Trophäen',yFormat:numValue=>num(numValue),tooltipTitle:items=>fmtDate(dates[items[0].dataIndex])});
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
        return name?leagueName(name):'Liga nicht erfasst';
    };
    config.plugins=[capitalCrestMarkers(markers)];
    chart(canvas,config);
}

function mountRaidHistory(body, raids, state) {
    if (!raids.length) {
        body.innerHTML='<p class="card">'+(store.dataAvailability.raids===false?'Wochenenden konnten nicht geladen werden.':'Noch kein abgeschlossenes Wochenende erfasst.')+'</p>';
        return ()=>{};
    }
    const metrics=[
        {value:'participationRate',label:'Beteiligung'},
        {value:'attackUsage',label:'Angriffsnutzung'},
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
    body.innerHTML='<section class="card raid-history-panel"><div class="raid-week-heading"><h2 class="card-title">Überfallverlauf</h2>'+
        seg('raidMetric','Kennzahl',metrics,state.raidMetric)+'</div>'+
        '<div class="chart-box"><canvas id="rdChart" aria-label="Überfallverlauf"></canvas></div><p class="note" role="status" data-raid-note></p>'+
        '<div class="raid-history-selection"><div class="raid-week-heading"><h3 class="card-title">Wochenendergebnis</h3><div class="controls">'+
        select('raidWeekend','Wochenende',[...raids].reverse().map(r=>({value:r.startTime,label:fmtDate(parseCoc(r.startTime))})),state.raidWeekend)+
        '<a class="btn" data-raid-link>Wochenende öffnen</a></div></div><div class="raid-week-kpis" data-raid-result></div></div></section>';
    const canvas=body.querySelector('#rdChart');
    function draw(){
        const key=state.raidMetric, gold=key==='gold';
        const selected=raids.find(r=>r.startTime===state.raidWeekend);
        const row=evidence.get(selected.startTime);
        const fraction=(n,d)=>n!=null && d!=null?num(n)+' / '+num(d):'—';
        body.querySelector('[data-raid-result]').innerHTML=kpi('Beteiligung',fraction(row?.memberParticipants,row?.rosterCount),'Mitglieder am Starttag')+
            kpi('Angriffsnutzung',fraction(row?.used,row?.available),'Angriffe der Teilnehmer')+
            kpi('Hauptstadtgold',num(selected.capitalTotalLoot))+kpi('Hauptstädte geräumt',num(selected.raidsCompleted));
        body.querySelector('[data-raid-link]').href='#/raids/'+encodeURIComponent(selected.startTime);
        body.querySelector('[data-select="raidWeekend"]').value=selected.startTime;
        const values=timeline.map(({raid})=>{
            const rate=evidence.get(raid?.startTime)?.[key];
            return gold?raid?.capitalTotalLoot??null:rate==null?null:rate*100;
        });
        const available=values.some(v=>v!=null);
        const note=gold?'Hauptstadtgold des gesamten Wochenendes.':key==='participationRate'?'Aktive Mitglieder im Verhältnis zum Kader am Starttag.':'Genutzte Angriffe im Verhältnis zum verfügbaren Kontingent der Teilnehmer, auch bei Teilnahme außerhalb des Startkaders.';
        body.querySelector('[data-raid-note]').textContent=(store.dataAvailability.raids===false?'Wochenenden konnten nicht aktualisiert werden. ':'')+
            (!gold&&loadStatus==='loading'?'Beteiligungsdaten werden geladen …':!gold&&loadStatus==='error'?'Beteiligungsdaten konnten nicht geladen werden.':available?note:'Für diese Kennzahl fehlen belegte Werte.');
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
    if (location.hash === '#/raids/players/open') {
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
        const controls = seg('raidMode', 'Zeitraum', options([['week','Wochenende'],['history','Verlauf']]), mode, {submenu:true});
        let content = '';
        sheet = {name:'Überfälle', header:[], body:[]};
        if (store.dataAvailability.raids === false) content += '<p class="note">Raid-Daten konnten nicht aktualisiert werden.</p>';
        if (!latest) content += '<p class="card">Kein Wochenende zur Anzeige verfügbar.</p>';
        else if (mode === 'week') {
            const recorded = confirmedRaidMembers(latest.members, latest.totalAttacks);
            const metrics = live && recorded ? liveRaidMetrics(latest, members()) : null;
            const outsiders = metrics ? recorded.filter(m => !metrics.players.some(p => p.tag === m.tag)) : [];
            const rows = metrics ? [...metrics.players,...outsiders.map(m => ({...m,limit:raidAttackLimit(m),outside:true}))] :
                (recorded || []).map(m => ({...m,limit:raidAttackLimit(m)}));
            const status = m => m.outside ? 'Erfasst' : !live ? (m.limit==null?'Limit offen':m.attacks===m.limit?'Fertig':'Erfasst') : ({done:'Fertig',started:'In Arbeit',notStarted:'Nicht begonnen'})[m.raidStatus] || 'Limit offen';
            const eligible=latest.state==='ended' && Array.isArray(latest.rosterTags)?new Set(latest.rosterTags):null;
            const played=recorded?.filter(m=>m.attacks>0);
            const finished=recorded?.filter(m=>m.attacks>0 && raidAttackLimit(m)===m.attacks).length;
            content += '<section class="card"><div class="raid-week-heading"><div><h2 class="card-title">Wochenendbilanz</h2><span class="note">'+(live?'Laufend':latest.state==='ended'?'Abgeschlossen':'Endstand ausstehend')+'</span></div>'+
                select('playerWeekend','Wochenende',raids.map(r=>({value:r.startTime,label:fmtDate(parseCoc(r.startTime))})),latest.startTime)+'</div>';
            content += '<div class="raid-week-kpis raid-player-kpis">'+kpi('Teilnahme',metrics?metrics.participants+' / '+metrics.rosterCount:eligible&&played?played.filter(m=>eligible.has(m.tag)).length+' / '+eligible.size:num(played?.length),metrics?'Aktueller Kader':eligible?'Kader am Starttag':'Erfasste Angreifer')+
                kpi('Fertig',num(metrics?metrics.done:finished),'Kontingent ausgeschöpft')+
                (metrics?kpi('Angriffe offen',(metrics.minimum&&metrics.remaining!=null?'≥ ':'')+num(metrics.remaining),'Aktueller Kader'):kpi('Angriffe',num(latest.totalAttacks),'Gesamtes Wochenende'))+'</div></section>';
            content+='<section class="card"><div class="raid-week-heading"><h2 class="card-title">Spieler</h2>';
            if(metrics)content+=seg('raidFilter','Spielerfilter',options([['all','Alle'],['open','Offen'],['done','Fertig']]),state.raidFilter||'all');
            content+='</div>';
            if(!recorded)content+='<p class="note">Teilnehmerdaten unvollständig.</p>';
            const hall=m=>raidTownHall(m,latest)??0;
            const groupOrder=raidMembershipOrder(rows.map(m=>m.tag),latest);
            const visible = rows.filter(m => !metrics || !state.raidFilter || state.raidFilter==='all' || (state.raidFilter==='open'?m.remaining>0:m.raidStatus==='done'))
                .sort((a,b)=>groupOrder(a.tag,b.tag)||Number(b.tag===store.session?.tag)-Number(a.tag===store.session?.tag)||hall(b)-hall(a)||a.name.localeCompare(b.name));
            content += '<div class="raid-participants">'+visible.map(m=>raidMemberCard(m,latest,status(m))).join('')+'</div>';
            if (recorded && !visible.length) content += '<p class="note">Keine Spieler für diese Auswahl.</p>';
            content+='</section>';
            sheet = {name:'Wochenende',header:['Spieler','Mitgliedschaft','Status','Angriffe','Limit','Gold'],body:rows.map(m=>[m.name,raidMembershipLabel(m.tag,latest),m.outside?'Erfasst':status(m),m.attacks,m.limit,m.capitalResourcesLooted])};
        } else if (!history.length) content += '<p class="card">Der Verlauf beginnt mit dem ersten abgeschlossenen Wochenende.</p>';
        else {
            const groupOrder=raidMembershipOrder(names.keys());
            const orderedNames=[...names].sort((a,b)=>groupOrder(a[0],b[0])||a[1].localeCompare(b[1],'de'));
            const tag=[state.raidPlayer,store.session?.tag,orderedNames[0]?.[0]].find(t=>names.has(t));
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
            const member=members().find(m=>m.tag===tag);
            const th=raidTownHall({tag});
            const membership=raidMembershipLabel(tag);
            content+='<section class="card"><div class="raid-week-heading"><div class="member-identity">'+(th?'<img class="th-img" src="'+thImg(th)+'" alt="">':'')+
                '<div><h2 class="card-title">'+esc(names.get(tag)||'Spieler')+'</h2><span class="note">'+(membership?raidMembershipBadge(membership)+' · ':'')+(th?(member?'Rathaus ':'Zuletzt erfasst: RH ')+th+' · ':'')+history.length+' Wochenenden</span></div></div>'+
                select('raidPlayer','Spieler',orderedNames.map(([value,label])=>({value,label:[label,raidMembershipLabel(value)].filter(Boolean).join(' · ')})),tag)+'</div>'+
                '<div class="raid-week-kpis raid-player-kpis">'+kpi('Teilnahme',eligible.length?eligible.filter(d=>d.used>0).length+' / '+eligible.length:'—','Belegte Kaderwochenenden')+
                kpi('Angriffe genutzt',usage.length?sum(usage,'used')+' / '+sum(usage,'limit'):'—','Einsätze mit bekanntem Limit')+
                kpi('Gold je Angriff',gold.length?num(sum(gold,'gold')/sum(gold,'used')):'—','Einsätze mit bekanntem Gold')+'</div></section>';
            const status=d=>d.used==null?(d.eligible===false?'Nicht im Kader':'Daten fehlen'):d.used===0?(d.eligible===true?'Ausgesetzt':d.eligible===false?'Nicht im Kader':'Keine Angriffe erfasst'):d.eligible===false?'Teilnahme außerhalb des Startkaders':'Teilgenommen';
            const any=data.some(d=>d.used!=null);
            content+='<section class="card raid-history-panel"><h2 class="card-title">Angriffe je Wochenende</h2>'+
                (any?'<div class="chart-box"><canvas aria-label="Genutzte und verbleibende Angriffe je Wochenende"></canvas></div>':'<p class="note">Keine belegten Angriffszahlen.</p>')+
                '<details><summary>Wochenenden im Detail</summary>'+data.map(d=>'<div class="raid-player-period"><span>'+d.date+'</span><span class="note">'+status(d)+'</span><strong>'+num(d.used)+' / '+num(d.limit)+'</strong></div>').join('')+'</details></section>';
            if(any)chartConfig={type:'bar',data:{labels:history.map(r=>fmtDay(parseCoc(r.startTime))),datasets:[
                {label:'Genutzt',data:data.map(d=>d.used),backgroundColor:cssVar('--series-1'),maxBarThickness:36},
                {label:'Ungenutzt',data:data.map(d=>d.limit!=null&&d.used!=null?d.limit-d.used:null),backgroundColor:cssVar('--chart-neutral'),maxBarThickness:36}
            ]},options:{scales:{x:{stacked:true,grid:{display:false}},y:{stacked:true,beginAtZero:true,suggestedMax:6,ticks:{stepSize:1}}},
                plugins:{legend:{display:true},tooltip:{callbacks:{afterBody:items=>status(data[items[0].dataIndex])}}}}};
            sheet = {name:'Spielerverlauf',header:['Spieler','Wochenende','Angriffe','Limit','Gold'],body:data.map(d=>[[names.get(tag),membership].filter(Boolean).join(' · '),d.date,d.used,d.limit,d.gold])};
        }
        body.innerHTML = controls + content;
        const picker=body.querySelector('[data-select="raidPlayer"]');
        if(picker){
            picker.dataset.raidMembership=raidMembershipLabel(picker.value);
            for(const option of picker.options)option.dataset.raidMembership=raidMembershipLabel(option.value);
        }
        if(chartConfig)chart(body.querySelector('canvas'),chartConfig);
        bindSelect(body,'playerWeekend',v=>{state.playerWeekend=v;draw();});
        bindToggle(body,'raidMode',v=>{state.raidMode=v;draw();});
        bindToggle(body,'raidFilter',v=>{state.raidFilter=v;draw();});
        bindSelect(body,'raidPlayer',v=>{state.raidPlayer=v;draw();});
    }
    draw();
    return {xlsx:()=>exportExcel('Überfälle',[sheet]),pdf:()=>exportPdf('Überfälle',sheet.name,[{...sheet,title:sheet.name}])};
}

const pctCell = (v, digits = 0) => v == null ? '—' : `${(v * 100).toFixed(digits)}%`;
const fix = (v, d = 2) => v == null ? '—' : num(v, d);
const rangeLabel = (r) => rangeOptions.find(o => o.value === r)?.label || tr("All time");
const playerCell = (r) => `<div class="cell-player"><img src="${thImg(r.th)}" alt="TH${r.th}"><a class="player-link" href="#/members/${encodeURIComponent(r.tag.slice(1))}" title="${esc(r.name)}">${esc(r.name)}</a></div>`;
// Use the original stored API badges; never substitute another clan's emblem.
export function reportClanCell(clan, id, fallback='—', prefix='') {
    const name=clan?.name||clan?.tag||fallback;
    const badge=[clan?.badgeUrls?.small,clan?.badgeUrls?.medium,clan?.badgeUrls?.large].map(assetUrl).find(url=>url!==BLANK_IMG);
    const text=esc(prefix+name);
    return `<span class="cw-report-identity">${badge?`<img src="${esc(badge)}" alt="" loading="lazy">`:`<span class="cw-report-icon-placeholder" aria-hidden="true">${icons.shield}</span>`}${id?`<a class="player-link" href="#/wars/${encodeURIComponent(id)}" title="${text}">${text}</a>`:`<span title="${text}">${text}</span>`}</span>`;
}
function reportTargetCell(member, name) {
    return `<span class="cw-report-identity">${member?.townhallLevel?`<img src="${esc(thImg(member.townhallLevel))}" alt="TH${esc(member.townhallLevel)}" loading="lazy">`:''}<span>${esc(name)}</span></span>`;
}
const warKinds = [{ value: 'all', label: tr("All wars") }, { value: 'regular', label: tr("Regular") }, { value: 'cwl', label: tr("CWL") }];
const kindLabel = (k) => k === 'all' ? tr("all wars") : k === 'cwl' ? tr("CWL wars") : tr("regular wars");

/** Visual data cards keep the report's existing column definitions and export data.
 * Detailed metrics remain available without horizontal scrolling. */
export function reportDataCard(row,columns){
    const visible=columns.filter(c=>!c.hidden);
    const heading=visible.find(c=>['name','attacker','opp','opponent'].includes(c.key))||visible[0];
    const value=c=>c.render?c.render(row):esc(String(c.value(row)??'—'));
    const details=visible.filter(c=>c!==heading);
    const primary=details.filter(c=>['date','usage','rate','triple','avg','stars','result','violations','penalty','managementEvents','verdict','reason','right','proj','actual','starError','missed','used'].includes(c.key));
    const extra=details.filter(c=>!primary.includes(c));
    const metric=c=>`<div class="cw-report-metric"><span class="note">${esc(c.label)}</span><strong>${value(c)}</strong></div>`;
    return `<article class="cw-report-data-card"><div class="cw-report-data-head">${heading?value(heading):''}</div><div class="cw-report-data-grid">${(primary.length?primary:extra).map(metric).join('')}</div>${primary.length&&extra.length?`<details class="scout-more"><summary>Weitere Kennzahlen</summary><div class="cw-report-data-grid">${extra.map(metric).join('')}</div></details>`:''}</article>`;
}
function mountWarReportCards(container,{columns,rows,sort,caption,limit=10,noun='rows'}){
    const sortable=columns.filter(c=>!c.hidden&&c.sortable!==false);
    let list=rows, key=sort?.key||sortable[0]?.key,dir=sort?.dir||'asc';
    container.innerHTML=`<div class="controls cw-report-sort"><label class="field"><span>Sortieren nach</span><select class="select" data-report-sort>${sortable.map(c=>`<option value="${esc(c.key)}" ${c.key===key?'selected':''}>${esc(c.label)}</option>`).join('')}</select></label><button class="btn" type="button" data-report-direction aria-label="Sortierrichtung ändern">${dir==='desc'?'Absteigend':'Aufsteigend'}</button></div><div data-report-cards aria-label="${esc(caption||'')}"></div>`;
    const paged=mountPagedList(container.querySelector('[data-report-cards]'),{className:'cw-report-card-list',pageSize:limit,noun});
    const getSorted=()=>{const col=columns.find(c=>c.key===key);return [...list].sort((a,b)=>{const x=col?.value(a),y=col?.value(b);if(x==null)return y==null?0:1;if(y==null)return -1;return (typeof x==='number'&&typeof y==='number'?x-y:String(x).localeCompare(String(y),undefined,{numeric:true}))*(dir==='desc'?-1:1);});};
    const draw=()=>paged.setItems(getSorted().map(r=>reportDataCard(r,columns)));
    container.querySelector('[data-report-sort]').addEventListener('change',e=>{key=e.target.value;draw();});
    container.querySelector('[data-report-direction]').addEventListener('click',e=>{dir=dir==='desc'?'asc':'desc';e.target.textContent=dir==='desc'?'Absteigend':'Aufsteigend';draw();});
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
            body.innerHTML = `<div class="controls">
                    ${seg('range', tr("Time range"), rangeOptions, s.range)}
                    ${chips('kind', tr("War type"), [{ value: 'all', label: tr("All wars") }, { value: 'regular', label: tr("Regular") }, { value: 'cwl', label: tr("CWL") }], s.kind)}
                    ${chips('current', tr("Members"), [{ value: 'current', label: tr("Current members") }, { value: 'everyone', label: tr("Include former") }], s.current)}
                </div>
                <div class="kpis five" id="mpKpis"></div>
                <section class="card"><div id="mpTable"></div></section>`;
            const columns = [
                { key: 'name', label: tr("Player"), sticky: true, value: r => r.name, render: r => `${playerCell(r)}${r.current ? '' : (" <span class=\"badge\">" + tr("Former") + "</span>")}` },
                { key: 'th', label: 'TH', num: true, value: r => r.th },
                { key: 'wars', label: tr("Wars"), num: true, value: r => r.wars },
                { key: 'used', label: tr("Attacks"), num: true, value: r => r.used, render: r => `${r.used}/${r.available}`, exportValue: r => r.used },
                { key: 'available', label: tr("Available"), num: true, value: r => r.available, hidden: true },
                { key: 'missed', label: tr("Missed"), num: true, value: r => r.missed, render: r => r.missed ? `<span class="down">${r.missed}</span>` : '0' },
                { key: 'usage', label: tr("Usage"), num: true, value: r => r.usage, render: r => pctCell(r.usage), exportValue: r => r.usage == null ? '' : +(r.usage * 100).toFixed(1) },
                { key: 'stars', label: tr("Stars"), num: true, value: r => r.stars },
                { key: 'avg', label: tr("Avg stars"), num: true, value: r => r.avgStars, render: r => fix(r.avgStars), exportValue: r => r.avgStars == null ? '' : +r.avgStars.toFixed(2) },
                { key: 'triple', label: tr("3-star rate"), num: true, value: r => r.tripleRate, render: r => pctCell(r.tripleRate), exportValue: r => r.tripleRate == null ? '' : +(r.tripleRate * 100).toFixed(1) },
                { key: 'dest', label: tr("Avg %"), num: true, value: r => r.avgDestruction, render: r => r.avgDestruction == null ? '—' : `${r.avgDestruction.toFixed(1)}%`, exportValue: r => r.avgDestruction == null ? '' : +r.avgDestruction.toFixed(1) },
                { key: 'thdiff', label: tr("Avg TH hit"), num: true, title: tr("Average Town Hall difference of targets (+ = attacked up)"), value: r => r.avgThDiff, render: r => r.avgThDiff == null ? '—' : (r.avgThDiff > 0 ? '+' : '') + r.avgThDiff.toFixed(1), exportValue: r => r.avgThDiff == null ? '' : +r.avgThDiff.toFixed(2) },
                { key: 'def', label: tr("Def stars conceded"), num: true, value: r => r.avgConceded, render: r => fix(r.avgConceded), exportValue: r => r.avgConceded == null ? '' : +r.avgConceded.toFixed(2) }
            ];
            const allColumns = columns;
            const visibleColumns = columns.filter(c => !c.hidden);
            let table;
            const data = () => {
                const wars = inRange(store.wars, s.range).filter(w => s.kind === 'all' || w.kind === s.kind);
                const archiveScope=a=>a.clan===store.clan?.tag&&Date.parse(a.date)<=Date.now()&&(s.kind==='all'||a.kind===(s.kind==='cwl'?'CWL':'CW'))&&
                    inRange([{startTime:a.date.replace(/[-:]/g,'')}],s.range).length>0;
                const rows = memberWarStats(wars,store.archiveWars,{archiveScope}).filter(r => s.current === 'everyone' || r.current);
                return { wars, rows, archiveScope };
            };
            const draw = () => {
                const { wars, rows, archiveScope } = data();
                const t = clanWarTotals(wars,store.archiveWars,{archiveScope});
                body.querySelector('#mpKpis').innerHTML = [
                    kpi(tr("Wars"), t.wars, rangeLabel(s.range)),
                    kpi(tr("Avg stars"), fix(t.avgStars), tr("{0} attacks", num(t.attacks))),
                    kpi(tr("3-star rate"), pctCell(t.tripleRate), tr("{0} triples", t.triples)),
                    kpi(tr("Missed attacks"), t.missed??"—", t.wars&&t.missed!=null ? tr("{0} per war", (t.missed / t.wars).toFixed(1)) : '', t.missed ? 'down' : ''),
                    kpi(tr("Avg destruction"), t.avgDestruction == null ? '—' : `${t.avgDestruction.toFixed(1)}%`)
                ].join('');
                if (!table) table = mountWarReportCards(body.querySelector('#mpTable'), { columns: visibleColumns, rows, sort: { key: 'stars', dir: 'desc' }, caption: tr("Member war performance"), noun: 'members' });
                else table.setRows(rows);
            };
            bindToggle(body, 'range', v => { s.range = v; draw(); });
            bindToggle(body, 'kind', v => { s.kind = v; draw(); });
            bindToggle(body, 'current', v => { s.current = v; draw(); });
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
            body.innerHTML = `<div class="controls">
                ${seg('range', tr("Time range"), rangeOptions, s.range)}
                ${chips('kind',tr("War type"),warKinds,s.kind)}
                </div><div class="kpis" id="auKpis"></div>
                <section class="card"><div class="card-head"><div><h2 class="card-title">${tr("Attack usage per war")}</h2><p class="card-sub">${tr("Actual attacks divided by available attacks. Only confirmed final totals; each war has equal weight in the average.")}</p></div></div>
                <div class="chart-box"><canvas id="auChart" aria-label="${tr('Attack usage per war')}"></canvas></div><p id="auChartEmpty" class="note" hidden>${tr("No data")}</p></section>
                <section class="card"><div class="card-head"><h2 class="card-title">${tr("All wars")}</h2></div><div id="auTable"></div></section>`;
            const cols=[
                {key:'date',label:tr('Date'),value:r=>r.endTime,render:r=>fmtDate(parseCoc(r.endTime)),exportValue:r=>cocDay(r.endTime)},
                {key:'opponent',label:tr('Opponent'),value:r=>r.enemy.name||r.enemy.tag,render:r=>reportClanCell(r.enemy,r.id)},
                {key:'kind',label:tr('Type'),value:r=>r.kind==='cwl'?'CWL':'CW'},
                {key:'size',label:tr('Size'),num:true,value:r=>r.teamSize,render:r=>`${r.teamSize}v${r.teamSize}`},
                {key:'used',label:tr('Attacks'),num:true,value:r=>r.used,render:r=>`${r.used}/${r.available}`},
                {key:'available',label:tr('Available'),num:true,value:r=>r.available},
                {key:'rate',label:tr('Attack usage'),num:true,value:r=>r.rate,render:r=>pctCell(r.rate,1),exportValue:r=>+(r.rate*100).toFixed(1)}
            ];
            let table;
            const draw=()=>{
                const from=rangeStartDay(s.range);
                const rows=attackUsageRows(store.wars,store.history?.warlog||[],store.clan.tag).filter(r=>(s.kind==='all'||r.kind===s.kind)&&(!from||cocDay(r.endTime)>=from));
                const avg=averageAttackUsage(rows);
                body.querySelector('#auKpis').innerHTML=[
                    kpi(tr('Avg attack usage'),pctCell(avg.rate,1),tr('{0} wars',avg.count)),
                    kpi(tr('Attacks'),num(rows.reduce((n,r)=>n+r.used,0))),
                    kpi(tr('Available'),num(rows.reduce((n,r)=>n+r.available,0))),
                    kpi(tr('Wars'),num(rows.length),rangeLabel(s.range))
                ].join('');
                const chronological=[...rows].reverse();
                if(rows.length){
                    const config=lineConfig(chronological.map(r=>fmtDay(parseCoc(r.endTime))),chronological.map(r=>r.rate*100),{label:tr('Attack usage'),yMin:0,yMax:100,yFormat:v=>v+'%',tooltipTitle:items=>fmtDate(parseCoc(chronological[items[0].dataIndex].endTime))+' · '+(chronological[items[0].dataIndex].enemy.name||chronological[items[0].dataIndex].enemy.tag)});
                    config.options.plugins.tooltip.callbacks.label=ctx=>{const r=chronological[ctx.dataIndex];return pctCell(r.rate,1)+' · '+r.used+'/'+r.available;};
                    drawReportChart(body,'auChart',config);
                } else drawReportChart(body,'auChart',null);
                if(!table)table=mountWarReportCards(body.querySelector('#auTable'),{columns:cols,rows,sort:{key:'date',dir:'desc'},caption:tr('Attack usage per war'),limit:15,noun:'wars'});
                else table.setRows(rows);
            };
            bindToggle(body,'range',v=>{s.range=v;draw();});
            bindToggle(body,'kind',v=>{s.kind=v;draw();});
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
            s.kind ??= 'regular';
            body.innerHTML = `<div class="controls">${chips('kind', tr("War type"), [{ value: 'all', label: tr("All wars") }, { value: 'regular', label: tr("Regular") }, { value: 'cwl', label: tr("CWL") }], s.kind)}</div>
                <div class="kpis five" id="wsKpis"></div>
                <div class="grid-2">
                    <section class="card"><div class="card-head"><div><h2 class="card-title">${tr("Record by month")}</h2><p class="card-sub">${tr("Includes the clan's public war log")}</p></div></div>
                        <div class="chart-box"><canvas id="wsMonths" aria-label="${tr("Wins, losses and draws by month")}"></canvas></div><p id="wsMonthsEmpty" class="note" hidden>${tr("No data")}</p>
                        <div class="legend"><span><i style="background:var(--chart-good)"></i>${tr("Wins")}</span><span><i style="background:var(--chart-bad)"></i>${tr("Losses")}</span><span><i style="background:var(--chart-neutral)"></i>${tr("Draws")}</span></div></section>
                    <section class="card"><div class="card-head"><div><h2 class="card-title">${tr("Stars won per war")}</h2><p class="card-sub">${tr("Share of available stars, confirmed war results")}</p></div></div>
                        <div class="chart-box"><canvas id="wsStars" aria-label="${tr("Share of stars won per war")}"></canvas></div><p id="wsStarsEmpty" class="note" hidden>${tr("No data")}</p></section>
                </div>
                <section class="card"><div class="card-head"><h2 class="card-title">${tr("All wars")}</h2></div><div id="wsTable"></div></section>`;
            const columns = [
                { key: 'date', label: tr("Date"), value: r => r.endTime, render: r => fmtDate(parseCoc(r.endTime)), exportValue: r => cocDay(r.endTime) },
                { key: 'opp', label: tr("Opponent"), value: r => r.opponent?.name || '', render: r => reportClanCell(r.opponent,r.id,r.kind === 'cwl' ? tr("CWL season total") : '—'), exportValue: r => r.opponent?.name || (r.kind === 'cwl' ? tr("CWL season total") : '') },
                { key: 'kind', label: tr("Type"), value: r => r.kind, render: r => r.kind === 'cwl' ? ("<span class=\"badge gold\">" + tr("CWL") + "</span>") : tr("Regular"), exportValue: r => r.kind === 'cwl' ? tr("CWL") : tr("Regular") },
                { key: 'size', label: tr("Size"), num: true, value: r => r.teamSize },
                { key: 'result', label: tr("Result"), value: r => r.result || '', render: r => r.result ? `<span class="badge ${r.result}">${{ win: tr("Win"), loss: tr("Loss"), draw: tr("Draw") }[r.result]}</span>` : '—', exportValue: r => ({ win: tr("Win"), loss: tr("Loss"), draw: tr("Draw") }[r.result] || '') },
                { key: 'stars', label: tr("Stars"), num: true, value: r => r.clanStars, render: r => `${r.clanStars ?? '—'} – ${r.oppStars ?? '—'}`, exportValue: r => r.clanStars },
                { key: 'oppStars', label: tr("Opp. stars"), num: true, value: r => r.oppStars, hidden: true },
                { key: 'dest', label: tr("Destruction"), num: true, value: r => r.clanDest, render: r => r.clanDest == null || (r.kind === 'cwl' && !r.id) ? '—' : `${r.clanDest.toFixed(1)}% – ${(r.oppDest ?? 0).toFixed(1)}%`, exportValue: r => r.clanDest == null || (r.kind === 'cwl' && !r.id) ? '' : +r.clanDest.toFixed(2) },
                { key: 'oppDest', label: tr("Opp. destruction"), num: true, value: r => r.oppDest, hidden: true }
            ];
            const visible = columns.filter(c => !c.hidden);
            let table;
            const entries = () => warHistory().filter(e => e.phase === 'ended' || e.result).filter(e => s.kind === 'all' || e.kind === s.kind);
            const draw = () => {
                const list = entries();
                const rec = record(list);
                const scores=warStarHistory(list);
                const tracked = store.wars.filter(w => s.kind === 'all' || w.kind === s.kind);
                const t = clanWarTotals(tracked,store.archiveWars);
                body.querySelector('#wsKpis').innerHTML = [
                    kpi(tr("Record"), `${rec.win}–${rec.loss}–${rec.draw}`, tr("{0} wars (W–L–D)", rec.total)),
                    kpi(tr("Win rate"), rec.total ? `${Math.round(rec.winRate * 100)}%` : '—'),
                    kpi(tr("Star rate"), pctCell(scores.length?scores.reduce((sum,e)=>sum+e.rate,0)/scores.length:null), tr("{0} wars",scores.length)),
                    kpi(tr("Avg stars / attack"), fix(t.avgStars)),
                    kpi(tr("3-star rate"), pctCell(t.tripleRate))
                ].join('');
                if (!table) table = mountWarReportCards(body.querySelector('#wsTable'), { columns: visible, rows: list, sort: { key: 'date', dir: 'desc' }, caption: tr("All wars"), noun: 'wars' });
                else table.setRows(list);

                const months = recordByMonth(list);
                const keys = [...months.keys()].slice(-18);
                const ds = (label, k, color) => ({ label, data: keys.map(m => months.get(m)[k]), backgroundColor: color, borderRadius: 3, stack: 's' });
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
            bindToggle(body, 'kind', v => { s.kind = v; draw(); });
            draw();
            return {
                xlsx: () => exportExcel(tr("Clan war statistics"), [
                    { name: tr("Wars"), ...tableData(columns, table.getSorted()) },
                    { name: tr("By month"), header: [tr("Month"), tr("Wins"), tr("Losses"), tr("Draws")], body: [...recordByMonth(entries())].map(([m, r]) => [m, r.win, r.loss, r.draw]) }
                ], { subtitle: kindLabel(s.kind) }),
                pdf: () => exportPdf(tr("Clan war statistics"), kindLabel(s.kind), [tableData(columns, table.getSorted())], { charts: ['wsMonths','wsStars'].map(id=>body.querySelector('#'+id)).filter(c=>!c.parentElement.hidden) })
            };
        }
    },
    {
        id: 'predictions', icon: icons.trend, title: tr("Prediction track record"),
        desc: tr("Retrospective predictions for tracked CW and CWL, compared with actual results."),
        render(body, s) {
            s.limit ??= '10';
            s.kind ??= 'regular';
            body.innerHTML = `<div class="controls">${chips('limit', tr("Wars"), [{ value: '10', label: tr("Last 10") }, { value: '25', label: tr("Last 25") }, { value: 'all', label: tr("All tracked") }], s.limit)} ${chips('kind',tr("Wars"),warKinds,s.kind)}</div>
                <section class="card"><div class="card-head"><div><h2 class="card-title">Unser aktuelles Prognosemodell</h2><p class="card-sub">Rückrechnung vor Kampfbeginn · keine gespeicherten damaligen Prognosen</p></div><span class="badge gold">Matchup-Modell</span></div>
                    <div class="cw-report-data-grid cw-forecast-method">
                        <div class="cw-report-metric"><strong>1 · Matchups</strong><span class="note">Rathausstufen, individuelle Stern- und Zerstörungsleistung gegen vergleichbare Ziele; Clanwerte als Rückfall bei wenig Daten.</span></div>
                        <div class="cw-report-metric"><strong>2 · Ausbau &amp; Teilnahme</strong><span class="note">Rush-Korrektur aus ausreichend datierten lokalen Messungen; erwartete Angriffsquote und Kriegsformat.</span></div>
                        <div class="cw-report-metric"><strong>3 · Simulation</strong><span class="note">2.000 simulierte Verläufe, bestes Ergebnis jeder Basis zählt; bei Sterngleichheit entscheidet Zerstörung.</span></div>
                        <div class="cw-report-metric"><strong>4 · Kalibrierung</strong><span class="note">Bis zu 20 frühere vollständig erfasste Kriege korrigieren die Ausgangsstärke; nach Kampfbeginn fließen tatsächliche Angriffe ein.</span></div>
                    </div>
                    <details class="scout-more"><summary>Wie wird die Prognose bewertet?</summary><div class="stack"><p class="note">Richtig vorhergesagt bedeutet: Das wahrscheinlichste Einzelergebnis (Sieg, Unentschieden oder Niederlage) stimmt mit dem tatsächlichen Ergebnis überein. Das ist keine Garantie. Ein Sieg mit 60 % Wahrscheinlichkeit kann auch ausbleiben.</p><p class="note">Der Brier-Score bewertet alle drei Wahrscheinlichkeiten: 0 ist perfekt, 0,67 entspricht je einem Drittel. Der mittlere absolute Sternfehler zählt die Abweichung der erwarteten Sterne beider Clans, ohne dass sich Über- und Unterschätzungen aufheben.</p><p class="note">Die Rückrechnung verwendet datierte historische Informationen vor Kriegsbeginn, soweit verfügbar, und die rekonstruierte Aufstellung. Später erfasste historische Daten können inzwischen ergänzt worden sein. Das ist keine unveränderliche damalige Prognose.</p></div></details>
                </section>
                <div class="kpis" id="prKpis" aria-live="polite"></div>
                <section class="card"><h2 class="card-title">${tr("Model comparison")}</h2><p class="card-sub">${tr("Model comparison explanation")}</p><div id="prComparison" aria-live="polite"></div><p class="note">Das Referenzmodell verwendet die bisherige Grundsimulation ohne individuelle gelernte Matchup- und Rush-Korrektur. Es ist kein archivierter früherer Softwarestand.</p></section>
                <section class="card"><div class="card-head"><div><h2 class="card-title">${tr("Pre-war prediction vs result")}</h2>
                    <p class="card-sub">${"Aktuelles Modell gegen tatsächliches Ergebnis – Farbmarkierung und Haken kennzeichnen das eingetretene Ergebnis."}</p></div></div>
                    <div id="prTable" aria-live="polite"><p class="note">${tr("Checking past predictions…")}</p></div></section>`;
            const call = { win: tr("Win"), draw: tr("Draw"), loss: tr("Loss") };
            const columns = [
                { key: 'date', label: tr("Date"), value: r => r.war.endTime, render: r => fmtDate(parseCoc(r.war.endTime)), exportValue: r => cocDay(r.war.endTime) },
                { key: 'opp', label: tr("Opponent"), value: r => r.war.opponent.name, render: r => `${reportClanCell(r.war.opponent,r.war.id)}<div class="cw-forecast-prob">${probBar(r.pre,{result:r.result})}${probLegend(r.pre,r.result)}</div>` },
                { key: 'oldWin', label: tr("Previous model: win"), num: true, value: r => r.legacy?.pWin, render:r=>pctCell(r.legacy?.pWin), exportValue:r=>r.legacy?+(r.legacy.pWin*100).toFixed(1):null },
                { key: 'win', label: tr("Win"), num: true, value: r => r.pre.pWin, render: r => r.pre.outcome === 'win' ? `<b>${pctCell(r.pre.pWin)}</b>` : pctCell(r.pre.pWin), exportValue: r => +(r.pre.pWin * 100).toFixed(1) },
                { key: 'draw', label: tr("Draw"), num: true, value: r => r.pre.pDraw, render: r => r.pre.outcome === 'draw' ? `<b>${pctCell(r.pre.pDraw)}</b>` : pctCell(r.pre.pDraw), exportValue: r => +(r.pre.pDraw * 100).toFixed(1) },
                { key: 'loss', label: tr("Loss"), num: true, value: r => r.pre.pLoss, render: r => r.pre.outcome === 'loss' ? `<b>${pctCell(r.pre.pLoss)}</b>` : pctCell(r.pre.pLoss), exportValue: r => +(r.pre.pLoss * 100).toFixed(1) },
                { key: 'proj', label: tr("Projected"), num: true, value: r => r.pre.us.mean - r.pre.them.mean, render: r => `${Math.round(r.pre.us.mean)}–${Math.round(r.pre.them.mean)}`, exportValue: r => `${Math.round(r.pre.us.mean)}-${Math.round(r.pre.them.mean)}` },
                { key: 'actual', label: tr("Actual"), num: true, value: r => r.war.clan.stars - r.war.opponent.stars, render: r => `${r.war.clan.stars}–${r.war.opponent.stars}`, exportValue: r => `${r.war.clan.stars}-${r.war.opponent.stars}` },
                { key: 'result', label: tr("Result"), value: r => r.result, render: r => resultBadge(r.result), exportValue: r => call[r.result] },
                { key: 'right', label: tr("Called it"), value: r => r.pre.outcome === r.result ? 1 : 0, render: r => `<span class="badge ${r.pre.outcome===r.result?'win':'loss'}">${r.pre.outcome===r.result?'Richtig':'Falsch'}</span><div class="note">Prognose: ${call[r.pre.outcome]} · ${pctCell(Math.max(r.pre.pWin,r.pre.pDraw,r.pre.pLoss),1)}</div>`, exportValue: r => r.pre.outcome === r.result ? tr("Yes") : tr("No (said {0})", call[r.pre.outcome]) },
                {key:'starError',label:'Ø Sternabweichung',num:true,value:r=>(Math.abs(r.pre.us.mean-r.war.clan.stars)+Math.abs(r.pre.them.mean-r.war.opponent.stars))/2,render:r=>fix((Math.abs(r.pre.us.mean-r.war.clan.stars)+Math.abs(r.pre.them.mean-r.war.opponent.stars))/2,1)},
                {key:'coverage',label:'Individuelle Matchup-Daten (wir / Gegner)',value:r=>r.pre.inputs.ourMatchupPlayers,render:r=>`${r.pre.inputs.ourMatchupPlayers}/${r.war.teamSize} · ${r.pre.inputs.theirMatchupPlayers}/${r.war.teamSize}`,exportValue:r=>`${r.pre.inputs.ourMatchupPlayers}/${r.war.teamSize} · ${r.pre.inputs.theirMatchupPlayers}/${r.war.teamSize}`},
                {key:'reference',label:'Referenzmodell · Prognose',value:r=>r.legacy?call[r.legacy.outcome]:'—',render:r=>r.legacy?`${call[r.legacy.outcome]} · ${Math.round(r.legacy.us.mean)}–${Math.round(r.legacy.them.mean)} ★`:'—',exportValue:r=>r.legacy?`${call[r.legacy.outcome]} · ${Math.round(r.legacy.us.mean)}–${Math.round(r.legacy.them.mean)}`:'—'},
                {key:'interval',label:'80 % Sternintervall (wir / Gegner)',value:r=>r.pre.us.hi-r.pre.us.lo,render:r=>`${r.pre.us.lo}–${r.pre.us.hi} / ${r.pre.them.lo}–${r.pre.them.hi}`,exportValue:r=>`${r.pre.us.lo}–${r.pre.us.hi} / ${r.pre.them.lo}–${r.pre.them.hi}`}
            ];
            let table = null, rows = [], run = 0;
            const draw = () => {
                const id = ++run;
                const box = body.querySelector('#prTable');
                table=null;rows=[];box.innerHTML = ("<p class=\"note\">" + tr("Checking past predictions…") + "</p>");
                body.querySelector('#prKpis').innerHTML='';body.querySelector('#prComparison').innerHTML='';
                const limit = s.limit === 'all' ? Infinity : Number(s.limit);
                predictionRecord(store.wars.filter(w => s.kind==='all'||(s.kind==='cwl' ? w.kind==='cwl' : w.kind!=='cwl')), { limit, compare:true, cancelled: () => id !== run || !box.isConnected }).then(list => {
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
                    body.querySelector('#prComparison').innerHTML=paired.length?`<p class="note">${tr("{0} wars",paired.length)} · ${tr("Retrospective comparison, not saved historical forecasts")}</p><div class="cw-model-compare">${metrics.map(([label,old,current])=>`<div class="cw-report-data-card"><strong>${label}</strong><div class="cw-report-data-grid"><div class="cw-report-metric"><span class="note">${tr("Previous model")}</span><strong>${old}</strong></div><div class="cw-report-metric"><span class="note">${tr("New model")}</span><strong>${current}</strong></div></div></div>`).join('')}</div>${paired.length<20?'<p class="note">'+tr("Small comparison sample")+'</p>':''}`:'<p class="note">'+tr("No finished tracked wars yet.")+'</p>';
                    body.querySelector('#prKpis').innerHTML = [
                        kpi(tr("Called it"), a.n ? `${a.hits}/${a.n}` : '—', a.n ? tr("{0}% of wars", Math.round(a.hits / a.n * 100)) : 'Keine vollständig erfassten Kriege'),
                        kpi(tr("Chance given to the result"), a.given == null ? '—' : pctCell(a.given), 'Durchschnitt · höher ist besser'),
                        kpi(tr("Brier score"), a.brier == null ? '—' : a.brier.toFixed(2), '0 ist optimal · 0,67 entspricht Raten'),
                        kpi(tr("Misses"), a.n ? a.n - a.hits : '—', a.n ? 'Kriege mit falscher Ergebnisprognose' : ''),
                        kpi('Ø Sternabweichung',fix(error(rows,'pre'),2),'Pro Clan · niedriger ist besser')
                    ].join('');
                    if (!rows.length) { box.innerHTML = ("<p class=\"empty\">" + tr("No finished tracked wars yet.") + "</p>"); table = null; return; }
                    if (!table) { box.innerHTML = ''; table = mountWarReportCards(box, { columns, rows, sort: { key: 'date', dir: 'desc' }, caption: tr("Pre-war prediction vs result"), noun: 'wars' }); }
                    else table.setRows(rows);
                }).catch(error=>{if(id===run&&box.isConnected){console.error(error);table=null;rows=[];box.innerHTML='<p class="note">Prognoseauswertung konnte nicht berechnet werden.</p>';body.querySelector('#prKpis').innerHTML='';body.querySelector('#prComparison').innerHTML='';}});
            };
            bindToggle(body, 'limit', v => { s.limit = v; draw(); });
            bindToggle(body, 'kind', v => { s.kind = v; draw(); });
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
        desc: "Historische Zielregeln, tatsächliche Pflichtangriffe und bewertete Planverstöße getrennt prüfen.",
        render(body, s) {
            const wars = store.wars.filter(w => planApplies(w) && warPhase(w) !== 'preparation').sort((a,b)=>b.startTime.localeCompare(a.startTime));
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
                const x = byTag.get(m.tag) || { ...m, wars: 0, attacks: 0, onTarget: 0, allowed: 0, violations: 0, unclear: 0, missed: 0, penalty: 0, managementEvents: 0, confirmedWars:0 };
                x.wars++;
                for (const k of ['attacks','onTarget','allowed','violations','unclear','penalty']) x[k] += m[k];
                if(m.missed!==null){x.confirmedWars++;x.missed+=m.missed;x.managementEvents+=m.managementEvents;}
                byTag.set(m.tag, x);
            }
            const summary = [...byTag.values()];
            const one = results[0],unsaved=results.filter(r=>r.source!=='saved').length;
            const sourceLabel=r=>r.source==='saved'?'Gespeicherter Kriegsplan':r.source==='frozen'?'Historische Standardregeln · kein verbindlicher Plan':'Kein historischer Plan belegt';
            const penaltyLabel=r=>({loss:'Nur bei Niederlage',always:'Bei jedem Kriegsergebnis',never:'Keine negative Bewertung'}[r.plan.rules.planPenalty]);
            const rulesText=r=>r.source==='missing'?'Historische Regeln nicht belegt':warRuleDescription(r.plan.rules)+' · Management: '+penaltyLabel(r);
            const planCard=single?`<div class="card-head"><div><h2 class="card-title">Regelgrundlage</h2><p class="card-sub">${sourceLabel(one)}</p></div><a class="btn" href="#/wars/${encodeURIComponent(s.war)}">Krieg ansehen</a></div>
                <div class="stack">${reportClanCell(one.war.opponent,one.war.id)}<p class="note">${esc(rulesText(one))}</p><p class="note">${one.confirmed?'Angriffserfassung bestätigt.':'Teilnahme noch nicht abschließend belegt.'}</p></div>`:
                `<h2 class="card-title">Regelgrundlage</h2><p class="note">${results.length} Kriege · ${results.length-unsaved} gespeicherte Pläne · ${unsaved} ohne verbindlichen Plan. Jeder Krieg wird anhand seiner eigenen historischen Regeln geprüft.</p>`;
            body.innerHTML = `<div class="controls">
                    ${seg('scope', tr("Wars"), [{ value: 'one', label: tr("One war") }, { value: '5', label: tr("Last 5") }, { value: '10', label: tr("Last 10") }, { value: 'all', label: tr("All tracked") }], s.scope)}
                    ${single ? select('war', tr("War"), wars.map(w => ({ value: w.id, label: warLabel(w) })), s.war) : ''}
                </div>
                <section class="card">${planCard}<details class="scout-more"><summary>Wie wird bewertet?</summary><p class="note">Freie Angriffe und freigegebene Ziele sind zulässig. Zieländerungen gelten nur ab dem nachweisbaren Zeitpunkt. Tatsächlich fehlende Angriffe werden erst nach bestätigtem Kriegsende gezählt. Ein bewerteter Planverstoß zählt nach den gespeicherten Regeln als verpasster Angriff; für die Managementbewertung zählt maximal ein Ereignis pro Spieler und Krieg, auch wenn beide Angriffe fehlen.</p></details></section>
                <div class="kpis five" id="wpKpis"></div>
                <section class="card"><div class="card-head"><div><h2 class="card-title">${tr("By member")}</h2><p class="card-sub">${single ? 'Letzter gespeicherter Plan; Angriffe werden nach der jeweils gültigen Planversion geprüft.' : 'Summen über die gewählten Kriege'}</p></div></div><div id="wpMembersTable"></div></section>
                <section class="card"><div class="card-head"><div><h2 class="card-title">${tr("Every attack")}</h2><p class="card-sub">Mit Begründung der Regelbewertung</p></div>
                    ${chips('wpFilter', tr("Show attacks"), [{ value: 'all', label: tr("All") }, { value: 'issues', label: tr("Only issues") }], s.filter)}</div><div id="wpAttacksTable"></div></section>`;

            const count = (...v) => rows.filter(r => v.includes(r.verdict)).length;
            const made = rows.filter(r => r.attack).length;
            body.querySelector('#wpKpis').innerHTML = [
                kpi('Plan eingehalten', count('onTarget'), `von ${made} erfassten Angriffen`),
                kpi(tr("Allowed"), count('open', 'free', 'cleanup'), 'Freie Zielwahl'),
                kpi(tr("Violations"), count('violation'), 'Nachweisbare Verstöße gegen Zielregeln', count('violation') ? 'down' : ''),
                kpi(tr("Can’t tell"), count('unclear'), 'Angriffsdaten nicht eindeutig'),
                kpi('Nicht ausgeführte Angriffe', results.some(r=>r.confirmed)?summary.reduce((n,m)=>n+m.missed,0):'—', 'Nur bestätigte Kriegsenden'),
                kpi('Bewertete Planverstöße',summary.reduce((n,m)=>n+m.penalty,0),'Nach gespeicherter Sanktionsregel'),
                kpi('Management-Ereignisse',results.some(r=>r.confirmed)?summary.reduce((n,m)=>n+m.managementEvents,0):'—','Max. eins pro Spieler und Krieg')
            ].join('');

            const flag = (n) => n ? `<b class="down">${n}</b>` : '0';
            const memberCols = [
                { key: 'name', label: tr("Player"), sticky: true, value: r => r.name, render: r => playerCell(r) },
                ...(single ? [
                    { key: 'pos', label: tr("Pos"), num: true, value: r => r.pos },
                    {key:'target1',label:'Letzter Plan · Angriff 1',value:r=>one.source==='saved'?r.slotLabels[0]:'Nicht belegt'},
                    {key:'target2',label:'Letzter Plan · Angriff 2',value:r=>one.source==='saved'?r.slotLabels[1]:'Nicht belegt'}
                ] : [{key:'wars',label:tr("Wars"),num:true,value:r=>r.wars}]),
                { key: 'attacks', label: tr("Attacks"), num: true, value: r => r.attacks },
                { key: 'onTarget', label: tr("On target"), num: true, value: r => r.onTarget },
                { key: 'allowed', label: tr("Allowed"), num: true, title: tr("Open bases and clean-ups"), value: r => r.allowed },
                { key: 'violations', label: tr("Violations"), num: true, value: r => r.violations, render: r => flag(r.violations) },
                { key: 'unclear', label: tr("Can’t tell"), num: true, value: r => r.unclear },
                {key:'missed',label:'Nicht ausgeführt',num:true,value:r=>r.confirmedWars?r.missed:null,render:r=>r.confirmedWars?flag(r.missed):'—'},
                {key:'penalty',label:'Bewertete Planverstöße',num:true,value:r=>r.penalty,render:r=>flag(r.penalty)},
                {key:'managementEvents',label:'Management-Ereignisse',num:true,value:r=>r.confirmedWars?r.managementEvents:null,render:r=>r.confirmedWars?flag(r.managementEvents):'—'},
                {key:'confirmedWars',label:'Bestätigte Kriegsenden',num:true,value:r=>r.confirmedWars}
            ];
            const who = (m) => m ? `#${m.mapPosition} ${m.name}` : '';
            const verdictLabels={onTarget:'Plan eingehalten',open:'Offenes Ziel',free:'Freie Zielwahl',cleanup:'Erlaubter Aufräumangriff',violation:'Regelverstoß',unclear:'Nicht eindeutig prüfbar',optedOut:'Historische Ausnahme',missed:'Nicht ausgeführt'};
            const attackCols = [
                ...(single ? [] : [{ key: 'war', label: tr("War"), value: r => r.war.startTime,
                    render: r => reportClanCell(r.war.opponent,r.war.id,'—',`${fmtDay(parseCoc(r.war.startTime))} · `), exportValue: r => warLabel(r.war) }]),
                { key: 'seq', label: tr("Order"), num: true, title: tr("Attack order in the war"), value: r => r.seq, render: r => r.attack ? r.attack.order : '—', exportValue: r => r.attack?.order ?? '' },
                { key: 'attacker', label: tr("Attacker"), sticky: true, value: r => r.attacker.name, render: r => playerCell({ tag: r.attacker.tag, name: who(r.attacker), th: r.attacker.townhallLevel }), exportValue: r => who(r.attacker) },
                { key: 'nth', label: tr("Attack"), num: true, value: r => r.nth, render: r => r.nth ? r.nth+'. Angriff' : 'Unklar' },
                { key: 'target', label: tr("Target"), value: r => r.base ? r.base.mapPosition : null, render: r => r.base ? reportTargetCell(r.base,who(r.base)) : '—', exportValue: r => r.base ? `#${r.base.mapPosition} ${r.base.name}` : '' },
                { key: 'stars', label: tr("Result"), num: true, value: r => r.attack ? r.attack.stars * 1000 + r.attack.destructionPercentage : null,
                    render: r => r.attack ? `${starsHtml(r.attack.stars)} ${r.attack.destructionPercentage}%` : '—', exportValue: r => r.attack ? `${r.attack.stars} stars, ${r.attack.destructionPercentage}%` : '' },
                { key: 'verdict', label: tr("Verdict"), value: r => verdictLabels[r.verdict], render: r => `<span class="badge ${VERDICTS[r.verdict].tone}">${verdictLabels[r.verdict]}</span>` },
                { key: 'reason', label: tr("Why"), sortable: false, className: 'wrap', value: r => r.reason, render: r => `<div class="why">${esc(r.reason)}</div>` }
            ];
            const issues = new Set(['violation', 'unclear', 'optedOut', 'missed']);
            const shown = () => s.filter === 'issues' ? rows.filter(r => issues.has(r.verdict)) : rows;
            const members = mountWarReportCards(body.querySelector('#wpMembersTable'), { columns: memberCols, rows: summary, sort: single ? { key: 'pos', dir: 'asc' } : { key: 'violations', dir: 'desc' }, caption: tr("War plan results by member"), limit: 15, noun: 'members' });
            const attacks = mountWarReportCards(body.querySelector('#wpAttacksTable'), { columns: attackCols, rows: shown(), sort: { key: 'seq', dir: 'asc' }, caption: tr("Every attack with its verdict"), limit: 15, noun: 'attacks' });

            const go = () => {
                history.replaceState(null, '', s.scope === 'one' ? `#/wars/analysis/war-plan/${encodeURIComponent(s.war)}` : '#/wars/analysis/war-plan');
                s.rerender();
            };
            bindToggle(body, 'scope', v => { s.scope = v; go(); });
            bindSelect(body, 'war', v => { s.war = v; go(); });
            bindToggle(body, 'wpFilter', v => { s.filter = v; attacks.setRows(shown()); });

            const title = tr("War plan violations");
            const sub=()=>single?warLabel(one.war)+' · '+sourceLabel(one):results.length+' Kriege · '+unsaved+' ohne verbindlichen Plan';
            const planRows=()=>results.map(r=>[cocDay(r.war.startTime),r.war.opponent.name,sourceLabel(r),rulesText(r),r.confirmed?'Ja':'Nein']);
            return {
                xlsx: () => exportExcel(title, [
                    { name: tr("By member"), ...tableData(memberCols, members.getSorted()) },
                    { name: tr("Attacks"), ...tableData(attackCols, rows), cols: [...(single ? [] : [28]), 8, 24, 8, 24, 16, 26, 90] },
                    { name: tr("Plans"), header: [tr("War start"), tr("Opponent"), "Regelgrundlage", "Regeln", "Teilnahme bestätigt"], body: planRows() }
                ], { subtitle: sub() }),
                pdf: () => exportPdf(title, sub(), [
                    { title: tr("By member"), ...tableData(memberCols, members.getSorted()) },
                    { title: tr("Every attack"), ...tableData(attackCols, rows) }
                ])
            };
        }
    },
    {id:'membership',icon:icons.members,title:'Kaderentwicklung',desc:'Kaderstruktur, Mitgliederwechsel und zeitliche Entwicklung',render:renderRosterAnalytics},
    {id:'donations',icon:icons.gift,title:'Spenden',desc:'Saisonspenden und beobachtete Entwicklung',render:renderDonationAnalytics},
    {
        id: 'inactive', icon: icons.clock, title: "Mitgliederbewertung",
        desc: "Regelstatus, Aktivität und Handlungsbedarf",
        render: renderActivityMonitor
    },
    {
        id: 'raids', icon: icons.raids, title: tr("Raid Weekends"),
        desc: "Teilnahme, Angriffe und Hauptstadtgold je Wochenende",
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
                { key: 'name', label: tr("Player"), sticky: true, value: r => r.name, exportValue:r=>[r.name,raidMembershipLabel(r.tag)].filter(Boolean).join(' · '), render: r => r.th ? playerCell(r) : `<div class="cell-player"><span title="${esc(r.name)}">${esc(r.name)}</span></div>` },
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
    {
        id: 'clan-games', icon: icons.games, title: tr("Clan Games"),
        desc: tr("Clan points, participation and bonus rewards per Clan Games, and every player’s points across them."),
        render(body, s) {
            const all = store.games?.seasons || [];
            if (!all.length) { body.innerHTML = ("<div class=\"card empty\"><strong>" + tr("No Clan Games tracked yet") + "</strong>" + tr("The report fills in once a member earns their first points.") + "</div>"); return null; }
            s.count ??= '6'; s.current ??= 'current';
            const seasons = (s.count === 'all' ? all : all.slice(0, +s.count)).slice().reverse();   // oldest first
            const current = new Set(members().map(m => m.tag));
            const label = (x) => `${fmtSeason(x.season)}${isLive(x) ? ' (live)' : ''}`;

            const showHistory=s.eventTab!=='players',showPlayers=s.eventTab!=='history';
            const summary = seasons.map(x => {
                const rows = gamesRows(x);
                const {points:total,participants,bonus,maxed}=gameTotals(x);
                const {tiers,confirmed}=gameRewardTiers(x);
                return {season:x.season,live:isLive(x),start:x.start,end:x.end,total,players:rows.length,participants,bonus,maxed,
                    avg:participants?total/participants:null,tiers:total==null?null:tiers.filter(t=>total>=t).length,
                    tierCount:tiers.length,topTier:tiers.at(-1),confirmed};

            });
            const players = new Map();
            seasons.forEach((x, i) => gamesRows(x).forEach(r => {
                const p = players.get(r.tag) || { tag: r.tag, name: r.name, th: r.townHall, points: Array(seasons.length).fill(null), total: 0, played: 0, bonus: 0, eligible:0, eligiblePlayed:0, completed:0 };
                p.points[i] = r.points; if(r.points!=null)p.total += r.points; p.played += r.points > 0 ? 1 : 0; p.bonus += r.points >= BONUS_POINTS ? 1 : 0;
                if(!isLive(x)&&r.participated!==null&&x.rosterTags?.includes(r.tag)){p.eligible++;if(r.points>0)p.eligiblePlayed++;if(r.points>=MAX_POINTS)p.completed++;}
                p.th = r.townHall || p.th;
                players.set(r.tag, p);
            }));
            const matrix = [...players.values()].filter(p => s.current === 'everyone' || current.has(p.tag))
                .map(p => ({ ...p, current: current.has(p.tag), avg: p.played ? p.total / p.played : null }));

            const latest = summary.at(-1);
            const best = [...summary].sort((a, b) => b.total - a.total)[0];
            body.innerHTML = `<div class="controls">
                    ${seg('count', tr("Clan Games"), [{ value: '3', label: tr("Last 3") }, { value: '6', label: tr("Last 6") }, { value: '12', label: tr("Last 12") }, { value: 'all', label: tr("All tracked") }], s.count)}
                    ${chips('current', tr("Members"), [{ value: 'current', label: tr("Current members") }, { value: 'everyone', label: tr("Include former") }], s.current)}
                </div>
                <div class="kpis">
                    ${kpi(tr("Latest"), num(latest.total), tr("{0} · {1} of {2} tiers", label(latest), latest.tiers??'—', latest.tierCount))}
                    ${kpi(tr("Best"), num(best.total), fmtSeason(best.season))}
                    ${kpi(tr("Avg participants"), num(summary.some(x=>x.participants!=null)?summary.reduce((a,x)=>a+(x.participants??0),0)/summary.filter(x=>x.participants!=null).length:null), tr("over {0} Clan Games", summary.length))}
                    ${kpi(tr("Bonus earned"), num(summary.every(x=>x.bonus!=null)?summary.reduce((a,x)=>a+x.bonus,0):null), `times players reached ${num(BONUS_POINTS)}`)}
                </div>
                ${showHistory?`<section class="card"><div class="card-head"><div><h2 class="card-title">${tr("Clan points per Clan Games")}</h2><p class="card-sub">${'Oberste Stufe je Event · unbestätigte Grenzen sind Richtwerte'}</p></div></div>
                    <div class="chart-box sm"><canvas id="cgChart" aria-label="${tr("Clan points per Clan Games")}"></canvas></div></section>
                <section class="card"><div class="card-head"><h2 class="card-title">${tr("Clan Games")}</h2></div><div id="cgSeasons"></div></section>`:''}
                ${showPlayers?`<section class="card"><div class="card-head"><div><h2 class="card-title">${tr("Points by player")}</h2><p class="card-sub">${tr("{0}+ points earn the bonus reward (bold); — means not in the clan for those games", num(BONUS_POINTS))}</p></div></div><div id="cgMatrix"></div><p class="note">${tr("Clan Games rate uses completed games with a pre-start reading.")}</p></section>`:''}`;

            if(showHistory)chart(body.querySelector('#cgChart'), {
                type: 'bar',
                data: { labels: summary.map(x => fmtSeason(x.season)), datasets: [
                    { type: 'line', label: tr("Top tier"), data: summary.map(x => x.topTier), borderColor: cssVar('--accent-solid'), borderDash: [6, 4], borderWidth: 1.5, pointRadius: 0 },
                    { label: tr("Clan points"), data: summary.map(x => x.total), backgroundColor: cssVar('--series-1'), borderRadius: 4, maxBarThickness: 40 }] },
                options: { plugins: { legend: { display: false } }, scales: { x: { grid: { display: false } }, y: { beginAtZero: true, ticks: { callback: v => v >= 1000 ? `${Math.round(v / 1000)}k` : v } } } }
            });
            const pts = (v) => v == null ? '' : v;
            const ssCols = [
                { key: 'season', label: tr("Clan Games"), value: r => r.season, render: r => `<a class="player-link" href="#/games/${encodeURIComponent(r.season)}">${esc(fmtSeason(r.season))}</a>${r.live ? ' <span class="badge live">Live</span>' : ''}`, exportValue: r => `${r.season}${r.live ? ' (live)' : ''}` },
                { key: 'total', label: tr("Clan points"), num: true, value: r => r.total, render: r => `<b>${num(r.total)}</b>` },
                { key: 'tiers', label: tr("Tiers"), num: true, value: r => r.tiers, render: r => `${r.tiers??'—'}/${r.tierCount}${r.confirmed?'':' (Richtwert)'}` },
                { key: 'participants', label: tr("Participants"), num: true, value: r => r.participants, render: r => `${r.participants}/${r.players}` },
                { key: 'players', label: tr("Players read"), num: true, value: r => r.players, hidden: true },
                { key: 'bonus', label: tr("Bonus earned"), num: true, value: r => r.bonus },
                { key: 'maxed', label: tr("Maxed"), num: true, value: r => r.maxed },
                { key: 'avg', label: tr("Avg per participant"), num: true, value: r => r.avg, render: r => r.avg == null ? '—' : num(r.avg), exportValue: r => r.avg == null ? '' : Math.round(r.avg) }
            ];
            const mxCols = [
                { key: 'name', label: tr("Player"), sticky: true, value: r => r.name, render: r => `${r.th ? playerCell(r) : `<div class="cell-player"><span title="${esc(r.name)}">${esc(r.name)}</span></div>`}${r.current ? '' : (" <span class=\"badge\">" + tr("Former") + "</span>")}` },
                ...seasons.map((x, i) => ({ key: `s${i}`, label: fmtSeason(x.season), num: true, value: p => p.points[i],
                    render: p => p.points[i] == null ? '<span class="muted">—</span>' : p.points[i] >= BONUS_POINTS ? `<b>${num(p.points[i])}</b>` : num(p.points[i]), exportValue: p => pts(p.points[i]) })),
                {key:'rate',label:tr('Participation rate'),num:true,value:r=>r.eligible?r.eligiblePlayed/r.eligible:null,render:r=>r.eligible?pctCell(r.eligiblePlayed/r.eligible,1)+' · '+r.eligiblePlayed+'/'+r.eligible:'—'},
                {key:'completed',label:tr('Maxed'),num:true,value:r=>r.completed},
                { key: 'played', label: tr("Took part"), num: true, title: tr("Clan Games with points"), value: r => r.played },
                { key: 'bonus', label: 'Bonus', num: true, title: tr("Clan Games with {0}+ points", num(BONUS_POINTS)), value: r => r.bonus },
                { key: 'avg', label: tr("Average"), num: true, title: tr("Per Clan Games taken part in"), value: r => r.avg, render: r => r.avg == null ? '—' : num(r.avg), exportValue: r => r.avg == null ? '' : Math.round(r.avg) },
                { key: 'total', label: tr("Total"), num: true, value: r => r.total, render: r => `<b>${num(r.total)}</b>` }
            ];
            const ssVisible = ssCols.filter(c => !c.hidden);
            const newestFirst = [...summary].reverse();
            if(showHistory)mountTable(body.querySelector('#cgSeasons'), { columns: ssVisible, rows: newestFirst, sort: { key: 'season', dir: 'desc' }, caption: tr("Clan Games"), noun: tr("Clan Games") });
            const mx = showPlayers?mountTable(body.querySelector('#cgMatrix'), { columns: mxCols, rows: matrix, sort: { key: 'total', dir: 'desc' }, caption: tr("Clan Games points by player"), noun: 'players' }):null;

            bindToggle(body, 'count', v => { s.count = v; s.rerender(); });
            bindToggle(body, 'current', v => { s.current = v; s.rerender(); });

            const sub = tr("{0} Clan Games, {1} – {2} · {3}", summary.length, fmtSeason(summary[0].season), fmtSeason(latest.season), s.current === 'current' ? 'current members' : 'including former members');
            return {
                xlsx: () => exportExcel(tr("Clan Games"), [
                    { name: tr("Clan Games"), ...tableData(ssCols, newestFirst) },
                    { name: tr("Points by player"), ...tableData(mxCols, mx?mx.getSorted():matrix) }
                ], { subtitle: sub }),
                pdf: () => exportPdf(tr("Clan Games"), sub, [
                    { title: tr("Clan Games"), ...tableData(ssVisible, newestFirst) },
                    { title: tr("Points by player"), ...tableData(mxCols, mx?mx.getSorted():matrix) }
                ], { charts: [body.querySelector('#cgChart')].filter(Boolean) })
            };
        }
    },
    {id:'roster',icon:icons.shield,title:'Kaderentwicklung',desc:'Kaderstruktur, Mitgliederwechsel und zeitliche Entwicklung',render:renderRosterAnalytics}

];

const reportState = {};

export function render(root, { id, arg, memberSection = false, warSection = false, eventSection = null, eventTab = null }) {
    if (!store.clan) { root.innerHTML = `<h1 class="sr-only">${tr("Reports")}</h1>${noDataMessage()}`; return; }
    const allowed = warSection ? ['member-performance','attack-usage','war-stats','predictions','war-plan'] : memberSection ? ['membership','inactive','roster','donations'] : eventSection === 'raids' ? ['raids'] : eventSection === 'games' ? ['clan-games'] : [];
    const visibleReports=REPORTS.filter(r=>allowed.includes(r.id)&&(store.session?.shared===true||!['inactive','donations','predictions','war-plan'].includes(r.id)));
    const report = visibleReports.find(r => r.id === id);

    if (!report && !warSection) {
        root.innerHTML = noDataMessage();
        return;
    }
    if (!report) {
        root.innerHTML = `<div class="page-head"><div><h1 class="page-title">${tr("War analysis")}</h1><p class="page-sub">${tr("Pick a report to view it and export to Excel or PDF.")}</p></div></div>${warNav('analysis')}
            <div class="cw-analysis-grid">${visibleReports.filter(r=>r.id!=='war-stats').map((r,i)=>`<a class="card cw-analysis-tile" href="#/wars/analysis/${r.id}"><div class="cw-analysis-tile-top"><span class="report-icon">${r.icon}</span><span class="note">${({'member-performance':'Kampfleistung','attack-usage':'Teilnahme',predictions:'Modellqualität','war-plan':'Regelprüfung'})[r.id]||'Analyse'}</span></div><h2 class="card-title">${r.title}</h2><p class="card-sub">${r.desc}</p><div class="cw-analysis-link">Analyse öffnen <span aria-hidden="true">→</span></div></a>`).join('')}</div><a class="note" href="#/wars/analysis/war-stats">Statistikexport öffnen</a>`;
        return;
    }

    root.innerHTML = `${warSection?'<a class="back-link" href="#/wars/analysis">'+icons.back+'Kriegsanalyse</a>':''}<div class="page-head"><div><h1 class="page-title">${eventSection==='raids'&&eventTab==='history'?'Überfallhistorie':eventSection==='raids'&&eventTab==='players'?'Spielerstatistik':report.title}</h1><p class="page-sub">${eventSection==='raids'&&eventTab==='history'?'Abgeschlossene Wochenenden und Entwicklung der Clanstadt':report.desc}</p></div>${exportButtons()}</div>
        ${warSection?warNav('analysis'):eventSection?eventNav(eventSection,eventTab):memberSection?memberNav(({inactive:'activity',roster:'composition',membership:'composition',donations:'donations'})[id]||'history'):''}
        <div id="reportBody" class="stack ${warSection?'cw-layout cw-report-body':''}"></div>`;
    const s = (reportState[report.id] ??= {});
    s.rerender = () => render(root, { id, memberSection, warSection, eventSection, eventTab });
    s.eventTab=eventTab;
    if (arg) s.arg = arg;
    if(id==='inactive')s.monitorFilter=arg||'all';
    const exporters = report.render(root.querySelector('#reportBody'), s);
    if (exporters) bindExports(root, exporters);
    else root.querySelector('[data-export]')?.parentElement.remove();
}

