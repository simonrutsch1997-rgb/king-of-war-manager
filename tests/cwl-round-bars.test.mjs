import {test} from 'node:test';
import assert from 'node:assert/strict';
import {cwlRoundForecastBar,cwlRoundResultBar} from '../public/js/views/cwl.js';
test('upcoming round uses the shared win draw loss bar and actual forecast scores',()=>{
  const html=cwlRoundForecastBar({available:true,pWin:.65,pDraw:.05,pLoss:.30,us:{mean:34},them:{mean:28}});
  assert.match(html,/class="prob-bar"/);assert.match(html,/width:65%/);assert.match(html,/width:5%/);assert.match(html,/width:30%/);
  assert.doesNotMatch(cwlRoundForecastBar(null),/prob-bar/);
});
test('completed round bar represents observed stars rather than prediction',()=>{
  const html=cwlRoundResultBar({clan:{stars:30},opponent:{stars:20}});
  assert.match(html,/width:60%/);assert.match(html,/width:40%/);assert.match(html,/30 ★/);assert.match(html,/20 ★/);
  assert.match(cwlRoundResultBar({clan:{stars:0},opponent:{stars:0}}),/class="d" style="width:100%"/);
});
test('round bookmarks always select the overview; recorded wars retain an explicit details route',async()=>{
  const {cwlRoundHref,cwlWarDetailsHref,selectCwlOverviewRound}=await import('../public/js/views/cwl.js');
  assert.equal(cwlRoundHref('2026-12-01',5),'#/cwl/2026-12-01/round-5');
  assert.equal(cwlRoundHref('2026-12-01',1,{id:'cwl_123'}),'#/cwl/2026-12-01/round-1');
  assert.equal(cwlWarDetailsHref({id:'cwl_123'}),'#/wars/cwl_123');
  assert.equal(cwlWarDetailsHref(null),null);
  assert.equal(selectCwlOverviewRound({requested:1,remembered:5,total:7,live:3}),1);
  assert.equal(selectCwlOverviewRound({requested:9,remembered:5,total:7,live:3}),5);
  assert.equal(selectCwlOverviewRound({total:7,live:3,completed:2}),3);
  assert.equal(selectCwlOverviewRound({total:7,completed:2}),2);
});
test('future comparison reuses live matchup cards with two directional odds, no false battle status',async()=>{
  const {futureMatchupCards}=await import('../public/js/views/cwl.js');
  const html=futureMatchupCards({rows:[{position:1,ours:{tag:'#A',name:'Own',th:18},enemy:{tag:'#B',name:'Rival',th:17}}]},{'#A|#B':{mu:2.7,p3:.75},'#B|#A':{mu:1.9,p3:.2}});
  assert.match(html,/dashboard-detail-matchup/);assert.match(html,/#1 · TH 18/);assert.match(html,/75%/);assert.match(html,/Gegner 20% 3★/);assert.match(html,/Positionsvergleich/);
  assert.doesNotMatch(html,/Nicht angegriffen|data-enemy-profile/);
});
