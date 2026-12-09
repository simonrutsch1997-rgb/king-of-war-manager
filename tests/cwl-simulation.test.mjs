import {test} from 'node:test';
import assert from 'node:assert/strict';
import {simulateCwl,sampleSchedule} from '../public/js/cwl-simulation.js';
import {completedAttackHistory} from '../public/js/matchup-history.js';
const now=Date.UTC(2026,11,8,12),members=(tag,th=17)=>Array.from({length:15},(_,i)=>({tag:tag+i,name:tag+i,townHallLevel:th,th}));
const clans=['A','B','C','D'].map(tag=>({tag,name:tag,members:members(tag)}));
const knownWar=(a,b,round,starsA,starsB)=>({id:a+b,round,kind:'cwl',state:'warEnded',teamSize:15,startTime:'20261205T000000.000Z',endTime:'20261206T000000.000Z',clan:{tag:a,stars:starsA,destructionPercentage:starsA/45*100},opponent:{tag:b,stars:starsB,destructionPercentage:starsB/45*100}});
const season=(wars=[])=>({season:'2026-12',group:{clans,rounds:[{},{},{}]},wars});
const base={ownTag:'A',roster:members('A'),lineups:Object.fromEntries([1,2,3].map(r=>[r,members('A').map(m=>m.tag)])),teamSize:15,now,sims:150};
test('schedule honors known pairings and gives every clan exactly one unique opponent per round',()=>{
    const known=[knownWar('A','B',1,30,20),knownWar('C','D',1,40,30)];
    const s=sampleSchedule(clans.map(c=>c.tag),known,3,()=>.42);
    assert.ok(s);assert.deepEqual(s[0],[['A','B'],['C','D']]);
    assert.equal(new Set(s.flat().map(p=>p.slice().sort().join('|'))).size,6);
    for(const rd of s)assert.equal(new Set(rd.flat()).size,4);
});
test('ended fixtures and league bonus are preserved exactly, even without attack details',()=>{
    const wars=[knownWar('A','B',1,45,40),knownWar('C','D',1,40,39),knownWar('A','C',2,45,35),knownWar('B','D',2,30,30),knownWar('A','D',3,45,45),knownWar('B','C',3,42,40)];
    const sim=simulateCwl({...base,season:season(wars)});
    assert.equal(sim.complete,true);assert.equal(sim.observedMatches,6);
    const a=sim.standings.find(r=>r.tag==='A');
    assert.equal(a.stars.mean,155);assert.equal(a.wins.mean,2);assert.equal(a.pFirst,1);
    assert.equal(sim.rounds[0].pWin,1);assert.equal(sim.rounds[2].pDraw,1);
});
function partial(a,b,stars=3){
    const x=members(a),y=members(b);
    const side={tag:a,members:x,attacks:5,stars:5*stars,destructionPercentage:5*(stars===3?100:60)/15};
    for(let i=0;i<5;i++)x[i].attacks=[{defenderTag:y[i].tag,stars,destructionPercentage:stars===3?100:60}];
    return {id:a+b,round:1,kind:'cwl',state:'inWar',teamSize:15,startTime:'20261208T000000.000Z',endTime:'20261209T000000.000Z',clan:side,opponent:{tag:b,members:y,attacks:0,stars:0,destructionPercentage:0}};
}
test('live foreign attacks update the learned evidence without recording remaining attacks as no-shows',()=>{
    const w=partial('C','D');
    const h=completedAttackHistory([w,w],'20261208T120000.000Z',{includeLive:true});
    assert.equal(h.attacks.length,5);assert.equal(h.appearances.length,0);
    assert.equal(completedAttackHistory([w],'20261208T120000.000Z').attacks.length,0);
    const high=simulateCwl({...base,season:season([w])}),low=simulateCwl({...base,season:season([partial('C','D',1)])});
    assert.equal(high.complete,true);assert.ok(high.form.C.skill>low.form.C.skill);assert.ok(high.standings.find(r=>r.tag==='C').stars.mean>low.standings.find(r=>r.tag==='C').stars.mean);
});
test('current real stars cannot disappear; do not generate complete standings with incomplete own roster',()=>{
    const w=partial('A','B');
    const sim=simulateCwl({...base,season:season([w])});
    assert.ok(sim.rounds[0].us.lo>=15);assert.ok(sim.rounds[0].us.hi<=45);
    const noPlan=simulateCwl({...base,lineups:{},season:season([w])});
    assert.equal(noPlan.complete,false);assert.equal(noPlan.standings.length,0);assert.equal(noPlan.rounds[0].available,true);
});
test('invalid known fixture schedule or missing clan group is not invented',()=>{
    assert.ok(simulateCwl({...base,season:null}).reason);
    assert.ok(simulateCwl({...base,season:season([knownWar('A','B',1,40,30),knownWar('A','C',1,40,30)])}).reason);
});

test('unrecorded finished season fixtures are not simulated as upcoming matches',()=>{
    const sim=simulateCwl({...base,season:{...season([knownWar('A','B',1,40,30)]),state:'ended'}});
    assert.equal(sim.complete,false);assert.equal(sim.rounds[0].observed,true);assert.equal(sim.rounds[1].available,false);
});
test('opponents are simulated once per match and total bonus is applied only once',()=>{
    const sim=simulateCwl({...base,season:season()});
    // all six matches have a winner or draw, so total expected wins <=6.
    assert.equal(sim.complete,true);
    assert.ok(sim.standings.reduce((n,c)=>n+c.wins.mean,0)<=6+1e-8);
    assert.ok(sim.standings.every(c=>c.progress[2].mean===c.stars.mean));
});
