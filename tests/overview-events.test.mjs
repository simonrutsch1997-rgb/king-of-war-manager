import {test} from 'node:test';
import assert from 'node:assert/strict';
import {activeOverviewWars,openWarAttacks,overviewRaid,overviewGames,overviewPriority} from '../public/js/overview-events.js';
import {readFileSync} from 'node:fs';
const now=Date.parse('2026-12-10T12:00:00Z');
const current={id:'round1',kind:'cwl',state:'inWar',startTime:'20261210T060000.000Z',endTime:'20261211T060000.000Z',teamSize:15,clan:{attacks:10},opponent:{attacks:9}};
test('overview orders battle day before preparation and excludes expired snapshots',()=>{
    const prep={...current,id:'round2',state:'preparation',startTime:'20261211T060000.000Z',endTime:'20261212T060000.000Z'};
    const stale={...current,id:'old',state:'preparation',endTime:'20261209T060000.000Z'};
    assert.deepEqual(activeOverviewWars([prep,stale,current],now).map(w=>w.id),['round1','round2']);
    assert.equal(openWarAttacks(current),5);
    assert.equal(openWarAttacks(current,'opponent'),6);
    assert.equal(openWarAttacks({...current,kind:'regular'}),20);
    assert.equal(openWarAttacks({...current,clan:{}}),null);
    assert.equal(openWarAttacks({...current,clan:{attacks:16}}),null);
});
test('raid overview prioritizes ongoing event and preserves unknown attack allowance',()=>{
    const old={startTime:'20261201T070000.000Z',endTime:'20261204T070000.000Z',state:'ended',totalAttacks:0,members:[]};
    const live={startTime:'20261210T070000.000Z',endTime:'20261213T070000.000Z',state:'ongoing',totalAttacks:4,members:[{tag:'#PQL',attacks:4,attackLimit:5,bonusAttackLimit:1}]};
    const r=overviewRaid([old,live],now);
    assert.equal(r.live,true);assert.equal(r.remaining,2);assert.equal(r.participants,1);
    assert.equal(overviewRaid([{...live,totalAttacks:5}],now).remaining,null);
    assert.equal(overviewRaid([old],now).live,false);
});
test('clan games aggregate confirmed data, prefer live and never replace missing readings with zero',()=>{
    const previous={start:'2026-11-21',end:'2026-11-28',players:[]};
    const live={start:'2026-12-09',players:[{startValue:100,value:4100},{startValue:100,value:100}]};
    const r=overviewGames([previous,live],now);
    assert.equal(r.points,4000);assert.equal(r.participants,1);assert.equal(r.live,true);
    assert.equal(overviewGames([{...live,players:[{}]}],now).points,null);
    assert.equal(overviewGames([previous],now).live,false);
});
test('event menu spacing matches desktop and mobile stack and overview renders management only for shared access',()=>{
    const css=readFileSync(new URL('../public/css/app.css',import.meta.url),'utf8');
    assert.match(css,/\.seg\.event-subnav\s*\{\s*margin-bottom:16px/);
    assert.match(css,/max-width:599px\)\{\.seg\.event-subnav\{margin-bottom:12px/);
    const src=readFileSync(new URL('../public/js/views/overview.js',import.meta.url),'utf8');
    assert.match(src,/const management=store\.session\?\.shared===true/);
    assert.match(src,/if\(management\)cleanups.push\(mountOverviewManagement/);
    assert.match(src,/overviewPriority\(\{hasWar:active.length>0,management/);
});

test('dashboard prioritizes management and hides inactive war section',()=>{
 assert.deepEqual(overviewPriority({hasWar:true,management:true,raidLive:true}),['management','wars','liveEvents','development','roster','pastEvents','benchmark']);
 assert.deepEqual(overviewPriority({management:true,gamesLive:true}),['management','liveEvents','development','roster','pastEvents','benchmark']);
 assert.deepEqual(overviewPriority({management:true}),['management','development','roster','pastEvents','benchmark']);
 assert.ok(!overviewPriority({hasWar:true}).includes('management'));
 assert.ok(!overviewPriority({raidLive:true,gamesLive:true}).includes('pastEvents'));
});
test('header sizing is confined to the actual clan badge',()=>{
 const css=readFileSync(new URL('../public/css/app.css',import.meta.url),'utf8');
 assert.match(css,/\.dashboard-hero-identity > \.dashboard-clan-badge/);
 assert.doesNotMatch(css,/\.dashboard-hero-identity img/);
});
test('overview header no longer renders a redundant strip of result symbols',()=>{
 const src=readFileSync(new URL('../public/js/views/overview.js',import.meta.url),'utf8');
 assert.doesNotMatch(src,/dashboard-form-dots|dashboard-hero-form/);
 assert.match(src,/dashboard-hero-league/);
});

test('no war block for inactive CW or CWL in either role',()=>{for(const management of [true,false])assert.ok(!overviewPriority({management,hasWar:false}).includes('wars'));});
test('comparison remains visible and recent results use a dedicated aligned list',()=>{
    const src=readFileSync(new URL('../public/js/views/overview.js',import.meta.url),'utf8');
    assert.match(src,/benchmark:'<section class="card clan-benchmark-card" id="clanBenchmark"/);
    assert.match(src,/overview-result-list/);
    assert.doesNotMatch(src,/benchmark:'<details/);
});

test('one live CW even with distinct duplicate IDs, CWL rounds stay independent',()=>{
    const own={...current,kind:'regular',id:'regular',clan:{tag:'#OWN'},opponent:{tag:'#ENEMY'}};
    const league={...own,kind:'cwl',id:'league',season:'2026-12',round:1};
    const next={...league,id:'next',round:2,state:'preparation',startTime:'20261211T060000.000Z',endTime:'20261212T060000.000Z'};
    assert.deepEqual(activeOverviewWars([own,{...own,id:'duplicate'}],now,'#OWN').map(w=>w.id),['regular']);
    assert.deepEqual(activeOverviewWars([own,league,next],now,'#OWN').map(w=>w.id),['league','next']);
});
