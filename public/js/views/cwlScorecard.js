import {uiText} from '../i18n.js';
import { t as tr } from "../i18n.js";
/**
 * CWL scorecard: every lineup slot per round, scored with adjustable rules.
 * Used by the CWL tab and the Reports catalog. The Excel export keeps the
 * scoring live: weights sit on a "Scoring" sheet and every score is a formula.
 */
import { esc, thImg, starsHtml, fmtSeason, prefs } from '../util.js';
import { mountBonusDashboard } from './cwlBonus.js';
import { mountTable } from '../ui.js';
import { cwlAttackRows, cwlSummary, defaultWeights, weightLabels, scoreRow } from '../stats.js';
import { exportExcel, exportPdf, XLSX_FIRST_ROW } from '../export.js';
import { PRIOR_SKILL, attackDistribution, expectedFromDistribution } from '../matchup-model.js';

const round2 = (n) => Math.round(n * 100) / 100;
const round1 = (n) => Math.round(n * 10) / 10;
const signed1 = (n) => `${n > 0 ? '+' : n < 0 ? '−' : ''}${Math.abs(round1(n)).toFixed(1)}`;

/*
 * Town Hall matchups: the stars an average attacker (the war predictor's
 * league-average skill) can expect at a Town Hall gap. A TH15 hitting a TH18
 * expects about 0.4 stars, so 2 stars there is +1.6; hitting three levels down
 * expects nearly 3, so even a three-star earns little.
 */

/** Expected stars when attacking `thDiff` Town Hall levels up (negative: down). */
export const expectedStars = (thDiff) => expectedFromDistribution(attackDistribution(PRIOR_SKILL, -(thDiff || 0)));

/** Adds each attack's expected stars and stars versus expected; totals them per member. */
function withMatchups(rows, summary) {
    for (const r of rows) {
        const made = r.stars != null && r.defTh != null;
        r.expected = made ? expectedStars(r.thDiff) : null;
        r.vsExpected = made ? r.stars - r.expected : null;
    }
    for (const p of summary) {
        const made = Object.values(p.rounds).filter(r => r.vsExpected != null);
        p.expected = made.reduce((s, r) => s + r.expected, 0);
        p.vsExpected = made.length ? made.reduce((s, r) => s + r.vsExpected, 0) : null;
        p.vsExpectedAvg = made.length ? p.vsExpected / made.length : null;
    }
}
const vsCell = (v, title) => v == null ? '<span class="muted">—</span>'
    : `<span class="${v >= 0.05 ? 'up' : v <= -0.05 ? 'down' : ''}" title="${esc(title)}">${signed1(v)}</span>`;

export function scorecardHtml() {
    const w = prefs.get('cwlWeights', defaultWeights);
    return `
        <details class="disclosure no-print">
            <summary>${tr("Scoring rules")}</summary>
            <div class="stack" style="gap:12px">
                <p class="note">“Vs TH” compares each member's stars with what an average attacker gets in the same Town Hall matchups (a TH15 hitting a TH18 expects about ${round1(expectedStars(3))} stars; an equal Town Hall about ${round1(expectedStars(0))}). Positive means they beat the matchups they were given. It doesn't change the score.</p>
                <p class="note">${tr("Each attack scores: stars × points + destruction × points + three-star bonus + TH levels attacked up × points. A missed attack (war ended, attack unused) adds the missed-attack value. Defense adds points per star conceded on the member's own base. Changes are saved in this browser and carried into the Excel export.")}</p>
                <div class="weights">${Object.keys(defaultWeights).map(k => `<label>${esc(weightLabels[k])}
                    <input class="input input-num" type="number" step="0.01" data-weight="${k}" value="${esc(Number(w[k] ?? defaultWeights[k]) || 0)}"></label>`).join('')}</div>
                <div><button type="button" class="btn" data-reset-weights>${tr("Reset to defaults")}</button></div>
            </div>
        </details>
        <div id="cwlScoreTable"></div>`;
}

/** Wires the scorecard for `season` inside `root`. */
export function mountScorecard(root, season, { summaryFirst = false, bonusRoot = null, clanTag = null, admin = false } = {}) {
    let weights = { ...defaultWeights, ...prefs.get('cwlWeights', defaultWeights) };
    const rounds = Math.max(...season.wars.filter(w => w.ours).map(w => w.round), 0);

    const columns = () => {
        const cols = [
            { key: 'name', label: tr("Player"), sticky: true, value: r => r.name, render: r => `<div class="cell-player"><span class="rank" title="${tr("Rank by score")}">${r.rank}</span><img src="${thImg(r.th)}" alt="TH ${r.th}"><a class="player-link" href="#/members/${encodeURIComponent(r.tag.slice(1))}" title="${esc(r.name)}">${esc(r.name)}</a></div>` },
            ...Array.from({ length: rounds }, (_, i) => ({
                key: `r${i + 1}`, label: `R${i + 1}`, value: r => r.rounds[i + 1]?.score ?? null,
                render: r => {
                    const x = r.rounds[i + 1];
                    if (!x) return '<span class="muted">—</span>';
                    if (x.unknown) return ("<span class=\"muted\">"+uiText("Unbekannt")+"</span>");
                    if (x.missed) return ("<span class=\"badge loss\">" + tr("Missed") + "</span>");
                    if (x.pending) return ("<span class=\"badge prep\">" + tr("To attack") + "</span>");
                    const exp = x.expected == null ? '' : ` title="Expected ${round1(x.expected)} stars in this matchup (${signed1(x.vsExpected)} vs expected)"`;
                    return `<div class="cwl-cell"${exp}>${starsHtml(x.stars)} ${x.destruction}%<div class="meta">#${x.defPos} TH ${x.defTh}${x.thDiff ? ` (${x.thDiff > 0 ? '+' : ''}${x.thDiff})` : ''} · ${round2(x.score)} pts${x.vsExpected == null ? '' : ` · ${signed1(x.vsExpected)} vs TH`}</div></div>`;
                }
            })),
            { key: 'attacks', label: tr("Attacks"), num: true, value: r => r.attacks, render: r => `${r.attacks}/${r.wars}` },
            { key: 'stars', label: tr("Stars"), num: true, value: r => r.stars },
            { key: 'triples', label: tr("3-star"), num: true, value: r => r.triples },
            { key: 'vsExpected', label: tr("Vs TH"), num: true, value: r => r.vsExpected, title: tr("Stars above or below what an average attacker gets in the same Town Hall matchups"),
                render: r => vsCell(r.vsExpected, r.vsExpected == null ? '' : `${r.stars} stars where an average attacker expects ${round1(r.expected)} (${signed1(r.vsExpectedAvg)} per attack)`) },
            { key: 'avg', label: tr("Avg %"), num: true, value: r => r.avgDestruction, render: r => r.avgDestruction == null ? '—' : `${Math.round(r.avgDestruction)}%` },
            { key: 'missed', label: tr("Missed"), num: true, value: r => r.missed, render: r => r.missed ? `<span class="down">${r.missed}</span>` : '0' },
            { key: 'conceded', label: tr("Def stars"), num: true, value: r => r.conceded, title: tr("Stars conceded on own base") },
            { key: 'score', label: tr("Score"), num: true, value: r => r.score, render: r => `<b>${round2(r.score)}</b>` }
        ];
        if (!summaryFirst) return cols;
        const score = cols.find(c => c.key === 'score');
        const isRound = c => /^r\d+$/.test(c.key);
        return [score, ...cols.filter(c => c !== score && !isRound(c)), ...cols.filter(isRound)];
    };

    const tableEl = root.querySelector('#cwlScoreTable');
    let table = null;
    const updateBonus = bonusRoot ? mountBonusDashboard(bonusRoot, season, clanTag, admin) : null;
    const compute = () => {
        const rows = cwlAttackRows(season, weights);
        const summary = cwlSummary(rows).map((p, i) => ({ ...p, rank: i + 1 }));
        withMatchups(rows, summary);
        return { rows, summary };
    };
    const draw = () => {
        const { summary } = compute();
        updateBonus?.(summary);
        if (!summary.length) { tableEl.innerHTML = ("<p class=\"empty\">" + tr("No attacks yet this season.") + "</p>"); return; }
        if (!table) table = mountTable(tableEl, { columns: columns(), rows: summary, sort: { key: 'score', dir: 'desc' }, caption: tr("CWL scorecard"), limit: 15, noun: 'members' });
        else table.setRows(summary);
    };

    root.querySelectorAll('[data-weight]').forEach(input => input.addEventListener('input', () => {
        const v = parseFloat(input.value);
        if (Number.isNaN(v)) return;
        weights = { ...weights, [input.dataset.weight]: v };
        prefs.set('cwlWeights', weights);
        draw();
    }));
    root.querySelector('[data-reset-weights]')?.addEventListener('click', () => {
        weights = { ...defaultWeights };
        prefs.set('cwlWeights', weights);
        root.querySelectorAll('[data-weight]').forEach(i => { i.value = weights[i.dataset.weight]; });
        draw();
    });
    draw();

    const title = tr("CWL scorecard {0}", season.season);
    return {
        xlsx: () => exportScorecardExcel(title, season, compute(), weights, rounds),
        pdf: () => {
            const { summary } = compute();
            const header = ['#', tr("Player"), 'TH', ...Array.from({ length: rounds }, (_, i) => `R${i + 1}`), tr("Attacks"), tr("Stars"), tr("3-star"), tr("Vs TH"), tr("Avg %"), tr("Missed"), tr("Def stars"), tr("Score")];
            const body = summary.map(p => [p.rank, p.name, p.th,
                ...Array.from({ length: rounds }, (_, i) => {
                    const x = p.rounds[i + 1];
                    return !x ? '' : x.unknown ? '—' : x.missed ? tr("MISS") : x.pending ? '…' : `${x.stars} star ${x.destruction}% #${x.defPos}`;
                }),
                `${p.attacks}/${p.wars}`, p.stars, p.triples, p.vsExpected == null ? '' : signed1(p.vsExpected), p.avgDestruction == null ? '' : Math.round(p.avgDestruction), p.missed, p.conceded, round2(p.score)]);
            const rules = Object.keys(defaultWeights).map(k => `${weightLabels[k]}: ${weights[k]}`).join(' · ');
            return exportPdf(title, `${fmtSeason(season.season)} · ${rules}`, [{ header, body }]);
        }
    };
}

/**
 * Workbook: Scoring (editable weights), Attacks (one row per lineup slot, score is
 * a formula) and Summary (per-member SUMIFS/COUNTIFS over Attacks).
 */
function exportScorecardExcel(title, season, { rows, summary }, weights, rounds) {
    const keys = Object.keys(defaultWeights);
    const wRef = Object.fromEntries(keys.map((k, i) => [k, `'${tr("Scoring")}'!$B$${i + XLSX_FIRST_ROW}`]));

    const attackHeader = [tr("Player"), 'Tag', 'TH', tr("Round"), tr("Opponent clan"), tr("Map pos"), tr("Target pos"), tr("Target TH"), tr("TH diff"), tr("Stars"), tr("Destruction %"), tr("Three-star"), tr("Missed"), tr("Stars conceded"), tr("Score"), tr("Expected stars"), tr("Stars vs expected")];
    const attackBody = rows.map((r, i) => {
        const n = i + XLSX_FIRST_ROW;
        return [r.name, r.tag, r.th, r.round, r.opponent, r.mapPos, r.defPos ?? '', r.defTh ?? '', r.thDiff ?? '',
            r.stars ?? '', r.destruction ?? '', r.triple, r.missed, r.conceded,
            { f: `N(J${n})*${wRef.star}+N(K${n})*${wRef.destruction}+L${n}*${wRef.triple}+N(I${n})*${wRef.thDiff}+M${n}*${wRef.missed}+N${n}*${wRef.conceded}`, v: round2(scoreRow(r, weights)) },
            r.expected == null ? '' : round2(r.expected),
            { f: `IF(P${n}="","",J${n}-P${n})`, v: r.vsExpected == null ? '' : round2(r.vsExpected) }];
    });
    const last = rows.length + XLSX_FIRST_ROW - 1;
    const A = (col) => `'${tr("Attacks")}'!$${col}$${XLSX_FIRST_ROW}:$${col}$${last}`;

    const summaryHeader = [tr("Rank"), tr("Player"), 'Tag', 'TH', ...Array.from({ length: rounds }, (_, i) => tr("R{0} score", i + 1)), tr("Wars"), tr("Attacks"), tr("Missed"), tr("Stars"), tr("Three-stars"), tr("Avg destruction %"), tr("Stars conceded"), tr("Stars vs TH expected"), tr("Total score")];
    const col = (k) => colName(k);
    const summaryBody = summary.map((p, i) => {
        const n = i + XLSX_FIRST_ROW;
        const tag = `$C${n}`;
        const roundCells = Array.from({ length: rounds }, (_, r) => ({ f: `SUMIFS(${A('O')},${A('B')},${tag},${A('D')},${r + 1})`, v: round2(p.rounds[r + 1]?.score ?? 0) }));
        return [i + 1, p.name, p.tag, p.th, ...roundCells,
            { f: `COUNTIFS(${A('B')},${tag})`, v: p.wars },
            { f: `COUNTIFS(${A('B')},${tag},${A('J')},">=0")`, v: p.attacks },
            { f: `SUMIFS(${A('M')},${A('B')},${tag})`, v: p.missed },
            { f: `SUMIFS(${A('J')},${A('B')},${tag})`, v: p.stars },
            { f: `SUMIFS(${A('L')},${A('B')},${tag})`, v: p.triples },
            { f: `IFERROR(AVERAGEIFS(${A('K')},${A('B')},${tag}),"")`, v: p.avgDestruction == null ? '' : round2(p.avgDestruction) },
            { f: `SUMIFS(${A('N')},${A('B')},${tag})`, v: p.conceded },
            { f: `SUMIFS(${A('Q')},${A('B')},${tag})`, v: p.vsExpected == null ? 0 : round2(p.vsExpected) },
            { f: `SUM(${col(5)}${n}:${col(4 + rounds)}${n})`, v: round2(p.score) }];
    });

    return exportExcel(title, [
        { name: tr("Summary"), header: summaryHeader, body: summaryBody, cols: [6, 22, 14, 5, ...Array(rounds).fill(10), 7, 8, 8, 7, 11, 17, 14, 18, 12] },
        { name: tr("Attacks"), header: attackHeader, body: attackBody, cols: [22, 14, 5, 7, 24, 8, 10, 10, 8, 6, 13, 10, 8, 14, 9, 14, 16] },
        { name: tr("Scoring"), header: [tr("Rule"), tr("Points")], body: keys.map(k => [weightLabels[k], weights[k]]), cols: [34, 10] }
    ]);
}

/** 1 -> A, 27 -> AA */
function colName(n) {
    let s = '';
    while (n > 0) { const m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = Math.floor((n - 1) / 26); }
    return s;
}

