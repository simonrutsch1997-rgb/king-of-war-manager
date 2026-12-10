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

test('German reminder lists only players with verified open attacks',async()=>{
    const {openAttackMessage}=await import('../public/js/operational.js');
    const now=Date.parse('2026-12-10T12:00:00Z');
    const w={state:'inWar',kind:'regular',teamSize:3,attacksPerMember:2,startTime:'20261210T000000.000Z',endTime:'20261211T000000.000Z',clan:{attacks:3,members:[{name:'Alpha',mapPosition:1,attacks:[{},{}]},{name:'Beta',mapPosition:2,attacks:[{}]},{name:'Gamma',mapPosition:3}]}};
    const msg=openAttackMessage(w,now);
    assert.match(msg,/@Beta \(1 Angriff\)/);
    assert.match(msg,/@Gamma \(2 Angriffe\)/);
    assert.doesNotMatch(msg,/@Alpha/);
    assert.equal(openAttackMessage({...w,clan:{...w.clan,attacks:4}},now),null);
    assert.equal(openAttackMessage({...w,state:'preparation'},now),null);
});
