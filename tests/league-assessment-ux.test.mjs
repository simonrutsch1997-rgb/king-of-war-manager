import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {leagueAssets} from '../public/js/league-assets.js';
import {distributionForTH,visibleLeagueRows} from '../public/js/league-reference.js';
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
test('profile renders top share, 7 aligned family ticks and 19 observed-range tier icons in details',()=>{
    const root={innerHTML:''};
    renderLeagueSummary(root,{reference,current:{id:105000031,name:'Electro 31'},th:17});
    assert.match(root.innerHTML,/Top 8,4%/);
    assert.doesNotMatch(root.innerHTML,/Spieler in niedrigeren Ligen|NaN|Invalid Date/);
    assert.equal((root.innerHTML.match(/<image href=/g)||[]).length,7);
    assert.equal((root.innerHTML.match(/class="ps-league-tier(?: |")/g)||[]).length,19);
    assert.match(root.innerHTML,/19 angezeigte Ligastufen/);
    assert.ok(root.innerHTML.includes(leagueAssets.get(105000026).icon));
    assert.ok(root.innerHTML.includes(leagueAssets.get(105000031).icon));
});

test('chart range follows each TH in the real import, without changing the full distribution',()=>{
    for(const [th,first,last] of [[12,1,25],[16,8,34],[17,17,35],[18,20,36]]){
        const ref={...reference,tiers:leagueNames.map((name,i)=>({id:105000001+i,name,counts:{[th]:f.rows[th-7][i]}}))};
        const d=distributionForTH(ref,th,105000000+first);
        const rows=visibleLeagueRows(d.rows);
        assert.equal(rows[0].id,105000000+first);
        assert.equal(rows.at(-1).id,105000000+last);
        assert.equal(rows.length,last-first+1);
        assert.equal(rows.reduce((sum,r)=>sum+r.n,0),d.total);
        assert.equal(d.rows.length,36);
        const root={innerHTML:''};
        renderLeagueSummary(root,{reference:ref,current:{id:105000000+first},th});
        assert.equal((root.innerHTML.match(/<rect [^>]*class="ps-league-bar/g)||[]).length,rows.length);
    }
});
test('empty outer tiers are removed but interior zeros and single-tier distributions remain',()=>{
    const rows=[0,5,0,9,0].map((n,i)=>({id:105000001+i,n}));
    assert.deepEqual(visibleLeagueRows(rows).map(r=>r.n),[5,0,9]);
    assert.deepEqual(visibleLeagueRows([{n:0},{n:3},{n:0}]),[{n:3}]);
    assert.deepEqual(visibleLeagueRows([{n:0}]),[]);
    assert.deepEqual(visibleLeagueRows([]),[]);
});
test('a current tier outside the observed range stays in the profile but is not added to the chart',()=>{
    const root={innerHTML:''};
    renderLeagueSummary(root,{reference,current:{id:105000036,name:'Legend I'},th:17});
    assert.match(root.innerHTML,/Legend I/);
    assert.match(root.innerHTML,/außerhalb des erfassten Bereichs/);
    assert.doesNotMatch(root.innerHTML,/class="ps-league-bar is-current"/);
    assert.equal((root.innerHTML.match(/<rect [^>]*class="ps-league-bar/g)||[]).length,19);
});

test('profile KPI uses identical current TH rank and handles missing or former observations',async()=>{
    const {renderLeagueRankKpi}=await import('../public/js/views/playerSummary.js');
    const root={innerHTML:''};
    renderLeagueRankKpi(root,{reference,current:{id:105000031,name:'Electro 31'},th:17});
    assert.match(root.innerHTML,/Top 8,4%/);
    renderLeagueRankKpi(root,{reference,current:{id:105000031},th:17,isCurrent:false});
    assert.doesNotMatch(root.innerHTML,/Top 8,4%/);
    assert.match(root.innerHTML,/—/);
    const source=readFileSync(new URL('../public/js/views/player.js',import.meta.url),'utf8');
    assert.ok(source.indexOf('id="playerDashboard"')<source.indexOf('id="playerLeagueRank"'));
    assert.ok(source.indexOf('id="playerAdminRole"')>source.indexOf('id="plAttacks"'));
});
