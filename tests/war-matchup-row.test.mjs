import test from 'node:test';
import assert from 'node:assert/strict';
import {cwMatchupListHtml} from '../public/js/views/cwMatchupList.js';
import {warPlayerCell,warMatchupMetric} from '../public/js/views/warMatchupRow.js';
const stamp=t=>new Date(t).toISOString().replace(/[-:]/g,'');
test('shared player cell uses actual TH and never invents missing TH',()=>{
 assert.match(warPlayerCell({tag:'a',name:'Alpha',townHallLevel:17},3),/Town_Hall17.webp/);
 assert.doesNotMatch(warPlayerCell({tag:'a',name:'Alpha'},3),/Town_Hall1.webp/);
 assert.match(warMatchupMetric({attack:{stars:2,destructionPercentage:91},label:'Tatsächliches Ziel'}),/2 ★/);
});
test('CW attack mode pairs actual attacks with actual targets, roster mode still compares positions',()=>{
 const now=Date.now(),war={id:'w',kind:'regular',state:'inWar',teamSize:2,attacksPerMember:2,startTime:stamp(now-3600000),endTime:stamp(now+3600000),clan:{tag:'#OWN',name:'Own',attacks:1,members:[{tag:'#A',name:'Alpha',townhallLevel:16,mapPosition:1,attacks:[{order:1,defenderTag:'#Y',stars:2,destructionPercentage:99}]},{tag:'#B',name:'Beta',townhallLevel:15,mapPosition:2}]},opponent:{name:'Enemy',tag:'#ENEMY',attacks:0,members:[{tag:'#X',name:'Mirror',townhallLevel:16,mapPosition:1},{tag:'#Y',name:'Actual',townhallLevel:15,mapPosition:2}]}};
 const html=cwMatchupListHtml(war,{stored:null,odds:null});
 const first=html.match(/<article[^>]*>[\s\S]*?<\/article>/)[0];
 assert.match(first,/Alpha/);assert.match(first,/Actual/);assert.doesNotMatch(first,/Mirror/);assert.match(first,/2 ★/);
 const roster=html.split('data-cwl-mode-panel="roster"')[1];
 assert.match(roster,/Alpha[\s\S]*?Mirror/);
});

import {rosterRow,matchupRow} from '../public/js/views/war.js';
test('own and enemy attack views keep actual target and admin verdict',()=>{
 const a={tag:'#A',name:'Alpha',mapPosition:1,townhallLevel:16,attacks:[{order:1,defenderTag:'#B',stars:3,destructionPercentage:100}]},b={tag:'#B',name:'Beta',mapPosition:2,townhallLevel:15};
 const v=new Map([['#A|1',{verdict:'violation',reason:'Test'}]]);
 assert.match(rosterRow(a,new Map([[b.tag,b]]),2,false,'inWar',true,v),/Regelverstoß/);
 const attack=rosterRow(a,new Map([[b.tag,b]]),2,true,'inWar').match(/<article class="dashboard-detail-matchup"[\s\S]+?<\/article>/)[0];
 assert.match(attack,/Beta[\s\S]+Gegnerangriff[\s\S]+Alpha/);
 assert.match(matchupRow(a,b,()=>({p3:.61,mu:2.6}),{phase:'inWar'}),/Gegner 61% 3★/);
});
