import test from 'node:test';
import assert from 'node:assert/strict';
import {store,canViewMemberSettings,canViewMemberValue} from '../public/js/store.js';
import {memberNav} from '../public/js/views/member-nav.js';
import {compareJoinDates} from '../public/js/member-new.js';
test('only tool admins see settings navigation; scores are restricted to management',()=>{
    for(const session of [{tag:'shared-admin',shared:true},{tag:'#ADMIN',shared:true,role:'leader'},{tag:'#MEMBER',shared:false,role:'member'},{tag:'shared-guest',shared:false}]){
        store.session=session;
        assert.equal(canViewMemberSettings(),session.shared);
        assert.equal(canViewMemberValue(),session.shared);
        assert.equal(memberNav('roster').includes('#/members/rules'),session.shared);
        assert.equal(memberNav('roster').includes('#/members/history'),false);
        assert.equal(memberNav('roster').includes('#/members/composition'),true);
        assert.equal(memberNav('roster').includes('#/members/assessment'),session.shared);
    }
    store.session=null;
});
test('newest observed members first, unknown and pre-tracking members last',()=>{
    const roster=['#UNKNOWN','#OLD','#NEW','#INITIAL','#BAD'].map(tag=>({tag}));
    const joined={'#OLD':{date:'2026-12-01',beforeTracking:false},'#NEW':{date:'2026-12-09',beforeTracking:false},'#INITIAL':{date:'2026-12-10',beforeTracking:true},'#BAD':{date:'2026-11-31',beforeTracking:false}};
    assert.deepEqual(roster.sort((a,b)=>compareJoinDates(a,b,joined)).map(m=>m.tag),['#NEW','#OLD','#UNKNOWN','#INITIAL','#BAD']);
});
test('roster is the first member tab for both roles',()=>{
    store.session={shared:true};
    const admin=memberNav('activity');
    assert.ok(admin.indexOf('#/members"')<admin.indexOf('#/members/assessment'));
    assert.match(admin,/members\/assessment" aria-current="page"/);
    store.session={shared:false};
    assert.match(memberNav('roster'),/href="#\/members" aria-current="page"/);
    assert.doesNotMatch(memberNav('roster'),/members\/assessment/);
    store.session=null;
});
test('matrix and rules are restricted to management navigation',()=>{
    for(const shared of [false,true]){
        store.session={shared};
        for(const path of ['matrix','rules'])assert.equal(memberNav('roster').includes('#/members/'+path),shared);
    }
    store.session=null;
});
