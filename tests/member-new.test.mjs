import test from 'node:test';
import assert from 'node:assert/strict';
import {isNewMember,newMemberBadge} from '../public/js/member-new.js';
import {card} from '../public/js/views/members.js';
const joined={date:'2026-12-03',beforeTracking:false};
const now=Date.parse('2026-12-09T23:59:59Z');
const member={tag:'#ABCD',name:'Very long name with many characters',role:'member',townHallLevel:16,expLevel:201,trophies:1000,leagueTier:{name:'Dragon 30'}};
test('new badge is valid for seven UTC calendar days after observed join',()=>{
    assert.equal(isNewMember(joined,Date.parse('2026-12-03T00:00:00Z')),true);
    assert.equal(isNewMember(joined,now),true);
    assert.equal(isNewMember(joined,Date.parse('2026-12-10T00:00:00Z')),false);
    assert.equal(isNewMember(joined,Date.parse('2026-12-02T23:59:59Z')),false);
});
test('unknown initial roster dates and malformed dates never mark members as new',()=>{
    for(const entry of [undefined,{date:'2026-12-03',beforeTracking:true},{date:'2026-12-03'},{date:'2026-11-31',beforeTracking:false}])assert.equal(isNewMember(entry,now),false);
});
test('new tag fits into existing role line without affecting metrics or rule status',()=>{
    const active=card(member,'violation',null,true,null,joined,now);
    assert.match(active,/activity-status-violation/);
    assert.match(active,/member-role-line[\s\S]*member-new-badge[^>]*>Neu<\/span>/);
    assert.equal((active.match(/class="member-offense-stat"/g)||[]).length,4);
    assert.doesNotMatch(card(member,null,null,false,null,joined,now),/member-new-badge/);
    assert.doesNotMatch(card(member,'active',null,true,null,joined,Date.parse('2026-12-10')),/member-new-badge/);
    assert.match(newMemberBadge(joined,now),/Neu/);
});
