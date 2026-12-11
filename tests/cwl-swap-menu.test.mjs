import test from 'node:test';
import assert from 'node:assert/strict';
import {cwlSwapMenu} from '../public/js/views/cwlPlanner.js';
test('replacement menu exposes all four semantic ratings as selectable colored badges',()=>{
 const options=['better','neutral','tradeoff','risk'].map((grade,i)=>({x:{tag:'#'+i,name:'Player '+i,th:15},a:{grade,starDelta:0.2,marginDelta:null,rewardLeft:3}}));
 const html=cwlSwapMenu('#OUT',options);
 for(const tone of ['win','draw','warn','loss'])assert.match(html,new RegExp('badge '+tone));
 assert.equal((html.match(/data-swap-choice=/g)||[]).length,4);
 assert.match(html,/data-swap="#OUT"/);
});
test('choices use a native modal rather than overflowing the matchup card',()=>{
 const html=cwlSwapMenu('#OUT',[]);
 assert.match(html,/<dialog class="cwl-choice-dialog"/);
 assert.match(html,/data-cwl-open-choice/);
 assert.match(html,/data-cwl-close-choice/);
 assert.doesNotMatch(html,/<details/);
});
