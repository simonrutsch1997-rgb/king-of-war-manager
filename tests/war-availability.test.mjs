import test from 'node:test';
import assert from 'node:assert/strict';
import {departedWarMembers,absentWarMembers,absentCwlPlayers} from '../public/js/war-availability.js';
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

test('CWL departures use the season roster and persist across rounds without known war data',()=>{
 const clan={tag:'#C',members:1,memberList:[{tag:'#A'}]};
 const season={group:{clans:[{tag:'#C',members:[{tag:'#A',townHallLevel:15},{tag:'#B',name:'B',townHallLevel:14}]}]},
   wars:[{round:1,clan:{tag:'#C',members:[{tag:'#B',name:'B',townhallLevel:15}]}},{round:2,clan:{tag:'#C',members:[{tag:'#B',name:'B'}]}},{round:3,clan:{tag:'#OTHER',members:[{tag:'#X',townhallLevel:17}]}}]};
 const rows=absentCwlPlayers(season,clan,{lineups:{5:['#A'],6:['#A','#B']}});
 assert.deepEqual(rows,[{tag:'#B',name:'B',townhallLevel:15}]);
 assert.equal(absentCwlPlayers(season,{...clan,members:2}).length,0);
 assert.equal(absentCwlPlayers(season,{...clan,members:2,memberList:[{tag:'#A'},{tag:'#B'}]}).length,0);
});
