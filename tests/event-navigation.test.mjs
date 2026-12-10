import {test} from 'node:test';
import assert from 'node:assert/strict';
import {eventNav,raidPlayerStats} from '../public/js/views/event-nav.js';
import {raidParticipation} from '../worker/raid-participation.js';
test('event navigation retains independent history and player statistics with raid combat',()=>{
    assert.match(eventNav('raids','combat','20261204T070000.000Z'),/href="#\/raids\/combat\/20261204T070000.000Z" aria-current="page"/);
    assert.match(eventNav('games','players'),/href="#\/games\/players" aria-current="page"/);
    assert.doesNotMatch(eventNav('games','history'),/combat/);
});
test('historical participation ignores missing rosters, includes zero attack members, excludes outsiders',()=>{
    const row=(roster,active)=>raidParticipation({start_time:'x',member_count:2,roster_tags:roster,raid_members:JSON.stringify(active.map(tag=>({tag,attacks:5,attackLimit:5,bonusAttackLimit:0}))),total_attacks:active.length*5});
    const result=raidPlayerStats([row('#A,#B',['#A','#C']),row('#B,#C',['#C']),row(null,['#A'])]);
    assert.deepEqual(result.get('#A'),{eligible:1,played:1});
    assert.deepEqual(result.get('#B'),{eligible:2,played:0});
    assert.deepEqual(result.get('#C'),{eligible:1,played:1});
});
