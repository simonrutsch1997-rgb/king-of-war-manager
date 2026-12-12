import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const view=name=>readFileSync(new URL('../public/js/views/'+name+'.js',import.meta.url),'utf8');
test('profile has one weighted detail and one donation chart, retains raw exports',()=>{
    assert.doesNotMatch(view('playerDashboard'),/pd-weighted/);
    assert.doesNotMatch(view('player'),/plDonations/);
    assert.match(view('player'),/valueDetailsHtml\(row.value\)/);
    assert.match(view('playerDashboard'),/pd-donations/);
    assert.match(view('player'),/name: uiText\("Spendenzähler je Tagesstand"\)/);
    assert.match(view('playerDashboard'),/data-matchup-details/);
});
test('score ranking shares assessment source and dashboard links to specialist views',()=>{
    assert.match(view('memberValue'),/assessment\.rows/);
    assert.doesNotMatch(view('memberValue'),/currentValueContext|loadOffense/);
    assert.match(view('overview'),/id="overviewScore" href="#\/members\/value"/);
    assert.match(view('overview'),/href:'#\/members\/composition'/);
});
