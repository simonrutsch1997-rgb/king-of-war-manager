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
 assert.equal(r.remaining,9);assert.equal(r.players.length,2);assert.deepEqual(r.unobserved,[roster[1]]);
 const g=gamesTasks({players:[{tag:'#A',value:1000,startValue:0}]},roster,4000);
 assert.equal(g.players[0].remaining,3000);assert.deepEqual(g.unobserved,[roster[1]]);
 assert.doesNotMatch(taskCard(g,{title:'Clan Games tasks',metric:'Points',unit:'points'}),/#\/members\/A|#\/members\/B/);
 assert.match(taskCard(g,{title:'Clan Games tasks',metric:'Points',unit:'points',admin:true,unobserved:true}),/#\/members\/B/);
});

test('German reminder lists only players with verified open attacks',async()=>{
    const {openAttackMessage}=await import('../public/js/operational.js');
    const now=Date.parse('2026-12-10T12:00:00Z');
    const w={state:'inWar',kind:'regular',teamSize:3,attacksPerMember:2,startTime:'20261210T000000.000Z',endTime:'20261211T000000.000Z',clan:{attacks:3,members:[{tag:'#A',name:'Alpha',mapPosition:1,attacks:[{},{}]},{tag:'#B',name:'Beta',mapPosition:2,attacks:[{}]},{tag:'#C',name:'Gamma',mapPosition:3}]}};
    const msg=openAttackMessage(w,now);
    assert.match(msg,/@Beta \(1 Angriff\)/);
    assert.match(msg,/@Gamma \(2 Angriffe\)/);
    assert.doesNotMatch(msg,/@Alpha/);
    assert.equal(openAttackMessage({...w,clan:{...w.clan,attacks:4}},now),null);
    assert.equal(openAttackMessage({...w,state:'preparation'},now),null);
});

test('dashboard, war tasks and personal view agree on confirmed live attack slots',async()=>{
    const {currentAlerts}=await import('../public/js/overview-management.js');
    const {memberLiveTasks}=await import('../public/js/member-live-dashboard.js');
    const {currentScouting}=await import('../public/js/scouting.js');
    const w={id:'w',state:'inWar',kind:'regular',teamSize:2,attacksPerMember:2,startTime,endTime,clan:{tag:'#CLAN',attacks:1,members:[{tag:'#A',name:'A',attacks:[{}]},{tag:'#B',name:'B'}]},opponent:{tag:'#ENEMY'}};
    assert.equal(warTasks(w,now).remaining,3);
    assert.deepEqual(currentAlerts({wars:[w],clanTag:'#CLAN'},now+12*3600000)[0].names,['A','B']);
    assert.equal(memberLiveTasks({tag:'#A',clanTag:'#CLAN',wars:[w],now})[0].remaining,1);
    assert.equal(currentScouting(w,'#CLAN').get('#A').remaining,1);
    const invalid={...w,clan:{...w.clan,members:[w.clan.members[0],w.clan.members[0]]}};
    assert.equal(warTasks(invalid,now).players,null);
    assert.deepEqual(currentAlerts({wars:[invalid],clanTag:'#CLAN'},now+12*3600000)[0].names,[]);
    assert.equal(memberLiveTasks({tag:'#A',clanTag:'#CLAN',wars:[invalid],now})[0].remaining,null);
    assert.equal(currentScouting(invalid,'#CLAN').get('#A').remaining,null);
});

test('all current raid members have open tasks before anyone attacks',()=>{
    const roster=Array.from({length:50},(_,i)=>({tag:'#P'+i,name:'Player '+i}));
    const raid={state:'ongoing',startTime,endTime,totalAttacks:0,members:[]};
    const tasks=raidTasks(raid,roster,now);
    assert.equal(tasks.remaining,250);
    assert.equal(tasks.players.length,50);
    assert.ok(tasks.players.every(p=>p.remaining===5&&p.minimum));
    const html=taskCard(tasks,{title:'Raid tasks',metric:'Unused raid attacks',unit:'attacks',admin:true});
    assert.match(html,/≥ 250/);
    assert.match(html,/#\/members\/P49/);
    assert.equal(raidTasks({...raid,totalAttacks:1},roster,now).players,null);
});

test('tactical message distinguishes released targets, conditional suggestions, free and unknown slots',async()=>{
 const {tacticalWarMessage}=await import('../public/js/operational.js');
 const w={id:'chat',kind:'regular',state:'inWar',startTime,endTime,teamSize:3,attacksPerMember:2,clan:{attacks:1,members:[{tag:'#A',name:'Alpha',mapPosition:1,attacks:[{}]},{tag:'#B',name:'Beta',mapPosition:2},{tag:'#C',name:'Gamma',mapPosition:3}]},opponent:{members:[{tag:'#X',mapPosition:1},{tag:'#Y',mapPosition:2}]}};
 const resolve=(m,i)=>m.tag==='#A'?{id:'#X',binding:true}:m.tag==='#B'?i===0?{id:'#Y',provisional:true}:{free:true}:{departed:true};
 const msg=tacticalWarMessage(w,resolve,{now});
 assert.match(msg,/@Alpha – A2: #1 \(assigned\)/);
 assert.match(msg,/@Beta – A1: #2 \(conditional suggestion\), A2: free target/);
 assert.doesNotMatch(msg,/@Gamma|A1: #1/);
 assert.match(tacticalWarMessage(w,()=>({id:'#UNKNOWN'}),{now}),/target not confirmed/);
 assert.equal(tacticalWarMessage({...w,state:'warEnded'},resolve,{now}),null);
 const prep={...w,state:'preparation',startTime:'20261210T130000.000Z',clan:{...w.clan,attacks:0,members:w.clan.members.map(m=>({...m,attacks:[]}))}};
 assert.equal(tacticalWarMessage(prep,resolve,{now}),null);
 assert.match(tacticalWarMessage(prep,resolve,{now,preparation:true}),/@Alpha – A1:/);
});
