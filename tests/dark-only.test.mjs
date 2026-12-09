import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=p=>readFileSync(new URL('../public/'+p,import.meta.url),'utf8');

test('dark design tokens are unconditional and retain the established palette',()=>{
    const css=read('css/app.css');
    const root=css.match(/:root\s*\{([^}]+)\}/)[1];
    assert.match(root,/color-scheme:\s*dark/);
    assert.match(root,/--bg:\s*#0b0d12/);
    assert.match(root,/--surface:\s*#12151c/);
    assert.match(root,/--series-1:\s*#3987e5/);
    assert.match(root,/--chart-good:\s*#0ca30c/);
    assert.doesNotMatch(css,/prefers-color-scheme|data-theme|color-scheme:\s*light/);
});
test('all pages advertise the fixed dark theme, including mobile chrome and legal pages',()=>{
    for(const page of ['index.html','privacy.html','terms.html']){
        const html=read(page);
        assert.match(html,/<meta name="theme-color" content="#0b0d12">/);
        assert.match(html,/<meta name="color-scheme" content="dark">/);
        assert.doesNotMatch(html,/prefers-color-scheme|themeBtn|js\/theme\.js/);
    }
});
test('old saved theme values are ignored and there is no UI switch or event handler',()=>{
    const js=read('js/main.js');
    assert.doesNotMatch(js,/themeBtn|currentTheme|renderThemeButton|dataset\.theme|prefs\.set\('theme'/);
    assert.doesNotMatch(read('js/theme.js'),/localStorage|dataset\.theme/);
});
