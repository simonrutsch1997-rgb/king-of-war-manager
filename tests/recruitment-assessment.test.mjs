import test from 'node:test';
import assert from 'node:assert/strict';
import {recruitmentAssessments} from '../public/js/recruitment-assessment.js';
import {recommendation} from '../public/js/management-assessment.js';
const now=Date.parse('2026-12-10T12:00:00Z');
const roster=Array.from({length:6},(_,i)=>({tag:'#P'+i,townHallLevel:16}));
const date=d=>new Date(now-d*86400000).toISOString().replace(/[-:]/g,'');
const war=(i,days,stars)=>({id:'W'+i,kind:'regular',state:'warEnded',teamSize:5,attacksPerMember:1,endTime:date(days),clan:{tag:'#CLAN',attacks:5,stars:5*stars,members:roster.slice(0,5).map((m,j)=>({...m,attacks:[{defenderTag:'#E'+j,stars,destructionPercentage:stars===3?100:75}]}))},opponent:{tag:'#E',attacks:0,stars:0,members:roster.slice(0,5).map((m,j)=>({tag:'#E'+j,townHallLevel:16,attacks:[]}))}});
const data={clan:{tag:'#CLAN',warLeague:{name:'Crystal III'}},members:roster,history:{joinedAt:{'#P5':{date:'2026-12-09',beforeTracking:false}}},wars:Array.from({length:12},(_,i)=>war(i,i<6?5+i:35+i,i<6?3:2)),archiveWars:Array.from({length:20},(_,i)=>({tag:'#P5',clan:'#OLD',enemy:'#O'+i,kind:'CWL',date:new Date(now-(i+2)*86400000).toISOString(),used:1,available:1,attacks:[{th:16,target:16,stars:0,destruction:20,order:1,defender:'#X'}]}))};
const ref={leagues:[{name:'Crystal III',order:1,meanTH:16},{name:'Crystal II',order:2,meanTH:17}]};
test('admission recommendation overrides grace only with verified poor fit on all three comparisons',()=>{
    const r=recruitmentAssessments(data,ref,now).get('#P5');
    assert.equal(r.status,'reject',JSON.stringify(r));
    assert.equal(recommendation({status:'grace',recruitment:r,notes:[]},[],now,true),'recruitKick');
    assert.equal(recommendation({status:'grace',recruitment:r,notes:[{kind:'absence',start_date:'2026-12-09',end_date:'2026-12-11'}]},[],now,true),'absence');
});
test('missing history or league reference cannot produce automatic removal recommendation',()=>{
    assert.equal(recruitmentAssessments({...data,archiveWars:[]},ref,now).get('#P5').status,'unknown');
    assert.equal(recruitmentAssessments(data,null,now).get('#P5').status,'unknown');
    assert.equal(recruitmentAssessments({...data,history:{joinedAt:{}}},ref,now).size,0);
});
