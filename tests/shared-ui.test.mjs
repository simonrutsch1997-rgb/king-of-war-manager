import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {num,pct} from '../public/js/util.js';
test('unavailable numbers are distinguished from measured zero',()=>{
    for(const v of [undefined,null,NaN,Infinity,-Infinity,'',' ','abc',false]) {
        assert.equal(num(v),'—');
        assert.equal(pct(v,10),'—');
    }
    assert.equal(num(0),'0');
    assert.equal(num('0'),'0');
    assert.equal(pct(0,10),'0%');
    assert.equal(pct(2,0),'—');
    assert.equal(pct(2,undefined),'—');
    assert.equal(pct(2,-1),'—');
});
test('shared tabs wrap, preserve selection and provide responsive touch targets',()=>{
    const css=readFileSync(new URL('../public/css/app.css',import.meta.url),'utf8').split('/* Shared UI rhythm:')[1];
    assert.match(css,/\.seg\.submenu:not\(\.profile-tabs\)[^{]*\{[^}]*flex-wrap:wrap/);
    assert.match(css,/aria-current="page"[^}]*background:var\(--accent-bg\)/);
    assert.match(css,/min-height:44px/);
    assert.match(css,/table-scroll-hint\[hidden\][^{]*\{display:none/);
});
