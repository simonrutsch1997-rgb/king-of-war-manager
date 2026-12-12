import test from 'node:test';
import assert from 'node:assert/strict';
import {displayedCwSlots,resolveCwSlot} from '../public/js/cw-live-targets.js';
import {memberLiveTasks,visibleMemberTasks,openMemberTaskCount} from '../public/js/member-live-dashboard.js';
import {splitMemberTasks,taskHtml,cwSuggestionKey,visibleTaskCards} from '../public/js/views/memberLiveDashboard.js';
import {cwMatchupListHtml} from '../public/js/views/cwMatchupList.js';
import {targetChangeScope} from '../public/js/member-target-notifications.js';
const now=Date.now(),coc=t=>new Date(t).toISOString().replace(/[-:]/g,'');
const p=(tag,pos)=>({tag,name:tag,townhallLevel:16,mapPosition:pos});
const make=phase=>({id:'w-personal',kind:'regular',state:phase,teamSize:3,attacksPerMember:2,startTime:coc(now+(phase==='preparation'?3600000:-3600000)),endTime:coc(now+86400000),clan:{tag:'#OWN',attacks:0,members:[p('#P',1),p('#Q',2),p('#R',3)]},opponent:{tag:'#ENEMY',members:[p('#A',1),p('#B',2),p('#C',3)]}});
const odds=(tag,th,target,targetTag)=>{const distribution=targetTag==='#A'?[0,0,0,1]:targetTag==='#B'?[0,0,.2,.8]:[0,.2,.3,.5];return {distribution,p3:distribution[3],mu:distribution.reduce((s,v,i)=>s+v*i,0)};};
const slot=target=>({target,manual:!!target,locked:!!target});
const plan=(a,b)=>({slots:{'#P':[slot(a),slot(b)]},rules:{firstAttack:'assigned',secondAttack:b?'assigned':'free'},updatedAt:new Date(now-100000).toISOString()});
const task=(w,stored)=>memberLiveTasks({tag:'#P',clanTag:'#OWN',wars:[w],plans:stored?{[w.id]:stored}:{},plansState:'ok',now,oddsFor:()=>odds})[0];
for(const phase of ['preparation','inWar'])for(const [label,a,b,dismissible] of [['two fixed','#A','#B',0],['one fixed','#A',null,1],['two free',null,null,2]])test(phase+' '+label,()=>{
 const w=make(phase),stored=a||b?plan(a,b):null,t=task(w,stored);
 const cards=splitMemberTasks(visibleMemberTasks([t],now));
 assert.equal(cards.length,2);
 assert.ok(cards.every(c=>c.taskSlot.tag));
 assert.notEqual(cards[0].taskSlot.tag,cards[1].taskSlot.tag);
 assert.equal(cards.filter(c=>cwSuggestionKey(c)).length,dismissible);
 assert.equal(cards.filter(c=>taskHtml(c,{odds,now}).includes('data-cw-dismiss=')).length,dismissible);
 const {plan:display,slots,recommendations}=displayedCwSlots(w,stored,odds,now);
 assert.deepEqual(cards.map(c=>c.taskSlot.tag),[0,1].map(i=>resolveCwSlot(w,w.clan.members[0],display,slots,recommendations,i,now).id));
 const html=cwMatchupListHtml(w,{stored,odds,tag:'#P',phase});
 const own=html.split('data-own-matchup').slice(1,3);
 for(let i=0;i<2;i++)assert.ok(own[i].includes('data-war-enemy="'+cards[i].taskSlot.tag+'"'));
 assert.equal(targetChangeScope(cards[0]),'cw:w-personal:1');
 assert.equal(targetChangeScope(cards[1]),'cw:w-personal:2');
 const dismissals=Object.fromEntries(cards.map(c=>[JSON.stringify([c.id,c.taskSlot.slot]),c.taskSlot.tag]));
 assert.equal(visibleTaskCards(cards,dismissals).length,2-dismissible);
 if(phase==='inWar')assert.equal(openMemberTaskCount(cards,now),2);
 const second=cards[1];if(cwSuggestionKey(second))assert.equal(visibleTaskCards([{...second,taskSlot:{...second.taskSlot,tag:'#OTHER'}}],dismissals).length,1);
 assert.equal((taskHtml(t,{odds,insideWar:true,now}).match(/data-personal-matchup/g)||[]).length,2);
});
test('observed attack removes the first task and never suggests the same target to that player',()=>{
 const w=make('inWar');w.clan.members[0].attacks=[{order:1,defenderTag:'#A',stars:2,destructionPercentage:90}];w.clan.attacks=1;
 const t=task(w,null),cards=splitMemberTasks([t]);assert.equal(cards.length,1);assert.equal(cards[0].taskSlot.slot,2);assert.notEqual(cards[0].taskSlot.tag,'#A');
 w.clan.members[0].attacks.push({order:2,defenderTag:'#B',stars:3,destructionPercentage:100});w.clan.attacks=2;
 assert.equal(visibleMemberTasks([task(w,null)],now).length,0);
});
test('cleanup only suggests currently known eligible bases and missing evidence is not invented',()=>{
 const w=make('preparation'),stored={...plan('#A',null),rules:{firstAttack:'assigned',secondAttack:'cleanup'}};
 const cards=splitMemberTasks([task(w,stored)]);assert.equal(cards[1].taskSlot.tag,null);assert.equal(cwSuggestionKey(cards[1]),null);
 const disabled={...plan(null,null),rules:{firstAttack:'free',secondAttack:'free',recommendations:false}};
 assert.ok(splitMemberTasks([task(w,disabled)]).every(c=>!c.taskSlot.tag&&!cwSuggestionKey(c)));
});

test('published nonbinding target remains a fixed notification without creating a new rule',()=>{
 const w=make('inWar'),stored={...plan('#A','#B'),rules:{firstAttack:'free',secondAttack:'free'},slots:{'#P':[{target:'#A'},{target:'#B'}]}};
 const cards=splitMemberTasks([task(w,stored)]);
 assert.deepEqual(cards.map(c=>c.taskSlot.tag),['#A','#B']);
 assert.ok(cards.every(c=>c.taskSlot.assigned&&!c.taskSlot.confirmed&&!cwSuggestionKey(c)));
});

test('a free-slot task disappears even when the player attacks a different target',()=>{
 for(const stored of [null,plan('#A',null),{...plan(null,'#B'),rules:{firstAttack:'free',secondAttack:'assigned'}}]){
  const w=make('inWar'),before=splitMemberTasks([task(w,stored)]);
  const different=w.opponent.members.find(m=>m.tag!==before[0].taskSlot.tag);
  w.clan.members[0].attacks=[{order:1,defenderTag:different.tag,stars:2,destructionPercentage:90}];w.clan.attacks=1;
  const t=task(w,stored),cards=splitMemberTasks([t]);
  assert.deepEqual(cards.map(c=>c.taskSlot.slot),[2]);
  assert.notEqual(cards[0].taskSlot.tag,different.tag);
  const matchup=taskHtml(t,{odds,insideWar:true,now});
  assert.equal((matchup.match(/data-personal-matchup/g)||[]).length,2);
  assert.ok(matchup.includes('data-matchup-done="true"'));
  assert.ok(matchup.includes('data-dashboard-enemy="'+different.tag+'"'));
  const second=w.opponent.members.find(m=>m.tag!==different.tag);
  w.clan.members[0].attacks.push({order:2,defenderTag:second.tag,stars:3,destructionPercentage:100});w.clan.attacks=2;
  const finished=task(w,stored);
  assert.equal(visibleMemberTasks([finished],now).length,0);
  assert.equal((taskHtml(finished,{odds,insideWar:true,now}).match(/data-matchup-done="true"/g)||[]).length,2);
 }
});
test('when plan data is missing, known slots retain the common matchup layout without invented targets',()=>{
 const w=make('preparation'),t=memberLiveTasks({tag:'#P',clanTag:'#OWN',wars:[w],plansState:'error',now})[0];
 assert.equal(t.remaining,2);
 assert.equal((taskHtml(t,{odds,insideWar:true,now}).match(/data-personal-matchup/g)||[]).length,2);
 const cards=splitMemberTasks([t]);
 assert.equal(cards.length,2);
 assert.ok(cards.every(c=>taskHtml(c,{odds,now}).includes('data-personal-matchup')&&!cwSuggestionKey(c)&&!c.taskSlot.tag));
});

test('dismissal is scoped to the war and slot and cannot hide a newly binding target',()=>{
 const cards=splitMemberTasks([task(make('inWar'),null)]),first=cards[0],key=cwSuggestionKey(first);
 const persisted=JSON.parse(JSON.stringify({[key]:first.taskSlot.tag}));
 assert.deepEqual(visibleTaskCards(cards,persisted).map(c=>c.taskSlot.slot),[2]);
 for(const changed of [{...first,id:'another-war'},{...first,taskSlot:{...first.taskSlot,tag:'#NEW'}},{...first,taskSlot:{...first.taskSlot,assigned:true,confirmed:true}},{...first,type:'CWL'}]){
  assert.equal(visibleTaskCards([changed],persisted).length,1);
 }
 for(const card of cards)assert.doesNotMatch(taskHtml(card,{odds,now}),/Erwartungswert|expected value/i);
 assert.equal(openMemberTaskCount(cards,now),2);
});
