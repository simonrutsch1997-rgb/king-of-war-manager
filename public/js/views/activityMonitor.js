import {STATUS_REVISION,statusGroup} from '../assessment-status.js';
import {playerIdentityHtml,playerProfileHref} from './playerCard.js';
import {uiText} from '../i18n.js';
import {rushRiskHtml,rushReason} from './rushRisk.js';
import {t as tr} from '../i18n.js';
import {statuses} from '../activity-data.js';
import {readManagementAssessment} from '../management-data.js';
import {donationMetrics,recommendationTones,recommendationLabels,recommendationPriority} from '../management-assessment.js';
export {donationMetrics};
import {addDays,daysBetween} from '../stats.js';
import {esc,num,fmtDate} from '../util.js';
import {select,bindSelect,tableData,kpiContent} from '../ui.js';
import {exportExcel,exportPdf} from '../export.js';
import {chart,clearChart,lineConfig,cssVar} from '../charts.js';
import {ruleDetailsHtml,ruleViolationEditorHtml,bindRuleViolationEditor} from './managementDetails.js';
import {activityPanelHtml} from '../member-activity.js';
import {isNewMember} from '../member-new.js';

const labels={games:uiText("Clanspiele"),raids:uiText("Raid-Teilnahme"),cw:uiText("Kriegsteilnahme"),missed:uiText("CW-Nichtangriffe / Plan"),missedCwl:'CWL-Nichtangriffe',stars:uiText("Ø Sterne"),donations:uiText("Spendenverhältnis")};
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
    const series=['active','review','violation','grace','unratedGroup'].map(key=>days.map(d=>{
        const h=byDate.get(d);if(!h?.rows?.length)return null;
        return h.rows.filter(r=>statusGroup(r.status)===key).length;
    }));
    return {days,series,revisions:days.map(d=>byDate.get(d)?.rulesRevision??null)};
}
export function renderActivityMonitor(body,s){
    const expanded=new Set();
    let assessment,monitor,rows=[],filter=s.monitorFilter||'all',selected=[],period=30;
    const alive=()=>body.isConnected, statusText=r=>tr(statuses[r.status][1]);
    const reason=r=>[...(r.reasons?.includes('checkLineup')?[uiText("Für den nächsten CW prüfen")]:[]),...(r.newIncident?[uiText("Neuer Vorfall nach Verwarnung")]:r.activeWarningCount===1?[uiText("Aktive Verwarnung")]:[]),...(r.limitReached?[uiText("Toleranz ausgeschöpft")]:[]),...(r.repeated?[uiText("Wiederholter Verstoß")]:[]),...(r.activeWarningCount>=2?[uiText("Zwei aktive Verwarnungen")]:[]),rushReason(r.rush),...(r.inactivity?.state==='flagged'?[fmt(r.days)+(" "+uiText("Tage ohne Aktivitätsnachweis"))]:[]),...(r.recruitment?.status==='reject'?[uiText("Aufnahmekriterien nicht erfüllt")]:[]),...r.assessments.filter(a=>a.status==='fail').map(a=>labels[a.rule]||a.rule),...(r.status==='grace'?[uiText("Schonfrist")]:[]),...(r.status==='unknown'?[uiText("Daten fehlen")]:[])].filter(Boolean).join(' · ')||'—';
    const chosen=()=>rows.filter(r=>filter==='all'||filter==='kick'&&['kickReview','recruitKick'].includes(r.recommendation)||filter==='inactive'&&r.inactivity?.state==='flagged'||statusGroup(r.status)===filter||filter==='attention'&&r.requiresAction||filter==='lineup'&&r.reasons?.includes('checkLineup')||filter.startsWith('rec:')&&r.recommendation===filter.slice(4)||filter.startsWith('rule:')&&r.assessments.some(a=>a.rule===filter.slice(5)&&a.status==='fail')||r.status===filter).sort((a,b)=>monitorPriority(b)-monitorPriority(a)||a.name.localeCompare(b.name));
    const filterTone=value=>value.startsWith('rec:')?recommendationTones[value.slice(4)]:value.startsWith('rule:')?'loss':({lineup:'warn',attention:'warn',inactive:'warn',unratedGroup:'draw'})[value]||statuses[value]?.[0];
    const options=[['all',uiText("Alle")],['attention',uiText("Handlungsbedarf")],['rec:recruitKick',uiText("Direkt entfernen")],['rec:kickReview',uiText("Kick prüfen")],['rec:warn',uiText("Verwarnen")],['rec:watch',uiText("Beobachten")],['inactive',uiText("Inaktivität")],['active',uiText("Regelkonform")],['review',uiText("Auffällig")],['violation',uiText("Kritisch")],['grace',uiText("Schonfrist")],['unratedGroup',uiText("Keine Bewertung")],['rec:absence',uiText("Abwesend")]];
    body.innerHTML='<p class="note">'+tr('Loading…')+'</p>';
    function draw(){
        if(!alive())return;
        if(body.querySelector('#monitorHistoryChart'))clearChart(body.querySelector('#monitorHistoryChart'));
        const comparable=(monitor?.history||[]).filter(h=>h.statusRevision===STATUS_REVISION);
        rows=assessment.build(monitor);period=assessment.doc.settings.periodDays;
        const count=fn=>rows.filter(fn).length;
        const rosterKnown=rows.length>0;
        const tile=(key,label,n,tone,sub='')=>`<button type="button" class="kpi member-status-button assessment-tile ${tone}" data-assessment-filter="${key}" aria-pressed="${filter===key}">${kpiContent(label,rosterKnown?n:'—',sub)}</button>`;
        const rules=Object.entries(assessment.doc.settings.rules).filter(([,v])=>v.enabled);
        body.innerHTML=`<section class="card summary-frame"><div class="card-head"><div><h2 class="card-title">${uiText("Mitgliederbewertung")}</h2><div class="assessment-context"><span class="note">Regeln: ${period} ${uiText("Tage · Aktivität: 7 Tage · Score:")} ${assessment.valueDoc?period:'—'} ${uiText("Tage")}</span>${assessment.errors.length?`<span class="badge warn">${uiText("Daten eingeschränkt")}</span><p class="note">${assessment.errors.map(e=>esc(tr(e))).join(' · ')}</p>`:''}</div></div></div>
        <div class="kpis member-status-summary assessment-kpis summary-frame-kpis">${tile('all',tr("Members"),rows.length,'')}${tile('active',uiText("Regelkonform"),count(r=>r.status==='active'),'win')}${tile('review',uiText("Auffällig"),count(r=>r.status==='review'),'warn')}${tile('violation',uiText("Kritisch"),count(r=>r.status==='violation'),'loss')}${tile('grace',uiText("Schonfrist"),count(r=>r.status==='grace'),'prep')}${tile('unratedGroup',uiText("Keine Bewertung"),count(r=>statusGroup(r.status)==='unratedGroup'),'draw')}</div>
        <div class="summary-frame-detail"><div class="card-head"><div><h3 class="card-title">${uiText("Handlungsbedarf")}</h3><p class="card-sub">${uiText("Gelb steht für einen Einsatzhinweis, einen einzelnen Verstoß, ausgeschöpfte Toleranz oder eine aktive Verwarnung. Rot steht für mehrere oder wiederholte Verstöße, überschrittene CWL-Toleranz, zwei aktive Verwarnungen oder einen neuen Vorfall nach Verwarnung.")}</p></div></div><div class="kpis matrix-kpis assessment-kpis summary-frame-kpis">${tile('rec:recruitKick',uiText("Direkt entfernen"),count(r=>r.recommendation==='recruitKick'),'loss')}${tile('rec:kickReview',uiText("Kick prüfen"),count(r=>r.recommendation==='kickReview'),'loss')}${tile('rec:warn',uiText("Verwarnen"),count(r=>r.recommendation==='warn'),'warn')}${tile('rec:watch',uiText("Beobachten"),count(r=>r.recommendation==='watch'),'warn')}</div><p class="note">${uiText("Keine automatische Sanktion. Aktivitätsnachweise fehlen oder sind unzureichend bei")} ${count(r=>r.inactivity?.state==='unknown')} ${uiText("Spielern.")}</p></div></section>
        <section class="card"><div class="card-head"><div><h2 class="card-title">${uiText("Spielerbewertung")}</h2><p class="card-sub">${uiText("Nach Handlungsbedarf sortiert")}</p></div>${select('assessmentFilter','Status',[...options,...rules.map(([k])=>k==='cw'?['lineup',uiText("Für den nächsten CW prüfen")]:['rule:'+k,labels[k]])].map(([value,label])=>({value,label,tone:filterTone(value)})),filter,{hideLabel:true})}</div><div id="assessmentList"></div></section>
        <section class="card"><h2 class="card-title">${uiText("Regelverstöße nach Kategorie")}</h2><p class="card-sub">${uiText("Gezählt werden alle verletzten Regeln, auch bei gelbem Rahmen. Mehrfachnennungen sind möglich.")}</p><div class="activity-rule-list">${rules.filter(([key])=>key!=='cw').map(([key])=>{const n=count(r=>r.assessments.some(a=>a.rule===key&&a.status==='fail'));return `<button type="button" class="activity-rule-row assessment-rule" data-assessment-filter="rule:${key}"><span>${labels[key]}</span><div class="atk-bar"><span style="width:${100*n/Math.max(1,rows.length)}%;background:var(--bad)"></span></div><b>${rosterKnown?n:'—'}</b></button>`;}).join('')||uiText("Keine Regeln aktiviert")}</div><p class="note">${uiText("Sanktionierte Planverstöße:")} ${rows.some(r=>r.penalizedPlanWars!=null)?count(r=>r.penalizedPlanWars>0):'—'} ${uiText("Spieler · Bestandteil der Nichtangriffsregel, keine zusätzliche Sanktion.")}</p></section>
        <section class="card"><h2 class="card-title">${uiText("Entwicklung der Regelkonformität")}</h2><p class="card-sub">${uiText("Tägliche Momentaufnahmen · damaliger Kader und damalige Regeln")}</p>${comparable.length?("<div class=\"chart-box\"><canvas id=\"monitorHistoryChart\" aria-label=\""+uiText("Historische Regelstatus")+"\"></canvas></div>"):("<p class=\"note\">"+uiText("Noch keine historischen Bewertungen verfügbar.")+"</p>")}<p class="note">${uiText("Fehlende Tage bleiben leer. Änderungen der Regelparameter können die Vergleichbarkeit beeinflussen.")}</p></section>`;
        const update=()=>{selected=chosen();const list=body.querySelector('#assessmentList');list.innerHTML=selected.map(playerHtml).join('')||("<p class=\"empty\">"+uiText("Keine Spieler in dieser Auswahl.")+"</p>");list.querySelectorAll('details[data-assessment-player]').forEach(d=>d.addEventListener('toggle',()=>{if(d.open)expanded.add(d.dataset.assessmentPlayer);else expanded.delete(d.dataset.assessmentPlayer);}));bindRuleViolationEditor(list,async()=>{assessment=await readManagementAssessment();monitor=assessment.monitor;draw();});};
        const setFilter=v=>{filter=s.monitorFilter=v;const control=body.querySelector('#assessmentFilter')||body.querySelector('[data-select="assessmentFilter"]');if(control)control.value=v;body.querySelectorAll('[data-assessment-filter][aria-pressed]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.assessmentFilter===v)));update();};
        bindSelect(body,'assessmentFilter',setFilter);
        body.querySelectorAll('[data-assessment-filter]').forEach(b=>b.addEventListener('click',()=>setFilter(filter===b.dataset.assessmentFilter?'all':b.dataset.assessmentFilter)));
        update();
        const canvas=body.querySelector('#monitorHistoryChart');if(canvas){const {days,series,revisions}=monitorHistorySeries(comparable);const names=[uiText("Regelkonform"),uiText("Auffällig"),uiText("Kritisch"),uiText("Schonfrist"),uiText("Keine Bewertung")],colors=['--good','--warn','--bad','--info','--muted'];const config=lineConfig(days,series[0],{label:names[0],color:cssVar(colors[0]),yMin:0});config.data.datasets=series.map((data,i)=>({...lineConfig(days,data,{label:names[i],color:cssVar(colors[i])}).data.datasets[0],fill:false,spanGaps:false,tension:0}));config.options.plugins.legend={display:true};config.options.plugins.tooltip.callbacks.afterTitle=items=>{const rev=revisions[items[0]?.dataIndex];return rev==null?'':(uiText("Regelrevision")+" ")+rev;};chart(canvas,config);}
    }
    function playerHtml(r){
        const newMember=isNewMember({date:r.joined,beforeTracking:r.beforeTracking});
        return `<details data-assessment-player="${esc(r.tag)}" ${expanded.has(r.tag)?'open':''} class="assessment-player activity-status-${r.status} ${['recruitKick','kickReview'].includes(r.recommendation)?'assessment-critical':''}"><summary>${playerIdentityHtml({name:r.name,tag:r.tag,th:r.th,inline:true,className:'assessment-identity',contentHtml:`<span class="assessment-player-name"><a class="player-link" href="${playerProfileHref(r.tag)}"><strong>${esc(r.name)}</strong></a>${newMember?(" <span class=\"badge prep\">"+uiText("Neu")+"</span>"):''}</span><small class="player-identity-meta">${Number.isInteger(r.th)&&r.th>0?'TH '+r.th+' · ':''}${esc(reason(r))}</small>`})}<span class="assessment-verdict">${badge(statuses[r.status][0],statusText(r))}${badge(recommendationTones[r.recommendation],recLabels[r.recommendation])}</span><span class="assessment-score"><small>${uiText("Score")}</small><strong>${fmt(r.value?.score,1)}${r.value?.provisional?' ~':''}</strong></span></summary><div class="assessment-detail stack">${rushRiskHtml(r.rush)}${ruleDetailsHtml(r,assessment.doc.settings)}${ruleViolationEditorHtml(r,assessment.doc.settings)}${activityPanelHtml({activity:r.inactivity,daysWithoutEvidence:r.days,lastEvidence:r.lastEvidence})}<p class="note">CW: ${fmt(r.cw)} · CWL: ${fmt(r.cwl)} · CW-Nichtangriffe: ${fmt(r.missedCw)} · CWL-Nichtangriffe: ${fmt(r.missedCwl)} ${uiText("· Sanktionierte Planverstöße:")} ${fmt(r.penalizedPlanWars)} · Score-Abdeckung: ${fmt(r.value?.coverage)}%</p></div></details>`;
    }
    (async()=>{try{assessment=await readManagementAssessment();monitor=assessment.monitor;draw();}catch{if(alive())body.innerHTML=("<p class=\"note\">"+uiText("Mitgliederbewertung konnte nicht geladen werden.")+"</p>");}})();
    const columns=[{key:'name',label:uiText("Spieler"),value:r=>r.name},{key:'status',label:uiText("Regelstatus"),value:statusText},{key:'recommendation',label:uiText("Empfehlung"),value:r=>recLabels[r.recommendation]},{key:'reason',label:uiText("Grund"),value:reason},{key:'score',label:uiText("Score"),value:r=>r.value?.score},{key:'defenseRisk',label:uiText("Defensivrisiko (0–100)"),value:r=>r.rush?.defense.score},{key:'cw',label:'CW',value:r=>r.cw},{key:'cwl',label:'CWL',value:r=>r.cwl},{key:'missedCw',label:'CW-Nichtangriffe',value:r=>r.missedCw},{key:'missedCwl',label:'CWL-Nichtangriffe',value:r=>r.missedCwl},{key:'plan',label:uiText("Planverstöße"),value:r=>r.penalizedPlanWars},{key:'days',label:uiText("Tage ohne Nachweis"),value:r=>r.days},{key:'stars',label:uiText("Ø Sterne"),value:r=>r.avgStars},{key:'raids',label:uiText("Raid-Teilnahme")+" (%)",value:r=>r.raidRate},{key:'games',label:uiText("Clanspiele"),value:r=>r.currentPoints},{key:'coverage',label:uiText("Score-Abdeckung"),value:r=>r.value?.coverage},{key:'rules',label:uiText("Regeldetails"),value:r=>r.assessments.map(a=>[labels[a.rule],a.status,a.value??'—',a.limit??'—'].join(' / ')).join('; ')}];
    const exported=()=>tableData(columns,selected);
    return {xlsx:()=>exportExcel(uiText("Mitgliederbewertung"),[{name:uiText("Bewertung"),...exported()}],{subtitle:period+(" "+uiText("Tage"))}),pdf:()=>exportPdf(uiText("Mitgliederbewertung"),period+(" "+uiText("Tage")),[exported()])};
}
