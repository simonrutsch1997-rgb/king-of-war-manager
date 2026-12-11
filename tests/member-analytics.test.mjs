import test from 'node:test';
import assert from 'node:assert/strict';
import {rosterHistoryData,donationSnapshot,donationDailySeries} from '../public/js/views/memberAnalytics.js';
test('roster trend uses calendar days, observed events and actual snapshots',()=>{
 const r=rosterHistoryData([{date:'2026-12-01',member_count:10},{date:'2026-12-03',member_count:11}],[{date:'2026-12-03',type:'join'}],'90');
 assert.deepEqual(r.counts,[10,null,11]);assert.equal(r.delta,1);assert.equal(r.events.length,1);
 assert.equal(rosterHistoryData([],[]).delta,null);
});
test('donation snapshot does not treat unknown or incomplete counters as zero',()=>{
 assert.deepEqual(donationSnapshot([{donations:0,donationsReceived:0},{donations:5,donationsReceived:2},{donations:null,donationsReceived:2}]),{known:2,given:5,received:2,donors:1});
 assert.equal(donationSnapshot([]).given,null);
});
test('donation chart preserves gaps and handles season resets',()=>{
 const r=donationDailySeries({players:{A:[['2026-12-01',90,20,'old'],['2026-12-02',5,4,'new'],['2026-12-04',10,8,'new']]}},'A',['2026-12-02','2026-12-03','2026-12-04']);
 assert.equal(r[0].donated,5);assert.equal(r[0].received,4);assert.deepEqual(r.slice(1),[null,null]);
});
test('league rank is independent of member count and unknown leagues are last',async()=>{
 const {leagueRank}=await import('../public/js/views/memberAnalytics.js');
 assert.ok(leagueRank({id:105000036})>leagueRank({id:105000030}));
 assert.ok(leagueRank({id:105000001})>leagueRank({id:105000000}));
 assert.ok(leagueRank({id:105000000})>leagueRank(undefined));
});
test('retention excludes departures even when a member rejoins',async()=>{
 const {retentionRate}=await import('../public/js/views/memberAnalytics.js');
 assert.deepEqual(retentionRate([{tag:'A'},{tag:'B'}],[{tag:'A'},{tag:'B'},{tag:'C'}],[{tag:'B',type:'leave'}]),{retained:1,total:2,rate:.5});
});
test('donation period measures only consecutive observations and includes departed donors',async()=>{
 const {donationPeriod}=await import('../public/js/views/memberAnalytics.js');
 const r=donationPeriod({players:{A:[['2026-12-01',10,10],['2026-12-02',20,15]],B:[['2026-12-01',5,4],['2026-12-02',9,8]],C:[['2026-12-02',100,100]]}},['2026-12-02','2026-12-03']);
 assert.equal(r.given,14);assert.equal(r.received,9);assert.equal(r.donors,2);assert.equal(r.top5,1);assert.equal(r.complete,false);assert.equal(r.daily[1].given,null);
});
test('historical roster trends return only aggregate ranked tiers and town halls',async()=>{
 const {getRosterTrends}=await import('../worker/api.js');
 const {DatabaseSync}=await import('node:sqlite');const db=new DatabaseSync(':memory:');
 db.exec('CREATE TABLE member_daily(date TEXT, town_hall INTEGER, data TEXT)');
 const insert=db.prepare('INSERT INTO member_daily VALUES(?,?,?)');
 insert.run('2026-12-01',16,JSON.stringify({leagueTier:{id:105000030},donations:100}));
 insert.run('2026-12-01',14,JSON.stringify({leagueTier:{id:105000000}}));
 const a=await getRosterTrends({prepare:sql=>({all:async()=>({results:db.prepare(sql).all()})})});
 assert.equal(a[0].avgTh,15);assert.equal(a[0].avgLeague,30);assert.equal(a[0].ranked,1);assert.equal(a[0].members,2);assert.equal(a[0].donations,undefined);db.close();
});
