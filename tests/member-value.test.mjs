import {test} from 'node:test';
import assert from 'node:assert/strict';
import {defaultValueSettings,validateValueSettings} from '../public/js/member-value-settings.js';
import {valueContext,memberValue,blendMetric} from '../public/js/member-value.js';
import {memberNav,memberSettingsNav} from '../public/js/views/member-nav.js';
import {store} from '../public/js/store.js';
const now=Date.parse('2026-12-09T12:00:00Z'), own='#CLAN';
const iso=d=>new Date(now-d*86400000).toISOString();
const coc=d=>iso(d).replace(/[-:]/g,'');
const members=[{tag:'#A',townHallLevel:17},{tag:'#B',townHallLevel:14}];
const fixture={
    clan:{tag:own},members,memberDates:Array.from({length:31},(_,i)=>iso(i).slice(0,10)),
    history:{trackingSince:iso(60).slice(0,10),joinedAt:{'#A':{date:iso(60)},'#B':{date:iso(60)}}},
    wars:[],archiveWars:[
        {tag:'#A',clan:own,enemy:'#X',date:iso(3),kind:'CW',used:2,available:2,attacks:[{th:17,target:17,stars:3,destruction:100,order:1,defender:'#X1'},{th:17,target:17,stars:3,destruction:100,order:2,defender:'#X2'}]},
        {tag:'#B',clan:own,enemy:'#X',date:iso(3),kind:'CW',used:0,available:2,attacks:[]}
    ],
    raids:[{state:'ended',rosterTags:['#A','#B'],startTime:coc(8),endTime:coc(5),totalAttacks:6,members:[{tag:'#A',attacks:6,attackLimit:5,bonusAttackLimit:1}]}],
    games:{seasons:[{start:iso(17),end:iso(10),players:[{tag:'#A',startAt:iso(18),valueAt:iso(9),startValue:10000,value:14000},{tag:'#B',startAt:iso(18),valueAt:iso(9),startValue:0,value:1000}]}]}
};
test('weight validation requires exactly 100 and permits excluding a criterion',()=>{
    const s=defaultValueSettings();
    assert.deepEqual(validateValueSettings(s),s);
    assert.equal(validateValueSettings({...s,weights:{...s.weights,combat:0}}),null);
    assert.ok(validateValueSettings({...s,weights:{combat:100,reliability:0,participation:0,raids:0,games:0}}));
    assert.equal(validateValueSettings({...s,cgTarget:0}),null);
});
test('reliability, raids and CG use actual records, historical participation is available',()=>{
    const c=valueContext(fixture,defaultValueSettings(),now);
    const a=memberValue(members[0],null,c),b=memberValue(members[1],null,c);
    const metric=(v,k)=>v.details.find(d=>d.key===k);
    assert.equal(metric(a,'reliability').points,25);
    assert.equal(metric(b,'reliability').points,0);
    assert.equal(metric(a,'raids').points,15);
    assert.equal(metric(b,'raids').points,0);
    assert.equal(metric(a,'games').points,10);
    assert.equal(metric(b,'games').points,2.5);
    assert.equal(metric(a,'participation').points,3.75);
    assert.equal(metric(a,'participation').metric.source,'historical');
    assert.ok(a.score>b.score);
    assert.ok(a.provisional);
});
test('new member not penalized for prior clan activities, rank uses the same TH pool',()=>{
    const f={...fixture,history:{...fixture.history,joinedAt:{...fixture.history.joinedAt,'#B':{date:iso(1)}}}};
    const c=valueContext(f,defaultValueSettings(),now);
    const v=memberValue(members[1],null,c);
    for(const k of ['raids','games'])assert.equal(v.details.find(d=>d.key===k).metric,null,k);
    assert.ok(memberValue(members[0],null,c).details[0].points>v.details[0].points);
    store.session={shared:true};
    assert.match(memberNav('value'),/href="#\/members\/rules" aria-current="page"/);
    assert.match(memberSettingsNav('value'),/href="#\/members\/value" aria-current="page"/);
});

 test('five tracked values replace history, four blend it',()=>{
    const own={value:.8},hist={value:.2};
    assert.equal(blendMetric(null,hist,0).value,.2);
    assert.ok(Math.abs(blendMetric(own,hist,4).value-.68)<1e-10);
    assert.equal(blendMetric(own,hist,5).value,.8);
});

 test('missing observations expire at the raid and general grace boundaries',()=>{
    const f={...fixture,archiveWars:[],raids:[],games:{seasons:[]}};
    const metric=(days,key)=>memberValue(members[0],null,valueContext({...f,history:{...f.history,joinedAt:{'#A':{date:iso(days)}}}},defaultValueSettings(),now)).details.find(d=>d.key===key).metric;
    assert.equal(metric(13,'raids'),null);
    assert.equal(metric(14,'raids'),null);
    assert.equal(metric(29,'games'),null);
    assert.equal(metric(30,'games'),null);
    assert.equal(metric(30,'combat').value,0);
});

 test('destruction and defensive development influence combat without changing the common target pool',()=>{
    const f={...fixture,archiveWars:[{...fixture.archiveWars[0],attacks:[{...fixture.archiveWars[0].attacks[0],stars:2,destruction:55}]}]};
    const score=(data)=>memberValue(members[0],null,valueContext(data,defaultValueSettings(),now)).details[0].metric;
    const better={...f,archiveWars:[{...f.archiveWars[0],attacks:[{...f.archiveWars[0].attacks[0],destruction:99}]}]};
    assert.ok(score(better).value>score(f).value);
    assert.ok(score({...f,villageScores:{'#A':{th:17,defense:100}}}).value>score(f).value);
    assert.equal(score(f).estimated,true);
});
 test('21 days without a lineup in a confirmed war zeroes all three war criteria',()=>{
    const side={tag:own,attacks:0,stars:0,members:[{tag:'#B',townhallLevel:14}]};
    const enemy={tag:'#X',attacks:0,stars:0,members:[{tag:'#X1',townhallLevel:14}]};
    const f={...fixture,archiveWars:[],wars:[{id:'war',state:'warEnded',kind:'regular',teamSize:1,startTime:coc(3),endTime:coc(2),clan:side,opponent:enemy}]};
    const score=days=>memberValue(members[0],null,valueContext({...f,history:{...f.history,joinedAt:{'#A':{date:iso(days)}}}},defaultValueSettings(),now));
    for(const key of ['combat','reliability','participation'])assert.equal(score(21).details.find(d=>d.key===key).metric.value,0);
    assert.notEqual(score(20).details[0].metric.reason,'war-inactivity');
});

 test('older archive remains a fallback during the first days of clan membership',()=>{
    const f={...fixture,archiveWars:[{...fixture.archiveWars[0],date:iso(80)}],history:{...fixture.history,joinedAt:{'#A':{date:iso(2)}}}};
    const score=memberValue(members[0],null,valueContext(f,defaultValueSettings(),now));
    assert.equal(score.details.find(d=>d.key==='reliability').metric.value,1);
    assert.equal(score.details.find(d=>d.key==='participation').metric.source,'historical');
});

test('incomplete archive cannot establish attack reliability',()=>{
 const f={...fixture,archiveWars:[{...fixture.archiveWars[0],attacks:fixture.archiveWars[0].attacks.slice(0,1)}],history:{...fixture.history,joinedAt:{'#A':{date:iso(2)}}}};
 const score=memberValue(members[0],null,valueContext(f,defaultValueSettings(),now));
 assert.equal(score.details.find(d=>d.key==='reliability').metric,null);
});

test('two confirmed missed weekends force zero, missing roster and ongoing event do not',()=>{
 const make=(d,rosterTags=['#A','#B'])=>({state:'ended',startTime:coc(d+3),endTime:coc(d),rosterTags,totalAttacks:0,members:[]});
 const metric=raids=>memberValue(members[0],null,valueContext({...fixture,raids},defaultValueSettings(),now)).details.find(d=>d.key==='raids').metric;
 const prior={...fixture.raids[0],startTime:coc(22),endTime:coc(19)};
 assert.equal(metric([prior,make(10),make(3)]).reason,'raid-inactivity');
 assert.ok(metric([prior,make(10),make(3,null)]).value>0);
 assert.ok(metric([prior,make(10),{...make(3),state:'ongoing'}]).value>0);
 assert.equal(metric([make(3,null)]),null);
});
