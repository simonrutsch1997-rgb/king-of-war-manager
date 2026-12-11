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

test('risk counts independent wars, ignores isolated TH minus one triples and distinguishes repeated extreme uphits',async()=>{
 const {defenseRisk}=await import('../public/js/matchup-history.js');
 const rows=(gap,dates,tag='#RUSH')=>dates.map((end,i)=>({tag:'#A'+i,clan:'#C',enemy:'#OWN',defender:tag,th:16+gap,targetTh:16,gap,stars:3,dest:100,kind:'cwl',end}));
 const dates=['2026-12-03T00:00:00Z','2026-12-04T00:00:00Z','2026-12-05T00:00:00Z'];
 const h=attacks=>({defense:buildDefenseEvidence(attacks,before)});
 assert.equal(defenseRisk(h(rows(-1,dates.slice(0,1))), '#RUSH',16).status,'unknown');
 assert.ok(['normal','watch'].includes(defenseRisk(h(rows(-1,dates)), '#RUSH',16).status));
 assert.equal(defenseRisk(h(rows(-3,dates.slice(0,2))), '#RUSH',16).status,'severe');
 const same=defenseRisk(h(rows(-3,[dates[0],dates[0],dates[0]])), '#RUSH',16);
 assert.equal(same.n,1);assert.equal(same.status,'unknown');
 assert.equal(defenseRisk(h(rows(-3,dates)), '#RUSH',17).score,null);
});
test('archive defense is verified, deduplicated against tracked war and contributes to the same forecast residual',async()=>{
 const {archiveDefenseAttacks,defenseRisk}=await import('../public/js/matchup-history.js');
 const date='2026-12-05T00:00:00Z';
 const w={tag:'#B',clan:'#OWN',enemy:'#C',date,kind:'CWL',defenses:[{attackerTag:'#A',defender:'#B',th:13,target:16,stars:3,destruction:100,order:1}]};
 const rows=archiveDefenseAttacks([w,w],[],before);
 assert.equal(rows.length,1);
 assert.equal(archiveDefenseAttacks([w],rows,before).length,0);
 assert.equal(archiveDefenseAttacks([{...w,defenses:[{...w.defenses[0],attackerTag:null}]}],[],before)[0].tag,null);
 const h=forecastAttackHistory([],before,{archiveWars:[w],matchupProfiles:[]});
 assert.ok(defenseAdjustment(h,ctx,'#B',16,-3).delta>0);
 assert.equal(defenseRisk(h,'#B',16).status,'unknown');
});

test('pre-join legacy defenses participate in the single risk model, deduplicate upgraded records and respect TH',async()=>{
 const {archiveDefenseAttacks,defenseRisk}=await import('../public/js/matchup-history.js');
 const wars=[3,4,5].map(day=>({tag:'#B',clan:'#FORMER',enemy:'#C',date:'2026-12-0'+day+'T00:00:00Z',kind:'CWL',defenses:[{defender:'#B',th:13,target:16,stars:3,destruction:100,order:1}]}));
 const updated={...wars[0],date:'2026-12-03T00:00:00.500Z',defenses:[{...wars[0].defenses[0],attackerTag:'#A'}]};
 const archived=archiveDefenseAttacks([...wars,updated],[],before);
 assert.equal(archived.length,3);assert.equal(archived.find(a=>a.end.includes('12-03')).tag,'#A');
 assert.equal(archived.filter(a=>a.tag===null).length,2);
 const h=forecastAttackHistory([],before,{archiveWars:[...wars,updated],matchupProfiles:[]});
 const risk=defenseRisk(h,'#B',16);
 assert.equal(risk.status,'severe');assert.equal(risk.archiveWars,3);assert.equal(risk.trackedWars,0);
 assert.equal(defenseRisk(h,'#B',17).score,null);
 assert.equal(h.attacks.length,0);assert.equal(h.appearances.length,0);
 const local={...archived[0],archiveDefense:false,end:'2026-12-03T00:00:00.700Z'};
 assert.equal(archiveDefenseAttacks(wars,[local],before).length,2);
});
