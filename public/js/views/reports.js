import {leagueDisplay} from '../league-display.js';
import {eventNav,raidPlayerStats} from './event-nav.js';
import {warNav} from './war-nav.js';
import {memberNav} from './member-nav.js';
import {renderActivityMonitor} from './activityMonitor.js';
import { t as tr } from "../i18n.js";
/**
 * Shared report renderers for the respective feature areas, with controls and
 * Excel/PDF export.
 */
import { store, members, fetchMembersOn, fetchDonations, fetchRaidParticipation } from '../store.js';
import { esc, assetUrl, BLANK_IMG, num, thImg, icons, roleNames, leagueName, fmtDate, fmtDay, fmtMonth, fmtSeason, parseCoc, cocDay, warPhase, timeAgo, starsHtml } from '../util.js';
import { seg, chips, bindToggle, select, bindSelect, kpi, mountTable, mountPagedList, tableData, exportButtons, noDataMessage } from '../ui.js';
import { inRange, rangeOptions, rangeStartDay, addDays, memberWarStats, clanWarTotals, warHistory, warStarHistory, record, recordByMonth, weekStart } from '../stats.js';
import { attackUsageRows, averageAttackUsage } from '../attack-usage.js';
import { chart, clearChart, lineConfig, cssVar } from '../charts.js';
import { exportExcel, exportPdf, bindExports } from '../export.js';
import { playerRows,drawParticipation } from './raids.js';
import { planApplies, effectivePlan, classifyWar, planSummary, VERDICTS, warRuleDescription } from '../warPlan.js';
import { loadWarPlans } from '../store.js';
import { predictionRecord, recordAccuracy, resultBadge, probBar, probLegend } from './warParts.js';
import { plansLockedHtml, plansState } from './warPlanCard.js';
import { playerRows as gamesRows, isLive, TIERS as GAMES_TIERS, BONUS_POINTS, MAX_POINTS } from './games.js';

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
const memo = {};
const warKinds = [{ value: 'all', label: tr("All wars") }, { value: 'regular', label: tr("Regular") }, { value: 'cwl', label: tr("CWL") }];
const kindLabel = (k) => k === 'all' ? tr("all wars") : k === 'cwl' ? tr("CWL wars") : tr("regular wars");

/** Visual data cards keep the report's existing column definitions and export data.
 * Detailed metrics remain available without horizontal scrolling. */
export function reportDataCard(row,columns){
    const visible=columns.filter(c=>!c.hidden);
    const heading=visible.find(c=>['name','attacker','opp','opponent'].includes(c.key))||visible[0];
    const value=c=>c.render?c.render(row):esc(String(c.value(row)??'—'));
    const details=visible.filter(c=>c!==heading);
    const primary=details.filter(c=>['date','usage','rate','triple','avg','stars','result','violations','verdict','right','proj','actual','starError','missed','used'].includes(c.key));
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
                const rows = memberWarStats(wars,store.archiveWars).filter(r => s.current === 'everyone' || r.current);
                return { wars, rows };
            };
            const draw = () => {
                const { wars, rows } = data();
                const t = clanWarTotals(wars,store.archiveWars);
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
        desc: "Angriffe werden anhand der für den jeweiligen Krieg gespeicherten Regeln geprüft. Beide Angriffe sind Pflicht.",
        render(body, s) {
            const wars = store.wars.filter(w => planApplies(w) && warPhase(w) !== 'preparation');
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
            const results = list.map(war => {
                const stored = store.warPlans.plans[war.id];
                const plan = effectivePlan(stored, store.warPlans.defaults);
                // A frozen plan is the default plan with the rules the war ended on, not one somebody saved.
                plan.frozen = !!stored?.frozen;
                if (plan.frozen) plan.saved = false;
                plan.updatedBy = stored?.updatedBy || null;
                return { war, plan, ...classifyWar(war, plan) };
            });

            // One row per attack (newest war first, then attack order, missed attacks last).
            const rows = results.flatMap(r => r.rows).map((r, i) => ({ ...r, seq: i }));
            const byTag = new Map();
            for (const r of results) for (const m of r.members) {
                const x = byTag.get(m.tag) || { ...m, wars: 0, optedOutWars: 0, attacks: 0, onTarget: 0, allowed: 0, violations: 0, unclear: 0, missed: 0, optedOutAttacks: 0 };
                x.wars++;
                if (m.optedOut) x.optedOutWars++;
                for (const k of ['attacks', 'onTarget', 'allowed', 'violations', 'unclear', 'missed', 'optedOutAttacks']) x[k] += m[k];
                byTag.set(m.tag, x);
            }
            const summary = [...byTag.values()];
            const nameOf = (war, tag) => war.clan.members.find(m => m.tag === tag)?.name || tag;

            const unsaved = results.filter(r => !r.plan.saved).length, untimed = results.filter(r => !r.hasTimeline).length;
            const one = results[0];
            const planCard = single
                ? `<div class="card-head"><div><h2 class="card-title">${tr("Plan for this war")}</h2><p class="card-sub">${esc(planSummary(one.war, one.plan))}</p></div>
                        <a class="btn no-print" href="#/wars/${encodeURIComponent(s.war)}">${one.plan.saved ? tr("View plan") : tr("Set up plan")}</a></div>
                    <div class="stack" style="gap:6px">
                    ${reportClanCell(one.war.opponent,one.war.id)}
                    ${one.plan.saved
                        ? `<p class="note">Saved plan${one.plan.updatedBy?.name ? ` by ${esc(one.plan.updatedBy.name)}` : ''}${one.plan.updatedAt ? `, updated ${timeAgo(one.plan.updatedAt)}` : ''}.${one.plan.optedOut.length ? ` Opted out: ${esc(one.plan.optedOut.map(t => nameOf(one.war, t)).join(', '))}.` : ''}</p>`
                        : `<p class="note"><b>${tr("No plan saved for this war")}</b>, so the default mirror plan is used with nobody opted out.</p>`}
                    <p class="note">${esc(warRuleDescription(one.plan.rules))}</p></div>`
                : `<h2 class="card-title">${tr("Plans for these wars")}</h2>
                    <p class="note" style="margin-top:6px">${results.length} regular war${results.length === 1 ? '' : 's'}, ${fmtDate(parseCoc(list[list.length - 1].startTime))} to ${fmtDate(parseCoc(list[0].startTime))}. ${!unsaved ? tr("Every war has a saved plan.")
                        : unsaved === results.length ? 'None has a saved plan, so all use the default mirror plan with nobody opted out.'
                        : `${unsaved} without a saved plan use the default mirror plan with nobody opted out.`}</p>`;

            body.innerHTML = `<div class="controls">
                    ${seg('scope', tr("Wars"), [{ value: 'one', label: tr("One war") }, { value: '5', label: tr("Last 5") }, { value: '10', label: tr("Last 10") }, { value: 'all', label: tr("All tracked") }], s.scope)}
                    ${single ? select('war', tr("War"), wars.map(w => ({ value: w.id, label: warLabel(w) })), s.war) : ''}
                </div>
                <section class="card">${planCard}</section>
                <div class="kpis five" id="wpKpis"></div>
                <section class="card"><div class="card-head"><div><h2 class="card-title">${tr("By member")}</h2><p class="card-sub">${single ? tr("Assigned targets and how each attack went") : 'Totals across the selected wars'}</p></div></div><div id="wpMembersTable"></div></section>
                <section class="card"><div class="card-head"><div><h2 class="card-title">${tr("Every attack")}</h2><p class="card-sub">With the reason for each verdict</p></div>
                    ${chips('wpFilter', tr("Show attacks"), [{ value: 'all', label: tr("All") }, { value: 'issues', label: tr("Only issues") }], s.filter)}</div><div id="wpAttacksTable"></div></section>`;

            const count = (...v) => rows.filter(r => v.includes(r.verdict)).length;
            const made = rows.filter(r => r.attack).length;
            body.querySelector('#wpKpis').innerHTML = [
                kpi(tr("On target"), count('onTarget'), `of ${made} attack${made === 1 ? '' : 's'}`),
                kpi(tr("Allowed"), count('open', 'free', 'cleanup'), 'Freie Zielwahl'),
                kpi(tr("Violations"), count('violation'), count('optedOut') ? `plus ${count('optedOut')} by opted-out members` : 'Angriffe außerhalb der gültigen Zielregeln', count('violation') || count('optedOut') ? 'down' : ''),
                kpi(tr("Can’t tell"), count('unclear'), 'Angriffsdaten nicht eindeutig'),
                kpi(tr("Missed attacks"), count('missed'), 'Offene Pflichtangriffe nach Kriegsende', count('missed') ? 'down' : '')
            ].join('');

            const flag = (n) => n ? `<b class="down">${n}</b>` : '0';
            const memberCols = [
                { key: 'name', label: tr("Player"), sticky: true, value: r => r.name, render: r => playerCell(r) },
                ...(single ? [
                    { key: 'pos', label: tr("Pos"), num: true, value: r => r.pos },
                    { key: 'targets', label: tr("Targets"), value: r => r.optedOut ? tr("Opted out") : r.targets.map(p => `#${p}`).join(', '),
                        render: r => r.optedOut ? ("<span class=\"badge warn\">" + tr("Opted out") + "</span>") : (r.targets.map(p => `#${p}`).join(', ') || ("<span class=\"down\">" + tr("None") + "</span>")) }
                ] : [
                    { key: 'wars', label: tr("Wars"), num: true, value: r => r.wars },
                    { key: 'optedOutWars', label: tr("Opted out"), num: true, value: r => r.optedOutWars }
                ]),
                { key: 'attacks', label: tr("Attacks"), num: true, value: r => r.attacks },
                { key: 'onTarget', label: tr("On target"), num: true, value: r => r.onTarget },
                { key: 'allowed', label: tr("Allowed"), num: true, title: tr("Open bases and clean-ups"), value: r => r.allowed },
                { key: 'violations', label: tr("Violations"), num: true, value: r => r.violations, render: r => flag(r.violations) },
                { key: 'unclear', label: tr("Can’t tell"), num: true, value: r => r.unclear },
                { key: 'missed', label: tr("Missed"), num: true, value: r => r.missed, render: r => flag(r.missed) },
                { key: 'optedOutAttacks', label: tr("Attacked while opted out"), num: true, value: r => r.optedOutAttacks, render: r => flag(r.optedOutAttacks) }
            ];
            const who = (m) => m ? `#${m.mapPosition} ${m.name}` : '';
            const attackCols = [
                ...(single ? [] : [{ key: 'war', label: tr("War"), value: r => r.war.startTime,
                    render: r => reportClanCell(r.war.opponent,r.war.id,'—',`${fmtDay(parseCoc(r.war.startTime))} · `), exportValue: r => warLabel(r.war) }]),
                { key: 'seq', label: tr("Order"), num: true, title: tr("Attack order in the war"), value: r => r.seq, render: r => r.attack ? r.attack.order : '—', exportValue: r => r.attack?.order ?? '' },
                { key: 'attacker', label: tr("Attacker"), sticky: true, value: r => r.attacker.name, render: r => playerCell({ tag: r.attacker.tag, name: who(r.attacker), th: r.attacker.townhallLevel }), exportValue: r => who(r.attacker) },
                { key: 'nth', label: tr("Attack"), num: true, value: r => r.nth, render: r => r.nth === 1 ? '1st' : r.nth === 2 ? '2nd' : r.nth },
                { key: 'target', label: tr("Target"), value: r => r.base ? r.base.mapPosition : null, render: r => r.base ? reportTargetCell(r.base,who(r.base)) : '—', exportValue: r => r.base ? `#${r.base.mapPosition} ${r.base.name}` : '' },
                { key: 'owner', label: tr("Assigned to"), value: r => r.owner?.mapPosition ?? null, render: r => r.base ? (r.owner ? reportTargetCell(r.owner,who(r.owner)) : ("<span class=\"muted\">" + tr("Nobody") + "</span>")) : '—', exportValue: r => r.base ? (who(r.owner) || tr("Nobody")) : '' },
                { key: 'stars', label: tr("Result"), num: true, value: r => r.attack ? r.attack.stars * 1000 + r.attack.destructionPercentage : null,
                    render: r => r.attack ? `${starsHtml(r.attack.stars)} ${r.attack.destructionPercentage}%` : '—', exportValue: r => r.attack ? `${r.attack.stars} stars, ${r.attack.destructionPercentage}%` : '' },
                { key: 'verdict', label: tr("Verdict"), value: r => VERDICTS[r.verdict].label, render: r => `<span class="badge ${VERDICTS[r.verdict].tone}">${VERDICTS[r.verdict].label}</span>` },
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
            const sub = () => single
                ? `${warLabel(one.war)} · ${planSummary(one.war, one.plan)}${one.plan.saved ? '' : ' (no saved plan: default mirror)'}`
                : `${results.length} regular wars${unsaved ? ` · ${unsaved} without a saved plan (default mirror)` : ''}`;
            const planRows = () => results.map(r => [cocDay(r.war.startTime), r.war.opponent.name, r.plan.saved ? tr("Saved") : 'Default (mirror, nobody opted out)',
                planSummary(r.war, r.plan), r.plan.optedOut.map(t => nameOf(r.war, t)).join(', '), r.hasTimeline ? tr("Yes") : tr("No")]);
            return {
                xlsx: () => exportExcel(title, [
                    { name: tr("By member"), ...tableData(memberCols, members.getSorted()) },
                    { name: tr("Attacks"), ...tableData(attackCols, rows), cols: [...(single ? [] : [28]), 8, 24, 8, 24, 24, 16, 20, 90] },
                    { name: tr("Plans"), header: [tr("War start"), tr("Opponent"), 'Plan', tr("Summary"), tr("Opted out"), tr("Hourly timing")], body: planRows(), cols: [12, 24, 32, 90, 30, 14] }
                ], { subtitle: sub() }),
                pdf: () => exportPdf(title, sub(), [
                    { title: tr("By member"), ...tableData(memberCols, members.getSorted()) },
                    { title: tr("Every attack"), ...tableData(attackCols, rows) }
                ])
            };
        }
    },
    {
        id: 'membership', icon: icons.members, title: tr("Membership"),
        desc: tr("Members over time, weekly joins and departures, and how long each member has been in the clan."),
        render(body) {
            const daily = store.history?.clanDaily || [];
            const events = [...(store.history?.events || [])].reverse();
            const joined = store.history?.joinedAt || {};
            body.innerHTML = `<div class="grid-2">
                    <section class="card"><div class="card-head"><div><h2 class="card-title">${tr("Members over time")}</h2><p class="card-sub">${tr("Daily snapshot count")}</p></div></div>
                        <div class="chart-box"><canvas id="msCount" aria-label="${tr("Members per day")}"></canvas></div></section>
                    <section class="card"><div class="card-head"><div><h2 class="card-title">${tr("Joins and departures")}</h2><p class="card-sub">${tr("Per week")}</p></div></div>
                        <div class="chart-box"><canvas id="msChurn" aria-label="${tr("Joins and departures per week")}"></canvas></div>
                        <div class="legend"><span><i style="background:var(--chart-good)"></i>${tr("Joined")}</span><span><i style="background:var(--chart-bad)"></i>${tr("Left")}</span></div></section>
                </div>
                <div class="grid-2">
                    <section class="card"><div class="card-head"><h2 class="card-title">${tr("Roster changes")}</h2></div><div id="msEvents"></div></section>
                    <section class="card"><div class="card-head"><div><h2 class="card-title">${tr("Tenure")}</h2><p class="card-sub">${tr("Current members by join date")}</p></div></div><div id="msTenure"></div></section>
                </div>`;
            if (daily.length) {
                chart(body.querySelector('#msCount'), lineConfig(daily.map(d => fmtDay(d.date)), daily.map(d => d.member_count), { label: tr("Members"), color: cssVar('--series-1') }));
                const weeks = new Map();
                for (const d of daily) weeks.set(weekStart(d.date), { join: 0, leave: 0 });
                for (const e of store.history.events || []) { const w = weeks.get(weekStart(e.date)); if (w) w[e.type]++; }
                const keys = [...weeks.keys()];
                chart(body.querySelector('#msChurn'), {
                    type: 'bar',
                    data: { labels: keys.map(k => tr("Week of {0}", fmtDay(k))), datasets: [
                        { label: tr("Joined"), data: keys.map(k => weeks.get(k).join), backgroundColor: cssVar('--chart-good'), borderRadius: 3, stack: 's' },
                        { label: tr("Left"), data: keys.map(k => -weeks.get(k).leave), backgroundColor: cssVar('--chart-bad'), borderRadius: 3, stack: 's' }] },
                    options: { plugins: { tooltip: { callbacks: { label: c => `${c.dataset.label}: ${Math.abs(c.raw)}` } } },
                        scales: { x: { stacked: true, grid: { display: false }, ticks: { display: false } }, y: { stacked: true, ticks: { precision: 0, callback: v => Math.abs(v) } } } }
                });
            }
            const evCols = [
                { key: 'date', label: tr("Date"), value: r => r.date, render: r => fmtDate(r.date) },
                { key: 'type', label: tr("Change"), value: r => r.type, render: r => `<span class="badge ${r.type === 'join' ? 'win' : 'loss'}">${r.type === 'join' ? tr("Joined") : tr("Left")}</span>`, exportValue: r => r.type === 'join' ? tr("Joined") : tr("Left") },
                { key: 'name', label: tr("Player"), value: r => r.name, render: r => playerCell({ ...r, th: r.townHall }) },
                { key: 'th', label: 'TH', num: true, value: r => r.townHall }
            ];
            const tenure = members().map(m => ({ tag: m.tag, name: m.name, th: m.townHallLevel, role: m.role, since: joined[m.tag]?.date, before: joined[m.tag]?.beforeTracking }));
            const tnCols = [
                { key: 'name', label: tr("Player"), value: r => r.name, render: playerCell },
                { key: 'role', label: tr("Role"), value: r => roleNames[r.role] },
                { key: 'since', label: tr("Member since"), value: r => r.since, render: r => r.since ? `${r.before ? 'before ' : ''}${fmtDate(r.since)}` : '—', exportValue: r => r.since ? `${r.before ? 'before ' : ''}${r.since}` : '' },
                { key: 'days', label: tr("Days"), num: true, value: r => r.since ? Math.round((Date.now() - Date.parse(r.since)) / 86400000) : null, render: r => r.since ? `${r.before ? '>' : ''}${Math.round((Date.now() - Date.parse(r.since)) / 86400000)}` : '—' }
            ];
            mountTable(body.querySelector('#msEvents'), { columns: evCols, rows: events, caption: tr("Roster changes"), noun: 'changes' });
            mountTable(body.querySelector('#msTenure'), { columns: tnCols, rows: tenure, sort: { key: 'days', dir: 'desc' }, caption: tr("Tenure"), noun: 'members' });
            return {
                xlsx: () => exportExcel(tr("Membership"), [
                    { name: tr("Members per day"), header: [tr("Date"), tr("Members"), 'Clan level', tr("War wins"), tr("War losses")], body: daily.map(d => [d.date, d.member_count, d.clan_level, d.war_wins, d.war_losses]) },
                    { name: tr("Roster changes"), ...tableData(evCols, events) },
                    { name: tr("Tenure"), ...tableData(tnCols, tenure) }
                ], { subtitle: tr("{0} members", members().length) }),
                pdf: () => exportPdf(tr("Membership"), tr("{0} members", members().length), [{ title: tr("Roster changes"), ...tableData(evCols, events) }, { title: tr("Tenure"), ...tableData(tnCols, tenure) }], { charts: [body.querySelector('#msCount')] })
            };
        }
    },
    {
        id: 'donations', icon: icons.gift, title: tr("Donations"),
        desc: tr("Troops donated and received this season, with ratios, for any snapshot date."),
        render(body, s) {
            s.date ??= store.memberDates[0];
            body.innerHTML = `<div class="controls">${select('date', tr("Roster on"), store.memberDates.map((d, i) => ({ value: d, label: i ? fmtDate(d) : `${fmtDate(d)} (latest)` })), s.date)}</div>
                <p class="note">${tr('Season totals reset monthly.')}</p><div class="kpis" id="dnKpis"></div><section class="card"><div id="dnTable"></div></section>`;
            const columns = [
                { key: 'name', label: tr("Player"), sticky: true, value: r => r.name, render: r => playerCell({ ...r, th: r.townHallLevel }) },
                { key: 'role', label: tr("Role"), value: r => roleNames[r.role] },
                { key: 'th', label: 'TH', num: true, value: r => r.townHallLevel },
                { key: 'don', label: tr("Donated"), num: true, value: r => r.donations, render: r => `<b>${num(r.donations)}</b>` },
                { key: 'rec', label: tr("Received"), num: true, value: r => r.donationsReceived, render: r => num(r.donationsReceived) },
                { key: 'net', label: tr("Net"), num: true, value: r => r.donations - r.donationsReceived, render: r => { const n = r.donations - r.donationsReceived; return `<span class="${n >= 0 ? 'up' : 'down'}">${n > 0 ? '+' : ''}${num(n)}</span>`; } },
                { key: 'ratio', label: tr("Ratio"), num: true, value: r => r.donationsReceived ? r.donations / r.donationsReceived : (r.donations ? Infinity : 0), render: r => r.donationsReceived ? (r.donations / r.donationsReceived).toFixed(2) : (r.donations ? '∞' : '—'), exportValue: r => r.donationsReceived ? +(r.donations / r.donationsReceived).toFixed(2) : '' }
            ];
            let table, rows = [];
            const draw = async () => {
                rows = s.date === store.memberDates[0] ? members() : (memo[s.date] ??= (await fetchMembersOn(s.date)).members);
                const given = rows.reduce((a, m) => a + m.donations, 0), got = rows.reduce((a, m) => a + m.donationsReceived, 0);
                const top = [...rows].sort((a, b) => b.donations - a.donations)[0];
                body.querySelector('#dnKpis').innerHTML = [kpi(tr("Donated"), num(given)), kpi(tr("Received"), num(got)), kpi(tr("Top donor"), top ? esc(top.name) : '—', top ? num(top.donations) : ''), kpi(tr("Members donating"), rows.filter(m => m.donations > 0).length, tr("of {0}", rows.length))].join('');
                if (!table) table = mountTable(body.querySelector('#dnTable'), { columns, rows, sort: { key: 'don', dir: 'desc' }, caption: tr("Donations"), noun: 'members' });
                else table.setRows(rows);
            };
            bindSelect(body, 'date', v => { s.date = v; draw(); });
            draw();
            return {
                xlsx: () => exportExcel(tr("Donations {0}", s.date), [{ name: tr("Donations"), ...tableData(columns, table.getSorted()) }], { subtitle: tr("Season to {0}", fmtDate(s.date)) }),
                pdf: () => exportPdf(tr("Donations"), tr("Season to {0}", fmtDate(s.date)), [tableData(columns, table.getSorted())])
            };
        }
    },
    {
        id: 'inactive', icon: icons.clock, title: tr("Activity and assessment"),
        desc: tr("Clan rules, inactivity, donations and clan value in one report."),
        render: renderActivityMonitor
    },
    {
        id: 'raids', icon: icons.raids, title: tr("Raid Weekends"),
        desc: tr("Capital gold per weekend and a player-by-weekend gold sheet."),
        render(body,s) {
            const raids = [...store.raids].filter(r=>r.state==='ended').reverse();
            const recent = raids.slice(-10);
            const players = new Map();
            recent.forEach((r, i) => playerRows(r).forEach(p => {
                const x = players.get(p.tag) || { tag: p.tag, name: p.name, th: p.th, gold: Array(recent.length).fill(null), total: 0, attacks: 0 };
                x.gold[i] = p.capitalResourcesLooted; x.total += p.capitalResourcesLooted; x.attacks += p.attacks; x.th ??= p.th;
                players.set(p.tag, x);
            }));
            const matrix = [...players.values()];
            const showHistory=s.eventTab!=='players',showPlayers=s.eventTab!=='history';
            body.innerHTML = `${showHistory?`<section class="card"><div class="card-head"><div><h2 class="card-title">${tr("Capital gold per weekend")}</h2></div></div>
                    <div class="chart-box sm"><canvas id="rdChart" aria-label="${tr("Capital gold per weekend")}"></canvas></div></section>
                <section class="card"><div class="card-head"><div><h2 class="card-title">${tr("Weekends")}</h2></div></div><div id="rdTable"></div></section><section class="card"><h2 class="card-title">${tr("Raid participation over time")}</h2><div class="stack" id="rdParticipation"><p class="note">${tr("Loading…")}</p></div></section>`:''}
                ${showPlayers?`<section class="card"><div class="card-head"><div><h2 class="card-title">${tr("Gold by player")}</h2><p class="card-sub">${tr("last {0} weekends", recent.length)}</p></div></div><div id="rdMatrix"></div><p class="note">${tr("Raid player rate uses confirmed historical roster only.")}</p></section>`:''}`;
            if(showHistory)chart(body.querySelector('#rdChart'), {
                type: 'bar',
                data: { labels: raids.map(r => fmtDay(parseCoc(r.startTime))), datasets: [{ label: tr("Capital gold"), data: raids.map(r => r.capitalTotalLoot), backgroundColor: cssVar('--series-1'), borderRadius: 4, maxBarThickness: 36 }] },
                options: { scales: { x: { grid: { display: false } }, y: { ticks: { callback: v => v >= 1000 ? `${Math.round(v / 1000)}k` : v } } } }
            });
            const wkCols = [
                { key: 'date', label: tr("Weekend"), value: r => r.startTime, render: r => `<a class="player-link" href="#/raids/${encodeURIComponent(r.startTime)}">${fmtDate(parseCoc(r.startTime))}</a>`, exportValue: r => cocDay(r.startTime) },
                { key: 'gold', label: tr("Capital gold"), num: true, value: r => r.capitalTotalLoot, render: r => num(r.capitalTotalLoot) },
                { key: 'raiders', label: tr("Raiders"), num: true, value: r => (r.members || []).length },
                { key: 'attacks', label: tr("Attacks"), num: true, value: r => r.totalAttacks },
                { key: 'raids', label: tr("Raids completed"), num: true, value: r => r.raidsCompleted },
                { key: 'districts', label: tr("Districts destroyed"), num: true, value: r => r.enemyDistrictsDestroyed }
            ];
            const mxCols = [
                { key: 'name', label: tr("Player"), sticky: true, value: r => r.name, render: r => r.th ? playerCell(r) : `<div class="cell-player"><span title="${esc(r.name)}">${esc(r.name)}</span></div>` },
                ...recent.map((r, i) => ({ key: `w${i}`, label: fmtDay(parseCoc(r.startTime)), num: true, value: p => p.gold[i], render: p => p.gold[i] == null ? '<span class="muted">—</span>' : num(p.gold[i]) })),
                { key: 'total', label: tr("Total"), num: true, value: r => r.total, render: r => `<b>${num(r.total)}</b>` },
                {key:'avgGold',label:tr('Avg gold per weekend'),num:true,value:r=>r.gold.filter(v=>v!=null).length?r.total/r.gold.filter(v=>v!=null).length:null,render:r=>r.gold.filter(v=>v!=null).length?num(r.total/r.gold.filter(v=>v!=null).length):'—'},
                {key:'rate',label:tr('Participation rate'),num:true,value:r=>r.eligible?r.played/r.eligible:null,render:r=>r.eligible?pctCell(r.played/r.eligible,1)+' · '+r.played+'/'+r.eligible:'—'}
            ];
            if(showHistory)mountTable(body.querySelector('#rdTable'), { columns: wkCols, rows: [...raids].reverse(), caption: tr("Raid Weekends"), noun: 'weekends' });
            const mx = showPlayers?mountTable(body.querySelector('#rdMatrix'), { columns: mxCols, rows: matrix, sort: { key: 'total', dir: 'desc' }, caption: tr("Capital gold by player"), noun: 'players' }):null;
            fetchRaidParticipation().then(evidence=>{
                if(!body.isConnected)return;
                if(showHistory)drawParticipation(body.querySelector('#rdParticipation'),evidence);
                if(!showPlayers)return;
                const stats=raidPlayerStats(evidence.filter(w=>recent.some(r=>r.startTime===w.startTime)));
                const names=new Map(members().map(m=>[m.tag,m]));
                for(const [tag,stat] of stats){let row=players.get(tag);if(!row){const m=names.get(tag);row={tag,name:m?.name||tag,th:m?.townHallLevel,gold:Array(recent.length).fill(null),total:0,attacks:0};players.set(tag,row);matrix.push(row);}Object.assign(row,stat);}
                mx.setRows(matrix);
            }).catch(()=>{const box=body.querySelector('#rdParticipation');if(box)box.textContent=tr('Raid participation could not be loaded.');});
            return {
                xlsx: () => exportExcel(tr("Raid Weekends"), [{ name: tr("Weekends"), ...tableData(wkCols, [...raids].reverse()) }, { name: tr("Gold by player"), ...tableData(mxCols, mx?mx.getSorted():matrix) }], { subtitle: tr("{0} weekends", raids.length) }),
                pdf: () => exportPdf(tr("Raid Weekends"), tr("{0} weekends", raids.length), [{ title: tr("Weekends"), ...tableData(wkCols, [...raids].reverse()) }, { title: tr("Gold by player"), ...tableData(mxCols, mx?mx.getSorted():matrix) }], { charts: [body.querySelector('#rdChart')].filter(Boolean) })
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
                const total = rows.reduce((a, r) => a + r.points, 0);
                const scored = rows.filter(r => r.points > 0);
                return { season: x.season, live: isLive(x), start: x.start, end: x.end, total, players: rows.length, participants: scored.length,
                    bonus: rows.filter(r => r.points >= BONUS_POINTS).length, maxed: rows.filter(r => r.points >= MAX_POINTS).length,
                    avg: scored.length ? total / scored.length : null, tiers: GAMES_TIERS.filter(t => total >= t).length };
            });
            const players = new Map();
            seasons.forEach((x, i) => gamesRows(x).forEach(r => {
                const p = players.get(r.tag) || { tag: r.tag, name: r.name, th: r.townHall, points: Array(seasons.length).fill(null), total: 0, played: 0, bonus: 0, eligible:0, eligiblePlayed:0, completed:0 };
                p.points[i] = r.points; p.total += r.points; p.played += r.points > 0 ? 1 : 0; p.bonus += r.points >= BONUS_POINTS ? 1 : 0;
                if(!isLive(x)&&!r.late){p.eligible++;if(r.points>0)p.eligiblePlayed++;if(r.points>=MAX_POINTS)p.completed++;}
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
                    ${kpi(tr("Latest"), num(latest.total), tr("{0} · {1} of {2} tiers", label(latest), latest.tiers, GAMES_TIERS.length))}
                    ${kpi(tr("Best"), num(best.total), fmtSeason(best.season))}
                    ${kpi(tr("Avg participants"), num(summary.reduce((a, x) => a + x.participants, 0) / summary.length), tr("over {0} Clan Games", summary.length))}
                    ${kpi(tr("Bonus earned"), num(summary.reduce((a, x) => a + x.bonus, 0)), `times players reached ${num(BONUS_POINTS)}`)}
                </div>
                ${showHistory?`<section class="card"><div class="card-head"><div><h2 class="card-title">${tr("Clan points per Clan Games")}</h2><p class="card-sub">${tr("Gold line: top reward tier ({0})", num(GAMES_TIERS.at(-1)))}</p></div></div>
                    <div class="chart-box sm"><canvas id="cgChart" aria-label="${tr("Clan points per Clan Games")}"></canvas></div></section>
                <section class="card"><div class="card-head"><h2 class="card-title">${tr("Clan Games")}</h2></div><div id="cgSeasons"></div></section>`:''}
                ${showPlayers?`<section class="card"><div class="card-head"><div><h2 class="card-title">${tr("Points by player")}</h2><p class="card-sub">${tr("{0}+ points earn the bonus reward (bold); — means not in the clan for those games", num(BONUS_POINTS))}</p></div></div><div id="cgMatrix"></div><p class="note">${tr("Clan Games rate uses completed games with a pre-start reading.")}</p></section>`:''}`;

            if(showHistory)chart(body.querySelector('#cgChart'), {
                type: 'bar',
                data: { labels: summary.map(x => fmtSeason(x.season)), datasets: [
                    { type: 'line', label: tr("Top tier"), data: summary.map(() => GAMES_TIERS.at(-1)), borderColor: cssVar('--accent-solid'), borderDash: [6, 4], borderWidth: 1.5, pointRadius: 0 },
                    { label: tr("Clan points"), data: summary.map(x => x.total), backgroundColor: cssVar('--series-1'), borderRadius: 4, maxBarThickness: 40 }] },
                options: { plugins: { legend: { display: false } }, scales: { x: { grid: { display: false } }, y: { beginAtZero: true, ticks: { callback: v => v >= 1000 ? `${Math.round(v / 1000)}k` : v } } } }
            });
            const pts = (v) => v == null ? '' : v;
            const ssCols = [
                { key: 'season', label: tr("Clan Games"), value: r => r.season, render: r => `<a class="player-link" href="#/games/${encodeURIComponent(r.season)}">${esc(fmtSeason(r.season))}</a>${r.live ? ' <span class="badge live">Live</span>' : ''}`, exportValue: r => `${r.season}${r.live ? ' (live)' : ''}` },
                { key: 'total', label: tr("Clan points"), num: true, value: r => r.total, render: r => `<b>${num(r.total)}</b>` },
                { key: 'tiers', label: tr("Tiers"), num: true, value: r => r.tiers, render: r => `${r.tiers}/${GAMES_TIERS.length}` },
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
    {
        id: 'roster', icon: icons.shield, title: tr("Roster composition"),
        desc: tr("Town Hall levels, roles and leagues across the current roster."),
        render(body) {
            const list = members();
            const group = (fn) => { const m = new Map(); for (const x of list) { const k = fn(x); m.set(k, (m.get(k) || 0) + 1); } return m; };
            const th = [...group(m => m.townHallLevel)].sort((a, b) => b[0] - a[0]);
            const roles = [...group(m => m.role)].sort((a, b) => b[1] - a[1]);
            const leagueByName = new Map(list.map(m=>[leagueName((m.leagueTier||m.league)?.name),m.leagueTier||m.league]));
            const leagues = [...group(m => leagueName((m.leagueTier || m.league)?.name))].sort((a, b) => b[1] - a[1]);
            const max = Math.max(...th.map(x => x[1]), 1);
            body.innerHTML = `<div class="grid-2">
                <section class="card"><div class="card-head"><h2 class="card-title">${tr("Town Hall levels")}</h2></div>
                    <div class="list">${th.map(([lv, n]) => `<div class="list-item"><img class="th-sm" src="${thImg(lv)}" alt=""><span style="width:52px;font-weight:600">TH${lv}</span>
                        <div class="bar-track" style="flex:1" role="img" aria-label="${n} members"><div class="bar-fill" style="width:${n / max * 100}%"></div></div><b style="width:28px;text-align:right">${n}</b></div>`).join('')}</div></section>
                <div class="stack">
                    <section class="card"><div class="card-head"><h2 class="card-title">${tr("Roles")}</h2></div><div class="list">${roles.map(([r, n]) => `<div class="list-item"><span class="li-main">${esc(roleNames[r] || r)}</span><b>${n}</b></div>`).join('')}</div></section>
                    <section class="card"><div class="card-head"><h2 class="card-title">${tr("Leagues")}</h2></div><div class="list">${leagues.map(([l, n]) => `<div class="list-item"><span class="li-main">${leagueByName.get(l)?leagueDisplay(leagueByName.get(l)):esc(l)}</span><b>${n}</b></div>`).join('')}</div></section>
                </div></div>`;
            const header = [tr("Player"), 'Tag', tr("Role"), tr("Town Hall"), 'XP', tr("League"), tr("Trophies"), tr("Donated"), tr("Received")];
            const rowsOut = () => list.map(m => [m.name, m.tag, roleNames[m.role], m.townHallLevel, m.expLevel, leagueName((m.leagueTier || m.league)?.name), m.trophies, m.donations, m.donationsReceived]);
            return {
                xlsx: () => exportExcel(tr("Roster"), [
                    { name: tr("Roster"), header, body: rowsOut() },
                    { name: tr("Town Halls"), header: [tr("Town Hall"), tr("Members")], body: th.map(([lv, n]) => [lv, n]) },
                    { name: tr("Roles"), header: [tr("Role"), tr("Members")], body: roles.map(([r, n]) => [roleNames[r] || r, n]) }
                ], { subtitle: tr("{0} members", list.length) }),
                pdf: () => exportPdf(tr("Roster composition"), tr("{0} members", list.length), [{ title: tr("Town Halls"), header: [tr("Town Hall"), tr("Members")], body: th.map(([lv, n]) => [`TH${lv}`, n]) }, { title: tr("Roster"), header, body: rowsOut() }])
            };
        }
    }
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
            <div class="cw-analysis-grid">${visibleReports.map((r,i)=>`<a class="card cw-analysis-tile" href="#/wars/analysis/${r.id}"><div class="cw-analysis-tile-top"><span class="report-icon">${r.icon}</span><span class="note">${['Kampfleistung','Teilnahme','Clanerfolg','Modellqualität','Regelprüfung'][i]||'Analyse'}</span></div><h2 class="card-title">${r.title}</h2><p class="card-sub">${r.desc}</p><div class="cw-analysis-link">Analyse öffnen <span aria-hidden="true">→</span></div></a>`).join('')}</div>`;
        return;
    }

    root.innerHTML = `${warSection?'<a class="back-link" href="#/wars/analysis">'+icons.back+'Kriegsanalyse</a>':''}<div class="page-head"><div><h1 class="page-title">${report.title}</h1><p class="page-sub">${report.desc}</p></div>${exportButtons()}</div>
        ${warSection?warNav('analysis'):eventSection?eventNav(eventSection,eventTab):memberSection?memberNav(({inactive:'activity',roster:'composition',donations:'donations'})[id]||'history'):''}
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

