import {test} from 'node:test';
import assert from 'node:assert/strict';
import {attackUsageRows,averageAttackUsage,recentCWUsage} from '../public/js/attack-usage.js';
import {townHallSummaryHtml} from '../public/js/views/townHallSummary.js';

const own='#OWN', enemy='#OPP';
const war=(day,overrides={})=>({id:'w'+day,state:'warEnded',kind:'regular',endTime:'202612'+day+'T120000.000Z',teamSize:15,attacksPerMember:2,clan:{tag:own,attacks:21},opponent:{tag:enemy,attacks:18,name:'Opponent'},...overrides});
test('attack usage uses final attack totals, CWL one attack, and per-war average',()=>{
    const wars=[war('01'),war('02',{kind:'cwl',attacksPerMember:1,clan:{tag:own,attacks:15}}),war('03',{state:'inWar'}),war('04',{clan:{tag:own}}),war('05',{clan:{tag:own,attacks:0}})];
    const rows=attackUsageRows(wars,[],own);
    assert.deepEqual(rows.map(r=>[r.used,r.available,r.rate]),[[0,30,0],[15,15,1],[21,30,.7]]);
    assert.equal(averageAttackUsage(rows).rate,1.7/3);
    assert.equal(recentCWUsage(wars,[],own).rate,.35);
    assert.equal(averageAttackUsage([]).rate,null);
});
test('public log confirms incomplete snapshots, replaces duplicates, and excludes CWL season summaries',()=>{
    const w=war('01',{finalizedFromWarLog:true});
    const log=[{...w,kind:undefined,result:'win',endTime:'20261201T120001.000Z',clan:{tag:own,attacks:24}},
        {...war('02'),kind:undefined,result:undefined,opponent:{stars:5}},
        {...war('03'),kind:undefined,result:'lose',clan:{tag:own,attacks:undefined}}];
    assert.deepEqual(attackUsageRows([w],log,own).map(r=>[r.id,r.rate]),[['w01',.8]]);
    assert.deepEqual(attackUsageRows([war('01')],log,own).map(r=>[r.id,r.rate]),[['w01',.8]]);
    assert.deepEqual(attackUsageRows([w],log,enemy).map(r=>r.rate),[.6,.6]);
});
test('overview shows real zero, unknown dash, and sample size',()=>{
    const args={clan:{tag:own,name:'Clan'},href:'#',options:[],selected:'clan',roster:[{townHallLevel:17}]};
    assert.match(townHallSummaryHtml({...args,usage:{rate:0,count:3}}),/Ø Angriffsquote[\s\S]*0,0 %[\s\S]*3 CW/);
    assert.match(townHallSummaryHtml(args),/Ø Angriffsquote[\s\S]*—/);
});

test('war history uses the shared attack usage including stored log-only wars',async()=>{
 const {historyOverview}=await import('../public/js/views/wars.js');
 const endTime='20261201T120000.000Z';
 const log=[{endTime,teamSize:15,result:'win',clan:{tag:'#A',attacks:27},opponent:{tag:'#B'}}];
 const rows=attackUsageRows([],log,'#A');
 const html=historyOverview([{endTime,opponent:{tag:'#B'},phase:'ended',result:'win',teamSize:15}],rows);
 assert.match(html,/90[,.]0%/);
 assert.match(html,/1 \/ 1 Kriege mit bestätigter Angriffsanzahl/);
});

test('monthly war chart keeps calendar gaps and missing attack data distinct from zero',async()=>{
 const {historyTrendChart}=await import('../public/js/views/wars.js');
 const html=historyTrendChart([{month:'2026-09',count:2,win:0,stars:.8,usage:null},{month:'2026-11',count:1,win:1,stars:.9,usage:1}]);
 assert.match(html,/Oct|Okt/);
 assert.equal((html.match(/class="cw-trend-point"/g)||[]).length,5);
 assert.equal((html.match(/class="cw-trend-line"/g)||[]).length,5);
 assert.match(html,/0[,.]0%/);
 assert.doesNotMatch(html,/NaN/);
 assert.match(historyTrendChart([]),/Keine bestätigten Ergebnisse/);
});
