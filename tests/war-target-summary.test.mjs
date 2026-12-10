import test from 'node:test';
import assert from 'node:assert/strict';
import {targetSummaryHtml} from '../public/js/views/warPlanCard.js';
test('assigned enemy summary shows war evidence and escapes names',()=>{
 const own={townhallLevel:15,attacks:[{defenderTag:'#A'}]};
 const war={teamSize:1,clan:{attacks:1,members:[own]},opponent:{name:'Enemy',members:[{tag:'#A',name:'<enemy>',mapPosition:1,townhallLevel:16,bestOpponentAttack:{stars:2,destructionPercentage:90}}]}};
 const html=targetSummaryHtml(war,own,['#A']);
 assert.match(html,/&lt;enemy&gt;/);assert.match(html,/90%/);assert.match(html,/\+1 RH/);assert.match(html,/Erledigt/);
 assert.equal(targetSummaryHtml(war,null,['#A']),'');
});
