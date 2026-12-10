// Browser regression checks against real Worker routes and an isolated in-memory demo DB.
// Run with Node 24, playwright and its Chromium browser installed.
import {chromium} from 'playwright';
import {DatabaseSync} from 'node:sqlite';
import {createServer} from 'node:http';
import {readFile,mkdir} from 'node:fs/promises';
import {resolve,extname} from 'node:path';
import assert from 'node:assert/strict';
import worker from '../worker/index.js';
import {STATEMENTS} from '../worker/schema.js';

const sqlite=new DatabaseSync(':memory:');
for(const sql of STATEMENTS)sqlite.exec(sql);
const db={
 prepare(sql){let args=[];return {bind(...values){args=values;return this;},async first(){return sqlite.prepare(sql).get(...args)??null;},async all(){return {results:sqlite.prepare(sql).all(...args)};},async run(){return {meta:{changes:Number(sqlite.prepare(sql).run(...args).changes)}};}};},
 async batch(stmts){sqlite.exec('BEGIN');try{for(const s of stmts)await s.run();sqlite.exec('COMMIT');}catch(e){sqlite.exec('ROLLBACK');throw e;}}
};
const env={DB:db,CLAN_TAG:'#2PYQ8LUV0',PREVIEW_DEMO:'1',PREVIEW_SCENARIO:'cwl'};
const publicDir=resolve('public');
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json','.png':'image/png','.svg':'image/svg+xml','.woff2':'font/woff2'};
const server=createServer(async(req,res)=>{
 try{
  const url=new URL(req.url,'http://'+req.headers.host);
  if(url.pathname.startsWith('/api/')){
   const chunks=[];for await(const c of req)chunks.push(c);
   const response=await worker.fetch(new Request(url,{method:req.method,headers:req.headers,...(chunks.length?{body:Buffer.concat(chunks)}:{})}),env,{waitUntil(p){void p;}});
   res.writeHead(response.status,Object.fromEntries(response.headers));res.end(Buffer.from(await response.arrayBuffer()));return;
  }
  const file=resolve(publicDir,'.'+(url.pathname==='/'?'/index.html':url.pathname));
  if(!file.startsWith(publicDir+'/')){res.writeHead(404);res.end();return;}
  res.setHeader('Content-Type',types[extname(file)]||'application/octet-stream');res.end(await readFile(file));
 }catch(e){res.writeHead(404);res.end();console.warn('server',req.url,e.message);}
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const base='http://127.0.0.1:'+server.address().port;
const browser=await chromium.launch({headless:true});
const errors=[];
const checks=[];
await mkdir('ui-artifacts',{recursive:true});
try{
 for(const role of ['admin','member']){
  const context=await browser.newContext({viewport:{width:1440,height:900}});
  const headers={Origin:base,'X-Requested-With':'fetch'};
  const demo=await (await context.request.get(base+'/api/auth/me')).json();
  const response=await context.request.post(base+'/api/auth/'+(role==='admin'?'login':'member-login'),{headers,data:role==='admin'?{password:'admin'}:{playerToken:'KOW-Preview-Member',village:{...demo.demoVillage,timestamp:Math.floor(Date.now()/1000)}}});
  assert.equal(response.status(),200,role+' login');
  const {user}=await response.json();
  const clan=await (await context.request.get(base+'/api/clan')).json();
  const playerTag=(role==='member'?user.tag:clan.memberList[0].tag).slice(1);
  const cwl=await (await context.request.get(base+'/api/cwl')).json();
  const season=cwl[0].season;
  const page=await context.newPage();
  page.on('pageerror',e=>errors.push(role+': '+e.message));
  const common=['','members','members/composition','members/'+playerTag,'wars','cwl','raids','games','account'];
  const routes=role==='admin'?[...common,'members/matrix','members/assessment','members/rules','cwl/planner/'+season]:common;
  for(const width of [1440,768,390,320]){
   await page.setViewportSize({width,height:900});
   for(const route of routes){
    await page.goto(base+'/#/'+route,{waitUntil:'domcontentloaded'});
    await page.locator('main h1').first().waitFor({state:'attached',timeout:20000});
    await page.waitForFunction(()=>!document.querySelector('main .page-title')?.textContent?.includes('Laden'));
    if(route==='cwl'&&role==='member'){
     await page.locator('.member-cwl-round').first().waitFor({timeout:20000});
     await page.locator('.member-cwl-round details summary').first().click();
     assert.equal(await page.locator('.member-cwl-round').count(),7);
    }
    const result=await page.evaluate(()=>{
     const main=document.querySelector('main');
     const overflow=[...main.querySelectorAll('article,section,.card,.member-cwl-player,.member-cwl-match-players,.member-plan-row,.member-target-card')].filter(e=>{
      if(!e.getClientRects().length||e.closest('.table-wrap,.chart-box,.seg,.submenu,[hidden]'))return false;
      const r=e.getBoundingClientRect();return r.width>0&&(r.right>innerWidth+3||r.left< -3);
     }).map(e=>[e.className,Math.round(e.getBoundingClientRect().right)]).slice(0,8);
     return {title:main.querySelector('h1')?.textContent,scroll:document.documentElement.scrollWidth,viewport:innerWidth,overflow};
    });
    checks.push({role,width,route,...result});
    console.log(JSON.stringify(checks.at(-1)));
    if([1440,390].includes(width))await page.screenshot({path:'ui-artifacts/'+role+'-'+width+'-'+(route.replaceAll('/','-')||'overview')+'.png',fullPage:true});
   }
  }
  await context.close();
 }
 const bad=checks.filter(c=>c.scroll>c.viewport+3||c.overflow.length);
 assert.deepEqual(errors,[],'browser errors');
 assert.deepEqual(bad,[],'overflow checks');
}finally{await browser.close();server.close();sqlite.close();}
