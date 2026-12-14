import {test} from 'node:test';
import assert from 'node:assert/strict';
import {ruleDetailsHtml,managementNotesHtml} from '../public/js/views/managementDetails.js';
import {activityRows} from '../public/js/activity-model.js';
import {defaultRules} from '../public/js/activity-rules.js';
import {memberNav} from '../public/js/views/member-nav.js';
import {store} from '../public/js/store.js';
import {card} from '../public/js/views/members.js';

test('profile lists confirmed breaches first, exact eligible war and unknown values',()=>{
    const now=Date.parse('2026-12-10T12:00:00Z'), rules=defaultRules();
    rules.graceDays=0;
    for(const rule of Object.values(rules.rules))rule.enabled=false;
    rules.rules.missed={enabled:true,value:0};
    rules.rules.games={enabled:true,value:4000};
    const m={tag:'#P0Y',name:'Player',townHallLevel:17};
    const war={id:'war-test',kind:'regular',state:'warEnded',startTime:'2026-12-07T12:00:00Z',endTime:'2026-12-08T12:00:00Z',attacksPerMember:2,teamSize:1,clan:{attacks:1,stars:1,destructionPercentage:50,members:[{tag:m.tag,attacks:[{stars:3,destructionPercentage:100}]}]},opponent:{name:'Rival <Clan>',stars:2,destructionPercentage:75}};
    const [row]=activityRows({members:[m],wars:[war,{...war,id:'old',startTime:'2026-11-01T12:00:00Z',endTime:'2026-11-02T12:00:00Z'}],history:{joinedAt:{[m.tag]:{date:'2026-12-01'}}}},rules,now);
    assert.equal(row.missedWars.length,1);
    assert.equal(row.missedWars[0].missing,1);
    const html=ruleDetailsHtml(row,rules);
    assert.match(html,/management-rule-failed/);
    assert.match(html,/≤ 0/);
    assert.match(html,/href="#\/wars\/war-test"/);
    assert.match(html,/Rival &lt;Clan&gt;/);
    assert.doesNotMatch(html,/href="#\/wars\/old"/);
    assert.match(html,/badge draw/);
    assert.ok(html.indexOf('management-rule-failed')<html.indexOf('badge draw'));
});
test('private notes escape untrusted content and distinguish unavailable data',()=>{
    const html=managementNotesHtml({notes:[{kind:'warning',created_at:'2026-12-10',text:'<script>bad()</script>'}]},true);
    assert.match(html,/&lt;script&gt;/);
    assert.doesNotMatch(html,/<script>/);
    assert.doesNotMatch(managementNotesHtml({notes:[{kind:'warning',text:'secret'}]},false),/secret/);
});
test('regular members see no management tab or recommendation badge',()=>{
    const previous=store.session;
    try{
        store.session={shared:false,tag:'#P0Y'};
        assert.doesNotMatch(memberNav('roster'),/members\/assessment/);
        assert.match(memberNav('roster'),/members\/composition/);
        const m={tag:'#P0Y',name:'Player',townHallLevel:17,expLevel:1,trophies:1,role:'member'};
        assert.doesNotMatch(card(m,undefined,null,true,null,null,Date.now(),false,null,false,{state:'flagged',days:7},{recommendation:'kickReview',failures:2}),/Kick prüfen|Review removal|No activity observed/);
        store.session={shared:true};
        assert.match(memberNav('roster'),/members\/assessment/);
    }finally{store.session=previous;}
});

test('shared player violation editor renders scoped actions and preserves waived event state',async()=>{
 const {ruleViolationEditorHtml}=await import('../public/js/views/managementDetails.js');
 const settings=defaultRules();settings.rules.missed.enabled=true;
 const html=ruleViolationEditorHtml({tag:'#P0Y',ruleEvents:[{rule:'missed',event_key:'war:<test>',label:'<Rival>',waived:false},{rule:'missed',event_key:'war:old',label:'Old',waived:true}]},settings);
 assert.match(html,/data-rule-tag="#P0Y"/);assert.match(html,/data-rule-event="war:&lt;test&gt;"/);assert.match(html,/data-waived="true"/);assert.doesNotMatch(html,/<Rival>/);
});

test('partial raid usage appears once in the profile and can be waived without rewriting usage',async()=>{
 const {ruleViolationEditorHtml}=await import('../public/js/views/managementDetails.js');
 const rules=defaultRules(),tag='#A',now=Date.parse('2026-12-14T12:00Z');
 rules.rules.raids.enabled=true;
 rules.rules.games.enabled=true;
 const raid={state:'ended',startTime:'20261211T070000.000Z',endTime:'20261214T070000.000Z',rosterTags:[tag],members:[{tag,attacks:4,attackLimit:5,bonusAttackLimit:1}],totalAttacks:4};
 const data={members:[{tag}],memberDates:['2026-12-14'],raids:[raid],history:{trackingSince:'2026-12-08',joinedAt:{[tag]:{date:'2026-12-08',beforeTracking:true}}}};
 const [row]=activityRows(data,rules,now);
 assert.equal(row.status,'violation');
 assert.match(ruleDetailsHtml(row,rules),/66[.,]7% · 4\/6/);
 const html=ruleViolationEditorHtml(row,rules);
 assert.equal(html.match(/data-rule="raids"/g)?.length,1);
 assert.match(html,/2026-12-11 · 4\/6/);
 data.ruleOverrides=[{tag,rule:'raids',event_key:'raid:'+raid.startTime,action:'waive'}];
 const [after]=activityRows(data,rules,now);
 assert.equal(after.failures,0);
 assert.equal(after.raidRate,row.raidRate);
 assert.match(ruleViolationEditorHtml(after,rules),/data-waived="true"/);
});
