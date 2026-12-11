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
