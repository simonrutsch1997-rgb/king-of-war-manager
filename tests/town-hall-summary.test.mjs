import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { townHallStats, rosterDistributionHtml, mountTownHallSummary, townHallSummaryHtml } from '../public/js/views/townHallSummary.js';

const own=[{townHallLevel:18},{townHallLevel:18},{townHallLevel:16},{townHallLevel:15}];
const lineup=[{townhallLevel:18},{townhallLevel:16}];
const clan={name:'King & War',tag:'#TEST'};
const warOptions=[{value:'war0',label:'CW',roster:lineup}];
const fake=()=>({innerHTML:'',addEventListener(_,fn){this.click=fn;},removeEventListener(){this.click=null;},querySelector(){return null;}});
const settle=()=>new Promise(resolve=>setImmediate(resolve));

test('distribution supports clan and CW rosters and never treats unknown levels as TH1',()=>{
    assert.deepEqual(townHallStats([...own,...lineup,{}, {townHallLevel:0}]),{
        total:8, known:6, unknown:2, average:101/6, levels:[{th:18,count:3},{th:16,count:2},{th:15,count:1}]
    });
    assert.equal(townHallStats([{}]).average,null);
    assert.deepEqual(townHallStats([]).levels,[]);
});

test('summary uses existing TH assets, escaped names, scope and average',()=>{
    const html=townHallSummaryHtml({clan,href:'#/clans/TEST',options:[{value:'clan',label:'Clan'},...warOptions],selected:'clan',roster:own});
    assert.match(html,/King &amp; War/);
    assert.match(html,/Town_Hall18\.webp/);
    assert.match(html,/TH 18<\/span><strong>2<span>×/);
    assert.match(html,/data-th-scope="clan" aria-pressed="true"/);
    assert.match(html,/16[.,]8/);
});

test('opponent live roster and CW lineups are distinct and selectable',async()=>{
    const node=fake();
    const stop=mountTownHallSummary(node,{clan,href:'#',remote:true,warOptions},async()=>({...clan,memberList:own}));
    await settle();
    assert.match(node.innerHTML,/16[.,]8/);
    node.click({target:{closest:()=>({dataset:{thScope:'war0'}})}});
    assert.match(node.innerHTML,/data-th-scope="war0" aria-pressed="true"/);
    assert.match(node.innerHTML,/17[.,]0/);
    assert.doesNotMatch(node.innerHTML,/Town_Hall15/);
    stop();
    assert.equal(node.click,null);
});

test('unavailable opponent roster falls back to known CW lineup, not a fictional clan roster',async()=>{
    const node=fake();
    const stop=mountTownHallSummary(node,{clan,href:'#',remote:true,warOptions},async()=>{throw Error('offline');});
    await settle();
    assert.match(node.innerHTML,/data-th-scope="war0" aria-pressed="true"/);
    assert.match(node.innerHTML,/17[.,]0/);
    node.click({target:{closest:()=>({dataset:{thScope:'clan'}})}});
    assert.doesNotMatch(node.innerHTML,/Town_Hall18/);
    stop();
});

test('overview shows roster immediately under header and opponent details below active scoreboard',()=>{
    const source=readFileSync(new URL('../public/js/views/overview.js',import.meta.url),'utf8');
    assert.match(source,/roster:'<div id="overviewOwnTH"><\/div>'/);
    assert.match(source,/\$\{personal\?memberTasksHtml\(personal,now\):''\}/);
    assert.match(source,/\$\{management\|\|!personal\?blocks.roster:''\}/);
    assert.match(source,/warHero\(w,[^\n]+dashboardOpponentRosterHtml\(\{opponent:w\.opponent/);
});

test('dashboard roster has its own heading, no duplicate clan badge or CW metric, and distribution meters',()=>{
    const html=townHallSummaryHtml({clan,href:'#/members/roster',options:[{value:'clan',label:'Clan'}],selected:'clan',roster:own,dashboard:true});
    assert.match(html,/dashboard-roster/);assert.match(html,/overview-meter/);
    assert.doesNotMatch(html,/th-summary-badge|Average usage across/);
});

test('dashboard roster union axis always starts with highest town hall',()=>{
 const html=townHallSummaryHtml({clan,href:'#',options:[{value:'clan',roster:own},...warOptions],selected:'clan',roster:own,dashboard:true});
 assert.deepEqual([...html.matchAll(/class="th-summary-label">TH (\d+)/g)].map(m=>Number(m[1])),[18,17,16,15]);
});

test('common roster distribution shows exact shares and leaves missing TH outside the visible buckets',()=>{
 const stats=townHallStats([{townHallLevel:17},{townHallLevel:17},{townHallLevel:16},{}]);
 const html=rosterDistributionHtml(stats);
 assert.match(html,/TH 17<\/span><strong>2<span>×<\/span><\/strong><small class="note">50%/);
 assert.match(html,/TH 16<\/span><strong>1<span>×<\/span><\/strong><small class="note">25%/);
 assert.equal(stats.unknown,1);
});
