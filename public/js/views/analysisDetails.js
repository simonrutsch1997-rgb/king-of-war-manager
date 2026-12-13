import {uiText} from '../i18n.js';
import {esc} from '../util.js';

export function analysisDetailsHtml(name, metricsHtml) {
    const title = esc(name || '—') + ' · ' + uiText("Weitere Kennzahlen");
    return `<button type="button" class="analysis-toggle" aria-expanded="false">
        <span aria-hidden="true">▸</span> ${uiText("Weitere Kennzahlen")}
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

// The list replaces its children on paging, sorting and filtering.
export function bindAnalysisDetails(container) {
    let active = null;
    const observer = new ResizeObserver(() => {
        if (!active) return;
        if (!active.button.isConnected) close();
        else if (active.width !== active.list.clientWidth) place();
    });

    function place() {
        const {list, card, panel} = active;
        // Measure the natural rows without the previous full-width row breaking wrapping.
        panel.remove();
        active.width = list.clientWidth;
        const cards = [...list.children];
        const rowTop = card.offsetTop;
        const last = cards.findLast(item => item.offsetTop === rowTop);
        // Spanning empty auto-fit tracks would shrink a short page of player cards.
        if (list.classList.contains('report-player-list')) {
            const firstTop = cards[0].offsetTop;
            const columns = cards.filter(item => item.offsetTop === firstTop).length;
            panel.style.gridColumn = cards.length === 1 ? '1 / -1' : '1 / span ' + columns;
        }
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
        const {button} = active;
        close();
        button.focus({preventScroll:true});
    }

    container.addEventListener('keydown', event => {
        if (active && event.key === 'Escape') {
            event.preventDefault();
            dismiss();
        }
    });
    container.addEventListener('click', event => {
        if (active && event.target.closest('[data-close-analysis]')) return dismiss();
        const button = event.target.closest('.analysis-toggle');
        if (!button) return;
        if (active?.button === button) return dismiss();
        if (active) close();
        const card = button.closest('.player-card-stat');
        const panel = button.nextElementSibling.content.firstElementChild.cloneNode(true);
        panel.id = 'analysis-details-' + (++panelSequence);
        active = {button, card, panel, list:card.parentElement};
        button.setAttribute('aria-expanded', 'true');
        button.setAttribute('aria-controls', panel.id);
        place();
        observer.observe(active.list);
    });
}
