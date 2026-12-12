import test from 'node:test';
import assert from 'node:assert/strict';
import {targetSummaryHtml} from '../public/js/views/warPlanCard.js';
test('assigned enemy summary shows war evidence and escapes names',()=>{
 const own={townhallLevel:15,attacks:[{defenderTag:'#A'}]};
 const war={teamSize:1,clan:{attacks:1,members:[own]},opponent:{name:'Enemy',members:[{tag:'#A',name:'<enemy>',mapPosition:1,townhallLevel:16,bestOpponentAttack:{stars:2,destructionPercentage:90}}]}};
 const html=targetSummaryHtml(war,own,['#A']);
 assert.match(html,/&lt;enemy&gt;/);assert.match(html,/90%/);assert.match(html,/\+1 TH/);assert.match(html,/Erledigt/);
 assert.equal(targetSummaryHtml(war,null,['#A']),'');
});
test('full member plan remains open and uses identical difficulty model',async()=>{
 const {memberPlanHtml,targetDifficulty}=await import('../public/js/views/warPlanCard.js');
 const m={tag:'#M',name:'Member',mapPosition:1,townhallLevel:15},e={tag:'#E',name:'Enemy',mapPosition:2,townhallLevel:16};
 const odds=()=>({p3:.65,mu:2.7});
 const html=memberPlanHtml({state:"preparation",teamSize:1,attacksPerMember:2,clan:{members:[m]},opponent:{members:[e]}},{slots:{'#M':[{target:'#E',locked:false,manual:false},{target:null,locked:false,manual:false}]},rules:{firstAttack:'assigned',secondAttack:'free'}},odds);
 assert.doesNotMatch(html,/<details/);assert.match(html,/TH 15/);assert.match(html,/TH 16/);assert.match(html,/65% 3★/);assert.match(html,/badge win/);
 assert.equal(targetDifficulty(m,e,odds).tone,'win');
});
