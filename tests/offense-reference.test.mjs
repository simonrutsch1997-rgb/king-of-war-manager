import {test} from 'node:test';
import assert from 'node:assert/strict';
import {makeReference} from '../scripts/update-offense-reference.mjs';

const build='20.1.1';
const makeData=()=>{
    const item=(name,records,facts={})=>({name,tables:[{records}],facts});
    const dataset=entries=>({game_build:build,entries});
    return {
        townhalls:dataset(Array.from({length:20},(_,i)=>({name:'Town Hall '+(i+1)}))),
        buildings:dataset([item('Blacksmith',[{level:1,town_hall:8},{level:2,town_hall:10}])]),
        troops:dataset([item('Old Troop',[{level:1,town_hall:3}]),item('New Troop',[{level:1,town_hall:19},{level:2,town_hall:20}]),item('Super Troop',[{level:1,town_hall:null}])]),
        spells:dataset([item('Spell',[{level:1,town_hall:5}])]),
        heroes:dataset([item('Hero',[{level:1,town_hall:7},{level:2,town_hall:8}])]),
        pets:dataset([item('Pet',[{level:1,town_hall:14}])]),
        equipment:dataset([item('New Gear',[{level:1,blacksmith:1},{level:2,blacksmith:2}],{Hero:'Hero'})])
    };
};
test('reference generator dynamically includes new items and Town Hall levels',()=>{
    const result=makeReference(makeData());
    assert.equal(result.build,build);
    assert.deepEqual(result.categories.troops['New Troop'].caps.slice(17),[0,1,2]);
    assert.ok(!result.categories.troops['Super Troop']);
    assert.equal(result.categories.equipment['New Gear'].caps[7],1);
    assert.equal(result.categories.equipment['New Gear'].caps[9],2);
});
test('inconsistent upstream versions or lost coverage cannot replace the last known reference',()=>{
    const data=makeData(),previous=makeReference(data);
    data.pets.game_build='20.1.0';
    assert.throws(()=>makeReference(data,previous),/inconsistent pets/);
    data.pets.game_build=build;
    data.troops.entries=data.troops.entries.slice(1);
    assert.throws(()=>makeReference(data,previous),/coverage decreased/);
});
