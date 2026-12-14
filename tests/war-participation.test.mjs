import test from 'node:test';
import assert from 'node:assert/strict';
import {activityRows} from '../public/js/activity-model.js';
import {defaultRules} from '../public/js/activity-rules.js';
import {managementObservation,managementDecision} from '../public/js/management-policy.js';
import {memberValue,valueContext} from '../public/js/member-value.js';
import {defaultValueSettings} from '../public/js/member-value-settings.js';
import {ruleDetailsHtml} from '../public/js/views/managementDetails.js';

const day=86400000,now=Date.parse('2026-12-14T14:00:00Z');
const iso=n=>new Date(now-n*day).toISOString(),date=n=>iso(n).slice(0,10);
const war=(i,tag='B')=>({id:'w'+i,kind:'regular',state:'warEnded',teamSize:1,startTime:iso(i),endTime:iso(i-1),
    clan:{tag:'#US',attacks:0,members:[{tag,attacks:[]}]},opponent:{tag:'#ENEMY'+i,members:[{tag:'X'}]}});
function sample(days,{target=3,beforeTracking=true,wars=[war(1)],absences=[],warlog=[]}={}){
    const rules=defaultRules();
    rules.periodDays=60;
    rules.graceDays=5;
    rules.rules.cw={enabled:true,value:target};
    const m={tag:'A',name:'Sample',townHallLevel:16};
    const data={members:[m],clan:{tag:'#US'},wars,absences,memberDates:Array.from({length:66},(_,i)=>date(i)),
        history:{trackingSince:date(65),joinedAt:{A:{date:date(days+5),beforeTracking}},warlog}};
    if(beforeTracking)data.history.trackingSince=date(days+5);
    const [row]=activityRows(data,rules,now);
    return {row,a:row.assessments[0],rules,score:()=>memberValue(m,null,valueContext(data,defaultValueSettings(),now),row.scoreBasis).details.find(d=>d.key==='participation')};
}
test('first sighting and known join use grace and only whole days, with no early score deduction',()=>{
    for(const beforeTracking of [true,false]){
        const {row,a,score,rules}=sample(1,{beforeTracking});
        assert.equal(row.scoreBasis.eligibleDays,1);
        assert.equal(a.reason,'early');
        assert.equal(row.failures,0);
        assert.equal(score().effectiveWeight,0);
        assert.equal(score().notApplicable,true);
        assert.equal(score().points,null);
        assert.match(ruleDetailsHtml(row,rules),/Noch nicht fällig|Not due yet/);
    }
});
test('targets scale with configured rate and are capped at actual completed opportunities',()=>{
    const wars=Array.from({length:7},(_,i)=>war(1+i));
    for(const d of [1,9,10,19,20,29,30,39,40,49,50,59,60]){
        const {a,row}=sample(d,{wars});
        assert.equal(a.limit,Math.floor(d/10));
        assert.equal(row.scoreBasis.need,a.limit);
    }
    assert.equal(sample(15,{target:4,wars}).a.limit,2);
    assert.equal(sample(60).a.limit,1);
});
test('benching prompts lineup review and cannot trigger a violation, warning event or repeated breach',()=>{
    const {row,a,rules}=sample(20,{wars:[war(2),war(5)]});
    assert.equal(a.status,'review');
    assert.equal(row.status,'review');
    assert.equal(row.failures,0);
    assert.deepEqual(row.ruleEvents,[]);
    const observation=managementObservation(row,now);
    assert.deepEqual(observation.events,[]);
    assert.equal(observation.groups.war,undefined);
    assert.deepEqual(managementDecision(row,now,true,observation).reasons,['checkLineup']);
    assert.match(ruleDetailsHtml(row,rules),/Einsatz prüfen|Review lineup/);
    assert.equal(sample(10,{wars:[war(2,'A')]}).a.status,'pass');
});
test('CWL bench, absences and incomplete records cannot create a lineup shortfall',()=>{
    const absences=[{kind:'absence',tag:'A',start_date:date(3),end_date:date(1)}];
    assert.equal(sample(20,{wars:[{...war(2),kind:'cwl'}]}).a.reason,'noWars');
    assert.equal(sample(20,{absences}).a.reason,'excused');
    assert.equal(sample(11,{absences,wars:[war(5)]}).a.reason,'early');
    assert.equal(sample(20,{warlog:[{endTime:iso(6)}]}).a.status,'unknown');
    assert.equal(sample(20,{wars:[{...war(2),teamSize:5}]}).score().metric,null);
});
