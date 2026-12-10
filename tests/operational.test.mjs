import {test} from 'node:test';
import assert from 'node:assert/strict';
import {warTasks,raidTasks,gamesTasks} from '../public/js/operational.js';
import {taskCard} from '../public/js/views/operational.js';
const now=Date.parse('2026-12-10T12:00:00Z');
const startTime='20261210T100000.000Z',endTime='20261211T100000.000Z';
test('war tasks separate confirmed remaining from incomplete roster',()=>{
 const w={state:'inWar',startTime,endTime,teamSize:2,attacksPerMember:2,clan:{attacks:1,members:[{tag:'#A',name:'A',attacks:[{}]},{tag:'#B',name:'B'}]}};
 assert.equal(warTasks(w,now).remaining,3);
 assert.deepEqual(warTasks(w,now).players.map(p=>p.remaining),[1,2]);
 assert.equal(warTasks({...w,clan:{...w.clan,members:[]}},now).players,null);
 assert.equal(warTasks({...w,state:'preparation'},now),null);
 assert.equal(warTasks(w,now+86400000),null);
});
test('raid and games distinguish missing records from known open tasks',()=>{
 const roster=[{tag:'#A',name:'A'},{tag:'#B',name:'B'}];
 const raid={state:'ongoing',startTime,endTime,totalAttacks:2,members:[{...roster[0],attacks:2,attackLimit:5,bonusAttackLimit:1}]};
 const r=raidTasks(raid,roster,now);
 assert.equal(r.remaining,4);assert.deepEqual(r.unobserved,[roster[1]]);
 const g=gamesTasks({players:[{tag:'#A',value:1000,startValue:0}]},roster,4000);
 assert.equal(g.players[0].remaining,3000);assert.deepEqual(g.unobserved,[roster[1]]);
 assert.doesNotMatch(taskCard(g,{title:'Clan Games tasks',metric:'Points',unit:'points'}),/#\/members\/A|#\/members\/B/);
 assert.match(taskCard(g,{title:'Clan Games tasks',metric:'Points',unit:'points',admin:true,unobserved:true}),/#\/members\/B/);
});
