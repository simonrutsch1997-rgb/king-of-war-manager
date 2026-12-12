import {membershipStatus,membershipTone} from '../membership-status.js';
import {uiText,locale} from '../i18n.js';
import {viewState} from '../navigation-state.js';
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
import { seg, bindToggle, select, bindSelect, noDataMessage, mountPagedList, mountMultiSelect } from '../ui.js';
import { warHistory, record, warStarHistory } from '../stats.js';
import { warHero, warRow, fillPredictions, startCountdowns } from './warParts.js';



/** Current members plus anyone who appears in a tracked war line-up. */
function memberOptions() {
    const current = new Map(members().map(m => [m.tag, m]));
    const all = new Map();
    const choice=m=>{const membership=membershipStatus(m.tag,store.clan,store.dataAvailability?.clan);return {value:m.tag,label:m.name,sub:`TH ${m.townHallLevel??m.townhallLevel??'—'}`,tone:membershipTone(membership),status:uiText(membership)};};
    for (const m of current.values()) all.set(m.tag,choice(m));
    for (const w of store.wars.filter(x => x.kind !== 'cwl')) for (const m of w.clan.members || []) {
        if (!all.has(m.tag)) all.set(m.tag,choice(m));
    }
    const rank={win:0,draw:1,loss:2};
    return [...all.values()].sort((a,b)=>(rank[a.tone]-rank[b.tone])||a.label.localeCompare(b.label));
}

const trendSeries=[['win',uiText("Siegquote")],['stars',uiText("Sternquote")],['usage',uiText("Angriffsquote")]];
export function historyTrendChart(rows){
    if(!rows.length)return ("<p class=\"note\">"+uiText("Keine bestätigten Ergebnisse.")+"</p>");
    const monthIndex=key=>Number(key.slice(0,4))*12+Number(key.slice(5,7))-1;
    const end=monthIndex(rows.at(-1).month),start=Math.max(monthIndex(rows[0].month),end-11);
    const lookup=new Map(rows.map(r=>[monthIndex(r.month),r]));
    const months=Array.from({length:end-start+1},(_,i)=>({index:start+i,...lookup.get(start+i)}));
    const label=m=>new Intl.DateTimeFormat(locale,{month:'short',year:'2-digit',timeZone:'UTC'}).format(new Date(Date.UTC(Math.floor(m.index/12),m.index%12,1)));
    const width=Math.min(760,Math.max(520,months.length*60+80)),height=250,left=50,right=width-24,top=16,bottom=206;
    const x=i=>months.length===1?(left+right)/2:left+(right-left)*i/(months.length-1);
    const y=v=>bottom-(bottom-top)*v;
    const ticks=[0,.25,.5,.75,1].map(v=>`<line class="cw-trend-grid" x1="${left}" y1="${y(v)}" x2="${right}" y2="${y(v)}"/><text x="${left-9}" y="${y(v)+4}" text-anchor="end">${v*100}%</text>`).join('');
    const lines=trendSeries.map(([key,name])=>{
        let paths=[],path='',points='';
        months.forEach((m,i)=>{
            const v=m[key];
            if(!Number.isFinite(v)){if(path)paths.push(path);path='';return;}
            path+=(path?' L':'M')+`${x(i)} ${y(v)}`;
            points+=`<circle class="cw-trend-point" cx="${x(i)}" cy="${y(v)}" r="4"><title>${esc(label(m))} · ${name}: ${num(v*100,1)}% · ${m.count} ${uiText("Kriege")}</title></circle>`;
        });
        if(path)paths.push(path);
        return `<g class="cw-trend-${key}">${paths.map(d=>`<path class="cw-trend-line" d="${d}"/>`).join('')}${points}</g>`;
    }).join('');
    return `<div class="cw-trend-legend">${trendSeries.map(([key,name])=>`<span><i class="cw-trend-${key}"></i>${name}</span>`).join('')}</div><div class="cw-trend-plot"><svg class="cw-trend-chart" viewBox="0 0 ${width} ${height}" role="img" aria-label="${uiText("Monatliche Sieg-, Stern- und Angriffsquote auf einer Zeitachse von 0 bis 100 Prozent")}">${ticks}${lines}${months.map((m,i)=>`<text x="${x(i)}" y="228" text-anchor="middle">${esc(label(m))}</text>`).join('')}</svg></div><details class="cw-trend-details"><summary>${uiText("Monatswerte anzeigen")}</summary><div class="cw-trend-scroll"><table class="table"><thead><tr><th>${uiText("Monat")}</th><th>${uiText("Kriege")}</th>${trendSeries.map(([,name])=>`<th>${name}</th>`).join('')}</tr></thead><tbody>${months.map(m=>`<tr><td>${esc(label(m))}</td><td>${m.count??0}</td>${trendSeries.map(([key])=>`<td>${Number.isFinite(m[key])?num(m[key]*100,1)+'%':'—'}</td>`).join('')}</tr>`).join('')}</tbody></table></div></details>`;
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
    const tile=(label,value,sub)=>`<div class="scout-kpi"><span class="note">${label}</span><strong>${value}</strong><small class="note">${sub}</small></div>`;
    return `<section class="card"><h2 class="card-title">${uiText("Kampfentwicklung")}</h2><p class="card-sub">${uiText("Ausgewählter Zeitraum und Filter · reguläre Clankriege")}</p><div class="scout-kpis">${tile(uiText("Siegquote"),r.total?rate(r.win/r.total):'—',r.win+(" "+uiText("Siege ·")+" ")+r.draw+' Remis · '+r.loss+(" "+uiText("Niederlagen")))}${tile(uiText("Angriffsquote"),rate(usage.rate),usage.count+' / '+r.total+(" "+uiText("Kriege mit bestätigter Angriffsanzahl")))}${tile(uiText("Sternquote"),rate(scores.length?scores.reduce((n,e)=>n+e.rate,0)/scores.length:null),scores.length+(" "+uiText("Kriege mit bestätigtem Sternestand")))}${tile(uiText("Ø Zerstörung"),destruction.length?num(destruction.reduce((n,e)=>n+e.clanDest,0)/destruction.length,1)+'%':'—',destruction.length+(" "+uiText("Kriege mit Daten")))}${tile(uiText("Dreisternequote"),rate(attacks.length?attacks.filter(a=>a.stars===3).length/attacks.length:null),attacks.length+(" "+uiText("Angriffe in")+" ")+detailed.length+(" "+uiText("vollständig erfassten Kriegen")))}</div>
    <h3 class="card-title">${uiText("Monatliche Leistungsentwicklung")}</h3>${historyTrendChart(rows.map(([month,entries])=>{const r=record(entries),s=warStarHistory(entries),u=averageAttackUsage(known.filter(x=>entries.some(e=>match(e,x))));return {month,count:r.total,win:r.win/r.total,stars:s.length?s.reduce((n,e)=>n+e.rate,0)/s.length:null,usage:u.rate};}))}
    <p class="note">${uiText("Letzte zwölf Monate der Auswahl · fehlende Daten werden nicht als 0 gewertet.")}</p><a class="player-link" href="#/wars/analysis/war-stats">${uiText("Vertiefende Clankriegsstatistik und Export")}</a>
    </section>`;

}
export function render(root, {tab = 'current'} = {}) {
    const state=viewState('war-history',()=>({result:'all',members:[],match:'any',period:'all'}));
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
            ? (planned.length?warHero(planned[0].war,{overview:true,link:false})+planCardHtml(planned[0].war):`<p class="card empty">${tr('No active regular war with a plan.')}</p>`)
            : (active.length?active.map(e=>taskCard(warTasks(e.war),{title:'War tasks',metric:'Open attacks',unit:'attacks',admin:store.session?.shared===true,link:planApplies(e.war)?'#/wars/plan':null,label:'War plan'})+(planApplies(e.war)&&e.phase==='preparation'?'<a class="btn btn-primary" href="#/wars/plan">'+tr('War plan')+'</a>':'')+warHero(e.war,{title:tr('Current war'),overview:true,roundDashboard:true})).join(''):`<p class="card empty">${tr('No active regular war.')}</p>`)}</div>`;
        if(tab==='plan'&&planned.length) mountPlanCard(root,planned[0].war);
        fillPredictions(root);
        return startCountdowns(root);
    }

    root.innerHTML = `
        <div class="page-head">
            <div><h1 class="page-title">${tr("Wars")}</h1>
            <p class="page-sub">${rec.total ? rec.total+(" "+uiText("bestätigte Kriege insgesamt")) : tr("No finished wars yet")}</p></div>
            <div class="controls cw-history-period">${select('period',uiText("Zeitraum"),[{value:'all',label:uiText("Gesamter Zeitraum")},{value:'30',label:uiText("Letzte 30 Tage")},{value:'90',label:tr('{0} days',90)},{value:'180',label:tr('{0} days',180)}],state.period)}</div>
        </div>
        ${warNav(tab)}
        <div class="stack cw-layout">

            <div id="historyOverview"></div>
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

    const warList = mountPagedList(root.querySelector('#warList'), { className: 'list', pageSize: 10, noun: 'wars', remember:state, emptyHtml: ("<p class=\"empty\">" + tr("No wars match these filters.") + "</p>") });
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
        root.querySelector('#warListCount').textContent=list.length+(" "+uiText("Kriege in der Auswahl"));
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
    const stop = startCountdowns(root);
    return () => { stop(); picker.destroy(); };
}
