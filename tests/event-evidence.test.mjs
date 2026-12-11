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

import {raidTotals} from '../public/js/event-evidence.js';
import {raidTasks} from '../public/js/operational.js';
test('zero-attack rows do not inflate participant allowance across raid views',()=>{
 const roster=[...members,{tag:'#QPG',attacks:0,attackLimit:5,bonusAttackLimit:0}];
 const raid={startTime:start,endTime:end,state:'ongoing',members:roster,totalAttacks:10};
 const during=Date.parse(start)+1000;
 assert.deepEqual(raidTotals(raid),{participants:2,used:10,available:12,remaining:2});
 assert.equal(overviewRaid([raid],during).remaining,2);
 const tasks=raidTasks(raid,roster,during);
 assert.equal(tasks.remaining,7);assert.deepEqual(tasks.players.map(p=>p.tag),['#PQL','#QPG']);
 assert.deepEqual(tasks.unobserved.map(p=>p.tag),['#QPG']);
 const summary=raidParticipation({start_time:start,member_count:3,roster_tags:'#PQL,#YYY,#QPG',raid_members:JSON.stringify(roster),total_attacks:10});
 assert.equal(summary.available,12);assert.equal(summary.participationRate,2/3);
 assert.equal(raidTotals({...raid,totalAttacks:11}).remaining,null);
 assert.equal(raidTotals({...raid,members:[{...members[0],bonusAttackLimit:null},members[1]]}).remaining,null);
});

import {raidHitStatistics} from '../public/js/event-evidence.js';
test('raid district statistics require matching observed hit count',()=>{
 const member={tag:'#PQL',attacks:2};
 const hits=[{attacker:{tag:member.tag},stars:1,destructionPercent:50},{attacker:{tag:member.tag},stars:2,destructionPercent:80}];
 const raid={attackLog:[{districts:[{attacks:hits}]}]};
 assert.deepEqual(raidHitStatistics(raid,member),{stars:3,damage:65,avgStars:1.5});
 assert.deepEqual(raidHitStatistics({},member),{stars:null,damage:null,avgStars:null});
 assert.deepEqual(raidHitStatistics(raid,{...member,attacks:3}),{stars:null,damage:null,avgStars:null});
 assert.deepEqual(raidHitStatistics({}, {...member,attacks:0}),{stars:0,damage:0,avgStars:null});
});

import {gameTotals} from '../public/js/event-evidence.js';
import {overviewGames} from '../public/js/overview-events.js';
import {gamesTasks} from '../public/js/operational.js';
import {playerRows as gamePlayerRows} from '../public/js/views/games.js';
test('games detail, overview and task totals share observed deltas and reject counter resets',()=>{
 const season={start,players:[{tag:'#PQL',startValue:100,value:4100},{tag:'#YYY',startValue:100,value:10100},{tag:'#QPG',startValue:100,value:100}]};
 const totals=gameTotals(season);
 assert.deepEqual(totals,{points:14000,participants:2,bonus:2,maxed:1,known:3,recorded:3});
 assert.equal(overviewGames([season],now).points,14000);
 assert.equal(gamesTasks(season,season.players,4000).remaining,36000);
 assert.deepEqual(gamePlayerRows(season).map(p=>p.points),[4000,10000,0]);
 const broken={...season,players:[...season.players,{tag:'#PPP',startValue:100,value:90}]};
 assert.equal(gameTotals(broken).points,null);
 assert.equal(overviewGames([broken],now).participants,null);
 assert.equal(gamesTasks(broken,broken.players,4000).remaining,null);
 assert.equal(gamePlayerRows(broken).at(-1).points,null);
});

import {gamesBaseline,validGamesCounter} from '../worker/games.js';
test('collector preserves original baseline on counter decrease and rejects invalid counters',()=>{
 const before={value:5000,value_at:start};
 const baseline=gamesBaseline(before,4000,end);
 assert.deepEqual(baseline,{value:5000,at:start});
 assert.equal(gameObservation({startValue:baseline.value,startAt:baseline.at,value:4000,valueAt:end},{start,end}).points,null);
 assert.deepEqual(gamesBaseline(null,4000,end),{value:4000,at:end});
 for(const value of [-1,1.5,NaN,Infinity,null,'100'])assert.equal(validGamesCounter(value),false);
 assert.equal(validGamesCounter(0),true);
});

test('reward tiers are event-specific and reject malformed thresholds',async()=>{
 const {gameRewardTiers,validGameTiers}=await import('../public/js/event-evidence.js');
 assert.equal(gameRewardTiers({}).confirmed,false);
 assert.deepEqual(gameRewardTiers({rewardTiers:[3000,75000]}),{tiers:[3000,75000],confirmed:true});
 assert.equal(validGameTiers([5000,3000]),false);
 assert.equal(validGameTiers([3000,3000]),false);
 assert.equal(validGameTiers(['3000']),false);
});

test('completed Clan Games require a start-day roster and final counter for individual scoring',async()=>{
 const {completedGameObservation,gameTotals}=await import('../public/js/event-evidence.js');
 const season={start:'2026-11-22',end:'2026-11-28',rosterTags:['A'],players:[{tag:'A',startValue:80,value:80,startAt:'2026-11-21',valueAt:'2026-11-29'}]};
 assert.equal(completedGameObservation(season,'A').points,0);
 assert.equal(completedGameObservation({...season,end:null},'A'),null);
 assert.equal(completedGameObservation({...season,rosterTags:null},'A'),null);
 assert.equal(completedGameObservation({...season,rosterTags:[]},'A'),null);
 assert.equal(completedGameObservation({...season,players:[{...season.players[0],valueAt:'2026-11-26'}]},'A'),null);
 assert.equal(gameTotals({players:[]}).points,null);
});

test('event reward limits, partial roster and historical players share canonical evidence',async()=>{
 const {gameRewardConfig,gameEventSummary,gameRuleTarget}=await import('../public/js/event-evidence.js');
 const {eventPlayerRows}=await import('../public/js/views/games.js');
 const s={season:'2026-11',start:'2026-11-22',end:'2026-11-28',rosterTags:['#A','#B','#C'],rewardTiers:[3000,50000],bonusPoints:2500,maxPoints:5000,
 players:[{tag:'#A',name:'A',townHall:15,startValue:100,value:3100,startAt:'2026-11-21',valueAt:'2026-11-29'},{tag:'#B',name:'B',townHall:17,startValue:100,value:100,startAt:'2026-11-21',valueAt:'2026-11-29'}]};
 assert.equal(gameRewardConfig(s).limitsConfirmed,true);
 assert.equal(gameRuleTarget(s,6000),5000);
 const m=gameEventSummary(s);
 assert.equal(m.observedPoints,3000);assert.equal(m.observedBonus,1);assert.equal(m.partial,true);
 assert.equal(m.playedEligible,1);assert.equal(m.knownEligible,2);assert.equal(m.rosterCount,3);
 const rows=eventPlayerRows(s,[{tag:'#A',name:'A',townHallLevel:15},{tag:'#C',name:'C',townHallLevel:14}],{});
 assert.deepEqual(rows.map(x=>x.tag),['#A','#C','#B']);
 assert.equal(rows[1].points,null);assert.equal(rows[2].inClan,false);assert.equal(rows[2].townHall,17);
 assert.equal(gameObservation({...s.players[0],value:7000},s).points,null);
 assert.equal(cgParticipation({...s,endConfirmed:false}),null);
});

test('live late or incomplete baselines are not treated as open personal targets',()=>{
 const s={start,players:[{tag:'#A',startValue:100,value:100,startAt:start,valueAt:end},{tag:'#B',startValue:100,value:1100,startAt:'2026-11-01',valueAt:end}]};
 const result=gamesTasks(s,[{tag:'#A'},{tag:'#B'}],4000);
 assert.deepEqual(result.unobserved.map(p=>p.tag),['#A']);
 assert.deepEqual(result.players.map(p=>p.tag),['#B']);
});
