import {kpiContent} from '../ui.js';
import {uiText} from '../i18n.js';
import {esc,num} from '../util.js';
/** Current observation first; prior observation and provenance remain available without duplicating headings. */
export function comparisonTile({label,href,current,previous,delta,coverage,previousCoverage,unit='',digits=1,reverse=false,changed=false,partial=false,rate=null}){
    const signed=delta==null?'':(delta>0?'+':'')+num(delta,digits)+unit;
    const positive=delta!=null&&(reverse?delta<0:delta>0),negative=delta!=null&&(reverse?delta>0:delta<0);
    return `<a class="dashboard-comparison-tile" href="${esc(href)}" title="${esc(coverage+(" "+uiText("· Vorperiode:")+" ")+previousCoverage)}"><span class="kpi-label dashboard-comparison-label">${esc(label)}</span><div class="dashboard-comparison-pair"><div>${kpiContent(uiText("Aktuell"),current,"","",{valueClass:"dashboard-comparison-value",labelClass:"note"})}</div><div>${kpiContent(uiText("Vorher"),previous,"","",{valueClass:"dashboard-comparison-prior",labelClass:"note"})}</div></div><div class="dashboard-comparison-footer"><span class="badge ${positive?'win':negative?'loss':'draw'}">${changed?uiText("Geänderte Berechnung"):delta==null?uiText("Kein Vergleich"):signed+(partial?(" "+uiText("· Teildaten")):'')}</span></div>${rate==null?'':`<div class="overview-meter"><i style="width:${Math.max(0,Math.min(100,rate))}%"></i></div>`}<div class="dashboard-comparison-evidence"><span class="note dashboard-comparison-coverage">${uiText("Aktuell ·")} ${esc(coverage)}</span><span class="note dashboard-comparison-coverage">${uiText("Vorher ·")} ${esc(previousCoverage)}</span></div></a>`;
}

/** League is context, not a seventh numeric KPI. Keep both observations visible. */
export function comparisonLeague({current,previous,coverage,previousCoverage}){
    return `<a class="dashboard-comparison-league" href="#/cwl"><strong>${uiText("CWL-Liga")}</strong><div><span class="note">${uiText("Aktuell")}</span><strong>${current}</strong><small class="note">${esc(coverage)}</small></div><div><span class="note">${uiText("Vorher")}</span><strong>${previous}</strong><small class="note">${esc(previousCoverage)}</small></div></a>`;
}
