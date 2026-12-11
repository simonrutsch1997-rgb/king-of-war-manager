import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {mountTable} from '../public/js/ui.js';

test('roster paging keeps ten rows, selected players and active page on refresh', () => {
    const listeners=[];
    const wrap={style:{},offsetHeight:320};
    let focused=false;
    const container={
        innerHTML:'',clientWidth:1000,addEventListener(type,fn){if(type==='click')listeners.push(fn);},
        appendChild(){},contains(){return true;},getBoundingClientRect(){return {top:0};},
        querySelector(s){return s==='.table-wrap'?wrap:s.includes('aria-current')?{focus(){focused=true;}}:null;}
    };
    globalThis.window={addEventListener(){}};
    globalThis.document={createElement(){return {style:{},remove(){},querySelectorAll(){return [{getBoundingClientRect(){return {width:100};}}];}};}};
    const selected=new Set([1,12,24]);
    const rows=Array.from({length:25},(_,i)=>({id:i+1,selected:selected.has(i+1)}));
    const table=mountTable(container,{
        columns:[{key:'select',label:'',sortable:false,render:r=>`<input data-player="${r.id}" type="checkbox" ${r.selected?'checked':''}>`}],
        rows,noun:'players',tableClass:'cwl-planner-table',wrapClass:'cwl-planner-scroll'
    });
    const visible=()=>[...container.innerHTML.matchAll(/data-player="(\d+)"/g)].map(m=>Number(m[1]));
    const go=page=>listeners.forEach(fn=>fn({target:{closest(s){return s==='[data-page]'?{dataset:{page:String(page)}}:null;}}}));
    assert.deepEqual(visible(),[1,2,3,4,5,6,7,8,9,10]);
    assert.match(container.innerHTML,/data-player="1" type="checkbox" checked/);
    go(2);
    assert.deepEqual(visible(),[11,12,13,14,15,16,17,18,19,20]);
    assert.match(container.innerHTML,/data-player="12" type="checkbox" checked/);
    assert.match(container.innerHTML,/data-page="2" aria-current="page"/);
    assert.equal(focused,true);
    rows[11].selected=false;rows[13].selected=true;
    table.setRows(rows,{preservePage:true});
    assert.match(container.innerHTML,/data-page="2" aria-current="page"/);
    assert.doesNotMatch(container.innerHTML,/data-player="12" type="checkbox" checked/);
    assert.match(container.innerHTML,/data-player="14" type="checkbox" checked/);
    go(3);
    assert.deepEqual(visible(),[21,22,23,24,25]);
    table.setRows(rows.slice(0,20),{preservePage:true});
    assert.match(container.innerHTML,/data-page="2" aria-current="page"/);
    table.setRows(rows);
    assert.match(container.innerHTML,/data-page="1" aria-current="page"/);
    assert.match(container.innerHTML,/data-player="1" type="checkbox" checked/);
});

test('planner preserves shared table host and full-kader selection behavior',()=>{
    const source=readFileSync(new URL('../public/js/views/cwlPlanner.js',import.meta.url),'utf8');
    assert.match(source,/newRoster\.replaceWith\(oldRoster\);rosterTable\.setRows\(rows,\{preservePage:true\}\)/);
    assert.match(source,/mountTable\(newRoster,\{columns:rosterColumns,rows,/);
    assert.match(source,/draft\.selected=roster\.map\(m=>m\.tag\)/);
    assert.match(source,/draft\.selected=\[\];draft\.unavailable=\{\}/);
});

test('CWL planner presents roster before round planning and retains all seven availability controls',()=>{
    const source=readFileSync(new URL('../public/js/views/cwlPlanner.js',import.meta.url),'utf8');
    const template=source.slice(source.indexOf('content.innerHTML=`<section class="card cwl-planner-overview"'));
    assert.ok(template.indexOf('id="cwlRosterTable"')<template.indexOf('id="cwlRoundSimulation"'));
    assert.ok(template.indexOf('cwl-reward-progress')<template.indexOf('id="cwlLeagueSimulation"'));
    assert.match(source,/cwl-availability-days.*rr\.map\(r=>/);
    assert.match(source,/data-availability=.*data-round=/);
    assert.match(source,/cwl-planner-match-grid/);
});

test('planner tabs keep all panels in the same workspace and share save controls',()=>{
    const source=readFileSync(new URL('../public/js/views/cwlPlanner.js',import.meta.url),'utf8');
    assert.match(source,/let rosterTable=null,activePlannerTab=initialTab/);
    assert.match(source,/panel\.hidden=panel\.dataset\.plannerPanel!==tab/);
    assert.match(source,/if\(target\.dataset\.plannerTab\)\{switchPlannerTab\(target\.dataset\.plannerTab\);return;\}/);
    assert.doesNotMatch(source,/class="seg submenu cwl-planner-tabs"/);assert.match(source,/id="cwlSave"/);
    for(const id of ['roster','rounds','forecast'])assert.match(source,new RegExp('id="planner-panel-'+id+'"'));
});
