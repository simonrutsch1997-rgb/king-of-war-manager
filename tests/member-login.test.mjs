import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {STATEMENTS} from '../worker/schema.js';
import {handleAuth,getSession,cleanupAuth} from '../worker/auth.js';
import {canImportVillage,importVillage} from '../worker/village-import.js';
import {parseVillage,villageHistory,memberSignins} from '../worker/village.js';
import {storeClan} from '../worker/store.js';
import {villageHistoryHtml} from '../public/js/views/villageHistory.js';

const day=86400000,now=Date.now(),tag='#PQL',clanTag='#280RQCV22';
function exportFor(at=now){
    return {tag,timestamp:Math.floor(at/1000),buildings:[
        {data:1000001,lvl:15},{data:1000008,lvl:12,cnt:4},{data:1000008,lvl:13,timer:3600},
        {data:1000010,lvl:14,cnt:200},{data:1000010,lvl:15,cnt:100}],
        traps:[{data:12000000,lvl:8,cnt:6}],heroes:[{data:28000000,lvl:80}],
        password:'not stored',units:[{data:4000000,lvl:10}]};
}
function database(){
    const sqlite=new DatabaseSync(':memory:');
    for(const sql of STATEMENTS)sqlite.exec(sql);
    const db={prepare(sql){let args=[];return{
        bind(...values){args=values;return this;},
        async first(){return sqlite.prepare(sql).get(...args)??null;},
        async all(){return {results:sqlite.prepare(sql).all(...args)};},
        async run(){return {meta:{changes:Number(sqlite.prepare(sql).run(...args).changes)}};}
    };},async batch(stmts){sqlite.exec('BEGIN');try{for(const s of stmts)await s.run();sqlite.exec('COMMIT');}catch(e){sqlite.exec('ROLLBACK');throw e;}}};
    return {db,sqlite};
}
test('snapshot parser preserves counted levels, running upgrades and wall distributions without unrelated fields',()=>{
    const result=parseVillage(exportFor(),now);
    assert.deepEqual(result.summary.buildings,{count:6,levels:76,upgrading:1});
    assert.deepEqual(result.summary.walls,{count:300,levels:4300,upgrading:0,distribution:{14:200,15:100}});
    assert.deepEqual(result.summary.traps,{count:6,levels:48,upgrading:0});
    assert.equal(result.data.password,undefined);
    assert.equal(result.data.buildings[2].timer,3600);
    assert.throws(()=>parseVillage(exportFor(now-2*day),now),/fresh/);
    assert.throws(()=>parseVillage({...exportFor(),buildings:[]},now),/home village/);
    assert.throws(()=>parseVillage({...exportFor(),tag:'bad'},now),/valid player tag/);
    assert.throws(()=>parseVillage({...exportFor(),buildings:[{data:1000001,lvl:15,cnt:-1}]},now),/Invalid village item count/);
});
test('member login verifies ownership and live clan, stores weekly snapshots, revokes expired or departed sessions',async t=>{
    const {db,sqlite}=database(),env={DB:db,SITE_PASSWORD:'admin-test-password',GUEST_PASSWORD:'old-guest-password',CLAN_TAG:clanTag,COC_API_TOKEN:'mock-token'};
    let tokenValid=true,playerClan=clanTag;
    const calls=[];
    t.mock.method(globalThis,'fetch',async (url,options)=>{
        calls.push(String(url));
        return Response.json(String(url).endsWith('/verifytoken')?{status:tokenValid?'ok':'invalid'}:{tag,name:'Test member',clan:{tag:playerClan},townHallLevel:15});
    });
    const request=(name,body,cookie='',origin='https://app.example')=>new Request('https://app.example/api/auth/'+name,{method:'POST',headers:{Origin:origin,'Content-Type':'application/json','X-Requested-With':'fetch',Cookie:cookie},body:JSON.stringify(body)});
    const login=(body,at=now)=>handleAuth(request('member-login',body),env,'member-login',at);
    const payload={playerToken:'secret-player-token',village:exportFor()};
    const me=cookie=>new Request('https://app.example/api/auth/me',{headers:{Cookie:cookie}});
    // A cached roster alone may not establish clan membership or ownership.
    await storeClan(db,{tag:clanTag,name:'Test clan',memberList:[{tag,name:'Test member',role:'member',townHallLevel:15}]});
    const sharedGuest=await handleAuth(request('login',{password:env.GUEST_PASSWORD}),env,'login',now);
    assert.equal(sharedGuest.status,200);
    const guestCookie=sharedGuest.headers.get('Set-Cookie').split(';')[0];
    assert.equal((await getSession(me(guestCookie),env,now)).tag,'shared-guest');
    assert.equal((await getSession(me(guestCookie),env,now)).shared,false);
    assert.equal(await getSession(me(guestCookie),{...env,GUEST_PASSWORD:'changed-guest-password'},now),null);
    assert.equal((await handleAuth(request('logout-all',{},guestCookie),env,'logout-all',now)).status,403);
    assert.equal((await handleAuth(request('logout',{},guestCookie),env,'logout',now)).status,200);
    assert.equal(await getSession(me(guestCookie),env,now),null);
    assert.equal((await handleAuth(request('member-login',payload,'','https://evil.example'),env,'member-login',now)).status,403);
    tokenValid=false;
    assert.equal((await login(payload)).status,401);
    tokenValid=true;playerClan='#QGR';
    assert.equal((await login(payload)).status,403);
    assert.equal(sqlite.prepare('SELECT count(*) n FROM village_snapshots').get().n,0);
    playerClan=clanTag;
    const response=await login(payload);
    assert.equal(response.status,200);
    const cookie=response.headers.get('Set-Cookie').split(';')[0];
    assert.match(response.headers.get('Set-Cookie'),/Max-Age=604800/);
    const session=await getSession(me(cookie),env,now);
    assert.equal(session.tag,tag);
    assert.equal(session.shared,false);
    sqlite.prepare('INSERT INTO player_admins(tag,granted_at) VALUES (?,?)').run(tag,new Date(now).toISOString());
    assert.equal((await getSession(me(cookie),env,now)).shared,true);
    assert.equal((await handleAuth(request('logout-all',{},cookie),env,'logout-all',now)).status,403);
    assert.equal(await getSession(me(cookie),env,now+7*day),null);
    const stored=sqlite.prepare('SELECT data,summary FROM village_snapshots').get();
    assert.doesNotMatch(stored.data,/secret-player-token|not stored/);
    assert.equal((await login(payload)).status,200);
    assert.equal(sqlite.prepare('SELECT count(*) n FROM village_snapshots').get().n,1);
    // A fresh export a week later creates a dated second snapshot.
    const next=exportFor(now+7*day);
    next.buildings[1].lvl=13;
    const later=await login({playerToken:payload.playerToken,village:next},now+7*day);
    assert.equal(later.status,200);
    assert.equal((await later.clone().json()).user.shared,true);
    const history=await villageHistory(db,tag);
    assert.equal(history.snapshots.length,2);
    assert.equal(history.snapshots[0].summary.buildings.levels-history.snapshots[1].summary.buildings.levels,4);
    assert.match(villageHistoryHtml(history),/offense-categories/);
    assert.match(villageHistoryHtml(history),/%/);
    assert.equal(await getSession(me(cookie),env,now+7*day),null);
    // Newer authoritative roster excludes a member: revoke on next request.
    const nextCookie=later.headers.get('Set-Cookie').split(';')[0];
    sqlite.prepare('UPDATE clan_daily SET updated_at=?').run(new Date(now+7*day+1000).toISOString());
    sqlite.prepare('DELETE FROM member_daily WHERE tag=?').run(tag);
    assert.equal(await getSession(me(nextCookie),env,now+7*day+2000),null);
    assert.equal(sqlite.prepare('SELECT count(*) n FROM player_admins').get().n,0);
    await cleanupAuth(db,now+8*day);
    assert.equal(sqlite.prepare('SELECT count(*) n FROM member_sessions').get().n,0);
    assert.ok(calls.some(url=>url.includes('/verifytoken')));
});

 test('authoritative roster removal revokes every player session and appointment before a rejoin',async()=>{
    const {db,sqlite}=database();
    const clan={tag:clanTag,name:'Test clan',memberList:[{tag,name:'Test member',role:'member',townHallLevel:15}]};
    await storeClan(db,clan);
    sqlite.prepare('INSERT INTO player_admins(tag,granted_at) VALUES (?,?)').run(tag,new Date(now).toISOString());
    sqlite.prepare('INSERT INTO member_sessions(id_hash,tag,name,expires,verified_at) VALUES (?,?,?,?,?)').run('one',tag,'Test',now+day,new Date(now-day).toISOString());
    await storeClan(db,{...clan,memberList:[]});
    assert.equal(sqlite.prepare('SELECT count(*) n FROM member_sessions').get().n,0);
    assert.equal(sqlite.prepare('SELECT count(*) n FROM player_admins').get().n,0);
    assert.equal(sqlite.prepare('SELECT action FROM player_admin_audit').get().action,'clan-exit');
    await storeClan(db,clan);
    assert.equal(sqlite.prepare('SELECT count(*) n FROM player_admins').get().n,0);
    sqlite.close();
});

test('optional village login and admin-only successful login history',async t=>{
    const {db,sqlite}=database(),env={DB:db,SITE_PASSWORD:'admin-test-password',GUEST_PASSWORD:'guest-test-password',CLAN_TAG:clanTag,COC_API_TOKEN:'mock-token'};
    t.mock.method(globalThis,'fetch',async url=>Response.json(String(url).endsWith('/verifytoken')?{status:'ok'}:{tag,name:'Test member',clan:{tag:clanTag},townHallLevel:15}));
    const post=(name,body)=>handleAuth(new Request('https://app.example/api/auth/'+name,{method:'POST',headers:{Origin:'https://app.example','Content-Type':'application/json','X-Requested-With':'fetch'},body:JSON.stringify(body)}),env,name,now);
    const history=async res=>handleAuth(new Request('https://app.example/api/auth/login-history',{headers:{Cookie:res?.headers.get('Set-Cookie')?.split(';')[0]||''}}),env,'login-history',now);
    assert.equal((await post('member-login',{tag:'#QQQ',village:exportFor(),playerToken:'secret'})).status,400);
    const member=await post('member-login',{tag,playerToken:'secret'});
    assert.equal(member.status,200);
    assert.equal(sqlite.prepare('SELECT count(*) n FROM village_snapshots').get().n,0);
    assert.equal(sqlite.prepare('SELECT count(*) n FROM member_first_signin').get().n,1);
    const guest=await post('login',{password:env.GUEST_PASSWORD});
    const admin=await post('login',{password:env.SITE_PASSWORD});
    assert.equal((await history()).status,401);
    assert.equal((await history(member)).status,403);
    assert.equal((await history(guest)).status,403);
    sqlite.prepare('INSERT INTO player_admins(tag,granted_at) VALUES (?,?)').run(tag,new Date(now).toISOString());
    const delegated=await post('member-login',{tag,playerToken:'secret'});
    for(const res of [admin,delegated]){
        const log=await history(res); assert.equal(log.status,200);
        const {events}=await log.json();
        assert.deepEqual(events.map(x=>x.access),['player-admin-token','admin-password','guest-password','member-token']);
        assert.doesNotMatch(JSON.stringify(events),/secret|test-password/);
    }
    await cleanupAuth(db,now+91*day);
    assert.equal(sqlite.prepare('SELECT count(*) n FROM login_events').get().n,0);
    assert.equal(sqlite.prepare('SELECT count(*) n FROM member_first_signin').get().n,1);
});

test('authenticated village import permits own player and primary admin, never guest or another member',async()=>{
 const {db,sqlite}=database(),env={DB:db,CLAN_TAG:clanTag};
 const member={tag,role:'member',shared:false},appointed={tag,role:'leader',shared:true},primary={tag:'shared-admin',role:'leader',shared:true},guest={tag:'shared-guest',role:'guest',shared:false};
 const other='#QGR';
 assert.equal(canImportVillage(member,tag),true);assert.equal(canImportVillage(appointed,tag),true);
 assert.equal(canImportVillage(appointed,other),false);assert.equal(canImportVillage(guest,tag),false);assert.equal(canImportVillage(primary,other),true);
 const readPlayer=async tag=>({tag,townHallLevel:15,clan:{tag:clanTag}});
 const request=(village,origin='https://app.example')=>new Request('https://app.example/api/village-history/'+encodeURIComponent(village.tag),{method:'POST',headers:{Origin:origin,'Content-Type':'application/json','X-Requested-With':'fetch'},body:JSON.stringify({village})});
 const options={now,readPlayer};
 await assert.rejects(importVillage(request(exportFor()),env,guest,tag,options),e=>e.status===403);
 await assert.rejects(importVillage(request(exportFor()),env,member,other,options),e=>e.status===403);
 await assert.rejects(importVillage(request({...exportFor(),tag:other}),env,member,tag,options),e=>e.status===400);
 await assert.rejects(importVillage(request(exportFor(),'https://evil.example'),env,member,tag,options),e=>e.status===403);
 assert.equal((await importVillage(request(exportFor()),env,member,tag,options)).snapshots.length,1);
 assert.equal((await importVillage(request(exportFor()),env,member,tag,options)).snapshots.length,1);
 assert.equal((await importVillage(request({...exportFor(),tag:other}),env,primary,other,options)).snapshots.length,1);
 await storeClan(db,{tag:clanTag,name:'Clan',memberList:[{tag:other,name:'Other',role:'member',townHallLevel:15}]});
 assert.deepEqual(await memberSignins(db),{tags:[]});
 assert.equal(sqlite.prepare('SELECT count(*) n FROM village_snapshots').get().n,2);
});
