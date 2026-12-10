import test from 'node:test';
import assert from 'node:assert/strict';
import {webcrypto} from 'node:crypto';
import {handleDiagnostics} from '../worker/diagnostics.js';
const now=Date.now(),url='https://example.test/api/diagnostics/combat';
test('disabled and unauthorized diagnostics do not touch database',async()=>{
 const db={prepare(){throw Error('must not query');}};
 assert.equal((await handleDiagnostics(new Request(url),{DB:db},now)).status,404);
 assert.equal((await handleDiagnostics(new Request(url),{DB:db,DIAGNOSTICS_PUBLIC_KEY:'bad'},now)).status,401);
});
test('signed diagnostics permit only fixed read queries',async()=>{
 const keys=await webcrypto.subtle.generateKey('Ed25519',true,['sign','verify']);
 const key=Buffer.from(await webcrypto.subtle.exportKey('spki',keys.publicKey)).toString('base64');
 const timestamp=String(now),signature=Buffer.from(await webcrypto.subtle.sign('Ed25519',keys.privateKey,new TextEncoder().encode(['GET','https://example.test','/api/diagnostics/combat',timestamp].join('\n')))).toString('base64');
 const headers={'X-Diagnostics-Time':timestamp,'X-Diagnostics-Signature':signature};
 const db={prepare(sql){assert.match(sql,/^SELECT /);return {bind(){return this;},async all(){return {results:[]};}}}};
 const env={DB:db,DIAGNOSTICS_PUBLIC_KEY:key,CLAN_TAG:'#A'};
 assert.equal((await handleDiagnostics(new Request(url,{headers}),env,now)).status,200);
 assert.equal((await handleDiagnostics(new Request(url,{headers,method:'POST'}),env,now)).status,404);
 assert.equal((await handleDiagnostics(new Request(url+'?sql=DELETE',{headers}),env,now)).status,404);
 assert.equal((await handleDiagnostics(new Request(url,{headers}),env,now+61000)).status,401);
});
