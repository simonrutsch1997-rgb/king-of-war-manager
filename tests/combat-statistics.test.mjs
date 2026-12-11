import test from 'node:test';
import assert from 'node:assert/strict';
import {combatStatistics} from '../public/js/combat-statistics.js';
import {trackedPerformance} from '../public/js/scouting.js';
import {recordedCombat} from '../public/js/clan-benchmark.js';
import {scoutingPerformance} from '../worker/player-history.js';
const tag='#PQL',clan='#YYY',enemy='#QPG',date='2026-12-01T10:00:00.000Z',now=Date.parse('2026-12-10T12:00:00Z');
const a={stars:3,destruction:100,th:15,target:16,order:1,defender:'#YQL'};
test('same evidence yields same descriptive metrics across adapters',()=>{
 const row={tag,clan,enemy,date,kind:'CW',used:1,available:2,usageAvailable:1,attacks:[a],defenses:[]};
 const w={id:'w',state:'warEnded',kind:'regular',endTime:'20261201T100000.000Z',teamSize:1,attacksPerMember:2,clan:{tag:clan,stars:3,attacks:1,members:[{tag,townhallLevel:15,attacks:[{stars:3,destructionPercentage:100,defenderTag:'#YQL',order:1}]}]},opponent:{tag:enemy,members:[{tag:'#YQL',townhallLevel:16}]}};
 const local=trackedPerformance([w],clan).get(tag),external=scoutingPerformance([row],tag,now);
 assert.deepEqual(local,external);
 const bench=recordedCombat([w],clan,'cw',[],now);
 assert.equal(bench.stars,external.avgStars);assert.equal(bench.dest,external.avgDestruction);assert.equal(bench.triples,external.tripleRate*100);
});
test('unknown participation is distinct from confirmed missed attacks and invalid results',()=>{
 const unknown=combatStatistics([{attacks:[a,{stars:3,destruction:80}]}]);
 assert.equal(unknown.used,1);assert.equal(unknown.participation,null);assert.equal(unknown.missed,null);
 const missed=combatStatistics([{attacks:[],used:0,available:2}]);
 assert.equal(missed.participation,0);assert.equal(missed.missed,2);assert.equal(missed.avgStars,null);
});

import {memberWarStats,clanWarTotals} from '../public/js/stats.js';
test('report attack averages use shared metrics and incomplete rosters cannot establish missed attacks',()=>{
 const w={id:'report',state:'warEnded',kind:'regular',endTime:'20261201T100000.000Z',teamSize:15,attacksPerMember:2,clan:{tag:clan,stars:3,attacks:4,members:[{tag,name:'Player',townhallLevel:15,attacks:[{stars:3,destructionPercentage:100,defenderTag:'#YQL',order:1}]}]},opponent:{tag:enemy,members:[{tag:'#YQL',townhallLevel:16}]}};
 const p=memberWarStats([w])[0],scout=trackedPerformance([w],clan).get(tag);
 assert.equal(p.avgStars,scout.avgStars);assert.equal(p.avgDestruction,scout.avgDestruction);
 assert.equal(p.usage,null);assert.equal(p.missed,null);assert.equal(p.avgThDiff,1);
 assert.equal(clanWarTotals([w]).avgStars,scout.avgStars);
});

import {profileDashboard} from '../public/js/player-dashboard.js';
import {memberCombatPeriods} from '../public/js/member-live-dashboard.js';
test('profile and member cards share corrected attack evidence across date formats',()=>{
 const w={id:'shared',state:'warEnded',kind:'regular',endTime:'20261201T100000.000Z',teamSize:1,attacksPerMember:2,clan:{tag:clan,stars:3,attacks:1,members:[{tag,townhallLevel:15,attacks:[{stars:3,destructionPercentage:100,defenderTag:'#YQL',order:1}]}]},opponent:{tag:enemy,stars:0,attacks:0,members:[{tag:'#YQL',townhallLevel:16,attacks:[]}]}};
 const archive={tag,clan,enemy,date:'2026-12-01T10:00:00Z',kind:'CW',used:1,available:2,attacks:[{...a,stars:2,destruction:80}],defenses:[]};
 const profile=profileDashboard({tag,clan,wars:[w],archive:{appearances:[archive]}},{now});
 const card=memberCombatPeriods({tag,clanTag:clan,wars:[w],archiveWars:[archive],now})[0].current;
 assert.equal(profile.attacks.length,1);assert.equal(card.attacks,1);
 assert.equal(profile.avgStars,3);assert.equal(card.stars,3);
 assert.equal(profile.avgDestruction,100);assert.equal(card.dest,100);
});

import {mergeAppearances} from '../public/js/combat-evidence.js';
test('duplicate attack order is corrected even within a single archive row; unknown orders are not collapsed within one source',()=>{
 const row={tag,clan,enemy,date,kind:'CW',used:2,available:2,attacks:[{...a,stars:2,destruction:80},a,{...a,order:2,stars:1,destruction:60}]};
 const [merged]=mergeAppearances([row]);
 const stats=combatStatistics([merged]);
 assert.equal(stats.used,2);assert.equal(stats.avgStars,2);assert.equal(stats.avgDestruction,80);assert.equal(stats.participation,1);
 const unknown={...a,order:null};
 assert.equal(mergeAppearances([{...row,attacks:[unknown,unknown]}])[0].attacks.length,2);
});

test('overlapping sources preserve multiplicity when attack order is missing',()=>{
 const row={tag,clan,enemy,date,kind:'CW',used:2,available:2};
 const unknown={...a,order:null};
 const [merged]=mergeAppearances([{...row,attacks:[unknown]}],[{...row,attacks:[unknown,unknown]}]);
 assert.equal(merged.attacks.length,2);
 const [ordered]=mergeAppearances([{...row,attacks:[unknown,unknown]}],[{...row,attacks:[{...a,order:1},{...a,order:2}]}]);
 assert.deepEqual(ordered.attacks.map(a=>a.order),[1,2]);
 assert.equal(combatStatistics([ordered]).participation,1);
});

test('complete correction replaces old perfect-war allowance atomically; partial evidence cannot overwrite it',()=>{
 const row={tag,clan,enemy,date,kind:'CW',used:1,available:2,usageAvailable:1,attacks:[a]};
 const corrected={...row,usageAvailable:undefined,attacks:[{...a,stars:2,destruction:80}]};
 const [merged]=mergeAppearances([row],[corrected]);
 assert.equal(combatStatistics([merged]).missed,1);
 const [partial]=mergeAppearances([row],[{...corrected,used:null,available:null}]);
 assert.equal(combatStatistics([partial]).missed,0);
});

test('complete side evidence rejects invalid attack values and duplicate members',async()=>{
    const {confirmedWarSide}=await import('../public/js/combat-statistics.js');
    const side={attacks:1,members:[{tag:'#A',attacks:[{stars:3,destructionPercentage:100}]},{tag:'#B'}]};
    const w={state:'warEnded',kind:'regular',teamSize:2};
    assert.equal(confirmedWarSide(w,side),true);
    assert.equal(confirmedWarSide({...w,state:'inWar'},side),false);
    assert.equal(confirmedWarSide(w,{...side,members:[side.members[0],{tag:'#A'}]}),false);
    assert.equal(confirmedWarSide(w,{...side,members:[{tag:'#A',attacks:[{stars:3,destructionPercentage:80}]},side.members[1]]}),false);
});

test('perfect CW preserves nominal participation in profile and reports despite tactical archive exemption',()=>{
 const w={id:'perfect',state:'warEnded',kind:'regular',endTime:'20261201T100000.000Z',teamSize:1,attacksPerMember:2,clan:{tag:clan,stars:3,attacks:1,members:[{tag,townhallLevel:15,attacks:[{stars:3,destructionPercentage:100,defenderTag:'#YQL',order:1}]}]},opponent:{tag:enemy,members:[]}};
 const archive={tag,clan,enemy,date,kind:'CW',used:1,available:2,usageAvailable:1,attacks:[a]};
 const p=profileDashboard({tag,clan,wars:[w],archive:{appearances:[archive]}},{now});
 assert.equal(p.available,2);assert.equal(p.used,1);
 const r=memberWarStats([w],[archive])[0];assert.equal(r.usage,.5);assert.equal(r.missed,1);
 const archived=memberWarStats([], [archive], {archiveScope:()=>true})[0];assert.equal(archived.usage,.5);assert.equal(archived.missed,1);
});

test('one second timestamp drift merges only corroborated war attacks',()=>{
 const row={tag,clan,enemy,date,kind:'CW',used:1,available:2,attacks:[a]};
 assert.equal(mergeAppearances([row],[{...row,date:'2026-12-01T10:00:01Z'}]).length,1);
 assert.equal(mergeAppearances([row],[{...row,date:'2026-12-01T10:00:01Z',attacks:[{...a,defender:'#OTHER'}]}]).length,2);
});
