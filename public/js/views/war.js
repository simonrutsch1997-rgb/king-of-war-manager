import { t as tr, locale } from "../i18n.js";
/**
 * War detail: scoreboard, prediction, both sides' attacks and the base-by-base matchup.
 */
import { store } from '../store.js';
import { esc, thImg, starsHtml, icons, warPhase, num, parseCoc, fmtDate } from '../util.js';
import { seg, chips, bindToggle, select, bindSelect, kpi, exportButtons, mountPagedList } from '../ui.js';
import { warHero, fillPredictions, startCountdowns } from './warParts.js';
import { exportExcel, exportPdf, bindExports } from '../export.js';
import { planApplies } from '../warPlan.js';
import {memberOdds} from '../predict.js';
import {openLiveOpponent} from './liveOpponent.js';
import {warNav} from './war-nav.js';
import {taskCard} from './operational.js';
import {warTasks} from '../operational.js';
import { planCardHtml, mountPlanCard, targetDifficulty } from './warPlanCard.js';

/** "Nov 11, 7:00 PM" in the viewer's time zone. */
const fmtWhen = (d) => d.toLocaleString(locale, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });

const state = { side: 'plan', filter: 'all', sort: 'pos' };

export function warLineupViews(war) {
    return [...(planApplies(war) ? [{value:'plan',label:tr("War plan")}] : []), {value:'matchup',label:tr("Base matchups")}, {value:'us',label:tr("Our attacks")}, {value:'them',label:tr("Their attacks")}];
}

function attackCell(a, targets, apm, attackerTh) {
    if (!a) return `<div class="atk atk-none">${tr("No attack")}</div>`;
    const t = targets.get(a.defenderTag);
    const diff = t ? t.townhallLevel - attackerTh : 0;
    const color = a.stars === 3 ? 'var(--chart-good)' : a.stars === 2 ? 'var(--warn)' : a.stars === 1 ? 'var(--chart-bad)' : 'var(--chart-neutral)';
    return `<div class="atk">
        <div class="atk-top"><span class="atk-target">#${t?.mapPosition ?? '?'} ${esc(t?.name || '')} · TH${t?.townhallLevel ?? '?'}${diff ? ` (${diff > 0 ? '+' : ''}${diff})` : ''}</span>${starsHtml(a.stars)}</div>
        <div class="row" style="gap:8px"><div class="atk-bar" style="flex:1"><span style="width:${a.destructionPercentage}%;background:${color}"></span></div><span style="font-size:12px;font-weight:600">${a.destructionPercentage}%</span></div>
    </div>`;
}

function rosterRow(m, targets, apm, enemy=false) {
    const atks = m.attacks || [];
    const total = atks.reduce((s, a) => s + a.stars, 0);
    const cells = Array.from({ length: apm }, (_, i) => attackCell(atks[i], targets, apm, m.townhallLevel)).join('');
    return `<div class="roster-row">
        <span class="pos">#${m.mapPosition}</span>
        <div class="row min-w-0"><img class="th-sm" src="${thImg(m.townhallLevel)}" alt="TH${m.townhallLevel}">
            <div class="min-w-0"><p class="li-title">${enemy?`<button type="button" class="player-link cw-player-name" data-enemy-profile="${esc(m.tag)}">${esc(m.name)}</button>`:esc(m.name)}</p><p class="li-sub">TH${m.townhallLevel}${m.bestOpponentAttack ? tr(" · conceded {0} star{1}", m.bestOpponentAttack.stars, m.bestOpponentAttack.stars === 1 ? '' : 's') : ''}</p></div></div>
        <div class="attacks" style="--apm:${apm}">${cells}</div>
        <div class="roster-total"><b>${total}</b><p class="li-sub">${tr("Stars")}</p></div>
    </div>`;
}

export function matchupRow(ours, theirs, odds=null) {
    const fit=(a,b)=>{if(!a||!b)return '';const f=targetDifficulty(a,b,odds);return `<p class="note"><span class="badge ${f.tone}">${esc(f.label)}</span> ${esc(f.odds||'Keine Prognosedaten')}</p>`;};

    const cell = (m, side) => m ? `<div class="row min-w-0" style="${side === 'r' ? 'flex-direction:row-reverse;text-align:right' : ''}">
        <img class="th-sm" src="${thImg(m.townhallLevel)}" alt="TH${m.townhallLevel}">
        <div class="min-w-0"><p class="li-title">${side==='r'?`<button type="button" class="player-link cw-player-name" data-enemy-profile="${esc(m.tag)}" data-own="${esc(ours?.tag||'')}">${esc(m.name)}</button>`:`<a class="player-link" href="#/members/${encodeURIComponent(m.tag.replace(/^#/,''))}">${esc(m.name)}</a>`}</p><p class="li-sub">TH${m.townhallLevel} · ${m.bestOpponentAttack ? `${m.bestOpponentAttack.destructionPercentage}%` : tr("not attacked")}</p></div></div>` : '<div></div>';
    return `<div class="roster-row roster-matchup" style="grid-template-columns:34px minmax(0,1fr) auto auto minmax(0,1fr)">
        <span class="pos">#${(ours || theirs).mapPosition}</span>
        ${`<div>${cell(ours,'l')}${fit(ours,theirs)}</div>`}
        <span title="${tr("Stars the opponent took on our base")}">${starsHtml(ours?.bestOpponentAttack?.stars ?? 0)}</span>
        <span title="${tr("Stars we took on their base")}">${starsHtml(theirs?.bestOpponentAttack?.stars ?? 0)}</span>
        ${`<div>${cell(theirs,'r')}${fit(theirs,ours)}</div>`}
    </div>`;
}

export function render(root, { id, current=false }) {
    const war = store.wars.find(w => w.id === id);
    if (!war) {
        root.innerHTML = `<a class="back-link" href="#/wars">${icons.back}${tr("Wars")}</a><h1 class="page-title">${tr("War not found")}</h1><p class="empty">${tr("This war isn't in the tracked history.")}</p>`;
        return;
    }
    const phase = warPhase(war);
    let odds=null;try{odds=memberOdds(war);}catch{}
    const apm = war.attacksPerMember || 2;
    const hasPlan = planApplies(war);
    const views = warLineupViews(war);
    if (state.lastWar !== id || state.lastCurrent !== current || !views.some(v=>v.value===state.side)) state.side = views[0].value;
    state.lastWar = id;
    state.lastCurrent=current;
    const ourMap = new Map(war.clan.members.map(m => [m.tag, m]));
    const theirMap = new Map(war.opponent.members.map(m => [m.tag, m]));

    const attacksOf = (list) => list.flatMap(m => m.attacks || []);
    const ourAtks = attacksOf(war.clan.members), theirAtks = attacksOf(war.opponent.members);
    const avg = (arr, k) => arr.length ? arr.reduce((s, a) => s + a[k], 0) / arr.length : null;
    const triples = (arr) => arr.filter(a => a.stars === 3).length;
    const left = (list) => list.reduce((s, m) => s + apm - (m.attacks || []).length, 0);
    const cleanup = war.opponent.members.filter(m => { const s = m.bestOpponentAttack?.stars ?? 0; return s > 0 && s < 3; }).length;
    const untouched = war.opponent.members.filter(m => !m.bestOpponentAttack).length;

    root.innerHTML = `
        ${current?'':war.kind === 'cwl'
            ? `<a class="back-link" href="#/cwl/${encodeURIComponent(war.season)}">${icons.back}${tr("CWL")}</a>`
            : `<a class="back-link" href="#/wars${phase==='ended'||phase==='unconfirmed'?'/history':''}">${icons.back}${tr("Wars")}</a>`}
        <div class="page-head">
            <div><h1 class="page-title">${current?tr("Current war"):tr("vs {0}", esc(war.opponent.name))}</h1>
            <p class="page-sub">${tr("Battle day {0} – {1}", fmtWhen(parseCoc(war.startTime)), fmtWhen(parseCoc(war.endTime)))} · ${war.kind === 'cwl' ? tr("CWL round {0}", war.round) : tr("Regular war")} · ${war.teamSize} v ${war.teamSize}</p></div>
            ${exportButtons()}
        </div>
        ${current?warNav('current'):''}
        <div class="stack cw-layout">
            ${warHero(war, { link: false, review: true })}
            ${current?taskCard(warTasks(war),{title:'War tasks',metric:'Open attacks',unit:'attacks',admin:store.session?.shared===true}):''}
            ${phase !== 'preparation' ? `<div class="kpis five">
                ${kpi(tr("Avg stars"), avg(ourAtks, 'stars')?.toFixed(2) ?? '—', tr("opponent {0}", avg(theirAtks, 'stars')?.toFixed(2) ?? '—'))}
                ${kpi(tr("Avg destruction"), ourAtks.length ? `${avg(ourAtks, 'destructionPercentage').toFixed(1)}%` : '—', tr("opponent {0}", theirAtks.length ? avg(theirAtks, 'destructionPercentage').toFixed(1) + '%' : '—'))}
                ${kpi(tr("Three-stars"), triples(ourAtks), tr("opponent {0}", triples(theirAtks)))}
                ${kpi(phase === 'ended' ? tr("Missed attacks") : tr("Attacks left"), left(war.clan.members), tr("opponent {0}", left(war.opponent.members)), phase === 'ended' && left(war.clan.members) ? 'down' : '')}
                ${kpi(tr("Bases to clean up"), cleanup, tr("{0} not attacked yet", untouched))}
            </div>` : ''}
            <section class="card" aria-labelledby="roster-h">
                <div class="card-head"><h2 class="card-title" id="roster-h">${tr("Line-up")}</h2></div>
                ${seg('side', tr("View"), views, state.side, { submenu: true })}
                ${hasPlan ? planCardHtml(war,{embedded:true}) : ''}
                <div data-roster-panel>
                <div class="controls" style="margin:12px 0">
                    ${chips('filter', tr("Filter members"), [{ value: 'all', label: tr("Everyone") }, { value: 'left', label: tr("Attacks left") }, { value: 'noTriple', label: tr("No three-star") }], state.filter)}
                    ${select('sort', tr("Sort"), [{ value: 'pos', label: tr("Map position") }, { value: 'stars', label: tr("Stars") }, { value: 'th', label: tr("Town Hall") }], state.sort, { hideLabel: true })}

                </div>
                <div id="rosterHead"></div>
                <div id="roster"></div>
                </div>
            </section>
        </div>`;

    const roster = mountPagedList(root.querySelector('#roster'), { className: 'roster', pageSize: 10, noun: 'bases', emptyHtml: ("<p class=\"empty\">" + tr("No members match this filter.") + "</p>") });
    const head = root.querySelector('#rosterHead');
    const draw = () => {
        const showPlan = state.side==='plan';
        const plan = root.querySelector('[data-plan-card]');
        if(plan) plan.hidden = !showPlan;
        root.querySelector('[data-roster-panel]').hidden = showPlan;
        if(showPlan) return;
        root.querySelector('[data-roster-panel] .controls').hidden=state.side==='matchup';
        if (state.side === 'matchup') {
            const n = war.teamSize;
            const byPos = (list) => new Map(list.map(m => [m.mapPosition, m]));
            const a = byPos(war.clan.members), b = byPos(war.opponent.members);
            const positions = Array.from({ length: n }, (_, i) => i + 1);
            head.innerHTML = `<div class="row roster-matchup-head" style="justify-content:space-between;font-size:12px;color:var(--muted);padding:0 12px 8px"><span>${tr("Our base · stars they took")}</span><span>${tr("Stars we took · their base")}</span></div>`;
            roster.setItems(positions.filter(p=>a.has(p)||b.has(p)).map(p => matchupRow(a.get(p), b.get(p),odds)));
            return;
        }
        head.innerHTML = '';
        const list = state.side === 'us' ? war.clan.members : war.opponent.members;
        const targets = state.side === 'us' ? theirMap : ourMap;
        const stars = (m) => (m.attacks || []).reduce((s, x) => s + x.stars, 0);
        const rows = list
            .filter(m => state.filter === 'all'
                || (state.filter === 'left' && (m.attacks || []).length < apm)
                || (state.filter === 'noTriple' && !(m.attacks || []).some(x => x.stars === 3)))
            .sort(state.sort === 'stars' ? (x, y) => stars(y) - stars(x) || x.mapPosition - y.mapPosition
                : state.sort === 'th' ? (x, y) => y.townhallLevel - x.townhallLevel || x.mapPosition - y.mapPosition
                : (x, y) => x.mapPosition - y.mapPosition);
        roster.setItems(rows.map(m => rosterRow(m, targets, apm,state.side==='them')));
    };
    bindToggle(root, 'side', v => { state.side = v; draw(); });
    bindToggle(root, 'filter', v => { state.filter = v; draw(); });
    bindSelect(root, 'sort', v => { state.sort = v; draw(); });
    draw();
    if(hasPlan)mountPlanCard(root, war,{readOnly:true});
    root.querySelector('#roster').addEventListener('click',event=>{
        const button=event.target.closest('[data-enemy-profile]');if(!button)return;
        const enemy=theirMap.get(button.dataset.enemyProfile),own=ourMap.get(button.dataset.own);
        if(enemy)openLiveOpponent(war,enemy.tag,own?targetDifficulty(own,enemy,odds):null,{matchupContext:"Spiegelvergleich"});
    });

    // Export: one row per attack for both sides.
    const rowsFor = (attackers, defenders, side) => attackers.flatMap(m => (m.attacks || []).map(a => {
        const d = defenders.get(a.defenderTag);
        return [side, m.mapPosition, m.name, m.townhallLevel, d?.mapPosition, d?.name, d?.townhallLevel, a.stars, a.destructionPercentage, a.order, a.duration];
    }));
    const header = [tr("Side"), tr("Pos"), tr("Attacker"), 'TH', tr("Target pos"), tr("Target"), tr("Target TH"), tr("Stars"), tr("Destruction %"), tr("Order"), tr("Duration (s)")];
    const body = () => [...rowsFor(war.clan.members, theirMap, war.clan.name), ...rowsFor(war.opponent.members, ourMap, war.opponent.name)].sort((a, b) => a[9] - b[9]);
    const title = tr("War vs {0}", war.opponent.name);
    bindExports(root, {
        xlsx: () => exportExcel(title, [
            { name: tr("Attacks"), header, body: body() },
            { name: tr("Summary"), header: ['', war.clan.name, war.opponent.name], body: [
                [tr("Stars"), war.clan.stars, war.opponent.stars],
                [tr("Destruction %"), war.clan.destructionPercentage, war.opponent.destructionPercentage],
                [tr("Attacks used"), war.clan.attacks || 0, war.opponent.attacks || 0]
            ] }
        ]),
        pdf: () => exportPdf(title, `${fmtDate(parseCoc(war.startTime))} · ${war.clan.stars}–${war.opponent.stars} · ${num(war.clan.destructionPercentage, 1)}% vs ${num(war.opponent.destructionPercentage, 1)}%`, [{ header, body: body() }])
    });

    fillPredictions(root, { detailed: store.session?.shared===true });
    document.title = tr("{0} · Clan Stats", title);
    return startCountdowns(root);
}
