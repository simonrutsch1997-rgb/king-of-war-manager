import test from 'node:test';
import assert from 'node:assert/strict';
import {reportDataCard} from '../public/js/views/reports.js';
test('report cards preserve primary and expanded metrics, hide export-only columns and escape text',()=>{
 const cols=[{key:'name',label:'Spieler',value:r=>r.name},{key:'usage',label:'Angriffsquote',value:r=>r.usage,render:r=>r.usage+'%'},{key:'def',label:'Verteidigung',value:r=>r.def},{key:'hidden',label:'Export',hidden:true,value:r=>r.hidden}];
 const html=reportDataCard({name:'<A>',usage:92,def:2,hidden:'secret'},cols);
 assert.match(html,/&lt;A&gt;/);
 assert.match(html,/92%/);
 assert.match(html,/player-card-stat/);
 assert.match(html,/player-stat-values/);
 assert.match(html,/Weitere Kennzahlen/);
 assert.match(html,/Verteidigung/);
 assert.doesNotMatch(html,/secret|<table/);
});

import {reportClanCell} from '../public/js/views/reports.js';
test('report clan identity uses valid stored badges, links, and safe fallback',()=>{
 const badge='https://api-assets.clashofclans.com/badges/70/example.png';
 const html=reportClanCell({name:'<Clan>',badgeUrls:{medium:badge}},'war/1');
 assert.match(html,/src="https:\/\/api-assets\.clashofclans\.com\/badges\/70\/example\.png"/);
 assert.match(html,/war%2F1/);
 assert.match(html,/clan-card-identity/);
 assert.match(html,/&lt;Clan&gt;/);
 assert.doesNotMatch(reportClanCell({name:'Clan',badgeUrls:{small:'https://example.com/wrong.png'}}),/<img/);
 assert.match(reportClanCell(null,null,'CWL'),/CWL/);
});

import {recordAccuracy,probBar,probLegend} from '../public/js/views/warParts.js';
test('prediction report rates most likely outcomes independently of score and renders actual result marker',()=>{
 const pre={pWin:.6,pDraw:.1,pLoss:.3,outcome:'win'};
 const result=recordAccuracy([{pre,result:'loss'},{pre,result:'win'}]);
 assert.equal(result.hits,1);
 assert.ok(Math.abs(result.given-.45)<1e-10);
 assert.ok(Math.abs(result.brier-.56)<1e-10);
 assert.match(probBar(pre,{result:'loss'}),/class="l hit"/);
 assert.match(probLegend(pre,'loss'),/class="hit"/);
 assert.equal(recordAccuracy([]).brier,null);
});

test('attack evidence uses the shared actual matchup and does not invent a forecast',()=>{
 const row={attacker:{tag:'#A',name:'A',townhallLevel:16,mapPosition:2},base:{tag:'#B',name:'B',townhallLevel:15,mapPosition:3},attack:{stars:2,destructionPercentage:88},verdict:'violation'};
 const cols=[{key:'verdict',label:'Status',value:()=> 'Regelverstoß'},{key:'reason',label:'Grund',value:()=> 'Belegt'}];
 const html=reportDataCard(row,cols,{variant:'attack'});
 assert.match(html,/dashboard-detail-matchup/);
 assert.match(html,/data-report-violation/);
 assert.match(html,/data-matchup-quality="unknown"/);
 assert.match(html,/2 ★/);
 assert.match(html,/Belegt/);
 assert.doesNotMatch(html,/3★/);
});

test('attack usage never duplicates available attacks in a disclosure',()=>{
 const cols=['opponent','used','available','rate'].map(key=>({key,label:key,value:r=>r[key]}));
 const html=reportDataCard({opponent:'Sample Rival Yonder',used:'53/60',available:60,rate:'88.3%'},cols,{variant:'usage'});
 assert.match(html,/53\/60/);
 assert.match(html,/88.3%/);
 assert.doesNotMatch(html,/analysis-toggle|available|<template>/);
});
