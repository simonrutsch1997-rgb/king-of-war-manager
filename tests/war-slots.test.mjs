import {test} from 'node:test';
import assert from 'node:assert/strict';
import {attackSlots,optimizeSlots,expectedGain,combineStars,slotEditable} from '../public/js/war-slots.js';
import {effectivePlan,baseOwners,classifyWar,lossPlanPenalties} from '../public/js/warPlan.js';
import {validatePlan,validateRules} from '../worker/plans.js';
const m=(tag,pos,attacks=[])=>({tag,name:tag,mapPosition:pos,townhallLevel:15,attacks});
const blank=()=>({target:null,locked:false,manual:false});
const slot=(target,locked=false,manual=false)=>({target,locked,manual});
const war=()=>({id:'w',kind:'regular',state:'warEnded',teamSize:2,attacksPerMember:2,startTime:'20261201T100000.000Z',endTime:'20261202T100000.000Z',clan:{tag:'C',stars:3,destructionPercentage:60,attacks:2,members:[m('A',1,[{order:1,defenderTag:'X',stars:2,destructionPercentage:90},{order:2,defenderTag:'Y',stars:1,destructionPercentage:60}]),m('B',2)]},opponent:{tag:'E',stars:4,destructionPercentage:80,attacks:0,members:[m('X',1),m('Y',2)]}});
test('explicit first and second targets independently evaluated',()=>{
 const w=war(),p={slots:{A:[slot('X'),slot('Y')],B:[blank(),blank()]},rules:{secondAttack:'assigned'},updatedAt:'2026-12-01T09:00:00Z'};
 assert.equal(classifyWar(w,effectivePlan(p)).rows[1].verdict,'onTarget');
 p.slots.A[1]=slot('X');assert.equal(lossPlanPenalties(w,p).get('A'),1);
 p.rules.secondAttack='free';assert.equal(lossPlanPenalties(w,p).size,0);
 p.rules.manualBinding='binding';p.slots.A[1].manual=true;assert.equal(lossPlanPenalties(w,p).get('A'),1);
});
test('unknown time of later edit never retroactively sanctions earlier attack',()=>{
 const w=war(),p={slots:{A:[slot('Y'),slot('X')],B:[blank(),blank()]},rules:{secondAttack:'assigned'},updatedAt:'2026-12-01T12:00:00Z',revisions:[{at:'2026-12-01T09:00:00Z',slots:{A:[slot('X'),slot('Y')],B:[blank(),blank()]},rules:{secondAttack:'assigned'}}]};
 assert.equal(lossPlanPenalties(w,p).size,0);
 w.timeline=[{at:'2026-12-01T11:00:00Z',order:2}];assert.equal(classifyWar(w,effectivePlan(p)).rows[0].verdict,'onTarget');
 assert.equal(lossPlanPenalties(w,p).size,0);
});
test('slot optimizer allocates two targets to strong player and respects locks',()=>{
 const w=war();w.clan.members.forEach(m=>m.attacks=[]);
 const p=effectivePlan(null),slots=attackSlots(w,p,baseOwners(w,p));slots.A[0]=slot('X',true);
 const odds=tag=>({distribution:tag==='A'?[0,0,0,1]:[0,1,0,0]});
 const result=optimizeSlots(w,p,slots,odds,'max');
 assert.equal(result.A[0].target,'X');assert.equal(result.A[1].target,'Y');
 assert.equal(expectedGain([0,0,0,1],[0,0,1,0]),1);
 assert.deepEqual(combineStars([0,0,1,0],[0,1,0,0]),[0,0,1,0]);
});
test('validation accepts two explicit slots including same cleanup target, rejects invalid tag',()=>{
 const w=war(),body={slots:{A:[slot('X'),slot('X')],B:[blank(),blank()]},rules:{manualBinding:'binding',liveEdits:'second'}};
 assert.equal(validatePlan(body,w).slots.A[1].target,'X');
 assert.equal(slotEditable(w,effectivePlan({rules:body.rules}),w.clan.members[1],0,'inWar'),false);
 assert.equal(slotEditable(w,effectivePlan({rules:body.rules}),w.clan.members[1],1,'inWar'),true);
 assert.equal(slotEditable(w,effectivePlan({rules:body.rules}),w.clan.members[0],1,'inWar'),false);
 assert.throws(()=>validateRules({liveEdits:'x'}));
 body.slots.A[0].target='Z';assert.throws(()=>validatePlan(body,w));
});
test('automatic first targets are distinct even when easy bases dominate',()=>{
 const w=war();w.clan.members.forEach(m=>m.attacks=[]);
 const p=effectivePlan(null),slots=attackSlots(w,p,baseOwners(w,p));
 const odds=(tag,th,t,b)=>({distribution:b==='X'?[0,0,0,1]:[.8,.2,0,0]});
 for(const mode of ['mirror','balanced','max']){
  const result=optimizeSlots(w,p,slots,odds,mode);
  const first=Object.values(result).map(x=>x[0].target).filter(Boolean);
  assert.equal(first.length,2);assert.equal(new Set(first).size,2);
 }
});
test('maximum preparation uses only necessary primary attacks, free players remain free',async()=>{
 const {optimizePreparation}=await import('../public/js/war-slots.js');
 const w=war();w.teamSize=15;w.clan.members=Array.from({length:15},(_,i)=>m('A'+i,i+1));w.opponent.members=Array.from({length:15},(_,i)=>m('B'+i,i+1));
 const p=effectivePlan(null),slots=attackSlots(w,p,baseOwners(w,p));
 const odds=tag=>({distribution:Number(tag.slice(1))<8?[0,0,0,1]:[0,1,0,0]});
 const result=optimizePreparation(w,p,slots,odds,'max');
 const targets=Object.values(result).flat().filter(s=>s.target);
 assert.equal(targets.length,15);assert.equal(new Set(targets.map(s=>s.target)).size,15);
 assert.equal(Object.entries(result).filter(([tag,s])=>Number(tag.slice(1))>=8&&s.some(x=>x.target)).length,0);
 assert.equal(Object.values(result).flat().filter(s=>!s.target).length,15);
 for(const mode of ['mirror','balanced']){
  const r=optimizePreparation(w,p,slots,odds,mode);
  assert.equal(Object.values(r).filter(s=>s[0].target).length,15);
  assert.equal(Object.values(r).filter(s=>s[1].target).length,0);
 }
});
test('unassigned first target remains free even when first attack normally binding',()=>{
 const w=war(),p={slots:{A:[blank(),blank()],B:[blank(),blank()]},rules:{firstAttack:'assigned',secondAttack:'free'},updatedAt:'2026-12-01T09:00:00Z'};
 assert.equal(classifyWar(w,effectivePlan(p)).rows[0].verdict,'free');
 assert.equal(lossPlanPenalties(w,p).size,0);
});

test('maximum preparation may reuse a base across different players but not for one player',async()=>{
 const {optimizePreparation}=await import('../public/js/war-slots.js');
 const w=war();w.clan.members.forEach(m=>m.attacks=[]);
 const p=effectivePlan(null),slots=attackSlots(w,p);
 const odds=()=>({distribution:[0,.2,.5,.3]});
 const r=optimizePreparation(w,p,slots,odds,'max');
 for(const pair of Object.values(r))assert.equal(new Set(pair.map(s=>s.target).filter(Boolean)).size,pair.filter(s=>s.target).length);
});

test('CW bulk moves protect fixed first targets, departed members and second slots atomically',async()=>{
 const {applyCwFirstTargets}=await import('../public/js/war-slots.js');
 const w=war();w.clan.members.forEach(m=>m.attacks=[]);
 const slots={A:[slot('X',true),blank()],B:[slot('Y'),blank()]};
 const swapped=new Map([['X','B'],['Y','A']]);
 assert.match(applyCwFirstTargets(w,slots,swapped).error,/Fixiertes Ziel/);
 assert.deepEqual(slots.A,[slot('X',true),blank()]);
 slots.A=[slot('X'),slot('Y')];
 assert.match(applyCwFirstTargets(w,slots,swapped).error,/anderen Angriff/);
 slots.A=[slot('X'),blank()];
 assert.match(applyCwFirstTargets(w,slots,swapped,new Set(['B'])).error,/ausgeschiedener Spieler/);
 assert.deepEqual(applyCwFirstTargets(w,slots,swapped).slots.A,[slot('Y',false,true),blank()]);
});
