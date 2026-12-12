import {esc} from '../util.js';

/** Shared event summary: date/phase, four inset KPIs and an optional
 * event-specific progress/detail region. Keep the raid spacing as reference. */
export function eventSummaryHeading({period,updated='',phase,tone=''}){
    return `<div class="raid-week-heading"><div><h2 class="card-title">${esc(period)}</h2>${updated?`<span class="note">${esc(updated)}</span>`:''}</div><span class="badge ${tone}">${esc(phase)}</span></div>`;
}
export function eventOverviewCard({period,updated,phase,tone,metrics,detailHtml='',className=''}){
    return `<section class="card raid-week-overview${className?' '+className:''}">${eventSummaryHeading({period,updated,phase,tone})}<div class="raid-week-kpis">${metrics}</div>${detailHtml?`<div class="raid-week-participation">${detailHtml}</div>`:''}</section>`;
}
