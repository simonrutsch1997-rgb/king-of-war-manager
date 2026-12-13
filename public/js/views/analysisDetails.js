import {uiText} from '../i18n.js';
import {esc} from '../util.js';

// Filter before formatting. Zero is evidence; unavailable values are not.
const missing=new Set(['','—','–','-',uiText('Nicht belegt'),uiText('Unklar'),uiText('Keine Daten'),uiText('Nicht verfügbar')]);
function usable(value){
    return typeof value==='number'?Number.isFinite(value):typeof value==='string'&&!missing.has(value.trim());
}
function metricGrid(items,name=null){
    if(!items.length)return '';
    const expand=name!==null&&items.length>=3;
    const html='<div class="cw-report-data-grid'+(expand?'':' analysis-inline')+'">'+items.join('')+'</div>';
    return expand?analysisDetailsHtml(name,html):html;
}
function metric(label,html){
    return '<div class="cw-report-metric"><span class="note">'+esc(label)+'</span><strong>'+html+'</strong></div>';
}
export function analysisMetrics(name,rows){
    const unique=new Map();
    for(const [label,value] of rows){
        if(usable(value)&&!unique.has(label))unique.set(label,metric(label,esc(value)));
    }
    return metricGrid([...unique.values()],name);
}
export function inlineMetrics(rows){
    return analysisMetrics(null,rows);
}
export function reportMetrics(name,columns,row){
    const items=new Map();
    for(const c of columns){
        const raw=c.value(row);
        if(!usable(raw)||items.has(c.key))continue;
        const html=c.render?c.render(row):esc(raw);
        if(usable(html))items.set(c.key,metric(c.label,html));
    }
    return metricGrid([...items.values()],name||'—');
}

export function analysisDetailsHtml(name, metricsHtml, label=uiText("Weitere Kennzahlen")) {
    const title = esc(name || '—') + ' · ' + esc(label);
    return `<button type="button" class="analysis-toggle" aria-expanded="false" aria-label="${esc(label)} · ${esc(name||'—')}">
        <span aria-hidden="true">▸</span> ${esc(label)}
    </button><template>
        <section class="analysis-details" aria-label="${title}">
            <div class="analysis-details-head">
                <h3 class="card-title">${title}</h3>
                <button type="button" class="btn" data-close-analysis>${uiText("Schließen")}</button>
            </div>
            ${metricsHtml}
        </section>
    </template>`;
}

let panelSequence = 0;

// Renderers may replace complete grids after a filter or an asynchronous update.
const grids = new WeakMap();
if (typeof document !== 'undefined') {
    document.addEventListener('click', event => {
        const button = event.target.closest('.analysis-toggle, [data-close-analysis]');
        if (!button) return;
        const list = button.closest('.analysis-details')?.parentElement ?? button.parentElement.parentElement;
        if (!grids.has(list)) grids.set(list, analysisGrid(list));
        grids.get(list).toggle(button);
    });
    document.addEventListener('keydown', event => {
        if (event.key !== 'Escape') return;
        for (let node = event.target; node; node = node.parentElement) {
            if (grids.get(node)?.dismiss()) {
                event.preventDefault();
                break;
            }
        }
    });
}

function analysisGrid(list) {
    let active = null;
    const observer = new ResizeObserver(() => {
        if (!active) return;
        if (!active.button.isConnected || !active.panel.isConnected) close();
        else if (list.clientWidth && active.width !== list.clientWidth) place();
    });

    function place() {
        const {card, panel} = active;
        // Measure the natural rows without the previous full-width row breaking wrapping.
        panel.remove();
        active.width = list.clientWidth;
        const cards = [...list.children];
        const rowTop = card.offsetTop;
        const last = cards.findLast(item => item.offsetTop === rowTop);
        last.after(panel);
    }

    function close() {
        observer.disconnect();
        active.button.setAttribute('aria-expanded', 'false');
        active.button.removeAttribute('aria-controls');
        active.panel.remove();
        active = null;
    }

    function dismiss() {
        if (!active) return false;
        const {button} = active;
        close();
        button.focus({preventScroll:true});
        return true;
    }

    function toggle(button) {
        if (button.hasAttribute('data-close-analysis') || active?.button === button) return dismiss();
        if (active) close();
        const card = button.parentElement;
        const panel = button.nextElementSibling.content.firstElementChild.cloneNode(true);
        panel.id = 'analysis-details-' + (++panelSequence);
        active = {button, card, panel, list};
        button.setAttribute('aria-expanded', 'true');
        button.setAttribute('aria-controls', panel.id);
        place();
        observer.observe(list);
    }
    return {toggle, dismiss};
}
