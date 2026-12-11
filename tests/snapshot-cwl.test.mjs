import {test} from 'node:test';
import assert from 'node:assert/strict';
import {replayWar} from '../worker/snapshot-cwl.js';
import {warPhase} from '../public/js/util.js';
const now=Date.parse('2026-12-11T13:00:00Z');
const fixture=()=>({teamSize:2,state:'warEnded',clan:{members:[{tag:'#A',attacks:[{order:1,defenderTag:'#B',stars:3,destructionPercentage:100},{order:15,defenderTag:'#C',stars:2,destructionPercentage:80}]}]},opponent:{members:[{tag:'#B',attacks:[]},{tag:'#C',attacks:[]}]}});
test('replay keeps day three active, recalculates observed scores and clears preparation',()=>{
  const active=replayWar(fixture(),3,now),prep=replayWar(fixture(),4,now);
  assert.equal(warPhase(active,now),'inWar');assert.equal(warPhase(prep,now),'preparation');
  assert.equal(active.clan.attacks,1);assert.equal(active.clan.stars,3);assert.equal(active.clan.destructionPercentage,50);
  assert.equal(prep.clan.attacks,0);assert.equal(prep.clan.stars,0);
  assert.equal(warPhase(replayWar(fixture(),2,now),now),'ended');
});
