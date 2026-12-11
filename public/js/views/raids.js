import {raidTotals,raidAttackLimit,raidHitStatistics,liveRaidMetrics,raidLogRows} from '../event-evidence.js';
import {leagueDisplay} from '../league-display.js';
import {eventNav} from './event-nav.js';
import { t as tr } from "../i18n.js";
/**
 * Raid weekends: per-player summary, our raids on other capitals, and defenses.
 * Route: #/raids or #/raids/<startTime>
 */
import { store, members } from '../store.js';
import { esc, assetUrl, num, thImg, parseCoc, fmtDate, fmtDay } from '../util.js';
import { seg, bindToggle, select, bindSelect, kpi, mountTable, tableData, exportButtons, noDataMessage } from '../ui.js';
import { exportExcel, exportPdf, bindExports } from '../export.js';

import { chart, lineConfig, cssVar } from '../charts.js';

const state = { tab: 'summary' };
const pct = r => r == null ? '—' : num(r * 100, 1) + '%';
const fraction = (n, d) => n == null || d == null ? '—' : `${num(n)}/${num(d)}`;
const average = (rows, key) => {
    const known = rows.filter(r => r[key] != null);
    return { rate: known.length ? known.reduce((n,r) => n+r[key], 0)/known.length : null, count: known.length };
};

export function drawParticipation(body, rows) {
    const participation = average(rows, 'participationRate'), usage = average(rows, 'attackUsage');
    body.innerHTML = `
        <div class="kpis">
            ${kpi(tr('Avg raid participation'), pct(participation.rate), tr('{0} recorded weekends', participation.count))}
            ${kpi(tr('Avg attack usage'), pct(usage.rate), tr('{0} recorded weekends', usage.count))}
            ${kpi(tr('Last weekend participation'), pct(rows[0]?.participationRate), fraction(rows[0]?.memberParticipants, rows[0]?.rosterCount))}
        </div>
        <div class="chart-box"><canvas aria-label="${tr('Raid participation over time')}"></canvas></div>
        <div class="legend"><span><i style="background:var(--series-1)"></i>${tr('Member participation')}</span><span><i style="background:var(--series-2)"></i>${tr('Attack usage')}</span></div>
        <p class="note">${tr('Only completed weekends. Participation uses the recorded member roster on the start day (UTC); other raiders are counted separately. Attack usage is used attacks divided by the recorded attack allowance of participants, including unlocked bonus attacks. Missing data is not counted as zero; averages weight each available weekend equally.')}</p>
        <div class="stack"><div id="raidParticipationTable"></div></div>`;
    const chronological = [...rows].reverse();
    const canvas = body.querySelector('canvas');
    const config = lineConfig(chronological.map(r => fmtDay(parseCoc(r.startTime))), chronological.map(r => r.participationRate == null ? null : r.participationRate*100), {
        label:tr('Member participation'), yMin:0, yMax:100, yFormat:v=>v+'%', tooltipTitle:items=>fmtDate(parseCoc(chronological[items[0].dataIndex].startTime))
    });
    const first = config.data.datasets[0];
    first.fill = false;
    first.spanGaps = false;
    const color = cssVar('--series-2');
    config.data.datasets.push({...first, label:tr('Attack usage'), data:chronological.map(r=>r.attackUsage==null?null:r.attackUsage*100), borderColor:color, backgroundColor:color+'22', pointBackgroundColor:color});
    config.options.plugins.tooltip.callbacks.label = ctx => {
        const r = chronological[ctx.dataIndex];
        return ctx.datasetIndex === 0 ? `${tr('Member participation')}: ${pct(r.participationRate)} · ${fraction(r.memberParticipants,r.rosterCount)}` : `${tr('Attack usage')}: ${pct(r.attackUsage)} · ${fraction(r.used,r.available)}`;
    };
    if (rows.some(r => r.participationRate != null || r.attackUsage != null)) chart(canvas,config);
    else canvas.parentElement.replaceWith(Object.assign(document.createElement('p'),{className:'note',textContent:tr('No data')}));
    mountTable(body.querySelector('#raidParticipationTable'), { rows, sort:{key:'date',dir:'desc'}, caption:tr('Raid participation over time'), limit:10, noun:'rows', columns:[
        {key:'date',label:tr('Weekend'),value:r=>r.startTime,render:r=>`<a class="player-link" href="#/raids/${encodeURIComponent(r.startTime)}">${fmtDate(parseCoc(r.startTime))}</a>`},
        {key:'memberParticipants',label:tr('Member participation'),num:true,value:r=>r.memberParticipants,render:r=>fraction(r.memberParticipants,r.rosterCount)},
        {key:'participationRate',label:tr('Participation rate'),num:true,value:r=>r.participationRate,render:r=>pct(r.participationRate)},
        {key:'participants',label:tr('All raiders'),num:true,value:r=>r.participants},
        {key:'outside',label:tr('Other raiders'),num:true,value:r=>r.outside},
        {key:'used',label:tr('Attacks'),num:true,value:r=>r.used,render:r=>r.used==null?'—':r.available==null?num(r.used):fraction(r.used,r.available)},
        {key:'attackUsage',label:tr('Attack usage'),num:true,value:r=>r.attackUsage,render:r=>pct(r.attackUsage)}
    ]});
}

export function playerRows(raid) {
    const th = new Map(members().map(m => [m.tag, m.townHallLevel]));
    return (raid.members || []).map(m => ({
        ...m, th:th.get(m.tag), limit:raidAttackLimit(m), ...raidHitStatistics(raid,m)
    }));
}

const logRows = raidLogRows;

export function render(root, { start, tab='current' }) {
    if (!store.clan) { root.innerHTML = `<h1 class="sr-only">${tr("Raids")}</h1>${noDataMessage()}`; return; }
    const raids = store.raids;
    const combat=tab==='combat';
    state.tab=combat?(state.tab==='defenses'?'defenses':'attacks'):'summary';
    if (!raids.length) { root.innerHTML = ("<div class=\"page-head\"><h1 class=\"page-title\">" + tr("Raid Weekends") + "</h1></div>"+eventNav('raids',tab)+"<div class=\"card empty\"><strong>" + tr("No raid weekends recorded yet") + "</strong></div>"); return; }
    const raid = raids.find(r => r.startTime === start) || raids[0];
    const live=raid.state==='ongoing'&&+parseCoc(raid.endTime)>Date.now()?liveRaidMetrics(raid,members()):null;
    const players = live?[...live.players.map(m=>({...m,th:m.townHallLevel??m.townhallLevel,...raidHitStatistics(raid,m)})),...playerRows(raid).filter(m=>!live.players.some(p=>p.tag===m.tag)).map(m=>({...m,outside:true}))]:playerRows(raid);
    const totals=raidTotals(raid);
    const pending = r => r.state === 'ongoing' && +parseCoc(r.endTime) <= Date.now();
    const label = r => fmtDate(parseCoc(r.startTime)) + (pending(r) ? ' · Endstand ausstehend' : r.state === 'ongoing' ? ' · Laufend' : ' · Beendet');
    const roster = raid.state === 'ended' && Array.isArray(raid.rosterTags) ? new Set(raid.rosterTags) : null;
    const participation = live ? fraction(live.participants, live.rosterCount) :
        roster && totals.participants != null ? fraction(players.filter(p=>p.attacks>0 && roster.has(p.tag)).length,roster.size) : num(totals.participants);
    const personal = players.find(p=>p.tag === store.session?.tag);
    const groups = live ? [
        ['Fertig',live.done,'var(--chart-good)'],['In Arbeit',live.started,'var(--series-1)'],
        ['Nicht begonnen',live.notStarted,'var(--chart-neutral)'],['Limit offen',live.unknown,'var(--text-muted)']
    ] : [];
    const metrics = '<div class="kpis">'+kpi('Teilnahme',participation,live?'Aktueller Kader':roster?'Kader am Starttag':'Erfasste Angreifer')+
        (live?kpi('Angriffe offen',(live.minimum && live.remaining!=null?'mind. ':'')+num(live.remaining),'Aktueller Kader'):
        kpi('Angriffe genutzt',fraction(totals.used,totals.available),'Erfasste Teilnehmer'))+
        kpi('Hauptstadtgold',num(raid.capitalTotalLoot),'Gesamtes Wochenende')+
        kpi('Bezirke zerstört',num(raid.enemyDistrictsDestroyed),num(raid.raidsCompleted)+' Hauptstädte geräumt')+'</div>';
    const progress = live ? `<section class="card"><div class="card-head"><h2 class="card-title">Beteiligung</h2><a class="btn" href="#/raids/players/open">Offene Spieler ansehen</a></div>
        <div class="prob-bar" aria-hidden="true">${groups.filter(g=>g[1]).map(([,n,color])=>`<span style="flex:${n};background:${color}"></span>`).join('')}</div>
        <div class="legend">${groups.filter(([,n],i)=>i<3||n).map(([name,n,color])=>`<span><i style="background:${color}"></i>${name} <strong>${n}</strong></span>`).join('')}</div></section>` : '';
    const myStatus = personal ? `<section class="card"><div class="card-head"><h2 class="card-title">Mein Wochenende</h2><strong>${esc(personal.name)}</strong></div>
        <div class="kpis">${kpi('Angriffe',fraction(personal.attacks,personal.limit))}${kpi('Hauptstadtgold',num(personal.capitalResourcesLooted))}</div></section>` : '';

    root.innerHTML = `
        <div class="page-head">
            <div><h1 class="page-title">${tr("Raid Weekends")}</h1><p class="page-sub">${label(raid)}${raid.snapshotUpdatedAt?' · Stand '+new Date(raid.snapshotUpdatedAt).toLocaleString('de-DE',{dateStyle:'short',timeStyle:'short'}):''}</p>${raid===raids[0]&&store.clan.capitalLeague?`<p class="page-sub league-context">${tr("Current capital league")}: ${leagueDisplay(store.clan.capitalLeague,"capital",32)} · ${num(store.clan.clanCapitalPoints)} ${tr("Capital trophies")}</p>`:''}</div>
            <div class="controls">
                ${select('weekend', tr("Weekend"), raids.map(r => ({ value: r.startTime, label: label(r) })), raid.startTime, { hideLabel: true })}
                ${exportButtons()}
            </div>
        </div>
        ${eventNav('raids',tab,raid.startTime)}
        <div class="stack">
            ${combat?'<div class="kpis" data-raid-combat-kpis></div>':metrics+progress+myStatus}
            ${combat?seg('tab', tr("Raid view"), [{ value: 'attacks', label: tr("Our raids") }, { value: 'defenses', label: tr("Defenses") }], state.tab, { submenu: true }):''}
            ${combat?'<section class="card"><div id="raidTable"></div></section>':!live?`<details class="card"><summary>Erfasste Spieler · ${players.length}</summary><div class="cw-analysis-grid">${players.map(p=>`<article class="card"><strong>${esc(p.name)}</strong><p>${fraction(p.attacks,p.limit)} Angriffe · ${num(p.capitalResourcesLooted)} Gold</p></article>`).join('')}</div></details>`:''}
        </div>`;

    const playerCols = [
        { key: 'name', label: tr("Player"), sticky: true, value: r => r.name, render: r => `<div class="cell-player">${r.th ? `<img src="${thImg(r.th)}" alt="TH${r.th}">` : ''}<a class="player-link" href="#/members/${encodeURIComponent(r.tag.slice(1))}" title="${esc(r.name)}">${esc(r.name)}</a>${r.outside?' <span class="note">Extern</span>':''}</div>` },
        { key: 'attacks', label: tr("Attacks"), num: true, value: r => r.attacks, render: r => r.limit==null?`${num(r.attacks)}/—`:`${r.attacks}/${r.limit}${r.minimum?' (+Bonus möglich)':''}` },
        { key: 'gold', label: tr("Capital gold"), num: true, value: r => r.capitalResourcesLooted, render: r => `<b>${num(r.capitalResourcesLooted)}</b>` },
        { key: 'stars', label: tr("Stars"), num: true, value: r => r.stars },
        { key: 'damage', label: "Ø gemeldete Zerstörung", num: true, value: r => r.damage, render: r => r.damage==null?'—':`${num(r.damage,1)}%` },
        { key: 'avg', label: tr("Avg stars"), num: true, value: r => r.avgStars, render: r => r.avgStars == null ? '—' : num(r.avgStars, 2) }
    ];
    const clanCols = (who) => [
        { key: 'n', label: '#', num: true, value: r => r.n },
        { key: 'clan', label: who, value: r => r.clan, render: r => `<div class="cell-player">${r.badge ? `<img src="${esc(assetUrl(r.badge))}" alt="">` : ''}<span class="strong" title="${esc(r.clan)}">${esc(r.clan)}</span></div>` },
        { key: 'level', label: tr("Capital level"), num: true, value: r => r.level },
        { key: 'attacks', label: tr("Attacks"), num: true, value: r => r.attacks },
        { key: 'destroyed', label: tr("Districts destroyed"), num: true, value: r => r.destroyed, render: r => `${num(r.destroyed)}/${num(r.districts)}${r.done ? (" <span class=\"badge win\">" + tr("Cleared") + "</span>") : ''}`, exportValue: r => `${r.destroyed}/${r.districts}` }
    ];
    const views = {
        summary: { columns: playerCols, rows: players, sort: { key: 'gold', dir: 'desc' }, title: tr("Players"), noun: 'players' },
        attacks: { columns: clanCols(tr("Target clan")), rows: logRows(raid.attackLog, 'defender'), title: tr("Our raids"), noun: 'raids' },
        defenses: { columns: clanCols(tr("Attacking clan")), rows: logRows(raid.defenseLog, 'attacker'), title: tr("Defenses"), noun: 'defenses' }
    };
    const drawTable = () => {
        const metrics=root.querySelector('[data-raid-combat-kpis]');
        if(metrics&&combat){const rows=views[state.tab].rows,known=Array.isArray(state.tab==='defenses'?raid.defenseLog:raid.attackLog);const aggregate=key=>known&&rows.every(r=>r[key]!=null)?rows.reduce((n,r)=>n+r[key],0):null;metrics.innerHTML=kpi(state.tab==='defenses'?'Gegnerische Überfälle':'Eigene Überfälle',num(known?rows.length:null))+kpi(tr('Attacks'),num(aggregate('attacks')))+kpi(tr('Districts destroyed'),num(aggregate('destroyed')))+kpi('Vollständig zerstört',num(known&&rows.every(r=>r.destroyed!==null&&r.districts!==null)?rows.filter(r=>r.done).length:null));}
        const v = views[state.tab];
        const el = root.querySelector('#raidTable');
        el.replaceWith(Object.assign(document.createElement('div'), { id: 'raidTable' }));
        mountTable(root.querySelector('#raidTable'), { columns: v.columns, rows: v.rows, sort: v.sort, caption: v.title, noun: v.noun });
    };
    bindToggle(root, 'tab', v => { state.tab = v; drawTable(); });
    bindSelect(root, 'weekend', v => { location.hash = `#/raids/${combat?'combat/':''}${v}`; });
    if (combat) drawTable();

    const title = tr("Raid Weekend {0}", parseCoc(raid.startTime).toISOString().slice(0, 10));
    const sheets = () => Object.values(views).map(v => ({ name: v.title, ...tableData(v.columns, v.rows) }));
    bindExports(root, {
        xlsx: () => exportExcel(title, sheets()),
        pdf: () => exportPdf(title, tr("{0} capital gold · {1} attacks", num(raid.capitalTotalLoot), raid.totalAttacks), sheets().map(s => ({ title: s.name, header: s.header, body: s.body })))
    });
    return undefined;
}
