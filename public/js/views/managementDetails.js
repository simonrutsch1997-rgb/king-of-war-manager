import {loadWarPlans} from '../store.js';
import {uiText,locale} from '../i18n.js';
import {t as tr} from '../i18n.js';
import {esc,num,fmtDate,parseCoc} from '../util.js';
const labels={games:'Clan Games',raids:uiText("Raid-Teilnahme"),cw:'CW + CWL participation',missed:'Wars with missed attacks',missedCwl:uiText("Verpasste CWL-Angriffe"),stars:'Avg stars',donations:uiText("Spendenverhältnis")};
const participationLabels={early:uiText("Noch nicht fällig"),excused:uiText("Entschuldigt"),noWars:uiText("Keine Gelegenheit")};
const status={review:['warn',uiText("Einsatz prüfen")],na:['draw',uiText("Noch nicht relevant")],pass:['win','Rule met'],fail:['loss','Rule not met'],unknown:['draw','Insufficient data'],grace:['prep','Grace period']};
function value(rule,n){return Number.isFinite(n)?num(n,rule==='stars'?2:['raids','donations'].includes(rule)?1:0)+(['raids','donations'].includes(rule)?'%':''):'—';}
export function ruleDetailsHtml(row,settings){
    const rules=[...(row.assessments||[])].sort((a,b)=>Number(b.status==='fail')-Number(a.status==='fail'));
    return `<div class="management-rule-list"><div class="management-rule-row management-rule-header"><span>${tr('Clan rules')}</span><span>${tr('Actual value')}</span><span>${tr('Target value')}</span><span>${tr('Status')}</span></div>${rules.map(a=>{
        const [tone,label]=status[a.status]||status.unknown;
        const goal=a.rule==='cw'&&['grace','na','unknown'].includes(a.status)?null:a.limit??settings.rules[a.rule]?.value;
        const comparator=['missed','missedCwl'].includes(a.rule)?'≤':'≥';
        return `<div class="management-rule-row ${a.status==='fail'?'management-rule-failed':''}"><strong>${esc(tr(labels[a.rule]||a.rule))}</strong><span>${a.rule==='donations'&&a.status==='pass'&&a.received===0?uiText("Keine erhalten"):value(a.rule,a.value)}${a.rule==='raids'&&row.assessedRaidUsage?.available?' · '+row.assessedRaidUsage.used+'/'+row.assessedRaidUsage.available:''}</span><span>${goal==null?'—':comparator+' '+value(a.rule,goal)}</span><span class="badge ${tone}">${a.waived?uiText("Aufgehoben"):participationLabels[a.reason]||tr(label)}</span></div>`;
    }).join('')||'<p class="note">'+tr('Rules not enabled')+'</p>'}</div>${row.planFidelity?`<div class="cw-rules-field"><strong>Plantreue · ${num(row.planFidelity.correct/row.planFidelity.total*100,1)}%</strong><p class="note">${row.planFidelity.correct} / ${row.planFidelity.total} ${uiText("bestätigte verpflichtende Angriffe regelkonform ·")} ${row.planFidelity.violations} ${uiText("Verstöße. Freie Angriffe zählen nicht. Kein zusätzlicher Bewertungsscore.")}</p></div>`:''}${rules.filter(a=>a.rule==='donations'&&Number.isInteger(a.expectedDays)).map(a=>`<p class="note">Spendenregel: ${a.days} / ${a.expectedDays} gemessene Tage${a.resetDays?' · '+a.resetDays+(" "+uiText("Saisonreset-Intervalle ausgelassen")):''}${a.missingDays?' · '+a.missingDays+(" "+uiText("Datenlücken")):''}</p>`).join('')}${rules.some(a=>['missed','missedCwl'].includes(a.rule)&&a.status==='fail')&&(row.missedWars||[]).length?`<div class="management-missed"><h4>${tr('Missed war attacks')}</h4>${row.missedWars.map(w=>`<div class="management-missed-row"><span>${esc(fmtDate(/^\d{8}T/.test(w.endTime)?parseCoc(w.endTime):new Date(w.endTime)))} · ${w.kind==='cwl'?'CWL':'CW'}</span>${w.id?`<a href="#/wars/${encodeURIComponent(w.id)}">${esc(w.opponent||'—')}</a>`:esc(w.opponent||'—')}<b class="down">${(w.missing?tr('{0} missed',w.missing):'')}${w.planPenalty?(" "+uiText("· Bewerteter Planverstoß")):''}</b></div>`).join('')}</div>`:''}`;
}
export function noteMeta(n){
    const t=new Date(n.created_at),stamp=Number.isFinite(+t)?new Intl.DateTimeFormat(locale,{dateStyle:'medium',timeStyle:'short'}).format(t):uiText("Zeit unbekannt");
    return esc(stamp)+' · '+esc(n.author_name||n.author_tag||uiText("Autor unbekannt"));
}
export function managementNotesHtml(row,known){
    if(!known)return '<p class="note">'+tr('Monitoring unavailable')+'</p>';
    const notes=row.notes||[];
    const labels={warning:'Warning',note:'Internal note',absence:'Absence'};
    return `<details class="management-notes"><summary>${tr('Internal monitoring notes')} · ${notes.length}</summary>${notes.map(n=>`<div class="monitor-note"><div class="row-wrap"><span class="badge ${n.kind==='warning'?'warn':'draw'}">${tr(labels[n.kind])}</span><span class="note">${noteMeta(n)}</span></div><p>${esc(n.text)}</p>${n.kind==='absence'?'<p class="note">'+esc(n.start_date)+' – '+esc(n.end_date)+'</p>':''}</div>`).join('')||'<p class="note">'+tr('No entries')+'</p>'}</details>`;
}

/** Same administration UI in the member list and the individual profile. */
export function ruleViolationEditorHtml(row,settings){
 const events=(row.ruleEvents||[]).filter(e=>settings.rules[e.rule]?.enabled);
 return '<section class="rule-violation-editor" data-violation-management><h3 class="card-title">'+uiText("Regelverstöße verwalten")+'</h3><p class="note">'+uiText("Aufhebungen ändern keine tatsächlichen Statistiken.")+'</p><div class="rule-event-list">'+(events.map(e=>'<div class="rule-event-row"><div class="rule-event-main"><strong>'+esc(tr(labels[e.rule]||e.rule))+'</strong><small class="note">'+esc(e.label||e.event_key)+'</small>'+(e.waived&&e.override?.reason?'<small class="note">'+uiText('Grund')+': '+esc(e.override.reason)+'</small>':'')+'</div><span class="badge '+(e.waived?'draw':'loss')+'">'+uiText(e.waived?'Aufgehoben':'Gewertet')+'</span><button type="button" class="btn" data-rule-event="'+esc(e.event_key)+'" data-rule-tag="'+esc(row.tag)+'" data-rule="'+esc(e.rule)+'" data-waived="'+e.waived+'">'+uiText(e.waived?'Wiederherstellen':'Aufheben')+'</button>'+(!e.waived?'<input class="input rule-event-reason" data-rule-reason maxlength="1000" aria-label="'+esc(uiText('Grund'))+'" placeholder="'+esc(uiText('Grund oder Notiz…'))+'">':'')+'</div>').join('')||'<p class="note">'+uiText("Keine Regelverstöße")+'</p>')+'</div><p class="note" role="status" data-rule-action-status></p></section>';
}
export function bindRuleViolationEditor(root,refresh){
 if(!root)return;
 root.querySelectorAll('[data-rule-event]').forEach(b=>{b.onclick=async()=>{
  b.disabled=true;const status=b.closest('[data-violation-management]')?.querySelector('[data-rule-action-status]');
  try{const response=await fetch('api/activity-monitor',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json','X-Requested-With':'fetch'},body:JSON.stringify({action:b.dataset.waived==='true'?'restore-violation':'waive-violation',tag:b.dataset.ruleTag,rule:b.dataset.rule,event_key:b.dataset.ruleEvent,reason:b.closest('.rule-event-row')?.querySelector('[data-rule-reason]')?.value?.trim()||''})});if(!response.ok)throw Error();if(b.dataset.rule==='missedCwl')await loadWarPlans();await refresh();}
  catch{if(status)status.textContent=uiText("Änderung konnte nicht gespeichert werden.");b.disabled=false;}
 };});
}
