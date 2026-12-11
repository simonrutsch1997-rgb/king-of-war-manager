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

test('a repeated assigned target remains visible in the second attack slot',()=>{
 const slot=target=>({target,locked:false,manual:false});
 const p={slots:{'#P':[slot('#D'),slot('#D')],'#Q':[slot(null),slot(null)]}};
 const [t]=memberLiveTasks({tag:'#P',clanTag:'#A',wars:[war],plans:{w:p},plansState:'ok',now});
 assert.equal(t.remaining,1);assert.equal(t.targets[0].tag,'#D');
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
