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
 const r=donationDailySeries({players:{A:[['2026-12-01',90,20],['2026-12-02',5,4],['2026-12-04',10,8]]}},'A',['2026-12-02','2026-12-03','2026-12-04']);
 assert.equal(r[0].donated,5);assert.equal(r[0].received,4);assert.deepEqual(r.slice(1),[null,null]);
});
test('league rank is independent of member count and unknown leagues are last',async()=>{
 const {leagueRank}=await import('../public/js/views/memberAnalytics.js');
 assert.ok(leagueRank({id:105000036})>leagueRank({id:105000030}));
 assert.ok(leagueRank({id:105000001})>leagueRank({id:105000000}));
 assert.ok(leagueRank({id:105000000})>leagueRank(undefined));
});
