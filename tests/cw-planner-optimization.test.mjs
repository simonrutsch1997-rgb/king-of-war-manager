import {test} from 'node:test';
import assert from 'node:assert/strict';
import {attackSlots,optimizePreparation} from '../public/js/war-slots.js';
import {matchupRow} from '../public/js/views/war.js';
const war={clan:{members:[{tag:'#A',name:'A',townhallLevel:15,mapPosition:1},{tag:'#B',name:'B',townhallLevel:14,mapPosition:2}]},opponent:{members:[{tag:'#X',name:'X',townhallLevel:15,mapPosition:1},{tag:'#Y',name:'Y',townhallLevel:14,mapPosition:2}]}};
const odds=(a,_,__,b)=>({mu:((a==='#A'&&b==='#Y')||(a==='#B'&&b==='#X'))?3:1,p3:.2});
test('optimal unique first targets maximize total expected stars, with the full roster',()=>{
 const p=effectivePlan(null),r=optimizePreparation(war,p,attackSlots(war,p),(a,th,t,b)=>({distribution:odds(a,th,t,b).mu===3?[0,0,0,1]:[0,1,0,0]}),'balanced');
 assert.deepEqual([...baseOwners(war,{slots:r})],[['#X','#B'],['#Y','#A']]);
});
test('mirror comparison renders odds in both directions and opens opponent profile',()=>{
 const html=matchupRow(war.clan.members[0],war.opponent.members[0],odds);
 assert.equal((html.match(/20% 3★/g)||[]).length,2);
 assert.match(html,/data-enemy-profile="#X"/);
});
import {mirrorOwners,moveSelected,mirrorSelected,baseOwners,effectivePlan} from '../public/js/warPlan.js';
test('selected movement swaps occupied bases and mirror reset reverses it',()=>{
 const start=mirrorOwners(war);
 const moved=moveSelected(war,start,new Set(['#A']),-1);
 assert.deepEqual([...moved.owners],[['#X','#B'],['#Y','#A']]);
 const reset=mirrorSelected(war,moved.owners,new Set(['#A']));
 assert.deepEqual([...reset.owners],[...start]);
});

test('plan comparison measures global impact of swaps, not individual improvement alone',async()=>{
 const {planMetrics,planComparisonHtml,targetDifficulty}=await import('../public/js/views/warPlanCard.js');
 const w={...war,teamSize:2},p=effectivePlan(null);
 const original=attackSlots(w,p),next=structuredClone(original);
 next['#A'][0].target='#Y';next['#B'][0].target='#X';
 const distribution=(a,th,t,b)=>({...odds(a,th,t,b),distribution:odds(a,th,t,b).mu===3?[0,0,0,1]:[0,1,0,0]});
 assert.equal(planMetrics(w,original,distribution).stars,2);
 assert.equal(planMetrics(w,next,distribution).stars,6);
 assert.equal(original['#A'][0].target,'#X');
 assert.equal(targetDifficulty(w.clan.members[0],w.opponent.members[0],odds).attacker.name,'A');
 assert.match(planComparisonHtml(w,next,distribution),/Spiegelstrategie/);
 assert.equal(planMetrics(w,next,null).stars,null);
});
test('opponent alternatives exclude completed bases and respect open slots and assigned targets',async()=>{
 const {attackerAlternatives}=await import('../public/js/views/liveOpponent.js');
 const w={...war,state:'preparation',teamSize:2,attacksPerMember:2};
 const result=attackerAlternatives(w,w.opponent.members[0],odds,{slots:{'#A':[{target:'#X'},{target:null}],'#B':[{target:'#Y'},{target:null}]}});
 assert.equal(result.length,2);assert.ok(result.some(r=>r.m.tag==='#A'));
 assert.deepEqual(attackerAlternatives(w,{...w.opponent.members[0],bestOpponentAttack:{stars:3}},odds,null),[]);
});

test('plan score clearly distinguishes assigned targets from the final war prediction',async()=>{
 const {planComparisonHtml}=await import('../public/js/views/warPlanCard.js');
 const w={...war,teamSize:2};
 const html=planComparisonHtml(w,attackSlots(w,effectivePlan(null)),odds);
 assert.match(html,/Erwartete Zielsterne/);
 assert.match(html,/Endstandprognose/);
 assert.match(html,/unabhängig von dieser Zielzuordnung/);
});

test('combat views distinguish observed attacks, missing evidence and preparation',async()=>{
 const {combatSummary,rosterRow}=await import('../public/js/views/war.js');
 const m={...war.clan.members[0],attacks:[{defenderTag:'#X',stars:3,destructionPercentage:100,order:1}]};
 const w={...war,teamSize:2,attacksPerMember:2,clan:{...war.clan,members:[m,war.clan.members[1]],attacks:1},opponent:{...war.opponent,attacks:0}};
 assert.match(combatSummary(w,w.clan,'inWar'),/25[,.]0%/);
 assert.match(combatSummary(w,w.clan,'inWar'),/cw-star-chart/);
 assert.doesNotMatch(combatSummary(w,w.clan,'preparation'),/cw-star-chart/);
 assert.match(rosterRow(m,new Map(w.opponent.members.map(x=>[x.tag,x])),2,false,'ended',false),/Nicht erfasst/);
 assert.match(matchupRow(m,w.opponent.members[0],odds,{phase:'preparation'}),/Daten|3★/);
 assert.doesNotMatch(matchupRow(m,w.opponent.members[0],odds,{phase:'ended'}),/3★/);
});
