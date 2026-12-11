import test from 'node:test';
import assert from 'node:assert/strict';
import {validateBenchmark,parseClanBenchmark} from '../worker/clan-benchmark.js';
import {benchmarkComparison,meanTH,recordedCombat} from '../public/js/clan-benchmark.js';
const now=Date.parse('2026-12-10');
const sample={season:'2026-11',leagues:[{name:'Crystal League III',clans:100,meanTH:14},{name:'Crystal League II',clans:50,meanTH:15}]};
test('incomplete league counts never yield a global percentile',()=>{
 const ref=validateBenchmark({...sample,complete:true},now);
 assert.equal(ref.complete,false);
 const result=benchmarkComparison(ref,'Crystal League III',[{townHallLevel:15},{townHallLevel:16}]);
 assert.equal(result.mean,15.5);assert.equal(result.delta,1.5);assert.equal(result.top,null);
 assert.equal(meanTH([{townHallLevel:15},{}]),null);
});
test('explicitly labelled saved HTML series parse without inventing scope',()=>{
 const chart=JSON.stringify({options:{labels:sample.leagues.map(x=>x.name),data:[{label:'Clans',values:[100,50]},{label:'Average Town Hall',values:[14,15]}]}});
 const ref=parseClanBenchmark(`<main data-season="2026-11"><canvas data-chart='${chart}'></canvas></main>`,now);
 assert.equal(ref.leagues.length,2);assert.equal(ref.format,null);assert.equal(ref.complete,false);
 assert.throws(()=>parseClanBenchmark('<html>no data</html>',now));
});
test('invalid duplicate tiers and future seasons are rejected',()=>{
 assert.throws(()=>validateBenchmark({...sample,leagues:[sample.leagues[0],sample.leagues[0]]},now));
 assert.throws(()=>validateBenchmark({...sample,season:'2027-01'},now));
});
test('recorded combat does not count preparation or unknown attack results',()=>{
 const war={state:'warEnded',kind:'cwl',clan:{tag:'#A',members:[{attacks:[{stars:3,destructionPercentage:100},{stars:2,destructionPercentage:80},{stars:0}]}]}};
 assert.deepEqual(recordedCombat([war,{...war,state:'preparation'}],'#A','cwl'),{attacks:2,stars:2.5,dest:90,triples:50});
 assert.equal(recordedCombat([war],'#A','cw').stars,null);
});

test('season detail Chart.js parser distinguishes groups from clans and derives weighted TH',()=>{
 const labels=['Bronze','Silver','Gold','Crystal','Master','Champion','Titan'].flatMap(n=>['III','II','I'].map(r=>n+' League '+r)).concat('Legend League');
 const make=ds=>`<canvas data-chart='${JSON.stringify({data:{labels,datasets:ds}}).replaceAll("'","&#39;")}'></canvas>`;
 const series=(label,v)=>({label,data:labels.map(()=>v)});
 const html='<link rel="canonical" href="https://clashspot.net/en/stats/clan-war-leagues/view/2026-12-01"><select name="size"><option value="15" selected>15</option></select>'+make([series('Groups 15',100)])+make(Array.from({length:19},(_,i)=>series('TH '+(i+1),i===15?100:0)))+make([series("didn't attack",20),series('0 star',0),series('1 star',0),series('2 stars',40),series('3 stars',40)]);
 const r=parseClanBenchmark(html,now);
 assert.equal(r.countUnit,'groups');assert.equal(r.format,15);assert.equal(r.leagues.length,22);assert.equal(r.leagues[9].meanTH,16);
 assert.equal(r.leagues[9].triples,50);assert.equal(r.leagues[9].stars,2.5);
 assert.equal(benchmarkComparison(r,'Crystal League III',[{townHallLevel:16}]).top,100*13/22);
});

test('all imported CWL league rows use the eight shared official family crests',async()=>{
 const {cwlLeagueIcon}=await import('../public/js/cwl-league-assets.js');
 const {default:seed}=await import('../worker/clan-benchmark-seed.js');
 const urls=seed.leagues.map(r=>cwlLeagueIcon(r.name));
 assert.equal(urls.length,22);assert.equal(new Set(urls).size,8);
 assert.ok(urls.every(u=>u.startsWith('assets/capital-leagues/')));
 assert.equal(cwlLeagueIcon('not a league'),'');
 const {benchmarkHtml}=await import('../public/js/views/clanBenchmark.js');
 const html=benchmarkHtml(seed,{tag:'#A',warLeague:{name:'Crystal League III'}},[{townHallLevel:16}],null,'clan',[]);
 assert.match(html,/benchmark-league-pair/);
 assert.match(html,/Kaderstärke/);assert.match(html,/Kampfleistung/);assert.match(html,/Einordnung des Clans/);
 assert.match(html,/Nächste Liga/);assert.match(html,/Crystal II/);
 assert.doesNotMatch(html,/benchmark-chart-columns|benchmark-combat-table/);
 assert.match(html,/benchmark-bar-row next/);
 assert.doesNotMatch(html,/Offensiv-Fortschritt|benchmark-gauge-marker/);
});

test('league display uses distinct player and CWL crests and official capital family icons',async()=>{
 const {leagueDisplay,leagueIconUrl,capitalLeagueIcon}=await import('../public/js/league-display.js');
 const {existsSync}=await import('node:fs');
 for(const family of ['Bronze','Silver','Gold','Crystal','Master','Champion','Titan','Legend']){const path=capitalLeagueIcon(family+' League');assert.ok(existsSync(new URL('../public/'+path,import.meta.url)));}
 const c={name:'Crystal League III',id:85000010};
 assert.equal(leagueIconUrl(c,'capital'),'assets/capital-leagues/crystal.webp');
 assert.match(leagueDisplay(c,'capital'),/capital-leagues\/crystal\.webp/);
 assert.match(leagueDisplay(c,'capital'),/Crystal III/);
 assert.equal(leagueIconUrl(c,'cwl'),leagueIconUrl(c,'capital'));
 assert.match(leagueDisplay({id:105000001,name:'Skeleton 1'},'player'),/leaguetiers/);
 assert.equal(leagueDisplay(null,'capital'),'—');
 const live={...c,iconUrls:{small:'https://api-assets.clashofclans.com/badges/70/example.png'}};
 assert.match(leagueDisplay(live,'capital'),/capital-leagues\/crystal\.webp/);
 assert.doesNotMatch(leagueDisplay({...c,iconUrls:{small:'https://example.com/evil.png'}},'capital'),/example\.com/);
});
test('combat comparison includes archived own clan attacks without double counting snapshots',()=>{
 const war={id:'w',state:'warEnded',kind:'regular',endTime:'20261201T120000.000Z',clan:{tag:'#A',members:[{tag:'#P',attacks:[{defenderTag:'#D',stars:2,destructionPercentage:80}]}]},opponent:{tag:'#B'}};
 const a={tag:'#P',clan:'#A',enemy:'#B',kind:'CW',date:'2026-12-01T12:00:00Z',attacks:[{order:1,defender:'#D',stars:2,destruction:80},{order:2,defender:'#E',stars:3,destruction:100}]};
 const older={...a,date:'2026-11-01T12:00:00Z',attacks:[{order:1,defender:'#D',stars:1,destruction:60}]};
 assert.deepEqual(recordedCombat([war,war],'#A','cw',[a,older,{...older,clan:'#OTHER'}],now),{attacks:3,stars:2,dest:80,triples:100/3});
});

test('benchmark compares only matching CWL season and format',async()=>{
 const {benchmarkHtml}=await import('../public/js/views/clanBenchmark.js');
 const {default:seed}=await import('../worker/clan-benchmark-seed.js');
 const clan={tag:'#A',warLeague:{name:'Crystal League III'}};
 const lineup={kind:'cwl',season:'2026-12',teamSize:15,clan:{tag:'#A',members:Array.from({length:15},()=>({townHallLevel:16}))}};
 const html=benchmarkHtml(seed,clan,[],lineup,'lineup',[]);
 assert.match(html,/15 vs. 15/);assert.match(html,/15 Spieler/);assert.match(html,/16,0/);
 const missing=benchmarkHtml(seed,clan,[],{...lineup,teamSize:30},'lineup',[]);
 assert.match(missing,/Kein bestätigter CWL-Kader/);
 assert.match(missing,/Kaderstärke nicht vergleichbar/);
});
