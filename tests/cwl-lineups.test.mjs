import {test} from 'node:test';
import assert from 'node:assert/strict';
import {roundComparison,lineupPlayerHtml} from '../public/js/views/cwlLineups.js';
import {leagueSimulationHtml} from '../public/js/views/cwlSimulation.js';
import {readFileSync} from 'node:fs';

const planned=[{tag:'#A',name:'A',th:15},{tag:'#B',name:'B',th:17}];
const scenarios=[{tag:'#X',name:'First',players:[{tag:'#X1',name:'X1',th:14},{tag:'#X2',name:'X2',th:18}]},{tag:'#Y',name:'Second',players:[{tag:'#Y1',name:'Y1',th:16},{tag:'#Y2',name:'Y2',th:15}]}];

test('forecast shows one concrete candidate next to all own slots, sorted by TH',()=>{
    const r=roundComparison({fixed:false,scenarios},planned,3,'#Y');
    assert.equal(r.mode,'forecast');
    assert.equal(r.opponent.tag,'#Y');
    assert.deepEqual(r.rows.map(x=>[x.ours?.tag,x.enemy?.tag]),[['#B','#Y1'],['#A','#Y2'],[undefined,undefined]]);
    assert.equal(r.candidates.length,2);
    assert.equal(roundComparison({fixed:false,scenarios},[],2,'#old').opponent.tag,'#X');
});

test('recorded lineups supersede projections, preserving real map position and historical TH',()=>{
    const r=roundComparison({fixed:true,scenarios,war:{state:'inWar',clan:{members:[
        {tag:'#A',name:'A',townhallLevel:14,mapPosition:2},{tag:'#B',name:'B',townhallLevel:16,mapPosition:1}
    ]},opponent:{tag:'#Z',name:'Actual',members:[{tag:'#Z2',name:'Z2',townhallLevel:17,mapPosition:2}]}}},planned,2,'#Y');
    assert.equal(r.mode,'partial');
    assert.equal(r.candidates.length,0);
    assert.equal(r.opponent.tag,'#Z');
    assert.deepEqual(r.rows.map(x=>[x.ours?.th,x.enemy?.tag]),[[16,undefined],[14,'#Z2']]);
});

test('no known opponents never fabricates player names or TH and completed missing war is not forecast',()=>{
    const r=roundComparison({fixed:false,scenarios:[]},planned,2);
    assert.equal(r.mode,'unknown');
    assert.equal(r.enemyCount,0);
    assert.ok(r.rows.every(x=>!x.enemy));
    assert.equal(roundComparison({fixed:true,scenarios},planned,2).mode,'unknown');
    assert.match(lineupPlayerHtml({name:'<script>',th:17,tag:'#A'},{own:true,core:true}),/&lt;script&gt;/);
    assert.doesNotMatch(lineupPlayerHtml({name:'Unknown'}),/Town_Hall1/);
    const ui=readFileSync(new URL('../public/js/views/cwlPlanner.js',import.meta.url),'utf8');
    assert.match(ui,/roundComparison\(active,rm,draft.teamSize,opponentChoice\[active.round\]/);
    assert.match(ui,/cwlOpponentChoice.*draw\(\).*return;\}/);
});

test('league projection shares the standard clan badge, link, table and highlight styles',()=>{
    const stats={mean:1,lo:1,hi:2};
    const sim={sims:1200,observedMatches:2,possibleMatches:28,scheduleScenarios:5,complete:true,standings:[{tag:'#A',name:'Old',rank:stats,stars:stats,pFirst:.4,pTop3:.9,progress:[stats]},{tag:'#B',name:'Other',rank:stats,stars:stats,pFirst:.6,pTop3:1,progress:[stats]}]};
    const html=leagueSimulationHtml(sim,'#A',[{tag:'#A',name:'King & War',badgeUrls:{small:'https://api-assets.clashofclans.com/badges/70.png'}},{tag:'#B',name:'Other',badgeUrls:{small:'javascript:bad'}}],'2026-12');
    assert.equal((html.match(/class="table"/g)||[]).length,2);
    assert.equal((html.match(/class="cell-player clan-card-identity scout-clan-link"/g)||[]).length,4);
    assert.match(html,/King &amp; War/);
    assert.match(html,/api-assets\.clashofclans\.com\/badges\/70\.png/);
    assert.match(html,/#\/clans\/A\/2026-12/);
    assert.doesNotMatch(html,/javascript:bad/);
    assert.match(html,/cwl-projection-kpis/);
});

test('live CWL roster positions can exceed team size without creating extra slots or losing players',()=>{
    const positions=[20,29,3,15,4,18,42,10,2,1,11,31,13,12,26];
    const make=(prefix,ps)=>ps.map((mapPosition,i)=>({tag:prefix+i,name:prefix+i,townhallLevel:15,mapPosition}));
    const ours=make('#A',positions),enemy=make('#B',[18,1,6,17,8,3,13,5,14,2,15,16,11,7,4]);
    const round={fixed:true,war:{state:'warEnded',clan:{members:ours},opponent:{members:enemy}}};
    const c=roundComparison(round,[],15);
    assert.equal(c.rows.length,15);
    assert.equal(c.ourCount,15);
    assert.equal(c.enemyCount,15);
    assert.equal(c.compacted,true);
    assert.deepEqual(c.rows.map(r=>r.position),Array.from({length:15},(_,i)=>i+1));
    for(const [side,members] of [['ours',ours],['enemy',enemy]]){
        assert.deepEqual(c.rows.map(r=>r[side].tag),members.slice().sort((a,b)=>a.mapPosition-b.mapPosition).map(m=>m.tag));
    }
    assert.equal(c.rows.at(-1).ours.mapPosition,42);
    assert.match(lineupPlayerHtml(c.rows.at(-1).ours,{showPosition:true,position:15}),/#15/);
    assert.doesNotMatch(lineupPlayerHtml(c.rows.at(-1).ours,{showPosition:true,position:15}),/#42/);
    const valid30=make('#C',Array.from({length:30},(_,i)=>i+1));
    const d=roundComparison({fixed:true,war:{clan:{members:valid30},opponent:{members:valid30}}},[],30);
    assert.equal(d.rows.length,30);
    assert.equal(d.compacted,false);
});

test('unexpected oversized predictions and repeated positions cannot inflate the table',()=>{
    const players=Array.from({length:30},(_,i)=>({tag:'#P'+i,th:18-i%5}));
    const c=roundComparison({fixed:false,scenarios:[{tag:'#X',players}]},players,15);
    assert.equal(c.rows.length,15);
    assert.equal(c.ourCount,15);
    assert.equal(c.enemyCount,15);
    const members=[{tag:'#A',mapPosition:1,th:16},{tag:'#B',mapPosition:1,th:15}];
    const d=roundComparison({fixed:true,war:{clan:{members},opponent:{members}}},[],15);
    assert.equal(d.ourCount,2);
    assert.equal(d.rows[1].ours.tag,'#B');
});

test('historical CWL war detail shows compacted positions on both sides',async()=>{
 const {matchupRow}=await import('../public/js/views/war.js');
 const m={tag:'#A',name:'Own',mapPosition:19,townhallLevel:15},e={tag:'#B',name:'Enemy',mapPosition:7,townhallLevel:15};
 const html=matchupRow(m,e,null,{phase:'ended',position:7,compacted:true});
 assert.match(html,/Kadervergleich|Aufstellung/);
 assert.equal((html.match(/#7 · TH 15/g)||[]).length,2);
 assert.doesNotMatch(html,/#19/);
 assert.match(html,/Own/);
 assert.doesNotMatch(html,/Basis nicht erfasst/);
});
test('preparation uses actual map positions only when the planned participants match the game',()=>{
 const war={state:'preparation',clan:{members:[{tag:'#A',townhallLevel:15,mapPosition:1},{tag:'#B',townhallLevel:17,mapPosition:2}]},opponent:{members:[{tag:'#X',townhallLevel:17,mapPosition:1},{tag:'#Y',townhallLevel:15,mapPosition:2}]}};
 const matching=roundComparison({fixed:false,war},planned,2);
 assert.deepEqual(matching.rows.map(r=>r.ours.tag),['#A','#B']);
 const changed=roundComparison({fixed:false,war},[{tag:'#C',th:18},planned[0]],2);
 assert.deepEqual(changed.rows.map(r=>r.ours.tag),['#C','#A']);
});

test('round clan badge uses actual or group clan metadata and omits unknown opponents',async()=>{
    const {roundClanBadge}=await import('../public/js/views/cwlLineups.js');
    const badge='https://api-assets.clashofclans.com/badges/test.png';
    assert.match(roundClanBadge({tag:'#A',badgeUrls:{small:badge}}),/badges\/test\.png/);
    assert.match(roundClanBadge({tag:'#A'},[{tag:'#A',badgeUrls:{small:badge}}]),/badges\/test\.png/);
    assert.equal(roundClanBadge(null), '');
    assert.equal(roundClanBadge({tag:'#B'},[{tag:'#A',badgeUrls:{small:badge}}]), '');
});

test('season forecast separates KPIs, ranking table and progression and displays rank probabilities',()=>{
 const stat={mean:2,lo:1,hi:3};
 const sim={sims:1200,observedMatches:5,possibleMatches:28,scheduleScenarios:3,complete:true,standings:[{tag:'#A',name:'Own',rank:stat,stars:stat,pFirst:.25,pTop3:.8,rankProbabilities:[.25,.5,.25],progress:[stat]}]};
 const html=leagueSimulationHtml(sim,'#A',[],'2026-12');
 assert.match(html,/Wahrscheinlichkeit je Platzierung/);
 assert.equal((html.match(/class="card cwl-forecast-section"/g)||[]).length,3);
 assert.match(html,/width:50%/);
 assert.match(html,/polygon/);
});
