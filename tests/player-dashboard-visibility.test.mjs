import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
test('dashboard uses separate profile tabs, shared assessment and collapsed archives',()=>{
    const dashboard=readFileSync(new URL('../public/js/views/playerDashboard.js',import.meta.url),'utf8');
    const profile=readFileSync(new URL('../public/js/views/player.js',import.meta.url),'utf8');
    assert.doesNotMatch(dashboard,/pd-trends|pd-dist/);
    assert.doesNotMatch(dashboard,/<details class="card"/);
    assert.match(profile,/subnav\(tr\(\x27Player\x27\)/);
    assert.match(profile,/id:\x27playerProfileNav\x27,hook:\x27data-profile-tab\x27/);
    assert.match(dashboard,/select\('profileRange'/);
    assert.match(dashboard,/id="pd-activity"/);
    assert.match(dashboard,/activityPanelHtml\(data.activity\)/);
    assert.match(profile,/activityBadge\(assessment.activity,true\)/);
    assert.match(profile,/dashboard.update\(\{activity:assessment,value:row.value/);
    assert.match(profile,/<details class="card" id="playerTrackingDetails" data-profile-section="history" hidden>/);
    assert.match(dashboard,/data-profile-section="combat"/);
    assert.match(profile,/data-profile-tab/);
});

test('private profile notes remain visible independently of the collapsed editor',()=>{
    const profile=readFileSync(new URL('../public/js/views/player.js',import.meta.url),'utf8');
    assert.match(profile,/id="playerNoteJump"[^>]*aria-expanded="false"/);
    assert.match(profile,/id="playerNoteForm" hidden/);
    assert.match(profile,/<\/form><p[^>]*id="playerNoteMessage"[^>]*><\/p><div id="playerNoteList">/);
    assert.match(profile,/noteForm\.reset\(\);setEditor\(false\);status\(uiText\("Eintrag gespeichert\."\)\);await refresh\(\)/);
    assert.match(profile,/data-entry-kind=\\?"warning\\?"/);assert.match(profile,/data-entry-action=\\?"revoke\\?"/);assert.match(profile,/data-entry-action=\\?"delete\\?"/);
    assert.match(profile,/cancel\.addEventListener\('click',\(\)=>\{noteForm\.reset\(\);setEditor\(false\)/);
});

test('profile overview shows monthly performance, activity, development and management within the shared layout',()=>{
 const dashboard=readFileSync(new URL('../public/js/views/playerDashboard.js',import.meta.url),'utf8');
 const profile=readFileSync(new URL('../public/js/views/player.js',import.meta.url),'utf8');
 assert.match(dashboard,/id="pd-overview-grid" data-profile-section="overview"/);
 for(const id of ['pd-overview-stars','pd-overview-activity','pd-overview-development'])assert.ok(dashboard.includes(id));
 assert.match(profile,/class="stack player-profile-layout">\$\{subnav\(/);
 assert.match(profile,/dashboardRoot\.after\(notes\)/);
 assert.match(profile,/Spendenverhältnis/);
});
