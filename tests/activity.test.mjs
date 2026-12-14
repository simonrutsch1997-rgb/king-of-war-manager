import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { activityRows as evaluateActivityRows } from '../public/js/activity-model.js';
import { defaultRules, validateRules } from '../public/js/activity-rules.js';
import { handleAuth, getSession, requireRole } from '../worker/auth.js';
import { handleActivityRules } from '../worker/activity.js';
import { getClanGames } from '../worker/games.js';
import { STATEMENTS } from '../worker/schema.js';

// Synthetic records use the same required counters as confirmed API snapshots.
function activityRows(data,settings,now){
    const wars=data.wars.map(w=>({...w,teamSize:w.teamSize??w.clan.members.length,clan:{...w.clan,attacks:w.clan.attacks??w.clan.members.reduce((n,m)=>n+(m.attacks?.length||0),0),members:w.clan.members.map(m=>({...m,attacks:m.attacks?.map(a=>({...a,destructionPercentage:a.destructionPercentage??(a.stars===3?100:75)}))}))}}));
    const archiveWars=data.archiveWars?.map(w=>({...w,attacks:w.attacks.map(a=>({...a,destruction:a.destruction??(a.stars===3?100:75)}))}));
    return evaluateActivityRows({...data,wars,archiveWars},settings,now);
}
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
    const raids=[22,15,8,1].map(d=>({state:'ended',rosterTags:['A','B','C','D'],startTime:at(d+3),endTime:at(d),totalAttacks:6,members:[{tag:'A',attacks:6,attackLimit:5,bonusAttackLimit:1}]}));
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
    assert.equal(rows.A.raidCount,4);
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
test('CWL nonattacks are independent of the general rule, even with incomplete history',()=>{
    const data=fixture();
    data.wars=[{kind:'cwl',state:'warEnded',startTime:at(3),endTime:at(2),attacksPerMember:1,
        clan:{members:[{tag:'A',attacks:[{stars:3}]},{tag:'B'}]}}];
    data.memberDates=[date(0)];
    data.history.trackingSince=date(0);
    data.history.joinedAt={A:{date:date(0),beforeTracking:true},B:{date:date(0),beforeTracking:true}};
    const settings=defaultRules();
    settings.graceDays=0;
    settings.rules.missed={enabled:true,value:0};
    let rows=byTag(activityRows(data,settings,NOW));
    assert.equal(rows.B.missed,1);
    assert.equal(rows.B.cwl,1);
    assert.equal(rows.B.failures,0);
    assert.equal(rows.B.assessments[0].status,'unknown');
    settings.rules.missedCwl={enabled:true,value:0};
    rows=byTag(activityRows(data,settings,NOW));
    assert.equal(rows.B.status,'violation');
    assert.equal(rows.B.failures,1);
    assert.equal(rows.B.assessments.find(a=>a.rule==='missedCwl').status,'fail');
    assert.equal(rows.A.assessments.find(a=>a.rule==='missedCwl').status,'pass');
    assert.notEqual(rows.C.status,'violation');
    settings.rules.missedCwl.value=1;
    assert.equal(byTag(activityRows(data,settings,NOW)).B.failures,0);
    settings.rules.missed.enabled=false;
    settings.rules.missedCwl.value=0;
    data.available={wars:false};
    assert.equal(byTag(activityRows(data,settings,NOW)).B.status,'unknown');
});
test('sole enabled rule breaches are red; multiple enabled rules keep yellow and red tiers',()=>{
    const data=fixture(), settings=defaultRules();
    settings.graceDays=0;
    settings.rules.games={enabled:true,value:4000};
    assert.equal(byTag(activityRows(data,settings,NOW)).B.status,'violation');
    settings.rules.missed={enabled:true,value:4};
    assert.equal(byTag(activityRows(data,settings,NOW)).B.status,'review');
    settings.rules.missed.value=3;
    assert.equal(byTag(activityRows(data,settings,NOW)).B.status,'violation');
    settings.rules.games.enabled=false;
    settings.rules.missed.value=4;
    assert.equal(byTag(activityRows(data,settings,NOW)).B.status,'active');
});
test('missed attacks evaluation still excludes ongoing wars, prior memberships and grace',()=>{
    const data=fixture(), settings=defaultRules();
    settings.rules.missed={enabled:true,value:0};
    settings.graceDays=0;
    data.history.joinedAt.B={date:date(2),beforeTracking:false};
    let rows=byTag(activityRows(data,settings,NOW));
    assert.equal(rows.B.missed,8); // historical total remains visible
    assert.equal(rows.B.failures,0); // previous membership not penalized
    data.wars.push({kind:'regular',state:'warEnded',startTime:at(1),endTime:at(0.5),clan:{members:[{tag:'B'}]}});
    rows=byTag(activityRows(data,settings,NOW));
    assert.equal(rows.B.status,'violation');
    settings.graceDays=7;
    rows=byTag(activityRows(data,settings,NOW));
    assert.equal(rows.B.status,'grace');
    assert.equal(rows.B.failures,0);
});
test('new members after grace can breach raid participation even when stars and regular CW are unknown',()=>{
    const data=fixture(), settings=defaultRules();
    data.history.joinedAt.C={date:date(10),beforeTracking:false};
    data.wars=[];
    data.raids=[{state:'ended',rosterTags:['A','B','C','D'],startTime:at(2.5),endTime:at(0.5),totalAttacks:6,members:[{tag:'A',attacks:6,attackLimit:5,bonusAttackLimit:1}]}];
    settings.rules.raids={enabled:true,value:100};
    settings.rules.cw.enabled=true;
    settings.rules.stars.enabled=true;
    let c=byTag(activityRows(data,settings,NOW)).C;
    assert.equal(c.status,'review');
    assert.equal(c.failures,1);
    assert.deepEqual(c.assessments.find(a=>a.rule==='raids'),{rule:'raids',status:'fail',value:0,limit:100});
    assert.equal(c.assessments.find(a=>a.rule==='stars').status,'unknown');
    assert.equal(c.assessments.find(a=>a.rule==='cw').status,'unknown');
    settings.rules.stars.enabled=false;
    settings.rules.cw.enabled=false;
    assert.equal(byTag(activityRows(data,settings,NOW)).C.status,'violation');
    data.available={raids:false};
    assert.equal(byTag(activityRows(data,settings,NOW)).C.status,'unknown');
    data.available={};
    data.raids[0].startTime=at(5); // weekend started during grace
    assert.equal(byTag(activityRows(data,settings,NOW)).C.status,'unknown');
});
test('three eligible observed attacks permit an average without complete CW history',()=>{
    const data=fixture(), settings=defaultRules();
    data.history.joinedAt.C={date:date(10),beforeTracking:false};
    data.wars=[1.5,1,0.5].map(d=>({kind:'cwl',state:'warEnded',startTime:at(d+1),endTime:at(d),attacksPerMember:1,
        clan:{members:[{tag:'C',attacks:[{stars:1}]}]}}));
    settings.rules.stars={enabled:true,value:2};
    settings.rules.cw.enabled=true;
    let c=byTag(activityRows(data,settings,NOW)).C;
    assert.equal(c.status,'review');
    assert.equal(c.assessments.find(a=>a.rule==='stars').value,1);
    assert.equal(c.assessments.find(a=>a.rule==='stars').status,'fail');
    data.wars.pop();
    c=byTag(activityRows(data,settings,NOW)).C;
    assert.equal(c.status,'unknown');
    assert.equal(c.failures,0);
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

test('member sessions may read rules and plans but cannot write, revoke others or escalate',async t=>{
    const {DB,sqlite}=database();
    const env={DB,SITE_PASSWORD:'admin-test-password',GUEST_PASSWORD:'guest-test-password',CLAN_TAG:'#PQL',COC_API_TOKEN:'mock-token'};
    t.mock.method(globalThis,'fetch',async url=>Response.json(String(url).endsWith('/verifytoken')?{status:'ok'}:{tag:'#GRC',name:'Member',clan:{tag:env.CLAN_TAG},townHallLevel:15}));
    const origin='https://app.test',url=origin+'/api/';
    const post=(path,password,cookie='')=>new Request(url+path,{method:'POST',headers:{Origin:origin,'Content-Type':'application/json','X-Requested-With':'fetch',Cookie:cookie},body:JSON.stringify({password})});
    const admin=await handleAuth(post('auth/login',env.SITE_PASSWORD),env,'login');
    const guest=await handleAuth(new Request(url+'auth/member-login',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json','X-Requested-With':'fetch'},body:JSON.stringify({playerToken:'mock',village:{tag:'#GRC',timestamp:Math.floor(Date.now()/1000),buildings:[{data:1000001,lvl:15}]}})}),env,'member-login');
    assert.equal(admin.status,200);assert.equal(guest.status,200);
    const ac=admin.headers.get('Set-Cookie').split(';')[0],gc=guest.headers.get('Set-Cookie').split(';')[0];
    const req=(cookie,method='GET')=>new Request(url+'clan-rules',{method,headers:{Cookie:cookie,Origin:origin,'X-Requested-With':'fetch'}});
    assert.equal((await getSession(req(ac),env)).shared,true);
    assert.equal((await getSession(req(gc),env)).tag,'#GRC');
    assert.equal((await getSession(req(gc),env)).shared,false);
    assert.equal((await handleActivityRules(req(gc),env)).status,403);
    assert.equal((await handleActivityRules(req(gc,'PUT'),env)).status,403);
    assert.equal((await requireRole(req(gc),env,['leader','member','guest'])).role,'member');
    await assert.rejects(requireRole(req(gc,'PUT'),env,['leader','coLeader']),e=>e.status===403);
    assert.equal((await handleAuth(post('auth/logout-all',null,gc),env,'logout-all')).status,403);
    assert.equal((await getSession(req(ac),env)).shared,true);
    assert.equal((await getSession(req(gc),{...env,GUEST_PASSWORD:'rotated-guest-password'})).tag,'#GRC');
    assert.equal((await getSession(req(ac),{...env,GUEST_PASSWORD:'rotated-guest-password'})).shared,true);
    assert.equal((await handleAuth(post('auth/logout',null,gc),env,'logout')).status,200);
    assert.equal(await getSession(req(gc),env),null);
    assert.equal((await getSession(req(ac),env)).shared,true);
    assert.equal((await handleAuth(post('auth/login',env.GUEST_PASSWORD),{...env,GUEST_PASSWORD:env.SITE_PASSWORD},'login')).status,401);
    sqlite.close();
});

test('CW and CWL appearances share the minimum participation rule without penalizing bench players',()=>{
    const data=fixture(), settings=defaultRules();
    settings.graceDays=0;
    settings.rules.cw={enabled:true,value:5};
    let rows=byTag(activityRows(data,settings,NOW));
    assert.deepEqual(rows.A.assessments[0],{rule:'cw',status:'pass',value:5,limit:5});
    assert.deepEqual(rows.B.assessments[0],{rule:'cw',status:'pass',value:4,limit:4});
    data.wars=data.wars.filter(w=>w.kind==='cwl');
    rows=byTag(activityRows(data,settings,NOW));
    assert.deepEqual(rows.A.assessments[0],{rule:'cw',status:'pass',value:1,limit:1});
    assert.equal(rows.B.assessments[0].status,'unknown');
    assert.equal(rows.B.failures,0);
});

test('stored CWL participation before roster tracking is shown and can satisfy the rule',()=>{
    const data=fixture(), settings=defaultRules();
    settings.rules.cw={enabled:true,value:4};
    data.wars=Array.from({length:7},(_,i)=>({kind:'cwl',state:'warEnded',startTime:at(12-i),endTime:at(11-i),clan:{members:[{tag:'A',attacks:[{stars:3}]}]}}));
    data.history.trackingSince=date(2);
    data.history.joinedAt.A={date:date(2),beforeTracking:true};
    data.memberDates=[date(0),date(1),date(2)];
    const rows=byTag(activityRows(data,settings,NOW));
    assert.equal(rows.A.cwl,7);
    assert.deepEqual(rows.A.assessments[0],{rule:'cw',status:'pass',value:7,limit:4});
    assert.equal(rows.B.assessments[0].status,'unknown');
    settings.rules.cw.value=8;
    assert.deepEqual(byTag(activityRows(data,settings,NOW)).A.assessments[0],{rule:'cw',status:'unknown',value:7,limit:8});
});

test('archived own-clan CWL counts in current roster statistics and minimum participation without duplicating official wars',()=>{
    const data=fixture(),settings=defaultRules();
    data.clan={tag:'#CLAN'};
    data.wars[4].opponent={tag:'#ENEMY'};
    data.archiveWars=[
        {tag:'A',clan:'#CLAN',enemy:'#ENEMY',kind:'CWL',date:at(4),attacks:[{stars:3}]},
        {tag:'A',clan:'#CLAN',enemy:'#OTHER',kind:'CWL',date:at(3),attacks:[{stars:2}]},
        {tag:'A',clan:'#PAST',enemy:'#OTHER',kind:'CWL',date:at(2),attacks:[{stars:0}]}
    ];
    settings.rules.cw={enabled:true,value:6};
    const row=byTag(activityRows(data,settings,NOW)).A;
    assert.equal(row.cwl,2);
    assert.equal(row.attackCount,10);
    assert.equal(row.assessments[0].value,6);
    assert.equal(row.assessments[0].status,'pass');
});

test('one missed event per CW regardless of missed attack count; CWL stays separate',()=>{
    const data=fixture(),settings=defaultRules();
    data.wars.forEach(w=>{Object.assign(w.clan,{stars:1,destructionPercentage:50});w.opponent={...w.opponent,stars:2,destructionPercentage:75};});
    settings.graceDays=0;
    settings.rules.missed={enabled:true,value:2};
    data.wars[0].clan.members[1].attacks=[{stars:2}];
    data.wars[1].clan.members[1].attacks=[{stars:2},{stars:3}];
    data.wars[2].clan.members[1].attacks=[{stars:1},{stars:1}];
    data.wars[4].clan.members.push({tag:'B'});
    const row=byTag(activityRows(data,settings,NOW)).B;
    assert.equal(row.missed,4); // 1 + 2 + 1
    assert.equal(row.missedEvents,3);
    assert.deepEqual(row.assessments[0],{rule:'missed',status:'pass',value:2,limit:2});
    assert.deepEqual(row.missedWars.map(w=>w.missing),[1,2,1]);
});

test('management uses the same validated event evidence as event views',()=>{
    const data=fixture(), settings=defaultRules();
    settings.rules.games={enabled:true,value:4000};
    settings.rules.raids={enabled:true,value:75};
    data.games.seasons[0].players[0].value=9999;
    data.raids.forEach(r=>r.totalAttacks=7);
    const a=byTag(activityRows(data,settings,NOW)).A;
    assert.equal(a.currentPoints,null);
    assert.equal(a.raidRate,null);
    assert.equal(a.raidCount,null);
    assert.equal(a.failures,0);
    assert.equal(a.status,'unknown');
});

test('overlapping partial local and full archive war are merged, not dropped or counted twice',()=>{
    const data=fixture(),settings=defaultRules();
    settings.graceDays=0;
    settings.rules.missed={enabled:true,value:0};
    data.clan={tag:'#CLAN'};
    data.wars=[{id:'one',kind:'regular',state:'warEnded',startTime:at(5),endTime:at(4),teamSize:2,attacksPerMember:2,clan:{tag:'#CLAN',attacks:2,members:[{tag:'A',attacks:[{order:1,defenderTag:'X',stars:2,destructionPercentage:75}]}]},opponent:{tag:'#ENEMY'}}];
    data.archiveWars=[{tag:'A',clan:'#CLAN',enemy:'#ENEMY',kind:'CW',date:at(4),used:2,available:2,attacks:[{order:1,defender:'X',stars:2,destruction:75},{order:2,defender:'Y',stars:3,destruction:100}]}];
    const a=byTag(evaluateActivityRows(data,settings,NOW)).A;
    assert.equal(a.cw,1);assert.equal(a.attackCount,2);assert.equal(a.avgStars,2.5);
    assert.equal(a.missed,0);assert.equal(a.failures,0);
    data.archiveWars=[];
    const partial=byTag(evaluateActivityRows(data,settings,NOW)).A;
    assert.equal(partial.missed,null);assert.equal(partial.failures,0);
});

test('strict CWL no-attack rule is configurable, independent of plan and grace, without double counting',()=>{
 const data=fixture();
 data.wars.push({kind:'cwl',state:'warEnded',startTime:at(1),endTime:at(.1),attacksPerMember:1,clan:{members:[{tag:'C',attacks:[]}]}});
 const settings=defaultRules({strictCwl:true});
 settings.rules.missed.enabled=true;
 settings.rules.missed.value=0;
 let row=byTag(activityRows(data,settings,NOW)).C;
 assert.equal(row.status,'violation');
 assert.deepEqual(row.assessments.find(a=>a.rule==='missedCwl'),{rule:'missedCwl',status:'fail',value:1,limit:0});
 assert.equal(row.assessments.find(a=>a.rule==='missed').status,'grace');
 settings.rules.missedCwl.value=1;
 assert.equal(byTag(activityRows(data,settings,NOW)).C.assessments.find(a=>a.rule==='missedCwl').status,'pass');
 settings.rules.missedCwl.enabled=false;
 assert.equal(byTag(activityRows(data,settings,NOW)).C.status,'grace');
 const legacy=defaultRules();delete legacy.rules.missedCwl;
 assert.deepEqual(validateRules(legacy).rules.missedCwl,{enabled:true,value:0});
});

test('donation ratio is opt-in and legacy clan rules migrate without changing assessments',()=>{
 const legacy=defaultRules();delete legacy.rules.donations;
 assert.deepEqual(validateRules(legacy).rules.donations,{enabled:false,value:50});
 assert.equal(defaultRules({demo:true}).rules.donations.enabled,false);
 const bad=defaultRules();bad.rules.donations.value=1001;assert.equal(validateRules(bad),null);
});
test('donation rule uses observed eligible periods, honors grace, and does not penalize gaps',()=>{
 const f=fixture(),settings=defaultRules();settings.rules.donations={enabled:true,value:50};
 const series=(don,rec)=>Array.from({length:31},(_,i)=>[date(30-i),i*don,i*rec]);
 f.donations={players:{A:series(5,10),B:series(1,10),C:series(0,10),D:series(0,0)}};
 let rows=byTag(activityRows(f,settings,NOW));
 assert.equal(rows.A.assessments[0].status,'pass');assert.equal(rows.A.assessments[0].value,50);
 assert.equal(rows.B.status,'violation');assert.equal(rows.B.assessments[0].value,10);
 assert.equal(rows.C.status,'grace');assert.equal(rows.D.assessments[0].status,'pass');
 assert.equal(rows.D.assessments[0].value,null);
 f.donations.players.B.splice(15,1);rows=byTag(activityRows(f,settings,NOW));
 assert.equal(rows.B.status,'unknown');
});

test('donation rule and management metrics use the same valid days across season resets',async()=>{
 const {donationMetrics}=await import('../public/js/management-assessment.js');
 const f=fixture(),settings=defaultRules();settings.rules.donations={enabled:true,value:50};
 const series=(don,rec)=>Array.from({length:31},(_,i)=>[date(30-i),i<15?100+i*don:3+(i-15)*don,i<15?200+i*rec:1+(i-15)*rec,i<15?'old':'new']);
 f.donations={players:{A:series(5,10),B:series(1,10),C:series(0,10),D:series(0,0).map(r=>[r[0],0,0,r[3]])}};
 const rows=byTag(activityRows(f,settings,NOW));
 for(const [tag,status] of [['A','pass'],['B','fail'],['D','pass']]){
   const a=rows[tag].assessments[0],m=donationMetrics(f.donations,rows[tag],date(30));
   assert.equal(a.status,status);assert.equal(a.resetDays,1);assert.equal(a.missingDays,0);
   assert.equal(a.donated,m.donated);assert.equal(a.received,m.received);assert.equal(a.days,m.donationDays);
 }
 assert.equal(rows.C.status,'grace');
 f.donations.players.B.splice(20,1);
 assert.equal(byTag(activityRows(f,settings,NOW)).B.status,'unknown');
 f.available={donations:false};assert.equal(byTag(activityRows(f,settings,NOW)).A.status,'unknown');
 f.available={};f.status={lastSuccess:at(2)};
 const stale=byTag(activityRows(f,settings,NOW)).A;
 assert.equal(stale.status,'unknown');assert.equal(donationMetrics(f.donations,stale,date(30)).donated,null);
});

test('each of the eight rules independently passes at its threshold, fails beyond it and ignores disabled rules',()=>{
 const f=fixture();
 f.wars.forEach(w=>{Object.assign(w.clan,{stars:1,destructionPercentage:50});w.opponent={...w.opponent,stars:2,destructionPercentage:75};});
 f.donations={players:{A:Array.from({length:31},(_,i)=>[date(30-i),5*i,10*i,'season'])}};
 f.wars[0].clan.members[0].attacks=[{stars:2}];
 f.raids.forEach(r=>Object.assign(r.members[0],{attackLimit:5,bonusAttackLimit:1})); f.raids[0].members[0].attacks=5; f.raids[0].totalAttacks=5;
 f.wars[4].clan.members.push({tag:'B'});
 for(const [rule,tag,pass,fail] of [
    ['games','A',4000,4001],['raids','B',0,1],
    ['raids','A',95,100],['cw','D',0,1],
    ['missed','A',1,0],['missedCwl','B',1,0],
    ['stars','A',2.4,2.6],['donations','A',50,51]
 ]){
    const settings=defaultRules();settings.graceDays=0;
    settings.rules[rule]={enabled:true,value:pass};
    const assess=()=>byTag(activityRows(f,settings,NOW))[tag].assessments;
    assert.equal(assess()[0]?.status,'pass',rule+' pass');
    settings.rules[rule].value=fail;
    assert.equal(assess()[0]?.status,'fail',rule+' fail');
    settings.rules[rule].enabled=false;
    assert.equal(assess().length,0,rule+' disabled');
 }
});

test('all covered Clan Games in the rules window count, rather than only the latest',()=>{
 const data=fixture(),rules=defaultRules({demo:true});rules.periodDays=60;
 const latest=data.games.seasons[0];latest.rosterTags=['A','B','D'];
 data.games.seasons.push({start:at(46),end:at(40),rosterTags:['A','B'],players:[
 {tag:'A',startAt:at(47),valueAt:at(39),startValue:10000,value:10000},
 {tag:'B',startAt:at(47),valueAt:at(39),startValue:10000,value:14000}]});
 const a=byTag(activityRows(data,rules,NOW)).A;
 assert.equal(a.assessments.find(x=>x.rule==='games').status,'fail');
});

test('optional second attack is excused only with evidence, first still required',async()=>{
 const {cwMissedAttackDecision}=await import('../public/js/warPlan.js');
 const m={tag:'A'}, w={kind:'regular',state:'warEnded',teamSize:5,startTime:'20261201T100000.000Z',clan:{stars:15,destructionPercentage:100},opponent:{stars:15,destructionPercentage:100}};
 assert.equal(cwMissedAttackDecision(w,m,null,2),'excused');
 assert.equal(cwMissedAttackDecision(w,m,null,1),'missed');
 const loss={...w,clan:{stars:13,destructionPercentage:94}};
 assert.equal(cwMissedAttackDecision(loss,m,null,2),'missed');
 assert.equal(cwMissedAttackDecision({...loss,opponent:{stars:12,destructionPercentage:90}},m,null,2),'excused');
 assert.equal(cwMissedAttackDecision({...loss,opponent:{}},m,null,2),'unclear');
 assert.equal(cwMissedAttackDecision(w,m,{slots:{A:[{}, {target:'B'}]},rules:{secondAttack:'assigned'},updatedAt:'2026-12-01T09:00:00Z'},2),'missed');
});

test('waiving a confirmed war event changes rule score but not actual attacks and stars',()=>{
 const data=fixture(),settings=defaultRules();settings.graceDays=0;settings.rules.missed={enabled:true,value:0};
 data.wars.forEach(w=>{Object.assign(w.clan,{stars:1,destructionPercentage:50});w.opponent={...w.opponent,stars:2,destructionPercentage:75};});
 data.wars[0].clan.members[0].attacks=[{stars:2}];
 const before=byTag(activityRows(data,settings,NOW)).A;
 const events=before.ruleEvents.filter(e=>e.rule==='missed');assert.ok(events.length);
 data.ruleOverrides=events.map(e=>({tag:'A',rule:e.rule,event_key:e.event_key,action:'waive'}));
 const after=byTag(activityRows(data,settings,NOW)).A;
 assert.equal(after.assessments.find(a=>a.rule==='missed').status,'pass');
 assert.equal(after.missed,before.missed);assert.equal(after.avgStars,before.avgStars);assert.equal(after.attackCount,before.attackCount);
 assert.ok(after.ruleEvents.filter(e=>e.rule==='missed').every(e=>e.waived));
});

test('live full clear removes only optional second tasks and preserves physical slots',async()=>{
 const {cwOpenAttackCount,cwMissedAttackDecision}=await import('../public/js/warPlan.js');
 const w={kind:'regular',state:'inWar',teamSize:2,startTime:'20261201T100000.000Z',clan:{stars:6,destructionPercentage:100},opponent:{stars:5,destructionPercentage:95}};
 const m={tag:'A'};
 assert.equal(cwOpenAttackCount(w,m,null,2),1);
 assert.equal(cwOpenAttackCount(w,m,null,1),0);
 assert.equal(cwOpenAttackCount({...w,kind:'cwl'},m,null,1),1);
 assert.equal(cwOpenAttackCount({...w,clan:{stars:5,destructionPercentage:95}},m,null,1),1);
 const binding={slots:{A:[{}, {target:'B'}]},rules:{secondAttack:'assigned'},updatedAt:'2026-12-01T09:00:00Z'};
 assert.equal(cwOpenAttackCount(w,m,binding,1),1);
 assert.equal(cwMissedAttackDecision({...w,state:'warEnded'},m,{...binding,updatedAt:'2026-12-01T11:00:00Z'},2),'unclear');
});

test('Raid participation counts attacks once across confirmed weekends, including partial use and waivers',()=>{
 const data=fixture(),settings=defaultRules();
 settings.rules.raids={enabled:true,value:80};
 settings.rules.raidAttacks={enabled:true,value:100};
 assert.equal(validateRules(settings).rules.raidAttacks,undefined);
 const row=()=>byTag(activityRows(data,settings,NOW)).A;
 const [old,missing,first,last]=data.raids;
 old.totalAttacks=9;
 missing.rosterTags=null;
 last.totalAttacks=last.members[0].attacks=4;
 first.totalAttacks=first.members[0].attacks=5;
 first.members[0].bonusAttackLimit=0;
 assert.equal(row().raidRate,900/11);
 assert.equal(row().assessments.length,1);
 assert.equal(row().assessments[0].status,'pass');
 assert.equal(row().ruleEvents.filter(e=>e.rule==='raids').length,0);
 first.members[0].bonusAttackLimit=1;
 assert.equal(row().raidRate,75);
 assert.equal(row().failures,1);
 assert.equal(row().managementEvents.length,1);
 data.ruleOverrides=[{tag:'A',rule:'raids',event_key:'raid:'+last.startTime,action:'waive'}];
 assert.equal(row().raidRate,75);
 assert.equal(row().assessments[0].value,500/6);
 assert.equal(row().managementEvents.length,0);
 assert.equal(row().ruleEvents.find(e=>e.rule==='raids').waived,true);
 data.ruleOverrides[0].action='restore';
 assert.equal(row().failures,1);
 last.members[0].bonusAttackLimit=0;
 first.members[0].bonusAttackLimit=0;
 first.totalAttacks=first.members[0].attacks=4;
 assert.equal(row().assessments[0].status,'pass');
 assert.equal(row().raidRate,80);
});

test('Raid rule with 43 current players, 142 attacks, one grace exemption and two incomplete weekends',()=>{
 const data=fixture(),settings=defaultRules();
 settings.periodDays=60;settings.graceDays=5;settings.rules.raids.enabled=true;
 data.members=Array.from({length:43},(_,i)=>({tag:'P'+i}));
 const rosterTags=data.members.map(m=>m.tag);
 data.history.joinedAt=Object.fromEntries(rosterTags.map((tag,i)=>[tag,{date:date(i?6:5),beforeTracking:i!==0}]));
 const members=rosterTags.slice(0,25).map((tag,i)=>({tag,attacks:i<21?6:i<23?5:i===23?2:4,attackLimit:5,bonusAttackLimit:i===21||i===22?0:1}));
 data.raids=[...data.raids.slice(0,2).map(r=>({...r,rosterTags:null,members:null})),{state:'ended',startTime:at(3.2),endTime:at(.2),rosterTags,members,totalAttacks:142}];
 const rows=activityRows(data,settings,NOW);
 assert.deepEqual(['pass','fail','unknown'].map(s=>rows.filter(r=>r.assessments[0].status===s).length),[22,20,1]);
 assert.equal(rows[24].raidRate,400/6);
 assert.equal(rows[25].raidAvailable,5);
 assert.equal(rows[25].raidRate,0);
 assert.equal(rows.flatMap(r=>r.managementEvents).length,20);
});
