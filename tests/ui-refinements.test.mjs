import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { store } from '../public/js/store.js';
import { currentActivityRows } from '../public/js/activity-data.js';
import { defaultRules } from '../public/js/activity-rules.js';
import { render as renderMembers } from '../public/js/views/members.js';
import { mountScorecard } from '../public/js/views/cwlScorecard.js';

test('roster card border classes match current management evaluations and disappear on historical snapshots', async () => {
    const now = new Date();
    const ago = d => new Date(+now-d*86400000).toISOString();
    const roster = ['A','B','C'].map(name => ({tag:'#'+name,name,townHallLevel:16,expLevel:100,role:'member',trophies:1000,donations:0,donationsReceived:0}));
    const settings = defaultRules({demo:true});
    Object.assign(store, {clan:{memberList:roster}, memberDates:Array.from({length:31},(_,i)=>ago(i).slice(0,10)),
        dataAvailability:{},history:{trackingSince:ago(60),joinedAt:{'#A':{date:ago(60),beforeTracking:true},'#B':{date:ago(60),beforeTracking:true},'#C':{date:ago(1),beforeTracking:false}}},
        wars:[{kind:'regular',state:'warEnded',startTime:ago(10),endTime:ago(9),attacksPerMember:2,clan:{members:[{tag:'#A',attacks:[{stars:3},{stars:3}]},{tag:'#B',attacks:[]}]}}],
        raids:[{state:'ended',startTime:ago(7),endTime:ago(4),members:[{tag:'#A',attacks:6}]}],games:{seasons:[{start:ago(14),end:ago(8),players:[{tag:'#A',value:4000,startValue:0,startAt:ago(15),valueAt:ago(7)},{tag:'#B',value:0,startValue:0,startAt:ago(15),valueAt:ago(7)}]}]}});
    const rows = currentActivityRows(settings);
    assert.deepEqual(rows.map(r=>r.status),['active','violation','grace']);
    globalThis.fetch = async path => path === 'api/clan-rules' ? Response.json({settings,revision:1}) : Response.json({members:roster});
    const grid={innerHTML:''}, count={}, handlers={};
    const root={innerHTML:'',querySelector(key){if(key==='#memberGrid')return grid;if(key==='#memberCount')return count;return {addEventListener(event,fn){handlers[key]=fn;}};}};
    const cleanup=renderMembers(root);
    await new Promise(resolve=>setImmediate(resolve));
    for (const row of rows) assert.match(grid.innerHTML,new RegExp('member-card activity-status-'+row.status+'[^>]*href="#/members/'+row.tag.slice(1)+'"'));
    await handlers['[data-select="date"]']({target:{value:store.memberDates[1]}});
    assert.doesNotMatch(grid.innerHTML,/activity-status-/);
    await handlers['[data-select="date"]']({target:{value:store.memberDates[0]}});
    assert.match(grid.innerHTML,/activity-status-active/);
    cleanup();
});

test('report scorecard starts with score and ends with R1–R7; existing CWL view stays unchanged', () => {
    globalThis.window={addEventListener(){}};
    const season={season:'2026-12',wars:Array.from({length:7},(_,i)=>({round:i+1,ours:true,state:'warEnded',clan:{members:[{tag:'#A',name:'A',townhallLevel:16,mapPosition:1,attacks:[{defenderTag:'#B',stars:3,destructionPercentage:100}]}]},opponent:{name:'Opp',members:[{tag:'#B',townhallLevel:16,mapPosition:1}]}}))};
    const table={innerHTML:'',addEventListener(){},clientWidth:1000};
    const root={querySelector:key=>key==='#cwlScoreTable'?table:null,querySelectorAll:()=>[]};
    mountScorecard(root,season,{summaryFirst:true});
    const keys=()=>[...table.innerHTML.matchAll(/data-sort="([^"]+)"/g)].map(m=>m[1]);
    assert.deepEqual(keys(),['score','name','attacks','stars','triples','vsExpected','avg','missed','conceded','r1','r2','r3','r4','r5','r6','r7']);
    assert.match(table.innerHTML,/aria-sort="descending"[^>]*><button[^>]*data-sort="score"/);
    mountScorecard(root,season);
    assert.equal(keys()[0],'name');
    assert.equal(keys().at(-1),'score');
    const report=readFileSync(new URL('../public/js/views/reports.js',import.meta.url),'utf8');
    assert.match(report,/mountScorecard\(body, season, \{ summaryFirst: true \}\)/);
});

test('management navigation immediately precedes reports',()=>{
    const source=readFileSync(new URL('../public/js/main.js',import.meta.url),'utf8');
    assert.match(source,/path: 'activity'[^\n]*\n\s*\{ path: 'reports'/);
});
