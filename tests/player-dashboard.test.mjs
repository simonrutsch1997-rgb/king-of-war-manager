import test from 'node:test';
import assert from 'node:assert/strict';
import {profileDashboard,monthlyAttackUsage,monthlyPerformance} from '../public/js/player-dashboard.js';
const now=Date.parse('2026-12-09T12:00:00Z'), own='#OWN', tag='#A';
const attack=(stars=3,other={})=>({stars,destruction:stars===3?100:75,th:17,target:17,defender:'#B',order:1,...other});
const archiveWar=(date,kind='CW',clan=own,overrides={})=>({date,clan,enemy:'#ENEMY',kind,used:1,available:kind==='CWL'?1:2,attacks:[attack()],defenses:[],...overrides});
const base={tag,clan:own,daily:[],memberDates:[],wars:[],raids:[],games:{seasons:[]}};
test('period, clan scope and war type apply to archived completed attacks; unknown usage stays unknown',()=>{
    const appearances=[archiveWar('2026-12-04T10:00:00Z'),archiveWar('2026-12-05T10:00:00Z','CWL',own,{used:0,available:1,attacks:[]}),archiveWar('2026-12-06T10:00:00Z','CW','#OLD'),archiveWar('2026-10-01T10:00:00Z','CW',own,{used:null,available:null})];
    const data={...base,archive:{appearances,attacks:{items:[]}}};
    const narrow=profileDashboard(data,{days:30,kind:'all',scope:'own',now});
    assert.equal(narrow.attacks.length,1);assert.equal(narrow.appearances.length,2);assert.equal(narrow.used,1);assert.equal(narrow.available,3);
    const all=profileDashboard(data,{days:'all',scope:'all',kind:'CW',now});
    assert.equal(all.appearances.length,3);assert.equal(all.known.length,2);assert.equal(all.attacks.length,3);
});
test('local complete war replaces duplicate archive appearance, and historical TH difference is target minus attacker',()=>{
    const w={id:'w',state:'warEnded',kind:'regular',teamSize:1,endTime:'20261204T100000.000Z',
        clan:{tag:own,stars:3,attacks:1,members:[{tag,townhallLevel:16,attacks:[{defenderTag:'#B',stars:3,destructionPercentage:100,order:1}]}]},
        opponent:{tag:'#ENEMY',stars:0,attacks:0,members:[{tag:'#B',townhallLevel:17,attacks:[]}]}};
    const duplicate=archiveWar('2026-12-04T10:00:00Z','CW',own);
    const r=profileDashboard({...base,wars:[w,w],archive:{appearances:[duplicate],attacks:{items:[{...attack(),date:duplicate.date,clan:own,enemy:'#ENEMY',kind:'CW'}]}}},{now});
    assert.equal(r.attacks.length,1);assert.equal(r.appearances.length,1);assert.equal(r.matchups[0].gap,1);assert.equal(r.avgStars,3);
});
test('raid absences require the start day roster; incomplete raids and ongoing weekends are excluded',()=>{
    const raid=(start,end,members,state='ended')=>({startTime:start,endTime:end,members,state,totalAttacks:members.reduce((n,m)=>n+m.attacks,0)});
    const m={tag,attacks:6,attackLimit:5,bonusAttackLimit:1,capitalResourcesLooted:12000};
    const raids=[raid('20261204T070000.000Z','20261207T070000.000Z',[m]),raid('20261127T070000.000Z','20261130T070000.000Z',[]),
        raid('20261120T070000.000Z','20261123T070000.000Z',[]),raid('20261113T070000.000Z','20261116T070000.000Z',[m],'ongoing')];
    const r=profileDashboard({...base,raids,daily:[{date:'2026-12-04'},{date:'2026-11-27'}],memberDates:['2026-12-04','2026-11-27','2026-11-20']},{now});
    assert.equal(r.raidRows.length,2);assert.equal(r.raidEligible,2);assert.equal(r.raided,1);assert.equal(r.raidRows[0].used,0);assert.equal(r.raidRows[0].available,5);assert.equal(r.raidUsage.percent,600/11);
});
test('CG baseline and post-event readings required; only comparable Rush reference records shown',()=>{
    const s={start:'2026-11-22T00:00:00Z',end:'2026-11-28T00:00:00Z',players:[{tag,value:7000,startValue:3000,startAt:'2026-11-21T00:00:00Z',valueAt:'2026-11-28T01:00:00Z'}]};
    const data={...base,daily:[{date:'2026-11-22'}],memberDates:['2026-11-22'],games:{seasons:[s]},archive:{snapshots:[{date:'2026-11-25',th:16,target:15,score:99,build:'a'},{date:'2026-12-02',th:17,target:16,score:84,build:'a'},{date:'2026-12-03',th:17,target:16,score:90,build:'a'}]}};
    const r=profileDashboard(data,{now});assert.equal(r.cg[0].points,4000);assert.equal(r.snapshots.length,2);
    s.players[0].valueAt='2026-11-25T00:00:00Z';assert.equal(profileDashboard(data,{now}).cg[0].points,null);
});

test('partial local war contributes observed attacks but cannot establish missed attacks',()=>{
 const w={id:'partial',state:'warEnded',kind:'regular',teamSize:15,endTime:'20261204T100000.000Z',
 clan:{tag:own,stars:20,attacks:15,members:[{tag,townhallLevel:16,attacks:[{defenderTag:'#B',stars:2,destructionPercentage:80,order:1}]}]},
 opponent:{tag:'#ENEMY',members:[{tag:'#B',townhallLevel:17}]}};
 const result=profileDashboard({...base,wars:[w]},{now});
 assert.equal(result.attacks.length,1);assert.equal(result.avgStars,2);assert.equal(result.avgDestruction,80);
 assert.equal(result.known.length,0);assert.equal(result.available,0);
 const archived=archiveWar('2026-12-04T10:00:00Z','CW',own,{used:1,available:2,attacks:[attack(2,{destruction:80,th:16,target:17})]});
 const combined=profileDashboard({...base,wars:[w],archive:{appearances:[archived]}},{now});
 assert.equal(combined.attacks.length,1);assert.equal(combined.known.length,1);assert.equal(combined.available,2);
});

test('monthly usage separates CW and CWL, retains missing months and confirmed zero',()=>{
 const rows=[archiveWar('2026-09-10T00:00:00Z'),archiveWar('2026-11-02T00:00:00Z','CWL',own,{used:0,attacks:[]}),archiveWar('2026-11-03T00:00:00Z','CW',own,{used:null,available:null})];
 const result=monthlyAttackUsage(rows);
 assert.equal(result.length,3);assert.deepEqual(result[0].CW,{used:1,available:2});assert.equal(result[1].CW,null);assert.deepEqual(result[2].CWL,{used:0,available:1});assert.equal(result[2].CW.available,0);
});
test('global archive and player archive merge without duplicated attacks',()=>{
 const row=archiveWar('2026-12-01T00:00:00Z','CW',own,{tag});
 const result=profileDashboard({...base,archiveWars:[row],archive:{appearances:[row]}},{now});
 assert.equal(result.attacks.length,1);assert.equal(result.available,2);assert.equal(result.attacks[0].enemy,'#ENEMY');
});

test('overview monthly performance weights observed attacks, deduplicates peer wars and leaves missing months empty',()=>{
 const a={...attack(),date:'2026-09-10T00:00:00Z',clan:own,enemy:'#ENEMY'};
 const b={...attack(1),date:'2026-11-02T00:00:00Z',clan:own,enemy:'#ENEMY'};
 const peers=new Map([[ [Date.parse(a.date),own,a.enemy].join('|'),2.5]]);
 const result=monthlyPerformance([a,{...a,stars:2,destruction:80},b],peers);
 assert.deepEqual(result,[{month:'2026-09',stars:2.5,peer:2.5},{month:'2026-10',stars:null,peer:null},{month:'2026-11',stars:1,peer:null}]);
});

test('profile does not reconstruct donation history from legacy roster counters',()=>{
 const daily=[{date:'2026-12-01',donations:500,donations_received:200}];
 assert.deepEqual(profileDashboard({...base,daily},{now}).donations,[]);
 const donation=[['2026-12-01',500,200,'old'],['2026-12-02',10,5,'new']];
 assert.deepEqual(profileDashboard({...base,daily,donation},{now}).donations,donation);
});
