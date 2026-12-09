import {test} from 'node:test';
import assert from 'node:assert/strict';
import {store,canViewMemberValue} from '../public/js/store.js';
import {readValueSettings} from '../public/js/member-value-data.js';
import {render as renderValue} from '../public/js/views/memberValue.js';
import {render as renderMembers} from '../public/js/views/members.js';
import {mountPlayerDashboard} from '../public/js/views/playerDashboard.js';

test('value access requires the shared administrator explicitly',()=>{
    for(const session of [null,{}, {shared:false,role:'guest'}, {role:'leader'}, {shared:'true'}])assert.equal(canViewMemberValue(session),false);
    assert.equal(canViewMemberValue({shared:true}),true);
});

test('guests cannot load value settings or open the value screen, and other dashboard controls remain',async()=>{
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
        assert.doesNotMatch(root.innerHTML,/Mehrwert|members\/value/);
        store.clan={tag:'#CLAN',memberList:[]};store.memberDates=['2026-12-09'];
        const unmount=renderMembers(root);
        assert.doesNotMatch(root.innerHTML,/Mehrwert|value="value"|members\/value/);
        assert.match(root.innerHTML,/data-select="sort"/);
        unmount();
        mountPlayerDashboard(root,{tag:'#TEST',showValue:false,value:{score:99}});
        assert.doesNotMatch(root.innerHTML,/Mehrwert|members\/value|pd-weighted/);
        assert.match(root.innerHTML,/pd-stars/);
        mountPlayerDashboard(root,{tag:'#TEST',showValue:true});
        assert.match(root.innerHTML,/Mehrwert|members\/value|pd-weighted/);
        assert.ok(!requests.includes('api/member-value'));
    }finally{store.session=prior;store.clan=priorClan;store.memberDates=priorDates;globalThis.fetch=priorFetch;}
});
