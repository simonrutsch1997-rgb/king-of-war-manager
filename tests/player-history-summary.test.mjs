import test from 'node:test';
import assert from 'node:assert/strict';
import {historySummary,leagueHistory} from '../public/js/player-history-summary.js';
test('CW and CWL remain separate; exact gaps and unknown usage are preserved',()=>{
    const {formats,matchups}=historySummary([{kind:'CW',th:16,target:18,stars:2,destruction:99},{kind:'CW',th:17,target:17,stars:3,destruction:100},{kind:'CWL',th:16,target:18,stars:1,destruction:60},{kind:'CWL',th:null,target:18,stars:3,destruction:100}],[{kind:'CW',used:1,available:2,attacks:[{stars:2,destruction:99}]},{kind:'CW',used:null,available:null},{kind:'CWL',used:0,available:1,attacks:[]}]);
    assert.deepEqual(formats.map(r=>[r.kind,r.n,r.known,r.rate,r.missed]),[['CW',2,1,50,1],['CWL',2,1,0,1]]);
    assert.deepEqual(matchups.map(r=>[r.kind,r.gap,r.n,r.triple]),[['CW',0,1,100],['CW',2,1,0],['CWL',2,1,0]]);
    assert.equal(historySummary().formats[0].rate,null);
});
test('league history groups only consecutive modern tier observations',()=>{
    const d=(date,league_id=1)=>({date,league_id,league_name:'Dragon',town_hall:17});
    assert.deepEqual(leagueHistory([d('2026-12-01'),d('2026-12-02'),d('2026-12-04'),d('2026-12-05',null)]).map(r=>[r.date,r.last]),[['2026-12-04','2026-12-04'],['2026-12-01','2026-12-02']]);
});

test('historical summary respects perfect war allowance and rejects incomplete participation',()=>{
 const a={kind:'CW',stars:3,destruction:100};
 const result=historySummary([a,{kind:'CW',stars:3,destruction:80}],[{kind:'CW',used:1,available:2,usageAvailable:1,attacks:[a]},{kind:'CW',used:2,available:2,attacks:[a]}]).formats[0];
 assert.equal(result.n,1);assert.equal(result.known,1);assert.equal(result.rate,100);assert.equal(result.missed,0);
});
