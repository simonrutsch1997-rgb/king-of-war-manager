import test from 'node:test';
import assert from 'node:assert/strict';
import {warHero,futureCwlHero,dashboardOpponentRosterHtml} from '../public/js/views/warParts.js';
import {dashboardPersonalMatchupHtml} from '../public/js/views/matchupMetrics.js';
const side=(tag,name)=>({tag,name,stars:4,destructionPercentage:20,attacks:2,members:[]});
const clan=side('#AAA','Own'),opponent=side('#BBB','Opponent');
const stamp=t=>new Date(t).toISOString().replace(/[-:]/g,'');
const slots=html=>Array.from(html.matchAll(/class="(war-hero-top|scoreboard|dashboard-round-phase-slot|dashboard-war-comparison dashboard-round-comparison-slot)"/g),m=>m[1]);
const expected=['war-hero-top','scoreboard','dashboard-round-phase-slot','dashboard-war-comparison dashboard-round-comparison-slot'];
test('CW and CWL share exactly the same dashboard sections during all recorded phases',()=>{
 const now=Date.now();
 for(const state of ['preparation','inWar','warEnded','unconfirmed']){
   for(const kind of ['regular','cwl']){
     const war={id:kind,state,kind,round:kind==='cwl'?3:undefined,teamSize:15,clan,opponent,startTime:stamp(now-86400000),endTime:stamp(now+(state==='unconfirmed'?-1000:86400000))};
     const html=warHero(war,{overview:true,roundDashboard:true,link:false});
     assert.deepEqual(slots(html),expected);
     assert.match(html,/dashboard-unified-war/);
     assert.match(html,/data-prediction/);
     assert.match(html,/Angriffsnutzung/);
     if(state!=='preparation')assert.ok(html.includes(kind==='cwl'?'2 / 15':'2 / 30'));
     else assert.match(html,/Nicht begonnen/);
   }
 }
 const projected=futureCwlHero({round:6,clan,opponent,teamSize:15,season:'2026-12'});
 assert.deepEqual(slots(projected),expected);
 assert.match(projected,/dashboard-unified-war/);
});
test('personal cards differ only by the CWL grid hook',()=>{
 for(const status of ['Vorläufig','Aufgestellt','Erledigt','Nicht aufgestellt','Aufstellung offen']){
   const opts={status,selected:!status.startsWith('Nicht')&&status!=='Aufstellung offen',content:'<p>Matchup</p>'};
   assert.equal(dashboardPersonalMatchupHtml(opts),dashboardPersonalMatchupHtml({...opts,round:true}).replace(' dashboard-round-personal',''));
 }
});
test('opponent roster does not invent a confirmed roster when data is absent',()=>{
 const base={opponent,warId:'war',roster:[{tag:'#A'}]};
 assert.equal(dashboardOpponentRosterHtml({...base,containerId:'overviewEnemyTH0'}).replace('id="overviewEnemyTH0"','data-round-enemy'),dashboardOpponentRosterHtml(base));
 assert.match(dashboardOpponentRosterHtml({opponent,warId:'war'}),/Keine Aufstellung verfügbar/);
});

test('aggregate war tasks stay on war pages, not in CW or CWL dashboard previews',async()=>{
 const {readFileSync}=await import('node:fs');
 const read=name=>readFileSync(new URL('../public/js/views/'+name+'.js',import.meta.url),'utf8');
 for(const name of ['overview','dashboardCwlRounds'])assert.doesNotMatch(read(name),/taskCard\s*\(\s*warTasks/);
 for(const name of ['war','cwl'])assert.match(read(name),/taskCard\s*\(\s*warTasks/);
});
