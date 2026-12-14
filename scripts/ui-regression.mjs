// Browser regression checks against real Worker routes and an isolated in-memory demo DB.
// Run with Node 24, playwright and its Chromium browser installed.
import {chromium,firefox} from 'playwright';
import {DatabaseSync} from 'node:sqlite';
import {createServer} from 'node:https';
import {readFile,mkdir,mkdtemp,rm} from 'node:fs/promises';
import {resolve,extname} from 'node:path';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {tmpdir} from 'node:os';
import worker from '../worker/index.js';
import {STATEMENTS} from '../worker/schema.js';
import {previewSql} from '../worker/preview-isolation.js';

const sqlite=new DatabaseSync(':memory:');
for(const sql of STATEMENTS)sqlite.exec(sql);
const db={
 prepare(sql){let args=[];return {bind(...values){args=values;return this;},async first(){return sqlite.prepare(sql).get(...args)??null;},async all(){return {results:sqlite.prepare(sql).all(...args)};},async run(){return {meta:{changes:Number(sqlite.prepare(sql).run(...args).changes)}};}};},
 async batch(stmts){sqlite.exec('BEGIN');try{for(const s of stmts)await s.run();sqlite.exec('COMMIT');}catch(e){sqlite.exec('ROLLBACK');throw e;}}
};
const env={DB:db,CLAN_TAG:'#2PYQ8LUV0',PREVIEW_DEMO:'1',PREVIEW_ANONYMOUS:'1',PREVIEW_SCENARIO:'cwl'};
const publicDir=resolve('public');
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json','.png':'image/png','.svg':'image/svg+xml','.woff2':'font/woff2'};
const tmp=await mkdtemp(resolve(tmpdir(),'kow-ui-'));
execFileSync('openssl',['req','-x509','-newkey','rsa:2048','-nodes','-keyout',resolve(tmp,'key.pem'),'-out',resolve(tmp,'cert.pem'),'-days','1','-subj','/CN=localhost'],{stdio:'ignore'});
const server=createServer({key:await readFile(resolve(tmp,'key.pem')),cert:await readFile(resolve(tmp,'cert.pem'))},async(req,res)=>{
 try{
  const url=new URL(req.url,'https://'+req.headers.host);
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
const base='https://127.0.0.1:'+server.address().port;
const browserType=process.env.UI_BROWSER==='firefox'?firefox:chromium;
const browser=await browserType.launch({headless:true,...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox']}:{})});
const errors=[];
const checks=[];
const roundGeometry=new Map();
const uiLanguage=process.env.UI_LANGUAGE==='en'?'en':'de';
const widths=process.env.UI_QUICK==='1'?[1440,390]:[1440,768,390,320];
await mkdir('ui-artifacts',{recursive:true});
async function assertPlannerCards(page,capacity){
 const cards=await page.locator('[data-war-planner-player]:visible').evaluateAll(nodes=>nodes.map(e=>{const s=getComputedStyle(e),slots=[...e.querySelectorAll('.dashboard-detail-matchup')];return {head:e.querySelectorAll('.war-planner-player-head').length,slots:slots.length,background:s.backgroundColor,padding:s.padding,borders:[s.borderTopWidth,s.borderRightWidth,s.borderBottomWidth,s.borderLeftWidth],slotFrames:slots.map(x=>{const t=getComputedStyle(x);return [t.backgroundColor,t.borderTopWidth,t.borderRightWidth,t.borderBottomWidth,t.borderLeftWidth]}),overflow:e.scrollWidth-e.clientWidth}}));
 assert.ok(cards.length>0);
 for(const c of cards){assert.equal(c.head,1);assert.equal(c.slots,capacity);assert.deepEqual(c.borders,['0px','0px','0px','0px']);assert.equal(c.padding,'12px');assert.ok(c.overflow<=2);assert.ok(c.slotFrames.every(s=>JSON.stringify(s)===JSON.stringify(['rgba(0, 0, 0, 0)','1px','0px','0px','0px'])));}
}
async function checkSubmenus(page,width,context){
 const menus=await page.evaluate(()=>[...document.querySelectorAll('[data-ui-subnav]')].filter(e=>e.getClientRects().length&&getComputedStyle(e).visibility!=='hidden').map(el=>{
  const rect=el.getBoundingClientRect(),children=[...el.children],style=getComputedStyle(el);
  return {label:el.getAttribute('aria-label'),tag:el.tagName,role:el.getAttribute('role'),left:rect.left,right:rect.right,
   display:style.display,gap:style.gap,active:children.filter(e=>e.matches('[aria-current="page"],[aria-pressed="true"]')).length,
   items:children.map(e=>{const r=e.getBoundingClientRect(),s=getComputedStyle(e);return {tag:e.tagName,top:Math.round(r.top),width:r.width,height:r.height,left:r.left,right:r.right,overflow:e.scrollWidth-e.clientWidth,align:s.textAlign,padding:s.padding,font:s.fontSize,round:s.borderRadius};})};
 }));
 for(const menu of menus){
  const msg=context+' / '+menu.label+' / '+width+' '+JSON.stringify(menu);
  assert.equal(menu.active,1,'one selected nav item '+msg);
  assert.ok(menu.left>=-1&&menu.right<=width+1,'submenu fits viewport '+msg);
  assert.equal(menu.gap,'4px','shared menu gap '+msg);
  assert.ok(menu.items.every(e=>e.tag===(menu.tag==='NAV'?'A':'BUTTON')&&e.align==='center'&&e.overflow<=2&&e.left>=menu.left-1&&e.right<=menu.right+1&&e.height>=(width<=899?44:36)),'consistent item geometry '+msg);
  assert.equal(new Set(menu.items.map(e=>e.padding+'|'+e.font+'|'+e.round)).size,1,'consistent style '+msg);
  assert.equal(menu.display,width<=599?'grid':'flex','shared responsive layout '+msg);
  for(const top of new Set(menu.items.map(e=>e.top))){
   const row=menu.items.filter(e=>e.top===top);
   assert.ok(Math.max(...row.map(e=>e.height))-Math.min(...row.map(e=>e.height))<1,'aligned row '+msg);
   if(width<=599&&row.length>1)assert.ok(Math.abs(row[0].width-row[1].width)<1,'balanced mobile row '+msg);
  }
 }
 return menus.length;
}
// Fast shell-only check: deliberately does not run unrelated dashboard/war assertions.
async function checkShell(){
 const narrowWidths=[1440,900,768,600,390,320];
 const expectedLabels=uiLanguage==='de'?['Übersicht','Member','CW','CWL','Überfälle','Clanspiele']:['Overview','Members','CW','CWL','Raids','Clan Games'];
 const signedOut=await browser.newContext({ignoreHTTPSErrors:true});
 await signedOut.addInitScript(lang=>localStorage.setItem('cocstats:language',lang),uiLanguage);
 const login=await signedOut.newPage();
 for(const width of [1440,320]){
  await login.setViewportSize({width,height:900});
  await login.goto(base+'/#/account');
  await login.locator('.shared-login-card').waitFor({timeout:20000});
  for(const selector of ['.siderail','.bottomnav','#account','#reloadBtn'])assert.equal(await login.locator(selector).isVisible(),false,selector);
  assert.equal(await login.locator('#languageBtn').innerText(),uiLanguage.toUpperCase());
 }
 await signedOut.close();
 for(const role of ['admin','member','member-admin','guest']){
  const context=await browser.newContext({ignoreHTTPSErrors:true});
  await context.addInitScript(lang=>localStorage.setItem('cocstats:language',lang),uiLanguage);
  const headers={Origin:base,'X-Requested-With':'fetch'},demo=await (await context.request.get(base+'/api/auth/me')).json();
  if(role==='member-admin'){const tag=sqlite.prepare(previewSql('SELECT tag FROM member_sessions LIMIT 1')).get()?.tag;if(tag)sqlite.prepare(previewSql('INSERT OR IGNORE INTO player_admins(tag,granted_at) VALUES (?,?)')).run(tag,new Date().toISOString());}
  const shared=role==='admin'||role==='guest';
  const response=await context.request.post(base+'/api/auth/'+(shared?'login':'member-login'),{headers,data:shared?{password:role==='guest'?'gast':'admin'}:{playerToken:'KOW-Preview-Member',village:{...demo.demoVillage,timestamp:Math.floor(Date.now()/1000)}}});
  assert.equal(response.status(),200,role);
  const page=await context.newPage();
  page.on('pageerror',e=>errors.push(role+': '+e.message));
  for(const width of narrowWidths){
   await page.setViewportSize({width,height:900});
   await page.goto(base+'/#/games/history');
   await page.locator('.siderail a[aria-current="page"][href="#/games"]').waitFor({state:'attached',timeout:20000});
   const nav=width>=900?'.siderail':'.bottomnav';
   const phone=width<600;
   const label=role==='admin'?'Administrator':role==='member-admin'?'Member-Admin':role==='guest'?(uiLanguage==='de'?'Gast':'Guest'):'Member';
   assert.equal(await page.locator('#accountBtn .account-role').textContent(),label);
   assert.equal(await page.locator('#languageBtn').innerText(),uiLanguage.toUpperCase());
   assert.deepEqual(await page.locator('.siderail a span').allTextContents(),expectedLabels);
   if(phone){
    assert.equal(await page.locator('#navMore').getAttribute('data-active'),'true');
    await page.locator('#navMore').click();
    await page.locator('#navMorePanel').waitFor();
   }
   const geometry=await page.evaluate(nav=>{
    const root=document.querySelector(nav);
    const visible=el=>el.getClientRects().length>0;
    const rect=el=>{const r=el.getBoundingClientRect();return {left:r.left,right:r.right,top:r.top,bottom:r.bottom,width:r.width,height:r.height};};
    const items=[...root.querySelectorAll('a,button')].filter(visible).map(e=>({label:e.textContent.trim(),...rect(e),span:rect(e.querySelector('span')),icon:rect(e.querySelector('svg'))}));
    const actions=[...document.querySelectorAll('.header-actions button')].filter(visible).map(rect);
    return {items,actions,brand:rect(document.querySelector('.brand')),header:rect(document.querySelector('.app-header')),viewport:innerWidth};
   },nav);
   const msg=role+' '+width+' '+JSON.stringify(geometry);
   assert.ok(geometry.items.every(e=>e.left>=0&&e.right<=width+1&&e.span.left>=e.left-1&&e.span.right<=e.right+1&&e.height>=44&&e.icon.width===22),'nav fits '+msg);
   assert.ok(geometry.actions.every(e=>e.right<=width+1&&e.left>=geometry.brand.right-1&&e.top>=geometry.header.top&&e.bottom<=geometry.header.bottom+1),'header fits '+msg);
   if(phone){
    await page.keyboard.press('Escape');
    assert.equal(await page.locator('#navMore').getAttribute('aria-expanded'),'false');
    await page.locator('#navMore').click();
   }
   await page.locator(nav+' a[href="#/raids"]:visible').click();
   await page.waitForFunction(()=>location.hash==='#/raids'&&document.querySelector('.siderail a[aria-current="page"]')?.getAttribute('href')==='#/raids');
   await page.goBack();
   await page.waitForFunction(()=>location.hash==='#/games/history'&&document.querySelector('.siderail a[aria-current="page"]')?.getAttribute('href')==='#/games');
   await page.locator('#accountBtn').click();
   await page.locator('#accountMenu').waitFor();
   await page.keyboard.press('Escape');
   assert.equal(await page.locator('#accountBtn').getAttribute('aria-expanded'),'false');
   await page.locator('.skip-link').focus();
   await page.keyboard.press('Enter');
   assert.equal(await page.evaluate(()=>location.hash),'#/games/history');
   assert.equal(await page.evaluate(()=>document.activeElement.id),'main');
   if([1440,390].includes(width))await page.screenshot({path:'ui-artifacts/'+uiLanguage+'-shell-'+role+'-'+width+'.png'});
   console.log('shell OK',uiLanguage,role,width);
  }
  await context.close();
 }
 assert.deepEqual(errors,[],'shell browser errors');
}
// Focused browser coverage for dropdowns and the existing rich choice menus.
async function checkFilters(){
 for(const role of ['admin','member']){
  const context=await browser.newContext({ignoreHTTPSErrors:true});
  await context.addInitScript(lang=>localStorage.setItem('cocstats:language',lang),uiLanguage);
  const headers={Origin:base,'X-Requested-With':'fetch'},demo=await (await context.request.get(base+'/api/auth/me')).json();
  const shared=role==='admin';
  const response=await context.request.post(base+'/api/auth/'+(shared?'login':'member-login'),{headers,data:shared?{password:'admin'}:{playerToken:'KOW-Preview-Member',village:{...demo.demoVillage,timestamp:Math.floor(Date.now()/1000)}}});
  assert.equal(response.status(),200);
  const {user}=await response.json();
  const season=(await (await context.request.get(base+'/api/cwl')).json())[0].season;
  const page=await context.newPage();
  page.on('pageerror',e=>errors.push(role+': '+e.message));
  const routes=process.env.UI_SCOPE==='event-player'?['raids/players','games/players']:role==='admin'?['','members','members/assessment','members/donations','members/composition','raids','raids/players','games','games/players','wars/history','cwl','cwl/planner/'+season,'cwl/rounds/'+season+'/5']:['members','raids/players','games/players','members/'+user.tag.slice(1)];
  for(const width of [1440,390,320]){
   await page.setViewportSize({width,height:900});
   for(const route of routes){
    await page.goto(base+'/?filter-audit='+width+'#/'+route);
    await page.locator('main select:visible').first().waitFor({timeout:20000});
    if(route==='raids/players'){
      await page.locator('[data-seg=raidMode] [data-value=history]').click();
      await page.locator('[data-select=raidPlayer]').waitFor({timeout:20000});
    }
    if(route==='members/assessment')await page.locator('[data-select=assessmentFilter]').waitFor({timeout:20000});
    const geometry=await page.evaluate(()=>[...document.querySelectorAll('main select')].filter(e=>e.getClientRects().length).map(e=>{
      const r=e.getBoundingClientRect(),s=getComputedStyle(e);
      const active=e.selectedOptions[0];
      return {left:r.left,right:r.right,height:r.height,cls:e.className,arrow:s.backgroundImage,active:active?.dataset.choiceTone,color:s.color,bg:s.backgroundColor,optionColor:active?getComputedStyle(active).color:null,optionBg:active?getComputedStyle(active).backgroundColor:null,tones:[...e.options].filter(o=>o.dataset.choiceTone).map(o=>({tone:o.dataset.choiceTone,text:o.textContent}))};
    }));
    const message=role+' '+route+' '+width+' '+JSON.stringify(geometry);
    assert.ok(geometry.every(g=>g.cls.split(' ').includes('select')&&g.left>=-1&&g.right<=width+1&&g.height>=(width<900?44:38)&&g.arrow!=='none'),'select geometry '+message);
    assert.ok(geometry.every(g=>g.tones.every(t=>!t.text.startsWith('● '))&&(!g.active||g.color===g.optionColor&&g.bg===g.optionBg)),'neutral closed field '+message);
    if(route==='members'&&role==='admin')assert.ok(await page.locator('[data-select="recommendation"] option[data-choice-tone]').count()>0);
    if(route==='raids/players')assert.ok(await page.locator('[data-select="raidPlayer"] option[data-choice-tone]').count()>0);
    if(route==='games/players')assert.ok(await page.locator('[data-select="cg-player"] option[data-choice-tone]').count()>0);
    // Open the actual application-rendered list, not just inspect native options.
    const candidates=page.locator('main select.select:visible:enabled');
    let picker=candidates.filter({has:page.locator('option[data-choice-tone]')}).first();
    if(!await picker.count())picker=candidates.first();
    if(await picker.count()){
      const expected=await picker.evaluate(e=>({count:e.options.length,tones:[...e.options].filter(o=>o.dataset.choiceTone).length,value:e.value}));
      await picker.click();
      const list=page.locator('.choice-popup:visible');await list.waitFor({timeout:5000});
      assert.equal(await list.locator('.choice-row').count(),expected.count);
      assert.equal(await list.locator('.choice-tone-badge').count(),expected.tones);
      assert.equal(await list.locator('[aria-selected="true"]').count(),expected.count?1:0);
      const fits=await list.evaluate(e=>{const r=e.getBoundingClientRect();return r.left>=0&&r.right<=innerWidth&&r.top>=0&&r.bottom<=innerHeight&&e.scrollWidth<=e.clientWidth+2;});
      assert.ok(fits,'popup fits '+role+' '+route+' '+width);
      if(width===390)await page.screenshot({path:'ui-artifacts/'+uiLanguage+'-'+browserType.name()+'-open-filter-'+role+'-'+route.replaceAll('/','-')+'.png'});
      await picker.press('Escape');assert.equal(await list.count(),0);
      assert.equal(await picker.inputValue(),expected.value);
    }
    // Switch the actual player picker to another status and verify the
    // closed field against its previous neutral background and text color.
    if(['games/players','raids/players'].includes(route)){
      const player=page.locator(route==='games/players'?'[data-select="cg-player"]':'[data-select="raidPlayer"]');
      const checkPlayerSummary=async()=>{
        const summary=page.locator('.event-player-summary');
        await summary.waitFor();
        const info=await summary.evaluate(e=>{
          const select=e.querySelector('select'),selected=select.selectedOptions[0],title=e.querySelector('h2').textContent;
          const bounds=e.getBoundingClientRect(),icon=e.querySelector('.member-identity .th-img');
          return {title,selected:selected.dataset.choiceLabel,status:selected.dataset.choiceStatus,meta:e.querySelector('.event-player-meta').textContent,
            icon:icon?.getAttribute('alt'),count:e.querySelectorAll('.event-player-kpis .kpi').length,fit:e.scrollWidth<=e.clientWidth+2&&bounds.right<=innerWidth+1,
            order:[...select.options].map(o=>({tone:o.dataset.choiceTone,hall:Number(o.textContent.match(/TH (\d+)/)?.[1]||0)}))};
        });
        assert.ok(info.selected?.startsWith(info.title),'player heading matches selection '+JSON.stringify(info));
        if(info.icon)assert.ok(info.meta.includes(info.icon)&&info.selected.includes(info.icon),'TH icon matches selected player');
        assert.ok(info.meta.includes(info.status),'membership label matches selection');
        assert.equal(info.count,route==='games/players'?4:3);
        assert.ok(info.fit,'summary overflows '+JSON.stringify(info));
        const ranks={win:0,draw:1,loss:2};
        assert.ok(info.order.every((o,i,a)=>i===0||ranks[o.tone]>ranks[a[i-1].tone]||ranks[o.tone]===ranks[a[i-1].tone]&&o.hall<=a[i-1].hall),'player order '+JSON.stringify(info.order));
      };
      await checkPlayerSummary();
      const before=await player.evaluate(e=>{const s=getComputedStyle(e);return {value:e.value,tone:e.selectedOptions[0]?.dataset.choiceTone,color:s.color,bg:s.backgroundColor};});
      const next=await player.evaluate(e=>{const opts=[...e.options].filter(o=>!o.disabled&&o.value!==e.value);return (opts.find(o=>o.dataset.choiceTone==='loss')||opts[0])?.value;});
      if(next){
        await player.click();
        const list=page.locator('.choice-popup');
        await list.locator('[data-value='+JSON.stringify(next)+']').click();
        // CG switches via hash navigation; the native value updates before
        // the async route renders the new player card. Wait for the card too.
        await page.waitForFunction(value=>{
          const card=document.querySelector('.event-player-summary'),select=card?.querySelector('select');
          return select?.value===value&&select.selectedOptions[0]?.dataset.choiceLabel?.startsWith(card.querySelector('h2').textContent);
        },next);
        assert.equal(await player.inputValue(),next);
        const after=await player.evaluate(e=>{const s=getComputedStyle(e);return {color:s.color,bg:s.backgroundColor,optionColor:getComputedStyle(e.selectedOptions[0]).color,optionBg:getComputedStyle(e.selectedOptions[0]).backgroundColor};});
        assert.equal(after.color,before.color,'player selection text '+message);
        assert.equal(after.bg,before.bg,'player selection background '+message);
        assert.equal(after.color,after.optionColor);
        assert.equal(after.bg,after.optionBg);
        await checkPlayerSummary();
        if(width===390)await page.screenshot({path:'ui-artifacts/'+uiLanguage+'-'+browserType.name()+'-selected-player-'+role+'-'+route.replaceAll('/','-')+'.png'});
      }
    }
    if(route==='members'&&role==='admin'){
      const mode=page.locator('[data-select=mode]');
      await mode.click();
      const list=page.locator('.choice-popup');
      await list.locator('[data-value=combat]').click();
      assert.equal(await mode.inputValue(),'combat');
    }
    if(route==='members/assessment')assert.ok(await page.locator('[data-select=assessmentFilter] option[data-choice-tone]').count()>0);
    if(route==='wars/history'){
      const trigger=page.locator('.ms-trigger');await trigger.click();
      const list=page.locator('.choice-popup[aria-multiselectable=true]');await list.waitFor();
      assert.ok(await list.locator('.choice-tone-badge').count()>0);
      const item=list.locator('.choice-row').first();await item.click();
      assert.equal(await page.locator('.ms-chip').count(),1);
      await trigger.press('Escape');assert.equal(await list.isVisible(),false);
    }
    if(route.startsWith('cwl/rounds')){
      const choice=page.locator('[data-cwl-open-choice]:visible').first();
      if(await choice.count()){
       await choice.click();const modal=page.locator('.cwl-choice-dialog[open]');await modal.waitFor();
       assert.ok(await modal.locator('.choice-tone-dot').count()>0);
       const fits=await modal.evaluate(e=>{const r=e.getBoundingClientRect();return r.left>=0&&r.right<=innerWidth&&e.scrollWidth<=e.clientWidth+1;});
       assert.ok(fits);await page.keyboard.press('Escape');
      }
    }
    if(width===390)await page.screenshot({path:'ui-artifacts/'+uiLanguage+'-'+browserType.name()+'-filters-'+role+'-'+route.replaceAll('/','-')+'.png'});
    console.log('filters OK',uiLanguage,role,width,route);
   }
  }
  await context.close();
 }
 assert.deepEqual(errors,[],'filter browser errors');
}
// KPI family check: only relevant views and the chart overflow constraint.
async function checkKpis(){
 for(const role of ['admin','member']){
  const context=await browser.newContext({ignoreHTTPSErrors:true});
  await context.addInitScript(lang=>localStorage.setItem('cocstats:language',lang),uiLanguage);
  const headers={Origin:base,'X-Requested-With':'fetch'},demo=await (await context.request.get(base+'/api/auth/me')).json(),shared=role==='admin';
  const response=await context.request.post(base+'/api/auth/'+(shared?'login':'member-login'),{headers,data:shared?{password:'admin'}:{playerToken:'KOW-Preview-Member',village:{...demo.demoVillage,timestamp:Math.floor(Date.now()/1000)}}});
  assert.equal(response.status(),200);
  const {user}=await response.json(),clan=await (await context.request.get(base+'/api/clan')).json();
  const season=(await (await context.request.get(base+'/api/cwl')).json())[0].season;
  const page=await context.newPage();page.on('pageerror',e=>errors.push(role+': '+e.message));
  const tag=(shared?clan.memberList[0].tag:user.tag).slice(1);
  const routes=process.env.UI_SCOPE==='summary-frame'?(shared?['members','members/matrix','members/assessment','members/composition','members/donations','members/rules','members/value','members/'+tag,'games/history']:['members','members/'+tag,'games/history']):process.env.UI_SCOPE==='event-header'?['raids','games']:process.env.UI_SCOPE==='benchmark'?['']:process.env.UI_SCOPE==='rewards'?(shared?['','games','members','members/assessment','members/matrix']:['','games']):shared?['','members','members/matrix','members/assessment','members/composition','members/donations','members/'+tag,'wars/history','cwl','cwl/rounds/'+season+'/5','cwl/history','cwl/forecast/'+season,'raids/players','games/players']:['','members/'+tag,'cwl','raids/players','games/players'];
  const eventHeaderSizes=new Map();
  for(const width of process.env.UI_SCOPE==='summary-frame'?[1440,390]:[1440,390,320]){
   await page.setViewportSize({width,height:900});
   for(const route of routes){
    await page.goto(base+'/?kpi-audit='+width+'#/'+route);
    await page.locator('main h1').first().waitFor({timeout:20000});
    await page.waitForFunction(()=>!document.querySelector('main .page-title')?.textContent?.match(/Laden|Loading/));
    if(route==='raids/players')await page.locator('[data-seg=raidMode] [data-value=history]').click();
    if(route==='games/players'||route==='raids/players')await page.locator('.event-player-summary').waitFor();
    if(route.startsWith('members/')&&route.endsWith(tag))await page.locator('#profileDashboardKpis .kpi-value').first().waitFor();
    if(route==='members/assessment')await page.locator('.assessment-tile').first().waitFor();
    if(route==='members/assessment'&&shared){
      const player=page.locator('.assessment-player').first();
      await player.waitFor();
      const editor=player.locator('.rule-violation-editor');
      assert.equal(await editor.count(),1);
      assert.equal(await editor.isVisible(),false);
      await player.locator('summary').click();
      await editor.waitFor({state:'visible'});
      assert.equal(await page.locator('[data-violation-management]').count(),await page.locator('.assessment-player').count());
      assert.ok(await player.evaluate(e=>e.scrollWidth<=e.clientWidth+3&&e.getBoundingClientRect().right<=innerWidth+1),'expanded assessment player overflow '+width);
      await player.locator('summary').click();
      assert.equal(await editor.isVisible(),false);
    }
    if(process.env.UI_SCOPE==='summary-frame'){
      const frame=page.locator('.summary-frame:visible').first();
      await frame.waitFor({timeout:20000});
      const verify=async(selector,ids)=>{
       const root=page.locator(selector).first();
       await root.waitFor();
       const bad=await root.evaluate((el,ids)=>{
        const rect=el.getBoundingClientRect(),out=[];
        if(rect.right>innerWidth+1||el.scrollWidth>el.clientWidth+3)out.push('frame overflow');
        for(const selector of ids)if(!el.querySelector(selector))out.push('missing '+selector);
        for(const tile of el.querySelectorAll('.kpi'))if(tile.getClientRects().length&&tile.scrollWidth>tile.clientWidth+3)out.push(tile.textContent);
        return out;
       },ids);
       assert.deepEqual(bad,[],'summary frame '+role+' '+route+' '+width);
      };
      if(route==='members/'+tag){
        for(const [tab,ids] of [['overview',['#profileDashboardKpis','#pd-overview-stars']],['combat',['#pd-combat-kpis','#pd-stars','#pd-match']],['activity',['#pd-activity-kpis','#pd-reliability','#pd-games']]]){
          await page.locator('[data-profile-tab="'+tab+'"]').click();
          await verify('.profile-summary-frame[data-profile-section="'+tab+'"]',ids);
        }
        await page.locator('[data-profile-tab="history"]').click();
        await page.locator('#playerLeagueHistory:visible').waitFor();
        if(shared){await page.locator('[data-profile-tab="management"]').click();await page.locator('#playerManagementAssessment:visible').waitFor();await page.locator('#playerManagementAssessment .rule-violation-editor').waitFor({state:'visible'});}
        await page.locator('[data-profile-tab="overview"]').click();
      }else{
       const ids=({'members':['#memberGrid','#memberSummary'],'members/matrix':['.matrix-kpis','.matrix-quadrants'],'members/assessment':['.assessment-kpis','.summary-frame-detail .assessment-kpis'],'members/composition':['#rosterTopKpis','#rosterPlots','#rosterQuality'],'members/donations':['#donationKpis','#donationTrend'],'members/rules':['.summary-frame-kpis','#activityRuleForm'],'members/value':['.summary-frame-kpis','#valueForm'],'games/history':['.summary-frame-kpis','[data-cg-chart]']})[route]||[];
       await verify('.summary-frame:visible',ids);
      }
      if(width>=1000&&(route==='members'||route==='members/'+tag)){
        const right=await page.locator('.section-filters:visible').first().evaluate(e=>({justify:getComputedStyle(e).justifyContent,end:e.getBoundingClientRect().right,last:e.lastElementChild.getBoundingClientRect().right}));
        assert.ok(['flex-end','flow-end'].includes(right.justify));assert.ok(Math.abs(right.end-right.last)<3,'right aligned filters');
      }
      if(width===390)await page.screenshot({path:'ui-artifacts/'+uiLanguage+'-summary-'+role+'-'+route.replaceAll('/','-')+'.png'});
      console.log('summary frame OK',uiLanguage,role,width,route);
      continue;
    }
    if(process.env.UI_SCOPE==='event-header'){
      await page.locator('.raid-week-overview > .raid-week-kpis > .kpi').first().waitFor();
      const result=await page.locator('.raid-week-overview').evaluate(el=>{
        const style=e=>getComputedStyle(e),r=e=>e.getBoundingClientRect(),header=el.querySelector(':scope>.raid-week-heading'),metrics=el.querySelector(':scope>.raid-week-kpis'),detail=el.querySelector(':scope>.raid-week-participation');
        const bad=[el,header,metrics,detail,...metrics.children,...detail.querySelectorAll('.kpi')].filter(e=>e.scrollWidth>e.clientWidth+3||r(e).right>innerWidth+1).map(e=>e.textContent);
        const m=style(metrics),d=style(detail),h=style(header),c=style(el);
        const tiles=[...metrics.children],rewardTiles=[...detail.querySelectorAll('.dashboard-games-tiers>.kpi')];
        return {bad,count:tiles.length,header:[c.paddingTop,c.paddingLeft,h.gap,m.gap,m.marginTop,m.marginBottom,d.paddingTop,d.borderTopWidth,style(tiles[0]).backgroundColor,style(tiles[0]).borderRadius],rewardCount:rewardTiles.length,rewardRows:new Set(rewardTiles.map(x=>r(x).top)).size,settings:!!detail.querySelector('[data-game-tiers]'),section:el.classList.contains('cg-event-overview')};
      });
      assert.deepEqual(result.bad,[],'event header overflow '+role+' '+route+' '+width);
      assert.equal(result.count,4);
      if(route==='raids')eventHeaderSizes.set(width,result.header);
      else {
        assert.deepEqual(result.header,eventHeaderSizes.get(width),'shared event spacing');
        assert.ok(result.section&&result.rewardCount>0);
        assert.equal(result.settings,shared,'preserved reward settings permissions');
        if(width>=760&&result.rewardCount<=6)assert.equal(result.rewardRows,1,'reward thresholds in one desktop row');
      }
      if(width===1440||width===390)await page.locator('.raid-week-overview').screenshot({path:'ui-artifacts/'+uiLanguage+'-event-header-'+role+'-'+route+'-'+width+'.png'});
      console.log('event header OK',uiLanguage,role,width,route);
      continue;
    }
    if(process.env.UI_SCOPE==='benchmark'){
      await page.locator('.dashboard-league-card .benchmark-bar-row[data-median="true"]').waitFor();
      await page.locator('#clanBenchmark .benchmark-bar-row.current').first().waitFor();
      const result=await page.evaluate(()=>{
        const benchmark=document.querySelector('#clanBenchmark'),distribution=document.querySelector('.dashboard-league-card');
        const properties=row=>{
          const track=getComputedStyle(row.querySelector('.benchmark-bar-track')),label=getComputedStyle(row.querySelector('.benchmark-bar-label')),value=getComputedStyle(row.querySelector('strong')),icon=getComputedStyle(row.querySelector('.benchmark-bar-label img'));
          return [track.height,track.borderRadius,label.fontSize,value.fontSize,icon.width,icon.height];
        };
        const ref=benchmark.querySelector('.benchmark-bar-row.current'),median=distribution.querySelector('[data-median="true"]'),rank=distribution.querySelector('[data-league-rank] .benchmark-bar-label img').closest('.benchmark-bar-row');
        const bad=[...benchmark.querySelectorAll('.benchmark-insight'),...distribution.querySelectorAll('.benchmark-bar-row')].filter(el=>el.scrollWidth>el.clientWidth+2||el.getBoundingClientRect().right>innerWidth+1).map(el=>el.textContent);
        for(const insight of benchmark.querySelectorAll('.benchmark-insight')){
          const a=insight.querySelector('.badge').getBoundingClientRect(),b=insight.querySelector('strong').getBoundingClientRect();
          if(b.left<a.right||a.bottom<b.top||b.bottom<a.top)bad.push(insight.textContent);
        }
        return {bad,benchmark:properties(ref),distribution:properties(rank),median:getComputedStyle(median.querySelector('.benchmark-bar-track i')).backgroundColor};
      });
      assert.deepEqual(result.bad,[],'benchmark chart alignment '+role+' '+width);
      assert.deepEqual(result.distribution,result.benchmark,'shared chart geometry');
      assert.equal(result.median,'rgb(197, 166, 91)','median uses benchmark gold');
      if(width===390||width===1440)await page.locator('.dashboard-league-card').screenshot({path:'ui-artifacts/'+uiLanguage+'-league-'+role+'-'+width+'.png'});
      console.log('benchmark OK',uiLanguage,role,width);
      continue;
    }
    if(process.env.UI_SCOPE==='rewards'&&['','games'].includes(route)){
      await page.locator('.dashboard-games-tiers .kpi').first().waitFor();
      const tiers=await page.locator('.dashboard-games-tiers').evaluate(el=>{
        const cards=[...el.querySelectorAll('.kpi')],normal=document.createElement('div');
        normal.className='kpi';el.append(normal);const s=getComputedStyle(normal);
        const base={bg:s.backgroundColor,shadow:s.boxShadow,width:s.borderTopWidth,radius:s.borderRadius,border:s.borderTopColor};normal.remove();
        const green=getComputedStyle(document.documentElement).getPropertyValue('--good').trim();
        const swatch=document.createElement('div');swatch.style.color=green;el.append(swatch);const good=getComputedStyle(swatch).color;swatch.remove();
        return {base,good,standard:el.dataset.standardRow==='true',rows:cards.map(c=>{const s=getComputedStyle(c),r=c.getBoundingClientRect();return {top:r.top,left:r.left,right:r.right,reached:c.classList.contains('reached'),bg:s.backgroundColor,shadow:s.boxShadow,radius:s.borderRadius,borders:[s.borderTopColor,s.borderRightColor,s.borderBottomColor,s.borderLeftColor],widths:[s.borderTopWidth,s.borderRightWidth,s.borderBottomWidth,s.borderLeftWidth],fits:c.scrollWidth<=c.clientWidth+2&&r.right<=innerWidth+1};})};
      });
      assert.ok(tiers.rows.length>0);
      if(width>=760&&tiers.standard)assert.equal(new Set(tiers.rows.map(r=>r.top)).size,1,'desktop reward tiers remain on one row');
      for(const row of tiers.rows){
        assert.equal(row.bg,tiers.base.bg);assert.equal(row.shadow,tiers.base.shadow);assert.equal(row.radius,tiers.base.radius);
        assert.ok(row.widths.every(w=>w===tiers.base.width));
        assert.ok(row.borders.every(c=>c===(row.reached?tiers.good:tiers.base.border)));
        assert.ok(row.fits);
      }
    }
    if(process.env.UI_SCOPE==='rewards'){
      if(route==='members')await page.locator('.member-status-summary .kpi').first().waitFor();
      const defects=await page.evaluate(()=>{
        const failures=[];
        for(const el of document.querySelectorAll('main :is(.kpi.member-status-button,.member-kpi-card,.assessment-player,.dashboard-action-row,.dashboard-recent-results .overview-result,.dashboard-detail-matchup,.dashboard-departed-player,.activity-status-cell,.dashboard-status-tile,.matrix-cell)')){
          if(!el.getClientRects().length)continue;
          const s=getComputedStyle(el),colors=[s.borderTopColor,s.borderRightColor,s.borderBottomColor,s.borderLeftColor],widths=[s.borderTopWidth,s.borderRightWidth,s.borderBottomWidth,s.borderLeftWidth];
          if(el.matches('.war-personal-surface [data-personal-matchup].dashboard-detail-matchup')){
            if(widths.some(w=>w!=='0px')||s.backgroundColor==='rgba(0, 0, 0, 0)'||s.boxShadow!=='none')failures.push({type:'nested personal matchup',widths,background:s.backgroundColor});
            continue;
          }
          if(el.closest('[data-war-planner-player]')&&el.matches('.dashboard-detail-matchup')){if(widths.join(',')!=='1px,0px,0px,0px'||s.backgroundColor!=='rgba(0, 0, 0, 0)')failures.push({type:'nested attack frame',widths,background:s.backgroundColor});continue;}
          if(new Set(colors).size!==1||new Set(widths).size!==1||widths[0]!=='1px'||s.boxShadow.includes('inset'))failures.push({type:'partial-frame',className:el.className,colors,widths,shadow:s.boxShadow});
        }
        for(const group of document.querySelectorAll('main :is(.dashboard-games-tiers,.kpis)')){
          if(!group.getClientRects().length||getComputedStyle(group).display!=='flex')continue;
          const bounds=group.getBoundingClientRect(),rows=new Map();
          for(const child of group.children){
            if(!child.getClientRects().length)continue;
            const r=child.getBoundingClientRect(),key=Math.round(r.top),row=rows.get(key)||[];
            row.push(r);rows.set(key,row);
          }
          for(const row of rows.values())if(Math.abs(Math.min(...row.map(r=>r.left))-bounds.left)>2||Math.abs(Math.max(...row.map(r=>r.right))-bounds.right)>2)failures.push({type:'incomplete-row',className:group.className,count:row.length});
        }
        return failures;
      });
      assert.deepEqual(defects,[],'full card borders and complete KPI rows '+role+' '+route+' '+width);
    }
    const result=await page.evaluate(()=>{
      const visible=e=>e.getClientRects().length&&getComputedStyle(e).visibility!=='hidden';
      const bad=[];
      for(const el of document.querySelectorAll('main :is(.kpi,.compact-kpi,.dashboard-comparison-pair>div)')){
       if(!visible(el))continue;
       const label=el.querySelector(':scope>.kpi-label'),value=el.querySelector(':scope>.kpi-value');
       if(!label||!value)continue;
       const r=el.getBoundingClientRect(),l=label.getBoundingClientRect(),v=value.getBoundingClientRect();
       if(el.scrollWidth>el.clientWidth+3||r.right>innerWidth+1||r.left<-1||l.bottom>v.top+1||v.right>r.right+1||l.right>r.right+1)bad.push({type:'metric',label:label.textContent,width:r.width,scroll:el.scrollWidth,client:el.clientWidth,value:value.textContent});
      }
      for(const el of document.querySelectorAll('main :is(.chart-box,.cwl-progression-frame,.cwl-history-chart-scroll,.cw-trend-plot,.league-distribution-bars)')){
       if(!visible(el))continue;
       const r=el.getBoundingClientRect(),style=getComputedStyle(el);
       if(el.scrollWidth>el.clientWidth+3||r.right>innerWidth+1||['auto','scroll'].includes(style.overflowX))bad.push({type:'chart',className:el.className,width:r.width,scroll:el.scrollWidth,client:el.clientWidth,overflow:style.overflowX});
      }
      return {bad};
    });
    assert.deepEqual(result.bad,[],'KPI and chart geometry '+role+' '+route+' '+width);
    if(width===390)await page.screenshot({path:'ui-artifacts/'+uiLanguage+'-'+browserType.name()+'-kpi-'+role+'-'+(route||'dashboard').replaceAll('/','-')+'.png'});
    console.log('kpis OK',uiLanguage,role,width,route);
   }
  }
  await context.close();
 }
 assert.deepEqual(errors,[],'KPI browser errors');
}
// Verify the shared war family, not the unrelated feature pages.
async function checkWarCards(){
 const geometries=async(page)=>{
  const defects=await page.evaluate(()=>{
   const bad=[];
   for(const el of document.querySelectorAll('main :is(.dashboard-detail-matchup,.dashboard-compact-matchup,.war-comparison-kpis,.dashboard-unified-war)')){
    if(!el.getClientRects().length)continue;
    const r=el.getBoundingClientRect(),s=getComputedStyle(el);
    if(r.right>innerWidth+2||r.left<-2||el.scrollWidth>el.clientWidth+3)bad.push({type:'overflow',className:el.className,text:el.textContent.slice(0,130),width:r.width,scroll:el.scrollWidth,client:el.clientWidth});
    if(el.matches('.dashboard-detail-matchup')){
     if(!el.closest('[data-war-planner-player]')&&new Set([s.borderTopColor,s.borderBottomColor,s.borderLeftColor,s.borderRightColor]).size!==1)bad.push({type:'partial border',text:el.textContent.slice(0,100)});
     const [own,center,enemy]=el.children;
     const a=own.getBoundingClientRect(),b=center.getBoundingClientRect(),c=enemy.getBoundingClientRect();
     if(Math.abs(a.width-c.width)>1||a.right>b.left+1||b.right>c.left+1||getComputedStyle(enemy).textAlign!=='right'&&getComputedStyle(enemy).textAlign!=='end')bad.push({type:'alignment',text:el.textContent.slice(0,130),widths:[a.width,b.width,c.width]});
    }
   }
   return bad;
  });
  assert.deepEqual(defects,[],'shared war geometry');
 };
 const comparison=async(box,page)=>{
  const details=box.locator('details.dashboard-war-details').first();
  await details.waitFor({timeout:20000});
  if(!await details.evaluate(d=>d.open))await details.locator(':scope > summary').click();
  const panel=box.locator('[data-cwl-comparison]').first();
  await panel.waitFor({timeout:20000});
  await panel.locator('[data-cwl-mode="roster"]').click();
  await panel.locator('[data-cwl-mode-panel="roster"] .dashboard-detail-matchup').first().waitFor();
  await geometries(page);
  await panel.locator('[data-cwl-mode="attack"]').click();
  assert.equal(await panel.locator('[data-cwl-mode-panel="roster"]').isVisible(),false);
  await geometries(page);
  if(await details.count())await details.locator(':scope > summary').click();
 };
 for(const scenario of process.env.UI_SCOPE==='cwl-roster'?['cwl']:['cwl','regular']){
  env.PREVIEW_SCENARIO=scenario;
  for(const role of ['admin','member']){
   const context=await browser.newContext({ignoreHTTPSErrors:true});
   await context.addInitScript(lang=>localStorage.setItem('cocstats:language',lang),uiLanguage);
   const headers={Origin:base,'X-Requested-With':'fetch'},demo=await (await context.request.get(base+'/api/auth/me')).json(),shared=role==='admin';
   const response=await context.request.post(base+'/api/auth/'+(shared?'login':'member-login'),{headers,data:shared?{password:'admin'}:{playerToken:'KOW-Preview-Member',village:{...demo.demoVillage,timestamp:Math.floor(Date.now()/1000)}}});
   assert.equal(response.status(),200);
   const season=(await (await context.request.get(base+'/api/cwl')).json())[0].season;
   const page=await context.newPage();page.on('pageerror',e=>errors.push(scenario+' '+role+': '+e.message));
   for(const width of process.env.UI_SCOPE==='cwl-roster'?[1440]:[1440,390,320]){
    await page.setViewportSize({width,height:900});
    await page.goto(base+'/?war-audit='+width+'#/');
    await page.locator('.dashboard-unified-war:visible').first().waitFor();
    if(process.env.UI_SCOPE==='cwl-roster'){
     for(const round of [1,2,3,4,5,6,7]){
      await page.locator('[data-dashboard-round="'+round+'"]').click();
      const roster=page.locator('.dashboard-round-panel.is-active .dashboard-opponent-roster');
      await roster.locator('.th-summary-level').first().waitFor({timeout:20000});
      const values=await roster.locator('.th-summary-level strong').allTextContents();
      assert.equal(values.reduce((sum,value)=>sum+parseInt(value,10),0),15,'opponent TH distribution round '+round);
      assert.doesNotMatch(await roster.innerText(),/Kein (?:Roster|Kader) verfügbar|No roster available/);
      const comparison=page.locator('.dashboard-round-panel.is-active .dashboard-war-comparison .dashboard-war-metric').first();
      assert.ok((await comparison.locator('strong').last().innerText())!=='—','opponent average TH round '+round);
     }
     console.log('CWL opponent roster OK',uiLanguage,role);
     continue;
    }
    if(scenario==='cwl'){
     for(const round of [1,3,4,5]){
      await page.locator('[data-dashboard-round="'+round+'"]').click();
      await comparison(page.locator('.dashboard-round-panel.is-active'),page);
     }
     await page.goto(base+'/#/cwl/'+season);
     await page.locator('[data-overview-round="3"]').waitFor();
     // Measure the actual hero, not just round navigation buttons.
     if(shared){
      const samples=[];
      for(const round of [1,3,4,5,6,7]){
       await page.locator('[data-overview-round="'+round+'"]').click();
       const hero=page.locator('#cwlSelectedRound .dashboard-unified-war');
       await hero.waitFor({state:'visible'});
       const geometry=await page.waitForFunction(()=>{const e=document.querySelector('#cwlSelectedRound .dashboard-unified-war');if(!e)return false;const b=e.getBoundingClientRect();if(!b.height)return false;const parts=['.war-hero-top','.scoreboard','.prob-bar','.dashboard-war-usage','.dashboard-war-comparison'].map(sel=>e.querySelector(sel)?.getBoundingClientRect());if(parts.some(r=>!r?.height))return false;return parts.map(r=>[Math.round(r.top-b.top),Math.round(r.height)]).concat([[0,Math.round(b.height)]]);});
       samples.push(await geometry.jsonValue());
      }
      for(const x of samples) assert.deepEqual(x,samples[0],'same scoreboard geometry for all release and phase statuses');
     }
     await page.locator('[data-overview-round="3"]').click();
     await comparison(page.locator(shared?'#cwlSelectedRound':'#memberCwlLineup'),page);
     if(shared){
      await page.goto(base+'/#/cwl/rounds/'+season+'/3');
      await page.locator('[data-focus-round="3"]').waitFor();
      await page.locator('.war-shared-planner-grid .dashboard-detail-matchup:visible').first().waitFor();
      await geometries(page);
      await assertPlannerCards(page,1);
      if(width!==320){
       const card=page.locator('[data-war-planner-player]:visible').first();
       await card.screenshot({path:'ui-artifacts/'+uiLanguage+'-'+scenario+'-'+width+'-player.png'});
      }
     }
    }else{
     await comparison(page.locator('main'),page);
     await page.goto(base+'/#/wars');
     await page.locator('.dashboard-unified-war:visible').first().waitFor();
     await page.locator('[data-seg="side"] [data-value="matchup"]').click();
     await page.locator('.dashboard-detail-matchup:visible').first().waitFor();
     await geometries(page);
     if(shared){
      await page.goto(base+'/#/wars/plan');
      await page.locator('.member-plan-row .dashboard-detail-matchup:visible').first().waitFor();
      await geometries(page);
      await assertPlannerCards(page,2);
      if(width!==320){
       const card=page.locator('[data-war-planner-player]:visible').first();
       await card.screenshot({path:'ui-artifacts/'+uiLanguage+'-'+scenario+'-'+width+'-player.png'});
      }
     }
    }
    if(width===390)await page.screenshot({path:'ui-artifacts/'+uiLanguage+'-'+scenario+'-'+role+'-war-cards.png'});
    console.log('war cards OK',uiLanguage,scenario,role,width);
   }
   await context.close();
  }
 }
 assert.deepEqual(errors,[],'war card browser errors');
}
// Narrow integration check for the CWL planner follow-up: reproduce a partial
// saved season, publish all three unknown rounds, and exercise real dialogs.
async function checkCwlPlannerFollowup(){
 const context=await browser.newContext({ignoreHTTPSErrors:true,viewport:{width:1440,height:900}});
 await context.addInitScript(lang=>localStorage.setItem('cocstats:language',lang),uiLanguage);
 const headers={Origin:base,'X-Requested-With':'fetch'};
 await context.request.get(base+'/api/auth/me');
 assert.equal((await context.request.post(base+'/api/auth/login',{headers,data:{password:'admin'}})).status(),200);
 const league=(await (await context.request.get(base+'/api/cwl')).json()).find(s=>s.state!=='ended');
 assert.ok(league);
 const wars=await (await context.request.get(base+'/api/wars')).json();
 const teamSize=wars.find(w=>w.kind==='cwl'&&w.season===league.season).teamSize,selected=league.group.clans.find(c=>c.tag===env.CLAN_TAG).members.map(p=>p.tag);
 const url=base+'/api/cwl-plans/'+encodeURIComponent(league.season);
 const initial=await (await context.request.get(url)).json();
 const saved=await context.request.put(url,{headers,data:{expectedRevision:initial.revision,teamSize,selected,minRounds:3,unavailable:{},lineups:{4:selected.slice(0,teamSize)},lineupLocks:{},tactics:{}}});
 assert.equal(saved.status(),200,await saved.text());
 // Real hosted preview has a long accumulated publication history. The old
 // client echoed that history into every PUT and exceeded the 16 KiB limit.
 const oldDoc=await (await context.request.get(url)).json();
 const history=Array.from({length:45},(_,i)=>({at:new Date(i*60000).toISOString(),lineups:Object.fromEntries([4,5,6,7].map(r=>[r,selected.slice(0,teamSize)])),tactics:{},penalty:'loss'}));
 oldDoc.plan.publicationHistory=history;
 assert.ok(Buffer.byteLength(JSON.stringify(oldDoc.plan))>16*1024);
 sqlite.prepare(previewSql('UPDATE cwl_plans SET data=? WHERE season=?')).run(JSON.stringify(oldDoc.plan),league.season.slice(0,7));
 const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));
 await page.goto(base+'/#/cwl/rounds/'+league.season+'/5');
 await page.locator('[data-focus-round="5"]').waitFor();
 await page.locator('[data-focus-round="5"]').click();
 const comparison=page.locator('#cwlRosterComparison');
 assert.equal(await comparison.evaluate(d=>d.open),true);
 const swap=page.locator('[data-cwl-open-choice][data-swap]:visible').first();
 await swap.click();
 const menu=page.locator('dialog[open]');
 assert.ok(await menu.locator('[data-swap-choice]').count()>0);
 await menu.locator('[data-cwl-close-choice]').click();
 const target=page.locator('select[data-cwl-target]:visible').first();
 await target.click();
 const targetPopup=page.locator('.choice-popup:visible');
 await targetPopup.waitFor();
 assert.ok(await targetPopup.locator('[role="option"]').count()>1);
 assert.ok(await targetPopup.locator('.choice-tone-badge').count()>0);
 await page.keyboard.press('Escape');
 for(const round of [5,6,7]){
  await page.locator('[data-focus-round="'+round+'"]').click();
  const lineup=page.locator('#cwlReleaseLineup'),plan=page.locator('#cwlReleaseTactics');
  assert.equal(await lineup.isEnabled(),true,'future lineup enabled R'+round);
  if(round===5||round===6){
   const [response]=await Promise.all([page.waitForResponse(r=>r.url()===url&&r.request().method()==='PUT'),lineup.click()]);
   assert.equal(response.status(),200,await response.text());
   assert.equal(Object.hasOwn(response.request().postDataJSON(),'publicationHistory'),false);
   assert.equal(Object.hasOwn(response.request().postDataJSON(),'published'),false);
   await page.waitForFunction(()=>document.querySelector('#cwlReleaseLineup')?.disabled&&!document.querySelector('#cwlReleaseTactics')?.disabled);
  }
  assert.equal(await plan.isEnabled(),true,'future tactic enabled R'+round);
  await Promise.all([page.waitForResponse(r=>r.url()===url&&r.request().method()==='PUT'&&r.status()===200),plan.click()]);
  await page.waitForFunction(({round,label})=>document.querySelector('[data-focus-round="'+round+'"] .cwl-round-release-state')?.textContent===label,{round,label:uiLanguage==='en'?'Prov. plan':'Plan vorl.'});
  const stored=await (await context.request.get(url)).json();
  assert.equal(stored.plan.published.lineups[round].length,teamSize);
  assert.equal(stored.plan.published.tactics[round].confirmed,false);
  assert.ok(stored.plan.publicationHistory.length>=history.length);
  const publicPlan=await (await context.request.get(base+'/api/cwl-published/'+league.season)).json();
  assert.deepEqual(publicPlan.published.lineups[round],stored.plan.published.lineups[round]);
  assert.deepEqual(publicPlan.published.tactics[round],stored.plan.published.tactics[round]);
 }
 for(const width of [1440,390,320]){
  await page.setViewportSize({width,height:900});
  const geometry=await comparison.evaluate(d=>{const {left,right}=d.getBoundingClientRect();return {left,right,width:innerWidth,scroll:d.scrollWidth,client:d.clientWidth};});
  assert.ok(geometry.left>=-1&&geometry.right<=geometry.width+1&&geometry.scroll<=geometry.client+2,JSON.stringify(geometry));
 }
 await comparison.locator('summary').click();
 await page.locator('[data-focus-round="6"]').click();
 assert.equal(await comparison.evaluate(d=>d.open),false);
 // The same release operation also works in the current preparation round.
 await page.locator('[data-focus-round="4"]').click();
 await page.waitForFunction(()=>!document.querySelector('#cwlReleaseTactics')?.disabled);
 await Promise.all([page.waitForResponse(r=>r.url()===url&&r.request().method()==='PUT'&&r.status()===200),page.locator('#cwlReleaseTactics').click()]);
 const prepared=await (await context.request.get(url)).json();
 assert.equal(prepared.plan.published.lineups[4].length,teamSize);
 // Verify the actual consumer, not just successful PUT/GET.
 await page.goto(base+'/#/cwl/'+league.season);
 for(const round of [4,6,7]){
  await page.locator('[data-overview-round="'+round+'"]').click();
  await page.locator('#cwlSelectedRound [data-cwl-comparison]').waitFor({state:'attached'});
  const summary=await page.locator('#cwlSelectedRound > p.note').first().innerText();
  assert.match(summary,uiLanguage==='en'?/released|confirmed/i:/freigegeben|bestätigt/i);
  const actualPlan=await (await context.request.get(url)).json();
  const expected=actualPlan.plan.published.lineups[round];
  const links=await page.locator('#cwlSelectedRound [data-cwl-mode-panel="attack"] a.player-link').evaluateAll(els=>els.map(e=>decodeURIComponent(e.getAttribute('href').split('/').at(-1))));
  assert.equal(links.length,teamSize);
  assert.deepEqual(new Set(links),new Set(expected.map(t=>t.replace(/^#/,''))));
 }
 // Switch to regular-war demo; real CW selects retain the two-slot model.
 env.PREVIEW_SCENARIO='regular';
 await page.setViewportSize({width:1440,height:900});
 await page.goto(base+'/?planner-check=regular#/wars/plan');
 const targetSelect=page.locator('select[data-slot-target]:visible').first();
 await targetSelect.waitFor({timeout:20000});
 const tag=await targetSelect.getAttribute('data-slot-target'),index=await targetSelect.getAttribute('data-index');
 const before=await page.locator('select[data-slot-target]').evaluateAll(els=>els.map(e=>[e.dataset.slotTarget,e.dataset.index,e.value]));
 await targetSelect.click();
 const dropdown=page.locator('.choice-popup:visible');
 await dropdown.waitFor();
 assert.ok(await dropdown.locator('.choice-tone-badge').count()>0,'CW grades in shared dropdown');
 const option=dropdown.locator('[role="option"]:not([aria-disabled="true"]):not([aria-selected="true"]):not([data-value=""])').first();
 const value=await option.getAttribute('data-value');
 assert.ok(value);
 await option.click();
 const after=await page.locator('select[data-slot-target]').evaluateAll(els=>els.map(e=>[e.dataset.slotTarget,e.dataset.index,e.value]));
 assert.deepEqual(after,before.map(([t,i,v])=>[t,i,t===tag&&i===index?value:v]),'CW target preview matches actual edit; all other slots unchanged');
 await page.goto(base+'/#/');
 const cards=page.locator('.overview-event-card .card-title');
 await cards.first().waitFor();
 const names=await cards.allTextContents();
 assert.ok(names.includes(uiLanguage==='de'?'Überfälle':'Raids'));
 assert.ok(names.includes(uiLanguage==='de'?'Clanspiele':'Clan Games'));

 assert.deepEqual(errors,[]);
 await context.close();
 console.log('CWL planner follow-up OK',uiLanguage);
}
async function checkProfileRefresh(){
 env.PREVIEW_SCENARIO='regular';
 const context=await browser.newContext({ignoreHTTPSErrors:true,viewport:{width:390,height:900}});
 await context.addInitScript(lang=>localStorage.setItem('cocstats:language',lang),uiLanguage);
 const headers={Origin:base,'X-Requested-With':'fetch'};
 assert.equal((await context.request.post(base+'/api/auth/login',{headers,data:{password:'admin'}})).status(),200);
 const wars=await (await context.request.get(base+'/api/wars')).json();
 const w=wars.find(w=>w.id==='war_demo_preparation');
 const page=await context.newPage();
 page.on('pageerror',e=>errors.push(e.message));
 let n=0;
 // An unavailable live batch must recover from the next successful collection.
 await page.route('**/api/scouting/players?*',route=>route.fulfill({json:{}}));
 await page.route('**/api/status',route=>route.fulfill({json:{dataVersion:'version-'+n}}));
 await page.route('**/api/matchup-profiles',route=>route.fulfill({json:[...w.clan.members,...w.opponent.members.slice(0,n)].map(m=>({tag:m.tag,th:m.townhallLevel??m.townHallLevel,score:85,at:new Date(Date.now()-1000).toISOString()}))}));
 for(const path of ['wars','wars/'+w.id]){
  n=0;
  await page.goto(base+'/?profile-refresh='+encodeURIComponent(path)+'#/'+path);
  const hero=page.locator('[data-war-hero-id="'+w.id+'"]').first();
  const pending=hero.locator('[data-pending-offense]');
  await pending.waitFor({timeout:6000});
  assert.match(await pending.innerText(),/0\//);
  await hero.evaluate(el=>el.dataset.keepEditor='yes');
  for(n of [2,w.teamSize]){
   await page.evaluate(()=>document.dispatchEvent(new Event('visibilitychange')));
   if(n===w.teamSize)await pending.waitFor({state:'detached',timeout:6000});
   else await hero.locator('.war-compare-metric').filter({hasText:'('+n+'/'+w.teamSize+')'}).first().waitFor({timeout:6000});
   assert.equal(await pending.count(),n===w.teamSize?0:1);
   if(path!=='wars')assert.equal(await hero.getAttribute('data-keep-editor'),'yes');
  }
 }
 await context.close();
 assert.deepEqual(errors,[]);
 console.log('Profile refresh OK',uiLanguage);
}

// A real member in an isolated regular-CW preview: compare both notifications
// to the same war rows, then verify an optional dismissal survives reload.
async function checkCwPersonalTasks(){
 env.PREVIEW_SCENARIO='regular';
 const context=await browser.newContext({ignoreHTTPSErrors:true,viewport:{width:1440,height:900}});
 await context.addInitScript(lang=>localStorage.setItem('cocstats:language',lang),uiLanguage);
 const headers={Origin:base,'X-Requested-With':'fetch'},demo=await (await context.request.get(base+'/api/auth/me')).json();
 assert.equal((await context.request.post(base+'/api/auth/member-login',{headers,data:{playerToken:'KOW-Preview-Member',village:{...demo.demoVillage,timestamp:Math.floor(Date.now()/1000)}}})).status(),200);
 const tag=(await (await context.request.get(base+'/api/auth/me')).json()).user.tag;
 const wars=await (await context.request.get(base+'/api/wars')).json(),w=wars.find(w=>w.id==='war_demo_preparation');
 assert.ok(w);
 // The demo member is not guaranteed to be in a regular CW. The isolated
 // test fixture explicitly includes them without modifying any hosted data.
 if(!w.clan.members.some(m=>m.tag===tag)){
  const member=sqlite.prepare(previewSql('SELECT tag,name,town_hall FROM member_daily WHERE tag=? ORDER BY date DESC LIMIT 1')).get(tag);
  const index=w.clan.members.length-1;
  w.clan.members[index]={tag,name:member.name,townhallLevel:member.town_hall,mapPosition:index+1};
  sqlite.prepare(previewSql('UPDATE wars SET data=? WHERE id=?')).run(JSON.stringify(w),w.id);
 }
 const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));
 const slot=target=>({target,locked:!!target,manual:!!target});
 const targets=w.opponent.members.slice(0,2).map(m=>m.tag);
 const baseline=new Map();
 for(const fixed of [2,1,0]){
  const stamp=new Date().toISOString();
  const plan={slots:Object.fromEntries(w.clan.members.map(m=>[m.tag,[slot(m.tag===tag&&fixed>=1?targets[0]:null),slot(m.tag===tag&&fixed>=2?targets[1]:null)]])),rules:{firstAttack:'assigned',secondAttack:fixed===2?'assigned':'free'},updatedAt:stamp};
  sqlite.prepare(previewSql('INSERT OR REPLACE INTO war_plans(war_id,data,updated_at) VALUES(?,?,?)')).run(w.id,JSON.stringify(plan),stamp);
  for(const width of [1440,320]){
   let releaseNotice;const noticeReady=new Promise(resolve=>{releaseNotice=resolve;});
   await page.route('**/api/my-target-changes',async route=>{await noticeReady;await route.fulfill({json:{changes:[{type:'CW',warId:w.id,slot:1,target:targets[0]},{type:'CW',warId:w.id,slot:2,target:null}]}});});
   await page.setViewportSize({width,height:900});await page.goto(base+'/?cw-tasks='+fixed+'-'+width+'#/');
   await page.locator('[data-cw-task-slot="1"]').waitFor({state:'visible',timeout:20000});
   const cards=page.locator('[data-cw-task-slot]');
   assert.equal(await cards.count(),2);
   assert.equal(await cards.locator('[data-cw-dismiss]').count(),2-fixed);
   const geometry=()=>cards.evaluateAll(cs=>cs.map(c=>{const r=c.getBoundingClientRect(),footer=c.querySelector('.dashboard-task-footer').getBoundingClientRect(),btn=c.querySelector('[data-dashboard-task-war]').getBoundingClientRect(),body=c.querySelector('[data-personal-matchup]').getBoundingClientRect();return {height:r.height,footerTop:footer.top-r.top,buttonTop:btn.top-r.top,buttonHeight:btn.height,buttonRight:footer.right-btn.right,bodyTop:body.top-r.top,bodyHeight:body.height,overflow:c.scrollWidth-c.clientWidth};}));
   const before=await geometry();
   assert.deepEqual(before[0],before[1],'equal fixed/free task layout '+width+' '+JSON.stringify(before));
   if(baseline.has(width))assert.deepEqual(before[0],baseline.get(width),'same layout between plan variants');else baseline.set(width,before[0]);
   releaseNotice();
   await cards.locator('[data-member-target-changes] .badge').last().waitFor();
   assert.deepEqual(await geometry(),before,'target-change badges do not resize cards');
   await page.unroute('**/api/my-target-changes');
   const rows=await cards.evaluateAll(cs=>cs.map(c=>({target:c.querySelector('[data-dashboard-enemy]')?.dataset.dashboardEnemy,overflow:c.scrollWidth-c.clientWidth,buttonRight:Math.abs(c.querySelector('.dashboard-task-footer').getBoundingClientRect().right-c.querySelector('[data-dashboard-task-war]').getBoundingClientRect().right)})));
   assert.ok(rows.every(r=>r.target&&r.overflow<=2&&r.buttonRight<=1),JSON.stringify(rows));assert.notEqual(rows[0].target,rows[1].target);
   const details=page.locator('.overview-war-group details.dashboard-war-details').first();
   if(!await details.evaluate(d=>d.open))await details.locator(':scope > summary').click();
   const table=await details.locator('[data-cwl-mode-panel="attack"] [data-own-matchup] [data-war-enemy]').evaluateAll(es=>es.map(e=>e.dataset.warEnemy));
   assert.deepEqual(rows.map(r=>r.target),table);
   const personal=await page.locator('.overview-war-group .dashboard-war-personal [data-dashboard-enemy]').evaluateAll(es=>es.map(e=>e.dataset.dashboardEnemy));
   assert.deepEqual(personal,table);
  }
  if(fixed===0){
   await page.locator('[data-cw-task-slot="1"] [data-cw-dismiss]').click();
   assert.equal(await page.locator('[data-cw-task-slot]').count(),1);
   await page.reload();await page.locator('[data-cw-task-slot="2"]').waitFor();
   assert.equal(await page.locator('[data-cw-task-slot]').count(),1);
   assert.ok(await page.locator('[data-cw-dismiss-note]').isVisible());
   assert.equal(await page.locator('.overview-war-group .dashboard-war-personal [data-personal-matchup]').count(),2);
  }
 }
 // Complete the first slot on an unrelated target, then the second.
 await page.setViewportSize({width:1440,height:900});
 await page.evaluate(tag=>localStorage.removeItem('cocstats:cw-suggestion-dismissals:'+tag),tag);
 await page.goto(base+'/?cw-before-attack=1#/');
 await page.locator('[data-cw-task-slot="1"]').waitFor();
 const secondCard=page.locator('[data-cw-task-slot="2"]');
 await secondCard.waitFor();
 const previousTarget=await secondCard.locator('[data-dashboard-enemy]').getAttribute('data-dashboard-enemy');
 const firstSuggested=await page.locator('[data-cw-task-slot="1"] [data-dashboard-enemy]').getAttribute('data-dashboard-enemy');
 const firstTarget=w.opponent.members.find(m=>m.tag!==previousTarget&&m.tag!==firstSuggested).tag;
 w.state='inWar';w.startTime=new Date(Date.now()-3600000).toISOString().replace(/[-:]/g,'');
 const own=w.clan.members.find(m=>m.tag===tag);
 own.attacks=[{order:1,attackerTag:tag,defenderTag:firstTarget,stars:2,destructionPercentage:90}];w.clan.attacks=1;
 const saveWar=()=>sqlite.prepare(previewSql('UPDATE wars SET state=?,start_time=?,data=? WHERE id=?')).run(w.state,w.startTime,JSON.stringify(w),w.id);
 saveWar();await page.reload();await page.locator('.overview-war-group [data-matchup-done="true"]').first().waitFor();
 assert.equal(await page.locator('[data-cw-task-slot="1"]').count(),0);
 assert.equal(await page.locator('[data-cw-task-slot="2"]').count(),1);
 const personalRows=page.locator('.overview-war-group .dashboard-war-personal [data-personal-matchup]');
 assert.equal(await personalRows.count(),2);
 assert.equal(await personalRows.locator('[data-dashboard-enemy]').first().getAttribute('data-dashboard-enemy'),firstTarget);
 const secondTarget=await page.locator('[data-cw-task-slot="2"] [data-dashboard-enemy]').getAttribute('data-dashboard-enemy');
 assert.notEqual(secondTarget,firstTarget);
 own.attacks.push({order:2,attackerTag:tag,defenderTag:secondTarget,stars:3,destructionPercentage:100});w.clan.attacks=2;
 saveWar();await page.reload();await page.locator('.overview-war-group .dashboard-war-personal [data-matchup-done="true"]').last().waitFor();
 assert.equal(await page.locator('[data-cw-task-slot]').count(),0);
 assert.equal(await page.locator('.overview-war-group .dashboard-war-personal [data-matchup-done="true"]').count(),2);
 // The same badge geometry is exercised on real CWL tasks, where no dismiss
 // control is available and the phase may differ between cards.
 env.PREVIEW_SCENARIO='cwl';
 const league=(await (await context.request.get(base+'/api/cwl')).json()).find(s=>s.state!=='ended');
 const group=league.group,registered=group.clans.find(c=>c.tag===env.CLAN_TAG).members;
 const cwlWars=await (await context.request.get(base+'/api/wars')).json();
 const cwlSize=cwlWars.find(w=>w.kind==='cwl'&&w.season===league.season&&w.clan?.tag===env.CLAN_TAG).teamSize;
 assert.ok(registered.some(m=>m.tag===tag));
 const lineup=[tag,...registered.map(m=>m.tag).filter(t=>t!==tag)].slice(0,cwlSize);
 const scheduled=group.schedule?.find(m=>m.round===5&&[m.clanTag,m.opponentTag].includes(env.CLAN_TAG));
 const rival=scheduled?(scheduled.clanTag===env.CLAN_TAG?scheduled.opponentTag:scheduled.clanTag):group.clans.find(c=>c.tag!==env.CLAN_TAG).tag;
 const stamp=new Date().toISOString(),published={teamSize:cwlSize,lineups:{5:lineup},tactics:{5:{opponentTag:rival,strategy:'mirror',confirmed:false,targets:{}}},at:stamp};
 sqlite.prepare(previewSql('INSERT OR REPLACE INTO cwl_plans(season,data,revision,updated_at) VALUES(?,?,?,?)')).run(league.season.slice(0,7),JSON.stringify({published}),1,stamp);
 for(const width of [1440,320]){
  let release;const notice=new Promise(resolve=>{release=resolve;});
  await page.route('**/api/my-target-changes',async route=>{await route.fulfill({json:{changes:await notice}});});
  await page.setViewportSize({width,height:900});await page.goto(base+'/?cwl-task-geometry='+width+'#/');
  const cards=page.locator('.dashboard-personal-task.is-war-task:not([data-cw-task-slot])');
  await cards.first().waitFor({timeout:20000});
  const scopes=await cards.locator('[data-member-target-changes]').evaluateAll(es=>es.map(e=>e.dataset.memberTargetChanges));
  assert.ok(scopes.length);
  const measure=()=>cards.evaluateAll(cs=>cs.map(c=>{const r=c.getBoundingClientRect(),footer=c.querySelector('.dashboard-task-footer').getBoundingClientRect(),btn=c.querySelector('[data-dashboard-task-war]').getBoundingClientRect(),body=c.querySelector('[data-personal-matchup]').getBoundingClientRect();return {height:r.height,footerTop:footer.top-r.top,buttonTop:btn.top-r.top,buttonHeight:btn.height,buttonRight:footer.right-btn.right,bodyTop:body.top-r.top,bodyHeight:body.height,overflow:c.scrollWidth-c.clientWidth};}));
  const before=await measure();
  assert.ok(before.every(g=>JSON.stringify(g)===JSON.stringify(baseline.get(width))),'CW/CWL task geometry '+width+' '+JSON.stringify(before));
  release(scopes.map((scope,i)=>{const [,season,round]=scope.split(':');return {type:'CWL',season,round:Number(round),target:i%2?null:'#DEMO'};}));
  await cards.locator('[data-member-target-changes] .badge').last().waitFor();
  assert.deepEqual(await measure(),before,'CWL badge has no layout effect');
  await page.unroute('**/api/my-target-changes');
 }
 // Real planning-day forecast from a released lineup: task, dashboard
 // matchup, attack table and member CWL page must all show the same figure.
 await page.setViewportSize({width:1440,height:900});await page.goto(base+'/?cwl-future-forecast=1#/');
 const scope='cwl:'+league.season.slice(0,7)+':5';
 const futureTask=page.locator('.dashboard-personal-task').filter({has:page.locator('[data-member-target-changes="'+scope+'"]')});
 await futureTask.waitFor({timeout:20000});
 const metric=futureTask.locator('.dashboard-lineup-center strong').first();
 await metric.waitFor();
 const taskChance=await metric.textContent();assert.match(taskChance,/\d+% 3★/);
 await page.locator('[data-dashboard-round="5"]').click();
 const personal=page.locator('.dashboard-round-personal:visible');
 await personal.locator('.dashboard-lineup-center strong').waitFor();
 assert.equal(await personal.locator('.dashboard-lineup-center strong').textContent(),taskChance);
 assert.equal(await personal.locator('.card-head .badge').textContent(),uiLanguage==='en'?'Provisionally released':'Vorläufig freigegeben');
 const attackTable=page.locator('[data-round-panel="5"] [data-cwl-mode-panel="attack"] [data-own-matchup] .dashboard-lineup-center strong');
 assert.equal(await attackTable.first().textContent(),taskChance);
 await page.goto(base+'/#/cwl/'+league.season);
 await page.locator('[data-overview-round="5"]').click();
 const ownMatch=page.locator('#memberCwlLineup [data-personal-matchup] .dashboard-lineup-center strong');
 await ownMatch.waitFor({timeout:20000});
 assert.equal(await ownMatch.textContent(),taskChance);
 assert.deepEqual(errors,[]);
 await context.close();
 console.log('CW personal task parity OK',uiLanguage);
}
async function checkCwlDetailLinks(){
 for(const role of ['admin','member','guest','member-admin']){
  const context=await browser.newContext({ignoreHTTPSErrors:true,viewport:{width:1440,height:900}});
  await context.addInitScript(lang=>localStorage.setItem('cocstats:language',lang),uiLanguage);
  const headers={Origin:base,'X-Requested-With':'fetch'};
  const demo=await (await context.request.get(base+'/api/auth/me')).json();
  if(role==='member-admin'){const tag=sqlite.prepare(previewSql('SELECT tag FROM member_sessions LIMIT 1')).get()?.tag;if(tag)sqlite.prepare(previewSql('INSERT OR IGNORE INTO player_admins(tag,granted_at) VALUES (?,?)')).run(tag,new Date().toISOString());}
  const shared=role==='admin'||role==='guest';
  const res=await context.request.post(base+'/api/auth/'+(shared?'login':'member-login'),{headers,data:shared?{password:role==='guest'?'gast':'admin'}:{playerToken:'KOW-Preview-Member',village:{...demo.demoVillage,timestamp:Math.floor(Date.now()/1000)}}});
  assert.equal(res.status(),200,role);
  const league=(await (await context.request.get(base+'/api/cwl')).json())[0],season=league.season;
  const wars=await (await context.request.get(base+'/api/wars')).json();
  const war=wars.find(w=>w.kind==='cwl'&&w.season===season&&w.round===3);
  assert.ok(war?.id,role+' recorded war');
  const page=await context.newPage();page.on('pageerror',e=>errors.push(role+': '+e.message));
  await page.goto(base+'/#/cwl/'+season+'/round-3');
  await page.locator('[data-overview-round="3"][aria-pressed="true"]').waitFor();
  await page.locator('#cwlSelectedRound .war-hero').waitFor();
  const stats=page.locator('[data-war-bilateral-stats]');
  await stats.waitFor({state:'attached'});
  assert.equal(await stats.count(),1,role+' one bilateral statistics module');
  assert.equal(await stats.locator('.dashboard-detail-metric').count(),4);
  const link=page.locator('[data-round-details]');
  await link.waitFor();
  assert.equal(await page.locator('.cwl-overview-layout a[href="#/wars/'+encodeURIComponent(war.id)+'"]').count(),1,role+' single detail link');
  await link.click();
  await page.locator('.cw-layout .war-hero').waitFor();
  await page.goBack();
  await page.locator('[data-overview-round="3"][aria-pressed="true"]').waitFor();
  await page.locator('[data-overview-round="7"]').click();
  assert.equal(await link.count(),0,role+' no duplicate planning detail link');
  await page.goto(base+'/#/cwl/'+season+'/round-7');
  await page.locator('[data-overview-round="7"][aria-pressed="true"]').waitFor();
  await page.locator('#cwlSelectedRound .war-hero').waitFor();
  assert.equal(await page.locator('#cwlSelectedRound .war-hero').count(),1);
  assert.equal(await page.locator('#futureRoundForecast,#futureRoundLineup,[data-round-details]').count(),0);
  await context.close();
 }
 assert.deepEqual(errors,[]);
}

async function checkClanCards(){
 const context=await browser.newContext({ignoreHTTPSErrors:true});
 await context.addInitScript(lang=>localStorage.setItem('cocstats:language',lang),uiLanguage);
 await context.request.get(base+'/api/auth/me');
 const response=await context.request.post(base+'/api/auth/login',{headers:{Origin:base,'X-Requested-With':'fetch'},data:{password:'admin'}});
 assert.equal(response.status(),200);
 const season=(await (await context.request.get(base+'/api/cwl')).json())[0].season;
 const raids=await (await context.request.get(base+'/api/raids')).json();
 const raid=raids.find(r=>r.attackLog?.length);
 assert.ok(raid,'fixture contains raid opponents');
 const page=await context.newPage();
 page.on('pageerror',e=>errors.push(e.message));
 for(const width of [1440,390]){
  await page.setViewportSize({width,height:900});
  for(const route of ['','cwl/'+season,'cwl/rounds/'+season+'/3','wars/history','raids/combat/'+encodeURIComponent(raid.startTime)]){
   await page.goto(base+'/?clan-cards='+width+'#/'+route);
   console.log('Clan badges',route||'dashboard',width);
   await page.waitForFunction(()=>[...document.querySelectorAll('main .clan-badge')].some(b=>b.getBoundingClientRect().width>0),{},{timeout:20000}).catch(async error=>{throw new Error(route+' '+width+' '+(await page.locator('main').innerText()).slice(0,500)+' '+errors.join('; '),{cause:error});});
   const issues=await page.evaluate(()=>[...document.querySelectorAll('main .clan-badge')].filter(b=>b.getClientRects().length).flatMap(b=>{
    const r=b.getBoundingClientRect();
    return Math.abs(r.width-r.height)>1||r.width<20||r.width>54?[{cls:b.className,width:r.width,height:r.height}]:[];
   }));
   assert.deepEqual(issues,[],route+' '+width+' badge dimensions');
  }
 }
 await context.close();
 assert.deepEqual(errors,[]);
}

async function checkCompactCards(page,route,role){
 const selector=route==='members'?'.member-grid>.member-card':route==='games'?'.cg-player':'.raid-participant';
 const cards=page.locator(selector);
 await cards.first().waitFor({state:'attached'});
 await cards.first().evaluate(b=>{for(let node=b;node;node=node.parentElement)if(node.tagName==='DETAILS')node.open=true;});
 await cards.first().waitFor({state:'visible'});
 if(route==='raids'){
  assert.equal(await cards.locator('.raid-gold-rate').count(),await cards.count());
 }else{
  assert.equal(await cards.locator('.analysis-toggle').count(),0);
  assert.ok(await cards.evaluateAll(items=>items.every(c=>c.matches('a[href]'))));
 }
 for(const mode of route==='members'?['overall','combat']:['event']){
  if(mode==='combat'){
   await page.locator('[data-select=mode]').click();
   await page.locator('.choice-popup [data-value=combat]').click();
   await page.locator('.member-war-sample').first().waitFor({state:'visible'});
  }
  for(const width of [1440,768,390,320]){
   await page.setViewportSize({width,height:900});
   const issues=await cards.evaluateAll(items=>items.filter(c=>c.clientWidth&&(
     c.scrollWidth>c.clientWidth+2||c.getBoundingClientRect().right>innerWidth+1||
     (c.matches('.member-card')&&parseFloat(getComputedStyle(c).paddingBottom)>20)
   )).map(c=>c.className));
   assert.deepEqual(issues,[],role+' '+route+' '+mode+' '+width);
  }
 }
}

async function checkDetailGrids(page,context,role){
 const routes=[['members','.member-grid'],['games','.raid-participants'],['raids','.raid-participants']];
 if(role==='admin'&&process.env.UI_SCOPE==='analysis-details'){
  const season=(await (await context.request.get(base+'/api/cwl')).json())[0].season;
  const raid=(await (await context.request.get(base+'/api/raids')).json()).find(r=>r.attackLog?.length);
  const clan=await (await context.request.get(base+'/api/clan')).json();
  routes.push(['members/'+clan.memberList[0].tag.slice(1),'.war-clan-grid'],['','.benchmark-combat-summary'],['members/matrix','.matrix-detail-grid'],['raids/combat/'+encodeURIComponent(raid.startTime),'.raid-encounters'],['cwl/rounds/'+season+'/3','.cwl-round-summary']);
 }
 for(const [route,selector] of routes){
  if(process.env.UI_SCOPE==='roster-layout'&&route!=='members')continue;
  console.log('Detail grids',role,route);
  await page.goto(base+'/?details='+role+'#/'+route);
  if(route==='members/matrix')await page.locator('[data-matrix-zone="all"]').click();
  if(selector==='.war-clan-grid')await page.locator('[data-profile-tab=history]').click();
  if(['members','games','raids'].includes(route)){
   await checkCompactCards(page,route,role);
   if(route!=='raids'||!await page.locator(selector+' .analysis-toggle').count())continue;
  }
  if(['.war-clan-grid','.benchmark-combat-summary','.cwl-round-summary'].includes(selector)){
   const root=page.locator(selector).first();
   const evidence=root.locator(selector==='.cwl-round-summary'?'.cwl-usage-evidence':'.analysis-inline').first();
   await evidence.waitFor({state:'attached',timeout:8000});
   await evidence.evaluate(el=>{for(let node=el;node;node=node.parentElement)if(node.tagName==='DETAILS')node.open=true;});
   await evidence.waitFor({state:'visible',timeout:8000});
   assert.equal(await root.locator('.analysis-toggle').count(),0);
   for(const width of [1440,768,390,320]){
    await page.setViewportSize({width,height:900});
    assert.ok(await root.evaluate(grid=>[grid,...grid.querySelectorAll('.analysis-inline,.cw-report-metric,.cwl-usage-evidence,.player-card-stat')].every(e=>e.scrollWidth<=e.clientWidth+2&&e.getBoundingClientRect().right<=innerWidth+2)),route+' '+width);
    if(selector==='.war-clan-grid'){
     await checkCardTracks(page,selector,route+' '+width);
     assert.ok(await root.evaluate(grid=>{
      const rows=new Map();
      for(const card of grid.children){
       const y=card.querySelector('.player-stat-values').offsetTop;
       if(rows.has(card.offsetTop)&&rows.get(card.offsetTop)!==y)return false;
       rows.set(card.offsetTop,y);
      }
      return true;
     }), 'Clan metrics aligned at '+width);
    }
    if(uiLanguage==='de'&&width===390)await root.screenshot({path:'ui-artifacts/'+selector.slice(1)+'-direct.png'});
   }
   continue;
  }
  const button=page.locator(selector+' .analysis-toggle').first();
  await button.waitFor({state:'attached',timeout:8000});
  await button.evaluate(b=>{for(let node=b;node;node=node.parentElement)if(node.tagName==='DETAILS')node.open=true;});
  await button.waitFor({state:"visible"});
  await page.evaluate(()=>document.fonts.ready);
  for(const width of [1440,768,390,320]){
   await page.setViewportSize({width,height:900});
   if(['.matrix-detail-grid','.raid-participants'].includes(selector))await checkCardTracks(page,selector,route+' '+width);
   await checkAnalysisDetails(page,width,route,role,selector);
  }
 }
}

async function checkPlayerCards(){
 for(const role of ['admin','member','member-admin','guest']){
  const context=await browser.newContext({ignoreHTTPSErrors:true,viewport:{width:1440,height:900}});
  await context.addInitScript(lang=>localStorage.setItem('cocstats:language',lang),uiLanguage);
  const headers={Origin:base,'X-Requested-With':'fetch'};
  const demo=await (await context.request.get(base+'/api/auth/me')).json();
  if(role==='member-admin'){const tag=sqlite.prepare(previewSql('SELECT tag FROM member_sessions LIMIT 1')).get()?.tag;if(tag)sqlite.prepare(previewSql('INSERT OR IGNORE INTO player_admins(tag,granted_at) VALUES (?,?)')).run(tag,new Date().toISOString());}
  const shared=role==='admin'||role==='guest';
  const res=await context.request.post(base+'/api/auth/'+(shared?'login':'member-login'),{headers,data:shared?{password:role==='guest'?'gast':'admin'}:{playerToken:'KOW-Preview-Member',village:{...demo.demoVillage,timestamp:Math.floor(Date.now()/1000)}}});
  assert.equal(res.status(),200,role);
  const page=await context.newPage();page.on('pageerror',e=>errors.push(role+': '+e.message));
  if(['analysis-details','compact-cards','roster-layout'].includes(process.env.UI_SCOPE)){
   await checkDetailGrids(page,context,role);
   await context.close();
   continue;
  }
  const routes=[['members','.member-card .player-identity'],['raids','.raid-participant.player-card-stat'],['games','.cg-player.player-card-stat'],...(role==='admin'||role==='member-admin'?[['members/matrix','.matrix-selected-player'],['members/assessment','.assessment-player .player-identity'],['members/donations','.donation-rank-row .player-identity']]:[])];
  for(const width of [1440,320]){
   await page.setViewportSize({width,height:900});
   for(const [route,selector] of routes){
    await page.goto(base+'/?player-card-audit='+width+'#/'+route);
    if(route==='members/matrix')await page.locator('[data-matrix-zone="all"]').click();
    if(route==='members'&&['admin','member-admin'].includes(role)){
     const status=await page.waitForFunction(()=>{const b=[...document.querySelectorAll('.member-status-summary .kpi')];if(b.length!==5||b.some(x=>!x.getClientRects().length))return false;return b.map(x=>({key:x.dataset.status,top:x.getBoundingClientRect().top,left:x.getBoundingClientRect().left,right:x.getBoundingClientRect().right}));});
     const boxes=await status.jsonValue();await status.dispose();
     assert.deepEqual(boxes.map(b=>b.key),['all','active','review','violation','unratedGroup']);
     if(width===1440)assert.equal(new Set(boxes.map(b=>Math.round(b.top))).size,1,'five roster status tiles on one row');
    }
    await page.locator(selector).first().waitFor({state:'attached',timeout:20000});
    // Event lists may be collapsed or replaced by an asynchronous render. Open
    // them and measure the currently visible DOM atomically in a single poll.
    const measurement=await page.waitForFunction(selector=>{
     const cards=[...document.querySelectorAll(selector)];
     for(const card of cards){let details=card.closest('details');while(details){if(card!==details)details.open=true;details=details.parentElement?.closest('details');}}
     const visible=cards.filter(c=>c.getClientRects().length);
     if(!visible.length)return false;
     return visible.map(c=>{
     const identity=c.matches('.player-identity')?c:c.querySelector('.player-identity'),icon=identity.querySelector('.player-identity-icon'),content=identity.querySelector('.player-identity-content'),result=c.querySelector('.player-card-result');
     const rect=e=>{const r=e.getBoundingClientRect();return {left:r.left,right:r.right,width:r.width,height:r.height,top:r.top,bottom:r.bottom}};
     const values=c.querySelector('.player-stat-values'),footer=c.querySelector('.player-stat-footer');
     return {card:rect(c),identity:rect(identity),icon:rect(icon),content:rect(content),result:result?rect(result):null,stat:values?{values:rect(values),footer:rect(footer),items:[...values.children].map(rect)}:null,scroll:c.scrollWidth,client:c.clientWidth,text:c.textContent.slice(0,80)};
     });
    },selector,{timeout:20000});
    const geometry=await measurement.jsonValue();await measurement.dispose();
    assert.ok(geometry.length,role+' '+route+' '+width);
    for(const g of geometry){
     const msg=role+' '+route+' '+width+' '+JSON.stringify(g);
     assert.ok(g.card.left>=-1&&g.card.right<=width+1&&g.scroll<=g.client+2,msg);
     assert.ok(g.icon.width>=25&&Math.abs(g.icon.width-g.icon.height)<1,msg);
     assert.ok(g.content.left>=g.icon.right-1&&g.content.right<=g.identity.right+1,msg);
     if(g.result)assert.ok(g.result.left>=g.identity.right-1&&g.result.right<=g.card.right+1,msg);
     if(g.stat){assert.equal(g.stat.items.length,2,msg);assert.ok(Math.abs(g.stat.items[0].width-g.stat.items[1].width)<1,msg);assert.ok(g.stat.values.top>=g.identity.bottom-1&&g.stat.footer.top>=g.stat.values.bottom-1,msg);}

    }
   }
  }
  if(role==='member'||role==='member-admin'){
   for(const width of [1440,320]){
    await page.setViewportSize({width,height:900});await page.goto(base+'/?task-audit='+width+'#/');
    await page.locator('.dashboard-personal-task.is-war-task').first().waitFor({state:'visible',timeout:20000});
    const tasks=await page.locator('.dashboard-personal-task.is-war-task').evaluateAll(cards=>cards.map(c=>{
     const footer=c.querySelector('.dashboard-task-footer'),button=footer.querySelector('.btn'),phase=c.querySelector('[data-war-phase]');
     return {scope:!!c.querySelector('[data-member-target-changes]'),overflow:c.scrollWidth-c.clientWidth,ack:!!c.querySelector('[data-target-ack]'),legacy:!!c.querySelector('.dashboard-matchup-kpis'),phase:phase?.dataset.warPhase,phaseColor:phase?.className,buttonRight:Math.abs(footer.getBoundingClientRect().right-button.getBoundingClientRect().right),rows:[...c.querySelectorAll('[data-personal-matchup]')].map(r=>({shared:r.matches('.dashboard-detail-matchup'),tracks:r.children.length,overflow:r.scrollWidth-r.clientWidth,forecast:r.querySelector('.dashboard-lineup-center').textContent}))};
    }));
    const tones={future:'gold',preparation:'prep',inWar:'live'};
    assert.ok(tasks.every(t=>t.scope&&!t.ack&&!t.legacy&&t.overflow<=2&&t.buttonRight<=1&&t.phaseColor?.includes(tones[t.phase])&&t.rows.every(r=>r.shared&&r.tracks===3&&r.overflow<=2&&!/Expected stars|Erwartete Sterne/.test(r.forecast))),role+' '+width+' '+JSON.stringify(tasks));
    assert.ok(tasks.some(t=>t.rows.length),role+' personal target present');
    assert.equal(await page.locator('.dashboard-personal-tasks').first().evaluate(e=>getComputedStyle(e).gridTemplateColumns.split(' ').length),1);
    const dash=await page.locator('.dashboard-round-personal:visible [data-personal-matchup]').count();
    if(dash)assert.ok(await page.locator('.dashboard-round-personal:visible [data-personal-matchup]').evaluateAll(rows=>rows.every(r=>r.matches('.dashboard-detail-matchup')&&r.scrollWidth<=r.clientWidth+2)));
    const season=(await (await context.request.get(base+'/api/cwl')).json()).find(s=>s.state!=='ended').season;
    await page.goto(base+'/?task-audit='+width+'#/cwl/'+season);
    await page.locator('[data-overview-round="3"]').click();
    await page.locator('#memberCwlLineup [data-personal-matchup]').first().waitFor({state:'visible',timeout:20000});
    assert.ok(await page.locator('#memberCwlLineup [data-personal-matchup]').evaluateAll(rows=>rows.every(r=>r.matches('.dashboard-detail-matchup')&&r.children.length===3&&r.scrollWidth<=r.clientWidth+2)));
   }
  }
  if(role==='admin'){
   const season=(await (await context.request.get(base+'/api/cwl')).json()).find(s=>s.state!=='ended').season;
   await page.setViewportSize({width:1440,height:900});
   await page.goto(base+'/?task-audit=admin#/');
   await page.locator('.dashboard-season-kpis .kpi').first().waitFor({state:'visible',timeout:20000});
   assert.equal(await page.locator('.dashboard-season-kpis > .kpi').count(),4);
   await page.goto(base+'/?task-audit=admin#/cwl/'+season);
   await page.locator('[data-overview-round="3"]').click();
   await page.locator('.operational-person.player-card-stat').first().waitFor({state:'visible',timeout:20000});
   assert.ok(await page.locator('.operational-person.player-card-stat').evaluateAll(cards=>cards.every(c=>c.querySelector('.player-identity-icon')&&c.querySelector('.player-stat-values').children.length===2&&c.scrollWidth<=c.clientWidth+2)));

   for(const route of ['','members/composition','cwl/rounds/'+season+'/4']){
    await page.setViewportSize({width:1440,height:900});await page.goto(base+'/?roster-audit=1#/'+route);
    if(route.startsWith('cwl/'))await page.locator('#cwlRosterComparison summary').waitFor({state:'visible',timeout:20000});
    const r=await page.waitForFunction(()=>{const d=document.querySelector('#cwlRosterComparison');if(d)d.open=true;const cards=[...document.querySelectorAll('.roster-distribution')].filter(c=>c.getClientRects().length);if(!cards.length)return false;return cards.map(c=>({width:c.clientWidth,scroll:c.scrollWidth,levels:[...c.querySelectorAll('.th-summary-level')].map(e=>({th:Number(e.querySelector('.th-summary-label').textContent.slice(3)),hasShare:!!e.querySelector('.note'),hasMeter:!!e.querySelector('.overview-meter')}))}));});
    const cards=await r.jsonValue();await r.dispose();for(const c of cards){assert.ok(c.scroll<=c.width+2,route);assert.ok(c.levels.every((x,i)=>x.hasShare&&x.hasMeter&&(!i||x.th<=c.levels[i-1].th)),route);}
   }
  }
  await context.close();
 }
 assert.deepEqual(errors,[]);
 console.log('Shared player cards OK',uiLanguage);
}
async function checkCardTracks(page,selector,context){
 const list=page.locator(selector).filter({has:page.locator('.player-card-stat')}).first();
 const issues=await list.evaluate(grid=>{
  const sample=grid.querySelector('.player-card-stat');
  const copy=grid.cloneNode(false);
  copy.removeAttribute('id');
  grid.after(copy);
  try{
   for(let i=0;i<13;i++){
    const card=sample.cloneNode(true);
    const name=card.querySelector('.clan-card-copy .card-title');
    if(name&&i%2)name.textContent='Long Clan Name '.repeat(6);
    copy.append(card);
   }
   const cards=[...copy.children],w=cards[0].offsetWidth;
   const bad=cards.some(c=>Math.abs(c.offsetWidth-w)>1||c.scrollWidth>c.clientWidth+1);
   const coords=cards.map(c=>{
    const badge=c.querySelector('.report-outcome .badge');
    if(!badge)return null;
    const r=badge.getBoundingClientRect(),b=c.getBoundingClientRect();
    return [Math.round(r.top-b.top),Math.round(b.right-r.right)];
   }).filter(Boolean);
   copy.replaceChildren(cards[0]);
   return {bad,shift:new Set(coords.map(String)).size>1,solo:Math.abs(cards[0].offsetWidth-w)>1};
  }finally{copy.remove();}
 });
 assert.deepEqual(issues,{bad:false,shift:false,solo:false},context);
}

async function checkAnalysisDetails(page, width, route, role, selector='.cw-report-card-list') {
 const list=page.locator(selector).filter({has:page.locator('.analysis-toggle')}).first();
 const buttons=list.locator('.analysis-toggle');
 assert.ok(await buttons.evaluateAll(items=>items.every(b=>{
  const panel=b.nextElementSibling.content;
  return panel.querySelector('.raid-district')||panel.querySelectorAll('.cw-report-metric').length>=3;
 })),route+' no unnecessary disclosures');
 const panel=list.locator('.analysis-details');
 const bounds=()=>list.locator(':scope > :not(.analysis-details)').evaluateAll(cards=>cards.map(card=>[card.offsetLeft,card.offsetWidth,card.offsetHeight]));
 await buttons.first().waitFor({state:'visible'});
 // Async roster hydration can briefly replace a visible grid with a hidden one.
 await page.waitForFunction(selector=>[...document.querySelectorAll(selector)].some(grid=>
   grid.querySelector('.analysis-toggle') && grid.clientWidth && grid.firstElementChild.offsetHeight
 ),selector,{timeout:8000});
 const before=await bounds();
 await buttons.first().click();
 await panel.waitFor({timeout:3000});
 assert.deepEqual(await bounds(),before,route+' opening preserves all card sizes');
 const verify=async()=>{
  assert.equal(await panel.count(),1);
  assert.ok(await panel.evaluate(el=>{
   const list=el.parentElement;
   const selected=list.querySelector('.analysis-toggle[aria-expanded=true]').parentElement;
   const last=el.previousElementSibling;
   return last.offsetTop===selected.offsetTop && el.offsetTop>=last.offsetTop+last.offsetHeight &&
     Math.abs(el.offsetWidth-list.clientWidth)<=1 && el.scrollWidth<=el.clientWidth+1;
  }),route+' full row '+width);
 };
 await verify();
 if(role==='admin' && ['member-performance','predictions'].includes(route)){
  await list.screenshot({path:`ui-artifacts/${uiLanguage}-expanded-${route}-${width}.png`});
 }
 if(await buttons.count()>1){
  await buttons.last().click();
  await verify();
  assert.equal(await buttons.first().getAttribute('aria-expanded'),'false');
  if(width===1440){
   for(const nextWidth of [390,320,768,width]){
    await page.setViewportSize({width:nextWidth,height:900});
    await page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done()))));
    await verify();
   }
  }
 }
 await page.keyboard.press('Escape');
 assert.equal(await panel.count(),0);
 await buttons.first().click();
 await panel.locator('[data-close-analysis]').click();
 assert.equal(await panel.count(),0);
 await buttons.first().click();
 await buttons.first().click();
 assert.equal(await panel.count(),0);
 assert.deepEqual(await bounds(),before);
}

// CW analysis: all accessible report pages, shared filters and responsive frames.
async function checkCwAnalysis(){
 env.PREVIEW_SCENARIO='regular';
 for(const role of ['admin','member']){
  const context=await browser.newContext({ignoreHTTPSErrors:true});
  await context.addInitScript(lang=>localStorage.setItem('cocstats:language',lang),uiLanguage);
  const headers={Origin:base,'X-Requested-With':'fetch'},demo=await (await context.request.get(base+'/api/auth/me')).json();
  const admin=role==='admin';
  const response=await context.request.post(base+'/api/auth/'+(admin?'login':'member-login'),{headers,data:admin?{password:'admin'}:{playerToken:'KOW-Preview-Member',village:{...demo.demoVillage,timestamp:Math.floor(Date.now()/1000)}}});
  assert.equal(response.status(),200);
  const page=await context.newPage();page.on('pageerror',e=>errors.push(role+': '+e.message));
  const reports=[['member-performance','mpKpis','#mpTable'],['attack-usage','auKpis','#auChart'],['war-stats','wsKpis','#wsMonths,#wsStars'],...(admin?[['predictions','prKpis','#prComparison'],['war-plan','wpKpis','.summary-frame-detail']]:[])];
  for(const width of [1440,768,390,320]){
   await page.setViewportSize({width,height:900});
   await page.goto(base+'/#/wars/analysis');
   await page.locator('#mpKpis .kpi').first().waitFor({timeout:20000});
   const analysisNav=page.locator('.section-context-nav .section-page-nav').last();
   assert.equal(await analysisNav.locator('a').count(),reports.length,'only accessible analysis tabs');
   assert.equal(await analysisNav.locator('[aria-current="page"]').getAttribute('href'),'#/wars/analysis/member-performance','default analysis tab');
   assert.equal(await page.locator('.cw-analysis-tile,.cw-analysis-grid').count(),0,'no redundant report menu');

   for(const [route,kpis,detail] of reports){
    await page.goto(base+'/?analysis='+width+'#/wars/analysis/'+route);
    const frame=page.locator('.summary-frame').first();
    await frame.locator('#'+kpis+' .kpi').first().waitFor({timeout:30000});
    assert.ok(await frame.locator(detail).count(),route+' grouped details');
    assert.ok(await frame.locator('.section-filters select').count(),route+' shared filters');
    const issues=await page.evaluate(()=>[...document.querySelectorAll('#reportBody .card,#reportBody .chart-box,#reportBody .cw-report-data-card')].filter(e=>e.getClientRects().length&&e.scrollWidth>e.clientWidth+3).map(e=>[e.className,e.clientWidth,e.scrollWidth]));
    assert.deepEqual(issues,[],role+' '+route+' '+width+' overflow');
    if(route==='member-performance'){
      assert.ok(await page.locator('#mpTable .player-card-stat .player-identity').count(),route+' shared player identity');
      await page.locator('[data-select="kind"]').evaluate(el=>{el.value='all';el.dispatchEvent(new Event('change',{bubbles:true}));});
      assert.equal(await page.locator('[data-select="kind"]').inputValue(),'all');
      await page.locator('[data-select="current"]').click();
      const popup=page.locator('.choice-popup:visible');await popup.waitFor();
      assert.ok(await popup.locator('.choice-tone-badge[data-choice-tone="win"]').count(),'shared option badge');
      await page.keyboard.press('Escape');
      assert.ok(await page.locator('#mpTable .player-stat-values').count(),'shared two-slot card');
    }else if(route==='war-plan'){
      assert.ok(await page.locator('#wpMembersTable .player-card-stat').count(),'shared plan member card');
      assert.ok(await page.locator('#wpAttacksTable .dashboard-detail-matchup').count(),'shared attack matchup');
      assert.ok(await page.locator('#wpAttacksTable .report-attack-context').count());
      assert.equal(await page.locator('#wpAttacksTable details,#wpAttacksTable .analysis-toggle').count(),0);
      if(uiLanguage==='de'&&width===390)await page.locator('#wpAttacksTable .dashboard-detail-matchup').first().screenshot({path:'ui-artifacts/attack-direct.png'});
    }else{
      assert.ok(await page.locator('.report-clan-stat .clan-card-identity').count(),'shared clan identity');
    }
    if(route==='attack-usage'){
      assert.equal(await page.locator('#auTable .analysis-toggle').count(),0);
      assert.match(await page.locator('#auTable .player-stat-values').first().innerText(),/\d+\/\d+/);
    }
    if(route==='war-stats'&&role==='admin'&&width===1440)await page.locator('#wsTable .report-clan-list').screenshot({path:'ui-artifacts/'+uiLanguage+'-stats-grid.png'});
    if(route==='war-stats')assert.ok(await page.locator('#wsTable .report-clan-heading .report-outcome .badge').count());
    await checkCardTracks(page,'.cw-report-card-list',route+' '+width);
    if(await page.locator('.analysis-toggle').count()){
      await checkAnalysisDetails(page,width,route,role);
    }
    if(width===1440)await page.screenshot({path:'ui-artifacts/'+uiLanguage+'-analysis-'+role+'-'+route+'.png'});
    console.log('CW analysis OK',uiLanguage,role,width,route);
   }
  }
  await context.close();
 }
 assert.deepEqual(errors,[]);
}
// Page-chrome contract: scoped routes, real navigation and preserved controls.
async function checkSectionHeaders(){
 const sizeDifferences=[];
 env.PREVIEW_SCENARIO='regular';
 for(const role of ['admin','member']){
  const context=await browser.newContext({ignoreHTTPSErrors:true});
  await context.addInitScript(lang=>localStorage.setItem('cocstats:language',lang),uiLanguage);
  const headers={Origin:base,'X-Requested-With':'fetch'},demo=await (await context.request.get(base+'/api/auth/me')).json(),admin=role==='admin';
  const response=await context.request.post(base+'/api/auth/'+(admin?'login':'member-login'),{headers,data:admin?{password:'admin'}:{playerToken:'KOW-Preview-Member',village:{...demo.demoVillage,timestamp:Math.floor(Date.now()/1000)}}});
  assert.equal(response.status(),200);
  const {user}=await response.json(),clan=await (await context.request.get(base+'/api/clan')).json();
  const season=(await (await context.request.get(base+'/api/cwl')).json())[0].season;
  const profile='members/'+(admin?clan.memberList[0].tag:user.tag).slice(1);
  const page=await context.newPage();page.on('pageerror',e=>errors.push(role+': '+e.message));
  const routes=['members',profile,'members/composition','wars','wars/history','wars/analysis','wars/analysis/member-performance','wars/analysis/attack-usage','wars/analysis/war-stats','cwl/'+season,'cwl/'+season+'/scorecard','cwl/history','raids','raids/combat','raids/history','raids/players','games','games/history','games/players',...(admin?['members/matrix','members/assessment','members/donations','members/rules','members/value','members/recruitment','wars/plan','wars/analysis/predictions','wars/analysis/war-plan','cwl/planner/'+season,'cwl/rounds/'+season,'cwl/forecast/'+season]:[])];
  // Desktop, tablet and both standard/narrow phones.
  for(const width of [1440,768,390,320]){
   await page.setViewportSize({width,height:900});
   const headerSizes=new Map();
   for(const route of admin?routes:routes.filter(r=>['members',profile,'members/composition','wars','wars/history','wars/analysis','wars/analysis/attack-usage','cwl/'+season,'cwl/history','raids','raids/history','games','games/players'].includes(r))){
    await page.goto(base+'/?section-header='+width+'#/'+route);
    const frame=page.locator('main > .section-page-header');await frame.waitFor({timeout:30000});
    assert.equal(await frame.count(),1,route+' single page frame');
    assert.equal(await frame.locator('h1').count(),1,route+' title');
    const nav=frame.locator('.section-page-nav');assert.ok(await nav.count(),route+' navigation in frame');
    const geometry=await frame.evaluate(el=>{
     const rect=el.getBoundingClientRect(),heading=el.querySelector('.page-head').getBoundingClientRect();
     return {left:rect.left,right:rect.right,height:rect.height,top:rect.top,scope:el.dataset.headerScope,titleLeft:heading.left,titleRight:heading.right,menus:[...el.querySelectorAll('.section-page-nav')].map(n=>{
      const r=n.getBoundingClientRect();const children=[...n.children].map(e=>{const q=e.getBoundingClientRect();return {w:q.width,y:q.y};});
      return {left:r.left,right:r.right,top:r.top,active:n.querySelectorAll('[aria-current="page"],[aria-pressed="true"]').length,children};
     })};
    });
    assert.ok(geometry.left>=0&&geometry.right<=width+1,route+' frame fits');
    const size={height:geometry.height,navTop:geometry.menus[0].top-geometry.top};
    const prior=headerSizes.get(geometry.scope);
    // Desktop retains fixed within-section chrome; mobile follows actual content
    // and only includes a real filter row, never an empty export/height reserve.
    if(prior){if(width>899&&(Math.abs(size.height-prior.height)>=2||Math.abs(size.navTop-prior.navTop)>=2))sizeDifferences.push({route,prior,size,width,role});}
    else headerSizes.set(geometry.scope,size);
    for(const n of geometry.menus){
     assert.ok(Math.abs(n.left-geometry.titleLeft)<2&&Math.abs(n.right-geometry.titleRight)<2,route+' nav full width');
     assert.equal(n.active,1,route+' one active link');
     for(const y of new Set(n.children.map(x=>x.y))){const row=n.children.filter(x=>x.y===y);assert.ok(row.every(x=>Math.abs(x.w-row[0].w)<2),route+' even nav widths');}
    }
    for(const menu of await page.locator('.section-context-nav .section-page-nav').all()){
     const dims=await menu.evaluate(n=>{const r=n.getBoundingClientRect();return {left:r.left,right:r.right,active:n.querySelectorAll('[aria-current="page"],[aria-pressed="true"]').length};});
     assert.ok(Math.abs(dims.left-geometry.titleLeft)<2&&Math.abs(dims.right-geometry.titleRight)<2,route+' context nav full width');
     assert.equal(dims.active,1,route+' active context tab');
    }
    if(route==='wars/analysis'){
     await page.locator('#mpKpis .kpi').first().waitFor();
     assert.equal(await page.locator('.section-context-nav .section-page-nav a').count(),admin?5:3,'accessible analysis tabs');
     assert.equal(await page.locator('.cw-analysis-tile,.cw-analysis-grid').count(),0,'no redundant menu');
    }
    const allExports=page.locator('main .page-head [data-export]');assert.equal(await allExports.count(),await frame.locator('[data-export]').count(),route+' exports in frame');
    if(width<=899){
     assert.equal(await allExports.filter({visible:true}).count(),0,route+' exports hidden on mobile');
     const compact=await frame.evaluate(el=>{
      const head=el.querySelector('.page-head'),r=head.getBoundingClientRect();
      const children=[...head.children].filter(e=>e.getClientRects().length).map(e=>e.getBoundingClientRect());
      const selectors=[...head.querySelectorAll('.field')].map(e=>e.getClientRects().length>0);
      return {minHeight:getComputedStyle(head).minHeight,titleSize:getComputedStyle(head.querySelector('h1')).fontSize,
       blankBelow:r.bottom-Math.max(...children.map(e=>e.bottom)),selectors,
       icon:head.querySelector('.player-profile-townhall')?.getBoundingClientRect().width,
       nav:[...el.querySelectorAll('.section-page-nav > :is(a,button)')].map(e=>({h:e.getBoundingClientRect().height,overflow:e.scrollWidth-e.clientWidth}))};
     });
     assert.equal(compact.minHeight,'0px',route+' no desktop heading height on mobile');
     assert.equal(compact.titleSize,'20px',route+' compact title');
     assert.ok(compact.blankBelow<3,route+' no empty action row '+JSON.stringify(compact));
     assert.ok(compact.selectors.every(Boolean),route+' header period/season controls visible');
     assert.ok(compact.nav.every(n=>n.h>=43.9&&n.overflow<=2),route+' nav tap areas and no overflow');
     if(compact.icon!=null)assert.equal(compact.icon,52,route+' compact TH icon');
    }else if(await allExports.count()){
     assert.equal(await allExports.filter({visible:true}).count(),await allExports.count(),route+' desktop exports retained');
    }

    if(route===profile){
     let profileHeight;
     for(const tab of ['overview','combat','activity','development']){
      const button=page.locator('[data-profile-tab="'+tab+'"]');if(!await button.count())continue;
      await button.click();
      const filters=page.locator('.player-dashboard-controls:visible');await filters.waitFor();
      assert.ok(await filters.evaluate(e=>!!e.closest('.card')),tab+' filter within active frame');
      const h=(await frame.boundingBox()).height;
      if(profileHeight!==undefined)assert.ok(Math.abs(h-profileHeight)<2,tab+' stable profile header');else profileHeight=h;
     }
     await page.locator('[data-profile-tab="overview"]').click();
    }
    if(route==='members')assert.ok(await page.locator('.member-roster-frame > .section-filters').count(),'roster filters grouped');
    if(width===1440&&['members',profile,'wars/analysis/member-performance','cwl/'+season,'raids','games'].includes(route))await page.screenshot({path:'ui-artifacts/'+uiLanguage+'-header-'+role+'-'+route.replaceAll('/','-')+'.png'});
    console.log('section header OK',uiLanguage,role,width,route);
   }
   for(const scenario of ['regular','cwl']){
    env.PREVIEW_SCENARIO=scenario;
    await page.goto(base+'/?comparison='+scenario+'-'+width+'#/');
    const box=scenario==='cwl'?page.locator('.dashboard-round-panel.is-active'):page.locator('main');
    const details=box.locator('details.dashboard-war-details').first();await details.waitFor();
    if(!await details.evaluate(d=>d.open))await details.locator(':scope > summary').click();
    const comparison=details.locator('[data-cwl-comparison]').first();await comparison.waitFor();
    const nav= comparison.locator('[data-ui-subnav]');
    const geometry=await nav.evaluate(n=>{const r=n.getBoundingClientRect(),p=n.parentElement.getBoundingClientRect(),c=[...n.children].map(e=>e.getBoundingClientRect().width);return {left:r.left-p.left,right:p.right-r.right,widths:c};});
    assert.ok(Math.abs(geometry.left)<2&&Math.abs(geometry.right)<2&&Math.abs(geometry.widths[0]-geometry.widths[1])<2,scenario+' dashboard comparison navigation full width '+JSON.stringify(geometry));
    for(const mode of ['roster','attack']){
     await nav.locator('[data-cwl-mode="'+mode+'"]').click();
     assert.equal(await nav.locator('[data-cwl-mode="'+mode+'"]').getAttribute('aria-pressed'),'true');
     assert.equal(await comparison.locator('[data-cwl-mode-panel="'+mode+'"]').isVisible(),true);
    }
   }
   env.PREVIEW_SCENARIO='regular';
  }
  await context.close();
 }
 assert.deepEqual(sizeDifferences,[],'stable header geometry');
 assert.deepEqual(errors,[]);
}
async function checkCwlOffense(){
 env.PREVIEW_SCENARIO='cwl';
 const context=await browser.newContext({ignoreHTTPSErrors:true,viewport:{width:1440,height:900}});
 await context.addInitScript(lang=>localStorage.setItem('cocstats:language',lang),uiLanguage);
 const headers={Origin:base,'X-Requested-With':'fetch'};
 await context.request.post(base+'/api/auth/login',{headers,data:{password:'admin'}});
 const wars=await (await context.request.get(base+'/api/wars')).json();
 const season=wars.find(w=>w.kind==='cwl'&&w.state==='inWar').season;
 const page=await context.newPage();
 page.setDefaultTimeout(10000);
 page.on('pageerror',e=>errors.push(e.message));
 let requests=0;
 page.on('request',req=>{if(req.url().includes('comparison=1'))requests++});
 const initial=await (await context.request.get(base+'/api/matchup-profiles')).json();
 const read=async(selector,label)=>{
  const row=page.locator(selector+' .dashboard-war-comparison .war-compare-metric:visible')
     .filter({hasText:uiLanguage==='de'?'Offensivausbau':'Offense progress'}).first();
  await row.locator('.own i').waitFor();
  await row.locator('.enemy i').waitFor();
  assert.equal(await row.locator('button').count(),0);
  assert.ok(await row.evaluate(e=>e.scrollWidth<=e.clientWidth+1),label+' overflow');
  const values=await row.locator('strong').allTextContents();
  assert.equal(values.length,2);
  assert.ok(values.every(x=>x.includes('%')&&!x.includes('/')),label+' complete');
  return values;
 };
 const expected=new Map();
 await page.goto(base+'/#/');
 for(let i=1;i<=7;i++){
  await page.locator('[data-dashboard-round="'+i+'"]').click();
  expected.set(i,await read('[data-round-panel="'+i+'"]','dashboard R'+i));
 }
 const warm=requests;
 assert.ok(warm>0);
 await page.goto(base+'/#/cwl/'+season);
 for(let i=1;i<=7;i++){
  await page.locator('[data-overview-round="'+i+'"]').click();
  assert.deepEqual(await read('#cwlSelectedRound','CWL R'+i),expected.get(i));
 }
 for(const w of wars.filter(w=>w.kind==='cwl'&&w.season===season&&w.round<=4)){
  await page.goto(base+'/#/wars/'+encodeURIComponent(w.id));
  const selector='[data-war-hero-id="'+w.id+'"]';
  assert.deepEqual(await read(selector,'war R'+w.round),expected.get(w.round));
 }
 assert.equal(requests,warm,'same lineups reuse scores across routes');
 await page.goto(base+'/#/cwl/rounds/'+season+'/3');
 await page.locator('[data-focus-round="3"]').click();
 await read('main','planner R3');
 for(const width of [390,320]){
  await page.setViewportSize({width,height:900});
  await page.goto(base+'/#/cwl/'+season);
  await page.locator('[data-overview-round="1"]').click();
  assert.deepEqual(await read('#cwlSelectedRound','mobile '+width),expected.get(1));
 }
 assert.deepEqual(await (await context.request.get(base+'/api/matchup-profiles')).json(),initial);
 assert.deepEqual(errors,[]);
 await context.close();
 console.log('CWL offense OK',uiLanguage,Array.from(expected.entries()),warm);
}
async function checkOpponentProfiles(){
 env.PREVIEW_SCENARIO="regular";
 for(const role of ['admin','member','member-admin','guest']){
  const context=await browser.newContext({ignoreHTTPSErrors:true,viewport:{width:1440,height:900}});
  await context.addInitScript(lang=>localStorage.setItem('cocstats:language',lang),uiLanguage);
  const headers={Origin:base,'X-Requested-With':'fetch'};
  const demo=await (await context.request.get(base+'/api/auth/me')).json();
  if(role==='member-admin'){const tag=sqlite.prepare(previewSql('SELECT tag FROM member_sessions LIMIT 1')).get()?.tag;if(tag)sqlite.prepare(previewSql('INSERT OR IGNORE INTO player_admins(tag,granted_at) VALUES (?,?)')).run(tag,new Date().toISOString());}
  const shared=role==='admin'||role==='guest';
  const res=await context.request.post(base+'/api/auth/'+(shared?'login':'member-login'),{headers,data:shared?{password:role==='guest'?'gast':'admin'}:{playerToken:'KOW-Preview-Member',village:{...demo.demoVillage,timestamp:Math.floor(Date.now()/1000)}}});
  assert.equal(res.status(),200,role);
  const page=await context.newPage();page.on('pageerror',e=>errors.push(role+': '+e.message));
  page.setDefaultTimeout(6000);
  let liveCalls=0;
  page.on('request',req=>{if(req.url().includes('/live-opponent/'))liveCalls++;});
  const wars=await (await context.request.get(base+'/api/wars')).json();
  const war=wars.find(w=>w.id==='war_demo_preparation');
  const routes=[['','data-war-enemy']];
  if(role==='admin')routes.push(['wars/plan','data-live-opponent'],['wars/'+war.id,'data-enemy-profile'],['clans/'+war.opponent.tag.slice(1)+'/'+war.id,'data-player'],['clans/'+war.opponent.tag.slice(1),'data-player']);
  if(role==='member')routes.push(['','data-dashboard-enemy']);
  for(const [route,attr] of routes){
   console.log(role,route,attr);
   await page.goto(base+'/?opp='+attr+'#/'+route);
   if(role==='admin'&&['data-war-enemy','data-enemy-profile'].includes(attr)){
    // Revisit the same view without reloading the document. The router reuses #main.
    const other=route?'':'wars/'+war.id;
    for(let i=0;i<4;i++){
     await page.locator(route?'.cw-layout':'.overview-dashboard').first().waitFor();
     await page.evaluate(path=>{location.hash='#/'+path;},other);
     await page.locator(route?'.overview-dashboard':'.cw-layout').first().waitFor();
     await page.evaluate(path=>{location.hash='#/'+path;},route);
    }
   }
   if(attr==='data-enemy-profile')await page.locator('[data-seg=side] [data-value=matchup],[data-chips=side] [data-value=matchup]').first().click();
   await inspectOpponent(page,attr,role,route);
  }
  if(role==='guest')assert.equal(liveCalls,0);
  if(role==='admin'){
   env.PREVIEW_SCENARIO='cwl';
   const season=(await (await context.request.get(base+'/api/cwl')).json())[0].season;
   for(const route of ['','cwl/'+season]){
    console.log(role,route,'CWL');
    await page.goto(base+'/?opp=cwl#/'+route);
    if(!route){
     const round=await page.locator('[data-round-panel]:has([data-cwl-enemy])').first().getAttribute('data-round-panel');
     await page.locator('[data-dashboard-round="'+round+'"]').click();
    }
    const details=page.locator((route?'#cwlSelectedRound':'.dashboard-round-panel.is-active')+' details.dashboard-war-details').first();
    await details.waitFor();
    if(!await details.evaluate(d=>d.open))await details.locator(':scope > summary').click();
    await inspectOpponent(page,'data-cwl-enemy',role,route);
   }
   env.PREVIEW_SCENARIO='regular';
  }
  await context.close();
 }
 assert.deepEqual(errors,[]);
 console.log('Opponent profiles OK',uiLanguage);
}
async function inspectOpponent(page,attr,role,route){
 await page.waitForFunction(attr=>{
  const buttons=[...document.querySelectorAll('['+attr+']')];
  for(const e of buttons){
   for(let p=e;p;p=p.parentElement)if(p.tagName==='DETAILS'&&!p.open)p.open=true;
   if(e.getClientRects().length)return true;
  }
  return false;
 },attr);
 const trigger=page.locator('['+attr+']:visible').first();
 await trigger.click();
 const d=page.locator('dialog.live-opponent-dialog');
 assert.equal(await d.count(),1,attr+' should open exactly one profile');
 await d.locator('[data-close]').click();
 await d.waitFor({state:'detached'});
 await trigger.click();
 await d.waitFor();
 const progress=d.locator('[data-panel=progress]');
 if(role!=='guest'&&attr!=='data-player')await progress.locator('.cw-profile-section').waitFor({state:'attached'});
 assert.equal(await d.locator('[data-retry]').count(),0);
 for(const width of (role==='admin'&&['data-war-enemy','data-cwl-enemy','data-player'].includes(attr)?widths:[390])){
  await page.setViewportSize({width,height:width<600?800:900});
  const y=await d.locator('.cw-opponent-head').evaluate(el=>el.getBoundingClientRect().top);
  for(const tab of ['overview','combat','progress']){
   await d.locator('[data-value='+tab+']').click();
   const panel=d.locator('[data-panel='+tab+']');
   assert.ok(await panel.isVisible());
   if(tab==='overview'&&width>=740){
    const pairs=await panel.locator('.opp-comparison').evaluateAll(sections=>sections.map(section=>
     [...section.querySelectorAll('.card-title,.opp-line,.cw-profile-grid,.kpi-value,.atk-bar')].map(e=>Math.round(e.getBoundingClientRect().top))));
    if(pairs.length===2&&pairs.every(row=>row.length===7)){
     assert.deepEqual(pairs[0],pairs[1],'aligned opponent comparison '+width);
    }
   }
   if(tab==='progress'&&await panel.locator('summary').count())await panel.locator('summary').first().click();
   const overflow=await d.evaluate(el=>[el,...el.querySelectorAll('.cw-opponent-scroll,.seg,.seg button,.compact-kpi,.opp-line,.opponent-levels')].filter(e=>e.scrollWidth>e.clientWidth+2).map(e=>[e.className,e.scrollWidth,e.clientWidth]));
   assert.deepEqual(overflow,[],[role,attr,width,tab].join(' ')+JSON.stringify(overflow));
   assert.equal(await d.locator('.cw-opponent-head').evaluate(el=>el.getBoundingClientRect().top),y);
   if(role==='admin'&&attr==='data-war-enemy'&&[390,1440].includes(width))await d.screenshot({path:'ui-artifacts/opp-'+uiLanguage+'-'+width+'-'+tab+'.png'});
  }
 }
 await page.keyboard.press('Escape');
 await d.waitFor({state:'detached'});
 await page.setViewportSize({width:1440,height:900});
}
try{
 if(process.env.UI_SCOPE==="cwl-offense")await checkCwlOffense();
 else if(process.env.UI_SCOPE==="opponents")await checkOpponentProfiles();
 else if(process.env.UI_SCOPE==='cwl-detail-links'){
  await checkCwlDetailLinks();
 }else if(process.env.UI_SCOPE==='clan-cards'){
  await checkClanCards();
 }else if(process.env.UI_SCOPE==='section-header'){
  await checkSectionHeaders();
 }else if(process.env.UI_SCOPE==='cw-analysis'){
  await checkCwAnalysis();
 }else if(process.env.UI_SCOPE==='profile-refresh'){
  await checkProfileRefresh();
 }else if(process.env.UI_SCOPE==='cw-tasks'){
  await checkCwPersonalTasks();
 }else if(['player-cards','analysis-details','compact-cards','roster-layout'].includes(process.env.UI_SCOPE)){
  await checkPlayerCards();
 }else if(process.env.UI_SCOPE==='planner-fix'){
  await checkCwlPlannerFollowup();
 }else if(['warcards','cwl-roster'].includes(process.env.UI_SCOPE)){
  await checkWarCards();
 }else if(['kpi','rewards','benchmark','event-header','summary-frame'].includes(process.env.UI_SCOPE)){
  await checkKpis();
 }else if(process.env.UI_SCOPE==='shell'){
  await checkShell();
 }else if(['filters','event-player'].includes(process.env.UI_SCOPE)){
  await checkFilters();
 }else{
 for(const role of ['admin','member','member-admin','guest']){
  const context=await browser.newContext({ignoreHTTPSErrors:true,viewport:{width:1440,height:900}});
  await context.addInitScript(lang=>localStorage.setItem('cocstats:language',lang),uiLanguage);
  const headers={Origin:base,'X-Requested-With':'fetch'};
  const demo=await (await context.request.get(base+'/api/auth/me')).json();
  if(role==='member-admin'){const tag=sqlite.prepare(previewSql('SELECT tag FROM member_sessions LIMIT 1')).get()?.tag;if(tag)sqlite.prepare(previewSql('INSERT OR IGNORE INTO player_admins(tag,granted_at) VALUES (?,?)')).run(tag,new Date().toISOString());}
  const sharedLogin=role==='admin'||role==='guest';
  const response=await context.request.post(base+'/api/auth/'+(sharedLogin?'login':'member-login'),{headers,data:sharedLogin?{password:role==='guest'?'gast':'admin'}:{playerToken:'KOW-Preview-Member',village:{...demo.demoVillage,timestamp:Math.floor(Date.now()/1000)}}});
  assert.equal(response.status(),200,role+' login');
  const {user}=await response.json();
  const clanResponse=await context.request.get(base+'/api/clan');
  assert.equal(clanResponse.status(),200,role+' authenticated clan');
  const clan=await clanResponse.json();
  const playerTag=((role==='member'||role==='member-admin')?user.tag:clan.memberList[0].tag).slice(1);
  const cwl=await (await context.request.get(base+'/api/cwl')).json();
  const season=cwl[0].season;
  const page=await context.newPage();
  page.on('pageerror',e=>errors.push(role+': '+e.message));
  const wars=await (await context.request.get(base+'/api/wars')).json();
  const actual=wars.find(w=>w.kind==='cwl'&&w.season===season&&w.round===3);
  assert.ok(actual,'CWL test fixture contains an active own round');
  const warRoutes=[...(actual?['wars/'+encodeURIComponent(actual.id)]:[]),'cwl/'+season+'/round-7'];
  const common=['','members','members/composition','members/'+playerTag,'wars','cwl','raids','raids/combat','raids/history','raids/players','games','games/history','games/players','account',...warRoutes];
  if(role==='member-admin')assert.equal(user.shared,true);
  const routes=role==='member-admin'?['','members/'+playerTag,'members/donations','members/assessment','cwl','cwl/rounds/'+season,'games','games/history','games/players']:role==='guest'?['','members/'+playerTag,'cwl','games','games/history','games/players']:role==='admin'?[...common,'members/matrix','members/assessment','members/donations','members/rules','cwl/planner/'+season,'cwl/rounds/'+season]:common;
  for(const width of widths){
   await page.setViewportSize({width,height:900});
   for(const route of routes){
    await page.goto(base+'/?audit='+width+'-'+encodeURIComponent(route)+'#/'+route,{waitUntil:'domcontentloaded'});
    await page.locator('main h1').first().waitFor({state:'attached',timeout:20000});
    await page.waitForFunction(()=>!document.querySelector('main .page-title')?.textContent?.match(/Laden|Loading/));
    await page.waitForFunction(()=>document.querySelector('.siderail a')!==null);
    if(route==='members/assessment'&&(role==='admin'||role==='member-admin')){
      await page.locator('.assessment-player').first().waitFor({timeout:20000});
      const withEvent=page.locator('.assessment-player').filter({has:page.locator('[data-rule-event]')});
      const player=await withEvent.count()?withEvent.first():page.locator('.assessment-player').first();
      const editor=player.locator('.rule-violation-editor');assert.equal(await editor.count(),1);
      assert.equal(await editor.isVisible(),false);await player.locator('summary').click();await editor.waitFor();
      assert.equal(await page.locator('[data-violation-management]').count(),await page.locator('.assessment-player').count());
      assert.ok(await player.evaluate(e=>e.scrollWidth<=e.clientWidth+3&&e.getBoundingClientRect().right<=innerWidth+1),'expanded member assessment overflow');
      await editor.screenshot({path:'ui-artifacts/'+uiLanguage+'-'+role+'-'+width+'-assessment-editor.png'});
      await player.locator('summary').screenshot({path:'ui-artifacts/'+uiLanguage+'-'+role+'-'+width+'-assessment-summary.png'});
      await player.locator('summary').click();assert.equal(await editor.isVisible(),false);
    }
    if(route==='members/'+playerTag&&(role==='admin'||role==='member-admin')){
      await page.locator('[data-profile-tab="management"]').click();await page.locator('#playerManagementAssessment .rule-violation-editor').waitFor();
      await page.locator('[data-profile-tab="overview"]').click();
    }
    for(const text of await page.locator('.plan-msg-text:visible').evaluateAll(nodes=>nodes.map(e=>({resize:getComputedStyle(e).resize,height:e.getBoundingClientRect().height,overflow:getComputedStyle(e).overflowY})))){
      assert.equal(text.resize,'none');assert.equal(text.height,144);assert.equal(text.overflow,'auto');
    }

    if(route===''){
     if(role==='member-admin')assert.equal(await page.locator('.member-live-card').count(),1);
     if(role==='guest')assert.equal(await page.locator('.member-live-card').count(),0);
     const rounds=page.locator('[data-dashboard-round]');
     if(await rounds.count()){
      assert.equal(await rounds.count(),7);
      await page.locator('[data-dashboard-round="2"]').click();
      assert.equal(await page.locator('[data-dashboard-round="2"]').getAttribute('aria-pressed'),'true');
      assert.equal(await page.locator('[data-dashboard-round-body] .dashboard-round-panel.is-active .war-hero').count(),1);
      const enemy=page.locator('[data-dashboard-round-body] .dashboard-round-panel.is-active .dashboard-opponent-roster');
      assert.ok(await enemy.count()<=1);
      for(const round of [2,7]){
       await page.locator('[data-dashboard-round="'+round+'"]').click();
       const details=page.locator('.dashboard-round-panel.is-active details.dashboard-war-details');
       const summary=details.locator(':scope > summary');
       await summary.click();
       assert.equal(await details.evaluate(d=>d.open),true);
       const comparison=details.locator('[data-cwl-comparison]').first();
       if(await comparison.count()){
        await comparison.locator('[data-cwl-mode="roster"]').click();
        assert.equal(await comparison.locator('[data-cwl-mode-panel="roster"]').isVisible(),true);
        await comparison.locator('[data-cwl-mode-panel="attack"]').waitFor({state:"hidden",timeout:5000});
        assert.equal(await comparison.locator('[data-cwl-mode-panel="attack"]').evaluate(e=>e.hidden),true);
        const rows=await comparison.locator('[data-cwl-mode-panel="roster"] .dashboard-detail-matchup').evaluateAll(nodes=>nodes.map(n=>{const r=n.getBoundingClientRect();return {left:r.left,right:r.right,width:r.width,client:n.clientWidth,scroll:n.scrollWidth};}));
        assert.ok(rows.length>0&&rows.every(x=>x.left>=-3&&x.right<=width+3&&x.scroll<=x.client+3),'Expanded roster rows fit the viewport '+JSON.stringify(rows));
        await comparison.locator('[data-cwl-mode="attack"]').click();
        assert.equal(await comparison.locator('[data-cwl-mode-panel="attack"]').isVisible(),true);
       }
       await summary.click();
       assert.equal(await details.evaluate(d=>d.open),false);
       await summary.click();
       await page.locator('[data-dashboard-round="'+(round===2?7:2)+'"]').click();
       assert.equal(await details.evaluate(d=>d.open),false);
      }
      const positions=await page.locator('[data-dashboard-round-body]').evaluate(body=>{
       const nav=body.previousElementSibling,measure=()=>{
        const panel=body.querySelector('.is-active'),top=body.getBoundingClientRect().top;
        const selectors=['.war-hero','.war-hero-top','.scoreboard','.dashboard-round-phase-slot','.dashboard-round-comparison-slot','[data-round-slot="personal"]','[data-round-slot="details"]','[data-round-slot="roster"]'];
        return [body.getBoundingClientRect().height,...selectors.flatMap(selector=>{const r=panel.querySelector(selector).getBoundingClientRect();return [r.top-top,r.bottom-top];})];
       };
       return [...nav.querySelectorAll('[data-dashboard-round]')].map(button=>{button.click();return measure();});
      });
      for(const [i,value] of positions[0].entries())assert.ok(positions.every(p=>Math.abs(p[i]-value)<1),'CWL round switching must align section edge '+i);
      for(const selector of ['.dashboard-round-phase-slot > .prob > .prob-bar','.dashboard-war-usage .scout-bar-track']){
       const bars=await page.locator('[data-dashboard-round-body]').evaluate((body,selector)=>{
        const top=body.getBoundingClientRect().top;
        return [...body.querySelectorAll(selector)].map(e=>{const r=e.getBoundingClientRect();return [r.top-top,r.height];});
       },selector);
       assert.ok(bars.length>=7&&bars.every(([y,h])=>Math.abs(y-bars[0][0])<1&&Math.abs(h-bars[0][1])<1),'CWL aligned bar tracks: '+selector+' '+JSON.stringify(bars));
      }

     }
     if(role==='admin'&&width===1440){
      const heights=await page.locator('.overview-management-grid>.card').evaluateAll(nodes=>nodes.map(n=>n.getBoundingClientRect().height));
      assert.ok(heights.length===2&&Math.abs(heights[0]-heights[1])<2,'management cards aligned');
     }
    }
    if(route.startsWith('games')){
     await page.locator('[data-cg-body]').waitFor({timeout:20000});
     assert.equal(await page.locator('[data-cg-body] table').count(),0,'CG uses KPI views');
     assert.equal(await page.locator('.event-subnav a[aria-current="page"]').count(),1);
     if(route==='games'&&await page.locator('.cg-player').count()){
      assert.equal(await page.locator('[data-game-tiers]').count(),['admin','member-admin'].includes(role)?1:0);
      if(['admin','guest'].includes(role))assert.equal(await page.locator('[data-cg-body]').getByText(uiLanguage==='en'?'My event':'Mein Event',{exact:true}).count(),0);
     }
    }
    if(route==='members/donations'){
     await page.locator('.donation-rank-row').first().waitFor({timeout:20000});
     assert.equal(await page.locator('[data-select="donationSeason"]').inputValue(),'current');
     await page.locator('[data-select="donationPeriod"]').selectOption('7');
     assert.ok(await page.locator('.donation-rank-row').count());
    }
    if(route==='members/'+playerTag){
     if(['admin','member-admin'].includes(role)){
      await page.locator('#playerNotes').waitFor({timeout:20000});
      assert.equal(await page.locator('#playerNoteForm').isVisible(),false);
      await page.locator('[data-entry-kind="warning"]').click();
      assert.equal(await page.locator('#playerNoteForm').isVisible(),true);
      await page.locator('#playerNoteCancel').click();
     }else assert.equal(await page.locator('#playerNotes').count(),0);
    }
    if(route==='cwl'||route.startsWith('cwl/rounds/')){
     await page.locator('.dashboard-unified-war').first().waitFor({timeout:20000});
    }
    if(route.startsWith('cwl/rounds/')&&role==='admin'){
     await page.locator('[data-focus-round="4"]').waitFor({timeout:20000});
     await page.locator('[data-focus-round="4"]').click();
     const rotation=page.locator('.war-shared-planner-grid .cwl-rotation-value').first();
     if(await rotation.count()){
      const geometry=await rotation.evaluate(e=>{const a=e.querySelector('.note').getBoundingClientRect(),b=e.querySelector('.badge').getBoundingClientRect(),card=e.closest('.dashboard-detail-matchup');return {horizontal:b.left>=a.right,aligned:Math.abs((a.top+a.bottom-b.top-b.bottom)/2)<2,overflow:card.scrollWidth-card.clientWidth};});
      assert.ok(geometry.horizontal&&geometry.aligned&&geometry.overflow<=3,'Planner rotation badge stays beside label: '+JSON.stringify(geometry));
     }
    }
    if(route==='cwl'&&role==='member'){
     await page.locator('.member-cwl-round').first().waitFor({timeout:20000});
     await page.locator('.member-cwl-round details summary').first().click();
     assert.equal(await page.locator('[data-overview-round]').count(),7);
     assert.equal(await page.locator('.member-cwl-round').count(),1);
     await page.locator('[data-overview-round="7"]').click();
     assert.match(await page.locator('.member-cwl-round').innerText(),uiLanguage==='en'?/Round 7/:/Runde 7/);
    }
    await checkSubmenus(page,width,role+' / '+route);
    // Same round selector, geometry and public status on each surface.
    // Forecast workers replace the round selector. Query and measure inside
    // the same browser task, so the handle cannot detach between commands.
    const geometry=await page.evaluate(()=>{
      const e=[...document.querySelectorAll('[data-cwl-round-nav]')].find(el=>el.getClientRects().length&&getComputedStyle(el).visibility!=='hidden');
      if(!e)return null;
      const buttons=[...e.querySelectorAll('[data-cwl-round]')];
      return {columns:getComputedStyle(e).gridTemplateColumns.split(' ').length,
       heights:buttons.map(b=>b.getBoundingClientRect().height),
       slots:buttons.map(b=>[...b.children].map(c=>Math.round(c.getBoundingClientRect().top-b.getBoundingClientRect().top))),
       overflow:buttons.map(b=>b.scrollWidth-b.clientWidth),
       selected:buttons.filter(b=>b.getAttribute('aria-pressed')==='true').length,
       release:buttons.some(b=>b.querySelector('.cwl-round-release-state').textContent.trim())};
     });
    if(geometry){
     assert.equal(geometry.columns,width<=650?4:7,'shared round grid '+role+' '+route+' '+width);
     assert.ok(geometry.heights.length===7&&Math.max(...geometry.heights)-Math.min(...geometry.heights)<1,'equal round heights');
     assert.ok(geometry.overflow.every(v=>v<=2),'round label overflow '+JSON.stringify(geometry));
     assert.equal(geometry.selected,1);
     assert.equal(geometry.release,route.startsWith('cwl/rounds/'));
     assert.equal(new Set(geometry.slots.map(s=>JSON.stringify(s.slice(0,2)))).size,1,'shared round identity tracks');
     const key=role+':'+width,reference=roundGeometry.get(key);
     if(reference){assert.ok(Math.abs(reference.height-geometry.heights[0])<1,'round height identical across pages');assert.deepEqual(geometry.slots[0].slice(0,2),reference.slots);}
     else roundGeometry.set(key,{height:geometry.heights[0],slots:geometry.slots[0].slice(0,2)});
    }
    const result=await page.evaluate(()=>{
     const main=document.querySelector('main');
     const overflow=[...main.querySelectorAll('article,section,.card,.member-cwl-player,.member-cwl-match-players,.member-plan-row,.member-target-card')].filter(e=>{
      if(!e.getClientRects().length||e.closest('.table-wrap,.chart-box,.seg,.submenu,[hidden]'))return false;
      const r=e.getBoundingClientRect();return r.width>0&&(r.right>innerWidth+3||r.left< -3);
     }).map(e=>[e.className,Math.round(e.getBoundingClientRect().right)]).slice(0,8);
     return {title:main.querySelector('h1')?.textContent,scroll:document.documentElement.scrollWidth,viewport:innerWidth,overflow};
    });
    if(uiLanguage==='en') {const visible=await page.locator('main').innerText();const german=visible.split('\n').filter(line=>/\b(?:Angriffsplan|Aufstellung|Aufstellungen|Kriegsdetails|Mitglieder|Spenden|Kampfleistung|Kampftag|Vorbereitung|Erwartete Sterne|Keine Daten|Nicht aufgestellt|Vorläufig|Ausgetreten|Kader|Verteidigung|Überfälle|Belohnungsstufen|Regelverstoß|Verwarnung|Handlungsbedarf|Clanspiele|Daten fehlen|Historie)\b/.test(line));assert.deepEqual([...new Set(german)],[], 'German UI text in English: '+role+' / '+route);}
    checks.push({role,width,route,...result});
    console.log(JSON.stringify(checks.at(-1)));
    if([1440,390].includes(width))await page.screenshot({path:'ui-artifacts/'+uiLanguage+'-'+role+'-'+width+'-'+(route.replaceAll('/','-')||'overview')+'.png',fullPage:true});
   }
  }
  // Additional routes not covered by the original screenshot matrix. Check only
  // the common nav contract here, so unrelated content redesigns remain separate.
  for(const width of [1440,390]){
   await page.setViewportSize({width,height:900});
   const extra=['wars/history','wars/analysis','cwl/history','cwl/'+season+'/scorecard','members/composition','raids/combat'];
   if(user.shared)extra.push('members/rules','members/value','members/recruitment','wars/plan','cwl/forecast/'+season);
   for(const route of extra){
    await page.goto(base+'/?subnav-audit='+width+'-'+encodeURIComponent(route)+'#/'+route,{waitUntil:'domcontentloaded'});
    await page.locator('[data-ui-subnav]:visible').first().waitFor({timeout:20000});
    assert.ok(await checkSubmenus(page,width,role+' / '+route)>0);
   }
   await page.goto(base+'/?subnav-profile='+width+'#/members/'+playerTag);
   const profileNav=page.locator('#playerProfileNav');
   await profileNav.waitFor({timeout:20000});
   const tabs=await profileNav.locator('button').evaluateAll(es=>es.map(e=>e.dataset.profileTab));
   assert.equal(tabs.includes('management'),user.shared===true);
   assert.equal(tabs.includes('activity'),user.shared===true||role==='member');
   for(const tab of tabs){
    await profileNav.locator('[data-profile-tab="'+tab+'"]').click();
    assert.equal(await profileNav.locator('[data-profile-tab="'+tab+'"]').getAttribute('aria-pressed'),'true');
    assert.ok(await checkSubmenus(page,width,role+' / profile '+tab)>0);
   }
  }
  if(role==='admin'||role==='member'){
   await page.setViewportSize({width:1440,height:900});
   await page.goto(base+'/?navigation-audit=1#/members');
   await page.locator('#memberGrid .member-card').first().waitFor({timeout:20000});
   await page.locator('[data-select="mode"]').selectOption('combat');
   await page.locator('[data-select="sort"]').selectOption('name');
   const link=page.locator('#memberGrid .member-card').first();
   await link.click();
   await page.locator('#playerProfileNav').waitFor({timeout:20000});
   assert.equal(await page.locator('.back-link').getAttribute('href'),'#/members');
   await page.locator('.back-link').click();
   await page.locator('#memberGrid .member-card').first().waitFor({timeout:20000});
   assert.equal(await page.locator('[data-select="mode"]').inputValue(),'combat');
   assert.equal(await page.locator('[data-select="sort"]').inputValue(),'name');
   await page.goForward();
   await page.locator('#playerProfileNav').waitFor({timeout:20000});
   await page.locator('[data-profile-tab="combat"]').click();
   await page.goBack();
   await page.locator('#memberGrid .member-card').first().waitFor({timeout:20000});
   await page.goForward();
   await page.locator('#playerProfileNav').waitFor({timeout:20000});
   assert.equal(await page.locator('[data-profile-tab="combat"]').getAttribute('aria-pressed'),'true');
   await page.goto(base+'/?navigation-audit=2#/cwl/'+season);
   await page.locator('[data-overview-round="7"]').waitFor({timeout:20000});
   await page.locator('[data-overview-round="7"]').click();
   assert.equal(await page.locator('[data-round-details]').count(),0);
   await page.goto(base+'/#/cwl/'+season+'/round-7');
   await page.locator('[data-overview-round="7"][aria-pressed="true"]').waitFor({timeout:20000});
   assert.equal(await page.locator('#futureRoundForecast,#futureRoundLineup').count(),0);
  }
  await context.close();
 }
 // Confirm the actual regular-war route, not an empty CW page during a league.
 env.PREVIEW_SCENARIO='regular';
 for(const role of ['admin','member','member-admin','guest']){
  const context=await browser.newContext({ignoreHTTPSErrors:true,viewport:{width:1440,height:900}});
  await context.addInitScript(lang=>localStorage.setItem('cocstats:language',lang),uiLanguage);
  const headers={Origin:base,'X-Requested-With':'fetch'},demo=await (await context.request.get(base+'/api/auth/me')).json();
  const shared=role==='admin'||role==='guest';
  if(!shared){const tag=sqlite.prepare(previewSql('SELECT tag FROM member_sessions LIMIT 1')).get()?.tag;if(tag){if(role==='member')sqlite.prepare(previewSql('DELETE FROM player_admins WHERE tag=?')).run(tag);else sqlite.prepare(previewSql('INSERT OR IGNORE INTO player_admins(tag,granted_at) VALUES (?,?)')).run(tag,new Date().toISOString());}}
  const response=await context.request.post(base+'/api/auth/'+(shared?'login':'member-login'),{headers,data:shared?{password:role==='guest'?'gast':'admin'}:{playerToken:'KOW-Preview-Member',village:{...demo.demoVillage,timestamp:Math.floor(Date.now()/1000)}}});
  assert.equal(response.status(),200);
  const page=await context.newPage();page.on('pageerror',e=>errors.push('regular '+role+': '+e.message));
  for(const width of widths){
   await page.setViewportSize({width,height:900});
   for(const route of ['','wars']){
    await page.goto(base+'/?regular='+width+'#/'+route,{waitUntil:'domcontentloaded'});
    const card=page.locator('.dashboard-unified-war').first();await card.waitFor({timeout:20000});
    assert.equal(await card.locator('.dashboard-war-usage').count(),1);
    assert.equal(await card.locator('.dashboard-forecast-head').count(),1);
    assert.equal(await card.locator('.dashboard-war-comparison').count(),1);
    assert.equal(await card.locator('.prob-bar').count(),1);
    const result=await page.evaluate(()=>({scroll:document.documentElement.scrollWidth,viewport:innerWidth,overflow:[]}));
    checks.push({scenario:'regular',role,width,route,...result});console.log(JSON.stringify(checks.at(-1)));
   }
  }
  await context.close();
 }
 const bad=checks.filter(c=>c.scroll>c.viewport+3||c.overflow.length);
 assert.deepEqual(errors,[],'browser errors');
 assert.deepEqual(bad,[],'overflow checks');
 }
}finally{await browser.close();server.close();sqlite.close();await rm(tmp,{recursive:true,force:true});}
