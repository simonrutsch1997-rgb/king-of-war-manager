import {test} from 'node:test';
import assert from 'node:assert/strict';
import {managementDecision,managementObservation,warningDetails,advanceWarning,addWarningMonths} from '../public/js/management-policy.js';
const stamp=Date.parse;
const issued='2026-12-11T12:00:00Z', now=stamp('2026-12-12T12:00:00Z');
const warning={id:1,kind:'warning',created_at:issued};
const base={status:'active',inactivity:{state:'observed'},assessments:[],notes:[]};
test('existing violation observation does not escalate or show a handled alert',()=>{
 const r={...base,notes:[warning],assessments:[{rule:'missedCwl',status:'fail'}],missedWars:[{kind:'cwl',endTime:'2026-12-10T10:00:00Z',missing:1}]};
 const d=managementDecision(r,now);assert.equal(d.recommendation,'watch');assert.equal(d.requiresAction,false);
 const fresh={...r,missedWars:[...r.missedWars,{kind:'cwl',endTime:'2026-12-11T20:00:00Z',missing:1}]};
 assert.equal(managementDecision(fresh,now).recommendation,'warn');assert.equal(managementDecision(fresh,now).requiresAction,true);
});
test('two active warnings escalate regardless of rolling rule status; revoked or expired do not count',()=>{
 const second={...warning,id:2,created_at:'2026-12-12T01:00:00Z'};
 assert.equal(managementDecision({...base,notes:[warning,second]},now).recommendation,'recruitKick');
 for(const field of ['revoked_at','expired_at'])assert.equal(managementDecision({...base,notes:[warning,{...second,[field]:new Date(now).toISOString()}]},now).recommendation,'watch');
});
test('two raid rules from the same event are one reason family; distinct failures and strict CWL escalate',()=>{
 const fails=(...rules)=>rules.map(rule=>({rule,status:'fail'}));
 assert.equal(managementDecision({...base,assessments:fails('raids','raidAttacks')},now).recommendation,'watch');
 assert.equal(managementDecision({...base,assessments:fails('raids','donations')},now).recommendation,'warn');
 assert.equal(managementDecision({...base,assessments:fails('missedCwl')},now).recommendation,'warn');
});
test('expiration requires two calendar months of continuous coverage and never reactivates',()=>{
 let n={...warning};
 for(let t=stamp(issued);t<=stamp('2027-02-11T12:00:00Z');t+=86400000){
  n.warning_state=advanceWarning(n,{at:new Date(t).toISOString(),covered:true,groups:{inactivity:'pass'},events:[],revision:1});
 }
 assert.equal(n.warning_state.expiredAt,'2027-02-11T12:00:00.000Z');
 assert.equal(managementDecision({...base,notes:[n]},stamp('2027-02-12T12:00:00Z')).activeWarningCount,0);
 assert.equal(new Date(addWarningMonths(stamp('2026-12-31T12:00:00Z'))).toISOString(),'2027-02-28T12:00:00.000Z');
});
test('missing day and new episode postpone expiration, repeated event does not',()=>{
 let n={...warning};
 const obs=(at,covered=true,events=[],groups={inactivity:'pass'})=>({at,covered,events,groups,revision:1});
 n.warning_state=advanceWarning(n,obs('2026-12-12T12:00:00Z'));
 assert.equal(n.warning_state.cleanSince,issued);
 n.warning_state=advanceWarning(n,obs('2026-12-14T12:00:00Z'));
 assert.equal(n.warning_state.cleanSince,'2026-12-14T12:00:00Z');
 const events=[{key:'raid:1',at:'2026-12-14T20:00:00Z'}];
 n.warning_state=advanceWarning(n,obs('2026-12-15T12:00:00Z',true,events));
 const incident=n.warning_state.lastIncidentAt;
 n.warning_state=advanceWarning(n,obs('2026-12-16T12:00:00Z',true,events));
 assert.equal(n.warning_state.lastIncidentAt,incident);
 assert.equal(n.warning_state.cleanSince,'2026-12-15T12:00:00Z');
});

test('ongoing known breaches stop the warning expiry clock until recovery',()=>{
 let n={...warning};
 const obs=(t,group)=>({at:new Date(t).toISOString(),covered:true,groups:{inactivity:'pass',war:group},events:[],revision:1});
 for(let t=stamp(issued);t<=stamp('2027-02-12T12:00:00Z');t+=86400000){
    n.warning_state=advanceWarning(n,obs(t,'fail'));
    assert.equal(n.warning_state.cleanSince,null);
    assert.equal(n.warning_state.expiredAt,null);
 }
 const t=stamp('2027-02-13T12:00:00Z');
 assert.equal(warningDetails({...base,notes:[n]},t,obs(t,'fail'))[0].expiresAt,null);
 n.warning_state=advanceWarning(n,obs(t,'pass'));
 assert.equal(n.warning_state.cleanSince,new Date(t).toISOString());
 for(let d=t+86400000;d<=stamp('2027-04-13T12:00:00Z');d+=86400000)n.warning_state=advanceWarning(n,obs(d,'pass'));
 assert.equal(n.warning_state.expiredAt,'2027-04-13T12:00:00.000Z');
});
test('old CWL physical misses cannot become new warning incidents via general rule',()=>{
 const rows={...base,assessments:[{rule:'missed',status:'fail'}],missedWars:[{kind:'cwl',endTime:'2026-12-11T20:00:00Z',missing:1}]};
 assert.equal(managementObservation(rows,now).events.length,0);
 rows.missedWars[0].planPenalty=1;
 assert.equal(managementObservation(rows,now).events.length,1);
});
test('migration does not carry an old clean date while the prior observation failed',()=>{
 const n={...warning,warning_state:{lastAt:'2026-12-11T20:00:00Z',cleanSince:issued,lastIncidentAt:issued,groups:{war:'fail',inactivity:'pass'},revision:1,seen:[]}};
 const observation={at:new Date(now).toISOString(),covered:true,groups:{war:'pass',inactivity:'pass'},events:[],revision:1};
 assert.equal(advanceWarning(n,observation).cleanSince,observation.at);
});

test('grace, approved absence and warnings have explicit action precedence without changing facts',()=>{
 const strict={rule:'missedCwl',status:'fail'};
 const absence={kind:'absence',start_date:'2026-12-12',end_date:'2026-12-12'};
 assert.equal(managementDecision({...base,status:'grace',inactivity:{state:'flagged'}},now).recommendation,'none');
 assert.equal(managementDecision({...base,status:'violation',assessments:[strict]},now).recommendation,'warn');
 const r={...base,status:'violation',assessments:[strict],notes:[absence]};
 assert.equal(managementDecision(r,now).recommendation,'absence');
 assert.equal(managementDecision(r,now+86400000).recommendation,'warn');
 assert.equal(r.status,'violation');
 assert.equal(managementDecision({...r,notes:[absence,warning,{...warning,id:2}]},now).recommendation,'recruitKick');
});
test('historical display of a miss does not create an incident outside its rule eligibility',()=>{
 const r={...base,assessments:[{rule:'missed',status:'fail'},{rule:'missedCwl',status:'fail'}],missedWars:[{kind:'cwl',endTime:'2026-12-11T20:00:00Z',missing:1,planPenalty:1,generalEligible:false,cwlEligible:false}]};
 assert.equal(managementObservation(r,now).events.length,0);
});
