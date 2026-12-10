import test from 'node:test';
import assert from 'node:assert/strict';
import {snapshotActivity} from '../worker/member-activity.js';
import {activityState} from '../public/js/member-activity.js';
const now=Date.parse('2026-12-10T12:00:00Z');
const rows=Array.from({length:8},(_,i)=>({date:'2026-12-'+String(i+3).padStart(2,'0'),updated_at:'2026-12-'+String(i+3).padStart(2,'0')+'T12:00:00Z',town_hall:17,exp_level:200,donations:10}));
const data={available:{wars:true,raids:true,games:true}};
test('seven observed days flag only when coverage is sufficient',()=>{
    const s=snapshotActivity(rows,now);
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
    assert.equal(activityState('#A',snapshotActivity(passive,now),data,now).state,'flagged');
    const wars=[{state:'warEnded',endTime:'2026-12-09T12:00:00Z',clan:{members:[{tag:'#A',attacks:[{}]}]}}];
    assert.equal(activityState('#A',snapshotActivity(rows,now),{...data,wars},now).state,'observed');
});
