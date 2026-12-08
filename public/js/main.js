import { t as tr, language, setLanguage, applyStaticTranslations } from "./i18n.js";
/**
 * App shell: navigation, routing, theme and data freshness.
 * Routes are hash-based (#/wars/war_2026...) so the static site needs no server routing.
 */
import { store, loadAll, loadSession, collectError, canManageBlacklist, loadBlacklist, openAlerts, markAlertHandled } from './store.js';
import { icons, timeAgo, prefs, esc, assetUrl, safeDecode } from './util.js';
import { destroyCharts } from './charts.js';
import * as overview from './views/overview.js';
import * as members from './views/members.js';
import * as player from './views/player.js';
import * as wars from './views/wars.js';
import * as war from './views/war.js';
import * as cwl from './views/cwl.js';
import * as raids from './views/raids.js';
import * as games from './views/games.js';
import * as reports from './views/reports.js';
import * as account from './views/account.js';
import * as blacklist from './views/blacklist.js';
import * as activity from './views/activity.js';

const NAV = [
    { path: '', label: tr("Overview"), icon: icons.overview },
    { path: 'members', label: tr("Members"), icon: icons.members },
    { path: 'wars', label: 'CW', icon: icons.wars },
    { path: 'cwl', label: tr("CWL"), icon: icons.cwl },
    { path: 'raids', label: tr("Raids"), icon: icons.raids },
    { path: 'games', label: tr("Games"), icon: icons.games },
    { path: 'activity', label: tr("Management"), icon: icons.activity },
    { path: 'reports', label: tr("Reports"), icon: icons.reports }
];

function route() {
    const parts = location.hash.replace(/^#\/?/, '').split('/').filter(Boolean).map(safeDecode);
    const [section = '', a, b] = parts;
    switch (section) {
        case 'members': return a ? { view: player, section, params: { tag: `#${a}` } } : { view: members, section };
        // CWL war pages belong to the CWL tab in the navigation.
        case 'wars': return a ? { view: war, section: a.startsWith('cwl_') ? 'cwl' : section, params: { id: a } } : { view: wars, section };
        case 'cwl': return { view: cwl, section, params: { season: a, tab: b } };
        case 'raids': return { view: raids, section, params: { start: a } };
        case 'games': return { view: games, section, params: { season: a } };
        case 'activity': return { view: activity, section };
        case 'reports': return { view: reports, section, params: { id: a, arg: b } };
        case 'account': return { view: account, section, params: { mode: a, arg: b } };
        // Leaders' tool, filed under Members in the navigation.
        case 'blacklist': return { view: blacklist, section: 'members' };
        default: return { view: overview, section: '' };
    }
}

function renderNav(section) {
    if (!store.session) { document.querySelector('.siderail').innerHTML=''; document.querySelector('.bottomnav').innerHTML=''; return; }
    // Desktop: the side rail; phones: the bottom bar. Same links, icon over label.
    const links = NAV.map(n => `<a href="#/${n.path}" ${n.path === section ? 'aria-current="page"' : ''}>${n.icon}<span>${n.label}</span></a>`).join('');
    document.querySelector('.siderail').innerHTML = links;
    document.querySelector('.bottomnav').innerHTML = links;
}

let cleanup = null;
let lastSection = null;

function render({ keepScroll = false } = {}) {
    const { view, section, params } = route();
    // Signing in brings you back to the page you were on.
    if (section !== 'account') store.returnTo = location.hash || '#/';
    const main = document.getElementById('main');
    cleanup?.();
    cleanup = null;
    destroyCharts();
    document.documentElement.classList.toggle('shared-signed-out', !store.session);
    renderNav(section);
    if (!store.session) { cleanup=account.render(main)||null; return; }
    cleanup = view.render(main, params || {}) || null;
    if (!keepScroll) window.scrollTo(0, 0);
    // Move focus to the new page heading only on real navigation, not first load.
    if (lastSection !== null && !keepScroll) main.querySelector('h1')?.focus({ preventScroll: true });
    lastSection = section;
}

function renderHeader() {
    renderAccount();
    const c = store.clan;
    if (c) {
        document.getElementById('clanName').textContent = c.name;
        document.getElementById('clanSub').textContent = tr("{0} · Level {1} · {2} members", c.tag, c.clanLevel, (c.memberList || []).length);
        const badge = document.getElementById('clanBadge');
        badge.src = assetUrl(c.badgeUrls?.small);
        badge.alt = '';
    }
    else { document.getElementById('clanName').textContent=tr("King of War Manager"); document.getElementById('clanSub').textContent=''; document.getElementById('clanBadge').removeAttribute('src'); }
    updateFreshness();
}

function updateFreshness() {
    const text = document.getElementById('freshness');
    const dot = document.getElementById('freshDot');
    const btn = document.getElementById('reloadBtn');
    const last = store.status?.lastSuccess;
    const err = collectError();
    const collecting = store.status?.lastCollect && !store.status.lastCollect.finishedAt;
    dot.className = 'dot';
    if (collecting && !last) {
        text.textContent = tr("Collecting first data…");
        dot.classList.add('stale');
    } else if (err && !last) {
        text.textContent = tr("Update failed");
        dot.classList.add('error');
    } else if (!last) {
        text.textContent = tr("Waiting for first update");
        dot.classList.add('stale');
    } else {
        text.textContent = tr("Updated {0}", timeAgo(last));
        if (Date.now() - Date.parse(last) > 2 * 3600000) dot.classList.add('stale');
    }
    btn.title = err ? tr("Last update failed: {0}", err) : tr("Reload the latest data (collected hourly)");
    btn.setAttribute('aria-label', tr("{0}. Reload data", text.textContent));
}

async function reload() {
    const btn = document.getElementById('reloadBtn');
    btn.disabled = true;
    try {
        await loadAll();
        await loadBlacklist();
        renderHeader();
        render({ keepScroll: true });
    } finally {
        btn.disabled = false;
    }
}

function currentTheme() {
    return document.documentElement.dataset.theme
        || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
}

/** Header account control: "Sign in", or the user's name + role with a menu to sign out. */
function renderAccount() {
    const el = document.getElementById('account');
    const s = store.session;
    if (!s) { el.innerHTML=''; return; }
    const role = tr("Administrator");
    // A fresh wrapper per render, so listeners never pile up on #account.
    el.innerHTML = `<div class="account-wrap">
        <button type="button" class="btn account-btn" id="accountBtn" aria-expanded="false" aria-controls="accountMenu"
            aria-label="Account: ${esc(s.name)}, ${esc(role)}">
            ${icons.user}<span class="account-label"><span class="account-name">${esc(s.name)}</span><span class="account-role">${esc(role)}</span></span>
        </button>
        <div class="account-menu" id="accountMenu" hidden>
            <p class="account-who"><b>${esc(s.name)}</b><span>${esc(role)}</span></p>
            <a href="#/account" class="account-item">${tr("Your account")}</a>
            <button type="button" class="account-item" id="signOutMenu">${tr("Sign out")}</button>
        </div></div>`;
    const wrap = el.firstElementChild;
    const btn = el.querySelector('#accountBtn');
    const menu = el.querySelector('#accountMenu');
    const setOpen = (open, focusBtn = false) => {
        menu.hidden = !open;
        btn.setAttribute('aria-expanded', String(open));
        if (open) menu.querySelector('.account-item').focus();
        else if (focusBtn) btn.focus();
    };
    btn.addEventListener('click', () => setOpen(menu.hidden));
    menu.addEventListener('click', (e) => { if (e.target.closest('a')) setOpen(false); });
    wrap.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !menu.hidden) { e.preventDefault(); setOpen(false, true); } });
    wrap.addEventListener('focusout', (e) => { if (e.relatedTarget && !wrap.contains(e.relatedTarget)) setOpen(false); });
    el.querySelector('#signOutMenu').addEventListener('click', async (e) => {
        e.currentTarget.disabled = true;
        await account.signOut();
    });
}

/**
 * The alerts bell (Leaders and Co-Leaders only): a count of blacklisted players
 * seen in the clan that nobody has marked handled, and a menu listing them.
 */
function renderAlerts() {
    const el = document.getElementById('alerts');
    if (!canManageBlacklist()) { el.innerHTML = ''; return; }
    const open = openAlerts();
    const prev = document.getElementById('alertsMenu');
    const wasOpen = !!prev && !prev.hidden;
    const label = open.length ? tr("{0} alert{1}: blacklisted player{2} in the clan", open.length, open.length === 1 ? '' : 's', open.length === 1 ? '' : 's') : tr("No alerts");
    el.innerHTML = `<div class="alerts-wrap">
        <button type="button" class="icon-btn alerts-btn${open.length ? ' has-alerts' : ''}" id="alertsBtn" aria-expanded="false" aria-controls="alertsMenu" aria-label="${esc(label)}" title="${esc(label)}">
            ${icons.bell}${open.length ? `<span class="alerts-count" aria-hidden="true">${open.length > 9 ? '9+' : open.length}</span>` : ''}
        </button>
        <div class="account-menu alerts-menu" id="alertsMenu" hidden>
            <p class="alerts-head"><b>${tr("Alerts")}</b><a href="#/blacklist">${tr("Blacklist")}</a></p>
            ${open.length ? open.map(a => blacklist.alertHtml(a, { compact: true })).join('') : ("<p class=\"alerts-empty\">" + tr("No blacklisted players have joined.") + "</p>")}
        </div></div>`;
    const wrap = el.firstElementChild, btn = el.querySelector('#alertsBtn'), menu = el.querySelector('#alertsMenu');
    const setOpen = (o, focusBtn = false) => {
        menu.hidden = !o;
        btn.setAttribute('aria-expanded', String(o));
        if (o) menu.querySelector('a, button')?.focus();
        else if (focusBtn) btn.focus();
    };
    if (wasOpen) { menu.hidden = false; btn.setAttribute('aria-expanded', 'true'); }
    btn.addEventListener('click', () => setOpen(menu.hidden));
    menu.addEventListener('click', async (e) => {
        if (e.target.closest('a')) { setOpen(false); return; }
        const h = e.target.closest('[data-handle]');
        if (!h) return;
        h.disabled = true;
        try { await markAlertHandled(h.dataset.handle); }
        catch (err) { h.disabled = false; h.textContent = tr("Retry"); h.title = err.message; }
    });
    wrap.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !menu.hidden) { e.preventDefault(); setOpen(false, true); } });
    wrap.addEventListener('focusout', (e) => { if (e.relatedTarget && !wrap.contains(e.relatedTarget)) setOpen(false); });
}

function renderThemeButton() {
    const btn = document.getElementById('themeBtn');
    const dark = currentTheme() === 'dark';
    btn.innerHTML = dark ? icons.sun : icons.moon;
    btn.setAttribute('aria-label', dark ? tr("Switch to light mode") : tr("Switch to dark mode"));
}

let bootstrapChecks = 0;

async function boot() {
    applyStaticTranslations();
    const langBtn = document.getElementById('languageBtn');
    langBtn.textContent = language.toUpperCase();
    const switchLabel = language === 'de' ? 'Switch to English' : 'Auf Deutsch wechseln';
    langBtn.title = switchLabel;
    langBtn.setAttribute('aria-label', switchLabel);
    langBtn.addEventListener('click', () => {
        if (location.hash.startsWith('#/wars/') && !confirm(tr('Switch language and reload? Unsaved war plan changes will be lost.'))) return;
        if (setLanguage(language === 'de' ? 'en' : 'de')) location.reload();
        else alert(tr('Language preference could not be saved.'));
    });
    document.getElementById('reloadIcon').innerHTML = icons.reload;
    document.getElementById('reloadBtn').addEventListener('click', reload);
    document.getElementById('themeBtn').addEventListener('click', () => {
        const next = currentTheme() === 'dark' ? 'light' : 'dark';
        document.documentElement.dataset.theme = next;
        prefs.set('theme', next);
        renderThemeButton();
        if(store.loaded)render({ keepScroll: true });
    });
    renderThemeButton();
    document.documentElement.classList.add('shared-signed-out');
    renderNav(route().section);
    document.addEventListener('click', (e) => {
        const alerts = document.getElementById('alertsMenu');
        if (alerts && !alerts.hidden && !e.target.closest('#alerts')) {
            alerts.hidden = true;
            document.getElementById('alertsBtn')?.setAttribute('aria-expanded', 'false');
        }
        const menu = document.getElementById('accountMenu');
        if (menu && !menu.hidden && !e.target.closest('#account')) {
            menu.hidden = true;
            document.getElementById('accountBtn')?.setAttribute('aria-expanded', 'false');
        }
    });
    window.addEventListener('blacklist-change', renderAlerts);
    window.addEventListener('session-change', (e) => {
        renderAccount();
        renderAlerts();
        loadBlacklist();
        if (e.detail?.rerender) render({ keepScroll: true });
    });
    document.getElementById('main').innerHTML = '<div class="kpis"><div class="skeleton"></div><div class="skeleton"></div><div class="skeleton"></div><div class="skeleton"></div></div>';

    await loadAll();
    renderHeader();
    render({ keepScroll: true });
    window.addEventListener('hashchange', () => render());
    if (!store.session) return;
    setInterval(updateFreshness, 60000);
    // Leaders' alerts: now, every 5 minutes while the tab is open, and when it comes back into view.
    loadBlacklist();
    setInterval(() => { if (!document.hidden) loadBlacklist(); }, 5 * 60_000);
    document.addEventListener('visibilitychange', async () => { if (!document.hidden) { if (!await loadSession()) location.reload(); else loadBlacklist(); } });

    // A brand-new deployment collects its first data in the background; re-check until it lands.
    const poll = async () => {
        if (store.clan || bootstrapChecks++ > 12) return;
        if (!store.status?.lastCollect || store.status.lastCollect.finishedAt) return;
        setTimeout(async () => { await loadAll(); renderHeader(); render({ keepScroll: true }); poll(); }, 5000);
    };
    poll();
}

boot();
