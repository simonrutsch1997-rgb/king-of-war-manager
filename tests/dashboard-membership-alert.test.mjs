import test from 'node:test';
import assert from 'node:assert/strict';
import {showMembershipTrend} from '../public/js/views/overview.js';
const now=Date.parse('2026-12-11T12:00:00Z');
test('membership trend only triggers below 35 or rapid verified departures',()=>{
 assert.equal(showMembershipTrend(34,[],[],now),true);
 assert.equal(showMembershipTrend(35,[],[],now),false);
 assert.equal(showMembershipTrend(43,[{date:'2026-12-07',member_count:48}],[],now),true);
 assert.equal(showMembershipTrend(43,[{date:'2026-11-07',member_count:48}],[],now),false);
 const departures=Array.from({length:5},(_,i)=>({date:'2026-12-09',type:'leave',tag:'#'+i}));
 assert.equal(showMembershipTrend(48,[],departures,now),true);
 assert.equal(showMembershipTrend(48,[],departures.slice(0,4),now),false);
});
