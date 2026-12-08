import { t as tr } from "../i18n.js";
/**
 * Raid weekends: per-player summary, our raids on other capitals, and defenses.
 * Route: #/raids or #/raids/<startTime>
 */
import { store, members } from '../store.js';
import { esc, assetUrl, num, thImg, parseCoc, fmtDate } from '../util.js';
import { seg, bindToggle, select, bindSelect, kpi, mountTable, tableData, exportButtons, noDataMessage } from '../ui.js';
import { exportExcel, exportPdf, bindExports } from '../export.js';

const state = { tab: 'summary' };

export function playerRows(raid) {
    const th = new Map(members().map(m => [m.tag, m.townHallLevel]));
    const extra = new Map();
    for (const clan of raid.attackLog || []) for (const d of clan.districts || []) for (const a of d.attacks || []) {
        const x = extra.get(a.attacker.tag) || { stars: 0, damage: 0, hits: 0 };
        x.stars += a.stars; x.damage += a.destructionPercent; x.hits++;
        extra.set(a.attacker.tag, x);
    }
    return (raid.members || []).map(m => {
        const x = extra.get(m.tag) || { stars: 0, damage: 0, hits: 0 };
        return { ...m, th: th.get(m.tag), limit: m.attackLimit + m.bonusAttackLimit, stars: x.stars, damage: x.damage, avgStars: x.hits ? x.stars / x.hits : null };
    });
}

const logRows = (log, key) => (log || []).map((c, i) => ({
    n: i + 1, clan: c[key]?.name, badge: c[key]?.badgeUrls?.small, level: c[key]?.level,
    attacks: c.attackCount, destroyed: c.districtsDestroyed, districts: c.districtCount,
    done: c.districtsDestroyed >= c.districtCount
}));

export function render(root, { start }) {
    if (!store.clan) { root.innerHTML = `<h1 class="sr-only">${tr("Raids")}</h1>${noDataMessage()}`; return; }
    const raids = store.raids;
    if (!raids.length) { root.innerHTML = ("<div class=\"page-head\"><h1 class=\"page-title\">" + tr("Raid Weekends") + "</h1></div><div class=\"card empty\"><strong>" + tr("No raid weekends recorded yet") + "</strong></div>"); return; }
    const raid = raids.find(r => r.startTime === start) || raids[0];
    const players = playerRows(raid);
    const label = (r) => `${fmtDate(parseCoc(r.startTime))}${r.state === 'ongoing' ? ' (ongoing)' : ''}`;

    root.innerHTML = `
        <div class="page-head">
            <div><h1 class="page-title">${tr("Raid Weekends")}</h1><p class="page-sub">${label(raid)}</p></div>
            <div class="controls">
                ${select('weekend', tr("Weekend"), raids.map(r => ({ value: r.startTime, label: label(r) })), raid.startTime, { hideLabel: true })}
                ${exportButtons()}
            </div>
        </div>
        <div class="stack">
            <div class="kpis">
                ${kpi(tr("Capital gold"), num(raid.capitalTotalLoot), tr("{0} raiders", players.length))}
                ${kpi(tr("Attacks"), num(raid.totalAttacks), tr("{0} raids completed", num(raid.raidsCompleted)))}
                ${kpi(tr("Districts destroyed"), num(raid.enemyDistrictsDestroyed))}
                ${kpi(tr("Gold per raider"), players.length ? num(raid.capitalTotalLoot / players.length) : '—', 'average')}
            </div>
            ${seg('tab', tr("Raid view"), [{ value: 'summary', label: tr("Players") }, { value: 'attacks', label: tr("Our raids") }, { value: 'defenses', label: tr("Defenses") }], state.tab, { submenu: true })}
            <section class="card"><div id="raidTable"></div></section>
        </div>`;

    const playerCols = [
        { key: 'name', label: tr("Player"), sticky: true, value: r => r.name, render: r => `<div class="cell-player">${r.th ? `<img src="${thImg(r.th)}" alt="TH${r.th}">` : ''}<a class="player-link" href="#/members/${encodeURIComponent(r.tag.slice(1))}" title="${esc(r.name)}">${esc(r.name)}</a></div>` },
        { key: 'attacks', label: tr("Attacks"), num: true, value: r => r.attacks, render: r => `${r.attacks}/${r.limit}` },
        { key: 'gold', label: tr("Capital gold"), num: true, value: r => r.capitalResourcesLooted, render: r => `<b>${num(r.capitalResourcesLooted)}</b>` },
        { key: 'stars', label: tr("Stars"), num: true, value: r => r.stars },
        { key: 'damage', label: tr("Damage"), num: true, value: r => r.damage, render: r => `${num(r.damage)}%` },
        { key: 'avg', label: tr("Avg stars"), num: true, value: r => r.avgStars, render: r => r.avgStars == null ? '—' : num(r.avgStars, 2) }
    ];
    const clanCols = (who) => [
        { key: 'n', label: '#', num: true, value: r => r.n },
        { key: 'clan', label: who, value: r => r.clan, render: r => `<div class="cell-player">${r.badge ? `<img src="${esc(assetUrl(r.badge))}" alt="">` : ''}<span class="strong" title="${esc(r.clan)}">${esc(r.clan)}</span></div>` },
        { key: 'level', label: tr("Capital level"), num: true, value: r => r.level },
        { key: 'attacks', label: tr("Attacks"), num: true, value: r => r.attacks },
        { key: 'destroyed', label: tr("Districts destroyed"), num: true, value: r => r.destroyed, render: r => `${r.destroyed}/${r.districts}${r.done ? (" <span class=\"badge win\">" + tr("Cleared") + "</span>") : ''}`, exportValue: r => `${r.destroyed}/${r.districts}` }
    ];
    const views = {
        summary: { columns: playerCols, rows: players, sort: { key: 'gold', dir: 'desc' }, title: tr("Players"), noun: 'players' },
        attacks: { columns: clanCols(tr("Target clan")), rows: logRows(raid.attackLog, 'defender'), title: tr("Our raids"), noun: 'raids' },
        defenses: { columns: clanCols(tr("Attacking clan")), rows: logRows(raid.defenseLog, 'attacker'), title: tr("Defenses"), noun: 'defenses' }
    };
    const drawTable = () => {
        const v = views[state.tab];
        const el = root.querySelector('#raidTable');
        el.replaceWith(Object.assign(document.createElement('div'), { id: 'raidTable' }));
        mountTable(root.querySelector('#raidTable'), { columns: v.columns, rows: v.rows, sort: v.sort, caption: v.title, noun: v.noun });
    };
    bindToggle(root, 'tab', v => { state.tab = v; drawTable(); });
    bindSelect(root, 'weekend', v => { location.hash = `#/raids/${v}`; });
    drawTable();

    const title = tr("Raid Weekend {0}", parseCoc(raid.startTime).toISOString().slice(0, 10));
    const sheets = () => Object.values(views).map(v => ({ name: v.title, ...tableData(v.columns, v.rows) }));
    bindExports(root, {
        xlsx: () => exportExcel(title, sheets()),
        pdf: () => exportPdf(title, tr("{0} capital gold · {1} attacks", num(raid.capitalTotalLoot), raid.totalAttacks), sheets().map(s => ({ title: s.name, header: s.header, body: s.body })))
    });
}
