import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
test('dashboard charts are visible without disclosure, activity card uses shared assessment, archives stay collapsed',()=>{
    const dashboard=readFileSync(new URL('../public/js/views/playerDashboard.js',import.meta.url),'utf8');
    const profile=readFileSync(new URL('../public/js/views/player.js',import.meta.url),'utf8');
    assert.doesNotMatch(dashboard,/pd-trends|<details/);
    assert.match(dashboard,/id="pd-activity"/);
    assert.match(dashboard,/activityPanelHtml\(data.activity\)/);
    assert.match(profile,/activityBadge\(assessment.activity,true\)/);
    assert.match(profile,/dashboard.update\(\{activity:assessment,value:row.value/);
    assert.match(profile,/<details class="card" id="playerTrackingDetails">/);
});
