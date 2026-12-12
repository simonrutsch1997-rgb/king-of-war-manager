import test from 'node:test';
import assert from 'node:assert/strict';
import {leagueDistribution} from '../public/js/views/overview.js';
import {comparisonTile} from '../public/js/views/overviewComparison.js';
test('league chart retains unoccupied ranks between actual league tiers',()=>{
 const html=leagueDistribution([{leagueTier:{id:105000014,name:'Valkyrie 14'}},{leagueTier:{id:105000016,name:'Witch 16'}}]);
 assert.equal((html.match(/data-league-rank=/g)||[]).length,3);
 assert.match(html,/style="width:0%"/);
 assert.match(html,/class="benchmark-bar-row median" data-league-rank="105000016" data-median="true" data-mode="true"/);
 assert.match(html,/Median · Häufigste Liga/);
});
test('period tile shows current and previous values and both observations',()=>{
 const html=comparisonTile({label:'CW',href:'#/wars',current:'95%',previous:'90%',delta:5,coverage:'10 Kriege',previousCoverage:'8 Kriege'});
 assert.match(html,/Aktuell/);assert.match(html,/Vorher/);assert.match(html,/95%/);assert.match(html,/90%/);assert.match(html,/10 Kriege/);assert.match(html,/8 Kriege/);
});

test('league histogram has three headline indicators and no extra mode card',()=>{
 const html=leagueDistribution([{leagueTier:{id:105000014,name:'Valkyrie 14'}}]);
 assert.match(html,/Rangspieler/);assert.match(html,/Median/);assert.match(html,/Höchste Liga/);
 assert.doesNotMatch(html,/<span class="note">Häufigste Liga<\/span>/);
});

test('legacy league evidence stays visible separately from confirmed ranks',()=>{
 const html=leagueDistribution([{league:{id:29000022,name:'Legend League'}},{}]);
 assert.match(html,/Andere \/ nicht bestätigte Rangligen/);
 assert.equal((html.match(/data-league-other/g)||[]).length,2);
});

test('median and mode are distinct highlighted ranks when they differ',()=>{
 const tier=id=>({leagueTier:{id}});
 const html=leagueDistribution([105000014,105000014,105000014,105000014,105000015,105000015,105000016,105000016,105000016].map(tier));
 assert.match(html,/class="benchmark-bar-row median" data-league-rank="105000015" data-median="true" data-mode="false"/);
 assert.match(html,/class="benchmark-bar-row mode" data-league-rank="105000014" data-median="false" data-mode="true"/);
 assert.match(html,/class="league-mode-key"/);
});
