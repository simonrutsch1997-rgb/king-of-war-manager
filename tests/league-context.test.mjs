import test from 'node:test';
import assert from 'node:assert/strict';
import {normalizeTier,distributionForTH,fetchReference,normalizeRanked,normalizeClanEvents} from '../worker/league-context.js';
import {leagueCatalog} from '../public/js/league-reference.js';
import {clanIntervals,renderLeagueSummary} from '../public/js/views/playerSummary.js';
const now=Date.parse('2026-12-10T00:00:00Z'),season=String((now-8*86400000)/1000);
const tier=(id,n)=>({seasonId:season,league:{id,name:'Tier '+id},playerCount:n,townHallDistribution:[{level:17,count:n}]});
test('distribution is weighted by player counts, not attacks; ties are not counted as lower',()=>{
    const tiers=[normalizeTier(tier(105000028,60),season,105000028),normalizeTier(tier(105000031,30),season,105000031),normalizeTier(tier(105000032,10),season,105000032)];
    const d=distributionForTH({complete:true,tiers},17,105000031);
    assert.equal(d.total,100);assert.equal(d.lower,60);assert.equal(d.median,105000028);assert.equal(d.mean,29.3);
    assert.equal(distributionForTH({complete:false,tiers},17,105000031),null);
    assert.equal(distributionForTH({complete:true,tiers},17,105000036),null);
    assert.equal(normalizeTier({...tier(105000028,60),playerCount:61},season,105000028),null);
});
test('reference requires all ranked tiers and excludes current season',async()=>{
    const calls=[];
    const fetcher=async url=>{calls.push(url);if(url.includes('hit-rates'))return Response.json({items:[{mode:'ranked',seasonId:String(now/1000)},{mode:'ranked',seasonId:season}]});const id=Number(url.split('/').at(-1));return id===105000005?new Response('',{status:404}):Response.json(tier(id,1));};
    const r=await fetchReference(fetcher,now);assert.equal(r.season,season);assert.equal(r.complete,false);assert.deepEqual(r.missing,[105000005]);assert.equal(calls.length,36);
});
test('history excludes invalid, current and non-ranked records',()=>{
    const row={tag:'#PYP',seasonId:season,league:{id:105000031,name:'Electro'},townHallLevel:17};
    assert.equal(normalizeRanked([row,row,{...row,tag:'#QQQ'},{...row,seasonId:String(now/1000)}],'#PYP',now).length,1);
});
test('clan timeline uses paired events and verified current clan only',()=>{
    const event=(type,tag,days)=>({type,tag,name:tag,date:new Date(now-days*86400000).toISOString()});
    const rows=clanIntervals([event('leave','#AAA',100),event('join','#BBB',80),event('leave','#BBB',40),event('join','#CCC',30)],{tag:'#DDD',name:'Current',joined:new Date(now-5*86400000).toISOString()},now);
    assert.equal(rows.length,2);assert.equal(rows[0].tag,'#BBB');assert.equal(rows[1].tag,'#DDD');
    assert.equal(normalizeClanEvents([{tag:'#PYP',type:'join',time:new Date(now).toISOString(),clan:{tag:'#QQQ',name:'Clan'}}],'#PYP').length,1);
});

test('league summary uses existing official tier names and matching icon assets',()=>{
    const icon='https://api-assets.clashofclans.com/leagues/test.png',id=105000031;
    const catalog=leagueCatalog([{leagueTier:{id,name:'Electro League 31',iconUrls:{small:icon}}}], [{league_id:105000030,league_name:'Dragon League 30',league_icon:'https://invalid.example/icon.png'}]);
    assert.equal(catalog.get(id).icon,icon);assert.equal(catalog.get(105000030).icon,undefined);
    const root={innerHTML:''};
    renderLeagueSummary(root,{current:{id,name:'31'},th:17,catalog,reference:{complete:true,season,tiers:[{id,name:'31',counts:{17:5}}]},context:{ranked:{items:[{id,name:'31',season,th:17}]}}});
    assert.match(root.innerHTML,/Electro 31/);assert.ok(root.innerHTML.includes(icon));assert.doesNotMatch(root.innerHTML,/invalid\.example/);
    renderLeagueSummary(root,{current:{id:105000030,name:'30'},th:17,catalog,local:[{league_id:id,league_name:'31',date:'2026-12-01'}]});
    assert.match(root.innerHTML,/Dragon 30/);assert.match(root.innerHTML,/Electro 31/);assert.doesNotMatch(root.innerHTML,/NaN/);
});

test('current non-ranked leagues can reuse their own icon without entering ranked comparisons',()=>{
    const icon='https://api-assets.clashofclans.com/leagues/legend.png',id=105000036;
    const catalog=leagueCatalog([{leagueTier:{id,name:'Legend League',iconUrls:{small:icon}}}]);
    assert.equal(catalog.get(id).icon,icon);
    const root={innerHTML:''};renderLeagueSummary(root,{current:{id,name:'Legend League'},catalog,th:18,reference:null});
    assert.ok(root.innerHTML.includes(icon));assert.match(root.innerHTML,/Legend/);
});
