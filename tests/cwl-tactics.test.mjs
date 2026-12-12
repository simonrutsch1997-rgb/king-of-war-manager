import {test} from 'node:test';
import assert from 'node:assert/strict';
import {cwlTacticPlan,cwlProjectedStars,cwlPublishedVerdict} from '../public/js/cwl-tactics.js';
import {validateCwlPlan} from '../worker/cwl-plans.js';
const p=(tag,mapPosition)=>({tag,townhallLevel:17,mapPosition,attacks:[]});
const players=[p('#A',1),p('#B',2)],bases=[p('#X',1),p('#Y',2)];
const odds=(a,_,__,b)=>({distribution:a==='#A'&&b==='#X'||a==='#B'&&b==='#Y'?[0,1,0,0]:[0,0,0,1]});
const args={players,bases,odds,opponentTag:'#C',confirmed:true};
test('mirror or maximum selects one target per player and never sums duplicate stars',()=>{
 const mirror=cwlTacticPlan({...args,settings:{strategy:'mirror'}}),max=cwlTacticPlan({...args,settings:{strategy:'max'}});
 assert.deepEqual(mirror.targets,{'#A':'#X','#B':'#Y'});assert.deepEqual(max.targets,{'#A':'#Y','#B':'#X'});
 assert.equal(cwlProjectedStars(players,bases,max.targets,odds),6);
 assert.equal(cwlProjectedStars(players,bases,{'#A':'#Y','#B':'#Y'},odds),3);
});
test('manual lock, free target and completed attacks are respected',()=>{
 const settings={strategy:'max',opponentTag:'#C',targets:{'#A':'#X'},locks:['#A']};
 assert.equal(cwlTacticPlan({...args,settings}).targets['#A'],'#X');
 assert.deepEqual(cwlTacticPlan({...args,settings:{strategy:'free'}}).targets,{});
 const live=[{...players[0],attacks:[{defenderTag:'#Y',stars:3}]},players[1]];
 assert.equal(cwlTacticPlan({...args,players:live,settings:{strategy:'max'}}).targets['#B'],'#X');
});
test('only confirmed published target with proven timestamp can violate',()=>{
 const w={kind:'cwl',round:1,teamSize:2,clan:{members:players},startTime:'20261211T120000.000Z',endTime:'20261212T120000.000Z',opponent:{tag:'#C',members:bases}};
 const tactic={binding:true,confirmed:true,strategy:'mirror',opponentTag:'#C',targets:{'#A':'#X'}};
 const a={order:1,defenderTag:'#Y'};
 assert.equal(cwlPublishedVerdict(w,'#A',a,[{at:'2026-12-11T11:00:00Z',tactics:{1:tactic},lineups:{1:players.map(p=>p.tag)}}]),'violation');
 assert.equal(cwlPublishedVerdict(w,'#A',a,[{at:'2026-12-11T13:00:00Z',tactics:{1:tactic},lineups:{1:players.map(p=>p.tag)}}]),null);
 assert.equal(cwlPublishedVerdict(w,'#A',a,[{at:'2026-12-11T11:00:00Z',tactics:{1:{...tactic,confirmed:false}}}]),null);
});
test('server validates CWL targets against the actual or registered opponent',()=>{
 const body={teamSize:15,minRounds:3,selected:['#A','#B'],unavailable:{},lineups:{1:['#A','#B']},tactics:{1:{strategy:'manual',binding:true,opponentTag:'#C',targets:{'#A':'#X'},locks:['#A']}}};
 const group={clans:[{tag:'#C',members:bases}]};
 assert.equal(validateCwlPlan(body,players,{},15,{},group).tactics[1].confirmed,false);
 assert.throws(()=>validateCwlPlan({...body,tactics:{1:{...body.tactics[1],targets:{'#A':'#NO'}}}},players,{},15,{},group),/target/);
});
test('simulation honors explicit target rather than silently switching bases',async()=>{
 const {makeSide}=await import('../public/js/predict.js');
 const attackers=[{tag:'#A',skill:3,th:18,usage:1,remaining:1,pos:1,targetTag:'#X'}];
 const defs=[{tag:'#X',th:1,best:3,bestDest:100},{tag:'#Y',th:1,best:0,bestDest:0}];
 assert.equal(makeSide(attackers,defs)(()=>0.5)[0],3);
 assert.ok(makeSide([{...attackers[0],targetTag:'#Y'}],defs)(()=>0.5)[0]>3);
});

test('preparation lineup changes are accepted but remain unconfirmed until the game matches',()=>{
    const roster=Array.from({length:16},(_,i)=>({tag:'p'+i,th:15}));
    const enemy=Array.from({length:15},(_,i)=>({tag:'e'+i,th:15}));
    const w={state:'preparation',clan:{members:roster.slice(0,15)},opponent:{tag:'enemy',members:enemy}};
    const lineup=roster.slice(1).map(m=>m.tag);
    const plan=validateCwlPlan({teamSize:15,minRounds:3,selected:roster.map(m=>m.tag),unavailable:{},lineups:{4:lineup},tactics:{4:{strategy:'manual',binding:true,opponentTag:'enemy',targets:{p15:'e0'},locks:[]}}},roster,{},15,{4:w});
    assert.deepEqual(plan.lineups[4],lineup);
    assert.equal(plan.tactics[4].confirmed,false);
});
test('dynamic improvement compares the published plan, preserves fixed and completed attacks and rejects static mode',async()=>{
 const {cwlDynamicSuggestion}=await import('../public/js/cwl-tactics.js');
 const players=[{tag:'a',th:16,mapPosition:1},{tag:'b',th:16,mapPosition:2},{tag:'c',th:16,mapPosition:3},{tag:'d',th:16,mapPosition:4,attacks:[{defenderTag:'z',stars:3}]}];
 const bases=['x','y','w','z'].map((tag,i)=>({tag,th:16,mapPosition:i+1}));
 const best={a:'y',b:'x',c:'w',d:'z'};
 const odds=(tag,th,t,target)=>({distribution:best[tag]===target?[0,0,0,1]:[1,0,0,0],usage:1});
 const published={strategy:'mirror',binding:true,confirmed:true,opponentTag:'#E',updateMode:'suggest',targets:{a:'x',b:'y',c:'w',d:'z'},locks:['c']};
 const proposal=cwlDynamicSuggestion({players,bases,odds,published});
 assert.equal(proposal.after-proposal.before,6);assert.deepEqual(proposal.changes.map(c=>c.tag),['a','b']);
 assert.equal(proposal.plan.targets.c,'w');assert.equal(proposal.plan.targets.d,'z');
 assert.equal(cwlDynamicSuggestion({players,bases,odds,published:{...published,updateMode:'static'}}),null);
 assert.equal(cwlDynamicSuggestion({players,bases,odds,published:proposal.plan}),null);
});

test('target ratings penalize duplicate attacks despite a perfect personal matchup',async()=>{
 const {assessCwlTargets}=await import('../public/js/cwl-tactics.js');
 const choices=assessCwlTargets({players,bases,targets:{'#A':'#Y','#B':'#X'},odds:()=>({distribution:[0,0,0,1]}),attacker:players[0]});
 assert.equal(choices.find(c=>c.base.tag==='#X').grade,'risk');
 assert.equal(choices.find(c=>c.base.tag==='#X').delta,-3);
 assert.equal(choices.find(c=>c.base.tag==='#Y').grade,'better');
});

test('admin reminders appear for provisional releases only once enemy lineup is known, and clear after confirmation',async()=>{
 const {cwlReviewReminders,cwlReleaseConfirmed}=await import('../public/js/cwl-tactics.js');
 const now=Date.parse('2026-12-11T12:00:00Z');
 const w={ours:true,round:7,state:'preparation',startTime:'20261212T100000.000Z',endTime:'20261213T100000.000Z',teamSize:2,clan:{tag:'#OUR',members:players},opponent:{tag:'#C',name:'Enemy',members:bases}};
 const season={season:'2026-12',state:'inWar',wars:[w]};
 const t={strategy:'mirror',binding:true,confirmed:false,opponentTag:'#C',targets:{'#A':'#X'}};
 const published={lineups:{7:players.map(p=>p.tag)},tactics:{7:t}};
 const releases={'2026-12':{published}};
 assert.deepEqual(cwlReviewReminders([season],releases,'#OUR',null,now),[{season:'2026-12',round:7,opponent:'Enemy',live:false,status:'tactics-review'}]);
 assert.equal(cwlReviewReminders([{...season,wars:[{...w,opponent:{...w.opponent,members:[]}}]}],releases,'#OUR',null,now).length,0);
 assert.equal(cwlReviewReminders([{...season,wars:[{...w,state:'warEnded'}]}],releases,'#OUR',null,now).length,0);
 t.confirmed=true;
 assert.equal(cwlReleaseConfirmed(w,published),true);
 assert.equal(cwlReviewReminders([season],releases,'#OUR',null,now).length,0);
 assert.equal(cwlReviewReminders([{...season,wars:[{...w,state:'inWar',opponent:{...w.opponent,tag:'#OTHER'}}]}],releases,'#OUR',null,now).length,1);
});

test('CWL plan reminders are unique per round and stop when all attacks are finished',async()=>{
 const {cwlReviewReminders}=await import('../public/js/cwl-tactics.js');
 const now=Date.parse('2026-12-11T12:00:00Z');
 const w={ours:true,kind:'cwl',round:3,state:'inWar',startTime:'20261211T100000.000Z',endTime:'20261212T100000.000Z',teamSize:2,clan:{tag:'#OUR',attacks:0,members:players},opponent:{tag:'#C',members:bases}};
 const season={season:'2026-12',state:'inWar',wars:[w,{...w,id:'duplicate'}]};
 assert.equal(cwlReviewReminders([season],{},'#OUR',null,now).length,1);
 const done={...w,clan:{...w.clan,attacks:2,members:players.map(m=>({...m,attacks:[{stars:2}]}))}};
 assert.equal(cwlReviewReminders([{...season,wars:[done]}],{},'#OUR',null,now).length,0);
 assert.equal(cwlReviewReminders([{...season,wars:[{...w,clan:{...w.clan,members:[players[0],players[0]]}}]}],{},'#OUR',null,now).length,0);
});

test('historical CWL verdict ignores unrelated revisions but never a changed personal target',()=>{
 const war={kind:'cwl',round:1,teamSize:2,clan:{members:players},startTime:'20261211T120000.000Z',endTime:'20261212T120000.000Z',opponent:{tag:'#C',members:bases}};
 const t={binding:true,confirmed:true,strategy:'manual',opponentTag:'#C',targets:{'#A':'#X','#B':'#Y'}};
 const first={at:'2026-12-11T11:00:00Z',tactics:{1:t},lineups:{1:players.map(p=>p.tag)}};
 const second={...first,at:'2026-12-11T13:00:00Z',tactics:{1:{...t,targets:{...t.targets,'#B':'#X'}}}};
 const attack={order:1,defenderTag:'#Y'};
 assert.equal(cwlPublishedVerdict(war,'#A',attack,[first,second]),'violation');
 assert.equal(cwlPublishedVerdict(war,'#A',attack,[first,{...second,tactics:{1:{...t,targets:{'#A':'#Y'}}}}]),null);
 assert.equal(cwlPublishedVerdict(war,'#A',attack,[second,first]),null);
});
test('missing matchup model is not a zero-star tactical forecast',()=>{
 assert.equal(cwlProjectedStars(players,bases,{'#A':'#X'},()=>null),null);
});
