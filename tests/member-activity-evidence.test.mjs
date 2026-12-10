import test from 'node:test';
import assert from 'node:assert/strict';
import {snapshotActivity,nextPlayerEvidence} from '../worker/member-activity.js';
import {activityState} from '../public/js/member-activity.js';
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
