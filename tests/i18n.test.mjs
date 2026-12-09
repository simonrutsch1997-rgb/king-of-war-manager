import test from 'node:test';
import assert from 'node:assert/strict';
import de from '../public/js/i18n-de.js';

const storage = new Map();
globalThis.localStorage = {
    getItem: key => storage.get(key) ?? null,
    setItem: (key, value) => storage.set(key, value)
};
const german = await import('../public/js/i18n.js');
test('German is the default and known UI labels are translated', () => {
    assert.equal(german.language, 'de');
    assert.equal(german.locale, 'de-DE');
    assert.equal(german.t('Members'), 'Member');
    assert.equal(german.t('Clan Games'), 'CG');
    assert.equal(german.t('Reports'), 'Reporting');
    assert.equal(german.t('CWL'), 'CWL');
    assert.equal(german.t('Clan War League'), 'CWL');
    assert.equal(german.t('{0} wars', 1), '1 Krieg');
    assert.equal(german.t('{0} wars', 3), '3 Kriege');
    assert.equal(german.t('In the clan since before {0}', '1. Dez.'), 'Bereits vor dem 1. Dez. im Clan');
    assert.equal(german.t('{0} of {1} members', 3, 5), '3 von 5 Membern');
    assert.equal(german.t('Untranslated message'), 'Untranslated message');
    assert.equal(german.t('Updated {0}', 'Player {1}'), 'Aktualisiert: Player {1}');
});
test('only supported language preferences can be stored, English is preserved', async () => {
    assert.equal(german.setLanguage('fr'), false);
    assert.equal(german.setLanguage('en'), true);
    const english = await import('../public/js/i18n.js?english');
    assert.equal(english.language, 'en');
    assert.equal(english.locale, 'en-GB');
    assert.equal(english.t('Members'), 'Members');
    assert.equal(english.t('{0} of {1} members', 3, 5), '3 of 5 members');
});
test('German catalog has no empty values or invented interpolation parameters', () => {
    for (const [key, value] of Object.entries(de)) {
        assert.ok(typeof value === 'string' && value.trim(), key);
        const params = new Set(key.match(/\{\d+\}/g) || []);
        for (const match of value.match(/\{\d+\}/g) || []) assert.ok(params.has(match), key);
    }
});
