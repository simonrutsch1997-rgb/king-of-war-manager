import test from 'node:test';
import assert from 'node:assert/strict';
import {kpi,kpiContent,compactKpi} from '../public/js/ui.js';
import {leagueDistribution} from '../public/js/views/overview.js';
import {historyTrendChart} from '../public/js/views/wars.js';

test('shared metric slots distinguish missing data and observed zero',()=>{
 assert.match(kpi('Missing',null),/<strong class="kpi-value">—<\/strong>/);
 assert.match(kpi('Zero',0,0),/<strong class="kpi-value">0<\/strong><span class="kpi-sub">0<\/span>/);
 assert.match(kpi('Trend','1','+2','up'),/class="kpi-sub up"/);
 assert.match(kpi('Link','10','context','',{tag:'a',attrs:'href="#/members"'}),/^<a class="kpi" href="#\/members">/);
 assert.ok(compactKpi('Metric','1').includes(kpiContent('Metric','1')));
});
test('dense league distribution retains every rank and bar without inline minimum widths',()=>{
 const html=leagueDistribution([{leagueTier:{id:105000001,name:'A'}},{leagueTier:{id:105000036,name:'B'}}]);
 assert.match(html,/benchmark-bars league-distribution-bars/);
 assert.equal((html.match(/data-league-rank=/g)||[]).length,36);
 assert.match(html,/style="width:0%"/);
});
test('CW history chart is width independent; underlying details remain available',()=>{
 const html=historyTrendChart([{month:'2026-01',count:1,win:1,stars:1,usage:1},{month:'2026-12',count:1,win:0,stars:.5,usage:1}]);
 assert.match(html,/class="cw-trend-plot"/);
 assert.doesNotMatch(html,/<svg[^>]+min-width/);
 assert.match(html,/class="cw-trend-details"/);
});

test('reward levels reuse standard KPI tiles and mark only known reached thresholds',async()=>{
 const {gameRewardTiersHtml}=await import('../public/js/views/games.js');
 const tiers=[3000,7500,12000];
 const html=gameRewardTiersHtml(tiers,7500);
 assert.equal((html.match(/class="kpi reached"/g)||[]).length,2);
 assert.equal((html.match(/class="kpi"/g)||[]).length,1);
 assert.match(html,/class="kpi-label"/);
 assert.match(html,/class="kpi-value"/);
 assert.doesNotMatch(gameRewardTiersHtml(tiers,null),/class="kpi reached"/);
});
