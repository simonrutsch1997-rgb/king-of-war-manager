import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
test('dashboard uses separate profile tabs, shared assessment and collapsed archives',()=>{
    const dashboard=readFileSync(new URL('../public/js/views/playerDashboard.js',import.meta.url),'utf8');
    const profile=readFileSync(new URL('../public/js/views/player.js',import.meta.url),'utf8');
    assert.doesNotMatch(dashboard,/pd-trends|pd-dist/);
    assert.doesNotMatch(dashboard,/<details class="card"/);
    assert.match(profile,/class="seg submenu member-subnav" id="playerProfileNav"/);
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
    assert.match(profile,/noteForm\.reset\(\);setEditor\(false\);status\('Notiz gespeichert\.'\);await loadNotes\(\)/);
    assert.match(profile,/jump\.addEventListener\('click',\(\)=>\{activateTab\('overview'\);setEditor\(true\)/);
    assert.match(profile,/cancel\.addEventListener\('click',\(\)=>\{noteForm\.reset\(\);setEditor\(false\)/);
});
