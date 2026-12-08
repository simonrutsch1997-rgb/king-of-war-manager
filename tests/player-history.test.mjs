import {test} from 'node:test';
import assert from 'node:assert/strict';
import {archiveAttack,archiveChange,archivePages} from '../worker/player-history.js';
const tag='#PQL',sample={war_id:'a',warEndTime:'2026-12-01T10:00:00Z',warType:'random',attackingClanTag:'#PQL',defendingClanTag:'#YYY',attackerTag:tag,attackerTownhall:16,defenderTownhall:17,defenderTag:'#YQL',stars:2,destructionPercentage:91,attackOrder:1,duration:150};
test('archived data accepts verified attack shape and rejects defense, friendly and invalid records',()=>{
    const a=archiveAttack(sample,tag);
    assert.equal(a.date,'2026-12-01T10:00:00.000Z');assert.equal(a.kind,'CW');
    assert.equal(a.target,17);assert.equal(a.stars,2);
    assert.equal(archiveAttack({...sample,warType:'cwl'},tag).kind,'CWL');
    for(const override of [{attackerTag:'#YYY'},{warType:'friendly'},{stars:3},{warEndTime:'bogus'}])assert.equal(archiveAttack({...sample,...override},tag),null);
    assert.equal(archiveChange({time:sample.warEndTime,type:'hero',item:{name:'Barbarian King'},previous:90,current:91}).category,'heroes');
    assert.equal(archiveChange({time:sample.warEndTime,type:'builder_troop',previous:1,current:2}),null);
    assert.equal(archiveChange({time:sample.warEndTime,type:'pet',item:{name:'Mighty Yak'},previous:1,current:2}),null);
});
test('archive follows time cursor, deduplicates overlap and marks failed continuation',async()=>{
    const older={...sample,war_id:'b',warEndTime:'2026-11-30T10:00:00Z'};
    const calls=[];
    const result=await archivePages(tag,'war/attacks','warEndTime',archiveAttack,async(url,init)=>{
        calls.push(url);assert.equal(url.origin,'https://api.clashk.ing');assert.equal(init.headers.Authorization,undefined);
        return Response.json({items:calls.length===1?[sample]:calls.length===2?[sample,older]:[]});
    });
    assert.equal(result.items.length,2);assert.equal(result.truncated,false);
    assert.ok(calls[1].searchParams.has('time[before]'));
    let count=0;
    const partial=await archivePages(tag,'war/attacks','warEndTime',archiveAttack,async()=>++count===1?Response.json({items:[sample]}):new Response('',{status:429}));
    assert.equal(partial.failed,true);assert.equal(partial.truncated,true);assert.equal(partial.items.length,1);
});
