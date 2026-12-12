import test from 'node:test';
import assert from 'node:assert/strict';
import {warSideAttackStatistics,warBilateralAttackStatisticsHtml} from '../public/js/views/warMatchupRow.js';
const war={clan:{name:'Own',members:[{attacks:[{stars:3,destructionPercentage:100},{stars:2,destructionPercentage:80}]}]},opponent:{name:'Enemy',members:[{attacks:[{stars:1,destructionPercentage:55}]}]}};
test('bilateral statistics use observed valid attacks separately, not score totals',()=>{
 const a=warSideAttackStatistics(war.clan),b=warSideAttackStatistics(war.opponent);
 assert.equal(a.avgStars,2.5);assert.equal(a.avgDestruction,90);assert.equal(a.tripleRate,.5);
 assert.equal(b.avgStars,1);assert.equal(b.avgDestruction,55);assert.equal(b.tripleRate,0);
 assert.match(warBilateralAttackStatisticsHtml(war,'inWar'),/data-war-bilateral-stats/);
 assert.equal(warBilateralAttackStatisticsHtml(war,'future'),'');
 assert.equal(warBilateralAttackStatisticsHtml(war,'preparation'),'');
});
test('aggregate war logs and malformed attacks are not converted into per-attack observations',()=>{
 assert.equal(warSideAttackStatistics({attacks:5,stars:12}).avgStars,null);
 assert.equal(warSideAttackStatistics({members:[{attacks:[{stars:3,destructionPercentage:90}]}]}).used,0);
 assert.match(warBilateralAttackStatisticsHtml({clan:{},opponent:{}},'ended'),/—/);
});
test('malformed actual CWL attack never becomes a suggested mirror target',async()=>{
 const {cwlTargetFor}=await import('../public/js/views/cwlMatchupList.js');
 const enemy={tag:'#E'};
 const slots=[{position:1,enemy}];
 assert.equal(cwlTargetFor({tag:'#A',attacks:[{defenderTag:'#E',stars:3,destructionPercentage:90}]},1,slots,null,'#R'),null);
 assert.equal(cwlTargetFor({tag:'#A',attacks:[{defenderTag:'#E',stars:3,destructionPercentage:100}]},1,slots,null,'#R'),enemy);
});

test('incomplete attack coverage retains all four bilateral metrics and unknown values',()=>{
 const partial={...war,clan:{...war.clan,attacks:4},opponent:{name:'Enemy',attacks:2}};
 const html=warBilateralAttackStatisticsHtml(partial,'inWar',{omitShared:true});
 assert.equal((html.match(/class="dashboard-detail-metric[^"]*"/g)||[]).length,4);
 assert.match(html,/2 \/ 4/);
 assert.match(html,/—/);
});

