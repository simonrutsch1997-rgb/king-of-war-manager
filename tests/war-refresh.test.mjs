import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {STATEMENTS} from '../worker/schema.js';
import {collectCwl,warDeadlineSoon,halfHourWarDue} from '../worker/collect.js';
import {storeWar,setMeta} from '../worker/store.js';
import {getStatus,getCwl,recordedCwlLeague} from '../worker/api.js';
import {warEvidenceSignature} from '../public/js/views/cwlPlanner.js';
import {store} from '../public/js/store.js';
import {warHistory} from '../public/js/stats.js';
import {clanFeed} from '../public/js/overview-management.js';
import {warResult} from '../public/js/util.js';

function setup(){
    const sqlite=new DatabaseSync(':memory:');
    for(const sql of STATEMENTS)sqlite.exec(sql);
    const db={prepare(sql){let args=[];return {bind(...a){args=a;return this;},
        async first(){return sqlite.prepare(sql).get(...args)??null;},
        async all(){return {results:sqlite.prepare(sql).all(...args)};},
        async run(){return sqlite.prepare(sql).run(...args);}};}};
    return {db,sqlite};
}
const own='#OWN', enemy='#ENEMY';
const war={state:'warEnded',teamSize:1,startTime:'20261208T121010.000Z',endTime:'20261209T121010.000Z',
    clan:{tag:own,name:'Our clan',stars:3,attacks:1,destructionPercentage:100,members:[{tag:'#A',townhallLevel:15,attacks:[{defenderTag:'#B',stars:3,destructionPercentage:100,order:1}]}]},
    opponent:{tag:enemy,name:'Enemy',stars:2,attacks:1,destructionPercentage:80,members:[{tag:'#B',townhallLevel:15,attacks:[{defenderTag:'#A',stars:2,destructionPercentage:80,order:2}]}]}};

test('last CWL round can be collected even after leaguegroup disappears',async()=>{
    const {db,sqlite}=setup();
    const group={season:'2026-12-01',state:'inWar',rounds:Array.from({length:7},(_,i)=>({warTags:Array.from({length:4},(_,j)=>'#W'+i+j)})),clans:[]};
    sqlite.prepare('INSERT INTO cwl_groups VALUES (?,?,?,?)').run(group.season,group.state,JSON.stringify(group),new Date().toISOString());
    for(const [i,r] of group.rounds.entries())for(const tag of r.warTags) {
        const last=tag==='#W60';
        await storeWar(db,{...war,state:last?'inWar':'warEnded'},{kind:'cwl',ours:last,season:group.season,round:i+1,warTag:tag,clanTag:own});
    }
    const calls=[];
    const api={async get(path){calls.push(path);return path.endsWith('leaguegroup')?null:war;}};
    await collectCwl(api,db,own,encodeURIComponent(own));
    assert.deepEqual(calls,['/clans/%23OWN/currentwar/leaguegroup','/clanwarleagues/wars/%23W60']);
    assert.equal(sqlite.prepare("SELECT state FROM wars WHERE id='cwl_W60'").get().state,'warEnded');
    assert.equal(sqlite.prepare('SELECT state FROM cwl_groups').get().state,'ended');
});

test('deadline retries continue after end, stop after two hours',async()=>{
    const {db}=setup();
    await storeWar(db,{...war,state:'inWar'},{kind:'regular',clanTag:own});
    assert.equal(await warDeadlineSoon(db,new Date('2026-12-09T12:50:00Z')),true);
    assert.equal(await warDeadlineSoon(db,new Date('2026-12-09T14:11:00Z')),false);
});

test('quick collection version is visible independently of last hourly collection',async()=>{
    const {db}=setup();
    await setMeta(db,'last_success','hourly');
    await setMeta(db,'data_version','quick');
    assert.equal((await getStatus(db)).dataVersion,'quick');
});

test('latest completed CWL round appears in feed and alters planner evidence signature',()=>{
    const saved={wars:store.wars,history:store.history};
    const round={...war,id:'cwl_W60',kind:'cwl',round:7,ours:true};
    try {
        store.wars=[round];store.history={warlog:[{endTime:'20261209T122141.000Z',teamSize:1,result:'lose',clan:{stars:1},opponent:{}}]};
        const now=Date.parse('2026-12-09T12:30:00Z');
        assert.equal(clanFeed([],[],warHistory(),now)[0].id,round.id);
        assert.equal(clanFeed([],[],warHistory(),now)[0].result,'win');
        assert.notEqual(warEvidenceSignature([{...round,state:'inWar'}]),warEvidenceSignature([round]));
        assert.notEqual(warEvidenceSignature([round]),warEvidenceSignature([round,{...war,id:'regular',kind:'regular'}]));
        assert.equal(warEvidenceSignature([round,round]),warEvidenceSignature([round]));
    } finally {Object.assign(store,saved);}
});

test('CWL round with equal stars and lower destruction is a loss even when the anonymous log says win',()=>{
    const saved={wars:store.wars,history:store.history};
    const round={...war,id:'cwl_W60',kind:'cwl',round:7,ours:true,teamSize:15,
        clan:{...war.clan,stars:34,destructionPercentage:84.6},
        opponent:{...war.opponent,stars:34,destructionPercentage:91.2}};
    try{
        store.wars=[round];store.history={warlog:[{endTime:'20261209T122141.000Z',teamSize:15,result:'win',clan:{stars:34},opponent:{}}]};
        assert.equal(warHistory().find(e=>e.id===round.id).result,'loss');
        assert.equal(warHistory().find(e=>e.aggregate).result,'win');
    } finally {Object.assign(store,saved);}
});

test('actual final CWL score 34–35 is a loss despite higher destruction',()=>{
    const round={...war,clan:{...war.clan,stars:34,destructionPercentage:87.06666666666666},
        opponent:{...war.opponent,stars:35,destructionPercentage:79.13333333333334}};
    assert.equal(warResult(round),'loss');
});

test('historical CWL league uses same-month early snapshot and never current league',async()=>{
    const {db,sqlite}=setup();
    const insert=sqlite.prepare('INSERT INTO clan_daily(date,data,updated_at) VALUES (?,?,?)');
    insert.run('2026-10-02',JSON.stringify({warLeague:{name:'Gold League I'}}),'2026-10-02');
    insert.run('2026-12-02',JSON.stringify({warLeague:{name:'Crystal League I'}}),'2026-12-02');
    assert.equal((await recordedCwlLeague(db,'2026-10')).name,'Gold League I');
    assert.equal(await recordedCwlLeague(db,'2026-11'),null);
    const group={season:'2026-10',state:'ended',clans:[],rounds:[]};
    sqlite.prepare('INSERT INTO cwl_groups VALUES (?,?,?,?)').run(group.season,group.state,JSON.stringify(group),'2026-10-08');
    assert.equal(JSON.parse((await getCwl(db)).text)[0].group.warLeague.name,'Gold League I');
});

test('admin-confirmed league transitions override incorrect snapshots only for King of War',async()=>{
    const {db,sqlite}=setup();
    const group={season:'2026-12',state:'ended',clans:[],rounds:[],warLeague:{name:'Crystal League III'}};
    sqlite.prepare('INSERT INTO cwl_groups VALUES (?,?,?,?)').run(group.season,group.state,JSON.stringify(group),'2026-12-10');
    const real=JSON.parse((await getCwl(db,null,'#280RQCV22')).text)[0].group;
    assert.equal(real.warLeague.name,'Gold League I');
    assert.equal(real.resultLeague.name,'Crystal League III');
    assert.equal(real.leagueSource,'admin-confirmed');
    const demo=JSON.parse((await getCwl(db,'cwl','#2PYQ8LUV0')).text)[0].group;
    assert.equal(demo.warLeague.name,'Crystal League III');
    assert.equal(demo.resultLeague,undefined);
    const {confirmedCwlHistory}=await import('../public/js/cwl-confirmed-history.js');
    assert.deepEqual(confirmedCwlHistory('#280RQCV22').map(r=>[r.warLeague.name,r.resultLeague.name]),[
        ['Gold League I','Crystal League III'],['Gold League II','Gold League I'],['Gold League III','Gold League II'],['Silver League I','Gold League III']
    ]);
    assert.deepEqual(confirmedCwlHistory('#2PYQ8LUV0'),[]);
});

test('half-hour discovery skips preparation and resumes for battle',async()=>{
 const {db}=setup();
 const at=s=>new Date('2026-12-08T'+s+'Z');
 assert.equal(await halfHourWarDue(db,at('10:30:00')),true);
 assert.equal(await halfHourWarDue(db,at('10:15:00')),false);
 await storeWar(db,{...war,state:'preparation'},{kind:'regular',clanTag:own});
 assert.equal(await halfHourWarDue(db,at('10:30:00')),false);
 assert.equal(await warDeadlineSoon(db,at('12:15:00')),true);
 assert.equal(await halfHourWarDue(db,at('12:30:00')),true);
});
test('identical war snapshots do not rewrite stored data',async()=>{
 const {db,sqlite}=setup();
 await storeWar(db,war,{kind:'regular',clanTag:own});
 sqlite.prepare("UPDATE wars SET updated_at='sentinel'").run();
 await storeWar(db,war,{kind:'regular',clanTag:own});
 assert.equal(sqlite.prepare('SELECT updated_at FROM wars').get().updated_at,'sentinel');
 await storeWar(db,{...war,state:'inWar'},{kind:'regular',clanTag:own});
 assert.notEqual(sqlite.prepare('SELECT updated_at FROM wars').get().updated_at,'sentinel');
});

test('obsolete eight-hour target opening no longer triggers a collector refresh',async()=>{
 const {db}=setup();
 await storeWar(db,{...war,state:'inWar'},{kind:'regular',clanTag:own});
 assert.equal(await warDeadlineSoon(db,new Date('2026-12-09T03:55:00Z')),false);
});
