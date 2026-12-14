import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { store } from '../public/js/store.js';
import { currentActivityRows } from '../public/js/activity-data.js';
import { defaultRules } from '../public/js/activity-rules.js';
import { render as renderMembers } from '../public/js/views/members.js';
import { render as renderActivity } from '../public/js/views/activity.js';
import { mountScorecard } from '../public/js/views/cwlScorecard.js';

test('roster card border classes match current management evaluations and disappear on historical snapshots', async () => {
    store.session={tag:"shared-admin",shared:true};
    const now = new Date();
    const ago = d => new Date(+now-d*86400000).toISOString();
    const roster = ['A','B','C'].map(name => ({tag:'#'+name,name,townHallLevel:16,expLevel:100,role:'member',trophies:1000,donations:0,donationsReceived:0}));
    const settings = defaultRules({demo:true});
    Object.assign(store, {clan:{memberList:roster}, memberDates:Array.from({length:31},(_,i)=>ago(i).slice(0,10)),
        dataAvailability:{},history:{trackingSince:ago(60).slice(0,10),joinedAt:{'#A':{date:ago(60).slice(0,10),beforeTracking:true},'#B':{date:ago(60).slice(0,10),beforeTracking:true},'#C':{date:ago(1).slice(0,10),beforeTracking:false}}},
        wars:[{kind:'regular',state:'warEnded',startTime:ago(10),endTime:ago(9),attacksPerMember:2,teamSize:2,clan:{attacks:2,members:[{tag:'#A',attacks:[{stars:3,destructionPercentage:100},{stars:3,destructionPercentage:100}]},{tag:'#B',attacks:[]}]}}],
        raids:[{state:'ended',rosterTags:['#A','#B'],startTime:ago(7),endTime:ago(4),totalAttacks:6,members:[{tag:'#A',attacks:6,attackLimit:5,bonusAttackLimit:1}]}],games:{seasons:[{start:ago(14),end:ago(8),players:[{tag:'#A',value:4000,startValue:0,startAt:ago(15),valueAt:ago(7)},{tag:'#B',value:0,startValue:0,startAt:ago(15),valueAt:ago(7)}]}]}});
    const rows = currentActivityRows(settings);
    assert.deepEqual(rows.map(r=>r.status),['active','violation','grace']);
    globalThis.fetch = async path => path === 'api/clan-rules' ? Response.json({settings,revision:1}) : Response.json({members:roster});
    const grid={innerHTML:''}, count={}, handlers={};
    const root={innerHTML:'',querySelector(key){if(key==='#memberGrid')return grid;if(key==='#memberCount')return count;return {addEventListener(event,fn){handlers[key]=fn;}};}};
    const cleanup=renderMembers(root);
    assert.match(root.innerHTML,/href="#\/members" aria-current="page"/);
    assert.doesNotMatch(root.innerHTML,/blacklist/i);
    await new Promise(resolve=>setImmediate(resolve));
    for (const row of rows) assert.match(grid.innerHTML,new RegExp('member-card[^"]* activity-status-'+row.status+'[^>]*href="#/members/'+row.tag.slice(1)+'"'));
    await handlers['[data-select="date"]']({target:{value:store.memberDates[1]}});
    assert.doesNotMatch(grid.innerHTML,/activity-status-/);
    await handlers['[data-select="date"]']({target:{value:store.memberDates[0]}});
    assert.match(grid.innerHTML,/activity-status-active/);
    assert.doesNotMatch(grid.innerHTML,/member-stats|Gespendet|Erhalten/);
    assert.doesNotMatch(root.innerHTML,/value="(?:donations|received)"/);
    const player=readFileSync(new URL('../public/js/views/player.js',import.meta.url),'utf8');
    assert.match(player,/Spendenzähler je Tagesstand/);
    assert.match(player,/\(donation\|\|\[\]\)\.map/);
    cleanup();
});

test('canonical CWL scorecard starts with score and end with R1–R7', () => {
    globalThis.window={addEventListener(){}};
    const season={season:'2026-12',wars:Array.from({length:7},(_,i)=>({round:i+1,ours:true,state:'warEnded',clan:{members:[{tag:'#A',name:'A',townhallLevel:16,mapPosition:1,attacks:[{defenderTag:'#B',stars:3,destructionPercentage:100}]}]},opponent:{name:'Opp',members:[{tag:'#B',townhallLevel:16,mapPosition:1}]}}))};
    const table={innerHTML:'',addEventListener(){},clientWidth:1000,querySelector(){return null;}};
    const root={querySelector:key=>key==='#cwlScoreTable'?table:null,querySelectorAll:()=>[]};
    mountScorecard(root,season,{summaryFirst:true});
    const keys=()=>[...table.innerHTML.matchAll(/data-sort="([^"]+)"/g)].map(m=>m[1]);
    assert.deepEqual(keys(),['score','name','attacks','stars','triples','vsExpected','avg','missed','conceded','r1','r2','r3','r4','r5','r6','r7']);
    assert.match(table.innerHTML,/aria-sort="descending"[^>]*><button[^>]*data-sort="score"/);
    mountScorecard(root,season);
    assert.equal(keys()[0],'name');
    assert.equal(keys().at(-1),'score');
    const report=readFileSync(new URL('../public/js/views/reports.js',import.meta.url),'utf8');
    assert.doesNotMatch(report,/mountScorecard\(body, season, \{ summaryFirst: true \}\)/);
    const cwl=readFileSync(new URL('../public/js/views/cwl.js',import.meta.url),'utf8');
    assert.match(cwl,/mountScorecard\(body, season, \{ summaryFirst: true, bonusRoot:/);
});

test('management is now inside members and old bookmarks still work',()=>{
    const source=readFileSync(new URL('../public/js/main.js',import.meta.url),'utf8');
    assert.doesNotMatch(source,/path: 'activity'/);
    assert.match(source,/a === 'activity' \|\| a === 'rules'/);
    assert.match(source,/case 'activity': return \{ view: activity, section: 'members'/);
    assert.doesNotMatch(source,/renderAlerts|loadBlacklist/);
});

test('admins can edit rules and regular members cannot read them', async () => {
    store.session={tag:'shared-admin',shared:true};
    const settings = defaultRules();
    const calls = [];
    globalThis.fetch = async (path, options) => {
        calls.push({path, options});
        return Response.json({settings,revision:1,canEdit:true});
    };
    globalThis.window = {addEventListener(){}};
    const nodes = new Map();
    const getNode = key => {
        if (!nodes.has(key)) nodes.set(key,{innerHTML:'',addEventListener(event,fn){this[event]=fn;},querySelector:getNode,clientWidth:1000});
        return nodes.get(key);
    };
    const root={innerHTML:'',querySelector:getNode,querySelectorAll:()=>[]};
    const cleanupActivity=renderActivity(root,{tab:'activity'});
    await new Promise(resolve=>setImmediate(resolve));
    assert.match(root.innerHTML,/href="#\/members\/assessment" aria-current="page"/);
    assert.match(root.innerHTML,/data-export="xlsx"/);
    assert.match(getNode('#activityTable').innerHTML,/activity-status-unrated/,getNode('#activityContent').innerHTML);
    cleanupActivity();
    const cleanupRules=renderActivity(root,{tab:'rules'});
    await new Promise(resolve=>setImmediate(resolve));
    assert.match(root.innerHTML,/href="#\/members\/rules" aria-current="page"/);
    assert.doesNotMatch(root.innerHTML,/data-export=/);
    const html=getNode('#activityContent').innerHTML;
    assert.match(html,/id="activityRuleForm"/);
    assert.doesNotMatch(html,/<fieldset disabled/);
    assert.match(html,/<button type="submit" class="btn btn-primary" >/);
    assert.equal(typeof getNode('#activityRuleForm').submit,'function');
    assert.equal(calls.filter(c=>c.path==='api/clan-rules').length,2);
    assert.equal(calls.filter(c=>c.path==='api/activity-monitor').length,1);
    getNode('[name="period"]').value = '60';
    getNode('[name="grace"]').value = '7';
    getNode('#activityRuleForm').elements={rushEnabled:{checked:true},rushMin:{value:'55'}};
    for (const [k,v] of Object.entries(settings.rules)) {
        getNode(`[data-enabled="${k}"]`).checked = v.enabled;
        getNode(`[data-limit="${k}"]`).value = String(v.value);
    }
    await getNode('#activityRuleForm').submit({preventDefault(){}});
    const writes=calls.filter(c=>c.options?.method==='PUT');
    assert.equal(writes.length,1);
    assert.equal(writes[0].path,'api/clan-rules');
    assert.equal(JSON.parse(writes[0].options.body).settings.periodDays,60);
    assert.deepEqual(JSON.parse(writes[0].options.body).settings.rushReview,{enabled:true,offenseMin:55});
    assert.equal(JSON.parse(writes[0].options.body).expectedRevision,1);
    cleanupRules();
    store.session={tag:'#A',role:'member',shared:false};
    globalThis.fetch=async()=>Response.json({settings,revision:1,canEdit:false});
    const cleanupMember=renderActivity(root,{tab:'rules'});
    await new Promise(resolve=>setImmediate(resolve));
    assert.doesNotMatch(root.innerHTML,/href="#\/members\/rules"/);
    assert.doesNotMatch(root.innerHTML,/activityRuleForm/);
    cleanupMember?.();store.session=null;
});
