import test from 'node:test';
import assert from 'node:assert/strict';
import {assessCwTargets,slotExpectedStars} from '../public/js/views/warPlanCard.js';
import {assessCwlTargets} from '../public/js/cwl-tactics.js';
import {attackSlots} from '../public/js/war-slots.js';
import {effectivePlan} from '../public/js/warPlan.js';
const m=(tag,mapPosition,attacks=[])=>({tag,mapPosition,townhallLevel:16,name:tag,attacks});
const a=m('A',1),b=m('B',2),x=m('X',1),y=m('Y',2);
const war={kind:'regular',state:'preparation',teamSize:2,attacksPerMember:2,clan:{tag:'C',members:[a,b],attacks:0},opponent:{tag:'E',members:[x,y],attacks:0}};
const odds=(tag,_,__,target)=>({distribution:tag==='A'&&target==='X'?[0,1,0,0]:[0,0,0,1]});
test('CW and CWL grade the same tactical choice identically when their board is identical',()=>{
 const plan=effectivePlan(null),slots=attackSlots(war,plan);
 const cw=assessCwTargets(war,plan,slots,a,0,odds,'preparation');
 const cwl=assessCwlTargets({players:[a,b],bases:[x,y],odds,targets:{A:'X',B:'Y'},attacker:a});
 assert.deepEqual(cw.map(z=>[z.base.tag,z.grade,z.delta]),cwl.map(z=>[z.base.tag,z.grade,z.delta]));
 assert.equal(cw.find(z=>z.base.tag==='Y').grade,'risk','duplicate team target has no marginal benefit');
 assert.equal(slots.A[0].target,'X');
});
test('CW preview retains other fixed slots and removes the same player’s second target from alternatives',()=>{
 const plan=effectivePlan(null),slots=attackSlots(war,plan);
 slots.A[1]={target:'Y',locked:true,manual:true};slots.B[0].locked=true;
 const before=structuredClone(slots);
 const choices=assessCwTargets(war,plan,slots,a,0,odds,'preparation');
 assert.deepEqual(choices.map(c=>c.base.tag),['X']);
 assert.equal(choices[0].score,slotExpectedStars(war,slots,odds,plan.rules));
 assert.deepEqual(slots,before);
 assert.ok(assessCwTargets(war,plan,slots,a,0,null,'preparation').every(c=>c.grade==='unknown'));
});
test('live CW never offers a previously hit base to the same player, or edits a completed attack',()=>{
 const liveA=m('A',1,[{defenderTag:'X',stars:2,destructionPercentage:70,order:1}]);
 const live={...war,state:'inWar',clan:{...war.clan,attacks:1,members:[liveA,b]}};
 const plan=effectivePlan(null),slots=attackSlots(live,plan);
 assert.deepEqual(assessCwTargets(live,plan,slots,liveA,0,odds,'inWar'),[]);
 assert.deepEqual(assessCwTargets(live,plan,slots,liveA,1,odds,'inWar').map(c=>c.base.tag),['Y']);
 assert.deepEqual(assessCwTargets(live,{...plan,rules:{...plan.rules,secondAttack:'cleanup'}},slots,liveA,1,odds,'inWar'),[]);
});
