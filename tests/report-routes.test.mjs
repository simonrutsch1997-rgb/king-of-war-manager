import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {legacyReportPath} from '../public/js/report-routes.js';
import {memberNav} from '../public/js/views/member-nav.js';
import {store} from '../public/js/store.js';

test('all retired reporting destinations map to canonical feature routes',()=>{
    const expected={'member-performance':'wars/analysis/member-performance','attack-usage':'wars/analysis/attack-usage','war-stats':'wars/analysis/war-stats',predictions:'wars/analysis/predictions','war-plan':'wars/analysis/war-plan','cwl-scorecard':'cwl/scorecard',membership:'members/history',donations:'members/donations',inactive:'members/assessment',raids:'raids/history','clan-games':'games/history',roster:'members/composition'};
    for(const [id,path] of Object.entries(expected))assert.equal(legacyReportPath(id),path);
    assert.equal(legacyReportPath('war-plan','war_2026'), 'wars/analysis/war-plan/war_2026');
    assert.equal(legacyReportPath('inactive','rec:warn'), 'members/assessment/rec%3Awarn');
    assert.equal(legacyReportPath('unknown'),'');
    assert.equal(legacyReportPath('__proto__'),'');
    assert.equal(legacyReportPath(),'');
});
test('member composition is accessible but donation statistics stay management-only',()=>{
    for(const shared of [true,false]){
        store.session={shared};
        assert.match(memberNav('composition'),/members\/composition" aria-current="page"/);
        assert.equal(memberNav('roster').includes('members/donations'),shared);
    }
});
test('no separate reporting navigation or duplicate scorecard remains',()=>{
    const source=readFileSync(new URL('../public/js/main.js',import.meta.url),'utf8');
    assert.doesNotMatch(source,/path: 'reports'/);
    assert.match(source,/history.replaceState\(history.state, '', '#\/' \+ legacyReportPath\(a, b\)\)/);
    const reports=readFileSync(new URL('../public/js/views/reports.js',import.meta.url),'utf8');
    assert.doesNotMatch(reports,/#\/reports|id: 'cwl-scorecard'/);
});
