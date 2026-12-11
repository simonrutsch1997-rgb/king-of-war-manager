import {test} from 'node:test';
import assert from 'node:assert/strict';
import {store,canViewMemberValue} from '../public/js/store.js';
import {readValueSettings} from '../public/js/member-value-data.js';
import {render as renderValue} from '../public/js/views/memberValue.js';
import {render as renderMembers} from '../public/js/views/members.js';
import {mountPlayerDashboard} from '../public/js/views/playerDashboard.js';

test('value access requires a recognized authenticated session',()=>{
    for(const session of [null,{}, {shared:false,role:'guest'}, {role:'leader'}, {shared:'true'}])assert.equal(canViewMemberValue(session),false);
    assert.equal(canViewMemberValue({shared:true}),true);
    assert.equal(canViewMemberValue({tag:'shared-guest',role:'guest',shared:false}),false);
    assert.equal(canViewMemberValue({tag:'#TEST',role:'member',shared:false}),false);
});

test('unrecognized sessions cannot load score settings or open the score screen',async()=>{
    const prior=store.session, priorFetch=globalThis.fetch, priorClan=store.clan, priorDates=store.memberDates;
    let requests=[];
    const els=new Map();
    const root={innerHTML:'',isConnected:false,querySelector(selector){
        if(!els.has(selector))els.set(selector,{innerHTML:'',addEventListener(){}});
        return els.get(selector);
    }};
    try{
        store.session={shared:false,role:'guest'};
        globalThis.fetch=async(path)=>{requests.push(path);return new Response('{}',{status:403});};
        await assert.rejects(readValueSettings(),/Forbidden/);
        assert.deepEqual(requests,[]);
        renderValue(root);
        assert.doesNotMatch(root.innerHTML,/Score|members\/value/);
        store.clan={tag:'#CLAN',memberList:[]};store.memberDates=['2026-12-09'];
        const unmount=renderMembers(root);
        assert.doesNotMatch(root.innerHTML,/Score|value="value"|members\/value/);
        assert.match(root.innerHTML,/data-select="sort"/);
        unmount();
        mountPlayerDashboard(root,{tag:'#TEST',showValue:false,value:{score:99}});
        assert.doesNotMatch(root.innerHTML,/Score|members\/value|pd-weighted/);
        assert.match(root.innerHTML,/pd-stars/);
        mountPlayerDashboard(root,{tag:'#TEST',showValue:true});
        assert.match(root.innerHTML,/Score|members\/value|pd-weighted/);
        assert.ok(!requests.includes('api/member-value'));
    }finally{store.session=prior;store.clan=priorClan;store.memberDates=priorDates;globalThis.fetch=priorFetch;}
});

 test('external guest cannot fetch score settings',async()=>{
    const prior=store.session,oldFetch=globalThis.fetch;
    try{store.session={tag:'shared-guest',role:'guest',shared:false};
        globalThis.fetch=async path=>Response.json(path==='api/member-value'?{settings:{periodDays:30,cwTarget:4,cgTarget:4000,weights:{combat:35,reliability:25,participation:15,raids:15,games:10}},revision:0,canEdit:false}:{});
        await assert.rejects(readValueSettings(),/Forbidden/);
    }finally{store.session=prior;globalThis.fetch=oldFetch;}
});

test('own and foreign member dashboards use role-specific cards without admin controls',()=>{
 const root={innerHTML:'',isConnected:false,querySelector(){return {addEventListener(){}};}};
 mountPlayerDashboard(root,{tag:'#PQL',showValue:false,ownProfile:true});
 assert.match(root.innerHTML,/pd-overview-donations/);assert.match(root.innerHTML,/pd-overview-activity/);assert.doesNotMatch(root.innerHTML,/pd-prediction|Score-Rangliste|pd-overview-league/);
 mountPlayerDashboard(root,{tag:'#PQL',showValue:false,ownProfile:false});
 assert.match(root.innerHTML,/pd-overview-match/);assert.match(root.innerHTML,/pd-overview-league/);assert.doesNotMatch(root.innerHTML,/pd-overview-donations|pd-overview-activity|pd-donations|pd-prediction|Score-Rangliste/);
});
