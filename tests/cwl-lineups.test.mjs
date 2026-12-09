import {test} from 'node:test';
import assert from 'node:assert/strict';
import {roundComparison,lineupPlayerHtml} from '../public/js/views/cwlLineups.js';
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
    assert.equal(r.mode,'actual');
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
    assert.match(ui,/roundComparison\(active,rm,draft.teamSize,opponentChoice\[active.round\]\)/);
    assert.match(ui,/cwlOpponentChoice.*draw\(\).*return;\}/);
});
