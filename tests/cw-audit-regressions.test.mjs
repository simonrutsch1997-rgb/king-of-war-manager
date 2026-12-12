import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {STATEMENTS} from '../worker/schema.js';
import {putWarPlan} from '../worker/plans.js';
import {auditWarPlan, effectivePlan, baseOwners, lossPlanPenalties} from '../public/js/warPlan.js';
import {attackSlots,optimizePreparation} from '../public/js/war-slots.js';
import {slotExpectedStars,planComparisonHtml} from '../public/js/views/warPlanCard.js';
import {activityRows} from '../public/js/activity-model.js';
import {defaultRules} from '../public/js/activity-rules.js';
import {predictWar} from '../public/js/predict.js';
const slot=target=>({target,locked:false,manual:false});
const member=(tag,pos,attacks=[])=>({tag,name:tag,mapPosition:pos,townhallLevel:15,attacks});
const hit=(defenderTag,order)=>({defenderTag,order,stars:2,destructionPercentage:75});
const make=()=>({id:'w',kind:'regular',state:'warEnded',teamSize:2,attacksPerMember:2,startTime:'20261201T100000.000Z',endTime:'20261202T100000.000Z',timeline:[{at:'2026-12-01T11:00:00Z',order:1},{at:'2026-12-01T13:00:00Z',order:2}],clan:{tag:'C',stars:2,destructionPercentage:40,attacks:2,members:[member('A',1,[hit('Y',2)]),member('B',2,[hit('Y',1)])]},opponent:{tag:'E',stars:4,destructionPercentage:80,attacks:0,members:[member('X',1),member('Y',2)]}});
const plan={slots:{A:[slot('X'),slot(null)],B:[slot('Y'),slot(null)]},rules:{planPenalty:'always'},updatedAt:'2026-12-01T10:30:00Z'};
test('activity and audit agree on a plan first saved during battle, but before a proven attack',()=>{
 const w=make(), audit=auditWarPlan(w,plan);
 assert.equal(audit.rows.find(r=>r.attacker.tag==='A'&&r.attack).verdict,'violation');
 const rows=activityRows({clan:w.clan,members:w.clan.members,wars:[w],warPlans:{plans:{w:plan}}},{...defaultRules({demo:true}),graceDays:0},Date.parse('2026-12-03'));
 assert.equal(rows.find(r=>r.tag==='A').planFidelity.violations,1);
});
test('unrelated uncertain revision preserves prior verdict and historically applicable penalty',()=>{
 const w=make(), old={...plan,updatedAt:'2026-12-01T09:00:00Z'};
 const revised={...old,updatedAt:'2026-12-01T12:00:00Z',slots:{...old.slots,B:[slot('X'),slot(null)]},revisions:[{...old,at:old.updatedAt}]};
 assert.equal(auditWarPlan(w,revised).rows.find(r=>r.attacker.tag==='A'&&r.attack).verdict,'violation');
 assert.equal(lossPlanPenalties(w,revised).get('A'),1);
 const later={...revised,updatedAt:'2026-12-01T14:00:00Z',rules:{planPenalty:'never'},revisions:[{...old,at:old.updatedAt}]};
 assert.equal(lossPlanPenalties(w,later).get('A'),1);
});
test('legacy API cannot change targets despite disabled live edits',async()=>{
 const sql=new DatabaseSync(':memory:');for(const s of STATEMENTS)sql.exec(s);
 const db={prepare(q){let a=[];return{bind(...v){a=v;return this},async first(){return sql.prepare(q).get(...a)??null},async all(){return {results:sql.prepare(q).all(...a)}},async run(){return{meta:{changes:Number(sql.prepare(q).run(...a).changes)}}}}}};
 const w={...make(),state:'inWar'},old={slots:plan.slots,rules:{liveEdits:'never'},updatedAt:'2026-12-01T09:00:00Z'};
 sql.prepare("INSERT INTO wars(id,kind,ours,state,start_time,end_time,data,updated_at) VALUES(?,?,?,?,?,?,?,?)").run(w.id,w.kind,1,w.state,w.startTime,w.endTime,JSON.stringify(w),w.startTime);
 sql.prepare('INSERT INTO war_plans(war_id,data,updated_at) VALUES(?,?,?)').run(w.id,JSON.stringify(old),old.updatedAt);
 const req=body=>new Request('https://example.test',{method:'PUT',headers:{'content-type':'application/json'},body:JSON.stringify({expectedUpdatedAt:old.updatedAt,rules:old.rules,...body})});
 const user={role:'leader',tag:'A',name:'A'},now=new Date('2026-12-01T12:00:00Z');
 await assert.rejects(putWarPlan(db,w.id,req({strategy:'custom',assignments:{A:['Y'],B:['X']}}),user,now),/Angriffsplätze/);
 await assert.rejects(putWarPlan(db,w.id,req({slots:{...old.slots,A:[slot('Y'),slot(null)]}}),user,now),/gesperrt/);
 assert.deepEqual((await putWarPlan(db,w.id,req({slots:old.slots}),user,now)).slots,old.slots);
 sql.close();
});
test('duplicate targets contribute marginal stars and maximum preparation improves uncertain primary attacks',()=>{
 const w=make(),p=effectivePlan(null),odds=()=>({distribution:[0,0,.5,.5],p3:.5,mu:2.5});
 w.clan.members.forEach(m=>m.attacks=[]);
 const slots=optimizePreparation(w,p,attackSlots(w,p,baseOwners(w,p)),odds,'max');
 assert.equal(Object.values(slots).flat().filter(s=>s.target).length,4);
 assert.equal(slotExpectedStars(w,slots,odds),5.5);
 assert.match(planComparisonHtml(w,slots,odds),/5[,.]5/);
});
test('CW forecast constrains both attack positions rather than applying a CWL-style single target',()=>{
 const w=make(); w.state='preparation';w.clan.stars=0;w.clan.attacks=0;w.clan.destructionPercentage=0;w.opponent.stars=0;w.opponent.destructionPercentage=0;
 w.clan.members.forEach(m=>m.attacks=[]);
 const cwPlan={...plan,rules:{firstAttack:'assigned',secondAttack:'assigned'},slots:{A:[slot('X'),slot('X')],B:[slot('X'),slot('X')]}};
 const opts={now:Date.parse('2026-12-01T09:00:00Z'),sims:200,calibrate:false,warlog:[],foreignWars:[]};
 const result=predictWar(w,[],{...opts,cwPlan});
 assert.ok(result.us.hi<=3);
 assert.ok(predictWar(w,[],opts).us.mean>result.us.mean);
});

test('only current CW rule fields survive normalization; every member needs two slots',async()=>{
 const {validatePlan,validateRules}=await import('../worker/plans.js');
 const w=make();
 const rules=validateRules({openHoursLeft:8,cleanupSecondAttackOnly:true,secondAttack:'cleanup'});
 assert.equal(rules.secondAttack,'cleanup');
 assert.equal(Object.hasOwn(rules,'openHoursLeft'),false);
 assert.equal(Object.hasOwn(rules,'cleanupSecondAttackOnly'),false);
 assert.deepEqual(effectivePlan(null,{rules}).rules,rules);
 assert.throws(()=>validatePlan({strategy:'mirror',assignments:{}},w),/Angriffsplätze/);
 assert.throws(()=>validatePlan({slots:{A:[slot('X'),slot(null)]}},w),/Angriffsplätze/);
 const saved=validatePlan({slots:plan.slots,rules},w);
 assert.deepEqual(Object.keys(saved).sort(),['rules','slots']);
 assert.deepEqual(saved.slots,plan.slots);
});
test('unsaved mirror proposal is not evidence for a tactical sanction',()=>{
 const w=make(),p=effectivePlan(null);
 assert.equal(p.saved,false);
 assert.equal(attackSlots(w,p).A[0].target,'X');
 assert.equal(lossPlanPenalties(w,{rules:{planPenalty:'always'},updatedAt:'2026-12-01T09:00:00Z'}).size,0);
 assert.equal(auditWarPlan(w,null).members[0].violations,0);
});

test('first CW preparation can publish slot-only plan and retains revisions during battle',async()=>{
 const sql=new DatabaseSync(':memory:');for(const s of STATEMENTS)sql.exec(s);
 const db={prepare(q){let a=[];return{bind(...v){a=v;return this},async first(){return sql.prepare(q).get(...a)??null},async all(){return {results:sql.prepare(q).all(...a)}},async run(){return{meta:{changes:Number(sql.prepare(q).run(...a).changes)}}}}}};
 const w=make(); w.state='preparation';w.clan.attacks=0;w.clan.members.forEach(m=>m.attacks=[]);
 sql.prepare("INSERT INTO wars(id,kind,ours,state,start_time,end_time,data,updated_at) VALUES(?,?,?,?,?,?,?,?)").run(w.id,w.kind,1,w.state,w.startTime,w.endTime,JSON.stringify(w),w.startTime);
 const req=body=>new Request('https://example.test',{method:'PUT',headers:{'content-type':'application/json'},body:JSON.stringify(body)});
 const user={role:'leader',tag:'A',name:'A'};
 await assert.rejects(putWarPlan(db,w.id,req({expectedUpdatedAt:null,slots:{...plan.slots,A:[slot('X'),slot('X')]},rules:{secondAttack:'assigned'}}),user,new Date('2026-12-01T09:00:00Z')),/nicht zweimal/);
 const first=await putWarPlan(db,w.id,req({expectedUpdatedAt:null,slots:plan.slots,rules:{secondAttack:'assigned'}}),user,new Date('2026-12-01T09:00:00Z'));
 assert.deepEqual(first.slots,plan.slots);assert.equal(first.revisions,undefined);assert.equal(first.rules.secondAttack,'assigned');
 assert.equal(Object.keys(first).includes('strategy'),false);
 w.state='inWar';w.clan.members[0].attacks=[hit('X',1)];w.clan.attacks=1;
 sql.prepare('UPDATE wars SET state=?,data=? WHERE id=?').run(w.state,JSON.stringify(w),w.id);
 await assert.rejects(putWarPlan(db,w.id,req({expectedUpdatedAt:first.updatedAt,slots:{...first.slots,A:[slot('X'),slot('X')]},rules:first.rules}),user,new Date('2026-12-01T12:00:00Z')),/bereits von diesem Spieler/);
 const next=await putWarPlan(db,w.id,req({expectedUpdatedAt:first.updatedAt,slots:{...first.slots,A:[slot('X'),slot('Y')]},rules:first.rules}),user,new Date('2026-12-01T12:00:00Z'));
 assert.deepEqual(next.revisions[0].slots,first.slots);
 assert.equal(next.slots.A[1].target,'Y');
 sql.close();
});

test('server rejects a closed or unopened next cleanup target even if it was manually fixed',async()=>{
 const sql=new DatabaseSync(':memory:');for(const s of STATEMENTS)sql.exec(s);
 const db={prepare(q){let a=[];return{bind(...v){a=v;return this},async first(){return sql.prepare(q).get(...a)??null},async all(){return {results:sql.prepare(q).all(...a)}},async run(){return{meta:{changes:Number(sql.prepare(q).run(...a).changes)}}}}}};
 const w=make();w.state='preparation';w.clan.attacks=0;w.clan.members.forEach(m=>m.attacks=[]);
 sql.prepare("INSERT INTO wars(id,kind,ours,state,start_time,end_time,data,updated_at) VALUES(?,?,?,?,?,?,?,?)").run(w.id,w.kind,1,w.state,w.startTime,w.endTime,JSON.stringify(w),w.startTime);
 const req=body=>new Request('https://example.test',{method:'PUT',headers:{'content-type':'application/json'},body:JSON.stringify(body)});
 const user={role:'leader',tag:'A',name:'A'},rules={secondAttack:'cleanup'};
 const p=await putWarPlan(db,w.id,req({expectedUpdatedAt:null,slots:{A:[slot('X'),slot(null)],B:[slot('Y'),slot(null)]},rules}),user,new Date('2026-12-01T09:00:00Z'));
 w.state='inWar';w.clan.members[0].attacks=[hit('X',1)];w.clan.attacks=1;
 const update=()=>sql.prepare('UPDATE wars SET state=?,data=? WHERE id=?').run(w.state,JSON.stringify(w),w.id);
 const changed={expectedUpdatedAt:p.updatedAt,rules:p.rules,slots:{...p.slots,A:[slot('X'),{target:'Y',manual:true,locked:true}]}};
 update();
 await assert.rejects(putWarPlan(db,w.id,req(changed),user,new Date('2026-12-01T12:00:00Z')),/noch nicht angegriffen/);
 w.clan.members[1].attacks=[{...hit('Y',2),stars:3,destructionPercentage:100}];w.clan.attacks=2;update();
 await assert.rejects(putWarPlan(db,w.id,req(changed),user,new Date('2026-12-01T12:00:00Z')),/3 Sternen/);
 w.clan.members[1].attacks=[{...hit('Y',2),stars:2}];update();
 assert.equal((await putWarPlan(db,w.id,req(changed),user,new Date('2026-12-01T12:00:00Z'))).slots.A[1].target,'Y');
 sql.close();
});

test('contradictory observations cannot establish when an attack occurred',async()=>{
 const {attackWindow}=await import('../public/js/warPlan.js');
 const w=make();w.timeline.reverse();
 assert.equal(attackWindow(w,2),null);
 assert.equal(lossPlanPenalties(w,plan).size,0);
});
test('live comparison counts observed best stars and ignores repeated own targets',()=>{
 const w=make();w.state='inWar';
 const slots={A:[slot('X'),slot('Y')],B:[slot('Y'),slot('X')]};
 assert.equal(slotExpectedStars(w,slots,()=>({distribution:[0,0,0,1]})),5);
});
