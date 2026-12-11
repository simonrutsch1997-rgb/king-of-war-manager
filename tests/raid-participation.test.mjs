import { test } from 'node:test';
import assert from 'node:assert/strict';
import { raidParticipation } from '../worker/raid-participation.js';
const member=(tag,attacks,bonusAttackLimit=1)=>({tag,attacks,attackLimit:5,bonusAttackLimit});
const row=(members,extra={})=>raidParticipation({start_time:'20261204T070000.000Z',member_count:3,roster_tags:'#A,#B,#C',raid_members:JSON.stringify(members),total_attacks:members.reduce((n,m)=>n+m.attacks,0),...extra});
test('historical cohort excludes outside raiders and zero-attack members, counts earned bonus attacks',()=>{
    const r=row([member('#A',6),member('#B',0,0),member('#D',4,0)]);
    assert.equal(r.rosterCount,3); assert.equal(r.participants,2); assert.equal(r.memberParticipants,1); assert.equal(r.outside,1);
    assert.equal(r.participationRate,1/3); assert.equal(r.used,10); assert.equal(r.available,11); assert.equal(r.attackUsage,10/11);
});
test('missing or incomplete roster does not invalidate independently verified raid attack totals',()=>{
    for(const values of [{roster_tags:null},{member_count:4}]){
        const r=row([member('#A',6)],values);
        assert.equal(r.participationRate,null); assert.equal(r.rosterCount,null); assert.equal(r.participants,1); assert.equal(r.attackUsage,1);
    }
});
test('missing limits and inconsistent member totals are not estimated',()=>{
    const r=row([{tag:'#A',attacks:4,attackLimit:5}]);
    assert.equal(r.participationRate,1/3); assert.equal(r.attackUsage,null);
    assert.equal(row([member('#A',4)],{total_attacks:9}).participants,null);
    assert.equal(row([member('#A',4),member('#A',2)]).participationRate,null);
});
test('verified zero participation is different from missing data',()=>{
    const r=row([]);
    assert.equal(r.participationRate,0); assert.equal(r.participants,0); assert.equal(r.attackUsage,null);
});

test('cohort attack usage counts unstarted members and excludes outsiders',()=>{
 const r=row([member('#A',6),member('#D',6)]);
 assert.equal(r.cohortUsed,6);assert.equal(r.cohortAvailable,16);assert.equal(r.cohortAttackUsage,6/16);
 assert.equal(row([]).cohortAttackUsage,0);
});
