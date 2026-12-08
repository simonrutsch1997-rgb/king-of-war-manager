import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { activityRows } from '../public/js/activity-model.js';
import { defaultRules, validateRules } from '../public/js/activity-rules.js';
import { handleAuth, getSession } from '../worker/auth.js';
import { handleActivityRules } from '../worker/activity.js';
import { getClanGames } from '../worker/games.js';
import { STATEMENTS } from '../worker/schema.js';

const NOW = Date.parse('2026-12-08T12:00:00Z');
const DAY = 86400000;
const at = d => new Date(NOW-d*DAY).toISOString();
const date = d => at(d).slice(0,10);
function fixture() {
    const members = ['A','B','C','D'].map(tag=>({tag,name:tag,townHallLevel:16,role:'member'}));
    const wars = [25,20,15,10].map(d=>({
        kind:'regular',state:'warEnded',startTime:at(d+1),endTime:at(d),attacksPerMember:2,
        clan:{members:[{tag:'A',attacks:[{stars:3},{stars:2}]},{tag:'B'}]}
    }));
    wars.push({kind:'cwl',state:'warEnded',startTime:at(5),endTime:at(4),attacksPerMember:1,clan:{members:[{tag:'A',attacks:[{stars:3}]}]}});
    wars.push({kind:'regular',state:'inWar',startTime:at(0.1),endTime:at(-1),clan:{members:[{tag:'B'}]}});
    const raids=[22,15,8,1].map(d=>({state:'ended',startTime:at(d+3),endTime:at(d),members:[{tag:'A',attacks:6}]}));
    const games = {seasons:[{start:at(14),end:at(8),players:[
        {tag:'A',value:14000,startValue:10000,startAt:at(15),valueAt:at(7)},
        {tag:'B',value:10000,startValue:10000,startAt:at(15),valueAt:at(7)},
        {tag:'D',value:2000,startValue:1000,startAt:at(13),valueAt:at(7)}
    ]}],lifetime:{A:{value:14000,valueAt:at(0)}}};
    return {members,wars,raids,games,memberDates:Array.from({length:31},(_,i)=>date(i)),
        history:{trackingSince:date(60),joinedAt:{A:{date:date(60),beforeTracking:true},B:{date:date(60),beforeTracking:true},C:{date:date(2),beforeTracking:false},D:{date:date(60),beforeTracking:true}},warlog:[]}};
}
const byTag = rows => Object.fromEntries(rows.map(r=>[r.tag,r]));
test('tracking aggregates completed events; rules distinguish confirmed breaches and grace',()=>{
    const rows=byTag(activityRows(fixture(),defaultRules({demo:true}),NOW));
    assert.equal(rows.A.status,'active');
    assert.equal(rows.A.cw,4);
    assert.equal(rows.A.cwl,1);
    assert.equal(rows.A.attackCount,9);
    assert.equal(rows.A.avgStars,23/9);
    assert.equal(rows.A.currentPoints,4000);
    assert.equal(rows.A.lifetimePoints,14000);
    assert.equal(rows.A.raided,4);
    assert.equal(rows.B.currentPoints,0);
    assert.equal(rows.B.missed,8);
    assert.equal(rows.B.status,'violation');
    assert.equal(rows.C.status,'grace');
    assert.equal(rows.D.gamesPartial,true);
    assert.equal(rows.D.assessments.find(a=>a.rule==='games').status,'unknown');
});
test('failed sources, open events, missing history and disabled rules do not create violations',()=>{
    const data=fixture();
    data.available={wars:false,raids:false,games:false,history:false,memberDates:false};
    const row=activityRows(data,defaultRules({demo:true}),NOW)[0];
    assert.equal(row.status,'unknown');
    assert.equal(row.cw,null);
    assert.equal(row.currentPoints,null);
    assert.equal(row.raidCount,null);
    const fresh=fixture();fresh.games.seasons[0].end=null;
    assert.equal(activityRows(fresh,defaultRules({demo:true}),NOW)[0].assessments[0].status,'unknown');
    assert.equal(activityRows(fixture(),defaultRules(),NOW)[0].status,'unrated');
    const incomplete=fixture();incomplete.memberDates=[date(0)];incomplete.wars=[];incomplete.raids=[];
    const noHistory=activityRows(incomplete,defaultRules({demo:true}),NOW)[0];
    assert.equal(noHistory.cw,null);
    assert.equal(noHistory.raidCount,null);
    assert.equal(noHistory.failures,0);
});
test('strict validation rejects out of range, unknown and malformed rules',()=>{
    const d=defaultRules();
    assert.deepEqual(validateRules(d),d);
    for(const invalid of [{...d,periodDays:31},{...d,graceDays:-1},{...d,rules:{...d.rules,extra:{enabled:true,value:1}}},{...d,rules:{...d.rules,stars:{enabled:true,value:2.05}}},{...d,rules:{...d.rules,games:{enabled:'true',value:4000}}}]) assert.equal(validateRules(invalid),null);
});
function database(){
    const sqlite=new DatabaseSync(':memory:');
    for(const sql of STATEMENTS)sqlite.exec(sql);
    return {sqlite,DB:{prepare(sql){let args=[];return {sql,bind(...values){args=values;return this;},async first(){return sqlite.prepare(sql).get(...args)??null;},async all(){return {results:sqlite.prepare(sql).all(...args)};},async run(){return {meta:{changes:Number(sqlite.prepare(sql).run(...args).changes)}};}};},async batch(stmts){return Promise.all(stmts.map(s=>s.run()));}}};
}
test('password sessions, shared rules, rotation, CSRF, revocation and edit permissions',async()=>{
    const {DB,sqlite}=database();
    const env={DB,SITE_PASSWORD:'test-only-password-123'};
    const url='https://app.test/api/';
    const post=(path,body={},cookie='',origin='https://app.test',ip='192.0.2.1')=>new Request(url+path,{method:'POST',headers:{Origin:origin,'Content-Type':'application/json','X-Requested-With':'fetch',Cookie:cookie,'CF-Connecting-IP':ip},body:JSON.stringify(body)});
    const unsigned=new Request(url+'clan-rules');
    assert.equal((await handleActivityRules(unsigned,env)).status,401);
    assert.equal((await handleAuth(post('auth/login',{password:'wrong'}),env,'login')).status,401);
    assert.equal((await handleAuth(post('auth/login',{password:env.SITE_PASSWORD},'','https://evil.test'),env,'login')).status,403);
    assert.equal((await handleAuth(post('auth/login',{password:env.SITE_PASSWORD}),{DB},'login')).status,503);
    const login=await handleAuth(post('auth/login',{password:env.SITE_PASSWORD}),env,'login');
    assert.equal(login.status,200);
    const header=login.headers.get('Set-Cookie');
    assert.match(header,/Secure; HttpOnly; SameSite=Strict/);
    const cookie=header.split(';')[0];
    const get=async (e=env)=>(await handleActivityRules(new Request(url+'clan-rules',{headers:{Cookie:cookie}}),e));
    assert.equal((await get()).status,200);
    assert.equal((await get({...env,SITE_PASSWORD:'new-test-password-456'})).status,401);
    const settings=defaultRules();settings.rules.games.value=3000;
    const put=(settings,expectedRevision,origin='https://app.test')=>handleActivityRules(new Request(url+'clan-rules',{method:'PUT',headers:{Origin:origin,'Content-Type':'application/json','X-Requested-With':'fetch',Cookie:cookie},body:JSON.stringify({settings,expectedRevision})}),env);
    assert.equal((await (await get()).json()).revision,0);
    await assert.rejects(put(settings,0,'https://evil.test'),/cross-site/);
    assert.equal((await put(settings,0)).status,200);
    assert.equal((await (await get()).json()).settings.rules.games.value,3000);
    assert.equal((await put(settings,0)).status,409);
    assert.equal((await put(settings,1)).status,200);
    assert.equal((await handleAuth(post('auth/logout',{},cookie),env,'logout')).status,200);
    assert.equal((await get()).status,401);
    for(let i=0;i<8;i++)await handleAuth(post('auth/login',{password:'wrong'},'','https://app.test','192.0.2.2'),env,'login');
    assert.equal((await handleAuth(post('auth/login',{password:env.SITE_PASSWORD},'','https://app.test','192.0.2.2'),env,'login')).status,429);
    assert.deepEqual(await getClanGames(DB),{seasons:[],lifetime:{}});
    sqlite.close();
});
