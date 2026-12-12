import test from 'node:test';
import assert from 'node:assert/strict';
import {memberCwlHtml} from '../public/js/views/memberCwl.js';
test('member CWL lists scheduled opponents, forecast and actual result separately',()=>{
 const clan={tag:'#AAA'},session={tag:'#PYP'};
 const season={state:'inWar',group:{clans:[clan,{tag:'#BBB',name:'<Opponent>'}],schedule:[{round:2,clanTag:'#BBB',opponentTag:'#AAA'}]},wars:[{ours:true,round:1,state:'warEnded',clan:{stars:30},opponent:{name:'Actual',stars:27}}]};
 const forecast={rounds:[{round:2,available:true,pWin:.7,us:{mean:35},them:{mean:30}}]};
 const html=memberCwlHtml(season,clan,session,{lineups:{2:['#PYP']}},forecast);
 assert.match(html,/Runde 2 · &lt;Opponent&gt;/);assert.match(html,/70% Siegchance/);assert.match(html,/Ergebnis: 30 – 27/);assert.match(html,/Eingeplant/);
 assert.match(html,/Gegner noch nicht bekannt/);
 assert.doesNotMatch(memberCwlHtml(season,clan,session,null,null),/Prognose wird berechnet/);
});
test('CWL comparison pairs verified map positions and shows the CW difficulty and live profile',async()=>{
 const {memberCwlComparison}=await import('../public/js/views/memberCwl.js');
 const m={tag:'#PYP',name:'Own',townhallLevel:15,mapPosition:1},e={tag:'#QQQ',name:'Enemy',townhallLevel:16,mapPosition:1};
 const war={id:'w',teamSize:1,clan:{tag:'#AAA',members:[m]},opponent:{tag:'#BBB',members:[e]}};
 const html=memberCwlComparison({season:{wars:[war]},clan:war.clan,war,opponent:war.opponent,roster:new Map(),round:1,tag:m.tag,oddsFor:()=>()=>({p3:.65,mu:2.7})});
 assert.match(html,/Gegner 1\/1 · Bestätigt/);assert.match(html,/Own · Du/);assert.match(html,/Enemy/);assert.match(html,/TH 16/);assert.match(html,/65%/);assert.match(html,/data-cwl-enemy="#QQQ"/);
});
test('future comparison displays estimated enemy roster without inventing own assignment',async()=>{
 const {memberCwlComparison}=await import('../public/js/views/memberCwl.js');
 const opponent={tag:'#BBB',members:Array.from({length:15},(_,i)=>({tag:'#E'+i,name:'Enemy '+i,townHallLevel:15}))};
 const html=memberCwlComparison({season:{wars:[{ours:true,teamSize:15}],group:{clans:[opponent]}},clan:{tag:'#AAA'},opponent,roster:new Map(),round:5,tag:'#PYP'});
 assert.match(html,/Gegner 15\/15 · Prognose/);assert.match(html,/Eigener Kader 0\/15 · Offen/);assert.match(html,/Enemy 0/);assert.doesNotMatch(html,/data-cwl-enemy/);
});
test('personal match is outside collapsed lineup and uses actual attacked target when different from mirror',async()=>{
 const {memberCwlComparison}=await import('../public/js/views/memberCwl.js');
 const m={tag:'#PYP',name:'Own',townhallLevel:15,mapPosition:1,attacks:[{defenderTag:'#RRR',stars:2,destructionPercentage:93}]},e={tag:'#QQQ',name:'Mirror',townhallLevel:16,mapPosition:1},actual={tag:'#RRR',name:'Attacked',townhallLevel:15,mapPosition:2};
 const war={id:'w',teamSize:2,clan:{tag:'#AAA',members:[m,{tag:'#PPP',mapPosition:2,townhallLevel:15}]},opponent:{tag:'#BBB',members:[e,actual]}};
 const result=memberCwlComparison({season:{wars:[war]},clan:war.clan,war,opponent:war.opponent,roster:new Map(),round:1,tag:m.tag,oddsFor:()=>()=>({p3:.65,mu:2.7}),withPersonal:true});
 assert.match(result.personal,/Attacked/);assert.match(result.personal,/93/);assert.doesNotMatch(result.personal,/Mirror/);
 assert.match(result.personal,/data-cwl-attacker="#PYP"/);
 const season={state:'inWar',wars:[{...war,ours:true,round:1,state:'inWar'}],group:{clans:[war.clan,war.opponent]}};
 const html=memberCwlHtml(season,war.clan,{tag:m.tag},null,null);
 assert.ok(html.indexOf('Mein Matchup')<html.indexOf('<details'));
 assert.doesNotMatch(memberCwlHtml(season,war.clan,{tag:'#XXX'},null,null),/Mein Matchup/);
});

test('sparse confirmed CWL positions use actual roster order and preserve real attack targets',async()=>{
 const {memberCwlComparison}=await import('../public/js/views/memberCwl.js');
 const m={tag:'#A',name:'Own',townhallLevel:15,mapPosition:19},e={tag:'#B',name:'Enemy',townhallLevel:15,mapPosition:2};
 const war={id:'w',teamSize:2,clan:{tag:'#OUR',members:[m,{tag:'#C',name:'First',townhallLevel:16,mapPosition:1}]},opponent:{tag:'#THEM',members:[e,{tag:'#D',name:'First enemy',townhallLevel:16,mapPosition:1}]}};
 const cards=memberCwlComparison({season:{wars:[war]},clan:war.clan,war,opponent:war.opponent,roster:new Map(),round:1,tag:m.tag,oddsFor:()=>()=>({p3:.65,mu:2.7}),withPersonal:true});
 assert.match(cards.personal,/Enemy/);
 assert.equal((cards.personal.match(/#2 · TH/g)||[]).length,2);assert.doesNotMatch(cards.personal,/#19/);
 assert.doesNotMatch(cards.comparison,/<strong>#19<\/strong>/);
});

test('future round without opponent publishes mirror position or free strategy without inventing target',()=>{
 const members=Array.from({length:15},(_,i)=>({tag:'#P'+i,name:'Player '+i,townHallLevel:15}));
 const clan={tag:'#A',memberList:members},season={state:'inWar',wars:[],group:{clans:[clan]}};
 const published={lineups:{7:members.map(p=>p.tag)},tactics:{7:{strategy:'mirror',confirmed:false,opponentTag:null,targets:{}}}};
 assert.match(memberCwlHtml(season,clan,{tag:'#P2'},published,null),/Spiegelangriff · Position 3 · Vorläufig/);
 published.tactics[7].strategy='free';
 assert.match(memberCwlHtml(season,clan,{tag:'#P2'},published,null),/Freie Zielwahl/);
});

test('selected round shows exactly one personal lineup, including a player-admin',()=>{
 const clan={tag:'#AAA'},session={tag:'#PYP',role:'leader',shared:true};
 const season={state:'inWar',group:{clans:[clan]},wars:[]};
 const html=memberCwlHtml(season,clan,session,{lineups:{2:['#PYP'],3:['#PYP']}},null,2);
 assert.match(html,/Runde 2/);assert.match(html,/Meine Aufstellung/);assert.doesNotMatch(html,/Runde 3/);
 assert.equal((html.match(/class="card member-cwl-round"/g)||[]).length,1);
});

test('dashboard personal CWL renders compact mirrored matchup without changing full lineup comparison',async()=>{
 const {memberCwlComparison}=await import('../public/js/views/memberCwl.js');
 const m={tag:'#PYP',name:'Own',townhallLevel:15,mapPosition:1},e={tag:'#QQQ',name:'Enemy',townhallLevel:16,mapPosition:1};
 const war={id:'w',teamSize:1,clan:{tag:'#AAA',members:[m]},opponent:{tag:'#BBB',members:[e]}};
 const result=memberCwlComparison({season:{wars:[war]},clan:war.clan,war,opponent:war.opponent,roster:new Map(),round:1,tag:m.tag,oddsFor:()=>()=>({p3:.65,mu:2.7}),withPersonal:true,compactPersonal:true});
 assert.match(result.personal,/dashboard-detail-matchup/);assert.match(result.personal,/data-personal-matchup/);
 assert.match(result.personal,/65%/);
 assert.match(result.personal,/data-cwl-attacker="#PYP"/);
 assert.doesNotMatch(result.personal,/member-cwl-match-head|Offensive|Basisstatus/);
 assert.match(result.comparison,/cwl-shared-comparison/);
});

test('planning-day personal forecasts use estimated TH-only opponents and match the table',async()=>{
 const {memberCwlComparison}=await import('../public/js/views/memberCwl.js');
 const {resolveCwlRound}=await import('../public/js/cwl-round-data.js');
 const {cwlPersonalLineupStatus}=await import('../public/js/views/warStatus.js');
 const members=Array.from({length:15},(_,i)=>({tag:'#P'+i,name:'Own '+i,townHallLevel:16}));
 const enemies=Array.from({length:15},(_,i)=>({tag:'#E'+i,name:'Enemy '+i,townHallLevel:15}));
 const clan={tag:'#A',memberList:members},opponent={tag:'#B',members:enemies};
 const season={season:'2026-12',state:'inWar',wars:[],group:{clans:[{...clan,members},opponent],schedule:[{round:5,clanTag:'#A',opponentTag:'#B'}]}};
 const published={teamSize:15,lineups:{5:members.map(m=>m.tag)},tactics:{5:{opponentTag:'#B',strategy:'mirror'}}};
 const data=resolveCwlRound({season,clan,round:5,published});
 assert.equal(data.ownSource,'released');assert.equal(data.enemySource,'forecast');
 assert.ok(data.enemy.every(m=>Number.isInteger(m.th)&&m.townhallLevel==null),'estimated opponent shape');
 const args={season,clan,round:5,roundData:data,tag:'#P0',withPersonal:true};
 const cards=memberCwlComparison({...args,oddsFor:()=>()=>({p3:.65,mu:2.7})});
 assert.match(cards.personal,/65% 3★/);
 assert.match(cards.comparison.split('data-own-matchup')[1],/65% 3★/);
 assert.match(cards.personal,/2,70 ★ Prognose/);
 assert.match(memberCwlComparison(args).personal,/\d+% 3★/,'actual shared forecast provider');
 assert.equal(cwlPersonalLineupStatus(data,'#P0'),'Vorläufig freigegeben');
 const forecast=resolveCwlRound({season,clan,round:5,published:{teamSize:15},forecast:{dashboardLineups:{5:members}}});
 assert.equal(forecast.ownSource,'forecast');
 assert.equal(cwlPersonalLineupStatus(forecast,'#P0'),'Prognose · dabei');
 assert.equal(cwlPersonalLineupStatus(forecast,'#NOT'),'Prognose · nicht dabei');
 assert.equal(cwlPersonalLineupStatus({...data,phase:'preparation',released:false,ownSource:'actual'},'#P0'),'Vorläufig aufgestellt');
 assert.equal(cwlPersonalLineupStatus({...data,phase:'inWar',fixed:true,ownSource:'actual'},'#P0'),'Aufgestellt');
});
