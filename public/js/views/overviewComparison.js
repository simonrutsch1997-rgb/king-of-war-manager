import {esc,num} from '../util.js';
/** Current observation first; prior observation and provenance remain available without duplicating headings. */
export function comparisonTile({label,href,current,previous,delta,coverage,previousCoverage,unit='',digits=1,reverse=false,changed=false,partial=false,rate=null}){
    const signed=delta==null?'':(delta>0?'+':'')+num(delta,digits)+unit;
    const positive=delta!=null&&(reverse?delta<0:delta>0),negative=delta!=null&&(reverse?delta>0:delta<0);
    return `<a class="dashboard-comparison-tile" href="${esc(href)}" title="${esc(coverage+' · Vorperiode: '+previousCoverage)}"><span class="dashboard-comparison-label">${esc(label)}</span><div class="dashboard-comparison-pair"><div><span class="note">Aktuell</span><strong class="dashboard-comparison-value">${current}</strong></div><div><span class="note">Vorher</span><strong class="dashboard-comparison-prior">${previous}</strong></div></div><div class="dashboard-comparison-footer"><span class="badge ${positive?'win':negative?'loss':'draw'}">${changed?'Geänderte Berechnung':delta==null?'Kein Vergleich':signed+(partial?' · Teildaten':'')}</span></div>${rate==null?'':`<div class="overview-meter"><i style="width:${Math.max(0,Math.min(100,rate))}%"></i></div>`}<div class="dashboard-comparison-evidence"><span class="note dashboard-comparison-coverage">Aktuell · ${esc(coverage)}</span><span class="note dashboard-comparison-coverage">Vorher · ${esc(previousCoverage)}</span></div></a>`;
}

/** League is context, not a seventh numeric KPI. Keep both observations visible. */
export function comparisonLeague({current,previous,coverage,previousCoverage}){
    return `<a class="dashboard-comparison-league" href="#/cwl"><strong>CWL-Liga</strong><div><span class="note">Aktuell</span><strong>${current}</strong><small class="note">${esc(coverage)}</small></div><div><span class="note">Vorher</span><strong>${previous}</strong><small class="note">${esc(previousCoverage)}</small></div></a>`;
}
