import {test} from 'node:test';
import assert from 'node:assert/strict';
import ref from '../worker/village-reference.json' with {type:'json'};
import {villageScore,demoVillageData} from '../worker/village-score.js';
import {villageHistoryHtml} from '../public/js/views/villageHistory.js';

function complete(target){
    const data={buildings:[],traps:[]};
    for(const [id,item] of Object.entries(ref.items)){
        const cnt=item.counts[target-1],lvl=item.caps[target-1];
        if(cnt&&lvl)data[item.category==='traps'?'traps':'buildings'].push({data:Number(id),cnt,lvl});
    }
    return data;
}
const row=(data,id)=>data.buildings.find(r=>r.data===id);
const remove=(data,id)=>{data.buildings=data.buildings.filter(r=>r.data!==id);};
test('level reference contains current TH data, wall counts, and building/trap categories',()=>{
    assert.equal(ref.maxTH,19);
    assert.equal(ref.items['1000010'].counts[15],325);
    assert.equal(ref.items['1000010'].caps[15],17);
    assert.equal(ref.items['12000000'].category,'traps');
    assert.ok(Object.values(ref.items).filter(i=>i.category==='defenses').length>15);
});
test('fresh TH15 with previous TH fully upgraded receives 100%; excess levels cannot hide missing levels',()=>{
    const data=complete(14);
    assert.equal(villageScore(data,15).score,100);
    row(data,1000008).lvl=1;
    row(data,1000009).lvl=100;
    const score=villageScore(data,15);
    assert.ok(score.categories.defenses.score<100);
    assert.equal(score.categories.buildings.score,100);
    assert.equal(score.categories.walls.score,100);
    assert.equal(score.categories.traps.score,100);
});
test('new TH17 merged defenses and Eagle removal do not penalize a maxed previous TH',()=>{
    const data=complete(16);
    remove(data,1000008);
    remove(data,1000031);
    row(data,1000009).cnt=2;
    row(data,1000084).cnt=3;
    row(data,1000085).cnt=3;
    data.buildings.push({data:1000079,lvl:1,cnt:1});
    assert.equal(villageScore(data,17).categories.defenses.score,100);
    row(data,1000084).lvl=0;
    assert.ok(villageScore(data,17).categories.defenses.score<100);
});
test('newly unlocked low-level walls cannot lower previous-TH score; missing existing walls do',()=>{
    const data=complete(13);
    data.buildings.push({data:1000010,cnt:25,lvl:1});
    assert.equal(villageScore(data,14).categories.walls.score,100);
    row(data,1000010).cnt-=50;
    assert.ok(villageScore(data,14).categories.walls.score<100);
});
test('missing traps export is unknown instead of zero or false overall rating',()=>{
    const data=complete(14);delete data.traps;
    const result=villageScore(data,15);
    assert.equal(result.categories.traps.score,null);
    assert.equal(result.score,null);
    assert.equal(villageScore(data,20),null);
    const html=villageHistoryHtml({snapshots:[{exportedAt:'2026-12-09T12:00:00Z',th:15,progress:result}]});
    assert.match(html,/offense-categories/);
    assert.match(html,/var\(--good\)/);
    assert.match(html,/var\(--muted\)/);
    assert.doesNotMatch(html,/Levelsumme/);
});

test('demo export includes all known prior-TH categories',()=>{
    const p=villageScore(demoVillageData('#PQL',17),17);
    assert.ok(p.score>=60&&p.score<100);
    assert.ok(Object.values(p.categories).every(c=>Number.isFinite(c.score)));
});
