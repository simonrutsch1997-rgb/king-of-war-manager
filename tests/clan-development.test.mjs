import test from 'node:test';
import assert from 'node:assert/strict';
import {developmentPeriods} from '../public/js/clan-development.js';
const now=Date.parse('2026-12-10T12:00Z');
test('periods separate event boundaries and exclude future events and unknown data',()=>{
    const result=developmentPeriods({now,days:30,cw:[{endTime:'2026-11-11',rate:1},{endTime:'2026-11-10',rate:.5},{endTime:'2026-12-10T13:00Z',rate:0},{endTime:'2026-12-01',rate:null}]});
    assert.equal(result.current.cw.value,1);
    assert.equal(result.previous.cw.value,.5);
    assert.equal(result.current.cw.count,1);
    assert.equal(result.current.raid.value,null);
    assert.equal(result.current.joins.value,null);
    assert.equal(result.current.score.value,null);
});
test('historical snapshots never substitute current roster for prior periods',()=>{
    const result=developmentPeriods({now,days:30,daily:[{date:'2026-12-01',member_count:40,avg_th:16,league:'Crystal I'},{date:'2026-11-01',member_count:25,avg_th:14,league:'Crystal II'}]});
    assert.equal(result.current.th.value,16);
    assert.equal(result.previous.th.value,14);
    assert.equal(result.previous.league.value,'Crystal II');
    assert.equal(result.current.growth.value,null);
});
test('rush is based on rated members on a historical day, never unrated members',()=>{
    const result=developmentPeriods({now,days:30,daily:[{date:'2026-12-01',member_count:40,rush_known:10,rush_count:4},{date:'2026-12-02',member_count:41,rush_known:0,rush_count:0}]});
    assert.equal(result.current.rush.value,.4);
    assert.equal(result.current.rush.count,10);
    assert.equal(result.current.rush.total,40);
    assert.equal(result.previous.rush.value,null);
});
