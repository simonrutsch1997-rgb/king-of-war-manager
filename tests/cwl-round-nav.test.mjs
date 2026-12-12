import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {cwlRoundNavHtml,cwlRoundStatus} from '../public/js/views/cwlRoundNav.js';
const now=Date.parse('2026-12-12T12:00:00Z');
const base={clan:{stars:30,destructionPercentage:90},opponent:{stars:29,destructionPercentage:92}};
const war=(state,extra={})=>({...base,state,startTime:'20261212T000000.000Z',endTime:'20261213T000000.000Z',...extra});
test('round phase uses actual results and distinguishes missing history from planning',()=>{
 for(const [input,expected] of [
  [{war:war('warEnded')},'win'],[{war:war('warEnded',{clan:{stars:10}})},'loss'],
  [{war:war('warEnded',{opponent:base.clan})},'draw'],[{war:war('inWar')},'live'],
  [{war:war('preparation')},'prep'],[{war:war('inWar',{endTime:'20261211T000000.000Z'})},'missing'],
  [{seasonEnded:true},'missing'],[{},'future']
 ]) assert.equal(cwlRoundStatus({...input,now}).tone,expected);
});
test('same markup, badge geometry slots and selection across all contexts; releases private to planner',()=>{
 const rounds=[{round:1,war:war('warEnded'),opponent:{tag:'#A',name:'<Rival>'},release:'ended'},{round:2,release:'draft'}];
 const clans=[{tag:'#A',badgeUrls:{small:'https://api-assets.clashofclans.com/badges/test.png'}}];
 const contexts={dashboard:'data-dashboard-round',overview:'data-overview-round',planner:'data-focus-round'};
 for(const [context,hook] of Object.entries(contexts)){
  const html=cwlRoundNavHtml(rounds,{selected:2,context,clans,now});
  assert.match(html,/class="seg cwl-round-tabs"/);
  assert.match(html,new RegExp(hook+'="2" aria-pressed="true"'));
  assert.match(html,/cwl-round-button round-win/);
  assert.match(html,/badges\/test\.png/);
  assert.match(html,/round-unknown/);
  assert.match(html,/&lt;Rival&gt;/);
  assert.equal((html.match(/class="cwl-round-release-state"/g)||[]).length,2);
  assert.equal(html.includes('Entwurf'),context==='planner');
  assert.equal((html.match(/aria-pressed="true"/g)||[]).length,1);
 }
});
test('all three surfaces use the central round selector and have no local renderer',()=>{
 for(const f of ['dashboardCwlRounds','cwl','cwlPlanner']){
  const code=readFileSync(new URL('../public/js/views/'+f+'.js',import.meta.url),'utf8');
  assert.match(code,/cwlRoundNavHtml\(/);
  assert.doesNotMatch(code,/class=.{0,2}seg submenu cwl-round-tabs/);
 }
 const css=readFileSync(new URL('../public/css/app.css',import.meta.url),'utf8');
 assert.doesNotMatch(css,/overview-round-tabs/);
});
