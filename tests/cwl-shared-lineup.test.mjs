import test from 'node:test';
import assert from 'node:assert/strict';
import {cwlMatchupListHtml,cwlTargetFor} from '../public/js/views/cwlMatchupList.js';
import {memberCwlComparison} from '../public/js/views/memberCwl.js';
import {dashboardWarDetailsHtml} from '../public/js/views/warParts.js';
const alice={tag:'#A',name:'Alice',townhallLevel:17,attacks:[{defenderTag:'#E',stars:3,destructionPercentage:100}]};
const bob={tag:'#B',name:'Bob',townhallLevel:16,attacks:[]};
const delta={tag:'#D',name:'Delta',townhallLevel:17};
const echo={tag:'#E',name:'Echo',townhallLevel:16};
const clan={tag:'#O',name:'Own',members:[alice,bob],attacks:1};
const opponent={tag:'#R',name:'Rival',members:[delta,echo],attacks:0};
const war={id:'w',state:'warEnded',kind:'cwl',teamSize:2,clan,opponent};
const comparison={rows:[{position:1,ours:alice,enemy:delta},{position:2,ours:bob,enemy:echo}]};
const data={war,phase:'ended',size:2,own:clan.members,enemy:opponent.members,opponent,comparison,ownSource:'actual',enemySource:'actual',tactic:null};
test('dashboard and standings render the same confirmed lineup and actual non-mirror target',()=>{
 const a=dashboardWarDetailsHtml(war,{roundData:data,season:'2026-12',round:1});
 const b=memberCwlComparison({season:{season:'2026-12',wars:[war]},clan,round:1,roundData:data});
 assert.ok(a.includes(b));
 const attack=b.split('data-cwl-mode-panel="roster"')[0];
 const first=attack.split('<article class="dashboard-detail-matchup"')[1];
 assert.match(first,/Tatsächliches Ziel/);
 assert.match(first,/>Echo</);
 assert.doesNotMatch(first,/>Delta</);
 assert.match(attack,/Kein Angriff/);
 const second=attack.split('<article class="dashboard-detail-matchup"')[2];
 assert.doesNotMatch(second,/>Echo</); // No attack does not imply a mirror target.
});
test('free target selection never fabricates a fixed mirror target',()=>{
 const tactic={opponentTag:opponent.tag,strategy:'free'};
 assert.equal(cwlTargetFor(bob,2,comparison.rows,tactic,opponent.tag),null);
 assert.equal(cwlTargetFor(alice,1,comparison.rows,tactic,opponent.tag),echo);
 const html=cwlMatchupListHtml({comparison,clan,opponent,tactic,phase:'future',ownSource:'released',enemySource:'forecast',odds:()=>({p3:.5,mu:2})});
 assert.match(html,/Freie Zielwahl/);
 assert.match(html,/Vergleich der Kader nach Aufstellungsreihenfolge/);
});
