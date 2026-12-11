import {esc,num} from '../util.js';
const labels={unknown:'Nicht belastbar',normal:'Unauffällig',watch:'Beobachten',high:'Erhöht',severe:'Sehr hoch'};
const tones={unknown:'draw',normal:'win',watch:'warn',high:'warn',severe:'loss'};
const pct=n=>Number.isFinite(n)?num(n,0)+' %':'—';
export function rushReason(r){
    if(!r)return '';
    if(r.recruitReject&&r.defense.status==='severe')return 'Wiederholt extreme Up-Hits';
    if(r.recruitReject)return 'Offensivausbau unter Aufnahmegrenze';
    if(['high','severe','watch'].includes(r.defense.status))return 'Defensivrisiko: '+labels[r.defense.status];
    return '';
}
export function riskBadge(d){
    if(!d)return '';
    return `<span class="badge ${tones[d.status]}" title="${esc(d.n+' Kriege ('+(d.trackedWars??0)+' lokal · '+(d.archiveWars??0)+' Archiv) · '+d.extreme+' extreme Up-Hits (−3 RH oder mehr)') }">${esc(labels[d.status])}</span>`;
}
export function rushRiskHtml(r){
    if(!r)return '';
    const d=r.defense;
    return `<section class="profile-management-rules"><div class="card-head"><h3 class="card-title">Rush &amp; Verteidigung</h3>${riskBadge(d)}</div><div class="kpis"><div class="kpi"><span class="kpi-label">Offensivausbau</span><strong class="kpi-value">${pct(r.offense)}</strong><small>Vorheriges RH</small></div><div class="kpi"><span class="kpi-label">Defensivausbau</span><strong class="kpi-value">${pct(r.actual)}</strong><small>Dorf-JSON</small></div><div class="kpi"><span class="kpi-label">Defensivrisiko</span><strong class="kpi-value">${d.score==null?'—':d.score+'/100'}</strong><small>${d.n} Kriege · höher = riskanter</small></div></div><div class="profile-summary-rows"><div><span>3★ durch niedrigere RH</span><b>${d.triples} / ${d.lower}</b></div><div><span>Davon RH −2 oder tiefer</span><b>${d.hard}</b></div><div><span>Davon RH −3 oder tiefer</span><b>${d.extreme}</b></div></div><p class="note">Je Krieg die auffälligste belegte Verteidigung auf dem aktuellen Rathaus. ${d.trackedWars??0} lokal erfasste · ${d.archiveWars??0} archivierte Kriege (auch frühere Clans). Kein Nachweis von Gebäudeleveln. ${r.enabled?'Empfehlungen aktiv.':'Empfehlungen deaktiviert.'}</p></section>`;
}
