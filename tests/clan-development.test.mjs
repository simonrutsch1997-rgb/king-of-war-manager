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
test('score periods use latest recorded score with its own coverage and revision',()=>{
    const result=developmentPeriods({now,days:30,scores:[
        {date:'2026-11-01',score:45,rated:5,total:7,coverage:60,revision:1},
        {date:'2026-11-15',score:55,rated:8,total:9,coverage:70,revision:2},
        {date:'2026-12-05',score:0,rated:9,total:10,coverage:90,revision:2},
        {date:'2026-12-09',score:null,rated:0,total:10,revision:2}
    ]});
    assert.equal(result.current.score.value,0);
    assert.equal(result.current.score.date,'2026-12-05');
    assert.equal(result.current.score.coverage,90);
    assert.equal(result.previous.score.value,45);
    assert.equal(result.previous.score.revision,1);
});

test('latest available data fills dated current roster, score and rush without changing historical snapshots',async()=>{
    const {developmentDaily}=await import('../public/js/clan-development.js');
    const daily=developmentDaily([{date:'2026-11-01',member_count:2,avg_th:14,league:'Gold I'},{date:'2026-12-09',member_count:2,avg_th:15}],[],{snapshotDate:'2026-12-10',members:2,memberList:[{tag:'a',townHallLevel:16},{tag:'b',townHallLevel:18}],warLeague:{name:'Crystal I'}},{a:{th:16,score:80},b:{th:18,score:95}});
    const r=developmentPeriods({now,days:30,daily,scores:[{date:'2026-12-10',score:75,rated:2,total:2,live:true}],events:[{date:'2026-12-10',type:'join'}]});
    assert.equal(r.current.th.value,17);
    assert.equal(r.current.rush.value,.5);
    assert.equal(r.current.league.value,'Crystal I');
    assert.equal(r.current.score.value,75);
    assert.equal(r.current.score.live,true);
    assert.equal(r.current.joins.value,1);
    assert.equal(r.current.joins.partial,true);
    assert.equal(r.previous.th.value,14);
    assert.equal(r.previous.score.value,null);
});

test('confirmed CWL outcomes fill prior league without inventing daily roster history',async()=>{
    const {confirmedCwlHistory}=await import('../public/js/cwl-confirmed-history.js');
    const leagueHistory=confirmedCwlHistory('#280RQCV22');
    const r=developmentPeriods({now,days:30,daily:[{date:'2026-12-10',league:'Crystal League III'}],leagueHistory});
    assert.equal(r.current.league.value,'Crystal League III');
    assert.equal(r.previous.league.value,'Gold League I');
    assert.equal(r.previous.league.season,'2026-11');
    assert.equal(r.previous.league.date,undefined);
    assert.equal(r.previous.snapshots,0);
    assert.equal(r.previous.members.value,null);
    const longer=developmentPeriods({now,days:90,leagueHistory});
    assert.equal(longer.previous.league.value,'Gold League III');
    assert.equal(developmentPeriods({now,days:180,leagueHistory}).previous.league.value,null);
    assert.equal(developmentPeriods({now,days:30,leagueHistory:confirmedCwlHistory('#2PYQ8LUV0')}).previous.league.value,null);
});

test('raid comparison uses completed cohort attack usage rather than participation or start date',()=>{
 const r=developmentPeriods({now,days:30,raids:[{startTime:'2026-11-09',endTime:'2026-11-12',participationRate:1,cohortAttackUsage:.25},{startTime:'2026-11-01',endTime:'2026-11-04',participationRate:1,cohortAttackUsage:.5}]});
 assert.equal(r.current.raid.value,.25);assert.equal(r.previous.raid.value,.5);
});
