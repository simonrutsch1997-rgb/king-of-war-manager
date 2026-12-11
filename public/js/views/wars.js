import {confirmedWarSide} from '../combat-statistics.js';
import {attackUsageRows,averageAttackUsage} from '../attack-usage.js';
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
import { esc, num, parseCoc, fmtDate, assetUrl } from '../util.js';
import { seg, bindToggle, select, bindSelect, kpi, noDataMessage, mountPagedList, mountMultiSelect } from '../ui.js';
import { warHistory, record, warStarHistory } from '../stats.js';
import { warHero, warRow, fillPredictions, startCountdowns, predictionRecord, recordAccuracy } from './warParts.js';

const state = { result: 'all', members: [], match: 'any', period:'all' };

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

export function historyOverview(entries,usageRows=[]){
    const completed=entries.filter(e=>e.phase==='ended'&&e.result),r=record(completed);
    const known=usageRows.filter(r=>r.kind==='regular'&&completed.some(e=>e.id&&e.id===r.id||e.opponent?.tag===r.enemy?.tag&&Math.abs(+parseCoc(e.endTime)- +parseCoc(r.endTime))<3600000));
    const usage=averageAttackUsage(known);
    const destruction=completed.filter(e=>Number.isFinite(e.clanDest)&&e.clanDest>=0&&e.clanDest<=100);
    const scores=warStarHistory(completed);
    const detailed=completed.filter(e=>e.war&&confirmedWarSide(e.war,e.war.clan));
    const attacks=detailed.flatMap(e=>e.war.clan.members.flatMap(m=>m.attacks||[]));
    const groups=new Map();
    for(const e of completed){
        const date=parseCoc(e.endTime);if(!Number.isFinite(+date))continue;
        const key=date.toISOString().slice(0,7);if(!groups.has(key))groups.set(key,[]);groups.get(key).push(e);
    }
    const rows=[...groups].sort(([a],[b])=>a.localeCompare(b)).slice(-12);
    const match=(e,r)=>e.id&&e.id===r.id||e.opponent?.tag===r.enemy?.tag&&Math.abs(+parseCoc(e.endTime)- +parseCoc(r.endTime))<3600000;
    const rate=(v)=>v==null?'—':num(v*100,1)+'%';
    const bar=(label,value,cls)=>`<div class="cw-history-bar"><span>${label}</span><div class="atk-bar"><span class="${cls}" style="width:${value==null?0:value*100}%"></span></div><strong>${rate(value)}</strong></div>`;
    const tile=(label,value,sub)=>`<div class="scout-kpi"><span class="note">${label}</span><strong>${value}</strong><small class="note">${sub}</small></div>`;
    return `<section class="card"><h2 class="card-title">Kampfentwicklung</h2><p class="card-sub">Ausgewählter Zeitraum und Filter · reguläre Clankriege</p><div class="scout-kpis">${tile('Siegquote',r.total?rate(r.win/r.total):'—',r.win+' Siege · '+r.draw+' Remis · '+r.loss+' Niederlagen')}${tile('Angriffsquote',rate(usage.rate),usage.count+' / '+r.total+' Kriege mit bestätigter Angriffsanzahl')}${tile('Sternquote',rate(scores.length?scores.reduce((n,e)=>n+e.rate,0)/scores.length:null),scores.length+' Kriege mit bestätigtem Sternestand')}${tile('Ø Zerstörung',destruction.length?num(destruction.reduce((n,e)=>n+e.clanDest,0)/destruction.length,1)+'%':'—',destruction.length+' Kriege mit Daten')}${tile('Dreisternequote',rate(attacks.length?attacks.filter(a=>a.stars===3).length/attacks.length:null),attacks.length+' Angriffe in '+detailed.length+' vollständig erfassten Kriegen')}</div>
    <h3 class="card-title">Monatliche Leistungsentwicklung</h3>${rows.length?`<div class="cw-history-trends">${rows.map(([month,entries])=>{const r=record(entries),s=warStarHistory(entries),u=averageAttackUsage(known.filter(x=>entries.some(e=>match(e,x))));return `<article class="cw-history-month"><div class="row"><strong>${esc(month)}</strong><span class="note">${r.total} Kriege</span></div>${bar('Siegquote',r.win/r.total,'cw-trend-win')}${bar('Sternquote',s.length?s.reduce((n,e)=>n+e.rate,0)/s.length:null,'cw-trend-stars')}${bar('Angriffsquote',u.rate,'cw-trend-usage')}</article>`;}).join('')}</div>`:'<p class="note">Keine bestätigten Ergebnisse.</p>'}
    <p class="note">Letzte zwölf Monate der Auswahl · fehlende Daten werden nicht als 0 gewertet.</p><a class="player-link" href="#/wars/analysis/war-stats">Vertiefende Clankriegsstatistik und Export</a>
    </section>`;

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
            <p class="page-sub">${rec.total ? rec.total+' bestätigte Kriege insgesamt' : tr("No finished wars yet")}</p></div>
        </div>
        ${warNav(tab)}
        <div class="stack cw-layout">
            <div class="controls cw-history-period">${select('period','Zeitraum',[{value:'all',label:'Gesamter Zeitraum'},{value:'30',label:'Letzte 30 Tage'},{value:'90',label:'Letzte 90 Tage'},{value:'180',label:'Letzte 180 Tage'}],state.period)}</div>
            <div id="historyOverview"></div>
            ${store.session?.shared===true&&store.wars.some(w=>w.kind!=='cwl'&&w.state==='warEnded')?`<details class="card scout-more"><summary>Prognosegenauigkeit</summary><div id="trackRecord" aria-live="polite">${kpi(tr('Predictions'),'…',tr('Checking past wars…'))}</div></details>`:''}
            <section class="card" aria-labelledby="hist-h">
                <div class="card-head"><div><h2 class="card-title" id="hist-h">${tr("War history")}</h2>
                <p class="card-sub">${tr("Regular wars. Tracked wars open a full breakdown; older wars come from the war log. CWL is on the")} <a class="player-link" href="#/cwl">${tr("CWL tab")}</a>.</p></div></div>
                <div class="controls" style="margin-bottom:12px">
                    ${seg('result', tr("Filter by result"), [{ value: 'all', label: tr("All") }, { value: 'win', label: tr("Wins") }, { value: 'loss', label: tr("Losses") }, { value: 'draw', label: tr("Draws") }], state.result)}

                </div>
                <div class="controls" style="margin-bottom:12px">
                    <div id="memberFilter" style="flex:1;min-width:0"></div>
                    <div id="matchMode"></div>
                </div>
                <p class="note" id="warListCount"></p><div id="warList"></div>
            </section>
        </div>`;

    const warList = mountPagedList(root.querySelector('#warList'), { className: 'list', pageSize: 10, noun: 'wars', emptyHtml: ("<p class=\"empty\">" + tr("No wars match these filters.") + "</p>") });
    const draw = () => {

        const period=past.filter(e=>state.period==='all'||+parseCoc(e.endTime)>=Date.now()-Number(state.period)*86400000);

        const list = period
            .filter(e => state.result === 'all' || e.result === state.result)

            // Only tracked wars have line-ups, so a member filter shows tracked wars only.
            .filter(e => {
                if (!state.members.length) return true;
                const lineup = new Set((e.war?.clan.members || []).map(m => m.tag));
                return state.match === 'all' ? state.members.every(t => lineup.has(t)) : state.members.some(t => lineup.has(t));
            });
        root.querySelector('#historyOverview').innerHTML=historyOverview(list,attackUsageRows(store.wars,store.history?.warlog||[],store.clan.tag));
        root.querySelector('#warListCount').textContent=list.length+' Kriege in der Auswahl';
        warList.setItems(list.map(e=>warRow(e,{visual:true})));
    };

    bindSelect(root,'period',v=>{state.period=v;draw();});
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
