import {test} from 'node:test';
import assert from 'node:assert/strict';
import {store} from '../public/js/store.js';
import {warNav,cwlNav} from '../public/js/views/war-nav.js';
import {render as renderCwl} from '../public/js/views/cwl.js';
import {warAnalysisNavigation} from '../public/js/views/reports.js';
import {render as renderWars} from '../public/js/views/wars.js';

test('CW navigation and analysis honor management role, retain legacy report access',()=>{
    store.clan={tag:'#PQL'};store.wars=[];store.history={warlog:[]};store.session={shared:false};
    const root={innerHTML:'',querySelectorAll:()=>[]};
    assert.match(warNav('history'),/href="#\/wars\/history" aria-current="page"/);
    root.innerHTML=warAnalysisNavigation('member-performance');
    assert.doesNotMatch(root.innerHTML,/analysis\/(predictions|war-plan)"/);
    assert.match(root.innerHTML,/analysis\/war-stats"/);
    store.session={shared:true};
    root.innerHTML=warAnalysisNavigation('member-performance');
    assert.match(root.innerHTML,/analysis\/predictions"/);
    assert.match(root.innerHTML,/analysis\/war-plan"/);
    assert.doesNotMatch(root.innerHTML,/analysis\/inactive"/);
    const stop=renderWars(root,{tab:'plan'});stop();
    assert.match(root.innerHTML,/href="#\/wars\/plan" aria-current="page"/);
});
test('CWL history keeps captured seasons and anonymous older logs without invented rankings',()=>{
    store.clan={tag:'#PQL',warLeague:{name:'Champion League I'}};store.wars=[];store.session={shared:false};
    store.cwl=[{season:'2026-12',state:'ended',group:{warLeague:{name:'Crystal League I'},clans:[{tag:'#PQL'}]},wars:[]}];
    store.history={warlog:[{endTime:'20261101T120000.000Z',clan:{stars:21},opponent:{stars:20}}]};
    const root={innerHTML:''};renderCwl(root,{season:'history'});
    assert.match(root.innerHTML,/href="#\/cwl\/2026-12"/);
    assert.match(root.innerHTML,/21 – 20/);
    assert.match(root.innerHTML,/assets\/capital-leagues\/crystal.webp/);
    assert.doesNotMatch(root.innerHTML,/assets\/capital-leagues\/champion.webp/);
    assert.match(root.innerHTML,/cwl-history-table/);
    assert.doesNotMatch(root.innerHTML,/href="#\/cwl\/planner/);
    store.session={shared:true};
    assert.match(cwlNav('roster','2026-12'),/href="#\/cwl\/planner\/2026-12" aria-current="page"/);
});

test('regular war has one ordered lineup switcher; CWL exposes its separate tactical plan',async()=>{
    const {warLineupViews}=await import('../public/js/views/war.js');
    assert.deepEqual(warLineupViews({kind:'regular',attacksPerMember:2}).map(v=>v.value),['plan','matchup','us','them']);
    assert.deepEqual(warLineupViews({kind:'cwl',attacksPerMember:1}).map(v=>v.value),['plan','matchup','us','them']);
});
