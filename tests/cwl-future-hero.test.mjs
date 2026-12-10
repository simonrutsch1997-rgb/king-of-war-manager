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
    assert.match(p,/prob-bar/);assert.match(p,/70%/);assert.match(p,/25–40/);
    assert.doesNotMatch(futureCwlProbabilityHtml(null),/prob-bar/);
});
