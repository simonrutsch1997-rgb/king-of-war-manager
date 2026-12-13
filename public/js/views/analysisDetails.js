import {uiText} from '../i18n.js';
import {esc} from '../util.js';

export function analysisMetrics(name, rows) {
    if (!rows.length) return '';
    return analysisDetailsHtml(name, '<div class="cw-report-data-grid">' +
        rows.map(([label,value]) => '<div class="cw-report-metric"><span class="note">'+esc(label)+'</span><strong>'+esc(value ?? '—')+'</strong></div>').join('')+'</div>');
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
        // Spanning empty auto-fit tracks would shrink a short page of player cards.
        if (list.matches('.report-player-list,.matrix-detail-grid,.war-clan-grid,.raid-participants,.player-stat-grid') && window.matchMedia('(min-width:481px)').matches) {
            const firstTop = cards[0].offsetTop;
            const columns = cards.filter(item => item.offsetTop === firstTop).length;
            panel.style.gridColumn = list.matches('.report-player-list') && cards.length === 1 ? '1 / -1' : '1 / span ' + columns;
        } else panel.style.gridColumn = '1 / -1';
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
