import {test} from 'node:test';
import assert from 'node:assert/strict';
import {releaseCwlRound} from '../worker/cwl-plans.js';
const at='2026-12-11T00:00:00Z',teamSize=15,players=Array.from({length:15},(_,i)=>'p'+i),old=players.slice(),next=[...players.slice(1),'p15'];
const t={confirmed:true,opponentTag:'#E',strategy:'manual',binding:true,targets:{p1:'e1'},locks:[]};
const plan={teamSize,lineups:{3:old,4:next,5:old},tactics:{3:t,4:t,5:t}};
const prior={teamSize,lineups:{3:old,4:old},tactics:{3:t,4:t},at};
test('lineup release only replaces selected round, withdrawing incompatible targets',()=>{
 const r=releaseCwlRound(plan,prior,{round:4,kind:'lineup'},{4:{state:'preparation'}},at);
 assert.deepEqual(r.lineups[3],old);assert.deepEqual(r.tactics[3],t);assert.deepEqual(r.lineups[4],next);assert.equal(r.tactics[4],undefined);assert.equal(r.lineups[5],undefined);
 const p=releaseCwlRound(plan,r,{round:4,kind:'tactics'},{4:{state:'preparation'}},at);
 assert.equal(p.tactics[4].confirmed,false);assert.equal(p.rounds[4].tacticsAt,at);assert.deepEqual(p.tactics[3],t);
});
test('tactical release requires same published lineup and confirmed active opponent',()=>{
 assert.throws(()=>releaseCwlRound(plan,prior,{round:4,kind:'tactics'},{4:{state:'preparation'}},at),/lineup/);
 assert.throws(()=>releaseCwlRound(plan,prior,{round:3,kind:'tactics'},{3:{state:'warEnded'}},at),/Completed/);
 assert.equal(releaseCwlRound(plan,prior,{round:3,kind:'tactics'},{},at).tactics[3].confirmed,false);
});
test('future lineup can be released without enemy data, privately edited and released again',()=>{
 const first=releaseCwlRound(plan,null,{round:4,kind:'lineup'},{},at);
 assert.deepEqual(first.lineups[4],next);
 const edited={...plan,lineups:{...plan.lineups,4:old}};
 assert.deepEqual(first.lineups[4],next);
 const second=releaseCwlRound(edited,first,{round:4,kind:'lineup'},{},'2026-12-11T01:00:00Z');
 assert.deepEqual(second.lineups[4],old);assert.equal(second.tactics[4],undefined);
 assert.deepEqual(first.lineups[4],next);
});
test('confirmed round publishes both parts atomically, unrelated rounds remain unchanged',()=>{
 const result=releaseCwlRound(plan,prior,{round:4,kind:'round'},{4:{state:'preparation'}},at);
 assert.deepEqual(result.lineups[4],next);assert.equal(result.tactics[4].confirmed,false);
 assert.deepEqual(result.lineups[3],old);assert.deepEqual(result.tactics[3],t);
 assert.equal(releaseCwlRound(plan,prior,{round:4,kind:'round'},{},at).tactics[4].confirmed,false);
});
test('preparation allows provisional tactics for published planned lineup; live rejects provisional',()=>{
 const provisional={...t,confirmed:false};
 const draft={...plan,tactics:{...plan.tactics,4:provisional}};
 const w={state:'preparation',opponent:{tag:'#E',members:players}};
 const r=releaseCwlRound(draft,prior,{round:4,kind:'round'},{4:w},at);
 assert.deepEqual(r.lineups[4],next);assert.equal(r.tactics[4].confirmed,false);
 assert.throws(()=>releaseCwlRound(draft,r,{round:4,kind:'round'},{4:{...w,state:'inWar'}},at),/confirmed/);
});

test('battle release validates complete actual opponent rather than trusting a draft flag',()=>{
 const enemy=players.map((_,i)=>({tag:'e'+i}));
 const w={state:'inWar',round:3,teamSize,clan:{members:old.map(tag=>({tag}))},opponent:{tag:'#E',members:enemy}};
 assert.equal(releaseCwlRound(plan,prior,{round:3,kind:'round'},{3:w},at).tactics[3].confirmed,true);
 assert.throws(()=>releaseCwlRound(plan,prior,{round:3,kind:'round'},{3:{...w,opponent:{...w.opponent,members:[...enemy.slice(1),enemy[1]]}}},at),/confirmed/);
 assert.throws(()=>releaseCwlRound(plan,prior,{round:3,kind:'lineup'},{3:{...w,endTime:'20261210T000000.000Z'}},at),/Completed/);
});
