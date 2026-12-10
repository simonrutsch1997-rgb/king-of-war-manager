import {test} from 'node:test';
import assert from 'node:assert/strict';
import {recruitmentPolicy} from '../public/js/recruitment-policy.js';
const roster=Array.from({length:45},(_,i)=>({townHallLevel:i<35?15:14,leagueTier:{id:i<35?105000028:105000025}}));
const clan={members:45,requiredTownhallLevel:14};
test('full roster supports a single step and ranked league target',()=>{
 const p=recruitmentPolicy(clan,roster);
 assert.equal(p.ready,true);assert.equal(p.nextTH,15);assert.equal(p.targetTier,105000028);assert.equal(p.thCoverage,35/45);
});
test('small roster or incomplete roster does not trigger tightening',()=>{
 assert.equal(recruitmentPolicy({...clan,members:30},roster.slice(0,30)).ready,false);
 assert.equal(recruitmentPolicy(clan,roster.slice(0,40)).targetTH,null);
});
test('legacy leagues are not treated as ranked tiers or trophies',()=>{
 const p=recruitmentPolicy({...clan,requiredTrophies:30},roster.map(m=>({...m,leagueTier:{id:29000022}})));
 assert.equal(p.targetTier,null);assert.equal(p.currentTier,null);
});
test('40 members require nonnegative observed growth over at least 14 days',()=>{
 const now=Date.parse('2026-12-10'),r=roster.slice(0,40),c={...clan,members:40};
 assert.equal(recruitmentPolicy(c,r,[],null,now).ready,false);
 assert.equal(recruitmentPolicy(c,r,[{date:'2026-11-20',member_count:38}],null,now).ready,true);
 assert.equal(recruitmentPolicy(c,r,[{date:'2026-11-20',member_count:42}],null,now).ready,false);
});
test('King of War strategic minimum is Witch 16 even with weaker or incomplete roster',()=>{
 const r=roster.slice(0,30).map(m=>({...m,leagueTier:{id:105000014}}));
 const p=recruitmentPolicy({...clan,tag:'#280RQCV22',members:30},r);
 assert.equal(p.targetTier,105000016);assert.equal(p.tierCoverage,0);
 assert.equal(recruitmentPolicy({...clan,tag:'#280RQCV22'},[]).targetTier,105000016);
});
test('recruitment follows stronger half and never reduces existing league requirement',()=>{
 const r=roster.map((m,i)=>({...m,leagueTier:{id:i<23?105000019:105000014}}));
 assert.equal(recruitmentPolicy(clan,r).targetTier,105000019);
 assert.equal(recruitmentPolicy({...clan,requiredLeagueTier:{id:105000020}},r).targetTier,105000020);
});

test('dashboard notification distinguishes an increase from unknown league settings',async()=>{
 const {recruitmentUpgradeNotice}=await import('../public/js/recruitment-policy.js');
 const c={tag:'#280RQCV22',members:30,requiredTownhallLevel:14};
 const r=roster.slice(0,30).map(m=>({...m,leagueTier:{id:105000014}}));
 assert.deepEqual(recruitmentUpgradeNotice(recruitmentPolicy(c,r)),{th:null,league:105000016,verifyLeague:true});
 assert.deepEqual(recruitmentUpgradeNotice(recruitmentPolicy({...c,requiredLeagueTier:{id:105000014}},r)),{th:null,league:105000016,verifyLeague:false});
 assert.equal(recruitmentUpgradeNotice(recruitmentPolicy({...c,requiredLeagueTier:{id:105000016}},r)),null);
 assert.deepEqual(recruitmentUpgradeNotice(recruitmentPolicy({...clan,requiredLeagueTier:{id:105000028}},roster)),{th:15,league:null,verifyLeague:false});
});
