import {test} from 'node:test';
import assert from 'node:assert/strict';
import {donationHistory,donationDelta,donationRange,donationAssessable,donationSeasonTotals} from '../public/js/donations.js';
import {DatabaseSync} from 'node:sqlite';
import {STATEMENTS} from '../worker/schema.js';
import {storeClan} from '../worker/store.js';
import {getDonations} from '../worker/api.js';
const rows=(date,values,seq=0)=>values.map((value,i)=>({date,seq,tag:'#P'+i,name:'P'+i,town_hall:16,donations:value,donations_received:value}));
test('first captured season counter belongs to ranking, not daily increment',()=>{
 const data=donationHistory([...rows('2026-12-10',[600,500,10]),...rows('2026-12-11',[650,600,10])]);
 assert.equal(data.seasons.length,1);
 assert.equal(donationSeasonTotals(data.seasons[0]).given,1260);
 assert.equal(donationDelta(...data.players['#P0']).donated,50);
});
test('cohort reset starts a new season; an isolated decrease is not a fresh donation',()=>{
 const a=rows('2026-12-10',[600,500,400]),b=rows('2026-12-11',[5,4,3]),c=rows('2026-12-12',[2,15,16]);
 const data=donationHistory([...a,...b,...c]);
 assert.equal(data.seasons.length,2);
 assert.equal(donationSeasonTotals(data.seasons[0]).given,1500);
 assert.equal(donationDelta(data.players['#P0'][0],data.players['#P0'][1]),null);
 assert.equal(donationSeasonTotals(data.seasons[1]).given,33);
 assert.equal(donationDelta(data.players['#P0'][1],data.players['#P0'][2]),null);
 assert.equal(donationRange(data.players['#P0'],'2026-12-10','2026-12-12').complete,false);
});
test('database retains previous same-day reset and departed member values',async()=>{
 const sql=new DatabaseSync(':memory:');for(const q of STATEMENTS)sql.exec(q);
 const db={prepare(q){let args=[];return {bind(...a){args=a;return this;},async first(){return sql.prepare(q).get(...args);},async all(){return {results:sql.prepare(q).all(...args)};},async run(){return sql.prepare(q).run(...args);}};},async batch(list){for(const s of list)await s.run();}};
 const roster=values=>values.map((v,i)=>({tag:'#P'+i,name:'P'+i,role:'member',townHallLevel:16,donations:v,donationsReceived:v}));
 await storeClan(db,{memberList:roster([100,200,300,400])},'2026-12-10');
 await storeClan(db,{memberList:roster([120,220,320])},'2026-12-10');
 await storeClan(db,{memberList:roster([1,2,3])},'2026-12-10');
 const data=await getDonations(db,'2026-12-01','2026-12-11');
 assert.equal(data.seasons.length,2);assert.equal(data.seasons[0].players['#P3'][1],400);
 assert.equal(data.seasons[0].players['#P0'][1],120);assert.equal(data.seasons[1].players['#P0'][1],1);
 assert.equal(data.players['#P0'][0][4][1],120);
 sql.close();
});

test('reset interval is excluded even with pre-reset reading; only seven complete days are sufficient',()=>{
 const records=Array.from({length:9},(_,i)=>['2026-12-'+String(i+1).padStart(2,'0'),i<4?100+i*5:2+(i-4)*5,i<4?200+i*10:3+(i-4)*10,i<4?'old':'new']);
 records[4][4]=['2026-12-05',140,280,'old'];
 assert.equal(donationDelta(records[3],records[4]),null);
 const r=donationRange(records,'2026-12-01','2026-12-09');
 assert.deepEqual(r,{donated:35,received:70,days:7,expectedDays:8,resetDays:1,missingDays:0,complete:false});
 assert.equal(donationAssessable(r),true);
 assert.equal(donationAssessable(donationRange(records.slice(1),'2026-12-02','2026-12-09')),false);
 assert.equal(donationAssessable(donationRange(records.filter((_,i)=>i!==2),'2026-12-01','2026-12-09')),false);
});

test('historical season totals retain last recorded counters independent of current roster',()=>{
 const data=donationHistory([...rows('2026-12-10',[600,500,400]),...rows('2026-12-11',[5,4,3])]);
 const history=donationSeasonTotals(data.seasons[0]);
 const live=donationSeasonTotals(data.seasons[1],[{tag:'#P0',donations:12,donationsReceived:9},{tag:'#P1',donations:15,donationsReceived:12}]);
 assert.equal(history.given,1500);assert.equal(live.given,30);
 assert.equal(live.totals.find(r=>r.tag==='#P2').departed,true);
 assert.equal(donationSeasonTotals(data.seasons[0]).given,1500);
});
