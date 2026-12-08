import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { activityRows } from '../public/js/activity-model.js';
import { defaultRules, validateRules } from '../public/js/activity-rules.js';
import { canEditActivity } from '../worker/activity-auth.js';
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
test('only signed Access assertions for the intended application and named editors authorize production saves',async()=>{
    const {publicKey,privateKey}=await crypto.subtle.generateKey({name:'RSASSA-PKCS1-v1_5',modulusLength:2048,publicExponent:new Uint8Array([1,0,1]),hash:'SHA-256'},true,['sign','verify']);
    const jwk={...await crypto.subtle.exportKey('jwk',publicKey),kid:'test-key',alg:'RS256'};
    const issuer='https://activity-test.cloudflareaccess.com';
    const env={ACTIVITY_ACCESS_TEAM_DOMAIN:issuer,ACTIVITY_ACCESS_AUD:'aud-test',ACTIVITY_EDITOR_EMAILS:'simon@example.test, alex@example.test'};
    const fetcher=async url=>{assert.equal(url,issuer+'/cdn-cgi/access/certs');return Response.json({keys:[jwk]});};
    const payload={iss:issuer,aud:['aud-test'],exp:NOW/1000+3600,email:'simon@example.test'};
    async function token(overrides={},bad=false){
        const encode=o=>Buffer.from(JSON.stringify(o)).toString('base64url');
        const signed=encode({alg:'RS256',kid:'test-key'})+'.'+encode({...payload,...overrides});
        const sig=new Uint8Array(await crypto.subtle.sign('RSASSA-PKCS1-v1_5',privateKey,new TextEncoder().encode(signed)));
        if(bad)sig[0]^=1;
        return signed+'.'+Buffer.from(sig).toString('base64url');
    }
    const check=async (overrides,bad=false)=>canEditActivity(new Request('https://app.test/',{headers:{'Cf-Access-Jwt-Assertion':await token(overrides,bad)}}),env,null,{fetcher,now:NOW});
    assert.equal(await check({}),true);
    assert.equal(await check({email:'alex@example.test'}),true);
    assert.equal(await check({email:'other@example.test'}),false);
    assert.equal(await check({aud:['other']}),false);
    assert.equal(await check({iss:'https://other.cloudflareaccess.com'}),false);
    assert.equal(await check({exp:NOW/1000-1}),false);
    assert.equal(await check({},true),false);
    assert.equal(await canEditActivity(new Request('https://app.test/',{headers:{'Cf-Access-Authenticated-User-Email':'simon@example.test'}}),env),false);
    assert.equal(await canEditActivity(new Request('https://app.test/'),{}),false);
});
function database(){
    const sqlite=new DatabaseSync(':memory:');
    for(const sql of STATEMENTS)sqlite.exec(sql);
    return {sqlite,DB:{prepare(sql){let args=[];return {bind(...values){args=values;return this;},async first(){return sqlite.prepare(sql).get(...args)??null;},async all(){return {results:sqlite.prepare(sql).all(...args)};},async run(){return {meta:{changes:Number(sqlite.prepare(sql).run(...args).changes)}};}};}}};
}
test('saved rules are shared, revision guarded, CSRF protected and production read only by default',async()=>{
    const {DB,sqlite}=database();
    const env={DB,PREVIEW_DEMO:'1',CLAN_TAG:'#2PYQ8LUV0'};
    const production={DB,CLAN_TAG:'#280RQCV22'};
    const url='https://app.test/api/clan-rules';
    const get=async e=>(await handleActivityRules(new Request(url),e)).json();
    const put=(settings,expectedRevision,e=env,origin='https://app.test')=>handleActivityRules(new Request(url,{method:'PUT',headers:{Origin:origin,'Content-Type':'application/json','X-Requested-With':'fetch'},body:JSON.stringify({settings,expectedRevision})}),e);
    assert.equal((await get(production)).canEdit,false);
    assert.equal((await get(production)).settings.rules.games.enabled,false);
    const initial=await get(env);assert.equal(initial.revision,0);
    const settings=defaultRules({demo:true});settings.rules.games.value=3000;
    assert.equal((await put(settings,0,production)).status,403);
    await assert.rejects(put(settings,0,env,'https://evil.test'),/cross-site/);
    assert.equal((await put(settings,0)).status,200);
    assert.equal((await get(env)).settings.rules.games.value,3000);
    assert.equal((await put(settings,0)).status,409);
    settings.graceDays=14;
    assert.equal((await put(settings,1)).status,200);
    assert.equal((await get(env)).revision,2);
    assert.equal(sqlite.prepare('SELECT count(*) n FROM clan_rules').get().n,1);
    assert.deepEqual(await getClanGames(DB),{seasons:[],lifetime:{}});
    sqlite.close();
});
