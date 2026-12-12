import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {subnav,routeSubnav} from '../public/js/subnav.js';
import {seg} from '../public/js/ui.js';
import {store} from '../public/js/store.js';
import {memberNav,memberSettingsNav} from '../public/js/views/member-nav.js';
import {warNav,cwlNav} from '../public/js/views/war-nav.js';
import {eventNav} from '../public/js/views/event-nav.js';

test('subnavigation has the same shared shell but correct link and button semantics',()=>{
    const routes=routeSubnav('Views <test>',[['one','#/one','<One>'],['two','#/two','Two']],'two');
    assert.match(routes,/<nav class="seg submenu member-subnav" aria-label="Views &lt;test&gt;" data-ui-subnav>/);
    assert.match(routes,/href="#\/two" aria-current="page"/);
    assert.match(routes,/&lt;One&gt;/);
    assert.equal((routes.match(/aria-current="page"/g)||[]).length,1);
    assert.doesNotMatch(routes,/<button|aria-pressed/);
    const buttons=subnav('Views',[{value:'one',label:'One'},{value:'two',label:'Two'}],'two',{id:'profile',hook:'data-profile-tab'});
    assert.match(buttons,/<div class="seg submenu member-subnav" id="profile" role="group"/);
    assert.match(buttons,/data-profile-tab="two" aria-pressed="true"/);
    assert.equal((buttons.match(/aria-pressed="true"/g)||[]).length,1);
    assert.doesNotMatch(buttons,/href=|aria-current/);
    assert.throws(()=>subnav('Mixed',[{value:'one',href:'#/one'},{value:'two'}],'one'));
});
test('segmented view switches keep binding contract; ordinary filters do not become navigation',()=>{
    const opts=[{value:'attacks',label:'Attacks'},{value:'defense',label:'Defense'}];
    assert.match(seg('tab','Perspective',opts,'defense',{submenu:true}),/data-seg="tab"[^>]*data-ui-subnav/);
    assert.match(seg('tab','Perspective',opts,'defense',{submenu:true}),/data-value="defense" aria-pressed="true"/);
    assert.doesNotMatch(seg('tab','Perspective',opts,'defense'),/data-ui-subnav/);
});
test('all route menus share the renderer while keeping current routes and role restrictions',()=>{
 for(const session of [{tag:'shared-admin',shared:true},{tag:'#ADMIN',shared:true},{tag:'#MEMBER',shared:false},{tag:'shared-guest',shared:false}]){
  store.session=session;
  const menus=[memberNav('composition'),warNav('history'),cwlNav('scorecard','2026-12'),eventNav('raids','combat','20261211'),eventNav('games','players')];
  if(session.shared)menus.push(memberSettingsNav('value'),memberNav('value'));
  for(const html of menus){
   assert.match(html,/data-ui-subnav/);
   assert.equal((html.match(/aria-current="page"/g)||[]).length,1);
  }
  assert.equal(memberNav('roster').includes('#/members/rules'),session.shared);
  assert.equal(cwlNav('standings').includes('#/cwl/planner'),session.shared);
  assert.equal(warNav('current').includes('#/wars/plan'),session.shared);
  assert.equal(!!memberSettingsNav('rules'),session.shared);
 }
 store.session=null;
});
test('profile and matchup switches no longer implement their own subnavigation renderer',()=>{
 for(const file of ['player','warMatchupRow','cwMatchupList','cwlMatchupList']){
  const s=readFileSync(new URL('../public/js/views/'+file+'.js',import.meta.url),'utf8');
  assert.match(s,file.endsWith('MatchupList')?/warComparisonHtml\(/:/subnav\(/);
  assert.doesNotMatch(s,/<nav class="seg submenu|<button type=\\?"button\\?" data-cwl-mode=/);
 }
});
