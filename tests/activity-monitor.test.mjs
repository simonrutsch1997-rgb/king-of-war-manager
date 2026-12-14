import {test} from 'node:test';
import assert from 'node:assert/strict';
import {donationMetrics,monitorPriority} from '../public/js/views/activityMonitor.js';
import {handleActivityMonitor,saveMonitorSnapshot} from '../worker/activity-monitor.js';
import {STATEMENTS} from '../worker/schema.js';

test('donations use only current membership, count season resets and retain unknowns',()=>{
    const history={players:{'#A':[['2026-12-01',100,30],['2026-12-02',150,40],['2026-12-03',20,5],['2026-12-04',30,8]]}};
    const r=donationMetrics(history,{tag:'#A',joined:'2026-12-02'},'2026-12-01');
    assert.equal(r.donated,null);assert.equal(r.received,null);assert.equal(r.donationDays,1);assert.equal(r.donationRate,null);
    assert.equal(donationMetrics(history,{tag:'#A',joined:'2026-12-04'},'2026-12-01').donated,null);
    assert.equal(donationMetrics(null,{tag:'#A'},'2026-12-01').donated,null);
});
test('confirmed inactivity ranks before rule violations; unknown is not a breach',()=>{
    const active={status:'active',recommendation:'none',failures:0,inactivity:{state:'observed'}};
    const unknown={status:'unknown',recommendation:'unknown',failures:0,inactivity:{state:'unknown'}};
    const violation={status:'violation',recommendation:'warn',failures:2,inactivity:{state:'observed'}};
    assert.ok(monitorPriority(unknown)<monitorPriority(violation));
    assert.ok(monitorPriority({...active,recommendation:'kickReview',inactivity:{state:'flagged',days:7}})>monitorPriority(violation));
});
test('private monitor notes and histories require shared admin',async()=>{
    for(const user of [null,{shared:false},{shared:'true'}]){
        const r=await handleActivityMonitor(new Request('https://example.test/api/activity-monitor'),{},user);
        assert.equal(r.status,403);
    }
});
test('snapshot creation is idempotent and uses dedicated tables',async()=>{
    let calls=0;
    const db={prepare(sql){calls++;assert.match(sql,/SELECT date FROM activity_monitor_daily/);return {bind(){return {first:async()=>({date:'2026-12-10'})}}};}};
    await saveMonitorSnapshot({DB:db},Date.parse('2026-12-10T12:00:00Z'));
    assert.equal(calls,1);
    assert.ok(STATEMENTS.some(s=>s.includes('activity_monitor_daily')));
    assert.ok(STATEMENTS.some(s=>s.includes('activity_monitor_notes')));
});

import {DatabaseSync} from 'node:sqlite';
function memoryDb(){
    const sqlite=new DatabaseSync(':memory:');
    for(const sql of STATEMENTS)sqlite.exec(sql);
    const db={prepare(sql){const stmt=sqlite.prepare(sql);const wrap=args=>({first:async()=>stmt.get(...args)??null,all:async()=>({results:stmt.all(...args)}),run:async()=>({meta:{changes:Number(stmt.run(...args).changes)}}),bind:(...args)=>wrap(args)});return wrap([]);}};
    return {sqlite,db};
}
test('administrator can record warning and absence; invalid dates and foreign roster members are rejected',async()=>{
    const {sqlite,db}=memoryDb();
    sqlite.prepare('INSERT INTO member_daily(date,tag,data) VALUES(?,?,?)').run('2026-12-10','#P0Y','{}');
    const req=b=>new Request('https://example.test/api/activity-monitor',{method:'POST',headers:{Origin:'https://example.test','X-Requested-With':'fetch','Content-Type':'application/json'},body:JSON.stringify(b)});
    const admin={shared:true};
    const save=b=>handleActivityMonitor(req(b),{DB:db},admin);
    assert.equal((await save({tag:'#P0Y',kind:'warning',text:'Missed CW'})).status,200);
    assert.equal((await save({tag:'#P0Y',kind:'absence',text:'Holiday',start:'2026-12-10',end:'2026-12-17'})).status,200);
    assert.equal((await save({tag:'#P0Y',kind:'absence',text:'Holiday',start:'2026-12-32',end:'2027-01-03'})).status,400);
    assert.equal((await save({tag:'#P0Q',kind:'note',text:'Not a member'})).status,409);
    const get=async()=>await (await handleActivityMonitor(new Request('https://example.test/api/activity-monitor'),{DB:db},admin)).json();
    const first=await get();assert.equal(first.notes.length,2);
    assert.equal((await save({action:'delete',id:first.notes.find(n=>n.kind==='warning').id})).status,409);
    assert.equal((await save({action:'revoke',id:first.notes.find(n=>n.kind==='warning').id})).status,200);
    assert.ok((await get()).notes.find(n=>n.kind==='warning').revoked_at);
    assert.equal((await save({action:'revoke',id:first.notes.find(n=>n.kind==='warning').id})).status,409);
    assert.equal((await get()).notes.length,2);
    assert.equal((await save({action:'delete',id:first.notes.find(n=>n.kind==='absence').id})).status,200);
    assert.equal((await get()).notes.length,1);
    sqlite.close();
});
test('daily snapshot uses current roster and records unknown evidence without fabricating activity',async()=>{
    const {sqlite,db}=memoryDb(),now=Date.parse('2026-12-10T12:00:00Z'),at=new Date(now).toISOString();
    const m={tag:'#P0Y',name:'Player',townHallLevel:17,role:'member'};
    sqlite.prepare('INSERT INTO clan_daily(date,data,updated_at) VALUES(?,?,?)').run('2026-12-10',JSON.stringify({tag:'#2PYQ8LUV0'}),at);
    sqlite.prepare('INSERT INTO member_daily(date,tag,data) VALUES(?,?,?)').run('2026-12-10',m.tag,JSON.stringify(m));
    sqlite.prepare('INSERT INTO meta(key,value) VALUES(?,?)').run('last_success',JSON.stringify(at));
    sqlite.prepare('INSERT INTO meta(key,value) VALUES(?,?)').run('history_json',JSON.stringify({trackingSince:'2026-12-10',joinedAt:{[m.tag]:{date:'2026-12-10',beforeTracking:true}},warlog:[]}));
    await saveMonitorSnapshot({DB:db,PREVIEW_DEMO:'1',CLAN_TAG:'#2PYQ8LUV0'},now);
    const r=JSON.parse(sqlite.prepare('SELECT data FROM activity_monitor_daily').get().data).rows[0];
    assert.equal(r.inactivity,'unknown');assert.equal(r.days,null);assert.equal(r.tag,m.tag);
    sqlite.close();
});
test('score archive returns daily clan averages, rated roster and settings revision without exposing older individual rows',async()=>{
    const {sqlite,db}=memoryDb();
    const day=new Date().toISOString().slice(0,10);
    sqlite.prepare('INSERT INTO activity_monitor_daily(date,data) VALUES(?,?)').run(day,JSON.stringify({scoreComparable:true,valueRevision:3,rows:[{tag:'#A',score:80,coverage:90},{tag:'#B',score:0,coverage:50},{tag:'#C',score:null,coverage:0}]}));
    const result=await (await handleActivityMonitor(new Request('https://example.test/api/activity-monitor'),{DB:db},{shared:true})).json();
    assert.deepEqual(result.scoreHistory,[{date:day,score:40,coverage:70,rated:2,total:3,revision:3,modelRevision:1}]);
    sqlite.close();
});

test('history series preserves daily gaps, historical roster and rule revisions',async()=>{
    const {monitorHistorySeries}=await import('../public/js/views/activityMonitor.js');
    const h=monitorHistorySeries([{date:'2026-12-01',rulesRevision:1,rows:[{status:'active'},{status:'grace'}]},{date:'2026-12-03',rulesRevision:2,rows:[{status:'violation'}]}]);
    assert.deepEqual(h.days,['2026-12-01','2026-12-02','2026-12-03']);
    assert.deepEqual(h.series,[[1,null,0],[0,null,0],[0,null,1],[1,null,0],[0,null,0]]);
    assert.deepEqual(h.revisions,[1,null,2]);
    assert.ok(monitorPriority({recommendation:'kickReview',status:'active'})>monitorPriority({recommendation:'warn',status:'violation'}));
});

test('profile notes persist authenticated author and exact timestamp; former members may receive notes',async()=>{
    const {sqlite,db}=memoryDb();
    sqlite.prepare('INSERT INTO member_daily(date,tag,data) VALUES(?,?,?)').run('2026-12-09','#P0Y','{}');
    sqlite.prepare('INSERT INTO member_daily(date,tag,data) VALUES(?,?,?)').run('2026-12-10','#P0Q','{}');
    const req=b=>new Request('https://example.test/api/activity-monitor',{method:'POST',headers:{Origin:'https://example.test','X-Requested-With':'fetch','Content-Type':'application/json'},body:JSON.stringify(b)});
    const admin={shared:true,tag:'#P0Q',name:'Alex'};
    assert.equal((await handleActivityMonitor(req({tag:'#P0Y',kind:'note',text:'Beobachten',author_name:'Forged'}),{DB:db},admin)).status,200);
    const read=new Request('https://example.test/api/activity-monitor?tag=%23P0Y');
    const {notes}=await (await handleActivityMonitor(read,{DB:db},admin)).json();
    assert.equal(notes.length,1);assert.equal(notes[0].author_name,'Alex');assert.equal(notes[0].author_tag,'#P0Q');assert.ok(Number.isFinite(Date.parse(notes[0].created_at)));
    assert.equal((await handleActivityMonitor(read,{DB:db},{shared:false})).status,403);
    assert.equal((await handleActivityMonitor(req({tag:'#P0Y',kind:'warning',text:'Warnung'}),{DB:db},admin)).status,409);
    sqlite.close();
});

test('rule event waiver is admin-only and reversible, retaining audit history',async()=>{
 const {sqlite,db}=memoryDb(),admin={shared:true,tag:'shared-admin'}, event={tag:'#P0Y',rule:'missed',event_key:'war:sample',reason:'excused'};
 const req=action=>new Request('https://example.test/api/activity-monitor',{method:'POST',headers:{Origin:'https://example.test','X-Requested-With':'fetch','Content-Type':'application/json'},body:JSON.stringify({...event,action})});
 assert.equal((await handleActivityMonitor(req('waive-violation'),{DB:db},{shared:false})).status,403);
 assert.equal((await handleActivityMonitor(req('waive-violation'),{DB:db},admin)).status,200);
 const get=async()=>await (await handleActivityMonitor(new Request('https://example.test/api/activity-monitor'),{DB:db},admin)).json();
 assert.equal((await get()).ruleOverrides[0].action,'waive');
 assert.equal((await get()).ruleOverrides[0].reason,'excused');
 assert.equal((await handleActivityMonitor(req('waive-violation'),{DB:db},admin)).status,200);
 assert.equal(sqlite.prepare('SELECT count(*) n FROM rule_violation_overrides').get().n,1);
 assert.equal((await handleActivityMonitor(req('restore-violation'),{DB:db},admin)).status,200);
 assert.equal((await get()).ruleOverrides[0].action,'restore');
 assert.equal(sqlite.prepare('SELECT count(*) n FROM rule_violation_overrides').get().n,2);
 sqlite.close();
});
