import test from 'node:test';
import assert from 'node:assert/strict';
import {handleClashSpotProbe} from '../worker/clashspot-probe.js';
const origin='https://preview.example.com',url=origin+'/api/diagnostics/clashspot';
const env={PREVIEW_DEMO:'1',CLAN_TAG:'#2PYQ8LUV0',DB:{}},admin={tag:'shared-admin',shared:true};
const req=(method='POST',site=origin)=>new Request(url,{method,headers:{Origin:site,'X-Requested-With':'fetch'}});
test('probe is preview only, primary-admin only, POST and same-origin only',async()=>{
    const options={lease:async()=>assert.fail('unexpected lease'),fetcher:async()=>assert.fail('unexpected fetch')};
    assert.equal((await handleClashSpotProbe(req(),{},admin,options)).status,404);
    for(const user of [{tag:'shared-guest',shared:false},{tag:'#PYP',shared:true},{tag:'#QQQ',shared:false}])assert.equal((await handleClashSpotProbe(req(),env,user,options)).status,403);
    assert.equal((await handleClashSpotProbe(req('GET'),env,admin,options)).status,405);
    await assert.rejects(handleClashSpotProbe(req('POST','https://other.example'),env,admin,options),/cross-site/);
});
test('probe makes only one attempt including failures and returns safe diagnostics',async()=>{
    let calls=0,leased=false;
    const options={lease:async(db,key,ms)=>{assert.equal(ms,86400000);assert.equal(key,'clashspot-manual-probe-v1');if(leased)return null;leased=true;return {release(){assert.fail('must retain cooldown');}};},fetcher:async()=>{calls++;return new Response('blocked',{status:403});}};
    const first=await handleClashSpotProbe(req(),env,admin,options);
    assert.equal(first.status,502);assert.equal((await first.json()).reason,'ClashSpot: HTTP 403');
    assert.equal((await handleClashSpotProbe(req(),env,admin,options)).status,429);assert.equal(calls,1);
});
