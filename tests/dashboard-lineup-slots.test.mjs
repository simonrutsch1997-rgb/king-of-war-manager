import test from 'node:test';
import assert from 'node:assert/strict';
import {dashboardWarDetailsHtml} from '../public/js/views/warParts.js';
import {roundComparison} from '../public/js/views/cwlLineups.js';
import {memberCwlComparison} from '../public/js/views/memberCwl.js';
const player=(tag,name,position,th)=>({tag,name,mapPosition:position,townhallLevel:th,attacks:[]});
const war={id:'w',state:'warEnded',kind:'cwl',teamSize:3,clan:{tag:'#OWN',name:'Own clan',members:[player('#A','Alice',42,17),player('#B','Bob',7,18),player('#C','Charlie',19,17)]},opponent:{tag:'#ENEMY',name:'Enemy clan',members:[player('#D','Delta',1,18),player('#E','Echo',2,17),player('#F','Foxtrot',3,17)]}};
const positions=html=>[...(html.split('data-cwl-mode-panel="roster"').at(-1)).matchAll(/<small>#(\d+) · RH \d+<\/small><(?:strong|a|button)(?: [^>]*)?>([^<]+)<\//g)].map(m=>[+m[1],m[2]]);
test('dashboard details compact sparse CWL roster indices and preserve paired slot order',()=>{
 assert.deepEqual(positions(dashboardWarDetailsHtml(war)),[[1,'Bob'],[1,'Delta'],[2,'Charlie'],[2,'Echo'],[3,'Alice'],[3,'Foxtrot']]);
});
test('confirmed CW positions are not renumbered by TH or input array order',()=>{
 const cw={...war,kind:'regular',clan:{...war.clan,members:[player('#A','Alice',1,16),player('#B','Bob',3,18),player('#C','Charlie',2,17)]}};
 assert.deepEqual(positions(dashboardWarDetailsHtml(cw)).filter((_,i)=>i%2===0),[[1,'Alice'],[2,'Charlie'],[3,'Bob']]);
});
test('forecast and preparation use the shared planned positions rather than historical registered map numbers',()=>{
 const planned=[player('#X','Xavier',40,17),player('#Y','Yvonne',32,18),player('#Z','Zara',21,17)];
 const prep={...war,state:'preparation'};
 const comparison=roundComparison({fixed:false,war:prep},planned,3);
 assert.deepEqual(positions(dashboardWarDetailsHtml(prep,{comparison})).filter((_,i)=>i%2===0),[[1,'Yvonne'],[2,'Xavier'],[3,'Zara']]);
 const future={...war,state:'preparation',clan:{...war.clan,members:planned}};
 assert.deepEqual(positions(dashboardWarDetailsHtml(future,{projected:true})).filter((_,i)=>i%2===0),[[1,'Yvonne'],[2,'Xavier'],[3,'Zara']]);
 const result=memberCwlComparison({season:{wars:[prep]},clan:prep.clan,war:prep,opponent:prep.opponent,roster:new Map(planned.map(m=>[m.tag,m])),lineup:planned.map(m=>m.tag),round:1,tag:'#X',withPersonal:true,compactPersonal:true,oddsFor:()=>()=>({p3:.5,mu:2})});
 assert.match(result.personal,/#2 · RH 17/);assert.match(result.personal,/Echo/);assert.doesNotMatch(result.personal,/#40/);
});
