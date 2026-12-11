import test from 'node:test';
import assert from 'node:assert/strict';
import {matchupMetricsHtml} from '../public/js/views/matchupMetrics.js';
test('matchup distinguishes forecast and observed result, and unknown from zero',()=>{
 const own={townHallLevel:16},enemy={townHallLevel:17};
 const forecast=matchupMetricsHtml({own,enemy,fit:{pct:42,mu:2.35}});
 assert.match(forecast,/\+1 RH/);assert.match(forecast,/42%/);assert.match(forecast,/Prognose/);assert.match(forecast,/Keine Historie/);
 const result=matchupMetricsHtml({own,enemy,fit:{pct:42,mu:2.35},attack:{stars:0,destructionPercentage:20}});
 assert.match(result,/0 ★/);assert.match(result,/20,0%/);assert.doesNotMatch(result,/Prognose · 3-Sterne-Chance/);
});

test('dashboard compact matchup uses mirrored identities and exactly three metrics',async()=>{
 const {compactMatchupHtml}=await import('../public/js/views/matchupMetrics.js');
 const html=compactMatchupHtml({own:{name:'Own',townHallLevel:16},enemy:{name:'<Enemy>',townHallLevel:17},ownPosition:3,enemyPosition:4,fit:{pct:42,mu:2.35},profileAttributes:'data-dashboard-enemy="#PYP"',label:'Voraussichtlicher Gegner'});
 assert.match(html,/dashboard-matchup-player is-opponent/);
 assert.match(html,/data-dashboard-enemy="#PYP"/);
 assert.match(html,/&lt;Enemy&gt;/);assert.match(html,/#3 · RH 16/);assert.match(html,/#4 · RH 17/);
 assert.match(html,/42%/);assert.match(html,/2,35 ★/);assert.match(html,/Gegner Ø Sterne/);
 assert.doesNotMatch(html,/Offensive|RH-Differenz|Basisstatus|Zerstörung|matchup-comparison/);
 assert.equal((html.match(/class="note">(?:3★-Chance|Erwartete Sterne|Gegner Ø Sterne)/g)||[]).length,3);
});
