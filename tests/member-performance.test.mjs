import test from 'node:test';
import assert from 'node:assert/strict';
import {performanceProfiles} from '../public/js/member-performance.js';
import {makeCwlRating} from '../public/js/cwl-planner.js';
import {matrixHtml} from '../public/js/views/members.js';
test('matrix keeps unknown evidence separate and shares CWL expected stars',()=>{
    const roster=[{tag:'#A',name:'Alpha',th:16},{tag:'#B',name:'Beta',th:16}];
    const cutoff='20261210T000000.000Z';
    const profiles=performanceProfiles([], '#CLAN',cutoff,roster);
    const {rating}=makeCwlRating([], '#CLAN',cutoff,roster);
    assert.equal(profiles.get('#A').combat,null);
    assert.equal(profiles.get('#A').reliability,null);
    assert.equal(profiles.get('#A').expected,rating('#A',16,16).stars);
    assert.doesNotMatch(matrixHtml(roster,profiles),/class="matrix-point"/);
    assert.match(matrixHtml(roster,profiles),/Alpha/);
});
