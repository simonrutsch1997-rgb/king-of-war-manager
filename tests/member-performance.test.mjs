import test from 'node:test';
import assert from 'node:assert/strict';
import {performanceProfiles} from '../public/js/member-performance.js';
import {makeCwlRating} from '../public/js/cwl-planner.js';
import {matrixHtml,matrixZone} from '../public/js/views/members.js';
test('matrix keeps unknown evidence separate and shares CWL expected stars',()=>{
    const roster=[{tag:'#A',name:'Alpha',th:16},{tag:'#B',name:'Beta',th:16}];
    const cutoff='20261210T000000.000Z';
    const profiles=performanceProfiles([], '#CLAN',cutoff,roster);
    const {rating}=makeCwlRating([], '#CLAN',cutoff,roster);
    assert.equal(profiles.get('#A').combat,null);
    assert.equal(profiles.get('#A').reliability,null);
    assert.equal(profiles.get('#A').expected,rating('#A',16,16).stars);
    assert.doesNotMatch(matrixHtml(roster,profiles),/class="matrix-point"/);
    assert.match(matrixHtml(roster,profiles),/data-matrix-zone="unknown"[^>]*><span class="kpi-label">Keine Daten<\/span><strong class="kpi-value">2/);
});

test('four equally weighted visual fields use confirmed participation and preserve thresholds',()=>{
    assert.equal(matrixZone({combat:2,observedUsage:.9,matchupSamples:3,observedWars:3}),'top');
    assert.equal(matrixZone({combat:1.99,observedUsage:.9,matchupSamples:3,observedWars:3}),'reliable');
    assert.equal(matrixZone({combat:2,observedUsage:.899,matchupSamples:3,observedWars:3}),'attendance');
    assert.equal(matrixZone({combat:1.99,observedUsage:.899,matchupSamples:3,observedWars:3}),'development');
    assert.equal(matrixZone({combat:null,observedUsage:.95,matchupSamples:3,observedWars:3}),'unknown');
    const html=matrixHtml([{tag:'#A',name:'Alpha'}],new Map([['#A',{combat:2,observedUsage:.9,matchupSamples:3,observedWars:3}]]));
    assert.equal([...html.matchAll(/class="matrix-cell matrix-cell-/g)].length,4);
    assert.doesNotMatch(html,/<select/);
    assert.match(html,/Alpha/);
    assert.match(html,/keine lineare Skala/);
});

test('stored partial war attacks are visible without inventing missed attacks or double counting archive',()=>{
    const roster=[{tag:'#A',name:'Alpha',th:16}];
    const cutoff='20261210T000000.000Z';
    const war={id:'w',state:'warEnded',kind:'cwl',teamSize:15,endTime:'20261205T120000.000Z',clan:{tag:'#CLAN',members:[{tag:'#A',townhallLevel:16,attacks:[{defenderTag:'#B',stars:3,destructionPercentage:100}]}]},opponent:{tag:'#ENEMY',members:[{tag:'#B',townhallLevel:16}]}};
    const archive=[{tag:'#A',clan:'#CLAN',enemy:'#ENEMY',kind:'CWL',date:'2026-12-05T12:00:00Z',used:1,available:1,attacks:[{th:16,target:16,stars:3,destruction:100,defender:'#B'}]}];
    assert.equal(performanceProfiles([war],'#CLAN',cutoff,roster).get('#A').attacks,1);
    assert.equal(performanceProfiles([war],'#CLAN',cutoff,roster).get('#A').reliability,null);
    assert.equal(performanceProfiles([war],'#CLAN',cutoff,roster,archive).get('#A').attacks,1);
});

test('partial evidence is identical in matrix, lineup rating and conditional matchup odds',async()=>{
    const {memberOdds}=await import('../public/js/predict.js');
    const roster=[{tag:'#A',th:16}];
    const cutoff='20261210T000000.000Z';
    const old={id:'partial',state:'warEnded',kind:'cwl',teamSize:15,startTime:'20261204T120000.000Z',endTime:'20261205T120000.000Z',clan:{tag:'#CLAN',members:[{tag:'#A',townhallLevel:16,attacks:[{defenderTag:'#B',stars:3,destructionPercentage:100}]}]},opponent:{tag:'#ENEMY',members:[{tag:'#B',townhallLevel:16}]}};
    const future={...old,id:'future',startTime:'20261211T120000.000Z',endTime:'20261212T120000.000Z'};
    const current={...old,id:'current',startTime:cutoff,state:'preparation',clan:{...old.clan,members:[{tag:'#A',townhallLevel:16}]}};
    const {rating,profile}=makeCwlRating([old,future],'#CLAN',cutoff,roster,[],{clanForm:true});
    const matrix=performanceProfiles([old,future],'#CLAN',cutoff,roster).get('#A');
    const odds=memberOdds(current,[old,future],[])('#A',16,16);
    const r=rating('#A',16,16);
    assert.equal(matrix.combat,r.conditionalStars);
    assert.equal(odds.mu,makeCwlRating([old,future],'#CLAN',cutoff,roster).rating('#A',16,16).conditionalStars);
    assert.equal(odds.p3,makeCwlRating([old,future],'#CLAN',cutoff,roster).rating('#A',16,16).conditionalP3);
    assert.equal(odds.matchupAttacks,1);
    assert.equal(profile.get('#A').available,0);
    assert.equal(matrix.reliability,null);
});

test('matrix treats perfect CW misses as actual missed attacks and sparse evidence as provisional',()=>{
 const w={id:'w',state:'warEnded',kind:'regular',teamSize:1,attacksPerMember:2,startTime:'20261201T000000.000Z',endTime:'20261202T000000.000Z',clan:{tag:'#C',stars:3,attacks:1,members:[{tag:'#A',townhallLevel:16,attacks:[{defenderTag:'#B',stars:3,destructionPercentage:100,order:1}]}]},opponent:{tag:'#E',stars:0,attacks:0,members:[{tag:'#B',townhallLevel:16,attacks:[]}]}};
 const roster=[{tag:'#A',th:16,name:'Alpha'}];
 const p=performanceProfiles([w],'#C','20261211T000000.000Z',roster).get('#A');
 assert.equal(p.observedUsage,.5);assert.equal(p.observedAvailable,2);assert.equal(p.observedWars,1);
 assert.ok(p.reliability>.9);assert.equal(matrixZone(p),'provisional');
 assert.equal(matrixZone({...p,combat:2.5,matchupSamples:3,observedWars:3}),'attendance');
 assert.match(matrixHtml(roster,new Map([['#A',p]])),/0\/1 belastbar/);
 assert.match(matrixHtml(roster,new Map([['#A',p]])),/Vorläufig/);
});
