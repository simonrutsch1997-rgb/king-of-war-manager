import test from 'node:test';
import assert from 'node:assert/strict';
import {publishedTargetChanges,relevantTargetChanges,targetChangeScope} from '../public/js/member-target-notifications.js';
import {handleMemberNotifications} from '../worker/member-notifications.js';
import {DatabaseSync} from 'node:sqlite';
import {STATEMENTS} from '../worker/schema.js';
const at='2026-12-10T12:00:00Z',next='2026-12-10T13:00:00Z',later='2026-12-10T14:00:00Z';
const slot=(a,b)=>[{target:a},{target:b}];
test('only own semantic changes in an open published slot are reported',()=>{
 const old={at,slots:{'#P':slot('#A','#B'),'#Q':slot('#A','#B')}},changed={at:next,slots:{'#P':slot('#C','#B'),'#Q':slot('#C','#D')}};
 const plans={plans:{w:{slots:changed.slots,revisions:[old,changed],updatedAt:later},draft:{slots:changed.slots,frozen:true,revisions:[old],updatedAt:later}}};
 const rows=publishedTargetChanges(plans,'#P');
 assert.equal(rows.length,1);assert.equal(rows[0].at,next);assert.equal(rows[0].target,'#C');
 assert.equal(relevantTargetChanges(rows,[{type:'CW',id:'w',selected:true,limit:2,remaining:1}]).length,0);
 assert.equal(relevantTargetChanges(rows,[{type:'CW',id:'w',selected:true,limit:2,remaining:2}]).length,1);
 assert.equal(publishedTargetChanges({plans:{w:{slots:changed.slots,updatedAt:later}}},'#P').length,0);
});
test('CWL target changes are season-specific and derive from published history only',()=>{
 const p=(at,target)=>({at,lineups:{4:['#P']},tactics:{4:{targets:{'#P':target}}}});
 const rows=publishedTargetChanges({cwlPublished:{'2026-12':{history:[p(at,'#A')],published:p(next,'#B')}}},'#P');
 assert.equal(rows.length,1);
 assert.equal(relevantTargetChanges(rows,[{type:'CWL',season:'2026-11',round:4,selected:true,remaining:1}]).length,0);
 assert.equal(relevantTargetChanges(rows,[{type:'CWL',season:'2026-12',round:4,selected:true,remaining:1}]).length,1);
});
test('member notification endpoint cannot be accessed by guest or shared admin',async()=>{
 for(const user of [null,{tag:'shared-admin',shared:true},{tag:'shared-guest',role:'guest'}]){
  assert.equal((await handleMemberNotifications(new Request('https://example.test/api/my-target-changes'),{},user)).status,403);
 }
});
test('member target changes cannot be dismissed and expire after the relevant attack',async()=>{
 const sqlite=new DatabaseSync(':memory:');for(const sql of STATEMENTS)sqlite.exec(sql);
 const db={prepare(sql){const stmt=sqlite.prepare(sql);const wrap=args=>({first:async()=>stmt.get(...args)??null,all:async()=>({results:stmt.all(...args)}),run:async()=>stmt.run(...args),bind:(...args)=>wrap(args)});return wrap([]);}};
 const now=Date.now(),iso=t=>new Date(t).toISOString(),coc=t=>iso(t).replace(/[-:]/g,''),date=iso(now).slice(0,10);
 const roster=[{tag:'#P',name:'P'},{tag:'#Q',name:'Q'}];
 sqlite.prepare('INSERT INTO clan_daily(date,data,updated_at) VALUES(?,?,?)').run(date,JSON.stringify({tag:'#OWN',members:2,memberList:roster}),iso(now));
 for(const m of roster)sqlite.prepare('INSERT INTO member_daily(date,tag,data) VALUES(?,?,?)').run(date,m.tag,JSON.stringify(m));
 const w={state:'inWar',teamSize:2,attacksPerMember:2,startTime:coc(now-3600000),endTime:coc(now+3600000),clan:{tag:'#OWN',attacks:0,members:roster.map((m,i)=>({...m,mapPosition:i+1,townhallLevel:16}))},opponent:{tag:'#ENEMY',attacks:0,members:[{tag:'#A',mapPosition:1,townhallLevel:16},{tag:'#B',mapPosition:2,townhallLevel:16}]}};
 sqlite.prepare('INSERT INTO wars(id,kind,state,start_time,end_time,data,updated_at) VALUES(?,?,?,?,?,?,?)').run('w','regular',w.state,w.startTime,w.endTime,JSON.stringify(w),iso(now));
 const old={at:iso(now-2000),slots:{'#P':slot('#A','#B'),'#Q':slot('#B','#A')}},current={updatedAt:iso(now-1000),revisions:[old],slots:{'#P':slot('#B','#B'),'#Q':slot('#A','#A')}};
 sqlite.prepare('INSERT INTO war_plans(war_id,data,updated_at) VALUES(?,?,?)').run('w',JSON.stringify(current),current.updatedAt);
 const req=(tag,body)=>handleMemberNotifications(new Request('https://example.test/api/my-target-changes',body?{method:'POST',headers:{Origin:'https://example.test','X-Requested-With':'fetch','Content-Type':'application/json'},body:JSON.stringify(body)}:{}),{DB:db},{tag,role:'member'});
 const result=await (await req('#P')).json();assert.equal(result.changes.length,1);
 const change=result.changes[0];
 assert.equal((await req('#Q',{key:change.key,revision:change.revision})).status,405);
 assert.equal((await req('#P',{key:change.key,revision:change.revision})).status,405);
 sqlite.prepare('INSERT INTO member_notification_ack(tag,key,revision,created_at) VALUES(?,?,?,?)').run('#P',change.key,change.revision,iso(now));
 assert.equal((await (await req('#P')).json()).changes.length,1);
 w.clan.members[0].attacks=[{defenderTag:'#B'}];w.clan.attacks=1;
 sqlite.prepare('UPDATE wars SET data=?,updated_at=? WHERE id=?').run(JSON.stringify(w),iso(now+1000),'w');
 assert.equal((await (await req('#P')).json()).changes.length,0);
 assert.equal((await (await req('#Q')).json()).changes.length,1);
 sqlite.close();
});

test('free slots and withdrawal are changes but drafts, invalid targets and completed slots are not',()=>{
 const h=(at,slots)=>({at,slots:{'#P':slots}});
 const old=h(at,[{}, {target:'#B'}]),current=h(next,[{target:'#A'}, {target:'#B'}]);
 const rows=publishedTargetChanges({plans:{w:{slots:current.slots,revisions:[old],updatedAt:next}}},'#P');
 assert.equal(rows.length,1);assert.equal(rows[0].before,null);
 const task={type:'CW',id:'w',selected:true,limit:2,remaining:2,planKnown:true,targets:[{tag:'#A'}],own:{attacks:[]}};
 assert.equal(relevantTargetChanges(rows,[task]).length,1);
 assert.equal(relevantTargetChanges(rows,[{...task,planKnown:false}]).length,0);
 assert.equal(relevantTargetChanges(rows,[{...task,own:{attacks:[{defenderTag:'#A'}]}}]).length,0);
 assert.equal(relevantTargetChanges(rows,[{...task,remaining:1}]).length,0);
 const p=(at,strategy)=>({at,lineups:{4:['#P']},tactics:{4:{strategy,targets:{'#P':'#A'}}}});
 const free=publishedTargetChanges({cwlPublished:{'2026-12':{history:[p(at,'mirror')],published:p(next,'free')}}},'#P');
 assert.equal(free.length,1);assert.equal(free[0].target,null);
});

test('CWL changes use the matching task scope and disappear after the attack',()=>{
 const c={type:'CWL',season:'2026-12',round:4,target:'#B'};
 const t={type:'CWL',season:'2026-12',round:4,selected:true,remaining:1,targets:[{tag:'#B'}]};
 assert.equal(targetChangeScope(c),targetChangeScope(t));
 assert.notEqual(targetChangeScope(c),targetChangeScope({...t,round:5}));
 assert.equal(relevantTargetChanges([c],[t]).length,1);
 assert.equal(relevantTargetChanges([c],[{...t,remaining:0}]).length,0);
});
