import test from 'node:test';
import assert from 'node:assert/strict';
import {raidPlayerEvidence,gameObservation} from '../public/js/event-evidence.js';
import {raidParticipation} from '../worker/raid-participation.js';
import {overviewRaid} from '../public/js/overview-events.js';
import {cgParticipation} from '../public/js/overview-management.js';
const start='2026-12-04T07:00:00Z',end='2026-12-07T07:00:00Z',now=Date.parse(end)+1000;
const members=[{tag:'#PQL',attacks:4,attackLimit:5,bonusAttackLimit:1,capitalResourcesLooted:12000},{tag:'#YYY',attacks:6,attackLimit:5,bonusAttackLimit:1}];
test('raid worker and dashboard agree with independently calculated counts',()=>{
 const raid={startTime:start,endTime:end,state:'ended',members,totalAttacks:10};
 const summary=raidParticipation({start_time:start,member_count:2,roster_tags:'#PQL,#QPG',raid_members:JSON.stringify(members),total_attacks:10});
 assert.equal(summary.participationRate,0.5);assert.equal(summary.attackUsage,10/12);
 assert.equal(overviewRaid([raid],now).remaining,2);
 assert.deepEqual(raidPlayerEvidence(raid,'#PQL',true),{eligible:true,participated:true,used:4,available:6,gold:12000});
 assert.equal(raidPlayerEvidence(raid,'#QPG',true).used,0);
 assert.equal(raidPlayerEvidence(raid,'#QPG',false).used,null);
 const broken={...raid,members:[members[0],members[0]],totalAttacks:8};
 assert.equal(raidPlayerEvidence(broken,'#PQL',true),null);
 assert.equal(overviewRaid([broken],now).participants,null);
});
test('clan game zero is only confirmed with full observation',()=>{
 const season={start,end,players:[{tag:'#PQL',startValue:100,value:100,startAt:'2026-12-03T07:00:00Z',valueAt:end},{tag:'#YYY',startValue:100,value:300,startAt:start,valueAt:end},{tag:'#QPG',startValue:100,value:100,startAt:start,valueAt:end}]};
 assert.equal(gameObservation(season.players[0],season).participated,false);
 assert.equal(gameObservation(season.players[1],season).participated,true);
 assert.equal(gameObservation(season.players[2],season).participated,null);
 assert.deepEqual(cgParticipation(season,season.players),{rate:0.5,participated:1,known:2,total:3});
});
