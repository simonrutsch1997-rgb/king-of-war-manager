import test from 'node:test';
import assert from 'node:assert/strict';
import {snapshotActivity,nextPlayerEvidence} from '../worker/member-activity.js';
import {activityState,activityAssessment,activityPanelHtml} from '../public/js/member-activity.js';
const now=Date.parse('2026-12-10T12:00:00Z');
const rows=Array.from({length:8},(_,i)=>({date:'2026-12-'+String(i+3).padStart(2,'0'),updated_at:'2026-12-'+String(i+3).padStart(2,'0')+'T12:00:00Z',town_hall:17,exp_level:200,donations:10}));
const data={available:{wars:true,raids:true,games:true}};
const detailed=s=>s&&({...s,detail:{since:s.since,through:s.through,lastEvidence:null}});
test('seven observed days flag only when coverage is sufficient',()=>{
    const s=detailed(snapshotActivity(rows,now));
    assert.equal(activityState('#A',snapshotActivity(rows,now),data,now).state,'unknown');
    assert.equal(activityState('#A',s,data,now).state,'flagged');
    assert.equal(activityState('#A',snapshotActivity(rows.slice(1),now),data,now).state,'unknown');
    assert.equal(activityState('#A',snapshotActivity(rows.filter((_,i)=>i!==3),now),data,now).state,'unknown');
    assert.equal(activityState('#A',s,{available:{wars:false,raids:true,games:true}},now).state,'unknown');
    assert.equal(snapshotActivity(rows,now+27*3600000),null);
});
test('positive activity clears flag, passive received donations and reset do not count',()=>{
    const changed=rows.map((r,i)=>({...r,donations:i===7?11:10}));
    assert.equal(activityState('#A',snapshotActivity(changed,now),data,now).state,'observed');
    const passive=rows.map((r,i)=>({...r,donations:i===7?0:10,donations_received:i*100,trophies:i*10}));
    assert.equal(activityState('#A',detailed(snapshotActivity(passive,now)),data,now).state,'flagged');
    const wars=[{state:'warEnded',endTime:'2026-12-09T12:00:00Z',clan:{members:[{tag:'#A',attacks:[{}]}]}}];
    assert.equal(activityState('#A',snapshotActivity(rows,now),{...data,wars},now).state,'observed');
});

test('player polling reuses active counters, ignores passive defense and resets coverage on gaps',()=>{
    const p={attackWins:10,warStars:100,expLevel:200,achievements:[{name:'Gold Grab',value:1000},{name:'Elixir Escapade',value:1000}]};
    const first=nextPlayerEvidence(null,p,'2026-12-01T00:00:00Z');
    const next=nextPlayerEvidence(first,{...p,defenseWins:99,donationsReceived:50},'2026-12-01T06:00:00Z');
    assert.equal(next.continuous_since,first.continuous_since);
    assert.equal(next.last_evidence,null);
    const farm=nextPlayerEvidence(next,{...p,achievements:[{name:'Gold Grab',value:1001},{name:'Elixir Escapade',value:1000}]},'2026-12-01T12:00:00Z');
    assert.equal(farm.last_evidence,'2026-12-01T12:00:00Z');
    const gap=nextPlayerEvidence(farm,p,'2026-12-02T06:00:00Z');
    assert.equal(gap.continuous_since,'2026-12-02T06:00:00Z');
});

test('profile activity graphic counts only overlapping observed days and shares the existing flag',()=>{
    const full=detailed(snapshotActivity(rows,now));
    const a=activityAssessment('#A',full,data,now);
    assert.equal(a.activity.state,'flagged');assert.equal(a.daysWithoutEvidence,7);assert.equal(a.lastEvidence,null);
    assert.equal((activityPanelHtml(a).match(/class="filled"/g)||[]).length,7);
    const short=detailed(snapshotActivity(rows.slice(1),now));
    const b=activityAssessment('#A',short,data,now);
    assert.equal(b.activity.state,'unknown');assert.equal(b.daysWithoutEvidence,6);
    assert.equal((activityPanelHtml(b).match(/class="filled"/g)||[]).length,6);
    const missing=activityAssessment('#A',full,{available:{wars:false,raids:true,games:true}},now);
    assert.equal(missing.daysWithoutEvidence,null);assert.equal(missing.activity.state,'unknown');
    const gap=activityAssessment('#A',{...full,detail:{...full.detail,since:rows[6].updated_at}},data,now);
    assert.equal(gap.daysWithoutEvidence,1);assert.equal(gap.activity.state,'unknown');
    const noOverlap=activityAssessment('#A',{...full,through:'2026-12-09T12:00:00Z',detail:{...full.detail,since:'2026-12-10T00:00:00Z'}},data,now);
    assert.equal(noOverlap.daysWithoutEvidence,null);
    const active=activityAssessment('#A',{...full,lastEvidence:rows[7].updated_at},data,now);
    assert.equal(active.daysWithoutEvidence,0);assert.equal(active.activity.state,'observed');assert.equal(active.lastEvidence,rows[7].updated_at.replace('Z','.000Z'));
    assert.equal(activityAssessment('#A',{...full,lastEvidence:'2026-12-11T00:00:00Z'},data,now).lastEvidence,null);
});

test('old game points do not renew activity on every page load, invalid raid totals do not establish participation',()=>{
    const s=detailed(snapshotActivity(rows,now));
    const games={seasons:[{start:'2026-11-25T00:00:00Z',end:null,players:[{tag:'#A',startValue:0,value:1000,valueAt:'2026-12-01T00:00:00Z'}]}]};
    const raids=[{endTime:'2026-12-09T12:00:00Z',totalAttacks:0,members:[{tag:'#A',attacks:6}]}];
    assert.equal(activityState('#A',s,{...data,games,raids},now).state,'flagged');
    assert.equal(activityState('#A',s,{...data,status:{lastCollect:{steps:{games:'error: timeout'}}}},now).state,'unknown');
});

test('invalid or reset monotonic gameplay counters restart continuous evidence',()=>{
    const p={attackWins:10,warStars:100,expLevel:200,achievements:[{name:'Gold Grab',value:1000},{name:'Elixir Escapade',value:1000}]};
    const first=nextPlayerEvidence(null,p,'2026-12-01T00:00:00Z');
    const reset=nextPlayerEvidence(first,{...p,warStars:90},'2026-12-01T06:00:00Z');
    assert.equal(reset.continuous_since,'2026-12-01T06:00:00Z');
    const broken=nextPlayerEvidence({...first,data:'invalid'},p,'2026-12-01T06:00:00Z');
    assert.equal(broken.continuous_since,'2026-12-01T06:00:00Z');
    assert.equal(broken.last_evidence,null);
});
