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

import {summarizeMemberWarRows,warHistory,record} from '../public/js/stats.js';
import {reportManagementEvidence,reportWarScope} from '../public/js/war-report-evidence.js';
import {auditWarPlan,preBattlePlan,VERDICTS} from '../public/js/warPlan.js';
import {store} from '../public/js/store.js';
const stamp='20261201T100000.000Z',end='20261202T100000.000Z';
const member=(tag,pos,attacks=[])=>({tag,name:tag,townhallLevel:15,mapPosition:pos,attacks});
const attack=(defenderTag,order,stars=2)=>({defenderTag,order,stars,destructionPercentage:stars===3?100:75});
const war=()=>({id:'w',kind:'regular',state:'warEnded',startTime:stamp,endTime:end,teamSize:2,attacksPerMember:2,clan:{tag:'#A',stars:2,destructionPercentage:75,attacks:1,members:[member('A',1,[attack('Y',1)]),member('B',2)]},opponent:{tag:'#B',stars:3,destructionPercentage:90,attacks:1,members:[member('X',1,[attack('A',2,3)]),member('Y',2)]}});
const plan={slots:{A:[{target:'X'}],B:[{target:'Y'}]},rules:{firstAttack:'assigned',planPenalty:'loss'},updatedAt:'2026-12-01T09:00:00Z'};
test('provisional breaches are not sanctions; confirmed historical breaches match actual management events only',()=>{
 const w=war(),live=auditWarPlan({...w,state:'inWar'},plan),done=auditWarPlan(w,plan);
 assert.equal(live.rows.find(r=>r.attack).provisional,true);assert.equal(live.sanctionsConfirmed,false);
 assert.equal(done.rows.find(r=>r.attack).provisional,false);assert.equal(done.sanctionsConfirmed,true);
 const results=[{war:w,...done}],members=[{tag:'A'},{tag:'B'},{tag:'left'}],now=Date.parse('2026-12-04');
 const doc={settings:{periodDays:30,rules:{missed:{enabled:true}}}};
 const rows=[{tag:'A',assessments:[{rule:'missed',status:'pass'}],observation:{events:[]},recommendation:'none'},{tag:'B',assessments:[{rule:'missed',status:'unknown'}],ruleEvents:[{rule:'missed',event_key:'war:B|2026-12-02T10:00:00.000Z|#A|#B|CW',waived:false}],recommendation:'warn'}];
 assert.deepEqual(reportManagementEvidence(results,members,{doc,rows},now).map(r=>r.managementEvents),[0,1,null]);
 rows[1].ruleEvents[0].waived=true;
 assert.equal(reportManagementEvidence(results,members,{doc,rows},now)[1].managementEvents,0);
 assert.equal(VERDICTS.excused.tone,'prep');
 assert.deepEqual(reportManagementEvidence(results,members,null,now).map(r=>r.managementEvents),[null,null,null]);
 assert.equal(reportManagementEvidence(results,members,{doc,rows},now+40*86400000)[1].managementEvents,null);
});
test('archive defence, partial attacks and known participation remain distinct in a scoped report',()=>{
 const w=war();
 const archived={tag:'A',clan:'#A',enemy:'#B',date:'2026-11-30T10:00:00Z',kind:'CW',name:'A',th:15,attacks:[{order:1,defender:'X',stars:2,destruction:75}],defenses:[{order:2,stars:1,destruction:40}]};
 const scope=reportWarScope({clan:'#A',kind:'regular',from:'2026-11-30',now:Date.parse('2026-12-04')});
 assert.equal(scope.war(w),true);assert.equal(scope.archive({...archived,clan:'#OTHER'}),false);
 const rows=memberWarStats([w],[archived,{...archived,clan:'#OTHER'}],{archiveScope:scope.archive});
 const a=rows.find(r=>r.tag==='A');
 assert.deepEqual([a.wars,a.used,a.knownUsed,a.available,a.defended,a.avgConceded],[2,2,1,2,2,2]);
 assert.equal(summarizeMemberWarRows([a]).wars,2);
 assert.equal(clanWarTotals([], [archived], {archiveScope:scope.archive}).attacks,1);
});
test('anonymous season totals never match actual CWL round or enter its individual record',()=>{
 const previous={wars:store.wars,history:store.history};
 try{
 const w={...war(),kind:'cwl',attacksPerMember:1};
 store.wars=[w];store.history={warlog:[{endTime:end,teamSize:2,attacksPerMember:1,result:'win',clan:{stars:70},opponent:{}}]};
 const rows=warHistory();
 assert.equal(rows.find(r=>r.id==='w').result,'loss');assert.equal(rows.filter(r=>r.aggregate).length,1);
 assert.deepEqual(record(rows),{win:0,loss:1,draw:0,total:1,winRate:0});
 }finally{Object.assign(store,previous);}
});
test('historical plans must exist before battle; later revisions cannot affect reconstruction',()=>{
 const w=war(),later={...plan,slots:{A:[{target:'Y'}]},updatedAt:'2026-12-01T11:00:00Z',revisions:[{at:plan.updatedAt,slots:plan.slots,rules:plan.rules}]};
 assert.deepEqual(preBattlePlan(w,later),plan);
 assert.equal(preBattlePlan(w,{...later,revisions:[]}),null);
 assert.equal(preBattlePlan(w,{...plan,frozen:true}),null);
 assert.equal(preBattlePlan(w,{...plan,updatedAt:'2026-12-01T10:00:00Z'}),null);
});

test('a win counts the missed first attack as a violation and excuses unused free second attacks',()=>{
 const w=war();
 w.clan.stars=5;
 w.opponent.stars=2;
 const audit=auditWarPlan(w,{...plan,slots:{A:[{target:'Y'}],B:[{target:'X'}]},rules:{...plan.rules,secondAttack:'free'}});
 assert.equal(audit.rows.filter(r=>!r.provisional&&['violation','missed'].includes(r.verdict)).length,1);
 assert.deepEqual(audit.rows.filter(r=>!r.attack).map(r=>[r.attacker.tag,r.nth,r.verdict]),[
  ['A',2,'excused'],['B',1,'missed'],['B',2,'excused']
 ]);
 assert.deepEqual(audit.members.map(m=>m.violations+m.ruleMissed),[0,1]);
 assert.equal(audit.members.reduce((total,m)=>total+m.missed,0),3);
});
