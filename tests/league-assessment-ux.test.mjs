import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {leagueAssets} from '../public/js/league-assets.js';
import {distributionForTH} from '../public/js/league-reference.js';
import {topShareLabel,renderLeagueSummary} from '../public/js/views/playerSummary.js';
import {leagueNames} from '../worker/clashspot-reference.js';
const f=JSON.parse(readFileSync(new URL('./fixtures/clashspot-counts.json',import.meta.url),'utf8'));
const reference={source:'clashspot',manual:true,complete:true,importedAt:'2026-12-10T00:00:00Z',tiers:leagueNames.map((name,i)=>({id:105000001+i,name,counts:{17:f.rows[10][i]}}))};
test('all 36 ranked tiers have exact official CDN references independent of roster',()=>{
    for(let i=1;i<=36;i++){
        const a=leagueAssets.get(105000000+i);
        assert.ok(a);assert.match(a.icon,/^https:\/\/api-assets\.clashofclans\.com\/leaguetiers\/125\//);
        assert.equal(a.name.replace('P.E.K.K.A.','P.E.K.K.A'),leagueNames[i-1]);
    }
});
test('top share includes ties and uses conservative display precision',()=>{
    const d=distributionForTH(reference,17,105000031);
    assert.equal(d.top.toFixed(2),'8.37');
    assert.equal(topShareLabel(d),'8,4%');
    assert.equal(topShareLabel({top:.01}),'<0,1%');
    assert.equal(topShareLabel({top:0}),'—');
    assert.equal(topShareLabel({top:100}),'100,0%');
});
test('profile renders top share, 12 aligned family ticks and all 36 exact tier icons in details',()=>{
    const root={innerHTML:''};
    renderLeagueSummary(root,{reference,current:{id:105000031,name:'Electro 31'},th:17});
    assert.match(root.innerHTML,/Top 8,4%/);
    assert.doesNotMatch(root.innerHTML,/Spieler in niedrigeren Ligen|NaN|Invalid Date/);
    assert.equal((root.innerHTML.match(/<image href=/g)||[]).length,12);
    assert.equal((root.innerHTML.match(/class="ps-league-tier(?: |")/g)||[]).length,36);
    assert.match(root.innerHTML,/Alle 36 Ligastufen/);
    assert.ok(root.innerHTML.includes(leagueAssets.get(105000026).icon));
    assert.ok(root.innerHTML.includes(leagueAssets.get(105000031).icon));
});
