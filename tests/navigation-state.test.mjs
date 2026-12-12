import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createNavigationState} from '../public/js/navigation-state.js';
const admin={tag:'shared-admin',shared:true};
test('back and forward restore each entry independently, including scroll and selected filter',()=>{
 const nav=createNavigationState();
 const roster=nav.enter('#/members',null,admin);
 nav.view('roster',()=>({filter:'all'})).filter='review';nav.rememberScroll(720);
 const player=nav.enter('#/members/P',null,admin);
 assert.equal(nav.origin().hash,'#/members');
 nav.view('profile',()=>({tab:'overview'})).tab='combat';
 const back=nav.enter('#/members',roster.historyState,admin);
 assert.equal(back.returning,true);assert.equal(back.entry.scroll,720);assert.equal(nav.view('roster',()=>({})).filter,'review');
 assert.equal(nav.enter('#/members/P',player.historyState,admin).returning,true);
 assert.equal(nav.view('profile',()=>({})).tab,'combat');
});
test('fresh entries at the same route do not reuse the old filters, and role changes clear private state',()=>{
 const nav=createNavigationState(),first=nav.enter('#/members',null,admin);
 nav.view('roster',()=>({filter:'all'})).filter='violation';
 nav.enter('#/',null,admin);
 nav.enter('#/members',null,admin);
 assert.equal(nav.view('roster',()=>({filter:'all'})).filter,'all');
 const member=nav.enter('#/members',first.historyState,{tag:'#A',shared:false});
 assert.equal(member.returning,false);assert.equal(nav.origin(),null);assert.equal(nav.view('roster',()=>({filter:'all'})).filter,'all');
});
test('planner in-place tab changes preserve the history entry and its origin',()=>{
 const nav=createNavigationState(),home=nav.enter('#/',null,admin);
 const plan=nav.enter('#/cwl/planner/2026-12',null,admin);
 nav.view('planner',()=>({round:1})).round=6;
 const marker=nav.replaceRoute('#/cwl/rounds/2026-12',plan.historyState);
 assert.equal(nav.origin().hash,'#/');
 nav.enter('#/members/P',null,admin);
 assert.equal(nav.origin().hash,'#/cwl/rounds/2026-12');
 const back=nav.enter('#/cwl/rounds/2026-12',marker,admin);
 assert.equal(back.returning,true);assert.equal(back.entry.id,plan.entry.id);assert.equal(nav.view('planner',()=>({})).round,6);
 assert.equal(nav.enter('#/',home.historyState,admin).returning,true);
});
test('history markers from another page load never resurrect another entry',()=>{
 const old=createNavigationState(),marker=old.enter('#/members',null,admin).historyState;
 const fresh=createNavigationState();fresh.enter('#/members',null,admin);
 assert.equal(fresh.enter('#/members',marker,admin).returning,false);
});
