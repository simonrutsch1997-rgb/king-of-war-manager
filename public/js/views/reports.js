import { t as tr } from "../i18n.js";
/**
 * Reports: a catalog of focused reports, each with its own controls and
 * Excel/PDF export. Routes: #/reports and #/reports/<id>.
 */
import { store, members, fetchMembersOn, fetchDonations } from '../store.js';
import { esc, num, thImg, icons, roleNames, leagueName, fmtDate, fmtDay, fmtMonth, fmtSeason, parseCoc, cocDay, warPhase, prefs, timeAgo, starsHtml } from '../util.js';
import { seg, chips, bindToggle, select, bindSelect, kpi, mountTable, tableData, exportButtons, noDataMessage } from '../ui.js';
import { inRange, rangeOptions, rangeStartDay, addDays, daysBetween, memberWarStats, clanWarTotals, warHistory, record, recordByMonth, weekStart, donationGain } from '../stats.js';
import { attackUsageRows, averageAttackUsage } from '../attack-usage.js';
import { chart, clearChart, lineConfig, cssVar } from '../charts.js';
import { exportExcel, exportPdf, bindExports } from '../export.js';
import { playerRows } from './raids.js';
import { scorecardHtml, mountScorecard } from './cwlScorecard.js';
import { planApplies, effectivePlan, classifyWar, planSummary, VERDICTS } from '../warPlan.js';
import { loadWarPlans } from '../store.js';
import { predictionRecord, recordAccuracy, resultBadge } from './warParts.js';
import { plansLockedHtml, plansState } from './warPlanCard.js';
import { playerRows as gamesRows, isLive, TIERS as GAMES_TIERS, BONUS_POINTS, MAX_POINTS } from './games.js';

const pctCell = (v, digits = 0) => v == null ? '—' : `${(v * 100).toFixed(digits)}%`;
const fix = (v, d = 2) => v == null ? '—' : num(v, d);
const rangeLabel = (r) => rangeOptions.find(o => o.value === r)?.label || tr("All time");
const playerCell = (r) => `<div class="cell-player"><img src="${thImg(r.th)}" alt="TH${r.th}"><a class="player-link" href="#/members/${encodeURIComponent(r.tag.slice(1))}" title="${esc(r.name)}">${esc(r.name)}</a></div>`;
const memo = {};
const warKinds = [{ value: 'all', label: tr("All wars") }, { value: 'regular', label: tr("Regular") }, { value: 'cwl', label: tr("CWL") }];
const kindLabel = (k) => k === 'all' ? tr("all wars") : k === 'cwl' ? tr("CWL wars") : tr("regular wars");

/* Inactive members: signals, their default thresholds (donations per 30 days) and labels. */
const inactiveDefaults = { missed: 2, donated: 100, received: 50 };
const thresholdLabels = { missed: tr("Missed at least (attacks)"), donated: tr("Donated under (per 30 days)"), received: tr("Received under (per 30 days)") };
const signalNames = { missed: tr("Missed war attacks"), donated: tr("Low donations"), received: tr("Low troops received") };
const PER_DAYS = 30;

/* ---------------- Report definitions ---------------- */

const REPORTS = [
    {
        id: 'member-performance', icon: icons.user, title: tr("Member war performance"),
        desc: tr("Attacks used and missed, stars, three-star rate and defense for every member."),
        render(body, s) {
            s.range ??= 'all'; s.kind ??= 'all'; s.current ??= 'current';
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
                const rows = memberWarStats(wars).filter(r => s.current === 'everyone' || r.current);
                return { wars, rows };
            };
            const draw = () => {
                const { wars, rows } = data();
                const t = clanWarTotals(wars);
                body.querySelector('#mpKpis').innerHTML = [
                    kpi(tr("Wars"), t.wars, rangeLabel(s.range)),
                    kpi(tr("Avg stars"), fix(t.avgStars), tr("{0} attacks", num(t.attacks))),
                    kpi(tr("3-star rate"), pctCell(t.tripleRate), tr("{0} triples", t.triples)),
                    kpi(tr("Missed attacks"), t.missed, t.wars ? tr("{0} per war", (t.missed / t.wars).toFixed(1)) : '', t.missed ? 'down' : ''),
                    kpi(tr("Avg destruction"), t.avgDestruction == null ? '—' : `${t.avgDestruction.toFixed(1)}%`)
                ].join('');
                if (!table) table = mountTable(body.querySelector('#mpTable'), { columns: visibleColumns, rows, sort: { key: 'stars', dir: 'desc' }, caption: tr("Member war performance"), noun: 'members' });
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
            s.kind ??= 'all'; s.range ??= 'all';
            body.innerHTML = `<div class="controls">
                ${seg('range', tr("Time range"), rangeOptions, s.range)}
                ${chips('kind',tr("War type"),warKinds,s.kind)}
                </div><div class="kpis" id="auKpis"></div>
                <section class="card"><div class="card-head"><div><h2 class="card-title">${tr("Attack usage per war")}</h2><p class="card-sub">${tr("Actual attacks divided by available attacks. Only confirmed final totals; each war has equal weight in the average.")}</p></div></div>
                <div class="chart-box"><canvas id="auChart" aria-label="${tr('Attack usage per war')}"></canvas></div><p id="auEmpty" class="note" hidden>${tr("No data")}</p></section>
                <section class="card"><div class="card-head"><h2 class="card-title">${tr("All wars")}</h2></div><div id="auTable"></div></section>`;
            const cols=[
                {key:'date',label:tr('Date'),value:r=>r.endTime,render:r=>fmtDate(parseCoc(r.endTime)),exportValue:r=>cocDay(r.endTime)},
                {key:'opponent',label:tr('Opponent'),value:r=>r.enemy.name||r.enemy.tag,render:r=>r.id?`<a class="player-link" href="#/wars/${encodeURIComponent(r.id)}">${esc(r.enemy.name||r.enemy.tag)}</a>`:esc(r.enemy.name||r.enemy.tag)},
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
                const canvas=body.querySelector('#auChart');
                canvas.parentElement.hidden=!rows.length;
                body.querySelector('#auEmpty').hidden=!!rows.length;
                if(rows.length){
                    const config=lineConfig(chronological.map(r=>fmtDay(parseCoc(r.endTime))),chronological.map(r=>r.rate*100),{label:tr('Attack usage'),yMin:0,yMax:100,yFormat:v=>v+'%',tooltipTitle:items=>fmtDate(parseCoc(chronological[items[0].dataIndex].endTime))+' · '+(chronological[items[0].dataIndex].enemy.name||chronological[items[0].dataIndex].enemy.tag)});
                    config.options.plugins.tooltip.callbacks.label=ctx=>{const r=chronological[ctx.dataIndex];return pctCell(r.rate,1)+' · '+r.used+'/'+r.available;};
                    chart(canvas,config);
                } else clearChart(canvas);
                if(!table)table=mountTable(body.querySelector('#auTable'),{columns:cols,rows,sort:{key:'date',dir:'desc'},caption:tr('Attack usage per war'),limit:15,noun:'wars'});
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
            s.kind ??= 'all';
            body.innerHTML = `<div class="controls">${chips('kind', tr("War type"), [{ value: 'all', label: tr("All wars") }, { value: 'regular', label: tr("Regular") }, { value: 'cwl', label: tr("CWL") }], s.kind)}</div>
                <div class="kpis five" id="wsKpis"></div>
                <div class="grid-2">
                    <section class="card"><div class="card-head"><div><h2 class="card-title">${tr("Record by month")}</h2><p class="card-sub">${tr("Includes the clan's public war log")}</p></div></div>
                        <div class="chart-box"><canvas id="wsMonths" aria-label="${tr("Wins, losses and draws by month")}"></canvas></div>
                        <div class="legend"><span><i style="background:var(--chart-good)"></i>${tr("Wins")}</span><span><i style="background:var(--chart-bad)"></i>${tr("Losses")}</span><span><i style="background:var(--chart-neutral)"></i>${tr("Draws")}</span></div></section>
                    <section class="card"><div class="card-head"><div><h2 class="card-title">${tr("Stars won per war")}</h2><p class="card-sub">${tr("Share of available stars, tracked wars")}</p></div></div>
                        <div class="chart-box"><canvas id="wsStars" aria-label="${tr("Share of stars won per war")}"></canvas></div></section>
                </div>
                <section class="card"><div class="card-head"><h2 class="card-title">${tr("All wars")}</h2></div><div id="wsTable"></div></section>`;
            const columns = [
                { key: 'date', label: tr("Date"), value: r => r.endTime, render: r => fmtDate(parseCoc(r.endTime)), exportValue: r => cocDay(r.endTime) },
                { key: 'opp', label: tr("Opponent"), value: r => r.opponent?.name || '', render: r => r.id ? `<a class="player-link" href="#/wars/${encodeURIComponent(r.id)}">${esc(r.opponent?.name)}</a>` : esc(r.opponent?.name || (r.kind === 'cwl' ? tr("CWL season total") : '—')), exportValue: r => r.opponent?.name || (r.kind === 'cwl' ? tr("CWL season total") : '') },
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
                const tracked = store.wars.filter(w => s.kind === 'all' || w.kind === s.kind);
                const t = clanWarTotals(tracked);
                body.querySelector('#wsKpis').innerHTML = [
                    kpi(tr("Record"), `${rec.win}–${rec.loss}–${rec.draw}`, tr("{0} wars (W–L–D)", rec.total)),
                    kpi(tr("Win rate"), rec.total ? `${Math.round(rec.winRate * 100)}%` : '—'),
                    kpi(tr("Star rate"), pctCell(t.starRate), 'tracked wars'),
                    kpi(tr("Avg stars / attack"), fix(t.avgStars)),
                    kpi(tr("3-star rate"), pctCell(t.tripleRate))
                ].join('');
                if (!table) table = mountTable(body.querySelector('#wsTable'), { columns: visible, rows: list, sort: { key: 'date', dir: 'desc' }, caption: tr("All wars"), noun: 'wars' });
                else table.setRows(list);

                const months = recordByMonth(list);
                const keys = [...months.keys()].slice(-18);
                const ds = (label, k, color) => ({ label, data: keys.map(m => months.get(m)[k]), backgroundColor: color, borderRadius: 3, stack: 's' });
                chart(body.querySelector('#wsMonths'), {
                    type: 'bar',
                    data: { labels: keys.map(fmtMonth), datasets: [ds(tr("Wins"), 'win', cssVar('--chart-good')), ds(tr("Losses"), 'loss', cssVar('--chart-bad')), ds(tr("Draws"), 'draw', cssVar('--chart-neutral'))] },
                    options: { scales: { x: { stacked: true, grid: { display: false } }, y: { stacked: true, ticks: { precision: 0 } } } }
                });
                const done = [...tracked].filter(w => w.state === 'warEnded').reverse();
                chart(body.querySelector('#wsStars'), lineConfig(done.map(w => fmtDay(parseCoc(w.startTime))), done.map(w => +(w.clan.stars / (w.teamSize * 3) * 100).toFixed(1)),
                    { label: tr("Stars won"), color: cssVar('--accent-solid'), yMin: 0, yMax: 100, yFormat: v => `${v}%`, tooltipTitle: (items) => `${items[0].label} · vs ${done[items[0].dataIndex].opponent.name}` }));
            };
            bindToggle(body, 'kind', v => { s.kind = v; draw(); });
            draw();
            return {
                xlsx: () => exportExcel(tr("Clan war statistics"), [
                    { name: tr("Wars"), ...tableData(columns, table.getSorted()) },
                    { name: tr("By month"), header: [tr("Month"), tr("Wins"), tr("Losses"), tr("Draws")], body: [...recordByMonth(entries())].map(([m, r]) => [m, r.win, r.loss, r.draw]) }
                ], { subtitle: kindLabel(s.kind) }),
                pdf: () => exportPdf(tr("Clan war statistics"), kindLabel(s.kind), [tableData(columns, table.getSorted())], { charts: [body.querySelector('#wsMonths')] })
            };
        }
    },
    {
        id: 'predictions', icon: icons.trend, title: tr("Prediction track record"),
        desc: tr("Retrospective predictions for tracked CW and CWL, compared with actual results."),
        render(body, s) {
            s.limit ??= '10';
            s.kind ??= 'all';
            body.innerHTML = `<div class="controls">${chips('limit', tr("Wars"), [{ value: '10', label: tr("Last 10") }, { value: '25', label: tr("Last 25") }, { value: 'all', label: tr("All tracked") }], s.limit)} ${chips('kind',tr("Wars"),warKinds,s.kind)}</div>
                <div class="kpis" id="prKpis"></div>
                <section class="card"><h2 class="card-title">${tr("Model comparison")}</h2><p class="card-sub">${tr("Model comparison explanation")}</p><div id="prComparison" aria-live="polite"></div></section>
                <section class="card"><div class="card-head"><div><h2 class="card-title">${tr("Pre-war prediction vs result")}</h2>
                    <p class="card-sub">${tr("The model learns from these: each war's misses correct the next prediction. Bold is the call it made; stars are the projected score.")}</p></div></div>
                    <div id="prTable" aria-live="polite"><p class="note">${tr("Checking past predictions…")}</p></div></section>`;
            const call = { win: tr("Win"), draw: tr("Draw"), loss: tr("Loss") };
            const columns = [
                { key: 'date', label: tr("Date"), value: r => r.war.endTime, render: r => fmtDate(parseCoc(r.war.endTime)), exportValue: r => cocDay(r.war.endTime) },
                { key: 'opp', label: tr("Opponent"), value: r => r.war.opponent.name, render: r => `<a class="player-link" href="#/wars/${encodeURIComponent(r.war.id)}">${esc(r.war.opponent.name)}</a>` },
                { key: 'oldWin', label: tr("Previous model: win"), num: true, value: r => r.legacy?.pWin, render:r=>pctCell(r.legacy?.pWin), exportValue:r=>r.legacy?+(r.legacy.pWin*100).toFixed(1):null },
                { key: 'win', label: tr("Win"), num: true, value: r => r.pre.pWin, render: r => r.pre.outcome === 'win' ? `<b>${pctCell(r.pre.pWin)}</b>` : pctCell(r.pre.pWin), exportValue: r => +(r.pre.pWin * 100).toFixed(1) },
                { key: 'draw', label: tr("Draw"), num: true, value: r => r.pre.pDraw, render: r => r.pre.outcome === 'draw' ? `<b>${pctCell(r.pre.pDraw)}</b>` : pctCell(r.pre.pDraw), exportValue: r => +(r.pre.pDraw * 100).toFixed(1) },
                { key: 'loss', label: tr("Loss"), num: true, value: r => r.pre.pLoss, render: r => r.pre.outcome === 'loss' ? `<b>${pctCell(r.pre.pLoss)}</b>` : pctCell(r.pre.pLoss), exportValue: r => +(r.pre.pLoss * 100).toFixed(1) },
                { key: 'proj', label: tr("Projected"), num: true, value: r => r.pre.us.mean - r.pre.them.mean, render: r => `${Math.round(r.pre.us.mean)}–${Math.round(r.pre.them.mean)}`, exportValue: r => `${Math.round(r.pre.us.mean)}-${Math.round(r.pre.them.mean)}` },
                { key: 'actual', label: tr("Actual"), num: true, value: r => r.war.clan.stars - r.war.opponent.stars, render: r => `${r.war.clan.stars}–${r.war.opponent.stars}`, exportValue: r => `${r.war.clan.stars}-${r.war.opponent.stars}` },
                { key: 'result', label: tr("Result"), value: r => r.result, render: r => resultBadge(r.result), exportValue: r => call[r.result] },
                { key: 'right', label: tr("Called it"), value: r => r.pre.outcome === r.result ? 1 : 0, render: r => r.pre.outcome === r.result ? ("<span class=\"up\">" + tr("Yes") + "</span>") : `<span class="down">${tr("No")}</span> <span class="muted">(said ${call[r.pre.outcome].toLowerCase()})</span>`, exportValue: r => r.pre.outcome === r.result ? tr("Yes") : tr("No (said {0})", call[r.pre.outcome]) }
            ];
            let table = null, rows = [], run = 0;
            const draw = () => {
                const id = ++run;
                const box = body.querySelector('#prTable');
                if (!table) box.innerHTML = ("<p class=\"note\">" + tr("Checking past predictions…") + "</p>");
                const limit = s.limit === 'all' ? Infinity : Number(s.limit);
                predictionRecord(store.wars.filter(w => s.kind==='all'||(s.kind==='cwl' ? w.kind==='cwl' : w.kind!=='cwl')), { limit, compare:true, cancelled: () => id !== run || !box.isConnected }).then(list => {
                    if (!list || id !== run) return;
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
                    body.querySelector('#prComparison').innerHTML=paired.length?`<p class="note">${tr("{0} wars",paired.length)} · ${tr("Retrospective comparison, not saved historical forecasts")}</p><div class="table-wrap"><table class="table"><thead><tr><th></th><th class="num">${tr("Previous model")}</th><th class="num">${tr("New model")}</th></tr></thead><tbody>${metrics.map(([label,old,current])=>`<tr><td>${label}</td><td class="num">${old}</td><td class="num">${current}</td></tr>`).join('')}</tbody></table></div>${paired.length<20?'<p class="note">'+tr("Small comparison sample")+'</p>':''}`:'<p class="note">'+tr("No finished tracked wars yet.")+'</p>';
                    body.querySelector('#prKpis').innerHTML = [
                        kpi(tr("Called it"), a.n ? `${a.hits}/${a.n}` : '—', a.n ? tr("{0}% of wars", Math.round(a.hits / a.n * 100)) : 'no finished wars'),
                        kpi(tr("Chance given to the result"), a.given == null ? '—' : pctCell(a.given), 'average, higher is better'),
                        kpi(tr("Brier score"), a.brier == null ? '—' : a.brier.toFixed(2), '0 is perfect · 0.67 = guessing'),
                        kpi(tr("Misses"), a.n - a.hits, a.n ? 'wars the call was wrong' : '')
                    ].join('');
                    if (!rows.length) { box.innerHTML = ("<p class=\"empty\">" + tr("No finished tracked wars yet.") + "</p>"); table = null; return; }
                    if (!table) { box.innerHTML = ''; table = mountTable(box, { columns, rows, sort: { key: 'date', dir: 'desc' }, caption: tr("Pre-war prediction vs result"), noun: 'wars' }); }
                    else table.setRows(rows);
                });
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
        desc: tr("Every regular-war attack checked against the war plan: on target, allowed (open base or clean-up) or a violation, plus missed attacks."),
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
            // #/reports/war-plan/<war id> opens on that war (linked from the war page).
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
                    ${one.plan.saved
                        ? `<p class="note">Saved plan${one.plan.updatedBy?.name ? ` by ${esc(one.plan.updatedBy.name)}` : ''}${one.plan.updatedAt ? `, updated ${timeAgo(one.plan.updatedAt)}` : ''}.${one.plan.optedOut.length ? ` Opted out: ${esc(one.plan.optedOut.map(t => nameOf(one.war, t)).join(', '))}.` : ''}</p>`
                        : `<p class="note"><b>${tr("No plan saved for this war")}</b>, so the default mirror plan is used with nobody opted out.</p>`}
                    ${untimed ? '<p class="note">This war has no hourly timing, so off-target attacks that depend on the time left show as “Can’t tell”.</p>' : ''}</div>`
                : `<h2 class="card-title">${tr("Plans for these wars")}</h2>
                    <p class="note" style="margin-top:6px">${results.length} regular war${results.length === 1 ? '' : 's'}, ${fmtDate(parseCoc(list[list.length - 1].startTime))} to ${fmtDate(parseCoc(list[0].startTime))}. ${!unsaved ? tr("Every war has a saved plan.")
                        : unsaved === results.length ? 'None has a saved plan, so all use the default mirror plan with nobody opted out.'
                        : `${unsaved} without a saved plan use the default mirror plan with nobody opted out.`}${untimed ? ` ${untimed === results.length ? 'None has' : `${untimed} ha${untimed === 1 ? 's' : 've'} no`} hourly timing: off-target attacks that depend on the time left show as “Can’t tell” there.` : ''}</p>`;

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
                kpi(tr("Allowed"), count('open', 'free', 'cleanup'), `${count('open')} open · ${count('free')} free base · ${count('cleanup')} clean-up`),
                kpi(tr("Violations"), count('violation'), count('optedOut') ? `plus ${count('optedOut')} by opted-out members` : 'attacks against the plan', count('violation') || count('optedOut') ? 'down' : ''),
                kpi(tr("Can’t tell"), count('unclear'), untimed ? 'timing unknown or possibly early' : 'possibly early'),
                kpi(tr("Missed attacks"), count('missed'), 'by members not opted out', count('missed') ? 'down' : '')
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
                    render: r => `<a class="player-link" href="#/wars/${encodeURIComponent(r.war.id)}">${esc(`${fmtDay(parseCoc(r.war.startTime))} vs ${r.war.opponent.name}`)}</a>`, exportValue: r => warLabel(r.war) }]),
                { key: 'seq', label: tr("Order"), num: true, title: tr("Attack order in the war"), value: r => r.seq, render: r => r.attack ? r.attack.order : '—', exportValue: r => r.attack?.order ?? '' },
                { key: 'attacker', label: tr("Attacker"), sticky: true, value: r => r.attacker.name, render: r => playerCell({ tag: r.attacker.tag, name: who(r.attacker), th: r.attacker.townhallLevel }), exportValue: r => who(r.attacker) },
                { key: 'nth', label: tr("Attack"), num: true, value: r => r.nth, render: r => r.nth === 1 ? '1st' : r.nth === 2 ? '2nd' : r.nth },
                { key: 'target', label: tr("Target"), value: r => r.base ? r.base.mapPosition : null, render: r => r.base ? esc(`#${r.base.mapPosition} ${r.base.name}`) : '—', exportValue: r => r.base ? `#${r.base.mapPosition} ${r.base.name}` : '' },
                { key: 'owner', label: tr("Assigned to"), value: r => r.owner?.mapPosition ?? null, render: r => r.base ? (r.owner ? esc(who(r.owner)) : ("<span class=\"muted\">" + tr("Nobody") + "</span>")) : '—', exportValue: r => r.base ? (who(r.owner) || tr("Nobody")) : '' },
                { key: 'stars', label: tr("Result"), num: true, value: r => r.attack ? r.attack.stars * 1000 + r.attack.destructionPercentage : null,
                    render: r => r.attack ? `${starsHtml(r.attack.stars)} ${r.attack.destructionPercentage}%` : '—', exportValue: r => r.attack ? `${r.attack.stars} stars, ${r.attack.destructionPercentage}%` : '' },
                { key: 'verdict', label: tr("Verdict"), value: r => VERDICTS[r.verdict].label, render: r => `<span class="badge ${VERDICTS[r.verdict].tone}">${VERDICTS[r.verdict].label}</span>` },
                { key: 'reason', label: tr("Why"), sortable: false, className: 'wrap', value: r => r.reason, render: r => `<div class="why">${esc(r.reason)}</div>` }
            ];
            const issues = new Set(['violation', 'unclear', 'optedOut', 'missed']);
            const shown = () => s.filter === 'issues' ? rows.filter(r => issues.has(r.verdict)) : rows;
            const members = mountTable(body.querySelector('#wpMembersTable'), { columns: memberCols, rows: summary, sort: single ? { key: 'pos', dir: 'asc' } : { key: 'violations', dir: 'desc' }, caption: tr("War plan results by member"), limit: 15, noun: 'members' });
            const attacks = mountTable(body.querySelector('#wpAttacksTable'), { columns: attackCols, rows: shown(), sort: { key: 'seq', dir: 'asc' }, caption: tr("Every attack with its verdict"), limit: 15, noun: 'attacks' });

            const go = () => {
                history.replaceState(null, '', s.scope === 'one' ? `#/reports/war-plan/${encodeURIComponent(s.war)}` : '#/reports/war-plan');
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
        id: 'cwl-scorecard', icon: icons.cwl, title: tr("CWL scorecard"),
        desc: tr("Every CWL attack per member and round, scored with rules you set. Excel export keeps live formulas."),
        render(body, s) {
            if (!store.cwl.length) { body.innerHTML = ("<div class=\"card empty\"><strong>" + tr("No CWL season recorded yet") + "</strong>" + tr("The scorecard fills in from the next league week.") + "</div>"); return null; }
            s.season ??= store.cwl[0].season;
            const season = store.cwl.find(x => x.season === s.season) || store.cwl[0];
            body.innerHTML = `<div class="controls">${select('season', tr("Season"), store.cwl.map(x => ({ value: x.season, label: fmtSeason(x.season) })), season.season)}</div>
                <section class="card"><div class="stack">${scorecardHtml()}</div></section>`;
            bindSelect(body, 'season', v => { s.season = v; s.rerender(); });
            return mountScorecard(body, season, { summaryFirst: true });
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
                <div class="kpis" id="dnKpis"></div><section class="card"><div id="dnTable"></div></section>`;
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
        id: 'inactive', icon: icons.clock, title: tr("Inactive members"),
        desc: tr("Current members who missed war attacks or donated or received few troops, with thresholds you set."),
        render(body, s) {
            s.range ??= '30d'; s.kind ??= 'regular';
            const limits = { ...inactiveDefaults, ...prefs.get('inactiveThresholds', inactiveDefaults) };
            const signals = Object.keys(inactiveDefaults);
            body.innerHTML = `<div class="controls">
                    ${seg('range', tr("Time range"), rangeOptions, s.range)}
                    ${chips('kind', tr("War type"), warKinds, s.kind)}
                </div>
                <details class="disclosure no-print" open>
                    <summary>${tr("Thresholds")}</summary>
                    <div class="stack" style="gap:12px">
                        <p class="note">${tr("A member is listed for missing at least this many attacks in ended wars they were in the line-up for, or for donating or receiving fewer troops than these amounts. Donations are summed from daily roster snapshots (a season reset counts as a fresh start) and the limits are scaled to the days counted, which is shorter for members who joined during the range. 0 turns a signal off. Saved in this browser.")}</p>
                        <div class="weights">${signals.map(k => `<label>${esc(thresholdLabels[k])}
                            <input class="input input-num" type="number" min="0" step="1" inputmode="numeric" data-threshold="${k}" value="${esc(Number(limits[k]) || 0)}"></label>`).join('')}</div>
                        <div><button type="button" class="btn" data-reset-thresholds>${tr("Reset to defaults")}</button></div>
                    </div>
                </details>
                <div class="kpis" id="inKpis"></div>
                ${signals.map(k => `<section class="card"><div class="card-head"><div><h2 class="card-title">${signalNames[k]}</h2><p class="card-sub" id="inSub-${k}"></p></div></div>
                    <div id="inTable-${k}"><p class="empty">${tr("Loading donation history…")}</p></div></section>`).join('')}`;
            const tenure = (r) => r.since ? Math.round((Date.now() - Date.parse(r.since)) / 86400000) : null;
            const bad = (text) => `<b class="down">${text}</b>`;
            const member = [
                { key: 'name', label: tr("Player"), sticky: true, value: r => r.name, render: playerCell },
                { key: 'role', label: tr("Role"), value: r => roleNames[r.role] },
                { key: 'th', label: 'TH', num: true, value: r => r.th, hidden: true },
                { key: 'since', label: tr("Member since"), value: r => r.since, title: 'Join date (and days in the clan since joining)', render: r => r.since ? `${r.before ? 'before ' : ''}${fmtDate(r.since)}${r.before ? '' : ` <span class="muted">(${tenure(r)}d)</span>`}${r.isNew ? (" <span class=\"badge prep\">" + tr("New") + "</span>") : ''}` : '—', exportValue: r => r.since ? `${r.before ? 'before ' : ''}${r.since}` : '' },
                { key: 'days', label: tr("Days in clan"), num: true, value: tenure, hidden: true }
            ];
            const counted = { key: 'counted', label: tr("Days counted"), num: true, title: tr("Days of donation snapshots counted in the range"), value: r => r.counted };
            const limitCol = (k) => ({ key: 'limit', label: tr("Limit"), num: true, title: tr("Threshold scaled to the days counted"), value: r => Math.round(limits[k] * r.counted / PER_DAYS) });
            // Per signal: its columns, worst-first sort and empty message.
            const tables = {
                missed: {
                    columns: [...member,
                        { key: 'wars', label: tr("Wars in line-up"), num: true, title: tr("Ended wars in the line-up"), value: r => r.wars },
                        { key: 'missed', label: tr("Missed"), num: true, title: tr("Attacks not used in those wars"), value: r => r.missed, render: r => bad(r.missed) },
                        { key: 'usage', label: tr("Usage"), num: true, value: r => r.usage, render: r => pctCell(r.usage), exportValue: r => r.usage == null ? '' : +(r.usage * 100).toFixed(1) }],
                    sort: { key: 'missed', dir: 'desc' },
                    empty: () => tr("Nobody missed {0}+ attacks", limits.missed)
                },
                donated: {
                    columns: [...member, { key: 'donated', label: tr("Donated"), num: true, value: r => r.donated, render: r => bad(num(r.donated)) }, limitCol('donated'), counted],
                    sort: { key: 'donated', dir: 'asc' },
                    empty: () => tr("Nobody donated under {0} per {1} days", num(limits.donated), PER_DAYS)
                },
                received: {
                    columns: [...member, { key: 'received', label: tr("Received"), num: true, value: r => r.received, render: r => bad(num(r.received)) }, limitCol('received'), counted],
                    sort: { key: 'received', dir: 'asc' },
                    empty: () => tr("Nobody received under {0} per {1} days", num(limits.received), PER_DAYS)
                }
            };
            const visible = (k) => tables[k].columns.filter(c => !c.hidden);
            const mounted = {};
            let donations = null, failed = false, seq = 0, current = { wars: [], rows: [], lists: { missed: [], donated: [], received: [] } };

            const data = () => {
                const start = rangeStartDay(s.range);
                const wars = inRange(store.wars, s.range).filter(w => warPhase(w) === 'ended' && (s.kind === 'all' || w.kind === s.kind));
                const stats = new Map(memberWarStats(wars).map(p => [p.tag, p]));
                const joined = store.history?.joinedAt || {};
                const rows = members().map(m => {
                    const j = joined[m.tag];
                    const isNew = !!j && !j.beforeTracking && (!start || j.date >= start);
                    // Baseline: the snapshot the day before the range, or the join day for newer members.
                    const base = isNew ? j.date : start && addDays(start, -1);
                    const g = donationGain((donations?.players[m.tag] || []).filter(d => !base || d[0] >= base));
                    const days = g.from ? daysBetween(g.from, g.to) : 0;
                    const w = stats.get(m.tag);
                    return {
                        tag: m.tag, name: m.name, th: m.townHallLevel, role: m.role, since: j?.date, before: j?.beforeTracking, isNew,
                        wars: w?.wars ?? 0, missed: w?.missed ?? 0, usage: w?.usage ?? null, counted: days, from: g.from, to: g.to,
                        donated: days ? g.donated : null, received: days ? g.received : null
                    };
                });
                const scale = (r) => r.counted / PER_DAYS;
                // Pre-sorted for ties (the tables' sort is stable): lowest usage, longest stretch counted.
                const lists = {
                    missed: limits.missed > 0 ? rows.filter(r => r.missed >= limits.missed).sort((a, b) => (a.usage ?? 0) - (b.usage ?? 0)) : [],
                    donated: rows.filter(r => r.counted > 0 && r.donated < limits.donated * scale(r)).sort((a, b) => b.counted - a.counted),
                    received: rows.filter(r => r.counted > 0 && r.received < limits.received * scale(r)).sort((a, b) => b.counted - a.counted)
                };
                return { wars, rows, lists };
            };
            const draw = () => {
                current = data();
                const { wars, rows, lists } = current;
                const flagged = new Set(signals.flatMap(k => lists[k].map(r => r.tag))).size;
                const sub = (k, text) => limits[k] > 0 ? text : tr("Signal off");
                body.querySelector('#inKpis').innerHTML = [
                    kpi(tr("Flagged"), flagged, tr("of {0} members", rows.length), flagged ? 'down' : ''),
                    kpi(signalNames.missed, lists.missed.length, sub('missed', tr("{0}+ missed in {1} wars", limits.missed, wars.length))),
                    kpi(signalNames.donated, lists.donated.length, sub('donated', tr("under {0} per {1} days", num(limits.donated), PER_DAYS))),
                    kpi(signalNames.received, lists.received.length, sub('received', tr("under {0} per {1} days", num(limits.received), PER_DAYS)))
                ].join('');
                const froms = rows.map(r => r.from).filter(Boolean).sort(), tos = rows.map(r => r.to).filter(Boolean).sort();
                const span = failed ? tr("Could not load donation history") : froms.length ? tr("donations {0} – {1}", fmtDate(froms[0]), fmtDate(tos.at(-1))) : 'no donation snapshots yet';
                const subs = {
                    missed: `${limits.missed}+ attacks missed in ${wars.length} ended ${s.kind === 'all' ? 'wars' : kindLabel(s.kind)}`,
                    donated: tr("Under {0} per {1} days · {2}", num(limits.donated), PER_DAYS, span),
                    received: tr("Under {0} per {1} days · {2}", num(limits.received), PER_DAYS, span)
                };
                for (const k of signals) {
                    body.querySelector(`#inSub-${k}`).textContent = limits[k] > 0 ? subs[k] : tr("Signal off: set a threshold above 0");
                    const el = body.querySelector(`#inTable-${k}`);
                    if (!lists[k].length) {
                        delete mounted[k];
                        el.innerHTML = `<p class="empty">${limits[k] > 0 ? esc(tables[k].empty()) : tr("Signal off")}</p>`;
                    } else if (!mounted[k]) {
                        mounted[k] = mountTable(el, { columns: visible(k), rows: lists[k], sort: tables[k].sort, caption: signalNames[k], noun: 'members' });
                    } else mounted[k].setRows(lists[k]);
                }
            };
            // Donation history is fetched per range (from the day before it starts, as the baseline).
            const load = async () => {
                const start = rangeStartDay(s.range);
                const from = start && addDays(start, -1);
                const key = `donations:${from || 'all'}`;
                const req = ++seq;
                try { donations = await (memo[key] ??= fetchDonations(from)); failed = false; }
                catch (e) { console.error(e); delete memo[key]; donations = null; failed = true; }
                if (req === seq) draw();
            };

            bindToggle(body, 'range', v => { s.range = v; load(); });
            bindToggle(body, 'kind', v => { s.kind = v; draw(); });
            body.querySelectorAll('[data-threshold]').forEach(input => input.addEventListener('input', () => {
                const v = parseInt(input.value, 10);
                if (Number.isNaN(v)) return;
                limits[input.dataset.threshold] = Math.max(0, v);
                prefs.set('inactiveThresholds', limits);
                draw();
            }));
            body.querySelector('[data-reset-thresholds]').addEventListener('click', () => {
                Object.assign(limits, inactiveDefaults);
                prefs.set('inactiveThresholds', limits);
                body.querySelectorAll('[data-threshold]').forEach(i => { i.value = limits[i.dataset.threshold]; });
                draw();
            });
            load();

            const rules = () => `missed ${limits.missed}+ attacks, donated under ${limits.donated} or received under ${limits.received} per ${PER_DAYS} days`;
            const sorted = (k) => mounted[k] ? mounted[k].getSorted() : current.lists[k];
            return {
                xlsx: () => exportExcel(tr("Inactive members"), [
                    ...signals.map(k => ({ name: signalNames[k], ...tableData(tables[k].columns, sorted(k)) })),
                    { name: tr("Thresholds"), header: ['Setting', tr("Value")], cols: [36, 16], body: [
                        [tr("Time range"), rangeLabel(s.range)], [tr("War type"), kindLabel(s.kind)],
                        ...signals.map(k => [thresholdLabels[k], limits[k]])] }
                ], { subtitle: `${rangeLabel(s.range)} · ${kindLabel(s.kind)} · ${rules()}` }),
                pdf: () => exportPdf(tr("Inactive members"), `${rangeLabel(s.range)} · ${kindLabel(s.kind)} · ${rules()}`,
                    signals.map(k => ({ title: `${signalNames[k]}${sorted(k).length ? '' : limits[k] > 0 ? ': nobody' : ': signal off'}`, ...tableData(visible(k), sorted(k)) })))
            };
        }
    },
    {
        id: 'raids', icon: icons.raids, title: tr("Raid Weekends"),
        desc: tr("Capital gold per weekend and a player-by-weekend gold sheet."),
        render(body) {
            const raids = [...store.raids].reverse();
            const recent = raids.slice(-10);
            const players = new Map();
            recent.forEach((r, i) => playerRows(r).forEach(p => {
                const x = players.get(p.tag) || { tag: p.tag, name: p.name, th: p.th, gold: Array(recent.length).fill(null), total: 0, attacks: 0 };
                x.gold[i] = p.capitalResourcesLooted; x.total += p.capitalResourcesLooted; x.attacks += p.attacks; x.th ??= p.th;
                players.set(p.tag, x);
            }));
            const matrix = [...players.values()];
            body.innerHTML = `<section class="card"><div class="card-head"><div><h2 class="card-title">${tr("Capital gold per weekend")}</h2></div></div>
                    <div class="chart-box sm"><canvas id="rdChart" aria-label="${tr("Capital gold per weekend")}"></canvas></div></section>
                <section class="card"><div class="card-head"><div><h2 class="card-title">${tr("Weekends")}</h2></div></div><div id="rdTable"></div></section>
                <section class="card"><div class="card-head"><div><h2 class="card-title">${tr("Gold by player")}</h2><p class="card-sub">${tr("last {0} weekends", recent.length)}</p></div></div><div id="rdMatrix"></div></section>`;
            chart(body.querySelector('#rdChart'), {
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
                { key: 'total', label: tr("Total"), num: true, value: r => r.total, render: r => `<b>${num(r.total)}</b>` }
            ];
            mountTable(body.querySelector('#rdTable'), { columns: wkCols, rows: [...raids].reverse(), caption: tr("Raid Weekends"), noun: 'weekends' });
            const mx = mountTable(body.querySelector('#rdMatrix'), { columns: mxCols, rows: matrix, sort: { key: 'total', dir: 'desc' }, caption: tr("Capital gold by player"), noun: 'players' });
            return {
                xlsx: () => exportExcel(tr("Raid Weekends"), [{ name: tr("Weekends"), ...tableData(wkCols, [...raids].reverse()) }, { name: tr("Gold by player"), ...tableData(mxCols, mx.getSorted()) }], { subtitle: tr("{0} weekends", raids.length) }),
                pdf: () => exportPdf(tr("Raid Weekends"), tr("{0} weekends", raids.length), [{ title: tr("Weekends"), ...tableData(wkCols, [...raids].reverse()) }, { title: tr("Gold by player"), ...tableData(mxCols, mx.getSorted()) }], { charts: [body.querySelector('#rdChart')] })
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
                const p = players.get(r.tag) || { tag: r.tag, name: r.name, th: r.townHall, points: Array(seasons.length).fill(null), total: 0, played: 0, bonus: 0 };
                p.points[i] = r.points; p.total += r.points; p.played += r.points > 0 ? 1 : 0; p.bonus += r.points >= BONUS_POINTS ? 1 : 0;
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
                <section class="card"><div class="card-head"><div><h2 class="card-title">${tr("Clan points per Clan Games")}</h2><p class="card-sub">${tr("Gold line: top reward tier ({0})", num(GAMES_TIERS.at(-1)))}</p></div></div>
                    <div class="chart-box sm"><canvas id="cgChart" aria-label="${tr("Clan points per Clan Games")}"></canvas></div></section>
                <section class="card"><div class="card-head"><h2 class="card-title">${tr("Clan Games")}</h2></div><div id="cgSeasons"></div></section>
                <section class="card"><div class="card-head"><div><h2 class="card-title">${tr("Points by player")}</h2><p class="card-sub">${tr("{0}+ points earn the bonus reward (bold); — means not in the clan for those games", num(BONUS_POINTS))}</p></div></div><div id="cgMatrix"></div></section>`;

            chart(body.querySelector('#cgChart'), {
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
                { key: 'played', label: tr("Took part"), num: true, title: tr("Clan Games with points"), value: r => r.played },
                { key: 'bonus', label: 'Bonus', num: true, title: tr("Clan Games with {0}+ points", num(BONUS_POINTS)), value: r => r.bonus },
                { key: 'avg', label: tr("Average"), num: true, title: tr("Per Clan Games taken part in"), value: r => r.avg, render: r => r.avg == null ? '—' : num(r.avg), exportValue: r => r.avg == null ? '' : Math.round(r.avg) },
                { key: 'total', label: tr("Total"), num: true, value: r => r.total, render: r => `<b>${num(r.total)}</b>` }
            ];
            const ssVisible = ssCols.filter(c => !c.hidden);
            const newestFirst = [...summary].reverse();
            mountTable(body.querySelector('#cgSeasons'), { columns: ssVisible, rows: newestFirst, sort: { key: 'season', dir: 'desc' }, caption: tr("Clan Games"), noun: tr("Clan Games") });
            const mx = mountTable(body.querySelector('#cgMatrix'), { columns: mxCols, rows: matrix, sort: { key: 'total', dir: 'desc' }, caption: tr("Clan Games points by player"), noun: 'players' });

            bindToggle(body, 'count', v => { s.count = v; s.rerender(); });
            bindToggle(body, 'current', v => { s.current = v; s.rerender(); });

            const sub = tr("{0} Clan Games, {1} – {2} · {3}", summary.length, fmtSeason(summary[0].season), fmtSeason(latest.season), s.current === 'current' ? 'current members' : 'including former members');
            return {
                xlsx: () => exportExcel(tr("Clan Games"), [
                    { name: tr("Clan Games"), ...tableData(ssCols, newestFirst) },
                    { name: tr("Points by player"), ...tableData(mxCols, mx.getSorted()), cols: [22, ...seasons.map(() => 11), 10, 8, 10, 10] }
                ], { subtitle: sub }),
                pdf: () => exportPdf(tr("Clan Games"), sub, [
                    { title: tr("Clan Games"), ...tableData(ssVisible, newestFirst) },
                    { title: tr("Points by player"), ...tableData(mxCols, mx.getSorted()) }
                ], { charts: [body.querySelector('#cgChart')] })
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
            const leagues = [...group(m => leagueName((m.leagueTier || m.league)?.name))].sort((a, b) => b[1] - a[1]);
            const max = Math.max(...th.map(x => x[1]), 1);
            body.innerHTML = `<div class="grid-2">
                <section class="card"><div class="card-head"><h2 class="card-title">${tr("Town Hall levels")}</h2></div>
                    <div class="list">${th.map(([lv, n]) => `<div class="list-item"><img class="th-sm" src="${thImg(lv)}" alt=""><span style="width:52px;font-weight:600">TH${lv}</span>
                        <div class="bar-track" style="flex:1" role="img" aria-label="${n} members"><div class="bar-fill" style="width:${n / max * 100}%"></div></div><b style="width:28px;text-align:right">${n}</b></div>`).join('')}</div></section>
                <div class="stack">
                    <section class="card"><div class="card-head"><h2 class="card-title">${tr("Roles")}</h2></div><div class="list">${roles.map(([r, n]) => `<div class="list-item"><span class="li-main">${esc(roleNames[r] || r)}</span><b>${n}</b></div>`).join('')}</div></section>
                    <section class="card"><div class="card-head"><h2 class="card-title">${tr("Leagues")}</h2></div><div class="list">${leagues.map(([l, n]) => `<div class="list-item"><span class="li-main">${esc(l)}</span><b>${n}</b></div>`).join('')}</div></section>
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

export function render(root, { id, arg }) {
    if (!store.clan) { root.innerHTML = `<h1 class="sr-only">${tr("Reports")}</h1>${noDataMessage()}`; return; }
    const report = REPORTS.find(r => r.id === id);

    if (!report) {
        root.innerHTML = `<div class="page-head"><div><h1 class="page-title">${tr("Reports")}</h1><p class="page-sub">${tr("Pick a report to view it and export to Excel or PDF.")}</p></div></div>
            <div class="report-grid">${REPORTS.map(r => `<a class="card" href="#/reports/${r.id}"><div class="report-tile">
                <span class="report-icon">${r.icon}</span><div><h2 style="font-size:16px;font-weight:700">${r.title}</h2><p>${r.desc}</p></div></div></a>`).join('')}</div>`;
        return;
    }

    root.innerHTML = `<a class="back-link" href="#/reports">${icons.back}${tr("Reports")}</a>
        <div class="page-head"><div><h1 class="page-title">${report.title}</h1><p class="page-sub">${report.desc}</p></div>${exportButtons()}</div>
        <div class="stack" id="reportBody"></div>`;
    const s = (reportState[report.id] ??= {});
    s.rerender = () => render(root, { id });
    if (arg) s.arg = arg;
    const exporters = report.render(root.querySelector('#reportBody'), s);
    if (exporters) bindExports(root, exporters);
    else root.querySelector('[data-export]')?.parentElement.remove();
}

