import {test} from 'node:test';
import assert from 'node:assert/strict';
import {optimizeCwl,bestTargets,seasonRounds,seasonRoster,nextSeason,seasonProgress,forecastOpponent} from '../public/js/cwl-planner.js';
import {validateCwlPlan} from '../worker/cwl-plans.js';
const roster=Array.from({length:50},(_,i)=>({tag:'p'+i,th:10+Math.floor(i/5),name:'Player '+i}));
const rating=(tag,th,target)=>({stars:Math.min(3,Math.max(0,2.1+(th-target)*.25+Number(tag.slice(1))*.001))});
const rounds=(size=15)=>Array.from({length:7},(_,i)=>({round:i+1,fixed:false,actual:[],targets:Array(size).fill(15),estimated:true}));
const build=(n,size=15,more={})=>optimizeCwl({roster,selected:roster.slice(0,n).map(x=>x.tag),teamSize:size,minRounds:3,rounds:rounds(size),rating:()=>({stars:3}),...more});
test('15x7 slots prioritize a minimum of 3 for all 35 selected, deterministic no duplicates',()=>{
    const result=build(35);
    assert.deepEqual(result.deficits,[]);assert.equal(result.unfilled,0);
    for(const a of Object.values(result.lineups)){assert.equal(a.length,15);assert.equal(new Set(a).size,15);}
    assert.ok(Object.values(result.counts).every(n=>n===3));
    assert.deepEqual(build(35).lineups,result.lineups);
});
test('impossible quota is reported exactly; empty places and availability are respected',()=>{
    const result=build(36);
    assert.equal(result.deficits.reduce((s,d)=>s+d.missing,0),3);
    assert.ok(Object.values(result.counts).every(n=>n>=2));
    const small=build(10,15,{unavailable:{p0:[1,2,3,4,5,6,7]}});
    assert.equal(small.unfilled,42);
    assert.equal(small.counts.p0,0);
    assert.ok(Object.values(small.lineups).every(a=>!a.includes('p0')));
});
test('fixed rounds count actual opportunities; locks and opponent matchup assignment',()=>{
    const rr=rounds();rr[0]={...rr[0],fixed:true,actual:roster.slice(0,15).map(m=>m.tag)};
    const progress=Object.fromEntries(rr[0].actual.map(t=>[t,{stars:3,attacks:1,pending:0}]));
    const result=build(25,15,{rounds:rr,progress,unavailable:{p0:[2,3]}});
    assert.deepEqual(result.lineups[1],rr[0].actual);
    assert.ok(!result.lineups[2].includes('p0')&&!result.lineups[3].includes('p0'));
    assert.equal(result.deficits.length,0);
    const targets=bestTargets([{tag:'p1',th:10},{tag:'p2',th:17}],[17,10],rating);
    assert.equal(targets.assignments.find(a=>a.tag==='p1').target,10);
    assert.equal(targets.assignments.find(a=>a.tag==='p2').target,17);
});
test('30v30 works and prioritizes stronger players after quotas are filled',()=>{
    const r=build(50,30,{rating:(tag)=>({stars:2.7+Number(tag.slice(1))*.006})});
    assert.equal(r.unfilled,0);assert.equal(r.deficits.length,0);
    assert.ok(r.counts.p49>=r.counts.p0);
});
test('server strips actual round edits, rejects unavailable and repeated tags and uses registered league roster',()=>{
    const chosen=roster.slice(0,15).map(m=>m.tag);
    const body={teamSize:15,minRounds:3,selected:chosen,unavailable:{p0:[2]},lineups:{1:chosen,2:chosen.slice(1)}};
    const fixed={1:['p49']};
    assert.deepEqual(validateCwlPlan(body,roster,fixed,15).lineups[1],['p49']);
    assert.throws(()=>validateCwlPlan({...body,lineups:{2:chosen}},roster,fixed,15),/unavailable/);
    assert.throws(()=>validateCwlPlan({...body,lineups:{2:['p1','p1']}},roster,fixed,15),/size/);
    const clan={tag:'x',memberList:[{tag:'x',name:'A',townHallLevel:17}]};
    const league={state:'ended',group:{clans:[{tag:'x',members:[{tag:'y',name:'B',townHallLevel:18}]}]},wars:[]};
    assert.equal(seasonRoster(clan,league)[0].tag,'y');
    assert.ok(seasonRounds(league,'x',15,roster).every(r=>r.fixed));
    assert.equal(nextSeason(new Date('2026-12-09T00:00:00Z')),'2027-01');
});

test('eight actual stars release minimum priority, low results still receive opportunities',()=>{
    const rr=rounds().map((r,i)=>i<6?{...r,fixed:true,actual:[]}:r);
    const chosen=roster.slice(0,16).map(m=>m.tag);
    const progress=Object.fromEntries(chosen.map(t=>[t,{stars:8,attacks:3,pending:0}]));
    progress.p0={stars:6,attacks:3,pending:0};
    const result=build(16,15,{rounds:rr,progress,rating:(t)=>({stars:t==='p0'?1.5:t==='p1'?1.8:3})});
    assert.ok(result.lineups[7].includes('p0'));
    assert.ok(!result.lineups[7].includes('p1'));
    progress.p0.stars=8;
    const complete=build(16,15,{rounds:rr,progress,rating:(t)=>({stars:t==='p0'?1.5:t==='p1'?1.8:3})});
    assert.ok(!complete.lineups[7].includes('p0'));
    assert.ok(complete.lineups[7].includes('p1'));
});
test('season progress counts only own earned stars, not open or missed attacks',()=>{
    const war=(state,attacks)=>({ours:true,state,clan:{tag:'own',members:[{tag:'p0',attacks}]}});
    const p=seasonProgress({wars:[war('warEnded',[{stars:3}]),war('warEnded',[{stars:2}]),war('warEnded',[]),war('inWar',[]),{...war('warEnded',[{stars:3}]),ours:false}]},'own');
    assert.deepEqual(p.p0,{stars:5,attacks:2,pending:1,appearances:4});
});
test('future opponents are forecast separately with observed selection and actual matchups replace prediction',()=>{
    const clan={tag:'enemy',name:'Enemy',members:[{tag:'a',townHallLevel:17},{tag:'b',townHallLevel:17}]};
    const observed={round:1,ours:false,clan:{tag:'enemy',members:[{tag:'b',townhallLevel:17,attacks:[{stars:3}]}]},opponent:{tag:'other'}};
    assert.equal(forecastOpponent(clan,[observed],1,2)[0].tag,'b');
    const s={group:{clans:[{tag:'own'},clan]},wars:[observed]};
    const r=seasonRounds(s,'own',1,roster)[1];
    assert.equal(r.scenarios[0].players[0].tag,'b');
    assert.equal(r.opponent,'Enemy');
    const known={round:2,ours:true,state:'preparation',clan:{tag:'own',members:[{tag:'p0'}]},opponent:{tag:'enemy',members:[{tag:'a',townhallLevel:17,mapPosition:1}]}};
    const actual=seasonRounds({...s,wars:[observed,known]},'own',1,roster)[1];
    assert.equal(actual.estimated,false);assert.equal(actual.fixed,true);assert.equal(actual.targets[0].tag,'a');
});
