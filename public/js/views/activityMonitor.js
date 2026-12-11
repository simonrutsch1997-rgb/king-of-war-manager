import {rushRiskHtml,rushReason} from './rushRisk.js';
import {t as tr} from '../i18n.js';
import {statuses} from '../activity-data.js';
import {readManagementAssessment} from '../management-data.js';
import {donationMetrics,recommendationTones,recommendationLabels,recommendationPriority} from '../management-assessment.js';
export {donationMetrics};
import {addDays,daysBetween} from '../stats.js';
import {esc,num,thImg,fmtDate} from '../util.js';
import {select,bindSelect,tableData} from '../ui.js';
import {exportExcel,exportPdf} from '../export.js';
import {chart,clearChart,lineConfig,cssVar} from '../charts.js';
import {ruleDetailsHtml} from './managementDetails.js';
import {activityPanelHtml} from '../member-activity.js';
import {isNewMember} from '../member-new.js';

const labels={games:'Clanspiele',raids:'Raid-Teilnahme',raidAttacks:'Raid-Angriffsquote',cw:'Kriegsteilnahme',missed:'CW-Nichtangriffe / Plan',missedCwl:'CWL-Nichtangriffe',stars:'Ø Sterne',donations:'Spendenverhältnis'};
const recLabels=Object.fromEntries(Object.entries(recommendationLabels).map(([k,v])=>[k,tr(v)]));
const fmt=(n,d=0)=>Number.isFinite(n)?num(n,d):'—';
const badge=(tone,label)=>`<span class="badge ${tone}">${esc(label)}</span>`;
export function monitorPriority(r){
    return (recommendationPriority[r.recommendation]??0)*1000;
}
export function monitorHistorySeries(history){
    if(!history?.length)return {days:[],series:[]};
    const sorted=[...history].sort((a,b)=>a.date.localeCompare(b.date)), byDate=new Map(sorted.map(h=>[h.date,h]));
    const days=Array.from({length:Math.min(90,daysBetween(sorted[0].date,sorted.at(-1).date)+1)},(_,i)=>addDays(sorted.at(-1).date,i-Math.min(90,daysBetween(sorted[0].date,sorted.at(-1).date)+1)+1));
    const series=['active','review','violation','unknown'].map(key=>days.map(d=>{
        const h=byDate.get(d);if(!h?.rows?.length)return null;
        return h.rows.filter(r=>key==='unknown'?['unknown','unrated','grace'].includes(r.status):r.status===key).length;
    }));
    return {days,series,revisions:days.map(d=>byDate.get(d)?.rulesRevision??null)};
}
export function renderActivityMonitor(body,s){
    let assessment,monitor,rows=[],filter=s.monitorFilter||'all',selected=[],period=30;
    const alive=()=>body.isConnected, statusText=r=>tr(r.status==='active'?'Rules met':statuses[r.status][1]);
    const reason=r=>[...(r.activeWarningCount>=2?['Zwei aktive Verwarnungen']:[]),rushReason(r.rush),...(r.inactivity?.state==='flagged'?[fmt(r.days)+' Tage ohne Aktivitätsnachweis']:[]),...(r.recruitment?.status==='reject'?['Aufnahmekriterien nicht erfüllt']:[]),...r.assessments.filter(a=>a.status==='fail').map(a=>labels[a.rule]||a.rule),...(r.status==='grace'?['Schonfrist']:[]),...(r.status==='unknown'?['Daten fehlen']:[])].filter(Boolean).join(' · ')||'—';
    const chosen=()=>rows.filter(r=>filter==='all'||filter==='kick'&&['kickReview','recruitKick'].includes(r.recommendation)||filter==='inactive'&&r.inactivity?.state==='flagged'||filter==='unratedGroup'&&['unknown','grace','unrated'].includes(r.status)||filter==='attention'&&r.requiresAction||filter.startsWith('rec:')&&r.recommendation===filter.slice(4)||filter.startsWith('rule:')&&r.assessments.some(a=>a.rule===filter.slice(5)&&a.status==='fail')||r.status===filter).sort((a,b)=>monitorPriority(b)-monitorPriority(a)||a.name.localeCompare(b.name));
    const options=[['all','Alle'],['attention','Handlungsbedarf'],['rec:recruitKick','Direkt entfernen'],['rec:kickReview','Kick prüfen'],['rec:warn','Verwarnen'],['rec:watch','Beobachten'],['inactive','Inaktivität'],['active','Regelkonform'],['review','Auffällig'],['violation','Regelverstöße'],['unratedGroup','Keine Bewertung'],['rec:absence','Abwesend']];
    body.innerHTML='<p class="note">'+tr('Loading…')+'</p>';
    function draw(){
        if(!alive())return;
        if(body.querySelector('#monitorHistoryChart'))clearChart(body.querySelector('#monitorHistoryChart'));
        rows=assessment.build(monitor);period=assessment.doc.settings.periodDays;
        const count=fn=>rows.filter(fn).length;
        const rosterKnown=rows.length>0;
        const tile=(key,label,n,tone,sub='')=>`<button type="button" class="kpi member-status-button assessment-tile ${tone}" data-assessment-filter="${key}" aria-pressed="${filter===key}"><span class="kpi-label">${label}</span><strong class="kpi-value">${rosterKnown?n:'—'}</strong><small class="note">${sub}</small></button>`;
        const rules=Object.entries(assessment.doc.settings.rules).filter(([,v])=>v.enabled);
        body.innerHTML=`<div class="assessment-context"><span class="note">Regeln: ${period} Tage · Aktivität: 7 Tage · Score: ${assessment.valueDoc?.settings.periodDays??'—'} Tage</span>${assessment.errors.length?`<span class="badge warn">Daten eingeschränkt</span><p class="note">${assessment.errors.map(e=>esc(tr(e))).join(' · ')}</p>`:''}</div>
        <div class="kpis matrix-kpis assessment-kpis">${tile('active','Regelkonform',count(r=>r.status==='active'),'win')}${tile('review','Auffällig',count(r=>r.status==='review'),'warn')}${tile('violation','Regelverstöße',count(r=>r.status==='violation'),'loss')}${tile('unratedGroup','Keine Bewertung',count(r=>['unknown','grace','unrated'].includes(r.status)),'draw','Schonfrist / fehlende Daten')}</div>
        <section class="card"><div class="card-head"><div><h2 class="card-title">Handlungsbedarf</h2><p class="card-sub">Empfehlungen und Aktivität unabhängig vom Regelstatus</p></div></div><div class="kpis matrix-kpis assessment-kpis">${tile('rec:recruitKick','Direkt entfernen',count(r=>r.recommendation==='recruitKick'),'loss')}${tile('rec:kickReview','Kick prüfen',count(r=>r.recommendation==='kickReview'),'loss')}${tile('rec:warn','Verwarnen',count(r=>r.recommendation==='warn'),'warn')}${tile('rec:watch','Beobachten',count(r=>r.recommendation==='watch'),'warn')}</div><p class="note">Keine automatische Sanktion. Aktivitätsnachweise fehlen oder sind unzureichend bei ${count(r=>r.inactivity?.state==='unknown')} Spielern.</p></section>
        <section class="card"><div class="card-head"><div><h2 class="card-title">Spielerbewertung</h2><p class="card-sub">Nach Handlungsbedarf sortiert</p></div>${select('assessmentFilter','Status',[...options,...rules.map(([k])=>['rule:'+k,labels[k]])].map(([value,label])=>({value,label})),filter,{hideLabel:true})}</div><div id="assessmentList"></div></section>
        <section class="card"><h2 class="card-title">Regelverstöße nach Kategorie</h2><p class="card-sub">Spieler je aktivierter Regel · Mehrfachnennungen möglich</p><div class="activity-rule-list">${rules.map(([key])=>{const n=count(r=>r.assessments.some(a=>a.rule===key&&a.status==='fail'));return `<button type="button" class="activity-rule-row assessment-rule" data-assessment-filter="rule:${key}"><span>${labels[key]}</span><div class="atk-bar"><span style="width:${100*n/Math.max(1,rows.length)}%;background:var(--bad)"></span></div><b>${rosterKnown?n:'—'}</b></button>`;}).join('')||'Keine Regeln aktiviert'}</div><p class="note">Sanktionierte Planverstöße: ${rows.some(r=>r.penalizedPlanWars!=null)?count(r=>r.penalizedPlanWars>0):'—'} Spieler · Bestandteil der Nichtangriffsregel, keine zusätzliche Sanktion.</p></section>
        <section class="card"><h2 class="card-title">Entwicklung der Regelkonformität</h2><p class="card-sub">Tägliche Momentaufnahmen · damaliger Kader und damalige Regeln</p>${monitor?.history?.length?'<div class="chart-box"><canvas id="monitorHistoryChart" aria-label="Historische Regelstatus"></canvas></div>':'<p class="note">Noch keine historischen Bewertungen verfügbar.</p>'}<p class="note">Fehlende Tage bleiben leer. Änderungen der Regelparameter können die Vergleichbarkeit beeinflussen.</p></section>`;
        const update=()=>{selected=chosen();body.querySelector('#assessmentList').innerHTML=selected.map(playerHtml).join('')||'<p class="empty">Keine Spieler in dieser Auswahl.</p>';};
        const setFilter=v=>{filter=s.monitorFilter=v;const control=body.querySelector('#assessmentFilter')||body.querySelector('[data-select="assessmentFilter"]');if(control)control.value=v;body.querySelectorAll('[data-assessment-filter][aria-pressed]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.assessmentFilter===v)));update();};
        bindSelect(body,'assessmentFilter',setFilter);
        body.querySelectorAll('[data-assessment-filter]').forEach(b=>b.addEventListener('click',()=>setFilter(filter===b.dataset.assessmentFilter?'all':b.dataset.assessmentFilter)));
        update();
        const canvas=body.querySelector('#monitorHistoryChart');if(canvas){const {days,series,revisions}=monitorHistorySeries(monitor.history);const names=['Regelkonform','Auffällig','Regelverstöße','Keine Bewertung'],colors=['--good','--warn','--bad','--muted'];const config=lineConfig(days,series[0],{label:names[0],color:cssVar(colors[0]),yMin:0});config.data.datasets=series.map((data,i)=>({...lineConfig(days,data,{label:names[i],color:cssVar(colors[i])}).data.datasets[0],fill:false,spanGaps:false,tension:0}));config.options.plugins.legend={display:true};config.options.plugins.tooltip.callbacks.afterTitle=items=>{const rev=revisions[items[0]?.dataIndex];return rev==null?'':'Regelrevision '+rev;};chart(canvas,config);}
    }
    function playerHtml(r){
        const newMember=isNewMember({date:r.joined,beforeTracking:r.beforeTracking});
        return `<details class="assessment-player activity-status-${r.status} ${['recruitKick','kickReview'].includes(r.recommendation)?'assessment-critical':''}"><summary><span class="assessment-identity"><img src="${thImg(r.th)}" alt="RH ${r.th}"><span><a class="player-link" href="#/members/${encodeURIComponent(r.tag.slice(1))}"><strong>${esc(r.name)}</strong></a>${newMember?' <span class="badge prep">Neu</span>':''}<small>${esc(reason(r))}</small></span></span><span class="assessment-verdict">${badge(statuses[r.status][0],statusText(r))}${badge(recommendationTones[r.recommendation],recLabels[r.recommendation])}</span><span class="assessment-score"><small>Score</small><strong>${fmt(r.value?.score,1)}${r.value?.provisional?' ~':''}</strong></span></summary><div class="assessment-detail stack">${rushRiskHtml(r.rush)}${ruleDetailsHtml(r,assessment.doc.settings)}${activityPanelHtml({activity:r.inactivity,daysWithoutEvidence:r.days,lastEvidence:r.lastEvidence})}<p class="note">CW: ${fmt(r.cw)} · CWL: ${fmt(r.cwl)} · CW-Nichtangriffe: ${fmt(r.missedCw)} · CWL-Nichtangriffe: ${fmt(r.missedCwl)} · Sanktionierte Planverstöße: ${fmt(r.penalizedPlanWars)} · Score-Abdeckung: ${fmt(r.value?.coverage)}%</p></div></details>`;
    }
    (async()=>{try{assessment=await readManagementAssessment();monitor=assessment.monitor;draw();}catch{if(alive())body.innerHTML='<p class="note">Mitgliederbewertung konnte nicht geladen werden.</p>';}})();
    const columns=[{key:'name',label:'Spieler',value:r=>r.name},{key:'status',label:'Regelstatus',value:statusText},{key:'recommendation',label:'Empfehlung',value:r=>recLabels[r.recommendation]},{key:'reason',label:'Grund',value:reason},{key:'score',label:'Score',value:r=>r.value?.score},{key:'defenseRisk',label:'Defensivrisiko (0–100)',value:r=>r.rush?.defense.score},{key:'cw',label:'CW',value:r=>r.cw},{key:'cwl',label:'CWL',value:r=>r.cwl},{key:'missedCw',label:'CW-Nichtangriffe',value:r=>r.missedCw},{key:'missedCwl',label:'CWL-Nichtangriffe',value:r=>r.missedCwl},{key:'plan',label:'Planverstöße',value:r=>r.penalizedPlanWars},{key:'days',label:'Tage ohne Nachweis',value:r=>r.days},{key:'stars',label:'Ø Sterne',value:r=>r.avgStars},{key:'raids',label:'Raid-Quote',value:r=>r.raidRate},{key:'games',label:'Clanspiele',value:r=>r.currentPoints},{key:'coverage',label:'Score-Abdeckung',value:r=>r.value?.coverage},{key:'rules',label:'Regeldetails',value:r=>r.assessments.map(a=>[labels[a.rule],a.status,a.value??'—',a.limit??'—'].join(' / ')).join('; ')}];
    const exported=()=>tableData(columns,selected);
    return {xlsx:()=>exportExcel('Mitgliederbewertung',[{name:'Bewertung',...exported()}],{subtitle:period+' Tage'}),pdf:()=>exportPdf('Mitgliederbewertung',period+' Tage',[exported()])};
}
