import test from 'node:test';
import assert from 'node:assert/strict';
import {futureCwlProbabilityHtml} from '../public/js/views/warParts.js';
import {readFileSync} from 'node:fs';
test('available and missing forecasts retain the same three metric and legend slots',()=>{
 const forecast={available:true,pWin:.6,pDraw:.1,pLoss:.3,us:{mean:25,dest:80,lo:20,hi:30},them:{mean:22,dest:70,lo:18,hi:26}};
 const a=futureCwlProbabilityHtml(forecast,{bar:true}),b=futureCwlProbabilityHtml(null,{bar:true});
 for(const html of [a,b]){assert.equal((html.match(/class="dashboard-war-metric"/g)||[]).length,3);assert.equal((html.match(/class="prob-legend"/g)||[]).length,1);assert.match(html,/class="prob-bar"/);}
 assert.match(b,/—/);
});
test('both editors use shared layout and neutral module classes',()=>{
 const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
 for(const path of ['public/js/views/warPlanCard.js','public/js/views/cwlPlanner.js']){
  const s=read(path);
  for(const name of ['war-planner-layout','war-planner-module','war-planner-controls','war-planner-actions'])assert.ok(s.includes(name),path+' '+name);
 }
 assert.match(read('public/css/app.css'),/\.war-planner-module\{[^}]*background:var\(--surface\)/);
});
