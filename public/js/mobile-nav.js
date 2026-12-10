import {t as tr} from './i18n.js';
import {esc} from './util.js';

export function navigationLink(n, section, extra='') {
    return `<a href="#/${esc(n.path)}" ${n.path === section ? 'aria-current="page"' : ''}${extra}>${n.icon}<span>${esc(n.label)}</span></a>`;
}

// Four frequent destinations and a disclosure for the remaining destinations on phones.
// The full navigation bar is still available on wider tablets.
export function bottomNavHtml(items, section) {
    const extra = items.slice(4);
    return items.map((n,i) => navigationLink(n, section, i >= 4 ? ' class="nav-secondary"' : '')).join('') +
        `<button type="button" class="nav-more" id="navMore" aria-expanded="false" aria-controls="navMorePanel" ${extra.some(n => n.path === section) ? 'data-active="true"' : ''}>
            <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="5" cy="12" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="19" cy="12" r="2"/></svg><span>${tr("More")}</span></button>
        <div class="nav-more-panel" id="navMorePanel" hidden>${extra.map(n => navigationLink(n, section)).join('')}</div>`;
}

export function renderBottomNav(bottom, items, section) {
    bottom.innerHTML = bottomNavHtml(items, section);
    const btn = bottom.querySelector('#navMore'), panel = bottom.querySelector('#navMorePanel');
    const setOpen = (open, restoreFocus = false) => {
        panel.hidden = !open; btn.setAttribute('aria-expanded', String(open));
        if (open) panel.querySelector('a')?.focus({preventScroll:true});
        else if (restoreFocus) btn.focus({preventScroll:true});
    };
    btn.addEventListener('click', () => setOpen(panel.hidden));
    // Keep focus on the disclosure if the user taps the currently selected route.
    panel.addEventListener('click', e => { if (e.target.closest('a')) setOpen(false, true); });
    bottom.onkeydown = e => { if (e.key === 'Escape' && !panel.hidden) { e.preventDefault(); setOpen(false, true); } };
    bottom.onfocusout = e => { if (e.relatedTarget && !bottom.contains(e.relatedTarget)) setOpen(false); };
    bottom.onclick = e => { if (e.target.closest('a')) setOpen(false); };
}
