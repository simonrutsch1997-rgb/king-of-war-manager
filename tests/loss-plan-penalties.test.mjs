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
const slot=target=>({target,locked:false,manual:false});
const plan={slots:{A:[slot('X'),slot('X')],B:[slot('Y'),slot('Y')]},updatedAt:'2026-12-01T09:00:00Z'};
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
 assert.equal(history.appearances.find(a=>a.tag==='A').used,2);
 const rows=activityRows({clan:w.clan,members:w.clan.members,wars:[w],warPlans}, {...defaultRules({demo:true}),graceDays:0},now);
 assert.equal(rows[0].attackCount,2);
 assert.equal(rows[0].missedEvents,0);
 assert.equal(rows[0].missed,0);
 assert.equal(rows[0].penalizedPlanWars,1);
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

test('stored second attack mode controls violations; unspecified rules remain free',async()=>{
 const {classifyWar,effectivePlan}=await import('../public/js/warPlan.js');
 const w=make();
 w.clan.members[0].attacks=[attack('X',1),attack('Y',3)];
 w.clan.members[1].attacks=[attack('Y',2),attack('X',4)];
 const assigned={...plan,rules:{secondAttack:'assigned'}},cleanup={...plan,rules:{secondAttack:'cleanup'}};
 assert.equal(lossPlanPenalties(w,assigned).size,2);
 assert.equal(lossPlanPenalties(w,cleanup).size,0);
 assert.equal(effectivePlan(plan,{rules:{secondAttack:'assigned'}}).rules.secondAttack,'free');
 assert.equal(effectivePlan(null,{rules:{secondAttack:'assigned'}}).rules.secondAttack,'assigned');
 assert.equal(classifyWar(w,effectivePlan(assigned)).rows[2].verdict,'violation');
});
test('default changes preserve existing unsaved wars and validate options',async()=>{
 const {DatabaseSync}=await import('node:sqlite');
 const {putDefaults,getWarPlans,validateRules}=await import('../worker/plans.js');
 const {STATEMENTS}=await import('../worker/schema.js');
 const sqlite=new DatabaseSync(':memory:');
 for(const sql of STATEMENTS)sqlite.exec(sql);
 const db={prepare(sql){let args=[];return {bind(...v){args=v;return this;},async first(){return sqlite.prepare(sql).get(...args)??null;},async all(){return {results:sqlite.prepare(sql).all(...args)};},async run(){return {meta:{changes:Number(sqlite.prepare(sql).run(...args).changes)}};}};},async batch(stmts){return Promise.all(stmts.map(s=>s.run()));}};
 const w=make();
 sqlite.prepare("INSERT INTO wars(id,kind,ours,state,start_time,end_time,data,updated_at) VALUES(?,?,?,?,?,?,?,?)").run(w.id,w.kind,1,'preparation',w.startTime,w.endTime,JSON.stringify(w),start);
 const req=new Request('https://example.test',{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({rules:{secondAttack:'assigned'}})});
 await putDefaults(db,req,{tag:'A',name:'A'},new Date('2026-12-01T09:00:00Z'));
 const saved=await getWarPlans(db);
 assert.equal(saved.defaults.rules.secondAttack,'assigned');
 assert.equal(saved.plans.w.rules.secondAttack,'free');
 assert.throws(()=>validateRules({secondAttack:'invalid'}),/secondAttack/);
 sqlite.close();
});
test('foreign attack releases first target only if it happened earlier and meets configured threshold',async()=>{
 const {classifyWar,effectivePlan}=await import('../public/js/warPlan.js');
 const w=make();
 w.clan.members[0].attacks=[attack('X',1),attack('Y',2,1)];
 w.clan.members[1].attacks=[attack('X',3),attack('X',4)];
 const mode=targetRelease=>({...plan,rules:{targetRelease}});
 assert.deepEqual(classifyWar(w,effectivePlan(mode('any'))).rows.map(r=>r.verdict),['onTarget','free','free','free']);
 assert.equal(lossPlanPenalties(w,mode('never')).get('B'),1);
 assert.equal(lossPlanPenalties(w,mode('three')).get('B'),1);
 w.clan.members[0].attacks[1]=attack('Y',2,3);
 assert.equal(lossPlanPenalties(w,mode('three')).size,0);
 w.clan.members[0].attacks[1]=attack('Y',5,3);
 assert.equal(lossPlanPenalties(w,mode('any')).get('B'),1);
});
test('first free and penalty modes are independently configurable',()=>{
 const w=make(), winning={...w,clan:{...w.clan,stars:6}};
 assert.equal(lossPlanPenalties(w,{...plan,rules:{firstAttack:'free'}}).size,0);
 assert.equal(lossPlanPenalties(w,{...plan,rules:{planPenalty:'never'}}).size,0);
 assert.equal(lossPlanPenalties(winning,{...plan,rules:{planPenalty:'always'}}).size,2);
});
test('live recommendations use incremental stars, unique targets and first attack release',async()=>{
 const {effectivePlan}=await import('../public/js/warPlan.js');
 const {liveRecommendations}=await import('../public/js/views/warPlanCard.js');
 const w=make(), now=Date.now();
 const coc=t=>new Date(t).toISOString().replace(/[-:]/g,'');
 Object.assign(w,{state:'inWar',startTime:coc(now-3600000),endTime:coc(now+3600000)});
 w.clan.members[0].attacks=[attack('X',1,2),attack('Y',2,1)];
 w.clan.members[1].attacks=[];w.clan.attacks=2;
 const odds=(tag,th,t,target)=>({distribution:target==='X'?[0,0,0,1]:[0,0,0,1]});
 const p=effectivePlan({...plan,rules:{targetRelease:'any'}});
 assert.equal(liveRecommendations(w,p,odds).get('B').target,'Y');
 assert.equal(liveRecommendations(w,p,odds).get('B').gain,2);
 assert.equal(liveRecommendations(w,{...p,rules:{...p.rules,recommendations:false}},odds).size,0);
 w.clan.attacks=3;assert.equal(liveRecommendations(w,p,odds).size,0);
});
test('member response omits internal sanction but retains tactical rules',async()=>{
 const {memberWarPlans}=await import('../worker/plans.js');
 const data={defaults:{rules:{planPenalty:'always',targetRelease:'any'}},plans:{w:{rules:{planPenalty:'loss',firstAttack:'assigned'}}}};
 const result=memberWarPlans(data);
 assert.equal(result.defaults.rules.planPenalty,undefined);
 assert.equal(result.plans.w.rules.planPenalty,undefined);
 assert.equal(result.defaults.rules.targetRelease,'any');
 assert.equal(data.defaults.rules.planPenalty,'always');
});

test('report distinguishes no proven plan, missing data, actual misses and management events',async()=>{
 const {auditWarPlan}=await import('../public/js/warPlan.js');
 const w=make();
 const unknown=auditWarPlan(w,null,{rules:{secondAttack:'assigned'}});
 assert.equal(unknown.source,'missing');
 assert.equal(unknown.rows.filter(r=>r.verdict==='violation').length,0);
 assert.equal(unknown.members[0].penalty,0);
 const late=auditWarPlan(w,{...plan,updatedAt:'2026-12-02T10:00:00Z'});
 assert.equal(late.members[0].violations,0);
 const partial={...w,finalizedFromWarLog:true};
 assert.equal(auditWarPlan(partial,plan).members[0].missed,null);
 assert.equal(auditWarPlan(partial,plan).rows.filter(r=>r.verdict==='missed').length,0);
 w.clan.members[0].attacks.pop();w.clan.attacks=3;
 const saved=auditWarPlan(w,plan);
 assert.equal(saved.members[0].penalty,1);
 assert.equal(saved.members[0].missed,1);
 assert.equal(saved.members[0].managementEvents,1);
 assert.equal(saved.members[0].slotLabels[1],'Freie Zielwahl');
 assert.equal(auditWarPlan({...w,clan:{...w.clan,stars:6}},plan).members[0].penalty,0);
});

test('CW live recommendations never repeat a player’s own target, even for cleanup',async()=>{
 const {effectivePlan}=await import('../public/js/warPlan.js');
 const {liveRecommendations,resolveCwSlot}=await import('../public/js/cw-live-targets.js');
 const {liveTargetOptions}=await import('../public/js/views/warPlanCard.js');
 const {attackSlots}=await import('../public/js/war-slots.js');
 const w=make(),at=Date.now(),coc=t=>new Date(t).toISOString().replace(/[-:]/g,'');
 Object.assign(w,{state:'inWar',startTime:coc(at-3600000),endTime:coc(at+3600000)});
 w.clan.members[0].attacks=[attack('X',1,1)];
 w.clan.members[1].attacks=[attack('Y',2,1),attack('X',3,1)];
 w.clan.attacks=3;
 const odds=(tag,th,t,target)=>({distribution:target==='X'?[0,0,0,1]:[0,0,1,0],p3:target==='X'?1:0,mu:target==='X'?3:2});
 for(const secondAttack of ['free','cleanup']){
   const p=effectivePlan({...plan,rules:{secondAttack}}),slots=attackSlots(w,p);
   const rec=liveRecommendations(w,p,odds,at);
   assert.equal(rec.get('A')?.target,'Y');
   assert.equal(liveTargetOptions(w,p,odds).find(b=>b.tag==='X').options.some(o=>o.m.tag==='A'),false);
   assert.equal(resolveCwSlot(w,w.clan.members[0],p,slots,rec,0,at).id,'X');
   assert.equal(resolveCwSlot(w,w.clan.members[0],p,slots,rec,1,at).id,'Y');
   const stale=new Map([['A',{target:'X',gain:2}]]);
   assert.equal(resolveCwSlot(w,w.clan.members[0],p,slots,stale,1,at).id,null);
 }
 // A fixed, invalid advisory target must not prevent a legal alternative.
 const fixed={...plan,slots:{...plan.slots,A:[slot('X'),{target:'X',manual:true,locked:true}]}};
 const advisory=effectivePlan({...fixed,rules:{secondAttack:'free'}});
 assert.equal(resolveCwSlot(w,w.clan.members[0],advisory,attackSlots(w,advisory),liveRecommendations(w,advisory,odds,at),1,at).id,'Y');
 // An impossible binding instruction is not a new obligation or an illegal recommendation.
 const bound=effectivePlan({...fixed,rules:{secondAttack:'assigned'}});
 const invalid=resolveCwSlot(w,w.clan.members[0],bound,attackSlots(w,bound),liveRecommendations(w,bound,odds,at),1,at);
 assert.equal(invalid.id,null);assert.equal(invalid.invalidTarget,true);
 w.clan.members[1].attacks[0]=attack('Y',2,3);
 assert.equal(liveRecommendations(w,advisory,odds,at).has('A'),false);
});

test('CW simulation excludes already attacked targets and does not simulate repeated hits',async()=>{
 const {makeSide}=await import('../public/js/predict.js');
 const defs=[{tag:'X',th:15,best:1,bestDest:50},{tag:'Y',th:15,best:0,bestDest:0}];
 const a={tag:'A',th:15,skill:1,usage:1,remaining:2,pos:1,attackedTargets:['X']};
 assert.equal(makeSide([a],defs,true)(()=>0.5)[2],1);
 assert.equal(makeSide([{...a,attackedTargets:[]}],defs,true)(()=>0.5)[2],2);
 assert.equal(makeSide([{...a,attackedTargets:['X','Y']}],defs,true)(()=>0.5)[2],0);
});

test('fixed cleanup expires when a teammate triples the base and new suggestions stay advisory',async()=>{
 const {effectivePlan}=await import('../public/js/warPlan.js');
 const {attackSlots}=await import('../public/js/war-slots.js');
 const {resolveCwSlot,liveRecommendations}=await import('../public/js/cw-live-targets.js');
 const w=make(),at=Date.now(),coc=t=>new Date(t).toISOString().replace(/[-:]/g,'');
 Object.assign(w,{state:'inWar',startTime:coc(at-3600000),endTime:coc(at+3600000),teamSize:3});
 w.clan.members=[member('A',1,[attack('X',1,1)]),member('B',2,[attack('Y',2,3),attack('Z',3,1)]),member('C',3)];
 w.opponent.members.push(member('Z',3));w.clan.attacks=3;
 const p=effectivePlan({...plan,rules:{secondAttack:'cleanup'},slots:{A:[slot('X'),{target:'Y',locked:true,manual:true}],B:[slot('Y'),slot('Z')],C:[slot(null),slot(null)]}});
 const odds=()=>({distribution:[0,0,0,1]}),slots=attackSlots(w,p);
 const result=resolveCwSlot(w,w.clan.members[0],p,slots,liveRecommendations(w,p,odds,at),1,at);
 assert.equal(result.invalidTarget,true);assert.match(result.invalidReason,/3 Sternen/);
 assert.equal(result.id,'Z');assert.equal(result.binding,false);
 const assigned=effectivePlan({...p,slots:{...p.slots,A:[slot('X'),slot('Z')]},rules:{secondAttack:'assigned'}});
 const binding=resolveCwSlot(w,w.clan.members[0],assigned,attackSlots(w,assigned),new Map(),1,at);
 assert.equal(binding.id,'Z');assert.equal(binding.binding,true);
 const draft={...assigned,saved:false};
 assert.equal(resolveCwSlot(w,w.clan.members[0],draft,attackSlots(w,draft),new Map(),1,at).binding,false);
});

test('first free recommendation does not consume a distinct already planned second target',async()=>{
 const {effectivePlan}=await import('../public/js/warPlan.js');
 const {attackSlots}=await import('../public/js/war-slots.js');
 const {resolveCwSlot,liveRecommendations}=await import('../public/js/cw-live-targets.js');
 const w=make(),at=Date.now(),coc=t=>new Date(t).toISOString().replace(/[-:]/g,'');
 Object.assign(w,{state:'inWar',startTime:coc(at-3600000),endTime:coc(at+3600000)});
 w.clan.members=[member('A',1),member('B',2,[attack('X',1,1),attack('Y',2,1)])];w.clan.attacks=2;
 const p=effectivePlan({...plan,rules:{firstAttack:'free',secondAttack:'assigned'},slots:{A:[slot(null),{target:'X',locked:true,manual:true}],B:[slot('X'),slot('Y')]}});
 const odds=(tag,th,other,target)=>({distribution:target==='X'?[0,0,0,1]:[0,0,1,0]});
 const rec=liveRecommendations(w,p,odds,at);
 assert.equal(rec.get('A')?.target,'Y');
 const slots=attackSlots(w,p);
 assert.equal(resolveCwSlot(w,w.clan.members[0],p,slots,rec,0,at).id,'Y');
 assert.equal(resolveCwSlot(w,w.clan.members[0],p,slots,rec,1,at).id,'X');
});

test('opponent profile uses the same live CW eligible attackers as the planner',async()=>{
 const {effectivePlan}=await import('../public/js/warPlan.js');
 const {liveTargetOptions}=await import('../public/js/cw-live-targets.js');
 const {attackerAlternatives}=await import('../public/js/views/liveOpponent.js');
 const w=make(),at=Date.now(),coc=t=>new Date(t).toISOString().replace(/[-:]/g,'');
 Object.assign(w,{state:'inWar',startTime:coc(at-3600000),endTime:coc(at+3600000)});
 w.clan.members=[member('A',1,[attack('X',1,1)]),member('B',2,[attack('Y',2,1)])];w.clan.attacks=2;
 const p=effectivePlan({...plan,rules:{secondAttack:'cleanup'},slots:{A:[slot('X'),slot(null)],B:[slot('Y'),slot(null)]}});
 const odds=()=>({distribution:[0,0,0,1],p3:1,mu:3});
 const alternatives=attackerAlternatives(w,w.opponent.members[0],odds,p,3,at);
 assert.deepEqual(alternatives.map(x=>x.m.tag),['B']);
 assert.deepEqual(alternatives.map(x=>x.m.tag),liveTargetOptions(w,p,odds,at).find(x=>x.tag==='X').options.map(x=>x.m.tag));
});

test('waiving a sanctioned plan breach removes administrative sanction but preserves raw evidence',()=>{
 const w=make(),data={clan:w.clan,members:w.clan.members,wars:[w],warPlans:{plans:{w:plan}}},settings={...defaultRules({demo:true}),graceDays:0};
 settings.rules.missed.value=0;
 const before=activityRows(data,settings,now)[0],event=before.ruleEvents.find(e=>e.rule==='missed');
 assert.ok(event);data.ruleOverrides=[{tag:before.tag,rule:event.rule,event_key:event.event_key,action:'waive'}];
 const after=activityRows(data,settings,now)[0];
 assert.equal(after.penalizedPlanWars,0);assert.equal(after.observedPlanPenaltyWars,1);
 assert.equal(after.attackCount,before.attackCount);assert.equal(after.avgStars,before.avgStars);assert.equal(after.missed,before.missed);
 data.ruleOverrides[0].action='restore';assert.equal(activityRows(data,settings,now)[0].penalizedPlanWars,1);
});
