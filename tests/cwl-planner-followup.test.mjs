import test from 'node:test';
import assert from 'node:assert/strict';
import {assessCwlSwap,completeCwlLineups,cwlPlanWritePayload} from '../public/js/cwl-planner.js';
import {cwlTacticAfterSwap,cwlTacticPlan,cwlProjectedStars,assessCwlTargets,cwlReleaseStatus} from '../public/js/cwl-tactics.js';
import {validateCwlPlan,releaseCwlRound,CWL_PLAN_BODY_LIMIT} from '../worker/cwl-plans.js';
import {cwlRoundReleaseLabel} from '../public/js/views/cwlRoundNav.js';
const players=['a','b','c','d'].map((tag,i)=>({tag,name:tag,th:17,mapPosition:i+1}));
const bases=['x','y'].map((tag,i)=>({tag,th:17,mapPosition:i+1}));
const odds=(tag,_,__,target)=>({distribution:tag==='c'&&target==='x'?[0,1,0,0]:[0,0,0,1]});
const rating=()=>({stars:3});
test('swap uses the actual locked strategy and keeps it when accepting the replacement',()=>{
 const [a,b,c]=players, lineup=[a,b], round={targets:[17,17]};
 const plan=cwlTacticPlan({players:lineup,bases,odds,opponentTag:'e',settings:{strategy:'manual',opponentTag:'e',targets:{a:'x',b:'y'},locks:['a','b']}});
 const nextPlan=cwlTacticAfterSwap(plan,'a','c');
 assert.deepEqual(nextPlan.targets,{b:'y',c:'x'});
 assert.deepEqual(nextPlan.locks,['b','c']);
 const score=members=>cwlProjectedStars(members,bases,cwlTacticPlan({players:members,bases,odds,opponentTag:'e',settings:nextPlan}).targets,odds);
 const result=assessCwlSwap({lineup,out:a,incoming:c,round,teamSize:2,rating,tactical:{before:6,score,round}});
 assert.equal(result.starDelta,-2);assert.equal(result.grade,'risk');
 const missing=assessCwlSwap({lineup,out:a,incoming:c,round,teamSize:2,rating,tactical:{before:null,score:()=>null,round}});
 assert.equal(missing.starDelta,null);assert.equal(missing.grade,'unknown');
 assert.deepEqual(plan.targets,{a:'x',b:'y'});
});
test('target assessment uses strategy-adjusted assignments, not impossible duplicate predictions',()=>{
 const [a,b]=players;
 const settings={strategy:'max',opponentTag:'e',targets:{a:'x',b:'y'},locks:[]};
 const choices=assessCwlTargets({players:[a,b],bases,odds,targets:settings.targets,attacker:a,candidatePlan:target=>cwlTacticPlan({players:[a,b],bases,odds,opponentTag:'e',settings:{...settings,targets:{...settings.targets,a:target},locks:['a']}}).targets});
 assert.equal(choices.find(c=>c.base.tag==='y').score,6);
});
test('only missing future rosters are completed; existing lineup and fixed rounds survive',()=>{
 const rounds=Array.from({length:7},(_,i)=>({round:i+1,targets:[17,17],fixed:i<3,actual:i<3?['a','b']:[]}));
 const existing={1:['a','b'],2:['b','c'],3:['a','c'],4:['a','d'],5:['b'],6:[],7:[]};
 const options={roster:players,selected:players.map(p=>p.tag),teamSize:2,minRounds:3,rounds,rating,unavailable:{a:[6],b:[7]},progress:{},lineupLocks:{}};
 const complete=completeCwlLineups(options,existing);
 for(const r of [1,2,3,4])assert.deepEqual(complete[r],existing[r]);
 assert.ok(complete[5].includes('b'));
 assert.ok(!complete[6].includes('a')&&!complete[7].includes('b'));
 assert.ok(Object.values(complete).every(a=>a.length===2));
 const shortage=completeCwlLineups({...options,unavailable:{a:[7],b:[7],c:[7]}},existing);
 assert.equal(shortage[7].length,1);
 assert.deepEqual(existing[7],[]);
});
test('all later rounds release independently without confirmed enemy and remain nonbinding',()=>{
 const own=Array.from({length:15},(_,i)=>({tag:'p'+i}));
 const teamSize=15,selected=own.map(p=>p.tag),lineups={5:selected,6:selected,7:selected};
 const tactics=Object.fromEntries([5,6,7].map(r=>[r,{strategy:'mirror',binding:true,opponentTag:null,targets:{},locks:[]}]));
 const plan=validateCwlPlan({teamSize,selected,lineups,tactics,minRounds:3,unavailable:{}},own,{},teamSize);
 let published;
 for(const round of [5,6,7]){
  published=releaseCwlRound(plan,published,{round,kind:'round'},{},'2026-12-12T00:00:00Z');
  assert.equal(published.tactics[round].confirmed,false);
  assert.equal(cwlReleaseStatus(undefined,published,round),'provisional');
 }
 assert.equal(cwlRoundReleaseLabel('provisional'),'Plan vorl.');
 assert.equal(cwlRoundReleaseLabel('lineup'),'Kader vorl.');
 assert.equal(cwlRoundReleaseLabel('tactics-review'),'Ziele prüfen');
});
test('a partial preparation opponent accepts registered forecast targets, never confirms them',()=>{
 const own=Array.from({length:15},(_,i)=>({tag:'p'+i})),enemy=Array.from({length:15},(_,i)=>({tag:'e'+i}));
 const selected=own.map(p=>p.tag),t={strategy:'manual',binding:true,opponentTag:'E',targets:{p0:'e14'},locks:['p0']};
 const body={teamSize:15,selected,lineups:{4:selected},tactics:{4:t},minRounds:3,unavailable:{}};
 const war={state:'preparation',round:4,teamSize:15,clan:{members:own},opponent:{tag:'E',members:enemy.slice(0,1)}};
 const plan=validateCwlPlan(body,own,{},15,{4:war},{clans:[{tag:'E',members:enemy}]});
 assert.equal(plan.tactics[4].confirmed,false);
 assert.equal(releaseCwlRound(plan,null,{round:4,kind:'round'},{4:war},'2026-12-12T00:00:00Z').tactics[4].confirmed,false);
});

test('every preparation round and all subsequent open days can be filled and released, regardless of calendar progress',()=>{
 const own=Array.from({length:16},(_,i)=>({tag:'p'+i,th:17,name:'Player '+i}));
 const enemy=Array.from({length:15},(_,i)=>({tag:'e'+i,th:17}));
 const teamSize=15,selected=own.map(p=>p.tag),actual=selected.slice(0,teamSize);
 for(let prep=1;prep<=7;prep++){
  const rounds=Array.from({length:7},(_,i)=>({round:i+1,targets:Array(teamSize).fill(17),fixed:i+1<prep,actual:i+1<prep?actual:[]}));
  const existing=Object.fromEntries(rounds.map(r=>[r.round,r.fixed?actual:r.round===prep?actual.slice(1):[]]));
  const lineups=completeCwlLineups({roster:own,selected,teamSize,rounds,rating,minRounds:3},existing);
  assert.ok(Object.values(lineups).every(l=>l.length===teamSize));
  for(let r=1;r<prep;r++)assert.deepEqual(lineups[r],existing[r]);
  const tactics=Object.fromEntries(rounds.filter(r=>!r.fixed).map(r=>[r.round,{strategy:'mirror',binding:true,opponentTag:r.round===prep?'E':null,targets:{},locks:[],confirmed:false}]));
  const wars={[prep]:{state:'preparation',round:prep,teamSize,clan:{members:own.slice(0,15)},opponent:{tag:'E',members:enemy.slice(0,1)}}};
  const plan=validateCwlPlan({teamSize,selected,lineups,tactics,minRounds:3,unavailable:{}},own,{},teamSize,wars,{clans:[{tag:'E',members:enemy}]});
  let released;
  for(let r=prep;r<=7;r++){
   released=releaseCwlRound(plan,released,{round:r,kind:'round'},wars,'2026-12-12T00:00:00Z');
   assert.equal(released.tactics[r].confirmed,false);
  }
  assert.throws(()=>releaseCwlRound(plan,null,{round:prep,kind:'round'},{[prep]:{...wars[prep],state:'inWar'}},'2026-12-12T00:00:00Z'),/confirmed/);
  assert.throws(()=>releaseCwlRound(plan,null,{round:prep,kind:'round'},{[prep]:{state:'warEnded'}},'2026-12-12T00:00:00Z'),/Completed/);
 }
});


test('large saved publication history never becomes part of the next write; full 30v30 planning fits the CWL endpoint limit',async()=>{
 const {readJson}=await import('../worker/plans.js');
 const selected=Array.from({length:50},(_,i)=>'#'+String(i).padStart(14,'P'));
 const lineup=selected.slice(0,30),lineups=Object.fromEntries(Array.from({length:7},(_,i)=>[i+1,lineup]));
 const tactics=Object.fromEntries(Array.from({length:7},(_,i)=>[i+1,{strategy:'manual',binding:true,updateMode:'static',opponentTag:'#RIVAL',confirmed:false,targets:Object.fromEntries(lineup.map((tag,j)=>[tag,'#'+String(j).padStart(14,'Q')])),locks:lineup}]));
 const draft={teamSize:30,minRounds:3,selected,lineups,tactics,lineupLocks:lineups,unavailable:Object.fromEntries(selected.map(tag=>[tag,[1,2,3,4,5,6,7]])),reinstatedMisses:{},publicationHistory:Array.from({length:100},()=>({lineups,tactics})),published:{lineups,tactics},expectedRevision:10,release:{round:6,kind:'round'}};
 const payload=cwlPlanWritePayload(draft);
 assert.equal(Object.hasOwn(payload,'publicationHistory'),false);
 assert.equal(Object.hasOwn(payload,'published'),false);
 assert.deepEqual(payload.release,{round:6,kind:'round'});
 const body=JSON.stringify(payload), request=value=>new Request('https://test.example/plan',{method:'PUT',headers:{'Content-Type':'application/json'},body:value});
 assert.ok(Buffer.byteLength(body)>16*1024);
 assert.deepEqual(JSON.parse(body),await readJson(request(body),CWL_PLAN_BODY_LIMIT));
 await assert.rejects(readJson(request(body)),{status:413});
 await assert.rejects(readJson(request(JSON.stringify({x:'x'.repeat(CWL_PLAN_BODY_LIMIT)})),CWL_PLAN_BODY_LIMIT),{status:413});
});
