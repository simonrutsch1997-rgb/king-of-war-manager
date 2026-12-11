import test from 'node:test';
import assert from 'node:assert/strict';
import {dashboardRosterOptions} from '../public/js/views/overview.js';
import {overviewPerformanceSeries} from '../public/js/views/overviewPerformance.js';
import {currentAlerts} from '../public/js/overview-management.js';
import {overviewGames,overviewRaid} from '../public/js/overview-events.js';
import {recordedCwlHistory} from '../public/js/cwl-confirmed-history.js';
const tag='#PQL',member={tag:'#A',townHallLevel:16},clan={tag,memberList:[member]};
test('dashboard roster includes all seven planned rounds and takes official registered roster over manual',()=>{
    const season='2026-12',group={clans:[{tag,members:[member]}]};
    const draft={teamSize:1,selected:['#B'],manualRoster:{tags:['#B'],teamSize:1},lineups:Object.fromEntries(Array.from({length:7},(_,i)=>[i+1,['#A']]))};
    const options=dashboardRosterOptions(clan,[],[{season,group}],{},draft,season);
    assert.deepEqual(options.map(x=>x.value),['cwl','r1','r2','r3','r4','r5','r6','r7']);
    assert.deepEqual(options[0].roster,[member]);
});
test('perfect CWL score does not hide remaining required attacks',()=>{
    const now=Date.now(),w={id:'a',kind:'cwl',state:'inWar',teamSize:2,attacksPerMember:1,startTime:new Date(now-3600000).toISOString().replace(/[-:]/g,''),endTime:new Date(now+3600000).toISOString().replace(/[-:]/g,''),clan:{tag,stars:6,attacks:1}};
    assert.equal(currentAlerts({wars:[w],clanTag:tag},now)[0].count,1);
    assert.equal(currentAlerts({wars:[w],clanTag:tag,rules:{missedCwl:{enabled:false}}},now).length,0);
});
test('performance time series preserves unknown weeks instead of zero',()=>{
    const result=overviewPerformanceSeries({tag,days:30,metric:'stars',now:Date.parse('2026-12-11')});
    assert.equal(result.rows.length,5);
    assert.ok(result.rows.every(r=>r.cw===null&&r.cwl===null));
    assert.equal(result.periods.cw.current,null);
});
test('recorded season outcomes are included dynamically',()=>{
    assert.equal(recordedCwlHistory(tag,[{season:'2026-12',group:{resultLeague:{name:'Crystal League I'}}}])[0].source,'recorded');
});
test('incomplete historical clan games are labelled and future raid endings excluded',()=>{
    const now=Date.parse('2026-12-11');
    const season={start:'2026-11-20',end:'2026-11-28',players:[{startValue:0,value:500,startAt:'2026-11-21',valueAt:'2026-11-25'}]};
    assert.equal(overviewGames([season],now).partial,true);
    assert.equal(overviewRaid([{state:'ended',startTime:'2026-12-10',endTime:'2026-12-12'}],now),null);
});

test('dashboard roster exposes only one current regular CW, prioritizing battle day and own side',()=>{
    const now=Date.now();
    const base={kind:'regular',state:'inWar',startTime:new Date(now-3600000).toISOString().replace(/[-:]/g,''),endTime:new Date(now+3600000).toISOString().replace(/[-:]/g,''),clan:{tag,members:[member]}};
    const preparation={...base,id:'prep',state:'preparation',startTime:new Date(now+3600000).toISOString().replace(/[-:]/g,''),endTime:new Date(now+86400000).toISOString().replace(/[-:]/g,'')};
    const reversed={...base,id:'foreign',clan:{tag:'#OTHER',members:[{tag:'#B',townHallLevel:14}]}};
    const result=dashboardRosterOptions(clan,[preparation,reversed,{...base,id:'current'},{...base,id:'duplicate'}],[]);
    assert.deepEqual(result.map(x=>x.value),['current']);
    assert.deepEqual(result[0].roster,[member]);
});
