import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {handleClashSpotImport,readImportedReference} from '../worker/clashspot-import.js';
import {leagueReference} from '../worker/league-context.js';
import {leagueNames} from '../worker/clashspot-reference.js';
const f=JSON.parse(readFileSync(new URL('./fixtures/clashspot-counts.json',import.meta.url),'utf8'));
const chart=(labels,data)=>'<canvas data-chart="'+JSON.stringify({chart:'CS.Charts.ChartBar',options:{labels,data}}).replace(/"/g,'&quot;')+'"></canvas>';
const html=chart(f.towns.map((_,i)=>i+6),[{values:f.towns}])+chart(leagueNames,[{values:f.leagues}])+chart(leagueNames,f.rows.map((values,i)=>({label:i+7,values})));
const origin='https://preview.example.com',url=origin+'/api/admin/clashspot-import',admin={tag:'shared-admin',shared:true},now=Date.parse('2026-12-10T01:00:00Z');
const req=(body=html,site=origin,method='POST')=>new Request(url,{method,headers:{Origin:site,'X-Requested-With':'fetch','Content-Type':'text/plain'},...(method==='POST'?{body}:{})});
function mockDB(){
    const rows=new Map();
    return {rows,prepare(sql){return {bind(...args){const list=()=>[...rows.values()].filter(r=>r.source===args[0]).sort((a,b)=>b.fetched_at.localeCompare(a.fetched_at));return {async first(){return list()[0]||null;},async all(){return {results:list().slice(0,30).map(r=>({fetched_at:r.fetched_at,total:JSON.parse(r.data).total}))};},async run(){assert.match(sql,/ON CONFLICT/);const [tag,source,data,fetched_at]=args,key=tag+'|'+source;if(!rows.has(key)||rows.get(key).fetched_at<=fetched_at)rows.set(key,{tag,source,data,fetched_at});}};}};}};
}
test('manual import is primary admin only and checks CSRF',async()=>{
    const env={DB:mockDB()};
    for(const user of [{tag:'shared-guest',shared:false},{tag:'#PYP',shared:true},{tag:'#QQQ',shared:false}]){
        assert.equal((await handleClashSpotImport(req(),env,user,now)).status,403);
        assert.equal((await handleClashSpotImport(req('',origin,'GET'),env,user,now)).status,403);
    }
    await assert.rejects(handleClashSpotImport(req(html,'https://other.example'),env,admin,now),/cross-site/);
    assert.equal(env.DB.rows.size,0);
});
test('manual import stores validated aggregates, retains history, rejects invalid uploads without replacing reference',async()=>{
    const env={DB:mockDB()};
    assert.equal((await leagueReference(env)).unavailable,true);
    const r=await handleClashSpotImport(req(),env,admin,now);assert.equal(r.status,200);assert.equal((await r.json()).current.total,19501468);
    assert.equal(env.DB.rows.size,1);const saved=[...env.DB.rows.values()][0];assert.doesNotMatch(saved.data,/<canvas|data-chart/);
    const current=await readImportedReference(env.DB,now);assert.equal(current.importedAt,new Date(now).toISOString());assert.equal(current.fetchedAt,undefined);
    assert.equal((await handleClashSpotImport(req('bad'),env,admin,now+1)).status,400);
    assert.equal((await handleClashSpotImport(req('x'.repeat(2_000_001)),env,admin,now+1)).status,413);
    assert.deepEqual(await readImportedReference(env.DB,now),current);
    await handleClashSpotImport(req(),env,admin,now+1000);assert.equal(env.DB.rows.size,1);
    await handleClashSpotImport(req(),env,admin,now+86400000);assert.equal(env.DB.rows.size,2);
    assert.equal((await readImportedReference(env.DB,now+9*86400000)).stale,true);
    assert.equal((await leagueReference({...env,PREVIEW_DEMO:'1',CLAN_TAG:'#2PYQ8LUV0'})).manual,true);
    const status=await handleClashSpotImport(req('',origin,'GET'),env,admin,now+86400000);assert.equal((await status.json()).history.length,2);
});
test('preview without import stays synthetic and no external fetch is needed',async()=>{
    const r=await leagueReference({DB:mockDB(),PREVIEW_DEMO:'1',CLAN_TAG:'#2PYQ8LUV0'});
    assert.equal(r.demo,true);assert.equal(r.tiers.length,36);
});
