import test from 'node:test';
import assert from 'node:assert/strict';
import {memberWarStats,clanWarTotals} from '../public/js/stats.js';
test('report supplements a partial tracked lineup, but excludes unrelated archive wars',()=>{
 const war={id:'w',state:'warEnded',kind:'regular',endTime:'20261201T100000.000Z',teamSize:1,attacksPerMember:2,finalizedFromWarLog:true,clan:{tag:'#CLAN',stars:3,attacks:2,members:[{tag:'#A',name:'A',townhallLevel:15,attacks:[{order:1,defenderTag:'#B',stars:3,destructionPercentage:100}]}]},opponent:{tag:'#ENEMY',members:[{tag:'#B',townhallLevel:15}]}};
 const archive={tag:'#A',clan:'#CLAN',enemy:'#ENEMY',date:'2026-12-01T10:00:00Z',kind:'CW',used:2,available:2,attacks:[{order:1,defender:'#B',stars:2,destruction:80,th:15,target:15},{order:2,defender:'#B',stars:1,destruction:40,th:15,target:15}]};
 const evidence=[archive,{...archive,date:'2026-11-01T10:00:00Z'}];
 const [row]=memberWarStats([war],evidence),total=clanWarTotals([war],evidence);
 assert.equal(row.used,2);assert.equal(row.avgStars,2);assert.equal(row.avgDestruction,70);assert.equal(row.usage,1);
 assert.equal(total.attacks,2);assert.equal(total.avgStars,2);assert.equal(total.avgDestruction,70);assert.equal(total.missed,0);
});

import {warStarHistory,recordByMonth} from '../public/js/stats.js';
test('star chart uses final log-only and tracked results, excludes invalid and aggregated CWL scores',()=>{
 const e={phase:'ended',kind:'regular',endTime:'20261201T100000.000Z',teamSize:10,clanStars:27};
 const rows=warStarHistory([{...e,endTime:'20261202T100000.000Z',id:'w',clanStars:30},e,{...e,clanStars:0},{...e,kind:'cwl',clanStars:29},{...e,phase:'inWar'},{...e,clanStars:31},{...e,endTime:null},{...e,teamSize:0},{...e,clanStars:null}]);
 assert.deepEqual(rows.map(r=>r.rate),[.9,0,1]);
 assert.equal(warStarHistory([{...e,kind:'cwl',id:'cwl',opponent:{tag:'#X'}}]).length,1);
 assert.equal(recordByMonth([{...e,result:'win'},{...e,endTime:null,result:'loss'}]).get('2026-12').win,1);
});
