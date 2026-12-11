import {test} from 'node:test';
import assert from 'node:assert/strict';
import {donationHistory,donationDelta,donationRange,donationSeasonTotals} from '../public/js/donations.js';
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
 assert.equal(donationDelta(data.players['#P0'][0],data.players['#P0'][1]).donated,5);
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
