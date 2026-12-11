import test from 'node:test';
import assert from 'node:assert/strict';
import {bonusRules,bonusBudget,rankBonuses} from '../public/js/cwl-bonus.js';
test('league and size set base, each confirmed win adds one',()=>{
    assert.deepEqual(bonusRules('Crystal League III',15),{base:2,medals:69});
    assert.deepEqual(bonusRules('Crystal League III',30),{base:4,medals:69});
    assert.equal(bonusRules('Champion League I',30),null);
    const war=(state,a,b)=>({ours:true,teamSize:15,state,clan:{stars:a},opponent:{stars:b}});
    const season={season:'2026-12',state:'inWar',group:{warLeague:{name:'Crystal League III'},rounds:Array(7)},wars:[war('warEnded',40,38),war('warEnded',30,40),war('inWar',40,20)]};
    const b=bonusBudget(season,'#OTHER');
    assert.equal(b.secured,3);assert.equal(b.max,8);assert.equal(b.complete,false);
    assert.equal(bonusBudget({...season,wars:[]},'#OTHER').secured,null);
});
test('rotation can outrank weaker core; pending is not a missed attack',()=>{
    const player=(tag,wars,attacks,stars,avgDestruction,missed=0)=>({tag,wars,attacks,stars,avgDestruction,missed,vsExpectedAvg:0});
    const result=rankBonuses([player('rotation',3,3,9,100),player('core',7,7,7,40),player('miss',7,6,18,100,1),player('pending',4,3,9,100)],7);
    assert.equal(result.find(p=>p.tag==='pending').metrics.reliability,1);
    assert.equal(result.find(p=>p.tag==='miss').eligible,false);
    assert.ok(result.findIndex(p=>p.tag==='rotation')<result.findIndex(p=>p.tag==='core'));
    assert.equal(rankBonuses([player('miss',7,6,18,100,1)],7,{excludeMissed:false})[0].eligible,true);
});

test('bonus dashboard is read-only and the former write API is retired',async()=>{
    const {readFile}=await import('node:fs/promises');
    const view=await readFile(new URL('../public/js/views/cwlBonus.js',import.meta.url),'utf8');
    const worker=await readFile(new URL('../worker/index.js',import.meta.url),'utf8');
    assert.doesNotMatch(view,/apiPost|data-bonus-auto|data-bonus-confirm|data-bonus-tag|:manual/);
    assert.match(view,/Bonus empfohlen/);
    assert.match(worker,/cwl-bonus\/.*Not found/);
});
