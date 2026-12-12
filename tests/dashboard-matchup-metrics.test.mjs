import test from 'node:test';
import assert from 'node:assert/strict';
import {matchupMetricsHtml} from '../public/js/views/matchupMetrics.js';
test('matchup distinguishes forecast and observed result, and unknown from zero',()=>{
 const own={townHallLevel:16},enemy={townHallLevel:17};
 const forecast=matchupMetricsHtml({own,enemy,fit:{pct:42,mu:2.35}});
 assert.match(forecast,/\+1 TH/);assert.match(forecast,/42%/);assert.match(forecast,/Prognose/);assert.match(forecast,/Keine Historie/);
 const result=matchupMetricsHtml({own,enemy,fit:{pct:42,mu:2.35},attack:{stars:0,destructionPercentage:20}});
 assert.match(result,/0 ★/);assert.match(result,/20,0%/);assert.doesNotMatch(result,/Prognose · 3-Sterne-Chance/);
});

test('dashboard compact matchup uses the same planner row, forecast meter and opponent history',async()=>{
 const {compactMatchupHtml}=await import('../public/js/views/matchupMetrics.js');
 const html=compactMatchupHtml({own:{name:'Own',townHallLevel:16},enemy:{name:'<Enemy>',townHallLevel:17},ownPosition:3,enemyPosition:4,fit:{pct:42,mu:2.35},profileAttributes:'data-dashboard-enemy="#PYP"',label:'Voraussichtlicher Gegner'});
 assert.match(html,/dashboard-detail-player is-opponent/);
 assert.match(html,/data-dashboard-enemy="#PYP"/);
 assert.match(html,/&lt;Enemy&gt;/);assert.match(html,/#3 · TH 16/);assert.match(html,/#4 · TH 17/);
 assert.match(html,/42%/);assert.match(html,/2,35 ★/);assert.match(html,/Gegner Ø Sterne/);
 assert.doesNotMatch(html,/Offensive|TH-Differenz|Basisstatus|Zerstörung|matchup-comparison/);
 assert.match(html,/data-personal-matchup/);assert.match(html,/overview-meter/);assert.match(html,/2,35 ★ Prognose/);assert.doesNotMatch(html,/dashboard-matchup-kpis|Erwartete Sterne/);
});

test('task phase uses the shared badge and target is same row as personal matchup',async()=>{
 const {warPhaseStatusBadge,personalLineupBadge}=await import('../public/js/views/warStatus.js');
 const {taskHtml}=await import('../public/js/views/memberLiveDashboard.js');
 for(const [phase,tone] of [['future','gold'],['preparation','prep'],['inWar','live']]){
  const task={type:'CWL',id:'w',season:'2026-12',round:3,selected:true,remaining:1,phase,own:{tag:'#A',name:'A',townHallLevel:16},targets:[{tag:'#B',name:'B',townHallLevel:16}],position:1};
  const html=taskHtml(task);
  assert.match(html,new RegExp('badge '+tone+'" data-war-phase="'+phase+'"'));
  assert.match(warPhaseStatusBadge(phase),new RegExp('badge '+tone+'"'));
  assert.match(html,/data-personal-matchup/);
  assert.doesNotMatch(html,/dashboard-matchup-kpis|data-target-ack|Erwartete Sterne/);
 }
 assert.match(personalLineupBadge('Vorläufig',true),/badge prep/);
 assert.match(personalLineupBadge('Eingeplant · vorläufig',true),/badge prep/);
 assert.match(personalLineupBadge('Nicht aufgestellt',false),/badge draw/);
});
