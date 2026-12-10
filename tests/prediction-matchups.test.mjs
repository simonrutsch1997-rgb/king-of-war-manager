import {test} from 'node:test';
import assert from 'node:assert/strict';
import {completedAttackHistory, matchupEvidence, learnedDistribution, destructionEvidence, learnedDestruction, matchupRows} from '../public/js/matchup-history.js';
import {predictWar, prewarPrediction, memberOdds, starDist, matchupSkill, warAt} from '../public/js/predict.js';
import {store} from '../public/js/store.js';

const makeWar=(id,start,end,{stars=2,th=16,target=18,kind='cwl',state='warEnded',tag='#A',opponent='#B',team='#OUR',opp='#OTHER',dest=85}={})=>({
    id,startTime:start,endTime:end,kind,state,teamSize:1,attacksPerMember:kind==='cwl'?1:2,
    clan:{tag:team,stars,attacks:1,destructionPercentage:dest,members:[{tag,townhallLevel:th,mapPosition:1,attacks:[{defenderTag:opponent,stars,destructionPercentage:dest,order:1}]}]},
    opponent:{tag:opp,stars:0,attacks:0,destructionPercentage:0,members:[{tag:opponent,townhallLevel:target,mapPosition:1,bestOpponentAttack:{stars,destructionPercentage:dest}}]}
});
const current=()=>warAt(makeWar('next','20261208T000000.000Z','20261209T000000.000Z'),0);
const coc=t=>new Date(t).toISOString().replace(/[-:]/g,'');
const previous=(n,opts)=>Array.from({length:n},(_,i)=>makeWar('past'+i,coc(Date.UTC(2026,10,20-i)),coc(Date.UTC(2026,10,21-i)),opts));
const prior=starDist(matchupSkill(2.2,-2));
const mu=p=>p.reduce((s,v,i)=>s+i*v,0);

test('personal evidence learns repeated attacks against +2 TH instead of fixed star penalty',()=>{
    const w=current(), h=completedAttackHistory(previous(20),w.startTime);
    const e=matchupEvidence(h,w,'#OUR','#A',16,18);
    assert.equal(e.personal.n,20);
    const p=learnedDistribution(prior,e);
    assert.ok(mu(p)>1.65 && mu(p)<2);
    assert.ok(p[2]>prior[2]);
    assert.ok(Math.abs(p.reduce((a,b)=>a+b,0)-1)<1e-10);
    assert.equal(learnedDestruction(2,0.2,destructionEvidence(e),()=>60),85);
    assert.deepEqual(matchupRows(h,'#A'),[{kind:'cwl',th:16,targetTh:18,n:20,stars:40,dest:1700,triples:0}]);
});
test('cold start, exact matchup, clan pool, upgrade and CW/CWL weights',()=>{
    const w=current(), h=completedAttackHistory(previous(10),w.startTime);
    assert.deepEqual(learnedDistribution(prior,matchupEvidence(h,w,'#OTHER','#NEW',16,18)).map(x=>+x.toFixed(8)),prior.map(x=>+x.toFixed(8)));
    const same=matchupEvidence(h,w,'#OUR','#A',16,18);
    assert.equal(matchupEvidence(h,w,'#OUR','#A',16,17).personal.n,0);
    assert.equal(matchupEvidence(h,w,'#OUR','#A',19,21).personal.n,0);
    assert.equal(matchupEvidence(h,w,'#OUR','#A',17,19).personal.weight,same.personal.weight/2);
    assert.ok(matchupEvidence(h,{...w,kind:'regular'},'#OUR','#A',16,18).personal.weight<same.personal.weight);
    const pooled=matchupEvidence(h,w,'#OUR','#NEW',16,18);
    assert.equal(pooled.personal.n,0); assert.equal(pooled.pool.n,10);
    assert.ok(mu(learnedDistribution(prior,pooled))>mu(prior));
});
test('history rejects duplicates, missing snapshots and wars ending during/after cutoff',()=>{
    const w=current(), old=previous(1)[0], overlap=makeWar('overlap','20261207T000000.000Z',w.endTime);
    const h=completedAttackHistory([old,old,overlap,{...old,id:'partial',finalizedFromWarLog:true},{...old,id:'bad',clan:{...old.clan,attacks:2}},{...old,id:'active',state:'inWar'}],w.startTime);
    assert.equal(h.attacks.length,1);
});
test('forecast and attack planner use individualized data; deterministic and finite probabilities',()=>{
    const w=current(), history=previous(20);
    const opts={sims:1000,now:Date.UTC(2026,11,7),warlog:[],calibrate:false,foreignWars:[]};
    const a=predictWar(w,history,{...opts,model:'legacy'}),b=predictWar(w,history,opts);
    assert.ok(b.us.mean>a.us.mean,JSON.stringify({old:a.us.mean,new:b.us.mean}));
    assert.equal(b.inputs.ourMatchupPlayers,1);
    assert.ok(Math.abs(b.pWin+b.pDraw+b.pLoss-1)<1e-9);
    assert.ok(b.us.dest>=0&&b.us.dest<=100);
    assert.deepEqual(predictWar(w,history,opts),b);
    const odds=memberOdds(w,history,[] )('#A',16,18);
    assert.equal(odds.matchupAttacks,20); assert.ok(odds.mu>1.5);
});
test('known attacker on opponent side is used; future data cannot affect a retrospective forecast',()=>{
    const w=current(), opts={sims:300,now:Date.UTC(2026,11,7),warlog:[],calibrate:false,foreignWars:[]};
    const foreign=previous(12,{tag:'#B',th:18,target:16,team:'#OTHER',opp:'#X',opponent:'#X',stars:0,dest:10});
    const p=predictWar(w,[],{...opts,foreignWars:foreign});
    assert.equal(p.inputs.theirMatchupPlayers,1);
    const base=predictWar(w,[],opts);
    const future=makeWar('future','20261207T000000.000Z','20261209T000000.000Z');
    assert.deepEqual(predictWar(w,[future],opts),base);
    const clean=prewarPrediction(w,[],{sims:100,warlog:[],foreignWars:[]});
    const withLateProfile=prewarPrediction({...w,opponentProfile:{fetchedAt:'2026-12-08T12:00:00Z',recent:{wars:30,starRates:Array(30).fill(1),starRate:1,attackUsage:1}}},[],{sims:100,warlog:[],foreignWars:[]});
    assert.deepEqual(clean,withLateProfile);
});

test('forecast explanation translates all dynamic paragraphs, calibration cases and decimal formats',async()=>{
    const {explainHtml}=await import('../public/js/views/warParts.js');
    const w=current();
    const p=predictWar(w,[],{sims:100,now:Date.UTC(2026,11,7),warlog:[],calibrate:false,foreignWars:[]});
    p.inputs.ourAttacksTracked=87;
    p.inputs.ourSkill=2.8;
    p.inputs.attackCurveWars=1;
    p.calibration={wars:6,us:0.42,themWars:0,them:0};
    const html=explainHtml(p,w);
    assert.match(html,/100-mal simuliert/);
    assert.match(html,/halbiert sich alle 90 Tage/);
    assert.match(html,/35 %/);
    assert.match(html,/0, 1, 2 und 3 Sterne/);
    assert.match(html,/erfasste CWL-Begegnungen anderer Clans/);
    assert.match(html,/bis zu 20 frühere vollständig erfasste Kriege/);
    assert.match(html,/Rush-Werte, Verteidigungslevel/);
    assert.match(html,/2,80/);
    assert.match(html,/Im Verlauf des Kampftags/);
    assert.match(html,/Datengrundlage: 1 Krieg/);
    assert.match(html,/87 erfasste Angriffe/);
    assert.match(html,/\+0,42/);
    assert.match(html,/noch keine vergleichbaren CW/);
    assert.doesNotMatch(html,/Every remaining|As the war goes on|checked against|league-average estimate|Matchup model explanation/);
    const other=explainHtml({...p,calibration:{wars:6,us:0.42,themWars:2,them:-0.23}},w);
    assert.match(other,/−0,23/);
    assert.match(other,/2 Kriege mit derselben Datenquelle/);
});

test('forecast merges corrected local attacks and archive evidence once and rejects future archive data',()=>{
 const w=previous(1)[0], cutoff=current().startTime;
 const row={tag:'#A',clan:'#OUR',enemy:'#OTHER',kind:'CWL',date:'2026-11-21T00:00:00Z',used:1,available:1,attacks:[{th:16,target:18,stars:1,destruction:60,order:1,defender:'#B'}]};
 const h=completedAttackHistory([w,{...w,id:'duplicate'}],cutoff,{archiveWars:[row,{...row,date:'2026-12-09T00:00:00Z'}]});
 assert.equal(h.attacks.length,1);
 assert.equal(h.attacks[0].stars,2);
 assert.equal(h.attacks[0].dest,85);
 assert.equal(h.attacks[0].external,undefined);
 assert.equal(h.appearances.filter(a=>a.tag==='#A').length,1);
});
