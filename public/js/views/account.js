import { t as tr } from "../i18n.js";
/**
 * Clan accounts: Sign in with Discord, link your player, your account.
 * Routes: #/account (sign in, the link step, or your account when signed in),
 *         #/account/error/<code> (the Worker sends you here when a Discord sign-in fails)
 *
 * Signing in is a redirect to Discord and back (the Worker handles it). The first
 * time, a Discord account isn't linked to a player yet: the Worker then remembers
 * the Discord account for 10 minutes (an HttpOnly cookie) and this page asks for
 * the player tag and the in-game API token, which the Worker checks with Clash of
 * Clans (via the RoyaleAPI proxy) once. After that, Discord alone signs you in.
 */
import { store, apiPost } from '../store.js';
import { esc, roleNames, icons } from '../util.js';

let flash = '';          // one-time success message
let flashError = '';     // one-time error message (failed Discord sign-in)
let confirmUnlink = false;

/** Explanations for the Worker's fixed sign-in outcome codes. */
const SIGN_IN_ERRORS = {
    denied: tr("Signing in was cancelled at Discord. Nothing was changed."),
    state: tr("That sign-in expired or was already used. Start again with the button below."),
    discord: tr("Couldn't finish signing in with Discord. Try again in a minute."),
    config: tr("Sign-in isn't set up yet on this site."),
    busy: tr("Too many sign-ins right now. Try again in a few minutes."),
    failed: tr("Signing in didn't work. Try again.")
};

/** Same rule as the Worker: only "#/..." routes of this site. */
const RETURN_RE = /^#\/[A-Za-z0-9\-._~/%]{0,200}$/;
const safeReturn = (r) => typeof r === 'string' && RETURN_RE.test(r) ? r : '#/account';

/**
 * Records the new signed-in user and tells the app shell (header, and the
 * current page when `rerender`) that it changed.
 */
export function sessionChanged(user, message = '', rerender = true) {
    store.session = user;
    flash = message;
    confirmUnlink = false;
    window.dispatchEvent(new CustomEvent('session-change', { detail: { rerender } }));
}

function signedOutState() {
    store.auth = { ...store.auth, discordUsername: null, link: null };
}

export async function signOut() {
    await apiPost('api/auth/logout');
    signedOutState();
    sessionChanged(null, location.hash.startsWith('#/account') ? tr("You're signed out.") : '');
}

const roleLabel = (role) => role ? roleNames[role] || role : tr("Not in the clan");

/** Profile badge; `roleUnconfirmed` means Clash of Clans couldn't be reached to check it. */
function roleBadge(s) {
    if (s.roleUnconfirmed) return `<span class="badge warn">${s.role ? `${esc(roleLabel(s.role))} (can't confirm right now)` : tr("Can't check right now")}</span>`;
    return s.role ? `<span class="badge gold">${esc(roleLabel(s.role))}</span>` : ("<span class=\"badge warn\">" + tr("Not in the clan") + "</span>");
}

export function render(root, { mode, arg }) {
    if (mode === 'error') {
        flashError = SIGN_IN_ERRORS[Object.hasOwn(SIGN_IN_ERRORS, arg) ? arg : 'failed'];
        // Reloading the page shouldn't show the error again.
        history.replaceState(null, '', '#/account');
    }
    const link = store.auth.link;
    if (link && Date.now() > link.expiresAt) store.auth = { ...store.auth, link: null };
    if (store.session) return renderProfile(root);
    if (store.auth.link) return renderLink(root);
    return renderSignIn(root);
}

// ---------- Shared bits ----------

const page = (title, sub, body) => `
    <div class="auth">
        <div class="page-head"><div><h1 class="page-title" tabindex="-1">${title}</h1>${sub ? `<p class="page-sub">${sub}</p>` : ''}</div></div>
        ${body}
    </div>`;

function messages() {
    const ok = flash, err = flashError;
    flash = ''; flashError = '';
    return (ok ? `<p class="form-ok" role="status">${esc(ok)}</p>` : '')
        + (err ? `<p class="form-error" role="alert">${esc(err)}</p>` : '');
}

const field = ({ name, label, type = 'text', autocomplete, hint = '', attrs = '' }) => `
    <div class="form-field">
        <label for="f-${name}">${label}</label>
        ${hint ? `<p class="field-hint" id="f-${name}-hint">${hint}</p>` : ''}
        <input class="input" id="f-${name}" name="${name}" type="${type}" autocomplete="${autocomplete}"
            ${hint ? `aria-describedby="f-${name}-hint"` : ''} required ${attrs}>
    </div>`;

const errorBox = '<div class="form-error" role="alert" aria-live="assertive" id="formError"></div>';

function showError(form, message, fieldName) {
    const box = form.querySelector('#formError');
    for (const el of form.querySelectorAll('[aria-invalid]')) {
        el.removeAttribute('aria-invalid');
        el.setAttribute('aria-describedby', (el.getAttribute('aria-describedby') || '').replace(/\s*formError/, '').trim());
        if (!el.getAttribute('aria-describedby')) el.removeAttribute('aria-describedby');
    }
    box.textContent = message || '';
    const input = fieldName && form.querySelector(`[name="${fieldName}"]`);
    if (input) {
        input.setAttribute('aria-invalid', 'true');
        input.setAttribute('aria-describedby', `${input.getAttribute('aria-describedby') || ''} formError`.trim());
        input.focus();
    }
}

/** Disables `btn` while `fn` runs. */
async function busyWhile(btn, fn) {
    btn.disabled = true;
    btn.setAttribute('aria-busy', 'true');
    try { return await fn(); } finally {
        if (btn.isConnected) { btn.disabled = false; btn.removeAttribute('aria-busy'); }
    }
}

// ---------- Signed out: Sign in with Discord ----------

const CONSENT = `<p class="note auth-consent">${tr("By signing in you agree to the {0} and {1}.", `<a href="/terms">${tr("Terms of Service")}</a>`, `<a href="/privacy">${tr("Privacy Policy")}</a>`)}</p>`;


function signInButton() {
    if (!store.auth.signIn) {
        return `<button type="button" class="btn btn-discord" disabled aria-describedby="signin-off">${icons.logIn}<span>${tr("Sign in with Discord")}</span></button>
            <p class="note" id="signin-off"><b>${tr("Sign-in isn't set up yet.")}</b> ${tr("The site owner still needs to connect a Discord application (see the README).")}</p>`;
    }
    const ret = safeReturn(store.returnTo || '#/account');
    return `<a class="btn btn-discord" href="api/auth/discord/start?return=${encodeURIComponent(ret)}">${icons.logIn}<span>${tr("Sign in with Discord")}</span></a>`;
}

function renderSignIn(root) {
    root.innerHTML = page(tr("Sign in"), tr("Clan accounts are for members of the clan."), `
        ${messages()}
        <section class="card auth-card" aria-labelledby="signin-h">
            <h2 class="card-title" id="signin-h">${tr("Sign in with your Discord account")}</h2>
            <p class="note">${tr("Signing in lets clan members see war plans, and Leaders and Co-Leaders edit them. You'll go to Discord to approve, and come back here. We only ask Discord for your user name and id, nothing else.")}</p>
            <div class="auth-actions">${signInButton()}</div>
            <p class="note">${tr("First time? After Discord, you link your player once with the API token from the game. No password needed.")}</p>
            ${CONSENT}
        </section>`);
}

// ---------- After Discord: link your player ----------

const HOWTO = `
    <details class="howto" open>
        <summary>${tr("Where do I find my API token?")}</summary>
        <ol>
            <li>${tr("In Clash of Clans, open {0} (the gear).", `<b>${tr("Settings")}</b>`)}</li>
            <li>${tr("Tap {0} and scroll down to {1}.", `<b>${tr("More Settings")}</b>`, `<b>${tr("API Token")}</b>`)}</li>
            <li>${tr("Tap {0}, then {1}, and paste it here.", `<b>${tr("Show")}</b>`, `<b>${tr("Copy")}</b>`)}</li>
        </ol>
        <p class="note">${tr("The token changes every time it's used, so copy a fresh one if it doesn't work. It can't be used to log in to your game account. We only send it to Clash of Clans (through the RoyaleAPI proxy this site uses for all game data) to check that the player is yours, and never store it.")}</p>
        <p class="note"><b>${tr("Only paste your token into a site run by Leaders you trust.")}</b> ${tr("This site's code is open source, so anyone can run a copy of it, and a changed copy could keep tokens instead of discarding them. A token can't log in to your game, but whoever has a fresh one could use it to claim your player on another site.")}</p>
    </details>`;

function renderLink(root) {
    const who = store.auth.link.discordUsername;
    root.innerHTML = page(tr("Link your player"), tr("One last step: show that the player is yours. You only do this once."), `
        ${messages()}
        <p class="form-ok" role="status">${icons.shield}<span>${who ? tr("Signed in with Discord as {0}.", `<b>${esc(who)}</b>`) : tr("Signed in with Discord") + "."}</span></p>
        <form class="card auth-card" novalidate>
            ${errorBox}
            ${HOWTO}
            ${field({ name: 'tag', label: tr("Player tag"), autocomplete: 'off', hint: tr("Shown under your name on your profile, e.g. #2PQ8VLR0."), attrs: 'maxlength="16" autocapitalize="characters" spellcheck="false"' })}
            ${field({ name: 'token', label: tr("API token"), autocomplete: 'off', attrs: 'maxlength="64" autocapitalize="off" spellcheck="false"' })}
            <p class="note">${tr("Any member of the clan can link their player. If the player is already linked to another Discord account, linking it here moves it, and that account is signed out.")}</p>
            <div class="auth-actions">
                <button type="submit" class="btn btn-primary">${tr("Link player")}</button>
                <button type="button" class="btn" id="cancelLink">${tr("Cancel")}</button>
            </div>
            ${CONSENT}
        </form>`);
    const form = root.querySelector('form');
    form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const btn = form.querySelector('button[type="submit"]');
        const { tag, token } = Object.fromEntries(new FormData(form));
        if (!tag.trim()) return showError(form, tr("Enter your player tag."), 'tag');
        if (!token.trim()) return showError(form, tr("Paste your API token from the game."), 'token');
        const r = await busyWhile(btn, () => apiPost('api/auth/link', { tag, token }));
        form.querySelector('[name="token"]').value = '';
        if (!r.ok) {
            if (r.data.code === 'link' || r.data.code === 'linked') {
                // The Discord sign-in expired (or this Discord account got linked meanwhile): start over.
                store.auth = { ...store.auth, link: null };
                flashError = r.data.error;
                return renderSignIn(root);
            }
            return showError(form, r.data.error, r.data.field);
        }
        store.auth = { ...store.auth, link: null, discordUsername: r.data.discordUsername || who };
        const msg = r.data.moved
            ? tr("Your player is linked. It was linked to another Discord account before; that account is signed out now.")
            : tr("Your player is linked. You're signed in.");
        const ret = safeReturn(r.data.returnTo);
        const stay = ret === '#/account' || ret === location.hash;
        sessionChanged(r.data.user, msg, stay);
        if (!stay) location.hash = ret;
    });
    root.querySelector('#cancelLink').addEventListener('click', async (e) => {
        await busyWhile(e.currentTarget, () => apiPost('api/auth/logout'));
        signedOutState();
        sessionChanged(null, tr("Linking cancelled."));
    });
}

// ---------- Signed in ----------

function renderProfile(root) {
    const s = store.session;
    const discord = store.auth.discordUsername;
    root.innerHTML = page(tr("Your account"), '', `
        ${messages()}
        <section class="card auth-card" aria-labelledby="acct-h">
            <h2 class="card-title" id="acct-h">${esc(s.name)}</h2>
            <dl class="auth-facts">
                <div><dt>${tr("Player tag")}</dt><dd>${esc(s.tag)}</dd></div>
                <div><dt>${tr("Clan role")}</dt><dd>${roleBadge(s)}</dd></div>
                <div><dt>Discord</dt><dd>${discord ? esc(discord) : tr("Linked")}</dd></div>
            </dl>
            <p class="note">${tr("Your role comes from the game. It's checked again whenever you do something that needs it, so a promotion or demotion applies within a few minutes.")}</p>
            ${errorBox}
            <div class="auth-actions">
                <button type="button" class="btn" id="signOutBtn">${tr("Sign out")}</button>
                <button type="button" class="btn" id="signOutAllBtn">${tr("Sign out everywhere")}</button>
            </div>
        </section>
        <section class="card auth-card" aria-labelledby="unlink-h">
            <h2 class="card-title" id="unlink-h">${tr("Unlink Discord")}</h2>
            <p class="note">${tr("Removes the link between this Discord account and {0}, and signs you out on every device. To use the site again you sign in with Discord and link a player with a fresh API token.", esc(s.name))}</p>
            <div class="auth-actions" id="unlinkActions">
                ${confirmUnlink
                    ? `<button type="button" class="btn btn-danger" id="unlinkYes">${tr("Yes, unlink")}</button><button type="button" class="btn" id="unlinkNo">${tr("Keep it")}</button>`
                    : ("<button type=\"button\" class=\"btn btn-danger\" id=\"unlinkBtn\">" + tr("Unlink Discord…") + "</button>")}
            </div>
        </section>`);
    const box = root.querySelector('#formError');
    const fail = (r) => { box.textContent = r.data.error; };
    root.querySelector('#signOutBtn').addEventListener('click', (e) => busyWhile(e.currentTarget, signOut));
    root.querySelector('#signOutAllBtn').addEventListener('click', (e) => busyWhile(e.currentTarget, async () => {
        const r = await apiPost('api/auth/logout-all');
        if (!r.ok && r.status !== 401) return fail(r);
        signedOutState();
        sessionChanged(null, tr("You're signed out on every device."));
    }));
    const rerender = (focusId) => { renderProfile(root); root.querySelector(focusId)?.focus(); };
    root.querySelector('#unlinkBtn')?.addEventListener('click', () => { confirmUnlink = true; rerender('#unlinkYes'); });
    root.querySelector('#unlinkNo')?.addEventListener('click', () => { confirmUnlink = false; rerender('#unlinkBtn'); });
    root.querySelector('#unlinkYes')?.addEventListener('click', (e) => busyWhile(e.currentTarget, async () => {
        const r = await apiPost('api/auth/unlink');
        if (!r.ok && r.status !== 401) return fail(r);
        signedOutState();
        sessionChanged(null, tr("Discord is unlinked and you're signed out everywhere."));
    }));
}
