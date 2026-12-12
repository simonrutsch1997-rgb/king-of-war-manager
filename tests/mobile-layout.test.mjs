import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {bottomNavHtml,renderBottomNav,navigationLink,NAV,accountIdentity} from '../public/js/mobile-nav.js';
const items=['','members','wars','cwl','raids','games'].map(path=>({path,label:path,icon:'<svg></svg>'}));

test('phone overflow navigation retains every destination and highlights secondary routes',()=>{
    const html=bottomNavHtml(items,'games');
    for(const n of items)assert.ok(html.includes('href="#/'+n.path+'"'));
    assert.equal((html.match(/class="nav-secondary"/g)||[]).length,2);
    assert.match(html,/id="navMore" aria-expanded="false" aria-controls="navMorePanel" data-active="true"/);
    assert.match(html,/id="navMorePanel" hidden/);
    assert.match(html,/href="#\/games" aria-current="page"/);
    assert.doesNotMatch(bottomNavHtml(items,'members'),/data-active="true"/);
    assert.match(navigationLink(items[1],'members'),/aria-current="page"/);
});

test('phone More menu opens, closes on Escape or navigation and returns focus',()=>{
    const handlers={}, attrs={}, panelHandlers={};
    let btnFocused=0,linkFocused=0;
    const link={focus(){linkFocused++;}};
    const panel={hidden:true,querySelector(){return link;},addEventListener(type,fn){panelHandlers[type]=fn;}};
    const btn={setAttribute(k,v){attrs[k]=v;},addEventListener(type,fn){handlers[type]=fn;},focus(){btnFocused++;}};
    const bottom={innerHTML:'',querySelector(s){return s==='#navMore'?btn:panel;},contains(){return false;}};
    renderBottomNav(bottom,items,'');
    handlers.click();
    assert.equal(panel.hidden,false);assert.equal(attrs['aria-expanded'],'true');assert.equal(linkFocused,1);
    bottom.onkeydown({key:'Escape',preventDefault(){}});
    assert.equal(panel.hidden,true);assert.equal(btnFocused,1);
    handlers.click();
    panelHandlers.click({target:{closest(){return link;}}});
    assert.equal(panel.hidden,true);assert.equal(btnFocused,2);
    handlers.click();
    bottom.onfocusout({relatedTarget:{}});
    assert.equal(panel.hidden,true);
});

test('responsive stylesheet isolates phone changes and uses local table overflow, touch targets and narrow pager',()=>{
    const css=readFileSync(new URL('../public/css/app.css',import.meta.url),'utf8');
    const mobile=css.split('/* ---------- Responsive phone UI ---------- */')[1];
    assert.match(mobile,/@media screen and \(max-width: 899px\)/);
    assert.match(mobile,/@media screen and \(max-width: 599px\)/);
    assert.match(mobile,/grid-template-columns:repeat\(5,minmax\(0,1fr\)\)/);
    assert.match(mobile,/\.table-wrap \{[^}]*overflow-x:auto/);
    assert.match(mobile,/\.pager-btns \.pager-num[^}]*min-width:0[^}]*height:44px/);
    assert.match(mobile,/\.seg button[^}]*min-height:44px[^}]*white-space:normal/);
    assert.match(mobile,/\.roster-matchup[^}]*grid-template-columns/);
    assert.match(mobile,/\.cwl-round-tabs[^}]*grid-template-columns/);
});

test('mobile shell anchors both bars without turning body into a separate scroll container',()=>{
    const css=readFileSync(new URL('../public/css/app.css',import.meta.url),'utf8');
    const mobile=css.slice(css.indexOf('/* ---------- Responsive phone UI ---------- */'));
    assert.match(mobile,/html \{[^}]*overflow-x: clip[^}]*overscroll-behavior: none/);
    assert.match(mobile,/body\.app-shell \{[^}]*padding-top: calc\(var\(--mobile-header-h\)/);
    assert.match(mobile,/\.app-shell > \.app-header \{[^}]*position: fixed/);
    assert.match(mobile,/\.bottomnav \{[^}]*position: fixed; inset: auto 0 0/);
    assert.match(readFileSync(new URL('../public/index.html',import.meta.url),'utf8'),/<body class="app-shell">/);
});

test('main navigation has six canonical routes and compact German event labels',()=>{
    assert.deepEqual(NAV.map(n=>n.path),['','members','wars','cwl','raids','games']);
    assert.equal(NAV.find(n=>n.path==='games').label,'Clanspiele');
    assert.equal(NAV.find(n=>n.path==='raids').label,'Überfälle');
    assert.ok(NAV.every(n=>n.icon&&n.label));
});

test('header distinguishes all four account identities and localizes its accessible label',()=>{
    for(const [tag,shared,role] of [['shared-admin',true,'Administrator'],['#PYP',true,'Member-Admin'],['#PYP',false,'Member'],['shared-guest',false,'Gast']]){
        const identity=accountIdentity({tag,shared,name:'Acorn'});
        assert.equal(identity.role,role);
        assert.equal(identity.label,'Konto: '+identity.name+', '+role);
    }
    const source=readFileSync(new URL('../public/js/main.js',import.meta.url),'utf8');
    assert.match(source,/if\(skip\)\{e.preventDefault\(\);/);
});
