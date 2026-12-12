import test from 'node:test';
import assert from 'node:assert/strict';
import {optionHtml,choiceBadge,choiceGradeTone} from '../public/js/select-options.js';
import {select} from '../public/js/ui.js';
import {cwlTargetMenu,cwlSwapMenu} from '../public/js/views/cwlPlanner.js';
import {raidMembershipTone} from '../public/js/views/raids.js';

test('native options retain values, selection, disabled state and semantic labels',()=>{
 const html=select('example','Example',[{value:'all',label:'All'},{value:'<x>',label:'<name>',tone:'loss',disabled:true}],'<x>');
 assert.match(html,/<option value="all">All<\/option>/);
 assert.match(html,/<option value="&lt;x&gt;" selected data-choice-tone="loss" disabled>&lt;name&gt;<\/option>/);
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

test('membership status never marks a missing or incomplete roster as a departure',async()=>{
 const {membershipStatus,membershipTone}=await import('../public/js/membership-status.js');
 assert.equal(membershipStatus('#A',null,false),'Kaderstand offen');
 assert.equal(membershipStatus('#A',{members:2,memberList:[{tag:'#B'}]},true),'Kaderstand offen');
 const clan={members:1,memberList:[{tag:'#B'}]};
 assert.equal(membershipStatus('#B',clan,true),'Im Clan');
 assert.equal(membershipStatus('#A',clan,true),'Ausgetreten');
 assert.equal(membershipTone(membershipStatus('#A',clan,false)),'draw');
});
test('actual shared popup keeps status, selection and disabled options separate',async()=>{
 const {dropdownRowsHtml}=await import('../public/js/dropdown.js');
 const options=[{value:'a',label:'<Player>',status:'Ausgetreten',tone:'loss'},{value:'b',label:'Active',tone:'win',disabled:true},{value:'c',label:'All'}];
 const html=dropdownRowsHtml(options,['a'],'test',0);
 assert.match(html,/data-value="a" aria-selected="true"/);
 assert.match(html,/&lt;Player&gt;.*data-choice-tone="loss".*Ausgetreten/);
 assert.match(html,/data-value="b" aria-selected="false" aria-disabled="true"/);
 assert.equal((html.match(/choice-tone-dot/g)||[]).length,2);
 assert.equal((html.match(/choice-selection/g)||[]).length,3);
 assert.match(optionHtml(options[0],'a'),/data-choice-label="&lt;Player&gt;" data-choice-status="Ausgetreten"/);
});

test('closed select stays neutral regardless of status while open rows retain badges',async()=>{
 const {readFileSync}=await import('node:fs');
 const css=readFileSync(new URL('../public/css/app.css',import.meta.url),'utf8');
 assert.doesNotMatch(css,/\.select:has\(option:checked|\.select option\[data-choice-tone/);
 assert.match(css,/\.select, \.select option \{ background-color:var\(--surface\); color:var\(--text\); \}/);
 const html=optionHtml({value:'ex',label:'Player',status:'Ausgetreten',tone:'loss'},'ex');
 assert.match(html,/>Player · Ausgetreten<\/option>/);
 assert.doesNotMatch(html,/●|choice-tone-dot/);
});
