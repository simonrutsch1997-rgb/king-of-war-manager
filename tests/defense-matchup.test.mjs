import {test} from 'node:test';
import assert from 'node:assert/strict';
import {buildDefenseEvidence,defenseAdjustment,forecastAttackHistory} from '../public/js/matchup-history.js';
import {estimateMatchup,PRIOR_SKILL} from '../public/js/matchup-model.js';
const before='2026-12-10T00:00:00Z',ctx={kind:'cwl',startTime:before};
const rows=Array.from({length:12},(_,i)=>({tag:'#A'+i,clan:'#C',defender:'#HARD',th:17,targetTh:17,gap:0,stars:1,dest:49,kind:'cwl',end:'2026-12-05T00:00:00Z'}));
test('same TH defense residual differentiates hard and easy targets, excludes external and future and resets on TH upgrade',()=>{
 const attacks=[...rows,...rows.map(a=>({...a,defender:'#EASY',stars:3,dest:100})),...rows.map(a=>({...a,defender:'#EXTERNAL',external:true})),...rows.map(a=>({...a,defender:'#FUTURE',end:before}))];
 const history={byGap:new Map(),defense:buildDefenseEvidence(attacks,before)};
 const hard=estimateMatchup(history,ctx,'#OWN','#P',17,17,PRIOR_SKILL,'#HARD');
 const easy=estimateMatchup(history,ctx,'#OWN','#P',17,17,PRIOR_SKILL,'#EASY');
 assert.ok(easy.p3>hard.p3);assert.ok(easy.mu>hard.mu);
 assert.equal(defenseAdjustment(history,ctx,'#HARD',18),null);
 assert.equal(defenseAdjustment(history,ctx,'#EXTERNAL',17),null);
 assert.equal(defenseAdjustment(history,ctx,'#FUTURE',17),null);
 assert.ok(Math.abs(easy.distribution.reduce((a,b)=>a+b,0)-1)<1e-10);
});
test('defender identity survives foreign CWL battle history ingestion',()=>{
 const h=forecastAttackHistory([{id:'foreign',state:'warEnded',kind:'cwl',teamSize:15,startTime:'20261204T000000.000Z',endTime:'20261205T000000.000Z',clan:{tag:'#FOREIGN',members:[{tag:'#A',townhallLevel:17,attacks:[{defenderTag:'#B',stars:1,destructionPercentage:49}]}]},opponent:{tag:'#OTHER',members:[{tag:'#B',townhallLevel:17}]}}],before,{matchupProfiles:[]});
 assert.equal(h.attacks[0].defender,'#B');assert.equal(defenseAdjustment(h,ctx,'#B',17).n,1);
});
test('destruction evidence is conditional on stars and live observations never count as missed attacks',()=>{
 const war={id:'live',state:'inWar',kind:'regular',teamSize:15,startTime:'20261209T000000.000Z',endTime:'20261211T000000.000Z',clan:{tag:'#FOREIGN',members:[{tag:'#A',townhallLevel:17,attacks:[{defenderTag:'#B',stars:1,destructionPercentage:49}]}]},opponent:{tag:'#OTHER',members:[{tag:'#B',townhallLevel:17}]}};
 const h=forecastAttackHistory([war],before,{includeLive:true,includeLiveRegular:true,matchupProfiles:[]});
 assert.equal(h.appearances.length,0);
 const d=defenseAdjustment(h,{...ctx,kind:'regular'},'#B',17);
 assert.equal(d.n,1);assert.deepEqual(d.dest[1],[[49,.35]]);assert.equal(d.dest[2].length,0);
});
test('extremely weak defense can overcome the theoretical TH penalty with repeated local evidence',()=>{
 const attacks=Array.from({length:8},(_,i)=>({tag:'#A'+i,clan:'#C',defender:'#RUSH',th:14,targetTh:17,gap:-3,stars:3,dest:100,kind:'cwl',end:'2026-12-05T00:00:00Z'}));
 const h={byGap:new Map(),defense:buildDefenseEvidence(attacks,before)};
 const weak=estimateMatchup(h,ctx,'#OWN','#P',14,17,PRIOR_SKILL,'#RUSH');
 const unknown=estimateMatchup(h,ctx,'#OWN','#P',14,17,PRIOR_SKILL,'#UNKNOWN');
 assert.ok(weak.mu>unknown.mu+0.8);
 assert.ok(weak.p3>unknown.p3+.2);
 assert.ok(weak.distribution.every(p=>p>=0&&p<=1));
});
