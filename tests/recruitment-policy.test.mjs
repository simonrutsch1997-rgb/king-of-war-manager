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
