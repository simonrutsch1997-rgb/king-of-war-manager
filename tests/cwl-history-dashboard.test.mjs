import test from 'node:test';
import assert from 'node:assert/strict';
import {historyEntries,seasonHistoryHtml,leagueLevel} from '../public/js/views/cwlHistory.js';
test('confirmed historical promotions do not invent round data or placements',()=>{
    const entries=historyEntries([],'#280RQCV22');
    assert.equal(entries.length,4);
    assert.ok(entries.every(e=>e.change===1&&e.rank===null&&e.ended.length===0));
    const html=seasonHistoryHtml([],{tag:'#280RQCV22'});
    assert.match(html,/Saisonbilanz/);
    assert.match(html,/Ligaentwicklung/);
    assert.doesNotMatch(html,/href="#\/cwl\/2026/);
    assert.equal(leagueLevel({name:'Gold League I'})+1,leagueLevel({name:'Crystal League III'}));
});
test('partial season does not present final rank and correctly distinguishes relegation',()=>{
    const clan={tag:'#A',stars:40,attacks:15,destructionPercentage:90},opponent={tag:'#B',stars:35,destructionPercentage:80};
    const season={season:'2026-10',state:'ended',group:{warLeague:{name:'Crystal League III'},resultLeague:{name:'Gold League I'},clans:[clan,opponent],rounds:Array(7)},wars:[{ours:true,round:1,state:'warEnded',teamSize:15,clan,opponent}]};
    const e=historyEntries([season],'#A')[0];
    assert.equal(e.change,-1);assert.equal(e.final,false);assert.equal(e.rank,1);
    const html=seasonHistoryHtml([season],clan);
    assert.match(html,/Abstieg/);assert.match(html,/Erfasster Platz/);assert.doesNotMatch(html,/40 : 35/);assert.match(html,/1\/7/);
});

test('league history has real step chart and no redundant season cards',()=>{
    const html=seasonHistoryHtml([],{tag:'#280RQCV22'});
    assert.match(html,/Bestätigte Ligaentwicklung nach Saison/);
    assert.match(html,/\+4 Stufen/);
    assert.match(html,/cwl-history-table/);
    assert.doesNotMatch(html,/cwl-history-card|Leistungsentwicklung/);
});
