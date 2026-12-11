import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {STATEMENTS} from '../worker/schema.js';
import {storeClan, setMeta, tryLease} from '../worker/store.js';
import {getClan,getHistory,getStatus,getWars} from '../worker/api.js';
import {refreshMembers} from '../worker/collect.js';
import {refreshGames,getClanGames} from '../worker/games.js';
import {gameObservation,completedGameObservation} from '../public/js/event-evidence.js';
import worker from '../worker/index.js';

function setup(){
    const sqlite = new DatabaseSync(':memory:');
    for(const sql of STATEMENTS) sqlite.exec(sql);
    const db = {
        prepare(sql){
            let args=[];
            return {bind(...a){args=a;return this;},
                async first(){return sqlite.prepare(sql).get(...args)??null;},
                async all(){return {results:sqlite.prepare(sql).all(...args)};},
                async run(){return {meta:{changes:Number(sqlite.prepare(sql).run(...args).changes)}};}};
        },
        async batch(stmts){sqlite.exec('BEGIN');try{for(const s of stmts)await s.run();sqlite.exec('COMMIT');}catch(e){sqlite.exec('ROLLBACK');throw e;}}
    };
    return {db,sqlite};
}
const existing={tag:'#PQL',name:'Existing',role:'member',townHallLevel:15,trophies:1000};
const newcomer={tag:'#GRC',name:'New member',role:'member',townHallLevel:14,trophies:2000};
const departed={tag:'#JUV',name:'Departed',role:'member',townHallLevel:12};
const clan={tag:'#280RQCV22',name:'King of War',memberList:[existing,departed]};
const envFor=db=>({DB:db,CLAN_TAG:clan.tag,COC_API_TOKEN:'mock-token',COC_API_BASE:'https://mock.example/v1',SITE_PASSWORD:'mock-admin-password',GUEST_PASSWORD:'mock-guest-password'});
const dayBefore=()=>new Date(Date.now()-86400000).toISOString().slice(0,10);

test('manual refresh fetches the real roster, adds new member and join date, removes departed and versions data',async t=>{
    const {db,sqlite}=setup(),env=envFor(db);
    await storeClan(db,clan,dayBefore());
    await setMeta(db,'last_success','hourly');
    const fresh={...clan,memberList:[{...existing,trophies:1200},newcomer]};
    const calls=[];
    const war={state:'preparation',teamSize:1,attacksPerMember:2,startTime:'20991211T120000.000Z',endTime:'20991212T120000.000Z',clan:{tag:clan.tag,name:clan.name,stars:0,attacks:0,members:[{tag:existing.tag,townhallLevel:15}]},opponent:{tag:'#YYY',name:'Enemy',stars:0,attacks:0,members:[{tag:'#YQL',townhallLevel:15}]}};
    t.mock.method(globalThis,'fetch',async url=>{calls.push(String(url));return Response.json(String(url).endsWith('/currentwar')?war:fresh)});
    const result=await refreshMembers(env);
    assert.deepEqual(result.tags,[existing.tag,newcomer.tag]);
    assert.ok(calls.includes('https://mock.example/v1/clans/%23280RQCV22/currentwar'));
    assert.equal(result.warState,'preparation');
    assert.equal(JSON.parse((await getWars(db)).text)[0].state,'preparation');
    const callCount=calls.length;
    const loaded=await getClan(db);
    assert.deepEqual(loaded.memberList.map(m=>m.tag).sort(),[existing.tag,newcomer.tag].sort());
    assert.equal(loaded.memberList.find(m=>m.tag===existing.tag).trophies,1200);
    const history=JSON.parse((await getHistory(db)).text);
    assert.deepEqual(history.joinedAt[newcomer.tag],{date:new Date().toISOString().slice(0,10),beforeTracking:false});
    assert.equal((await getStatus(db)).lastMemberRefresh,result.refreshedAt);
    assert.equal((await getStatus(db)).dataVersion,result.refreshedAt);
    assert.equal((await getStatus(db)).lastSuccess,'hourly');
    assert.equal((await refreshMembers(env)).cooldown,true);
    assert.equal(calls.length,callCount);
    const lease=await tryLease(db,'collect_lease',60000);
    assert.equal((await refreshMembers(env)).busy,true);
    await lease.release();
    // A malformed or unavailable API result must not remove the roster.
    sqlite.prepare("DELETE FROM meta WHERE key='last_member_refresh'").run();
    t.mock.restoreAll();
    t.mock.method(globalThis,'fetch',async()=>Response.json({...fresh,memberList:null}));
    await assert.rejects(refreshMembers(env),/roster unavailable/);
    assert.equal((await getClan(db)).memberList.length,2);
});

test('manual player batches bypass the normal schedule, refresh profiles and CG, and preserve failed readings',async t=>{
    const {db,sqlite}=setup(),env=envFor(db);
    await storeClan(db,{...clan,memberList:[existing,newcomer,departed]});
    const old=new Date(Date.now()-60_000).toISOString();
    sqlite.prepare('INSERT INTO games_players VALUES (?,?,?,?,?)').run(existing.tag,existing.name,15,1000,old);
    sqlite.prepare('INSERT INTO games_players VALUES (?,?,?,?,?)').run(departed.tag,departed.name,12,900,old);
    const profile={...existing,heroes:[{name:'Barbarian King',level:80,village:'home'}],troops:[],spells:[],heroEquipment:[],achievements:[{name:'Games Champion',value:1250}]};
    const calls=[];
    t.mock.method(globalThis,'fetch',async url=>{
        const tag=decodeURIComponent(String(url).split('/').at(-1));calls.push(tag);
        if(tag===existing.tag)return Response.json(profile);
        if(tag===newcomer.tag)return Response.json({...newcomer,heroes:[],troops:[],spells:[],heroEquipment:[]});
        return new Response('unavailable',{status:503});
    });
    const data=await refreshGames(env,new Date(),{tags:[existing.tag,newcomer.tag,departed.tag]});
    assert.deepEqual(data,{updated:2,failed:1,gamesMissing:1});
    assert.deepEqual(calls,[existing.tag,newcomer.tag,departed.tag]);
    assert.equal(sqlite.prepare('SELECT value FROM games_players WHERE tag=?').get(existing.tag).value,1250);
    assert.equal(sqlite.prepare('SELECT value FROM games_players WHERE tag=?').get(departed.tag).value,900);
    assert.equal(JSON.parse(sqlite.prepare('SELECT data FROM offense_profiles WHERE tag=?').get(existing.tag).data).heroes[0].level,80);
    assert.ok(sqlite.prepare('SELECT * FROM offense_profiles WHERE tag=?').get(newcomer.tag));
    assert.equal((await refreshGames(env,new Date(),{tags:['#QQQ']})).changedRoster,true);
    assert.equal(calls.length,3);
});

test('refresh endpoints require a signed-in admin, same-origin POST and valid current roster tags',async t=>{
    const {db}=setup(),env=envFor(db);
    await storeClan(db,clan);
    const ctx={waitUntil(){throw Error('unexpected background collection')}};
    const headers={Origin:'https://app.example','Content-Type':'application/json','X-Requested-With':'fetch'};
    const call=(path,body={},cookie='',extra={})=>worker.fetch(new Request('https://app.example/api/'+path,{method:'POST',headers:{...headers,Cookie:cookie,...extra},body:JSON.stringify(body)}),env,ctx);
    assert.equal((await call('refresh-members')).status,401);
    const login=async password=>(await call('auth/login',{password})).headers.get('Set-Cookie').split(';')[0];
    t.mock.method(globalThis,'fetch',async url=>Response.json(String(url).endsWith('/verifytoken')?{status:'ok'}:{...existing,clan:{tag:env.CLAN_TAG}}));
    const guest=(await call('auth/member-login',{playerToken:'test-token',village:{tag:existing.tag,timestamp:Math.floor(Date.now()/1000),buildings:[{data:1000001,lvl:15}]}})).headers.get('Set-Cookie').split(';')[0];
    const admin=await login(env.SITE_PASSWORD);
    assert.equal((await call('refresh-members',{},guest)).status,403);
    assert.equal((await call('refresh-members/profiles',{tags:[existing.tag]},guest)).status,403);
    assert.equal((await call('refresh-members',{},admin,{Origin:'https://evil.example'})).status,403);
    assert.equal((await call('refresh-members/profiles',{tags:[existing.tag,existing.tag]},admin)).status,400);
    assert.equal((await call('refresh-members/profiles',{tags:['#QQQ']},admin)).status,409);
    t.mock.restoreAll();
    t.mock.method(globalThis,'fetch',async()=>Response.json(clan));
    const result=await call('refresh-members',{},admin);
    assert.equal(result.status,200);
    assert.deepEqual((await result.json()).tags,[existing.tag,departed.tag]);
});

test('CG collector excludes counter declines and points across observed clan departures without erasing prior points',async t=>{
    const {db,sqlite}=setup(),env=envFor(db);
    const start=new Date();start.setUTCHours(12,0,0,0);
    const day=start.toISOString().slice(0,10),at=h=>new Date(+start+h*3600000);
    const roster={...clan,memberList:[existing,newcomer]};
    await storeClan(db,roster,day);
    sqlite.prepare('INSERT INTO games_players VALUES (?,?,?,?,?)').run(existing.tag,existing.name,15,1000,at(-1).toISOString());
    let value=1250,playerClan=clan.tag;
    t.mock.method(globalThis,'fetch',async()=>Response.json({...existing,clan:{tag:playerClan},achievements:[{name:'Games Champion',value}]}));
    await refreshGames(env,at(0),{tags:[existing.tag]});
    let game=(await getClanGames(db)).seasons[0],p=game.players[0];
    assert.equal(gameObservation(p,game).points,250);
    assert.equal(p.continuous,true);
    value=1200;
    await refreshGames(env,at(.5),{tags:[existing.tag]});
    assert.equal(sqlite.prepare('SELECT value FROM games_players WHERE tag=?').get(existing.tag).value,1250);
    playerClan='#OTHER';value=2000;
    await refreshGames(env,at(1),{tags:[existing.tag]});
    assert.equal(sqlite.prepare('SELECT value FROM games_players WHERE tag=?').get(existing.tag).value,1250);
    playerClan=clan.tag;value=2400;
    await refreshGames(env,at(2),{tags:[existing.tag]});
    game=(await getClanGames(db)).seasons[0];p=game.players[0];
    assert.equal(gameObservation(p,game).points,250);assert.equal(p.continuous,false);
    value=2700;await refreshGames(env,at(3),{tags:[existing.tag]});
    game=(await getClanGames(db)).seasons[0];p=game.players[0];
    assert.equal(gameObservation(p,game).points,550);
    assert.equal(gameObservation(p,{...game,end:at(2).toISOString()}).complete,false);
    assert.equal((await getClanGames(db)).lifetime[existing.tag].value,2700);
});
test('CG quiet-end detection requires fresh coverage, rather than the newest single reading',async t=>{
    const {db,sqlite}=setup(),env=envFor(db),now=new Date();now.setUTCHours(12,0,0,0);
    const day=now.toISOString().slice(0,10),season=day.slice(0,7),last=new Date(+now-40*3600000).toISOString(),first=new Date(+now-48*3600000).toISOString();
    await storeClan(db,{...clan,memberList:[existing,newcomer]},day);
    sqlite.prepare('INSERT INTO clan_games_seasons VALUES (?,?,?,NULL)').run(season,first,last);
    const row=sqlite.prepare('INSERT INTO clan_games VALUES (?,?,?,?,?,?,?,?)');
    row.run(season,existing.tag,existing.name,15,100,first,300,now.toISOString());
    row.run(season,newcomer.tag,newcomer.name,14,100,first,100,last);
    t.mock.method(globalThis,'fetch',async()=>new Response('unavailable',{status:503}));
    await refreshGames(env,now,{tags:[newcomer.tag]});
    assert.equal((await getClanGames(db)).seasons[0].end,null);
    sqlite.prepare('UPDATE clan_games SET value_at=? WHERE tag=?').run(now.toISOString(),newcomer.tag);
    await refreshGames(env,new Date(+now+60000),{tags:[newcomer.tag]});
    const game=(await getClanGames(db)).seasons[0];
    assert.equal(game.end,last);assert.equal(game.closureCutoff,new Date(Date.parse(last)+36*3600000).toISOString());
});

test('CG event freezes start roster, retaining departed members after same-day roster replacement',async t=>{
 const {db}=setup(),env=envFor(db),now=new Date();now.setUTCHours(12,0,0,0);
 const day=now.toISOString().slice(0,10);
 await storeClan(db,{...clan,memberList:[existing,departed]},day);
 await db.prepare('INSERT INTO games_players VALUES (?,?,?,?,?)').bind(existing.tag,existing.name,15,1000,new Date(+now-3600000).toISOString()).run();
 t.mock.method(globalThis,'fetch',async()=>Response.json({...existing,clan:{tag:clan.tag},achievements:[{name:'Games Champion',value:1400}]}));
 await refreshGames(env,now,{tags:[existing.tag]});
 await storeClan(db,{...clan,memberList:[existing,newcomer]},day);
 const game=(await getClanGames(db)).seasons[0];
 assert.equal(game.rosterSource,'captured');assert.deepEqual(game.rosterTags,[existing.tag,departed.tag].sort());
 assert.ok(!game.rosterTags.includes(newcomer.tag));
});
test('unverified older CG event is archived without claiming a confirmed end, and a new month is distinct',async t=>{
 const {db,sqlite}=setup(),env=envFor(db),now=new Date();now.setUTCHours(12,0,0,0);
 const day=now.toISOString().slice(0,10),old=new Date(+now-60*86400000).toISOString(),key=old.slice(0,7);
 await storeClan(db,{...clan,memberList:[existing]},day);
 sqlite.prepare('INSERT INTO clan_games_seasons VALUES (?,?,?,NULL)').run(key,old,old);
 sqlite.prepare('INSERT INTO clan_games VALUES (?,?,?,?,?,?,?,?)').run(key,existing.tag,existing.name,15,100,old,200,old);
 sqlite.prepare('INSERT INTO games_players VALUES (?,?,?,?,?)').run(existing.tag,existing.name,15,1000,new Date(+now-3600000).toISOString());
 t.mock.method(globalThis,'fetch',async()=>Response.json({...existing,clan:{tag:clan.tag},achievements:[{name:'Games Champion',value:1300}]}));
 await refreshGames(env,now,{tags:[existing.tag]});
 const [current,prior]=(await getClanGames(db)).seasons;
 assert.equal(current.season,day.slice(0,7));assert.equal(current.end,null);
 assert.equal(prior.season,key);assert.equal(prior.endConfirmed,false);
 assert.equal(gameObservation(prior.players[0],prior).complete,false);
 assert.equal(gameObservation(current.players[0],current).points,300);
});
