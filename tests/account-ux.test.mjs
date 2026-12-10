import test from 'node:test';
import assert from 'node:assert/strict';
import {accountOverviewHtml} from '../public/js/views/account.js';
import {fileIssue,importStatusHtml,importHistoryHtml} from '../public/js/views/clashspotImport.js';
test('account settings keep primary-admin tools separate from other roles and login layout',()=>{
    const primary=accountOverviewHtml({tag:'shared-admin',shared:true});
    assert.match(primary,/account-layout has-data/);
    assert.match(primary,/id="clashspotImport"/);
    assert.match(primary,/id="sharedLogoutAll"/);
    assert.doesNotMatch(primary,/shared-login-card/);
    for(const s of [{tag:'shared-guest',shared:false},{tag:'#PYP',shared:true,name:'<img onerror=alert(1)>'},{tag:'#QQQ',shared:false,name:'Member'}]){
        const html=accountOverviewHtml(s);
        assert.doesNotMatch(html,/id="clashspotImport"|id="sharedLogoutAll"|<img onerror/);
        assert.match(html,/id="sharedLogout"/);
        if(s.tag.startsWith('#'))assert.match(html,/href="#\/members\//);
    }
});
test('file selection validates type, empty file and size before upload',()=>{
    assert.equal(fileIssue({name:'source.HTML',size:1200}),null);
    assert.equal(fileIssue({name:'source.htm',size:2_000_000}),null);
    for(const f of [null,{name:'a.html',size:0},{name:'a.html',size:2_000_001},{name:'a.exe',size:100}])assert.ok(fileIssue(f));
});
test('import UI distinguishes empty, available and stale reference and shows dated history',()=>{
    assert.match(importStatusHtml({current:null}),/Noch kein HTML-Import/);
    const c={importedAt:'2026-12-10T00:00:00Z',total:19501468,tiers:36,stale:false};
    const html=importStatusHtml({current:c});
    assert.match(html,/19\.501\.468/);assert.match(html,/is-ready/);assert.doesNotMatch(html,/is-stale/);
    assert.match(importStatusHtml({current:{...c,stale:true}}),/is-stale/);
    assert.equal(importHistoryHtml([]),'');
    assert.match(importHistoryHtml([{fetched_at:c.importedAt,total:c.total}]),/<details/);
});
test('personal account tasks only show for matching verified player',async()=>{
    const {store}=await import('../public/js/store.js');
    const before=store.clan;
    try{
        store.clan={tag:'#CLAN',name:'Clan'};
        const member={tag:'#QQQ',name:'Player'};
        assert.match(accountOverviewHtml({tag:'#QQQ',shared:false,role:'member'},member),/Meine aktuellen Aufgaben/);
        for(const session of [{tag:'#OTHER',shared:false},{tag:'shared-guest',shared:false},{tag:'#QQQ',shared:true}]){
            assert.doesNotMatch(accountOverviewHtml(session,member),/Meine aktuellen Aufgaben/);
        }
    }finally{store.clan=before;}
});
