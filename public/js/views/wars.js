import {render as renderWar} from './war.js';
import {warTasks} from '../operational.js';
import {taskCard} from './operational.js';
import {warNav} from './war-nav.js';
import {planCardHtml,mountPlanCard} from './warPlanCard.js';
import {planApplies} from '../warPlan.js';
import { t as tr } from "../i18n.js";
/**
 * Wars: the current regular war (with prediction) and the regular war history.
 * CWL wars live on the CWL tab only.
 */
import { store, members } from '../store.js';
import { esc } from '../util.js';
import { seg, bindToggle, kpi, noDataMessage, mountPagedList, mountMultiSelect } from '../ui.js';
import { warHistory, record } from '../stats.js';
import { warHero, warRow, fillPredictions, startCountdowns, predictionRecord, recordAccuracy } from './warParts.js';

const state = { result: 'all', members: [], match: 'any' };

/** Current members plus anyone who appears in a tracked war line-up. */
function memberOptions() {
    const current = new Map(members().map(m => [m.tag, m]));
    const all = new Map();
    for (const m of current.values()) all.set(m.tag, { value: m.tag, label: m.name, sub: `TH${m.townHallLevel}` });
    for (const w of store.wars.filter(x => x.kind !== 'cwl')) for (const m of w.clan.members || []) {
        if (!all.has(m.tag)) all.set(m.tag, { value: m.tag, label: m.name, sub: `TH${m.townhallLevel} · former` });
    }
    return [...all.values()].sort((a, b) => a.label.localeCompare(b.label));
}

export function render(root, {tab = 'current'} = {}) {
    if (!store.clan) { root.innerHTML = `<h1 class="sr-only">${tr("Wars")}</h1>${noDataMessage()}`; return; }
    const history = warHistory().filter(e => e.kind !== 'cwl');
    const active = history.filter(e => e.phase === 'preparation' || e.phase === 'inWar');
    const past = history.filter(e => !active.includes(e));
    const rec = record(past);

    if(tab==='current'&&active[0]?.war)return renderWar(root,{id:active[0].war.id,current:true});
    if (tab !== 'history') {
        const planned=active.filter(e=>planApplies(e.war));
        root.innerHTML=`<div class="page-head"><h1 class="page-title">${tr(tab==='plan'?'Edit war plan':'Current war')}</h1></div>
            ${warNav(tab)}<div class="stack cw-layout">${tab==='plan'
            ? (planned.length?planCardHtml(planned[0].war):`<p class="card empty">${tr('No active regular war with a plan.')}</p>`)
            : (active.length?active.map(e=>taskCard(warTasks(e.war),{title:'War tasks',metric:'Open attacks',unit:'attacks',admin:store.session?.shared===true,link:planApplies(e.war)?'#/wars/plan':null,label:'War plan'})+(planApplies(e.war)&&e.phase==='preparation'?'<a class="btn btn-primary" href="#/wars/plan">'+tr('War plan')+'</a>':'')+warHero(e.war,{title:tr('Current war')})).join(''):`<p class="card empty">${tr('No active regular war.')}</p>`)}</div>`;
        if(tab==='plan'&&planned.length) mountPlanCard(root,planned[0].war);
        fillPredictions(root);
        return startCountdowns(root);
    }

    root.innerHTML = `
        <div class="page-head">
            <div><h1 class="page-title">${tr("Wars")}</h1>
            <p class="page-sub">${rec.total ? tr("{0} wins, {1} losses, {2} draws in {3} recorded wars", rec.win, rec.loss, rec.draw, rec.total) : tr("No finished wars yet")}</p></div>
        </div>
        ${warNav(tab)}
        <div class="stack cw-layout">
            <div class="kpis five-md">
                ${kpi(tr("Win rate"), rec.total ? `${Math.round(rec.winRate * 100)}%` : '—', tr("{0} wars", rec.total))}
                ${kpi(tr("Wins"), rec.win)}
                ${kpi(tr("Losses"), rec.loss)}
                ${kpi(tr("Draws"), rec.draw)}
                ${store.session?.shared===true && store.wars.some(w => w.kind !== 'cwl' && w.state === 'warEnded')
                    ? `<div id="trackRecord" aria-live="polite">${kpi(tr("Predictions"), '…', tr("Checking past wars…"))}</div>` : ''}
            </div>
            <section class="card" aria-labelledby="hist-h">
                <div class="card-head"><div><h2 class="card-title" id="hist-h">${tr("War history")}</h2>
                <p class="card-sub">${tr("Regular wars. Tracked wars open a full breakdown; older wars come from the war log. CWL is on the")} <a class="player-link" href="#/cwl">${tr("CWL tab")}</a>.</p></div></div>
                <div class="controls" style="margin-bottom:12px">
                    ${seg('result', tr("Filter by result"), [{ value: 'all', label: tr("All") }, { value: 'win', label: tr("Wins") }, { value: 'loss', label: tr("Losses") }, { value: 'draw', label: tr("Draws") }], state.result)}

                </div>
                <div class="controls" style="margin-bottom:12px">
                    <div id="memberFilter" style="flex:1;min-width:240px"></div>
                    <div id="matchMode"></div>
                </div>
                <div id="warList"></div>
            </section>
        </div>`;

    const warList = mountPagedList(root.querySelector('#warList'), { className: 'list', pageSize: 10, noun: 'wars', emptyHtml: ("<p class=\"empty\">" + tr("No wars match these filters.") + "</p>") });
    const draw = () => {

        const list = past
            .filter(e => state.result === 'all' || e.result === state.result)

            // Only tracked wars have line-ups, so a member filter shows tracked wars only.
            .filter(e => {
                if (!state.members.length) return true;
                const lineup = new Set((e.war?.clan.members || []).map(m => m.tag));
                return state.match === 'all' ? state.members.every(t => lineup.has(t)) : state.members.some(t => lineup.has(t));
            });
        warList.setItems(list.map(warRow));
    };

    bindToggle(root, 'result', v => { state.result = v; draw(); });
    // "Any of / All of" only matters once two or more members are picked.
    const drawMatch = () => {
        const el = root.querySelector('#matchMode');
        el.innerHTML = state.members.length > 1 ? seg('match', tr("Match wars with"), [{ value: 'any', label: tr("Any of them") }, { value: 'all', label: tr("All of them") }], state.match) : '';
        bindToggle(el, 'match', v => { state.match = v; draw(); });
    };
    const picker = mountMultiSelect(root.querySelector('#memberFilter'), {
        label: tr("Filter by members in the war"), placeholder: tr("Filter by member in war…"),
        options: memberOptions(), selected: state.members,
        onChange: (tags) => { state.members = tags; drawMatch(); draw(); }
    });
    drawMatch();
    draw();

    fillPredictions(root);
    fillTrackRecord(root.querySelector('#trackRecord'));
    const stop = startCountdowns(root);
    return () => { stop(); picker.destroy(); };
}

/** Small tile: how often the pre-war prediction called the result, linking to the full report. */
function fillTrackRecord(box) {
    if (!box) return;
    predictionRecord(store.wars.filter(w => w.kind !== 'cwl'), { cancelled: () => !box.isConnected }).then(rows => {
        if (!rows || !box.isConnected) return;
        const { n, hits } = recordAccuracy(rows);
        const link = ("<a class=\"player-link\" href=\"#/wars/analysis/predictions\">" + tr("Track record") + "</a>");
        box.innerHTML = n
            ? kpi(tr("Predictions right"), `${hits}/${n}`, `last ${n} war${n === 1 ? '' : 's'} · ${link}`)
            : kpi(tr("Predictions right"), '—', link);
    });
}
