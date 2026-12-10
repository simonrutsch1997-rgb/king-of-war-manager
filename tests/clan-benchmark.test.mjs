import test from 'node:test';
import assert from 'node:assert/strict';
import {validateBenchmark,parseClanBenchmark} from '../worker/clan-benchmark.js';
import {benchmarkComparison,meanTH,recordedCombat} from '../public/js/clan-benchmark.js';
const now=Date.parse('2026-12-10');
const sample={season:'2026-11',leagues:[{name:'Crystal League III',clans:100,meanTH:14},{name:'Crystal League II',clans:50,meanTH:15}]};
test('incomplete league counts never yield a global percentile',()=>{
 const ref=validateBenchmark({...sample,complete:true},now);
 assert.equal(ref.complete,false);
 const result=benchmarkComparison(ref,'Crystal League III',[{townHallLevel:15},{townHallLevel:16}]);
 assert.equal(result.mean,15.5);assert.equal(result.delta,1.5);assert.equal(result.top,null);
 assert.equal(meanTH([{townHallLevel:15},{}]),null);
});
test('explicitly labelled saved HTML series parse without inventing scope',()=>{
 const chart=JSON.stringify({options:{labels:sample.leagues.map(x=>x.name),data:[{label:'Clans',values:[100,50]},{label:'Average Town Hall',values:[14,15]}]}});
 const ref=parseClanBenchmark(`<main data-season="2026-11"><canvas data-chart='${chart}'></canvas></main>`,now);
 assert.equal(ref.leagues.length,2);assert.equal(ref.format,null);assert.equal(ref.complete,false);
 assert.throws(()=>parseClanBenchmark('<html>no data</html>',now));
});
test('invalid duplicate tiers and future seasons are rejected',()=>{
 assert.throws(()=>validateBenchmark({...sample,leagues:[sample.leagues[0],sample.leagues[0]]},now));
 assert.throws(()=>validateBenchmark({...sample,season:'2027-01'},now));
});
test('recorded combat does not count preparation or unknown attack results',()=>{
 const war={state:'warEnded',kind:'cwl',clan:{tag:'#A',members:[{attacks:[{stars:3,destructionPercentage:100},{stars:2,destructionPercentage:80},{stars:0}]}]}};
 assert.deepEqual(recordedCombat([war,{...war,state:'preparation'}],'#A','cwl'),{attacks:2,stars:2.5,dest:90,triples:50});
 assert.equal(recordedCombat([war],'#A','cw').stars,null);
});
