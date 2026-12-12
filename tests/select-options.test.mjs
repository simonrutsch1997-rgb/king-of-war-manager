import test from 'node:test';
import assert from 'node:assert/strict';
import {optionHtml,choiceBadge,choiceGradeTone} from '../public/js/select-options.js';
import {select} from '../public/js/ui.js';
import {cwlTargetMenu,cwlSwapMenu} from '../public/js/views/cwlPlanner.js';
import {raidMembershipTone} from '../public/js/views/raids.js';

test('native options retain values, selection, disabled state and semantic labels',()=>{
 const html=select('example','Example',[{value:'all',label:'All'},{value:'<x>',label:'<name>',tone:'loss',disabled:true}],'<x>');
 assert.match(html,/<option value="all">All<\/option>/);
 assert.match(html,/<option value="&lt;x&gt;" selected data-choice-tone="loss" disabled>● &lt;name&gt;<\/option>/);
 assert.doesNotMatch(optionHtml({value:'a',label:'A',tone:'" injected'},'b'),/data-choice-tone/);
});
test('rich choices and plain dropdowns share semantic tones',()=>{
 for(const [grade,tone] of Object.entries(choiceGradeTone)){
  const html=choiceBadge(tone,grade);
  assert.match(html,new RegExp('data-choice-tone="'+tone+'"'));
  assert.match(html,/choice-tone-dot/);
  assert.match(optionHtml({value:grade,label:grade,tone},grade),new RegExp('data-choice-tone="'+tone+'"'));
 }
 assert.equal(raidMembershipTone('Im Clan'),'win');
 assert.equal(raidMembershipTone('Ausgetreten'),'loss');
 assert.equal(raidMembershipTone('Kaderstand offen'),'draw');
});
test('CWL target and player options have identical markings with unchanged choices',()=>{
 const grades=['better','neutral','tradeoff','risk','unknown'];
 const targets=grades.map((grade,i)=>({grade,base:{tag:'#'+i,name:'Enemy',mapPosition:i+1,townhallLevel:16},p3:.5,mu:2.5,delta:.1}));
 const swaps=grades.slice(0,4).map((grade,i)=>({a:{grade,starDelta:.1,marginDelta:null,rewardLeft:3},x:{tag:'#'+i,name:'Member',th:16}}));
 const a=cwlTargetMenu('#PLAYER',targets,'#0','mirror'),b=cwlSwapMenu('#PLAYER',swaps);
 for(const tone of ['win','draw','warn','loss'])for(const html of [a,b])assert.match(html,new RegExp('badge '+tone+' choice-tone-badge'));
 assert.match(a,/data-choice-tone="prep"/);
 assert.match(a,/data-cwl-target-choice="#0"[^>]+aria-pressed="true"/);
});
