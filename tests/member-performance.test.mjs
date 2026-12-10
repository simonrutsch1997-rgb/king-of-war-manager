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
    assert.match(matrixHtml(roster,profiles),/2 Spieler/);
});

test('four equally weighted visual fields retain the planner thresholds and no dropdown',()=>{
    assert.equal(matrixZone({combat:2,reliability:.9}),'top');
    assert.equal(matrixZone({combat:1.99,reliability:.9}),'reliable');
    assert.equal(matrixZone({combat:2,reliability:.899}),'attendance');
    assert.equal(matrixZone({combat:1.99,reliability:.899}),'development');
    assert.equal(matrixZone({combat:null,reliability:.95}),'unknown');
    const html=matrixHtml([{tag:'#A',name:'Alpha'}],new Map([['#A',{combat:2,reliability:.9}]]));
    assert.equal([...html.matchAll(/class="matrix-cell matrix-cell-/g)].length,4);
    assert.doesNotMatch(html,/<select/);
    assert.match(html,/Alpha/);
    assert.match(html,/keine lineare Skala/);
});
