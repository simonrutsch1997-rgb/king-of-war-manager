import test from 'node:test';
import assert from 'node:assert/strict';
import {simulateCwl} from '../public/js/cwl-simulation.js';
import {cwlPublishedDecision,cwlReleaseStatus,cwlReviewReminders} from '../public/js/cwl-tactics.js';
import {cwlPlanningGate,reconcilePublishedRoster,missedCwlRounds,competitiveBaseline} from '../public/js/cwl-planner.js';
import {cwlAttackRows} from '../public/js/stats.js';
const members=(tag,th)=>Array.from({length:15},(_,i)=>({tag:tag+i,townHallLevel:th,th}));
const a=members('A',12),strong=members('S',18),b=members('B',15);
const side=(tag,members)=>({tag,members,stars:0,attacks:0,destructionPercentage:0});
const war={id:'w',kind:'cwl',round:1,state:'preparation',teamSize:15,ours:true,startTime:'20261201T120000.000Z',endTime:'20261202T120000.000Z',clan:side('A',a),opponent:side('B',b)};
const season={season:'2026-12',state:'inWar',group:{clans:[{tag:'A',members:[...a,...strong]},{tag:'B',members:b}],rounds:[{}]},wars:[war]};
test('preparation simulation uses planned lineup, battle day uses actual lineup',()=>{
    const base={ownTag:'A',roster:[...a,...strong],teamSize:15,sims:150,now:Date.UTC(2026,11,1,13)};
    const sim=(s,roster)=>simulateCwl({...base,season:s,lineups:{1:roster.map(m=>m.tag)}}).rounds[0].us.mean;
    assert.ok(sim(season,strong)>sim(season,a)+10);
    const live={...season,wars:[{...war,state:'inWar'}]};
    assert.equal(sim(live,strong),sim(live,a));
});
test('unverified lineup never yields binding violation; old releases without evidence are nonbinding',()=>{
    const tactic={binding:true,confirmed:true,strategy:'mirror',opponentTag:'B',targets:{A0:'B0'}};
    const release={lineups:{1:a.map(m=>m.tag)},tactics:{1:tactic}};
    const history=[{...release,at:'2026-12-01T10:00:00Z'}],attack={defenderTag:'B1',order:1};
    assert.equal(cwlPublishedDecision(war,'A0',attack,history)?.verdict,'violation');
    const changed={...war,clan:side('A',[...a.slice(0,14),strong[0]])};
    assert.equal(cwlReleaseStatus(changed,release),'provisional');
    assert.equal(cwlReleaseStatus({...changed,state:'inWar'},release),'lineup-review');
    assert.equal(cwlPublishedDecision(changed,'A0',attack,history),null);
    assert.equal(cwlPublishedDecision(war,'A0',attack,[{at:history[0].at,tactics:release.tactics}]),null);
});
test('partial registered roster does not unlock planning, invalid releases withdrawn selectively',()=>{
    assert.equal(cwlPlanningGate({clanTag:'A',group:{clans:[{tag:'A',members:a.slice(0,1)}]},teamSize:15}).open,false);
    const release={teamSize:15,lineups:{1:a.map(m=>m.tag),2:a.map(m=>m.tag),3:strong.map(m=>m.tag)},tactics:{1:{},2:{},3:{}}};
    const result=reconcilePublishedRoster(release,strong.map(m=>m.tag),15,{1:{state:'warEnded'}});
    assert.ok(result.lineups[1]);assert.equal(result.lineups[2],undefined);assert.equal(result.tactics[2],undefined);assert.ok(result.lineups[3]);
});
test('admin gets a reminder when only lineup was released; missing final data is unknown not missed',()=>{
    const releases={'2026-12':{published:{lineups:{1:a.map(m=>m.tag)}}}};
    assert.equal(cwlReviewReminders([season],releases,'A',null,Date.UTC(2026,11,1,10))[0].status,'missing-tactics');
    const incomplete={wars:[{...war,state:'warEnded',finalizedFromWarLog:true,clan:side('A',a.slice(0,1))}]};
    assert.deepEqual(missedCwlRounds(incomplete,'A'),{});
    assert.equal(cwlAttackRows(incomplete)[0].missed,0);
    assert.equal(cwlAttackRows(incomplete)[0].unknown,true);
});
test('defensive forecast uses all possible opponents, independent of order',()=>{
    const r=()=>({stars:2});
    r.opponentRating=tag=>(()=>({stars:tag==='B'?1:3}));
    const rd={targets:Array(15).fill(15),scenarios:[{tag:'B',players:b},{tag:'C',players:b}]};
    const x=competitiveBaseline(a,rd,15,r);
    const y=competitiveBaseline(a,{...rd,scenarios:rd.scenarios.slice().reverse()},15,r);
    assert.equal(x.projectedMargin,0);assert.equal(x.projectedMargin,y.projectedMargin);
});
test('confirmed enemy roster changes invalidate a previously binding release',()=>{
    const tactic={binding:true,confirmed:true,strategy:'mirror',opponentTag:'B',targets:{A0:'B0'},enemyTags:b.map(m=>m.tag)};
    const release={lineups:{1:a.map(m=>m.tag)},tactics:{1:tactic}};
    const changed={...war,opponent:side('B',[...b.slice(0,14),{tag:'NEW',th:15}])};
    assert.equal(cwlReleaseStatus(changed,release),'tactics-review');
    assert.equal(cwlPublishedDecision(changed,'A0',{defenderTag:'B1',order:1},[{...release,at:'2026-12-01T10:00:00Z'}]),null);
});

test('expired unconfirmed battle is not forecast as if attacks are still available',()=>{
 const live={...war,state:'inWar'};
 const result=simulateCwl({season:{...season,wars:[live]},ownTag:'A',roster:a,teamSize:15,lineups:{1:a.map(m=>m.tag)},sims:25,now:Date.UTC(2026,11,3)});
 assert.equal(result.complete,false);
 assert.equal(result.rounds[0].available,false);
});


test('preparation roster differences are not warnings; live locked roster requires review',()=>{
    const preparation={...war,clan:side('A',[...a.slice(0,14),strong[0]])};
    const battle={...preparation,state:'inWar'};
    const lineup={lineups:{1:a.map(m=>m.tag)}};
    const tactic={binding:true,confirmed:true,strategy:'mirror',opponentTag:'B',targets:{A0:'B0'}};
    const published={...lineup,tactics:{1:tactic}};
    for(const [release,expected] of [[undefined,'draft'],[lineup,'lineup'],[published,'provisional']]){
        assert.equal(cwlReleaseStatus(preparation,release),expected);
        assert.equal(cwlReleaseStatus(battle,release),'lineup-review');
        assert.equal(cwlReviewReminders([{...season,wars:[preparation]}],{'2026-12':{published:release}},'A',null,Date.UTC(2026,11,1,10)).length,0);
        const reminders=cwlReviewReminders([{...season,wars:[battle]}],{'2026-12':{published:release}},'A',null,Date.UTC(2026,11,1,13));
        assert.equal(reminders[0]?.status,'lineup-review');
        assert.equal(reminders[0]?.live,true);
    }
    assert.equal(cwlReleaseStatus(war,published),'confirmed');
    assert.equal(cwlReleaseStatus({...battle,state:'warEnded'},published),'ended');
    assert.equal(cwlReleaseStatus({...battle,clan:side('A',a.slice(0,14))},published),'provisional');
});
