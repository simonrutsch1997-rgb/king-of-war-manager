import test from 'node:test';
import assert from 'node:assert/strict';
import {comparisonOffense,offenseSource} from '../public/js/war-offense.js';

const start='20261202T100000.000Z',now=Date.parse('2026-12-14T10:00:00Z');
const historical={tag:'A',th:16,score:75,at:'2026-12-01T10:00:00Z'};
const current={tag:'B',th:16,score:80,at:'2026-12-13T10:00:00Z'};
const input={rosters:[[['A',16]],[['B',16]]],phase:'ended',start,size:1};
test('Historical and current comparisons always select one source for both sides',()=>{
    for(const kind of ['regular','cwl']){
        const compare=(extra=[])=>comparisonOffense({...input,kind},[historical,current],extra,now);
        assert.deepEqual(compare().sides.map(s=>s.mean),[75,null]);
        assert.deepEqual(compare().missing,[['A',16]]);
        assert.equal(compare([{...current,tag:'A',th:17}]).current,false);
        const result=compare([{...current,tag:'A',score:85}]);
        assert.deepEqual(result.sides.map(s=>s.mean),[85,80]);
        assert.equal(result.current,true);
        const archived=comparisonOffense({...input,kind},[historical,{...historical,tag:'B',score:70}],[current],now);
        assert.deepEqual(archived.sides.map(s=>s.mean),[75,70]);
        assert.equal(archived.current,false);
        assert.equal(archived.missing.length,0);
    }
});
test('Both lineups share one batch queue, unknown values never count as zero and repeated renders reuse results',async()=>{
    const batchSizes=[];
    const source=offenseSource(async batch=>{
        batchSizes.push(batch.length);
        return Object.fromEntries(batch.map(([tag,th])=>[tag,{th,score:tag==='3'?null:tag==='4'?0:80,fetchedAt:new Date().toISOString()}]));
    });
    const tags=Array.from({length:12},(_,i)=>[String(i),16]);
    await Promise.all([source.ensure(tags),source.ensure(tags)]);
    await source.ensure(tags);
    assert.deepEqual(batchSizes,[5,5,2]);
    assert.equal(source.values().length,11);
    assert.equal(source.values().find(p=>p.tag==='4').score,0);
    assert.equal(source.values().some(p=>p.tag==='3'),false);
});
test('A detached round stops issuing lookups and a new view can take over',async()=>{
    const seen=[];
    const source=offenseSource(async batch=>{
        seen.push(batch);
        return {A:{score:90,th:16,fetchedAt:new Date().toISOString()}};
    });
    let mounted=true;
    const old=source.ensure([['A',16]],()=>mounted);
    mounted=false;
    await Promise.all([old,source.ensure([['A',16]])]);
    assert.equal(seen.length,1);
    assert.equal(source.values()[0].score,90);
});
test('Comparison lookups read the production cache and fetch gaps without writing scouting or historical profiles',async t=>{
    const {scoutPlayers}=await import('../worker/scouting.js');
    const {demoPlayer}=await import('../worker/offense.js');
    const {CocApi}=await import('../worker/coc.js');
    const A='#PQP',B='#YQP',entries=[{tag:A,th:16},{tag:B,th:16}];
    const env={COC_API_TOKEN:'fixture',DB:{prepare(sql){
        assert.match(sql,/^SELECT /);
        return {bind:()=>({all:async()=>({results:[{tag:A,data:JSON.stringify(demoPlayer(A,16)),fetched_at:new Date().toISOString()}]})})};
    }}};
    const get=t.mock.method(CocApi.prototype,'get',async()=>demoPlayer(B,16));
    const result=await scoutPlayers(env,entries,{comparison:true});
    assert.equal(get.mock.calls.length,1);
    assert.ok(entries.every(({tag})=>Number.isFinite(result[tag].score)));
});
