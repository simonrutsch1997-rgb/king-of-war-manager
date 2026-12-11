import {test} from 'node:test';
import assert from 'node:assert/strict';
import {futureCwlHero,futureCwlProbabilityHtml} from '../public/js/views/warParts.js';
test('future CWL scoreboard uses the shared hero UI without fake live data',()=>{
    const html=futureCwlHero({round:5,clan:{tag:'#AAA',name:'Our clan'},opponent:{tag:'#BBB',name:'Opponent'},teamSize:15,season:'2026-12'});
    assert.match(html,/card war-hero cwl-future-hero/);
    assert.match(html,/data-cwl-hero-score="5"/);
    assert.match(html,/data-cwl-hero-dest="5"/);
    assert.match(html,/data-cwl-hero-prob="5"/);
    assert.match(html,/#\/clans\/BBB\/2026-12/);
    assert.doesNotMatch(html,/data-countdown|#\/wars\/|0\/15/);
    const p=futureCwlProbabilityHtml({available:true,pWin:.7,pDraw:.05,pLoss:.25,us:{lo:25,hi:40},them:{lo:20,hi:36}});
    assert.doesNotMatch(p,/prob-bar/);assert.match(p,/70%/);assert.match(p,/25–40/);
    assert.doesNotMatch(futureCwlProbabilityHtml(null),/prob-bar/);
});

test('future comparison displays planned TH and simulated per-attack stars on both sides',()=>{
 const html=futureCwlHero({round:5,clan:{tag:'#AAA',name:'Our clan'},opponent:{tag:'#BBB',name:'Opponent'},teamSize:2,season:'2026-12',ownRoster:[{tag:'#P',townHallLevel:16},{tag:'#Q',townHallLevel:15}],enemyRoster:[{tag:'#R',townHallLevel:14},{tag:'#S',townHallLevel:16}],forecast:{available:true,us:{mean:5.6,avgStars:2.8,tripleRate:.8},them:{mean:4.4,avgStars:2.2,tripleRate:.4}}});
 assert.match(html,/Ø Rathaus/);
 assert.match(html,/Offensivausbau/);
 assert.match(html,/Ø Sterne \/ Angriff · Prognose/);
 assert.match(html,/15[,.]5/);
 assert.match(html,/2[,.]8/);
});

test('dashboard planning forecast explicitly enables probability bar',()=>{
 const p={available:true,pWin:.7,pDraw:.05,pLoss:.25,us:{lo:25,hi:40},them:{lo:20,hi:36}};
 assert.match(futureCwlProbabilityHtml(p,{bar:true}),/prob-bar/);
 assert.doesNotMatch(futureCwlProbabilityHtml(p),/prob-bar/);
});

test('dashboard prognosis uses conditional attack averages instead of total war stars',async()=>{
 const {makeSide}=await import('../public/js/predict.js');
 const atk={tag:'#A',skill:3,th:18,usage:1,remaining:1,pos:1,targetTag:'#X'};
 const defs=[{tag:'#X',th:1,best:0,bestDest:0}];
 const [warStars,,count,grossStars,triples]=makeSide([atk,{...atk,tag:'#B',pos:2}],defs,true)(()=>0.5);
 assert.equal(warStars,3);
 assert.equal(count,2);
 assert.equal(grossStars,6);
 assert.equal(triples,2);
});
