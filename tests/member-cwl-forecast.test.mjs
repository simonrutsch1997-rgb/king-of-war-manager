import test from 'node:test';
import assert from 'node:assert/strict';
import {memberCwlHtml} from '../public/js/views/memberCwl.js';
test('member CWL lists scheduled opponents, forecast and actual result separately',()=>{
 const clan={tag:'#AAA'},session={tag:'#PYP'};
 const season={state:'inWar',group:{clans:[clan,{tag:'#BBB',name:'<Opponent>'}],schedule:[{round:2,clanTag:'#BBB',opponentTag:'#AAA'}]},wars:[{ours:true,round:1,state:'warEnded',clan:{stars:30},opponent:{name:'Actual',stars:27}}]};
 const forecast={rounds:[{round:2,available:true,pWin:.7,us:{mean:35},them:{mean:30}}]};
 const html=memberCwlHtml(season,clan,session,{lineups:{2:['#PYP']}},forecast);
 assert.match(html,/Runde 2 · &lt;Opponent&gt;/);assert.match(html,/70% Siegchance/);assert.match(html,/Ergebnis: 30 – 27/);assert.match(html,/Eingeplant/);
 assert.match(html,/Gegner noch nicht bekannt/);
 assert.doesNotMatch(memberCwlHtml(season,clan,session,null,null),/Prognose wird berechnet/);
});
