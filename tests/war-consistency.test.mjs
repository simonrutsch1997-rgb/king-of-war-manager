import test from 'node:test';
import assert from 'node:assert/strict';
import {resolveCwlRound} from '../public/js/cwl-round-data.js';
import {cwlTacticalOdds,cwlWarEvidence} from '../public/js/cwl-matchup.js';
import {memberOdds} from '../public/js/predict.js';
import {targetDifficulty} from '../public/js/views/warPlanCard.js';
import {warHero,futureCwlHero} from '../public/js/views/warParts.js';
const now=Date.now(),stamp=t=>new Date(t).toISOString().replace(/[-:]/g,'');
const roster=(prefix,size)=>Array.from({length:size},(_,i)=>({tag:'#'+prefix+i,name:prefix+i,townHallLevel:17-i%3,mapPosition:i+1}));
for(const size of [15,30])test('round resolver honors actual and released rosters, rejects stale targets, '+size+'v'+size,()=>{
 const us=roster('A',size+1),them=roster('B',size),clan={tag:'#US',memberList:us},enemy={tag:'#THEM',members:them};
 const w={id:'round',round:1,kind:'cwl',state:'preparation',teamSize:size,ours:true,startTime:stamp(now+3600000),endTime:stamp(now+90000000),clan:{tag:clan.tag,members:us.slice(0,size)},opponent:enemy};
 const season={season:'2026-12',group:{clans:[{tag:clan.tag,members:us},enemy]},wars:[w]};
 const published={lineups:{1:us.slice(1).map(m=>m.tag)},tactics:{1:{confirmed:true,opponentTag:enemy.tag,targets:{[us[1].tag]:them[0].tag,[us[0].tag]:them[1].tag}}}};
 const resolve=()=>resolveCwlRound({season,clan,round:1,published,now});
 let d=resolve();
 assert.equal(d.ownSource,'released');assert.equal(d.lineup.length,size);assert.ok(!d.lineup.includes(us[0].tag));assert.equal(d.tactic.confirmed,false);assert.equal(d.tactic.targets[us[0].tag],undefined);
 w.state='inWar';w.startTime=stamp(now-3600000);
 d=resolve();assert.equal(d.ownSource,'actual');assert.ok(d.lineup.includes(us[0].tag));assert.equal(d.tactic,null);
 w.opponent={...enemy,members:them.slice(0,3)};
 d=resolve();assert.equal(d.enemySource,'partial');assert.equal(d.enemy.length,3);
 w.state='warEnded';w.clan.members=us.slice(0,2);
 d=resolve();assert.equal(d.ownSource,'partial');assert.equal(d.lineup.length,2);
});
test('CWL tactical odds are identical through direct and war context, reject unknown TH',()=>{
 const war={id:'w',kind:'cwl',state:'preparation',startTime:stamp(now+86400000),clan:{tag:'#US',members:[{tag:'#A',th:16}]},opponent:{tag:'#THEM',members:[{tag:'#B',th:17}]}};
 const one=cwlTacticalOdds([war,war],war.clan.tag),two=memberOdds(war,[war]);
 const a=one('#A',16,17,'#B'),b=two('#A',16,17,'#B');
 assert.equal(cwlWarEvidence([war,war]).length,1);assert.ok(Math.abs(a.p3-b.p3)<1e-8);assert.ok(Math.abs(a.mu-b.mu)<1e-8);
 assert.ok(Math.abs(a.distribution.reduce((n,x)=>n+x,0)-1)<1e-8);
 assert.equal(one('#A',null,17,'#B'),null);
 assert.equal(targetDifficulty({tag:'#A',th:16},{tag:'#B',townHallLevel:17},two).pct,Math.round(b.p3*100));
});
test('all round cards use forecast passed in rather than independently predicting',()=>{
 const clan={tag:'#US',name:'Us',members:roster('A',15)},opponent={tag:'#THEM',name:'Them',members:roster('B',15)};
 const war={id:'w',round:1,kind:'cwl',state:'preparation',startTime:stamp(now+3600000),endTime:stamp(now+90000000),teamSize:15,clan,opponent};
 const forecast={available:true,pWin:.71,pDraw:.02,pLoss:.27,us:{mean:33,dest:88,lo:30,hi:38},them:{mean:30,dest:80,lo:25,hi:34}};
 const data={own:clan.members,enemy:opponent.members,ownSource:'released'};
 const prep=warHero(war,{overview:true,roundDashboard:true,roundData:data,forecast});
 const future=futureCwlHero({round:2,clan,opponent,teamSize:15,season:'2026-12',forecast});
 for(const html of [prep,future]){assert.match(html,/71%/);assert.match(html,/30–38/);assert.match(html,/Angriffsnutzung/);assert.doesNotMatch(html,/data-prediction=/);}
});

test('a corrected official CWL roster withdraws stale provisional releases in every round view',()=>{
 const us=roster('A',16),them=roster('B',15),clan={tag:'#US',memberList:us},enemy={tag:'#THEM',members:them};
 const season={season:'2026-12',group:{clans:[{tag:clan.tag,members:us.slice(1)},enemy],schedule:[{round:1,clanTag:clan.tag,opponentTag:enemy.tag}]},wars:[]};
 const published={teamSize:15,lineups:{1:us.slice(0,15).map(m=>m.tag)},tactics:{1:{confirmed:false,opponentTag:enemy.tag,targets:{[us[0].tag]:them[0].tag}}}};
 const d=resolveCwlRound({season,clan,round:1,published,now});
 assert.equal(d.released,false);assert.equal(d.tactic,null);assert.ok(!d.lineup.includes(us[0].tag));
});
