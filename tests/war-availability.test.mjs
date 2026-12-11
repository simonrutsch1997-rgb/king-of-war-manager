import test from 'node:test';
import assert from 'node:assert/strict';
import {departedWarMembers,absentWarMembers} from '../public/js/war-availability.js';
const war={state:'preparation',clan:{tag:'#C',members:[{tag:'#A'},{tag:'#B'}]}};
test('complete roster detects departures and returns; partial or mismatched roster does not',()=>{
 const clan={tag:'#C',members:1,memberList:[{tag:'#A'}]};
 assert.deepEqual([...departedWarMembers(war,clan)],['#B']);
 assert.equal(departedWarMembers(war,{...clan,members:2,memberList:[...clan.memberList,{tag:'#B'}]}).size,0);
 assert.equal(departedWarMembers(war,{...clan,members:2}).size,0);
 assert.equal(departedWarMembers(war,{...clan,tag:'#X'}).size,0);
 assert.equal(departedWarMembers({...war,state:'warEnded'},clan).size,0);
});

test('dashboard absence stays visible after a round ends and disappears when the player returns',()=>{
 const clan={tag:'#C',members:1,memberList:[{tag:'#A'}]};
 const completed={...war,state:'warEnded'};
 assert.deepEqual([...absentWarMembers(war,clan)],['#B']);
 assert.deepEqual([...absentWarMembers(completed,clan)],['#B']);
 assert.equal(departedWarMembers(completed,clan).size,0);
 assert.equal(absentWarMembers(completed,{...clan,members:2,memberList:[{tag:'#A'},{tag:'#B'}]}).size,0);
 assert.equal(absentWarMembers(completed,{...clan,members:2}).size,0);
});
