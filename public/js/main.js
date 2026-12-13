import {offenseComparisonHtml} from './views/warParts.js';
import {clanBadgeUrl} from './views/clanCard.js';
import {frameSectionHeader} from './section-header.js';
import {installDropdowns,closeDropdown} from './dropdown.js';
import {navigation,restoreRouteScroll} from './navigation-state.js';
import { t as tr, language, setLanguage, applyStaticTranslations } from "./i18n.js";
/**
 * App shell: navigation, routing and data freshness.
 * Routes are hash-based (#/wars/war_2026...) so the static site needs no server routing.
 */
import { store, loadAll, loadSession, collectError, canViewMemberValue, canViewMemberSettings, apiPost } from './store.js';
import { icons, timeAgo, esc, BLANK_IMG, safeDecode } from './util.js';
import { destroyCharts } from './charts.js';
import { NAV, navigationLink, renderBottomNav, accountIdentity } from './mobile-nav.js';
import * as overview from './views/overview.js';
import * as members from './views/members.js';
import * as player from './views/player.js';
import * as wars from './views/wars.js';
import * as war from './views/war.js';
import * as cwl from './views/cwl.js';
import * as raids from './views/raids.js';
import * as games from './views/games.js';
import * as reports from './views/reports.js';
import {legacyReportPath} from './report-routes.js';
import * as account from './views/account.js';
import * as memberValue from './views/memberValue.js';
import * as activity from './views/activity.js';
import * as clan from './views/clan.js';

function route() {
    const parts = location.hash.replace(/^#\/?/, '').split('/').filter(Boolean).map(safeDecode);
    const [section = '', a, b, c] = parts;
    if (section === 'reports') {
        history.replaceState(history.state, '', '#/' + legacyReportPath(a, b));
        return route();
    }
    switch (section) {
        case 'members':
            if (a === 'roster') return { view: members, section, params: {filter:b} };
            if (a === 'matrix') return {view:members,section,params:{matrix:canViewMemberSettings()}};
            if (a === 'assessment' && b) return {view:members,section,params:{filter:b}};
            if (a === 'assessment') return { view: canViewMemberSettings() ? reports : members, section, params: { id: 'inactive', memberSection: true, arg: b } };
            if (a === 'composition') return { view: reports, section, params: { id: 'roster', memberSection: true } };
            if (a === 'donations') return { view: canViewMemberSettings() ? reports : members, section, params: { id: 'donations', memberSection: true } };
            if (a === 'history') return { view: reports, section, params: { id: 'roster', memberSection: true } };
            if (a === 'value') return { view: canViewMemberValue() ? memberValue : members, section };
            if (a === 'activity' || a === 'rules' || a === 'recruitment') return { view: activity, section, params: { tab: a, status: b } };
            return a ? { view: player, section, params: { tag: `#${a}` } } : { view: members, section };
        // CWL war pages belong to the CWL tab in the navigation.
        case 'wars':
            if (a === 'analysis') return { view: reports, section, params: { id: b, arg: c, warSection: true } };
            if (!a || ['current','plan','history'].includes(a)) return { view: wars, section, params: { tab: a || 'current' } };
            return a ? { view: war, section: a.startsWith('cwl_') ? 'cwl' : section, params: { id: a } } : { view: wars, section };
        case 'clans': return { view: clan, section: b === 'overview' ? '' : (b?.startsWith('cwl_') || /^\d{4}-\d{2}$/.test(b||'') ? 'cwl' : 'wars'), params: { tag: '#'+a, context:b } };
        case 'cwl': return { view: cwl, section, params: { season: a, tab: b, round: c } };
        case 'raids':
            if (['history','players'].includes(a)) return {view:reports,section,params:{id:'raids',eventSection:'raids',eventTab:a}};
            return { view: raids, section, params: { start: a==='combat'?b:a, tab:a==='combat'?'combat':'current' } };
        case 'games':
            if (['history','players'].includes(a)) return {view:games,section,params:{tab:a,player:b}};
            return { view: games, section, params: { season: a } };
        // Keep old Management bookmarks working.
        case 'activity': return { view: activity, section: 'members', params: { tab: 'activity' } };
        case 'account': return { view: account, section, params: { mode: a, arg: b } };
        // Retired Sperrliste bookmarks lead to the roster.
        case 'blacklist': return { view: members, section: 'members' };
        default: return { view: overview, section: '' };
    }
}

function renderNav(section) {
    const rail = document.querySelector('.siderail'), bottom = document.querySelector('.bottomnav');
    if (!store.session) { rail.innerHTML=''; bottom.innerHTML=''; delete rail.dataset.section; return; }
    // Data refreshes of the current view must not close the mobile disclosure or steal focus.
    if (rail.dataset.section === section && rail.childElementCount) return;
    rail.dataset.section = section;
    rail.innerHTML = NAV.map(n => navigationLink(n, section)).join('');
    renderBottomNav(bottom, NAV, section);
}

let cleanup = null;
let lastSection = null;
let cancelScrollRestore=()=>{};

function render({ keepScroll = false } = {}) {
    closeDropdown();
    cancelScrollRestore();
    const old=navigation.current;
    if(old)navigation.rememberScroll(window.scrollY);
    const { view, section, params } = route();
    const {entry,returning,historyState}=navigation.enter(location.hash,history.state,store.session);
    history.replaceState(historyState,'',location.href);
    const restore=returning||keepScroll&&entry===old;
    // Signing in brings you back to the page you were on.
    if (section !== 'account') store.returnTo = location.hash || '#/';
    const main = document.getElementById('main');
    cleanup?.();
    cleanup = null;
    destroyCharts();
    document.documentElement.classList.toggle('shared-signed-out', !store.session);
    renderNav(section);
    if (!store.session) { delete main.dataset.framedPage;delete main.dataset.headerScope;cleanup=account.render(main)||null; return; }
    const framed=['members','wars','cwl','raids','games'].includes(section)&&view!==clan;
    if(framed){main.dataset.framedPage='';main.dataset.headerScope=section;}else{delete main.dataset.framedPage;delete main.dataset.headerScope;}
    cleanup = view.render(main, params || {}) || null;
    if(framed)frameSectionHeader(main);
    cancelScrollRestore=restoreRouteScroll(window,main,restore?entry.scroll:0);
    // Move focus to the new page heading only on real navigation, not first load.
    if (lastSection !== null && !keepScroll && !returning) main.querySelector('h1')?.focus({ preventScroll: true });
    lastSection = section;
}

function renderHeader() {
    renderAccount();
    const c = store.clan;
    if (c) {
        document.getElementById('clanName').textContent = c.name;
        document.getElementById('clanSub').textContent = tr("{0} · Level {1} · {2} members", c.tag, c.clanLevel, (c.memberList || []).length);
        const badge = document.getElementById('clanBadge');
        badge.src = clanBadgeUrl(c)||BLANK_IMG;
        badge.alt = '';
    }
    else { document.getElementById('clanName').textContent=tr("King of War Manager"); document.getElementById('clanSub').textContent=''; document.getElementById('clanBadge').removeAttribute('src'); }
    updateFreshness();
}

function updateFreshness() {
    const text = document.getElementById('freshness');
    const dot = document.getElementById('freshDot');
    const btn = document.getElementById('reloadBtn');
    if (btn.getAttribute('aria-busy') === 'true') return;
    const memberRefresh = store.status?.lastMemberRefresh;
    const memberLatest = memberRefresh && (!store.status?.lastSuccess || memberRefresh > store.status.lastSuccess);
    const last = memberLatest ? memberRefresh : store.status?.lastSuccess;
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
        text.textContent = tr(memberLatest ? "Members updated {0}" : "Updated {0}", timeAgo(last));
        if (Date.now() - Date.parse(last) > 2 * 3600000) dot.classList.add('stale');
    }
    btn.title = store.session?.shared ? tr("Refresh clan and current war from Supercell") : tr("Reload the latest data (collected hourly)");
    btn.setAttribute('aria-label', tr("{0}. Reload data", text.textContent));
}

// Read-only dashboards refresh automatically when a new collection lands.
// Never redraw the planner or an editor: their unsaved state belongs to the user.
function autoRefreshRoute() {
    const {view,params} = route();
    return view === overview || (view===wars&&params.tab==='current') || (view === cwl && !['planner','rounds','forecast'].includes(params?.season));
}
// Do not redraw editors or reset their selected round when measurements arrive.
let profileVersion=null;
async function refreshOpenComparisons(hash,version){
    if(!version||version===profileVersion)return;
    const res=await fetch('api/matchup-profiles',{cache:'no-store'});
    if(!res.ok)return;
    const profiles=await res.json();
    if(hash!==location.hash||!Array.isArray(profiles))return;
    store.matchupProfiles=profiles;
    store.dataAvailability.matchupProfiles=true;
    profileVersion=version;
    for(const row of document.querySelectorAll('[data-pending-offense]')){
        row.outerHTML=offenseComparisonHtml(JSON.parse(row.dataset.pendingOffense));
    }
}
let autoRefreshing = false;
async function refreshDashboard() {
    if (!store.session || document.hidden || (!autoRefreshRoute()&&!document.querySelector('[data-pending-offense]')) || autoRefreshing || document.getElementById('reloadBtn').disabled) return;
    autoRefreshing = true;
    const hash = location.hash;
    try {
        const res = await fetch('api/status', {cache:'no-store'});
        if (!res.ok) return;
        const status = await res.json();
        if (hash !== location.hash || document.getElementById('reloadBtn').disabled) return;
        const version = status.dataVersion || status.lastSuccess;
        const previous = store.status?.dataVersion || store.status?.lastSuccess;
        if(!autoRefreshRoute()){
            if(version!==previous||!store.dataAvailability.matchupProfiles)await refreshOpenComparisons(hash,version);
            return;
        }
        if (version && (version !== previous || ['wars','cwl','history','matchupProfiles'].some(k=>!store.dataAvailability[k]))) {
            await loadAll();
            if (hash === location.hash && autoRefreshRoute()) {
                renderHeader();
                render({keepScroll:true});
            }
        }
    } catch (e) { console.error('Could not refresh dashboard', e); }
    finally { autoRefreshing = false; }
}

// A manual refresh calls the upstream API, not just the stored dashboard data.
async function reload() {
    const btn = document.getElementById('reloadBtn');
    const status = document.getElementById('freshness');
    if (btn.disabled) return;
    btn.disabled = true;
    btn.setAttribute('aria-busy','true');
    const progress = message => {
        status.textContent = message;
        btn.title = message;
        btn.setAttribute('aria-label',message);
        document.getElementById('freshDot').className='dot stale live';
    };
    const request = async (path, body) => {
        // The scheduled collector can briefly hold the same lease.
        for (let attempt=0;;attempt++) {
            const result=await apiPost(path,body);
            if (!result.data?.busy || attempt>=4) return result;
            await new Promise(resolve=>setTimeout(resolve,2000));
        }
    };
    let warning = '';
    try {
        if (store.session?.shared) {
            progress(tr("Refreshing clan and current war…"));
            const result=await request('api/refresh-members',{});
            if (!result.ok) {
                warning=tr("Member refresh failed: {0}",tr(result.data?.error || 'Data unavailable'));
            } else {
                if(result.data.warError) warning=tr("Current war could not be refreshed: {0}",result.data.warError);
                const tags=result.data.tags || [];
                let failed=0, gamesMissing=0;
                for(let i=0;i<tags.length;i+=5) {
                    const batch=tags.slice(i,i+5);
                    progress(tr("Refreshing member profiles {0}/{1}…",i,tags.length));
                    const res=await request('api/refresh-members/profiles',{tags:batch});
                    if(!res.ok) failed+=batch.length;
                    else {
                        failed+=batch.length-(res.data.updated||0);
                        gamesMissing+=res.data.gamesMissing||0;
                    }
                }
                if(failed || gamesMissing) warning=[warning,tr("Roster updated. {0} profiles and {1} CG readings could not be refreshed.",failed,gamesMissing)].filter(Boolean).join("\n");
            }
        }
        progress(tr("Loading…"));
        await loadAll();
        renderHeader();
        render({ keepScroll: true });
        if (!store.dataAvailability.clan) warning ||= tr("Member data could not be loaded.");
    } catch (e) {
        console.error('Manual refresh failed',e);
        warning ||= tr("Member data could not be loaded.");
    } finally {
        btn.disabled = false;
        btn.removeAttribute('aria-busy');
        updateFreshness();
        if (warning) alert(warning);
    }
}

/** Header account control: "Sign in", or the user's name + role with a menu to sign out. */
function renderAccount() {
    const el = document.getElementById('account');
    const s = store.session;
    if (!s) { el.innerHTML=''; return; }
    const {name:accountName,role,label}=accountIdentity(s);
    if (el.querySelector('#accountBtn')?.getAttribute('aria-label')===label) return;
    // A fresh wrapper per render, so listeners never pile up on #account.
    el.innerHTML = `<div class="account-wrap">
        <button type="button" class="btn account-btn" id="accountBtn" aria-expanded="false" aria-controls="accountMenu"
            aria-label="${esc(label)}">
            ${icons.user}<span class="account-label"><span class="account-name">${esc(accountName)}</span><span class="account-role">${esc(role)}</span></span>
        </button>
        <div class="account-menu" id="accountMenu" hidden>
            <p class="account-who"><b>${esc(accountName)}</b><span>${esc(role)}</span></p>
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

let bootstrapChecks = 0;

async function boot() {
    installDropdowns();
    applyStaticTranslations();
    if('scrollRestoration' in history)history.scrollRestoration='manual';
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
    document.documentElement.classList.add('shared-signed-out');
    renderNav(route().section);
    document.addEventListener('click', (e) => {
        const skip=e.target.closest('a.skip-link');
        if(skip){e.preventDefault();const main=document.getElementById('main');main.focus({preventScroll:true});main.scrollIntoView({block:'start'});return;}
        const back=e.target.closest('a.back-link');
        const origin=navigation.origin();
        if(back&&origin&&back.getAttribute('href')===origin.hash&&e.button===0&&!e.ctrlKey&&!e.metaKey&&!e.shiftKey&&!e.altKey){e.preventDefault();history.back();return;}
        const more = document.getElementById('navMorePanel');
        if (more && !more.hidden && !e.target.closest('.bottomnav')) {
            more.hidden = true;
            document.getElementById('navMore')?.setAttribute('aria-expanded', 'false');
        }
        const menu = document.getElementById('accountMenu');
        if (menu && !menu.hidden && !e.target.closest('#account')) {
            menu.hidden = true;
            document.getElementById('accountBtn')?.setAttribute('aria-expanded', 'false');
        }
    });
    window.addEventListener('session-change', (e) => {
        renderAccount();
        if (e.detail?.rerender) render({ keepScroll: true });
    });
    document.getElementById('main').innerHTML = '<div class="kpis"><div class="skeleton"></div><div class="skeleton"></div><div class="skeleton"></div><div class="skeleton"></div></div>';

    await loadAll();
    renderHeader();
    render({ keepScroll: true });
    window.addEventListener('hashchange', () => { render(); void refreshDashboard(); });
    // Start the timer even when a user signs in after boot.
    setInterval(async () => {
        if (!store.session || document.hidden) return;
        if(store.session.tag!=='shared-admin'){
            const res=await fetch('api/auth/me',{cache:'no-store'}).catch(()=>null);
            if(res?.ok){const {user}=await res.json();if(!user||user.shared!==store.session.shared||user.tag!==store.session.tag){location.reload();return;}}
        }
        updateFreshness();void refreshDashboard();
    }, 60000);
    window.addEventListener('session-change', () => { void refreshDashboard(); });
    if (!store.session) return;
    document.addEventListener('visibilitychange', async () => { if (!document.hidden) { const session = await loadSession(); if (!session || session.shared !== store.session?.shared) location.reload(); else void refreshDashboard(); } });

    // A brand-new deployment collects its first data in the background; re-check until it lands.
    const poll = async () => {
        if (store.clan || bootstrapChecks++ > 12) return;
        if (!store.status?.lastCollect || store.status.lastCollect.finishedAt) return;
        setTimeout(async () => { await loadAll(); renderHeader(); render({ keepScroll: true }); poll(); }, 5000);
    };
    poll();
}

boot();
