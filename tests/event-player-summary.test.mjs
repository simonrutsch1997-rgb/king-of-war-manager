import test from 'node:test';
import assert from 'node:assert/strict';
import {eventTownHalls,eventPlayerChoices,eventPlayerSummary} from '../public/js/views/event-player-summary.js';
import {kpi} from '../public/js/ui.js';

const data={
    clan:{members:2,memberList:[{tag:'#A',name:'A',townHallLevel:15},{tag:'#B',name:'B',townHallLevel:17}]},
    history:{lastTownHalls:{'#X':{date:'2026-11-12',level:14},'#A':{date:'2026-12-01',level:16}}},
    raids:[{startTime:'20261115T080000.000Z',rosterTownHalls:{'#X':15}}],
    wars:[{startTime:'20261120T080000.000Z',clan:{members:[{tag:'#X',townhallLevel:16}]}}],
    games:{seasons:[{start:'2026-11-22',players:[{tag:'#X',townHall:17,valueAt:'2026-11-28'}]}]}
};
const players=[{tag:'#X',name:'Former'},{tag:'#A',name:'Alpha'},{tag:'#B',name:'Beta'},{tag:'#U',name:'Unknown'}];
test('shared event choices resolve current and historical TH without fabricating unknown values',()=>{
    assert.deepEqual([...eventTownHalls(data)].sort(),[['#A',15],['#B',17],['#X',17]]);
    const choices=eventPlayerChoices(players,data);
    assert.deepEqual(choices.map(p=>[p.tag,p.th,p.membership]),[['#B',17,'Im Clan'],['#A',15,'Im Clan'],['#X',17,'Ausgetreten'],['#U',null,'Ausgetreten']]);
    assert.ok(eventPlayerChoices(players,{...data,dataAvailability:{clan:false}}).every(p=>p.membership==='Kaderstand offen'));
});
test('common event summary uses identical player header and selector while metric count can vary',()=>{
    const choices=eventPlayerChoices(players,data),player=choices[2];
    for(const [selectName,count] of [['cg-player',4],['raidPlayer',3]]){
        const html=eventPlayerSummary({player,players:choices,selectName,period:'6 Events',kpis:Array.from({length:count},()=>kpi('Metric','5'))});
        assert.match(html,/card event-player-summary/);
        assert.match(html,/Town_Hall17\.webp/);
        assert.match(html,/badge loss/);
        assert.match(html,/data-select="(?:cg-player|raidPlayer)"/);
        assert.match(html,/value="#X" selected data-choice-tone="loss"/);
        assert.equal((html.match(/class="kpi"/g)||[]).length,count);
        assert.doesNotMatch(html,/href="#\/members\//);
    }
});
