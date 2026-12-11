import {test} from 'node:test';
import assert from 'node:assert/strict';
import {recommendation,assessmentRows} from '../public/js/management-assessment.js';
import {defaultRules} from '../public/js/activity-rules.js';
import {defaultValueSettings} from '../public/js/member-value-settings.js';
import {activityRows} from '../public/js/activity-model.js';
import {memberValue,valueContext} from '../public/js/member-value.js';
const now=Date.parse('2026-12-10T12:00:00Z');
const base={tag:'#P0Y',status:'active',inactivity:{state:'observed'},notes:[],assessments:[]};
const fail={status:'fail'};
test('recommendations never convert unknown evidence or low score alone into a sanction',()=>{
    assert.equal(recommendation({...base,value:{score:1}},[],now),'none');
    assert.equal(recommendation({...base,status:'unknown',inactivity:{state:'unknown'}},[],now),'unknown');
    assert.equal(recommendation({...base,status:'grace',inactivity:{state:'flagged'}},[],now),'none');
    assert.equal(recommendation(base,[],now,false),'unknown');
});
test('recommendations use existing rule failures, confirmed inactivity and subsequent warning history',()=>{
    assert.equal(recommendation({...base,status:'violation',assessments:[fail]},[],now),'watch');
    assert.equal(recommendation({...base,status:'violation',assessments:[fail,fail]},[],now),'warn');
    assert.equal(recommendation({...base,inactivity:{state:'flagged',days:7}},[],now),'kickReview');
    const warned={...base,status:'violation',assessments:[fail],notes:[{kind:'warning',created_at:'2026-12-08T12:00:00Z'}]};
    assert.equal(recommendation(warned,[{date:'2026-12-08',rows:[{tag:base.tag,status:'violation'}]}],now),'watch');
    assert.equal(recommendation(warned,[{date:'2026-12-09',rows:[{tag:base.tag,status:'violation'}]}],now),'watch'); // repeated status is not a new incident
    const absence={kind:'absence',start_date:'2026-12-10',end_date:'2026-12-11'};
    assert.equal(recommendation({...warned,inactivity:{state:'flagged'},notes:[absence,...warned.notes]},[],now),'absence');
    assert.equal(recommendation({...base,notes:[{...absence,end_date:'2026-12-09'}]},[],now),'none');
});
test('shared assessment preserves existing score and rule status with or without notes',()=>{
    const m={tag:base.tag,name:'Player',townHallLevel:17};
    const data={clan:{tag:'#CLAN'},members:[m],wars:[],raids:[],games:{seasons:[]},history:{joinedAt:{}},memberDates:[],available:{}};
    const rules=defaultRules(),settings=defaultValueSettings();
    const [row]=assessmentRows(data,rules,{settings,monitor:{notes:[],history:[]}},now);
    assert.equal(row.status,activityRows(data,rules,now)[0].status);
    assert.deepEqual(row.value,memberValue(m,undefined,valueContext(data,settings,now)));
    assert.equal(row.donated,null);
    assert.equal(row.inactivity.state,'unknown');
    const [absent]=assessmentRows(data,rules,{settings,monitor:{notes:[{tag:m.tag,kind:'absence',start_date:'2026-12-09',end_date:'2026-12-10'}]}},now);
    assert.equal(absent.recommendation,'absence');
    assert.equal(absent.status,row.status);
    assert.deepEqual(absent.value,row.value);
});

test('newcomer rush recommendation and risk grading are separate from rule status and configurable',()=>{
 const m={tag:'#P0Y',name:'Player',townHallLevel:16};
 const data={clan:{tag:'#CLAN'},members:[m],wars:[],raids:[],games:{seasons:[]},history:{joinedAt:{[m.tag]:{date:'2026-12-09',beforeTracking:false}}},memberDates:[],available:{}};
 const rules=defaultRules(), options={profiles:{[m.tag]:{th:16,score:45}},settings:defaultValueSettings(),monitor:{notes:[],history:[]}};
 const [row]=assessmentRows(data,rules,options,now);
 assert.equal(row.rush.offense,45);assert.equal(row.rush.defense.status,'unknown');
 assert.equal(row.recommendation,'recruitKick');assert.notEqual(row.status,'violation');
 const [disabled]=assessmentRows(data,{...rules,rushReview:{enabled:false,offenseMin:60}},options,now);
 assert.notEqual(disabled.recommendation,'recruitKick');
 const [upgraded]=assessmentRows({...data,members:[{...m,townHallLevel:17}]},rules,options,now);
 assert.equal(upgraded.rush.offense,null);assert.notEqual(upgraded.recommendation,'recruitKick');
});

test('new recruit can be flagged from historical defenses in a former clan before any own war',()=>{
 const m={tag:'#P0Y',name:'Player',townHallLevel:16};
 const archiveWars=[5,6,7].map(day=>({tag:m.tag,clan:'#FORMER',enemy:'#ENEMY',kind:'CW',date:'2026-12-0'+day+'T00:00:00Z',defenses:[{defender:m.tag,th:13,target:16,stars:3,destruction:100,order:1}]}));
 const data={clan:{tag:'#CLAN'},members:[m],wars:[],archiveWars,raids:[],games:{seasons:[]},history:{joinedAt:{[m.tag]:{date:'2026-12-09',beforeTracking:false}}},memberDates:[],available:{}};
 const [row]=assessmentRows(data,defaultRules(),{settings:defaultValueSettings(),monitor:{notes:[],history:[]}},now);
 assert.equal(row.rush.defense.archiveWars,3);assert.equal(row.rush.defense.status,'severe');
 assert.equal(row.recommendation,'recruitKick');assert.notEqual(row.status,'violation');
});
