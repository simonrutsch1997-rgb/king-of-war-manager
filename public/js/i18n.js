/** Per-browser UI language. A reload on switch also rebuilds module-level labels,
 * charts and export definitions. No clan data, credentials or URLs are translated. */
import de from './i18n-de.js';

const key = 'cocstats:language';
function readLanguage() {
    try { return localStorage.getItem(key) === 'en' ? 'en' : 'de'; }
    catch { return 'de'; }
}
export const language = readLanguage();
export const locale = language === 'de' ? 'de-DE' : 'en-GB';

/** English source message with indexed placeholders; unknown messages fall back to English. */
export function t(message, ...args) {
    const translated = language === 'de' && Object.hasOwn(de, message) ? de[message] : message;
    return translated.replace(/\{(\d+)\}/g, (match, pos) => pos < args.length ? String(args[pos]) : match);
}

export function setLanguage(next) {
    if (next !== 'de' && next !== 'en') return false;
    try { localStorage.setItem(key, next); return true; }
    catch { return false; }
}

/** Only explicitly marked static interface strings, never game/user-supplied content. */
export function applyStaticTranslations(root = document) {
    root.documentElement.lang = language;
    for (const el of root.querySelectorAll('[data-i18n]')) el.textContent = t(el.dataset.i18n);
    for (const el of root.querySelectorAll('[data-i18n-label]')) el.setAttribute('aria-label', t(el.dataset.i18nLabel));
    for (const el of root.querySelectorAll('[data-i18n-content]')) el.setAttribute('content', t(el.dataset.i18nContent));
}
