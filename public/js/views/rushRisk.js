import {uiText} from '../i18n.js';
import {esc,num} from '../util.js';
const labels={unknown:uiText("Nicht belastbar"),normal:uiText("Unauffällig"),watch:uiText("Beobachten"),high:uiText("Erhöht"),severe:uiText("Sehr hoch")};
const tones={unknown:'draw',normal:'win',watch:'warn',high:'warn',severe:'loss'};
const pct=n=>Number.isFinite(n)?num(n,0)+' %':'—';
export function rushReason(r){
    if(!r)return '';
    if(r.recruitReject&&r.defense.status==='severe')return uiText("Wiederholt extreme Up-Hits");
    if(r.recruitReject)return uiText("Offensivausbau unter Aufnahmegrenze");
    if(['high','severe','watch'].includes(r.defense.status))return 'Defensivrisiko: '+labels[r.defense.status];
    return '';
}
export function riskBadge(d){
    if(!d)return '';
    return `<span class="badge ${tones[d.status]}" title="${esc(d.n+(" "+uiText("Kriege ("))+(d.trackedWars??0)+' lokal · '+(d.archiveWars??0)+' Archiv) · '+d.extreme+(" "+uiText("extreme Up-Hits (−3 TH oder mehr)"))) }">${esc(labels[d.status])}</span>`;
}
export function rushRiskHtml(r){
    if(!r)return '';
    const d=r.defense;
    return `<section class="profile-management-rules"><div class="card-head"><h3 class="card-title">${uiText("Rush &amp; Verteidigung")}</h3>${riskBadge(d)}</div><div class="kpis"><div class="kpi"><span class="kpi-label">${uiText("Offensivausbau")}</span><strong class="kpi-value">${pct(r.offense)}</strong><small>${uiText("Vorheriges TH")}</small></div><div class="kpi"><span class="kpi-label">${uiText("Defensivausbau")}</span><strong class="kpi-value">${pct(r.actual)}</strong><small>${uiText("Dorf-JSON")}</small></div><div class="kpi"><span class="kpi-label">${uiText("Defensivrisiko")}</span><strong class="kpi-value">${d.score==null?'—':d.score+'/100'}</strong><small>${d.n} ${uiText("Kriege · höher = riskanter")}</small></div></div><div class="profile-summary-rows"><div><span>3★ durch niedrigere TH</span><b>${d.triples} / ${d.lower}</b></div><div><span>${uiText("Davon TH −2 oder tiefer")}</span><b>${d.hard}</b></div><div><span>${uiText("Davon TH −3 oder tiefer")}</span><b>${d.extreme}</b></div></div><p class="note">${uiText("Je Krieg die auffälligste belegte Verteidigung auf dem aktuellen TH.")} ${d.trackedWars??0} ${uiText("lokal erfasste ·")} ${d.archiveWars??0} ${uiText("archivierte Kriege (auch frühere Clans). Kein Nachweis von Gebäudeleveln.")} ${r.enabled?uiText("Empfehlungen aktiv."):uiText("Empfehlungen deaktiviert.")}</p></section>`;
}
