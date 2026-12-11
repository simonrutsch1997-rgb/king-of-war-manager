import test from 'node:test';
import assert from 'node:assert/strict';
import {summaryRates,weeklyPerformance,activitySummary,cgParticipation,currentAlerts,notificationSources,inactivityAlerts,clanFeed} from '../public/js/overview-management.js';
import {overviewEvidence} from '../worker/overview.js';
import {readFileSync} from 'node:fs';
import {canViewMemberSettings} from '../public/js/store.js';
import {DatabaseSync} from 'node:sqlite';
import {STATEMENTS} from '../worker/schema.js';

const now=Date.parse('2026-12-09T12:00:00Z'), own='#OWN';
const war={id:'w1',state:'warEnded',kind:'regular',teamSize:2,attacksPerMember:2,startTime:'20261205T120000.000Z',endTime:'20261206T120000.000Z',clan:{tag:own,attacks:3,stars:4},opponent:{tag:'#ENEMY'}};

test('overview rates use ended CW and known raid roster only, never zeros for missing data',()=>{
    const r=summaryRates([war,{...war,id:'cwl',kind:'cwl',attacksPerMember:1},{...war,id:'live',state:'inWar'}],[],own,[{startTime:'20261204T070000.000Z',participationRate:.8},{startTime:'20261127T070000.000Z',participationRate:null}],now);
    assert.deepEqual(r.cw,{rate:.75,count:1});assert.deepEqual(r.raid,{rate:.8,count:1});
    const rows=weeklyPerformance(r.cwRows,r.raidRows,now,3);
    assert.equal(rows[1].cw,.75);assert.equal(rows[1].raid,.8);assert.equal(rows[0].raid,null);assert.equal(rows[2].cw,null);
});
test('rule statuses remain separate and missing values do not become violations',()=>{
    assert.equal(activitySummary(null),null);
    const a=activitySummary([{status:'active'},{status:'review'},{status:'unknown'},{status:'grace'}]);
    assert.equal(a.total,4);assert.equal(a.counts.violation,0);assert.equal(a.counts.unknown,1);
});
test('CG counts confirmed positive readings and confirmed zeros, not incomplete zeros',()=>{
    const season={start:'2026-11-22T08:00:00Z',end:'2026-11-28T08:00:00Z',players:[
        {tag:'a',startValue:100,value:200,startAt:'2026-11-23',valueAt:'2026-11-27'},
        {tag:'b',startValue:100,value:100,startAt:'2026-11-21',valueAt:'2026-11-29'},
        {tag:'c',startValue:100,value:100,startAt:'2026-11-23',valueAt:'2026-11-27'}]};
    assert.deepEqual(cgParticipation(season,['a','b','c','d'].map(tag=>({tag}))),{rate:.5,participated:1,known:2,total:4});
});
test('alerts include live open attacks, active rules, not ended wars',()=>{
    const live={...war,state:'inWar',startTime:'20261209T010000.000Z',endTime:'20261209T180000.000Z'};
    const a=currentAlerts({wars:[war,live,{...live,id:'perfect',clan:{...war.clan,stars:6}}],members:[{tag:'a',name:'A'}],joinedAt:{a:{date:'2026-12-08',beforeTracking:false}},activity:[{status:'violation',tag:'a',name:'A',recommendation:'warn',requiresAction:true},{status:'unknown',name:'B'}],clanTag:own},now);
    assert.deepEqual(a.map(x=>[x.type,x.count]),[['war',1],['warn',1]]);
});
test('feed contains observed events, sorted and excludes old results',()=>{
    const rows=clanFeed([{type:'join',date:'2026-12-08'},{type:'leave',date:'2026-09-01'}],[{date:'2026-12-07',from:15,to:16}], [{endTime:war.endTime,result:'win',phase:'ended'}],now);
    assert.deepEqual(rows.map(x=>x.type),['join','upgrade','war']);
});
test('overview evidence accepts only adjacent-day upgrades and latest cached scores',async()=>{
    const db=new DatabaseSync(':memory:');for(const sql of STATEMENTS)db.exec(sql);
    const cols=db.prepare('PRAGMA table_info(member_daily)').all(); 
    const required=cols.filter(c=>(c.notnull&&!c.dflt_value)||['name','town_hall'].includes(c.name)).map(c=>c.name);
    const ins=db.prepare('INSERT INTO member_daily ('+required.join(',')+') VALUES ('+required.map(()=>'?').join(',')+')');
    for(const [date,tag,th] of [['2026-12-05','#A',14],['2026-12-06','#A',15],['2026-12-08','#A',16],['2026-12-08','#B',12]]){
        const values={date,tag,town_hall:th,name:tag};
        ins.run(...required.map(c=>values[c]??(cols.find(x=>x.name===c).type==='TEXT'?'member':0)));
    }
    const p=db.prepare('INSERT INTO offense_history VALUES (?,?,?,?)');
    p.run('#A','2026-12-06',JSON.stringify({score:80,th:15}),'2026-12-06');
    p.run('#A','2026-12-08',JSON.stringify({score:91,th:16}),'2026-12-08');
    p.run('#B','2026-12-08','null','2026-12-08');
    const adapter={prepare(sql){let args=[];return {bind(...a){args=a;return this;},async all(){return {results:db.prepare(sql).all(...args)};}};}};
    const result=await overviewEvidence(adapter,new Date(now));
    assert.deepEqual(result.upgrades.map(x=>[x.tag,x.from,x.to]),[['#A',14,15]]);
    assert.deepEqual(result.scores,{'#A':{score:91,th:16}});
});


test('weekly performance keeps CWL separate and missing weeks null',()=>{
    const cwl={...war,id:'cwl2',kind:'cwl',attacksPerMember:1,clan:{...war.clan,attacks:1}};
    const r=summaryRates([war,cwl],[],own,[],now);
    const rows=weeklyPerformance(r.cwRows,r.raidRows,now,3,r.cwlRows);
    assert.equal(rows[1].cw,.75);assert.equal(rows[1].cwl,.5);assert.equal(rows[1].cwlCount,1);
    assert.equal(rows[0].cwl,null);assert.equal(rows[2].cwl,null);
});

test('inactivity reminders link only current members with seven covered days, longest first',()=>{
    const iso=t=>new Date(t).toISOString(),snapshot=days=>({since:iso(now-days*86400000),through:iso(now),days:days+1,detail:{since:iso(now-days*86400000),through:iso(now)}});
    const roster=['A','B','C','D'].map(name=>({tag:'#'+name,name}));
    const evidence={'#A':snapshot(7),'#B':snapshot(10),'#C':snapshot(6),'#LEFT':snapshot(12),'#D':{...snapshot(8),lastEvidence:iso(now-86400000)}};
    const data={available:{wars:true,raids:true,games:true}};
    const alerts=inactivityAlerts(roster,evidence,data,now);
    assert.deepEqual(alerts.map(a=>[a.names[0],a.days,a.href]),[['B',10,'#/members/B'],['A',7,'#/members/A']]);
    assert.deepEqual(inactivityAlerts(roster,evidence,{available:{}},now),[]);
});

test('overview inactivity reminders are requested and rendered only for administrator sessions',()=>{
    assert.equal(canViewMemberSettings({tag:'shared-admin',shared:true}),true);
    assert.equal(canViewMemberSettings({tag:'#A',shared:true,role:'leader'}),true);
    assert.equal(canViewMemberSettings({tag:'#B',shared:false,role:'member'}),false);
    assert.equal(canViewMemberSettings({tag:'shared-guest',shared:false}),false);
    const source=readFileSync(new URL('../public/js/views/overviewManagement.js',import.meta.url),'utf8');
    assert.match(source,/const showInactivity=canViewMemberSettings\(\)/);
    assert.match(source,/readManagementAssessment\(\)/);
    assert.match(source,/activity,clanTag:tag/);
});

test('live Clan Games reminders require verified baseline and observed zero progress',()=>{
    const now=Date.parse('2026-12-10T12:00:00Z');
    const members=[{tag:'A',name:'A'},{tag:'B',name:'B'},{tag:'C',name:'C'}];
    const game={start:'2026-12-08',players:[{tag:'A',startAt:'2026-12-07',valueAt:'2026-12-10',startValue:100,value:100},{tag:'B',startAt:'2026-12-08',valueAt:'2026-12-10',startValue:100,value:100}]};
    const rules={games:{enabled:true,value:4000}};
    assert.equal(currentAlerts({members,games:[game],rules},Date.parse('2026-12-09')).length,0);
    assert.equal(currentAlerts({members,games:[game]},now).length,0);
    assert.deepEqual(currentAlerts({members,games:[game],rules},now).find(a=>a.type==='games')?.names,['A']);
    assert.ok(!currentAlerts({members,games:[{...game,end:'2026-12-10'}],rules},now).some(a=>a.type==='games'));
});

test('raid admin reminder appears only during final 24 hours, with confirmed unfinished attacks',()=>{
    const end=Date.parse('2026-12-14T07:00:00Z');
    const raid={state:'ongoing',startTime:'2026-12-11T07:00:00Z',endTime:new Date(end).toISOString(),totalAttacks:9,members:[{tag:'a',attacks:6,attackLimit:5,bonusAttackLimit:1},{tag:'b',attacks:3,attackLimit:5,bonusAttackLimit:1}]};
    const members=[{tag:'a',name:'A'},{tag:'b',name:'B'},{tag:'c',name:'C'}];
    const alerts=(at,r=raid)=>currentAlerts({raids:[r],members},at).filter(a=>a.type==='raid');
    assert.deepEqual(alerts(end-48*3600000),[]);
    assert.deepEqual(alerts(end-24*3600000-1),[]);
    assert.deepEqual(alerts(end-24*3600000)[0].names,['B','C']);
    assert.deepEqual(alerts(end-1000)[0].names,['B','C']);
    assert.deepEqual(alerts(end),[]);
    assert.deepEqual(alerts(end-3600000,{...raid,totalAttacks:10}),[]);
});
test('handled warning disappears, new incident reopens one management case, operational tasks stay independent',()=>{
 const live={...war,state:'inWar',startTime:'20261209T010000.000Z',endTime:'20261209T180000.000Z'};
 const roster=[{tag:'a',name:'A'},{tag:'b',name:'B'}],joinedAt={a:{date:'2026-12-08',beforeTracking:false}};
 const row={tag:'a',name:'A',recommendation:'watch',activeWarningCount:1,requiresAction:false,inactivity:{state:'flagged'}};
 const options={wars:[live,{...live,id:'duplicate'}],members:roster,joinedAt,clanTag:own};
 assert.deepEqual(currentAlerts({...options,activity:[row]},now).map(a=>a.type),['war']);
 const pending={...row,recommendation:'warn',requiresAction:true,reasons:['newIncident','inactivity']};
 const alerts=currentAlerts({...options,activity:[pending,pending]},now);
 assert.deepEqual(alerts.map(a=>a.type),['war','warn']);assert.deepEqual(alerts[1].reasons,['newIncident','inactivity']);
});

test('war alerts start at 12h, become urgent at 6h, deduplicate CWL and expire automatically',()=>{
    const live={...war,state:'inWar',startTime:'20261209T000000.000Z',endTime:'20261210T000000.000Z',clan:{...war.clan,stars:6}};
    const t=Date.parse('2026-12-10T00:00:00Z'), alerts=(at,wars=[live])=>currentAlerts({wars,clanTag:own},at).filter(a=>a.type==='war');
    assert.equal(alerts(t-12*3600000-1).length,0);
    assert.equal(alerts(t-12*3600000)[0].tone,'warning');
    assert.equal(alerts(t-6*3600000+1).length,1);
    assert.equal(alerts(t-5*3600000)[0].tone,'danger');
    assert.equal(alerts(t).length,0);
    const cw={...live,clan:{...live.clan,attacks:1}},cwl={...cw,id:'other',kind:'cwl',attacksPerMember:1,round:1,season:'2026-12'};
    assert.deepEqual(alerts(t-3600000,[cw,cwl]).map(a=>a.kind),['cwl']);
});
test('missing CW plan only with reliable roster and applicable assigned-target rules',()=>{
    const live={...war,state:'preparation',startTime:'20261210T000000.000Z',endTime:'20261211T000000.000Z',clan:{tag:own,members:[{tag:'A'},{tag:'B'}]},opponent:{tag:'X',members:[{tag:'X1'},{tag:'X2'}]}};
    const alert=warPlans=>currentAlerts({wars:[live],clanTag:own,warPlans},now).filter(a=>a.type==='cwPlan');
    assert.equal(alert({plans:{}}).length,1);
    assert.equal(alert({plans:{[live.id]:{slots:{}}}}).length,0);
    assert.equal(alert({defaults:{rules:{firstAttack:'free',secondAttack:'free'}}}).length,0);
    assert.equal(alert(null).length,0);
});

test('new member acknowledgements are per roster join, not the changing group count',()=>{
    const members=[{tag:'#A',name:'A'},{tag:'#B',name:'B'}],joinedAt={'#A':{date:'2026-12-08',beforeTracking:false},'#B':{date:'2026-12-09',beforeTracking:false}};
    const a=currentAlerts({members,joinedAt},now).filter(x=>x.type==='new');
    assert.equal(a.length,2);
    assert.notEqual(a[0].notification.key,a[1].notification.key);
    const later=currentAlerts({members,joinedAt:{...joinedAt,'#A':{date:'2026-12-09',beforeTracking:false}}},now);
    assert.notEqual(later[0].notification.revision,a[0].notification.revision);
});

test('admin reminders distinguish failed sources and link to the exact CWL round',()=>{
 const live={...war,state:'inWar',startTime:'20261209T010000.000Z',endTime:'20261209T180000.000Z'};
 const cwl={...live,id:'cwl',round:3,season:'2026-12',kind:'cwl',attacksPerMember:1,clan:{...live.clan,attacks:1}};
 const sources=notificationSources({wars:true,cwl:true},{lastCollect:{steps:{currentWar:'error: timeout'}}});
 assert.equal(sources.wars,false);assert.equal(sources.cwl,true);
 const a=currentAlerts({wars:[live,cwl],clanTag:own,sources},now);
 assert.equal(a.length,1);assert.equal(a[0].href,'#/cwl/rounds/2026-12/3');
 assert.equal(currentAlerts({wars:[live,cwl],clanTag:own,sources:{wars:false,cwl:false}},now).length,0);
 const row={tag:'a',name:'A',recommendation:'warn',requiresAction:true};
 assert.equal(currentAlerts({members:[row],activity:[row],joinedAt:{a:{date:'2026-12-08',beforeTracking:false}},sources:{clan:false}},now).length,0);
});
