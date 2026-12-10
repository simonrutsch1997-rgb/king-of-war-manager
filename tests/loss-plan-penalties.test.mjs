import {test} from 'node:test';
import assert from 'node:assert/strict';
import {lossPlanPenalties} from '../public/js/warPlan.js';
import {completedAttackHistory} from '../public/js/matchup-history.js';
import {activityRows} from '../public/js/activity-model.js';
import {defaultRules} from '../public/js/activity-rules.js';
const start='20261201T100000.000Z',end='20261202T100000.000Z',now=Date.parse('2026-12-03T10:00:00Z');
const member=(tag,pos,attacks=[])=>({tag,name:tag,mapPosition:pos,townhallLevel:15,attacks});
const attack=(defenderTag,order,stars=2)=>({defenderTag,order,stars,destructionPercentage:stars===3?100:75});
const make=()=>({id:'w',kind:'regular',state:'warEnded',teamSize:2,attacksPerMember:2,startTime:start,endTime:end,
 timeline:[{at:'2026-12-01T11:00:00Z',order:2},{at:'2026-12-01T12:00:00Z',order:4}],
 clan:{tag:'#US',stars:4,destructionPercentage:75,attacks:4,members:[member('A',1,[attack('Y',1),attack('Y',3)]),member('B',2,[attack('X',2),attack('X',4)])]},
 opponent:{tag:'#THEM',stars:5,destructionPercentage:90,attacks:0,members:[member('X',1),member('Y',2)]}});
const plan={strategy:'mirror',optedOut:[],assignments:{},updatedAt:'2026-12-01T09:00:00Z'};
test('verified loss yields one penalty per violating player, not one per violation',()=>{
 const w=make();
 assert.deepEqual([...lossPlanPenalties(w,plan)],[['A',1],['B',1]]);
 assert.equal(lossPlanPenalties({...w,clan:{...w.clan,stars:6}},plan).size,0);
 assert.equal(lossPlanPenalties({...w,state:'inWar'},plan).size,0);
 assert.equal(lossPlanPenalties(w,{...plan,updatedAt:'2026-12-02T10:00:00Z'}).size,0);
 assert.equal(lossPlanPenalties(w,{...plan,frozen:true}).size,0);
 assert.equal(lossPlanPenalties({...w,timeline:[]},plan).size,2);
});
test('management and model usage include penalty without modifying attack evidence',()=>{
 const w=make(),warPlans={plans:{w:plan}};
 const history=completedAttackHistory([w],new Date(now).toISOString(),{warPlans});
 assert.equal(history.attacks.filter(a=>a.tag==='A').length,2);
 assert.equal(history.appearances.find(a=>a.tag==='A').used,1);
 const rows=activityRows({clan:w.clan,members:w.clan.members,wars:[w],warPlans}, {...defaultRules({demo:true}),graceDays:0},now);
 assert.equal(rows[0].attackCount,2);
 assert.equal(rows[0].missedEvents,1);
 assert.equal(rows[0].missed,1);
 assert.equal(rows[0].missedWars[0].planPenalty,1);
});

test('a free second attack never incurs a penalty, even before opponent target is opened',async()=>{
 const {classifyWar,effectivePlan}=await import('../public/js/warPlan.js');
 const w=make();
 w.clan.members[0].attacks=[attack('X',1),attack('Y',3)];
 w.clan.members[1].attacks=[attack('Y',2),attack('X',4)];
 const r=classifyWar(w,effectivePlan(plan));
 assert.deepEqual(r.rows.map(x=>x.verdict),['onTarget','onTarget','free','free']);
 assert.equal(lossPlanPenalties(w,plan).size,0);
 w.clan.members[0].attacks.pop();w.clan.attacks=3;
 assert.equal(classifyWar(w,effectivePlan(plan)).members[0].missed,1);
});
