import {test} from 'node:test';
import assert from 'node:assert/strict';
import {optimizeCwl,bestTargets,seasonRounds,seasonRoster,nextSeason,seasonProgress,forecastOpponent,missedCwlRounds,isAutoBlocked,sortLineup} from '../public/js/cwl-planner.js';
import {validateCwlPlan} from '../worker/cwl-plans.js';
const roster=Array.from({length:50},(_,i)=>({tag:'p'+i,th:10+Math.floor(i/5),name:'Player '+i}));
const rating=(tag,th,target)=>({stars:Math.min(3,Math.max(0,2.1+(th-target)*.25+Number(tag.slice(1))*.001))});
const rounds=(size=15)=>Array.from({length:7},(_,i)=>({round:i+1,fixed:false,actual:[],targets:Array(size).fill(15),estimated:true}));
const equalRoster=roster.map(m=>({...m,th:15}));
const build=(n,size=15,more={})=>optimizeCwl({roster:equalRoster,selected:roster.slice(0,n).map(x=>x.tag),teamSize:size,minRounds:3,rounds:rounds(size),rating:()=>({stars:3}),...more});
test('15x7 slots allow all 35 equally strong selected players three attacks, deterministic no duplicates',()=>{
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
    assert.equal(r.unfilled,0);assert.ok(r.rounds.every(round=>round.stars>=round.benchmarkStars-round.limits.stars-1e-8));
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
    const league={state:'ended',group:{clans:[{tag:'x',members:[{tag:'y',name:'B',townHallLevel:18},...Array.from({length:14},(_,i)=>({tag:'z'+i,townHallLevel:15}))]}]},wars:[]};
    assert.equal(seasonRoster(clan,league)[0].tag,'y');
    assert.ok(seasonRounds(league,'x',15,roster).every(r=>r.fixed));
    assert.equal(nextSeason(new Date('2026-12-09T00:00:00Z')),'2027-01');
});

test('eight actual stars release minimum priority, low results still receive opportunities',()=>{
    const rr=rounds().map((r,i)=>i<6?{...r,fixed:true,actual:[]}:r);
    const chosen=roster.slice(0,16).map(m=>m.tag);
    const progress=Object.fromEntries(chosen.map(t=>[t,{stars:8,attacks:3,pending:0}]));
    progress.p0={stars:6,attacks:3,pending:0};
    const result=build(16,15,{rounds:rr,progress,rating:(t)=>({stars:t==='p0'?1.6:t==='p1'?1.8:3})});
    assert.ok(result.lineups[7].includes('p0'));
    assert.ok(!result.lineups[7].includes('p1'));
    progress.p0.stars=8;
    const complete=build(16,15,{rounds:rr,progress,rating:(t)=>({stars:t==='p0'?1.6:t==='p1'?1.8:3})});
    assert.ok(!complete.lineups[7].includes('p0'));
    assert.ok(complete.lineups[7].includes('p1'));
    // A replacement that crosses the sporting protection threshold is
    // blocked even when a reserve is still short of reward stars.
    progress.p0.stars=6;
    const unsafe=build(16,15,{rounds:rr,progress,rating:t=>({stars:t==='p0'?1.0:t==='p1'?1.8:3})});
    assert.ok(unsafe.rounds[0].core.includes('p1'));
    assert.ok(!unsafe.lineups[7].includes('p0'));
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
    assert.equal(actual.estimated,false);assert.equal(actual.fixed,false);assert.equal(actual.targets[0].tag,'a');
});

test('essential high-TH players stay in every available lineup even after reaching 8 stars',()=>{
    const members=Array.from({length:30},(_,i)=>({tag:'p'+i,th:i<5?17:15,name:'Player '+i}));
    const progress=Object.fromEntries(members.slice(0,5).map(m=>[m.tag,{stars:8,attacks:3,pending:0}]));
    const targets=[...Array(5).fill(17),...Array(10).fill(15)];
    const rr=rounds().map(r=>({...r,targets}));
    const result=build(30,15,{roster:members,rounds:rr,progress,rating:(_t,th,target)=>({stars:th>=target?3:1.6})});
    assert.equal(result.unfilled,0);
    for(const r of result.rounds){
        for(const m of members.slice(0,5))assert.ok(result.lineups[r.round].includes(m.tag),m.tag+' dropped');
        assert.equal(r.core.length,5);
        assert.ok(r.stars>=r.benchmarkStars-.5-1e-8);
    }
    assert.ok(result.deficits.length>0,'unrealistic quota must not override competitive strength');
});
test('all seven indispensable players are protected without a fixed core cap after eight stars',()=>{
    const members=Array.from({length:30},(_,i)=>({tag:'p'+i,th:i<7?17:15,name:'Player '+i}));
    const progress=Object.fromEntries(members.slice(0,7).map(m=>[m.tag,{stars:8,attacks:3,pending:0}]));
    const targets=[...Array(7).fill(17),...Array(8).fill(15)];
    const rr=rounds().map(r=>({...r,targets}));
    const result=build(30,15,{roster:members,rounds:rr,progress,rating:(_t,th,target)=>({stars:th>=target?3:1.6})});
    for(const r of result.rounds){
        assert.equal(r.core.length,7);
        assert.ok(members.slice(0,7).every(m=>result.lineups[r.round].includes(m.tag)));
    }
});
test('equally strong replacements rotate without losing projected team strength',()=>{
    const members=Array.from({length:20},(_,i)=>({tag:'p'+i,th:17,name:'Player '+i}));
    const progress=Object.fromEntries(members.slice(0,15).map(m=>[m.tag,{stars:8,attacks:3,pending:0}]));
    const rr=rounds().map((r,i)=>i<6?{...r,fixed:true,actual:[]}:r);
    const result=build(20,15,{roster:members,rounds:rr,progress,rating:()=>({stars:3})});
    assert.equal(result.rounds[0].core.length,0);
    assert.ok(members.slice(15).every(m=>result.lineups[7].includes(m.tag)));
    assert.equal(result.rounds[0].stars,45);
});
test('many small substitutions cannot collectively exceed the round rotation budget',()=>{
    const members=Array.from({length:30},(_,i)=>({tag:'p'+i,th:16,name:'Player '+i}));
    const progress=Object.fromEntries(members.slice(0,15).map(m=>[m.tag,{stars:8,attacks:3,pending:0}]));
    const rr=rounds().map((r,i)=>i<6?{...r,fixed:true,actual:[]}:r);
    const result=build(30,15,{roster:members,rounds:rr,progress,rating:tag=>({stars:Number(tag.slice(1))<15?3:2.85})});
    const last=result.rounds[0];
    assert.ok(last.stars>=last.benchmarkStars-last.limits.stars-1e-8);
    assert.ok(result.lineups[7].some(t=>Number(t.slice(1))>=15),'safe rotations remain possible');
});
test('unavailable essential players are never forced into a lineup',()=>{
    const members=Array.from({length:16},(_,i)=>({tag:'p'+i,th:i===0?18:15,name:'Player '+i}));
    const result=build(16,15,{roster:members,unavailable:{p0:[2]},rating:(_t,th)=>({stars:th===18?3:2})});
    assert.ok(result.lineups[1].includes('p0'));
    assert.ok(!result.lineups[2].includes('p0'));
    assert.equal(result.lineups[2].length,15);
});

test('a high TH is defended as a roster strength advantage even with equal attack estimates',()=>{
    const members=Array.from({length:20},(_,i)=>({tag:'p'+i,th:i<5?18:15,name:'Player '+i}));
    const progress=Object.fromEntries(members.slice(0,5).map(m=>[m.tag,{stars:8,attacks:3,pending:0}]));
    const result=build(20,15,{roster:members,progress,rating:()=>({stars:3})});
    assert.ok(result.rounds.every(r=>members.slice(0,5).every(m=>result.lineups[r.round].includes(m.tag))));
});

test('only confirmed ended own CWL misses exclude automatic selection; manual reinstatement is round-specific',()=>{
    const members=Array.from({length:16},(_,i)=>({tag:'p'+i,th:i===0?18:15,name:'Player '+i}));
    const war=(round,state,opts={})=>({ours:true,round,state,teamSize:15,clan:{tag:'own',attacks:14,members:members.slice(0,15).map((m,i)=>({tag:m.tag,attacks:i?[{stars:3,destructionPercentage:100}]:[]}))},...opts});
    const season={wars:[war(1,'warEnded'),war(1,'warEnded'),war(2,'inWar'),war(3,'warEnded',{finalizedFromWarLog:true}),war(4,'warEnded',{ours:false}),war(5,'warEnded',{teamSize:30})]};
    const misses=missedCwlRounds(season,'own');
    assert.deepEqual(misses,{p0:[1]});
    const rr=rounds();rr[0]={...rr[0],fixed:true,actual:members.slice(0,15).map(m=>m.tag)};
    const opts={roster:members,rounds:rr,missedRounds:misses,rating:(_t,th)=>({stars:th===18?3:2})};
    const excluded=build(16,15,opts);
    assert.ok(excluded.lineups[1].includes('p0'),'actual lineup must not change');
    assert.ok(Object.entries(excluded.lineups).filter(([r])=>r!=='1').every(([,a])=>!a.includes('p0')));
    const reinstated=build(16,15,{...opts,reinstatedMisses:{p0:[1]}});
    assert.ok(Object.values(reinstated.lineups).every(a=>a.includes('p0')));
    const again=build(16,15,{...opts,missedRounds:{p0:[1,2]},reinstatedMisses:{p0:[1]}});
    assert.ok(!again.lineups[7].includes('p0'));
    assert.equal(isAutoBlocked('p0',{p0:[1,2]},{p0:[1]}),true);
    assert.equal(isAutoBlocked('p0',{p0:[1]},{p0:[1]}),false);
});
test('reinstatement is persisted in the plan and invalid player or round is rejected',()=>{
    const selected=roster.slice(0,15).map(m=>m.tag);
    const plan={teamSize:15,minRounds:3,selected,unavailable:{},lineups:{1:selected},reinstatedMisses:{p0:[3,1,1]}};
    assert.deepEqual(validateCwlPlan(plan,roster,{},15).reinstatedMisses,{p0:[1,3]});
    assert.throws(()=>validateCwlPlan({...plan,reinstatedMisses:{p49:[1]}},roster,{},15),/reinstatement/);
    assert.throws(()=>validateCwlPlan({...plan,reinstatedMisses:{p0:[8]}},roster,{},15),/reinstatement/);
});
test('generated rosters use descending TH and alphabetical ties rather than tag order',()=>{
    const result=build(30,15,{roster});
    const th=new Map(roster.map(m=>[m.tag,m.th]));
    for(const a of Object.values(result.lineups)){
        assert.deepEqual(a,sortLineup(a,roster));
        assert.ok(a.every((t,i)=>!i||th.get(t)<=th.get(a[i-1])));
    }
});

test('marginal replacements rotate across the season while irreplaceable high TH stays',()=>{
    const members=Array.from({length:20},(_,i)=>({tag:'p'+i,th:i<3?17:i<12?15:14,name:'Player '+i}));
    const rr=rounds().map(r=>({...r,source:'own',targets:[17,17,17,...Array(9).fill(15),...Array(3).fill(14)]}));
    const result=build(20,15,{roster:members,rounds:rr,rating:(_t,th,target)=>({stars:Math.min(3,2.7+.17*(th-target))})});
    assert.ok(Object.values(result.counts).every(n=>n>=3),JSON.stringify(result.counts));
    for(const r of result.rounds){
        assert.ok(members.slice(0,3).every(m=>result.lineups[r.round].includes(m.tag)));
        assert.ok(r.stars>=r.benchmarkStars-r.limits.stars-1e-8);
        assert.ok(result.lineups[r.round].reduce((n,t)=>n+members.find(m=>m.tag===t).th,0)>=r.benchmarkTh-r.limits.th);
    }
});
test('rotation budget contracts against a known comparable or stronger opponent',()=>{
    const members=Array.from({length:20},(_,i)=>({tag:'p'+i,th:15,name:'Player '+i}));
    const rr=rounds().map((r,i)=>({...r,source:i===0?'group':'own',targets:Array(15).fill(i===0?16:15)}));
    const result=build(20,15,{roster:members,rounds:rr,rating:t=>({stars:Number(t.slice(1))<15?3:2.7})});
    assert.deepEqual(result.rounds[0].limits,{stars:1,th:4});
    assert.deepEqual(result.rounds[1].limits,{stars:1.5,th:6});
    assert.ok(result.rounds.every(r=>r.stars>=r.benchmarkStars-r.limits.stars-1e-8));
});
test('swap indicator compares whole roster, defense margin and remaining reward stars',async()=>{
 const {assessCwlSwap}=await import('../public/js/cwl-planner.js');
 const a={tag:'a',th:15},b={tag:'b',th:16},c={tag:'c',th:17};
 const rating=(tag,th)=>({stars:th/10});
 rating.opponentRating=()=> (tag,th,target)=>({stars:3-target/10});
 const round={targets:[15,16],scenarios:[{tag:'enemy',players:[{tag:'x',th:15},{tag:'y',th:16}]}]};
 const result=assessCwlSwap({lineup:[a,b],out:a,incoming:c,round,teamSize:2,rating,progress:{c:{stars:5}}});
 assert.equal(result.grade,'better');assert.ok(Math.abs(result.starDelta-.2)<1e-8);assert.ok(Math.abs(result.marginDelta-.4)<1e-8);assert.equal(result.rewardLeft,3);
 const protectedResult=assessCwlSwap({lineup:[a,b],out:a,incoming:c,round,teamSize:2,rating,protection:{core:['a'],benchmark:{stars:3.1,th:31},limits:{stars:1,th:4}}});
 assert.equal(protectedResult.grade,'risk');
});

test('single-day optimization preserves all other plans and prioritizes players with unmet reward opportunities',()=>{
 const rr=rounds(2).slice(0,3);
 rr[0]={...rr[0],fixed:true,actual:['p0','p1']};
 const existing={1:['p0','p1'],2:['p0','p1'],3:['p0','p1']};
 const result=build(4,2,{rounds:rr,minRounds:2,onlyRound:3,existingLineups:existing,progress:{p0:{stars:8},p1:{stars:8}},lineupLocks:{3:['p2']}});
 assert.deepEqual(result.lineups[1],existing[1]);
 assert.deepEqual(result.lineups[2],existing[2]);
 assert.deepEqual(result.lineups[3],['p2','p3']);
 assert.equal(result.counts.p0,2);
 assert.equal(result.counts.p2,1);
});

test('war day planning requires a registered or explicitly confirmed matching roster',async()=>{
 const {cwlPlanningGate}=await import('../public/js/cwl-planner.js');
 const selected=Array.from({length:15},(_,i)=>'p'+i),base={clanTag:'#OWN',teamSize:15,selected};
 assert.equal(cwlPlanningGate(base).open,false);
 const manualRoster={teamSize:15,tags:selected.slice()};
 assert.equal(cwlPlanningGate({...base,manualRoster}).source,'manual');
 assert.equal(cwlPlanningGate({...base,manualRoster,selected:selected.slice(1)}).open,false);
 assert.equal(cwlPlanningGate({...base,manualRoster,teamSize:30}).open,false);
 const group={clans:[{tag:'#OWN',members:selected.map(tag=>({tag}))}]};
 assert.equal(cwlPlanningGate({...base,group}).source,'api');
 assert.equal(cwlPlanningGate({...base,group:{clans:[{tag:'#OTHER',members:group.clans[0].members}]}}).open,false);
});

test('official API roster replaces manual roster and preserves only eligible planning data',async()=>{
 const {reconcileRegisteredRoster}=await import('../public/js/cwl-planner.js');
 const manual={selected:['a','b'],manualRoster:{tags:['a','b'],teamSize:2},unavailable:{a:[1],b:[2]},reinstatedMisses:{b:[1]},lineups:{1:['a','b']},lineupLocks:{1:['a','b']},tactics:{1:{targets:{a:'x',b:'y'},locks:['b']}}};
 const group={clans:[{tag:'#OWN',members:[{tag:'a'},{tag:'c'}]}]};
 const next=reconcileRegisteredRoster(manual,'#OWN',group);
 assert.deepEqual(next.selected,['a','c']);assert.equal(next.manualRoster,null);
 assert.deepEqual(next.unavailable,{a:[1]});assert.deepEqual(next.lineups,{1:['a']});
 assert.deepEqual(next.lineupLocks,{1:['a']});assert.deepEqual(next.tactics[1].targets,{a:'x'});
 assert.deepEqual(next.tactics[1].locks,[]);assert.equal(reconcileRegisteredRoster(next,'#OWN',group),next);
});

test('later official roster changes reconcile drafts without disturbing completed rounds or valid subsets',async()=>{
 const {reconcileRegisteredRoster}=await import('../public/js/cwl-planner.js');
 const plan={teamSize:2,selected:['a','b'],lineups:{1:['a','b'],2:['a','b']},tactics:{2:{targets:{b:'x'},locks:['b']}}};
 const group={clans:[{tag:'C',members:[{tag:'a'},{tag:'c'},{tag:'d'}]}]};
 const next=reconcileRegisteredRoster(plan,'C',group,{1:{state:'warEnded'}});
 assert.deepEqual(next.selected,['a','c','d']);assert.deepEqual(next.lineups,{1:['a','b'],2:['a']});
 assert.deepEqual(next.tactics[2].targets,{});
 const subset={...next,selected:['a','c']};
 assert.equal(reconcileRegisteredRoster(subset,'C',group),subset);
});
