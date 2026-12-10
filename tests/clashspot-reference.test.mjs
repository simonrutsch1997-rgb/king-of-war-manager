import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {parseClashSpot,fetchClashSpotReference,leagueNames,CLASHSPOT_URL} from '../worker/clashspot-reference.js';
import {leagueReference} from '../worker/league-context.js';
import {distributionForTH} from '../public/js/league-reference.js';
import {renderLeagueSummary} from '../public/js/views/playerSummary.js';
const fixture=JSON.parse(readFileSync(new URL('./fixtures/clashspot-counts.json',import.meta.url),'utf8'));
const now=Date.parse('2026-12-10T00:00:00Z');
const canvas=(labels,data,chart='CS.Charts.ChartBar')=>'<canvas height="400" data-chart="'+JSON.stringify({chart,options:{labels,data}}).replace(/&/g,'&amp;').replace(/"/g,'&quot;')+'"></canvas>';
function html(f=fixture){
    return '<html>'+canvas(f.towns.map((_,i)=>i+6),[{values:f.towns}])+canvas(leagueNames,[{values:f.leagues}])+canvas(leagueNames,f.rows.map((values,i)=>({label:String(i+7),values})))+canvas(leagueNames,[],'CS.Charts.ChartBarPercent')+'</html>';
}
test('ClashSpot uploaded snapshot: exact counts, all 36 leagues and RH17 comparison',()=>{
    const r=parseClashSpot(html(),now),d=distributionForTH(r,17,105000031);
    assert.equal(r.total,19501468);assert.equal(r.activeTotal,25567920);assert.equal(r.tiers.length,36);assert.equal(r.minorDiscrepancies,2);
    assert.equal(d.total,1909211);assert.equal(d.lower.toFixed(2),'91.63');assert.equal(d.equal.toFixed(2),'5.25');assert.equal(d.higher.toFixed(2),'3.12');assert.equal(d.mean.toFixed(2),'26.35');assert.equal(d.median,105000026);
    assert.equal(distributionForTH(r,19,105000036).rows.at(-1).name,'Legend I');
});
test('ClashSpot rejects missing, duplicated, reordered or inconsistent data',()=>{
    assert.throws(()=>parseClashSpot('<html>Access denied</html>'),/unique count charts/);
    const f=structuredClone(fixture);f.rows.pop();assert.throws(()=>parseClashSpot(html(f)),/missing TH/);
    const g=structuredClone(fixture);g.rows[0][0]+=3;assert.throws(()=>parseClashSpot(html(g)),/totals disagree/);
    assert.throws(()=>parseClashSpot(html().replaceAll('Skeleton 1','Unknown 1')),/unique count charts/);
    assert.throws(()=>parseClashSpot(html().replace('</html>',canvas(leagueNames,[{values:fixture.leagues}])+'</html>')),/unique count charts/);
});
test('ClashSpot transport uses one request and rejects blocked responses',async()=>{
    let calls=0;const r=await fetchClashSpotReference(async(url,init)=>{calls++;assert.equal(url,CLASHSPOT_URL);assert.equal(init.redirect,'manual');return new Response(html(),{headers:{'content-type':'text/html'}});},now);
    assert.equal(calls,1);assert.equal(r.complete,true);
    await assert.rejects(fetchClashSpotReference(async()=>new Response('',{status:403}),now),/HTTP 403/);
});
test('ClashSpot source and date shown without claiming a completed tournament',()=>{
    const root={innerHTML:''};renderLeagueSummary(root,{reference:parseClashSpot(html(),now),current:{id:105000036,name:'Legend I'},th:19});
    assert.match(root.innerHTML,/ClashSpot/);assert.match(root.innerHTML,/Legend I/);assert.doesNotMatch(root.innerHTML,/Reference tournament|NaN|Invalid Date/);
});

test('shared reference caches success, preserves last valid data on failure and isolates demo',async()=>{
    const entries=new Map();
    const db={prepare(sql){return {bind(tag,source,data,fetched_at){const key=tag+'|'+source;return {async first(){return entries.get(key)||null;},async run(){assert.match(sql,/INSERT OR REPLACE/);entries.set(key,{data,fetched_at});}};}};}};
    const original=globalThis.fetch;let calls=0,blocked=false;
    globalThis.fetch=async url=>{calls++;assert.equal(url,CLASHSPOT_URL);return blocked?new Response('',{status:403}):new Response(html(),{headers:{'content-type':'text/html'}});};
    try{
        const env={DB:db,CLASHSPOT_REFERENCE_ENABLED:'1'};
        const first=await leagueReference(env);assert.equal(first.total,19501468);assert.equal(calls,1);
        assert.deepEqual(await leagueReference(env),first);assert.equal(calls,1);
        const key='@ranked-reference|clashspot-tier-distribution-v1';
        entries.get(key).fetched_at=new Date(Date.now()-25*3600000).toISOString();
        blocked=true;
        const stale=await leagueReference(env);assert.equal(calls,2);assert.equal(stale.stale,true);assert.equal(stale.fetchedAt,first.fetchedAt);assert.equal(stale.total,first.total);assert.match(stale.reason,/403/);
        assert.deepEqual(await leagueReference(env),stale);assert.equal(calls,2);
        const demo=await leagueReference({...env,PREVIEW_DEMO:'1',CLAN_TAG:'#2PYQ8LUV0'});assert.equal(demo.demo,true);assert.equal(demo.tiers.length,36);assert.equal(calls,2);
    }finally{globalThis.fetch=original;}
});
