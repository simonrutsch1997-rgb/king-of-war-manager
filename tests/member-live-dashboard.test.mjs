import test from 'node:test';
import assert from 'node:assert/strict';
import {personalMember,memberLiveTasks,memberCombatPeriods} from '../public/js/member-live-dashboard.js';
const now=Date.parse('2026-12-10T12:00:00Z'),roster=[{tag:'#P',name:'Player'},{tag:'#Q',name:'Other'}];
const war={id:'w',kind:'regular',state:'inWar',startTime:'20261210T080000.000Z',endTime:'20261211T080000.000Z',teamSize:2,attacksPerMember:2,clan:{tag:'#A',attacks:1,members:[{tag:'#P',mapPosition:1,attacks:[{defenderTag:'#D'}]},{tag:'#Q',mapPosition:2}]},opponent:{tag:'#B',name:'Enemy',members:[{tag:'#D',mapPosition:1},{tag:'#E',mapPosition:2}]}};
test('only signed-in current members receive personal dashboard',()=>{
 assert.equal(personalMember({tag:'#P',role:'member',shared:false},roster),roster[0]);
 assert.equal(personalMember({tag:'#P',shared:true,role:'leader'},roster),roster[0]);
 for(const s of [{tag:'shared-admin',shared:true},{tag:'shared-guest',role:'guest'},{tag:'#X',role:'member'},null])assert.equal(personalMember(s,roster),null);
});
test('personal live tasks only show own remaining attacks and saved targets',()=>{
 const slot=target=>({target,locked:false,manual:false});
 const p={slots:{'#P':[slot('#D'),slot('#E')],'#Q':[slot(null),slot(null)]}};
 const [t]=memberLiveTasks({tag:'#P',clanTag:'#A',wars:[war],plans:{w:p},plansState:'ok',now});
 assert.equal(t.remaining,1);assert.equal(t.targets[0].tag,'#E');
 assert.equal(memberLiveTasks({tag:'#X',clanTag:'#A',wars:[war],now})[0].selected,false);
 assert.equal(memberLiveTasks({tag:'#P',clanTag:'#A',wars:[{...war,clan:{...war.clan,attacks:4}}],now})[0].remaining,null);
 assert.equal(memberLiveTasks({tag:'#P',clanTag:'#A',wars:[war],plans:{w:p},plansState:'forbidden',now})[0].targets.length,0);
});
test('personal combat compares archive periods and never includes other players or clans',()=>{
 const a={tag:'#P',clan:'#A',enemy:'#B',kind:'CW',date:'2026-12-01T10:00:00Z',attacks:[{order:1,stars:3,destruction:100}]};
 const [p]=memberCombatPeriods({tag:'#P',clanTag:'#A',now,archiveWars:[a,{...a,tag:'#Q'},{...a,clan:'#X'},{...a,date:'2026-08-01T10:00:00Z',attacks:[{stars:1,destruction:50}]}]});
 assert.equal(p.current.attacks,1);assert.equal(p.current.stars,3);assert.equal(p.previous.stars,1);
});
test('confirmed empty raid roster exposes five base attacks, game records stay unknown',()=>{
 const tasks=memberLiveTasks({tag:'#P',clanTag:'#A',now,raids:[{state:'ongoing',startTime:'20261210T080000.000Z',endTime:'20261211T080000.000Z',members:[],totalAttacks:0}],games:{seasons:[{start:'2026-12-10T08:00:00Z',players:[]}]}});
 assert.equal(tasks.length,2);assert.equal(tasks[0].remaining,5);assert.equal(tasks[1].points,null);
});
test('CWL shows open mirror opponent as suggestion only and hides it after attack',()=>{
 const cw={...war,kind:'cwl',attacksPerMember:1,clan:{...war.clan,attacks:0,members:[{tag:'#P',mapPosition:1},{tag:'#Q',mapPosition:2}]}};
 const [t]=memberLiveTasks({tag:'#P',clanTag:'#A',wars:[cw],now});
 assert.equal(t.targets[0].tag,'#D');assert.equal(t.suggested,true);assert.equal(t.planKnown,false);
 const [done]=memberLiveTasks({tag:'#P',clanTag:'#A',wars:[{...cw,clan:war.clan}],now});
 assert.equal(done.targets.length,0);
});

test('an already attacked assigned target is not displayed as an open attack',()=>{
 const slot=target=>({target,locked:false,manual:false});
 const p={rules:{secondAttack:'assigned'},slots:{'#P':[slot('#D'),slot('#D')],'#Q':[slot(null),slot(null)]}};
 const [t]=memberLiveTasks({tag:'#P',clanTag:'#A',wars:[war],plans:{w:p},plansState:'ok',now});
 assert.equal(t.remaining,1);assert.equal(t.targets.length,0);assert.equal(t.targetSlots[0].tag,null);assert.equal(t.targetSlots[0].confirmed,false);
});

test('unplanned CW first attack may show a mirror only as a provisional suggestion',()=>{
 const w={...war,clan:{...war.clan,attacks:0,members:[{tag:'#P',mapPosition:1},{tag:'#Q',mapPosition:2}]}};
 const [t]=memberLiveTasks({tag:'#P',clanTag:'#A',wars:[w],now});
 assert.equal(t.suggested,true);assert.equal(t.targets[0].tag,'#D');assert.equal(t.planKnown,false);
});
test('sparse CWL positions match lineup rank rather than raw season position',()=>{
 const w={...war,kind:'cwl',attacksPerMember:1,clan:{...war.clan,attacks:0,members:[{tag:'#Q',mapPosition:12},{tag:'#P',mapPosition:5}]},opponent:{...war.opponent,members:[{tag:'#E',mapPosition:19},{tag:'#D',mapPosition:3}]}};
 const [t]=memberLiveTasks({tag:'#P',clanTag:'#A',wars:[w],now});
 assert.equal(t.position,1);assert.equal(t.targets[0].tag,'#D');assert.equal(t.suggested,true);
});
test('confirmed CWL mirror strategy with omitted explicit targets still displays provisional mirror',()=>{
 const w={...war,kind:'cwl',season:'2026-12',round:1,attacksPerMember:1,clan:{...war.clan,attacks:0,members:[{tag:'#P',mapPosition:1},{tag:'#Q',mapPosition:2}]}};
 const published={lineups:{1:['#P','#Q']},tactics:{1:{confirmed:true,opponentTag:'#B',strategy:'mirror',targets:{}}}};
 const [t]=memberLiveTasks({tag:'#P',clanTag:'#A',wars:[w],cwlPublished:{'2026-12':{published}},now});
 assert.equal(t.targets[0].tag,'#D');assert.equal(t.suggested,true);
 published.tactics[1].strategy='free';
 assert.equal(memberLiveTasks({tag:'#P',clanTag:'#A',wars:[w],cwlPublished:{'2026-12':{published}},now})[0].targets.length,0);
});

import {visibleMemberTasks} from '../public/js/member-live-dashboard.js';
test('completed, expired and non-selected tasks disappear without changing the underlying war data',()=>{
 const rows=[{type:'CW',selected:false,remaining:null},{type:'CWL',selected:true,remaining:0},{type:'raid',remaining:0},{type:'games',remaining:4000},{type:'CW',selected:true,remaining:1,end:now-1},{type:'CW',selected:true,remaining:1,end:now+1}];
 assert.deepEqual(visibleMemberTasks(rows,now),[rows[5],rows[3]]);
 assert.equal(rows.length,6);
});

import {openMemberTaskCount,memberTaskStatus} from '../public/js/member-live-dashboard.js';
test('open and upcoming tasks are counted separately and urgent attacks come first',()=>{
 const upcoming={type:'CWL',selected:true,phase:'preparation',remaining:1,end:now+1000};
 const urgent={type:'CW',selected:true,phase:'inWar',remaining:1,end:now+2000};
 const unknown={type:'games',remaining:null};
 const rows=visibleMemberTasks([upcoming,unknown,urgent],now);
 assert.deepEqual(rows,[urgent,upcoming,unknown]);
 assert.equal(openMemberTaskCount(rows,now),1);
 assert.equal(memberTaskStatus(upcoming,now),'upcoming');
});
test('future CWL tasks use released lineup only, not an optimizer draft',()=>{
 const own=Array.from({length:15},(_,i)=>({tag:'#P'+i,townHallLevel:16,name:'Own '+i}));
 const other=Array.from({length:15},(_,i)=>({tag:'#E'+i,townHallLevel:16,name:'Enemy '+i}));
 const season={season:'2026-12',state:'inWar',wars:[],group:{clans:[{tag:'#A',members:own},{tag:'#B',members:other}],schedule:[{round:6,clanTag:'#A',opponentTag:'#B'}]}};
 const published={teamSize:15,lineups:{6:own.map(m=>m.tag)},tactics:{6:{opponentTag:'#B',strategy:'mirror',targets:{}}}};
 const opts={tag:'#P0',clanTag:'#A',seasons:[season],plansState:'ok',now};
 assert.equal(memberLiveTasks(opts).length,0);
 const rows=memberLiveTasks({...opts,cwlPublished:{'2026-12':{published}}});
 assert.equal(rows.length,1);assert.equal(rows[0].phase,'future');assert.equal(rows[0].round,6);assert.equal(openMemberTaskCount(rows,now),0);
});

test('personal games distinguish partial points from confirmed remaining bonus and raids show base allowance',()=>{
 const opts={tag:'#P',clanTag:'#A',now,games:{seasons:[{start:'2026-12-10T08:00:00Z',players:[{tag:'#P',startAt:'2026-12-10T09:00:00Z',valueAt:'2026-12-10T10:00:00Z',startValue:1000,value:2000}]}]}};
 assert.equal(memberLiveTasks(opts)[0].remaining,null);
 opts.games.seasons[0].players[0].startAt='2026-12-09T00:00:00Z';
 assert.equal(memberLiveTasks(opts)[0].remaining,3000);
 opts.games.seasons[0].players[0].value=5000;
 assert.equal(visibleMemberTasks(memberLiveTasks(opts),now).length,0);
});

test('failed event sources do not yield personal reminders or stale published targets',()=>{
 const args={tag:'#P',clanTag:'#A',wars:[war],now};
 assert.equal(memberLiveTasks(args).length,1);
 assert.equal(memberLiveTasks({...args,sources:{wars:false}}).length,0);
 assert.equal(memberLiveTasks({...args,sources:{clan:false}}).length,0);
});
