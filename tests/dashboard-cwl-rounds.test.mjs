import test from 'node:test';
import assert from 'node:assert/strict';
import {dashboardCwlRounds,initialDashboardRound} from '../public/js/views/dashboardCwlRounds.js';
test('dashboard selects the live round and matches each round to its own opponent, including future rounds',()=>{
 const own='#A',first={tag:'#B',name:'First'},second={tag:'#C',name:'Second'},future={tag:'#D',name:'Future'};
 const now=Date.parse('2026-12-10T12:00:00Z');
 const season={group:{clans:[first,second,future],rounds:Array(7),schedule:[{round:7,clanTag:future.tag,opponentTag:own}]},wars:[
 {round:2,state:'preparation',clan:{tag:own},opponent:second,startTime:'20261211T080000.000Z',endTime:'20261212T080000.000Z'},
 {round:1,state:'inWar',clan:{tag:own},opponent:first,startTime:'20261210T080000.000Z',endTime:'20261211T080000.000Z'}]};
 const rounds=dashboardCwlRounds(season,own,now);
 assert.equal(rounds.length,7);assert.equal(initialDashboardRound(rounds),1);
 assert.equal(rounds[0].opponent.tag,first.tag);assert.equal(rounds[1].opponent.tag,second.tag);assert.equal(rounds[6].opponent.tag,future.tag);
});
