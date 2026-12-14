import {test} from 'node:test';
import assert from 'node:assert/strict';
import {buildRushModel,rushAdjustment,applyRushAdjustment} from '../public/js/rush-matchup.js';
import {forecastAttackHistory} from '../public/js/matchup-history.js';
import {estimateMatchup,PRIOR_SKILL} from '../public/js/matchup-model.js';
const cutoff='2026-12-10T00:00:00Z',start='2026-12-05T00:00:00Z',end='2026-12-06T00:00:00Z',at='2026-12-04T00:00:00Z';
const profiles=[{tag:'#A',th:16,score:95,at},{tag:'#B',th:18,score:50,at},{tag:'#C',th:18,score:98,at}];
const observations=Array.from({length:32},(_,i)=>({id:String(i),tag:'#A',target:i<16?'#B':'#C',th:16,targetTh:18,stars:i<16?3:1,start,end}));
test('learned rush adjustment differentiates same TH, normalizes and falls back without matched observations',()=>{
 const m=buildRushModel(profiles,observations,cutoff),prior=[.1,.3,.5,.1];
 const easy=applyRushAdjustment(prior,rushAdjustment(m,'#A',16,'#B',18)),hard=applyRushAdjustment(prior,rushAdjustment(m,'#A',16,'#C',18));
 assert.ok(easy[3]>hard[3]);assert.ok(Math.abs(easy.reduce((a,b)=>a+b,0)-1)<1e-10);
 assert.equal(rushAdjustment(m,'#A',16,'#B',19),null);
 assert.equal(rushAdjustment(buildRushModel(profiles,observations.slice(0,4),cutoff),'#A',16,'#B',18),null);
});
test('future, stale, wrong TH and duplicated measurements cannot train a correction',()=>{
 for(const bad of [{at:'2026-12-07T00:00:00Z'},{at:'2026-11-01T00:00:00Z'},{th:17}]){
  const m=buildRushModel(profiles.map(p=>({...p,...bad})),observations,cutoff);
  assert.equal(m.base.size,0);
 }
 assert.equal(buildRushModel(profiles,observations.map(a=>({...a,id:'same'})),cutoff).base.get(-2).n,1);
 assert.equal(buildRushModel(profiles,observations.map(a=>({...a,end:cutoff})),cutoff).base.size,0);
});
test('external archive never trains rush model; baseline remains exact when no local paired data',()=>{
 const archive=observations.map(a=>({tag:a.tag,clan:'#OWN',enemy:'#OTHER',kind:'CW',date:end,attacks:[{th:a.th,target:a.targetTh,stars:a.stars,destruction:a.stars===3?100:60}]}));
 const h=forecastAttackHistory([],cutoff,{archiveWars:archive,matchupProfiles:profiles});
 assert.equal(h.rush.base.size,0);
 const ctx={kind:'regular',startTime:cutoff};
 assert.deepEqual(estimateMatchup(h,ctx,'#OWN','#A',16,18,PRIOR_SKILL,'#B').distribution,estimateMatchup(h,ctx,'#OWN','#A',16,18).distribution);
});

test('opponent collection only reads preparation rosters, limits requests and reuses measured profiles',async()=>{
 const {refreshMatchupOpponents,matchupProfiles}=await import('../worker/matchup-profiles.js');
 const {demoPlayer}=await import('../worker/offense.js');
 const {STATEMENTS}=await import('../worker/schema.js');
 const {DatabaseSync}=await import('node:sqlite');
 const sql=new DatabaseSync(':memory:');for(const s of STATEMENTS)sql.exec(s);
 const db={prepare(s){let args=[];return{bind(...x){args=x;return this},async first(){return sql.prepare(s).get(...args)},async all(){return {results:sql.prepare(s).all(...args)}},async run(){return sql.prepare(s).run(...args)}}},async batch(stmts){for(const s of stmts)await s.run()}};
 const now=Date.now(),coc=t=>new Date(t).toISOString().replace(/[-:]/g,'');
 const members=Array.from({length:5},(_,i)=>({tag:'#TEST'+i,townhallLevel:16}));
 for(const [id,state,offset] of [['prep','preparation',3600000],['ended','warEnded',-3600000],['stale','preparation',-3600000]]){
  const w={startTime:coc(now+offset),opponent:{members:state==='preparation'&&offset>0?members:[{tag:'#NO',townhallLevel:16}]}};
  sql.prepare("INSERT INTO wars(id,kind,ours,state,start_time,data,updated_at) VALUES (?,'regular',1,?,?,?,?)").run(id,state,w.startTime,JSON.stringify(w),new Date(now).toISOString());
 }
 const calls=[];const get=async tag=>{calls.push(tag);return demoPlayer(tag,16)};
 assert.equal(await refreshMatchupOpponents({DB:db},new Date(now),get),5);
 const version=()=>sql.prepare("SELECT value FROM meta WHERE key='data_version'").get()?.value;
 assert.ok(version());
 const before=version();
 assert.equal(await refreshMatchupOpponents({DB:db},new Date(now+1000),get),0);
 assert.equal(version(),before);
 assert.equal(calls.length,5);assert.ok(!calls.includes('#NO'));
 assert.equal((await matchupProfiles(db,now+3000)).length,5);
 const enemy=Array.from({length:10},(_,i)=>({tag:'#CWL'+i,townhallLevel:16}));
 const w={startTime:coc(now+3600000),opponent:{members:enemy}};
 sql.prepare("INSERT INTO wars(id,kind,ours,state,start_time,data,updated_at) VALUES ('league','cwl',1,'preparation',?,?,?)").run(w.startTime,JSON.stringify(w),new Date(now).toISOString());
 const fail=async tag=>{calls.push(tag);throw Error('offline')};
 assert.equal(await refreshMatchupOpponents({DB:db},new Date(now+2000),fail),0);
 assert.equal(calls.length,10);
 assert.equal(version(),before);
 assert.equal(await refreshMatchupOpponents({DB:db},new Date(now+300000),get),5);
 assert.deepEqual(calls.slice(-5),enemy.slice(5).map(m=>m.tag));
 assert.equal(await refreshMatchupOpponents({DB:db},new Date(now+600000),get),5);
 assert.equal(await refreshMatchupOpponents({DB:db},new Date(now+900000),get),0);
 sql.close();
});

test('offense coverage shows a pending measurement, then real partial and complete means',async()=>{
 const {offenseComparisonHtml}=await import('../public/js/views/warParts.js');
 const {store}=await import('../public/js/store.js');
 const prior=store.matchupProfiles;
 const input={rosters:[[],[['#X',16],['#Y',17]]],size:2,phase:'preparation',start:new Date(Date.now()+3600000).toISOString().replace(/[-:]/g,'')};
 const html=()=>offenseComparisonHtml(input);
 try{
  store.matchupProfiles=[];
  assert.match(html(),/Erfassung läuft.*0\/2/);
  const at=new Date().toISOString();
  store.matchupProfiles.push({tag:'#X',th:16,score:85,at},{tag:'#Y',th:16,score:65,at});
  assert.match(html(),/85,0 %.*1\/2.*width:85%/);
  store.matchupProfiles.push({tag:'#Y',th:17,score:95,at});
  assert.match(html(),/90,0 %.*width:90%/);
  assert.doesNotMatch(html(),/2\/2/);
  assert.doesNotMatch(html(),/data-pending-offense/);
  store.matchupProfiles=[];
  for(const phase of ['future','inWar','ended'])assert.match(offenseComparisonHtml({...input,phase}),/data-pending-offense/);
 }finally{store.matchupProfiles=prior;}
});

test('CWL uses one date basis per comparison and keeps newer scores out of history',async()=>{
 const {offenseComparisonHtml}=await import('../public/js/views/warParts.js');
 const {store}=await import('../public/js/store.js');
 const prior=store.matchupProfiles,session=store.session,now=Date.now();
 const input={kind:'cwl',id:'w',rosters:[[['#A',16]],[['#B',17]]],size:1,phase:'ended',start:new Date(now-86400000).toISOString().replace(/[-:]/g,'')};
 const html=()=>offenseComparisonHtml(input);
 try{
  store.session={role:'leader'};
  store.matchupProfiles=[{tag:'#A',th:16,score:90,at:new Date(now).toISOString()},{tag:'#B',th:18,score:99,at:new Date(now).toISOString()}];
  assert.match(html(),/Aktuelle Profile/);
  assert.doesNotMatch(html(),/data-cwl-offense|<button/);
  assert.doesNotMatch(html(),/99,0 %/);
  store.session={role:'guest'};
  assert.doesNotMatch(html(),/data-cwl-offense/);
  store.matchupProfiles.push({tag:'#B',th:17,score:80,at:new Date(now).toISOString()});
  assert.match(html(),/90,0 %.*Aktuelle Profile.*80,0 %/);
  assert.match(offenseComparisonHtml({...input,kind:'regular'}),/90,0 %.*Aktuelle Profile.*80,0 %/);
  store.matchupProfiles.push({tag:'#A',th:16,score:75,at:new Date(now-2*86400000).toISOString()});
  assert.match(html(),/90,0 %.*Aktuelle Profile.*80,0 %/);
  assert.doesNotMatch(html(),/75,0 %/);
  store.matchupProfiles.push({tag:'#B',th:17,score:65,at:new Date(now-2*86400000).toISOString()});
  assert.match(html(),/75,0 %.*65,0 %/);
  assert.doesNotMatch(html(),/Aktuelle Profile|80,0 %|90,0 %|data-pending-offense/);
 }finally{store.matchupProfiles=prior;store.session=session;}
});
