import {test} from 'node:test';
import assert from 'node:assert/strict';
import {assessmentAvailability} from '../public/js/assessment-window.js';
import {assessmentRows} from '../public/js/management-assessment.js';
import {defaultRules} from '../public/js/activity-rules.js';
import {defaultValueSettings} from '../public/js/member-value-settings.js';
import {forecastAttackHistory} from '../public/js/matchup-history.js';
import {missedCwlRounds} from '../public/js/cwl-planner.js';
import {reportManagementEvidence} from '../public/js/war-report-evidence.js';
import {planningAvailability} from '../worker/plans.js';

const now=Date.parse('2026-12-14T12:00Z');
const member=tag=>({tag,name:tag,townHallLevel:15,townhallLevel:15,attacks:[]});
function fixture(){
    const settings=defaultValueSettings(),rules=defaultRules(),monitor={notes:[],ruleOverrides:[]};
    rules.periodDays=60;
    rules.graceDays=5;
    const raid={state:'ended',startTime:'20261211T070000.000Z',endTime:'20261214T070000.000Z',rosterTags:['A','B'],
        members:[{tag:'B',attacks:4,attackLimit:5,bonusAttackLimit:1}],totalAttacks:4};
    const status={lastCollect:{steps:{raids:'error: previous weekend'}}};
    const data={members:[member('A')],clan:{tag:'#US'},history:{trackingSince:'2026-11-15',joinedAt:{A:{date:'2026-11-15',beforeTracking:true}}},
        memberDates:Array.from({length:30},(_,i)=>new Date(now-i*86400000).toISOString().slice(0,10)),
        raids:[raid],status,available:assessmentAvailability({raids:true},status),wars:[],games:{seasons:[]}};
    const row=()=>assessmentRows(data,rules,{settings,monitor},now)[0];
    return {data,rules,settings,monitor,row,raid};
}
const metric=(r,key)=>r.value.details.find(d=>d.key===key);
const rule=(r,key)=>r.assessments.find(a=>a.rule===key);
function war(round=1,cwl=false){
    const player=member('A');
    if(!cwl)player.attacks=[{stars:3,destructionPercentage:100,defenderTag:'X',order:1}];
    return {id:'w'+round,kind:cwl?'cwl':'regular',ours:true,round,state:'warEnded',teamSize:1,attacksPerMember:cwl?1:2,
        startTime:'2026120'+round+'T100000.000Z',endTime:'2026120'+(round+1)+'T100000.000Z',
        clan:{tag:'#US',attacks:player.attacks.length,stars:cwl?0:3,destructionPercentage:cwl?0:100,members:[player]},
        opponent:{tag:'#THEM',attacks:0,stars:0,destructionPercentage:0,members:[member('X')]}};
}
test('Confirmed absence from a raid is zero. A source outage is unknown. A waiver preserves score and raw usage',()=>{
    const {row,rules,monitor,raid,data}=fixture();
    rules.rules.raids.enabled=rules.rules.games.enabled=true;
    const r=row();
    assert.equal(r.status,'review');
    assert.equal(rule(r,'games').status,'na');
    assert.equal(metric(r,'games').notApplicable,true);
    assert.deepEqual([r.raidUsed,r.raidAvailable,metric(r,'raids').metric.value],[0,5,0]);
    assert.ok(Math.abs(r.value.details.reduce((s,d)=>s+d.effectiveWeight,0)-100)<1e-8);
    monitor.ruleOverrides=[{tag:'A',rule:'raids',event_key:'raid:'+raid.startTime,action:'waive'}];
    assert.equal(row().failures,0);
    assert.equal(row().value.score,r.value.score);
    assert.equal(row().ruleEvents[0].waived,true);
    monitor.ruleOverrides=[];
    data.available.raids=false;
    assert.equal(rule(row(),'raids').status,'unknown');
    assert.equal(metric(row(),'raids').metric,null);
    assert.equal(row().failures,0);
});
test('Grace and excused absences exclude the same weekends for rules and weighted score',()=>{
    const {row,rules,monitor,data}=fixture();
    rules.rules.raids.enabled=true;
    data.status={};
    for(const mode of ['grace','absence']){
        data.history.joinedAt.A={date:mode==='grace'?'2026-12-09':'2026-11-15'};
        if(mode==='absence')monitor.notes=[{tag:'A',kind:'absence',start_date:'2026-12-11',end_date:'2026-12-11'}];
        assert.equal(rule(row(),'raids').status,'na');
        assert.equal(metric(row(),'raids').metric,null);
        assert.equal(row().ruleEvents.length,0);
    }
});
test('Perfect win leaves one statistical miss and full mandatory use in forecast and score',()=>{
    const {data,row,rules}=fixture();
    rules.rules.missed={enabled:true,value:0};
    data.wars=[war()];
    const r=row(),history=forecastAttackHistory(data.wars,new Date(now).toISOString());
    assert.equal(r.missedCw,1);
    assert.equal(rule(r,'missed').status,'pass');
    assert.equal(rule(r,'missed').value,0);
    assert.equal(metric(r,'reliability').metric.value,1);
    assert.equal(history.appearances.find(a=>a.tag==='A').available,1);
    data.wars[0].clan.stars=2;data.wars[0].clan.destructionPercentage=70;
    data.wars[0].opponent.stars=3;data.wars[0].opponent.destructionPercentage=100;
    assert.equal(rule(row(),'missed').status,'fail');
    assert.equal(metric(row(),'reliability').metric.value,.5);
    rules.rules.missed.value=1;
    const summary=reportManagementEvidence([{war:data.wars[0],members:data.members,confirmed:true}],data.members,{doc:{settings:rules},rows:[row()]},now);
    assert.equal(summary[0].managementEvents,0);
});
test('A CWL tolerance is shared by the badge, violation editor and rotation. Waiving preserves the recorded misses',async()=>{
    const {row,rules,data,monitor}=fixture();
    rules.rules.missedCwl={enabled:true,value:1};
    data.wars=[war(1,true)];
    assert.equal(row().status,'review');
    assert.equal(row().ruleEvents.length,0);
    assert.deepEqual(missedCwlRounds(data,'#US',{limit:1}),{});
    data.wars.push(war(2,true));
    const r=row();
    assert.equal(r.status,'violation');
    assert.deepEqual(missedCwlRounds(data,'#US',{limit:1}),{A:[1,2]});
    monitor.ruleOverrides=[{tag:'A',rule:'missedCwl',action:'waive',event_key:r.ruleEvents[0].event_key}];
    const availability=await planningAvailability({prepare:sql=>({first:async()=>({data:JSON.stringify(rules)}),all:async()=>({results:sql.includes('rule_violation_overrides')?monitor.ruleOverrides:[]})})});
    assert.deepEqual(missedCwlRounds(data,'#US',availability),{});
    assert.equal(row().status,'review');
    assert.equal(row().missedCwl,2);
    assert.equal(metric(row(),'reliability').metric.value,0);
});

test('One raid failure is yellow and a second weekend is red. Waiving one restores yellow without erasing any raw usage',()=>{
    const {row,rules,data,monitor,raid}=fixture();
    rules.rules.raids.enabled=true;
    const single=row();
    assert.equal(single.status,'review');
    assert.equal(single.recommendation,'watch');
    assert.equal(single.reasons.includes('limitReached'),false);
    assert.equal(single.ruleEvents.length,1);
    data.raids.push({...raid,startTime:'20261204T070000.000Z',endTime:'20261207T070000.000Z'});
    const repeat=row();
    assert.equal(repeat.status,'violation');
    assert.equal(repeat.recommendation,'warn');
    assert.equal(repeat.failures,1);
    assert.equal(repeat.ruleEvents.length,2);
    monitor.ruleOverrides=[{tag:'A',rule:'raids',event_key:repeat.ruleEvents[0].event_key,action:'waive'}];
    const after=row();
    assert.equal(after.status,'review');
    assert.equal(after.raidAvailable,10);
    assert.equal(after.assessedRaidUsage.available,5);
    assert.equal(after.value.score,repeat.value.score);
    assert.equal(after.ruleEvents.filter(e=>!e.waived).length,1);
});
test('Warnings escalate only new evidence and leave score and obligations unchanged',()=>{
    const {row,rules,monitor}=fixture();
    rules.rules.raids.enabled=true;
    const first=row();
    monitor.notes=[{tag:'A',kind:'warning',id:1,created_at:'2026-12-14T08:00:00Z'}];
    assert.equal(row().status,'review');
    monitor.notes[0].created_at='2026-12-10T08:00:00Z';
    const escalated=row();
    assert.equal(escalated.status,'violation');
    assert.equal(escalated.newIncident,true);
    assert.equal(escalated.recommendation,'warn');
    assert.equal(escalated.value.score,first.value.score);
    assert.deepEqual(escalated.assessments,first.assessments);
    monitor.notes[0].revoked_at='2026-12-14T10:00:00Z';
    assert.equal(row().status,'review');
});
