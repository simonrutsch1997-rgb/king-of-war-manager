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
