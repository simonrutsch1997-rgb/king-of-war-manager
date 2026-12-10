import test from 'node:test';
import assert from 'node:assert/strict';
import {store,cachedRead,invalidateReadCache,apiPost} from '../public/js/store.js';
test('read cache coalesces requests, isolates roles and retries errors',async()=>{
 const original=globalThis.fetch,session=store.session;
 let calls=0,fail=false;
 globalThis.fetch=async()=>{calls++;return {ok:!fail,status:503,json:async()=>({calls})};};
 try{
  store.session={tag:'#PQL',role:'member',shared:false};
  const [a,b]=await Promise.all([cachedRead('api/test'),cachedRead('api/test')]);
  assert.deepEqual(a,b);assert.equal(calls,1);
  store.session={tag:'#PQL',role:'admin',shared:true};
  await cachedRead('api/test');assert.equal(calls,2);
  invalidateReadCache();await cachedRead('api/test');assert.equal(calls,3);
  fail=true;await assert.rejects(cachedRead('api/error'));
  fail=false;await cachedRead('api/error');assert.equal(calls,5);
  await apiPost('api/auth/logout');
  await cachedRead('api/test');assert.equal(calls,7);
  const admin=store.session;store.session=null;
  await cachedRead('api/test');store.session=admin;
  await cachedRead('api/test');assert.equal(calls,9);
 }finally{globalThis.fetch=original;store.session=session;invalidateReadCache();}
});
