import {test} from 'node:test';
import assert from 'node:assert/strict';
import {optimizeWarTargets} from '../public/js/views/warPlanCard.js';
import {matchupRow} from '../public/js/views/war.js';
const war={clan:{members:[{tag:'#A',name:'A',townhallLevel:15,mapPosition:1},{tag:'#B',name:'B',townhallLevel:14,mapPosition:2}]},opponent:{members:[{tag:'#X',name:'X',townhallLevel:15,mapPosition:1},{tag:'#Y',name:'Y',townhallLevel:14,mapPosition:2}]}};
const odds=(a,_,__,b)=>({mu:((a==='#A'&&b==='#Y')||(a==='#B'&&b==='#X'))?3:1,p3:.2});
test('optimal unique first targets maximize total expected stars, without assigning opted-out members',()=>{
 assert.deepEqual([...optimizeWarTargets(war,[],odds)],[['#X','#B'],['#Y','#A']]);
 assert.equal([...optimizeWarTargets(war,['#A'],odds).values()].filter(Boolean).length,1);
});
test('mirror comparison renders odds in both directions and opens opponent profile',()=>{
 const html=matchupRow(war.clan.members[0],war.opponent.members[0],odds);
 assert.equal((html.match(/20% 3★/g)||[]).length,2);
 assert.match(html,/data-enemy-profile="#X"/);
});
import {mirrorOwners,moveSelected,mirrorSelected,planFromOwners,baseOwners} from '../public/js/warPlan.js';
test('selected movement swaps occupied bases and mirror reset reverses it',()=>{
 const start=mirrorOwners(war);
 const moved=moveSelected(war,start,new Set(['#A']),[], -1);
 assert.deepEqual([...moved.owners],[['#X','#B'],['#Y','#A']]);
 assert.deepEqual([...baseOwners(war,{...planFromOwners(war,[],moved.owners),optedOut:[]})],[...moved.owners]);
 const reset=mirrorSelected(war,moved.owners,new Set(['#A']),[]);
 assert.deepEqual([...reset.owners],[...start]);
});
