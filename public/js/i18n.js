/** Per-browser UI language. A reload on switch also rebuilds module-level labels,
 * charts and export definitions. No clan data, credentials or URLs are translated. */
import de from './i18n-de.js';
import enStatic from './i18n-en-static.js';

// Preserve the existing English message keys while standardising compact UI labels.
const englishLabels = {
    Games: "Clan Games",
    'Town Hall': 'TH',
    'Town Hall {0}': 'TH {0}',
    'Town Hall levels': 'TH levels',
    'Town Halls': 'TH levels',
    'Avg Town Hall': 'Avg TH',
    'Average Town Hall': 'Avg TH',
    'Average Town Hall by league': 'Avg TH by league',
    'Min. Town Hall': 'Min. TH',
    'Town Hall unknown for {0} members': 'TH unknown for {0} members',
    'Observed Town Hall upgrade': 'TH upgrade',
    'Town Hall history unavailable': 'TH history unavailable',
    '{0}: TH{1} → TH{2}': '{0}: TH {1} → TH {2}'
};

const key = 'cocstats:language';
function readLanguage() {
    try { return localStorage.getItem(key) === 'en' ? 'en' : 'de'; }
    catch { return 'de'; }
}
export const language = readLanguage();
export const locale = language === 'de' ? 'de-DE' : 'en-GB';

// The source app uses plural labels even for single counts. German needs
// explicit singular forms, especially for inflected units and relative dates.
const singularDe = {
    "{0} attacks": "{0} Angriff",
    "{0} attacks in tracked wars": "{0} Angriff in erfassten Kriegen",
    "{0} members": "{0} Member",
    "{0} raid weekends": "{0} Überfallwochenende",
    "{0} raiders": "{0} Überfallteilnehmer",
    "{0} raids completed": "{0} Überfall abgeschlossen",
    "{0} wars": "{0} Krieg",
    "{0} wars (W–L–D)": "{0} Krieg (S–N–U)",
    "{0} wars · {1} missed": "{0} Krieg · {1} verpasste Angriffe",
    "{0} weekends": "{0} Wochenende",
    "{0} days ago": "Vor {0} Tag",
    "{0} three-stars": "{0} Dreisterneangriff",
    "{0} triples": "{0} Dreisterneangriff",
    "{0} trophies": "{0} Trophäe",
    "{0} Clan Games, {1} – {2} · {3}": "{0} CG-Runde, {1} – {2} · {3}"
};

/** English source message with indexed placeholders; unknown messages fall back to English. */
export function t(message, ...args) {
    const translated = language === 'de' && Object.hasOwn(de, message)
        ? (Number(args[0]) === 1 && Object.hasOwn(singularDe, message) ? singularDe[message] : de[message])
        : (Object.hasOwn(englishLabels, message) ? englishLabels[message] : message).replace(/clan value|member value/gi, match => /^[A-Z]/.test(match) ? 'Score' : 'score');
    return translated.replace(/\{(\d+)\}/g, (match, pos) => pos < args.length ? String(args[pos]) : match);
}

// Used only for explicitly marked static German UI messages. Do not pass API or user data.
export function uiText(message) {
    return language === 'en' && Object.hasOwn(enStatic,message) ? enStatic[message] : message;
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
