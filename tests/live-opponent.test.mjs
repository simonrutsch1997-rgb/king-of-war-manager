import test from 'node:test';
import assert from 'node:assert/strict';
import {liveOpponent} from '../worker/scouting.js';
import {opponentProfileHtml} from '../public/js/views/liveOpponent.js';
test('live opponent only reads known war opponent and never writes profiles',async()=>{
 const tag='#PYP',war={opponent:{members:[{tag,townhallLevel:15}]}};
 let reads=0,fetches=0;
 const env={DB:{prepare(sql){assert.match(sql,/^SELECT /);reads++;return {bind(){return {first:async()=>({data:JSON.stringify(war)})}}}}}};
 const fetcher=async t=>{fetches++;return {tag:t,name:'<Enemy>',townHallLevel:15,heroes:[{name:'<King>',level:80,maxLevel:100},{name:'Builder',village:'builderBase',level:10}]}};
 assert.equal(await liveOpponent(env,'war','#QQQ',fetcher),null);
 const p=await liveOpponent(env,'war',tag,fetcher);
 assert.equal(reads,3);assert.equal(fetches,1);assert.equal(p.heroes.length,1);
 assert.match(opponentProfileHtml(p),/&lt;King&gt;/);assert.match(opponentProfileHtml(p),/80 \/ 100/);
});
test('dashboard target cards appear only for assigned open targets',async()=>{
 const {dashboardTargetsHtml}=await import('../public/js/views/memberLiveDashboard.js');
 const own={tag:'#PYP',townhallLevel:15},enemy={tag:'#QQQ',name:'Enemy',townhallLevel:16,mapPosition:1};
 const war={id:'w',teamSize:1,clan:{members:[own]},opponent:{members:[enemy]}};
 assert.equal(dashboardTargetsHtml([{id:'w',targets:[]}],[war],own.tag),'');
 const html=dashboardTargetsHtml([{id:'w',type:'CW',targets:[enemy]}],[war],own.tag);
 assert.match(html,/Meine Angriffsziele/);assert.match(html,/data-live-opponent="#QQQ"/);assert.match(html,/TH 16/);
});
test('overview renders personal target inside each war group, not as detached list',async()=>{
 const {readFile}=await import('node:fs/promises');
 const source=await readFile(new URL('../public/js/views/overview.js',import.meta.url),'utf8');
 assert.match(source,/overview-war-group[^\n]+warHero\(w,[^\n]+overviewEnemyTH/);
 assert.doesNotMatch(source,/memberTargetsHtml\(personal,now/);
 assert.match(source,/data-dashboard-task-war/);
 const view=await readFile(new URL('../public/js/views/memberLiveDashboard.js',import.meta.url),'utf8');
 assert.match(view,/tasks\.filter\(t=>t.id===warId\)/);
 assert.match(view,/querySelectorAll\('\.member-dashboard-targets'\)/);
});
test('opponent battle context distinguishes matchup estimates from observed history and unknown defense',async()=>{
 const {opponentWarContextHtml}=await import('../public/js/views/liveOpponent.js');
 const enemy={tag:'#PYP',name:'Enemy',townhallLevel:15,mapPosition:1};
 const war={id:'w',state:'preparation',teamSize:1,attacksPerMember:2,clan:{tag:'#AAA',members:[]},opponent:{tag:'#BBB',members:[enemy]}};
 const {overview:html}=opponentWarContextHtml(war,enemy,{tone:'warn',label:'Schwer',pct:20,mu:1.5,d:-1});
 assert.match(html,/Dreisternechance/);assert.match(html,/20%/);assert.match(html,/Keine belastbare Historie/);
 assert.match(html,/Bestes Ergebnis gegen diese Basis<.span><strong class="kpi-value">—/);
 assert.match(html,/2 offen/);
});

test('opponent progress keeps the Rush bands, pet grouping and real zeros',async()=>{
 const {rushBadge,offenseScoreColor}=await import('../public/js/scouting.js');
 for(const [score,tone,color] of [[92,'win','good'],[85,'win','good'],[84,'warn','warn'],[60,'warn','warn'],[50,'loss','bad'],[0,'loss','bad']]){
  assert.ok(rushBadge({score}).includes('badge '+tone));
  assert.equal(offenseScoreColor(score),'var(--'+color+')');
 }
 const html=opponentProfileHtml({petNames:['Unicorn'],troops:[{name:'Unicorn',level:5,maxLevel:10}],offense:{target:14,score:0,categories:{pets:{score:0}}}});
 assert.match(html,/Begleiter/);
 assert.equal(html.split('Unicorn').length,2);
 assert.match(html,/Rush 0 %/);
 assert.doesNotMatch(html,/Truppen/);
});
test('opponent history hides empty TH bars but preserves confirmed missed attacks',async()=>{
 const {opponentHistoryHtml}=await import('../public/js/views/liveOpponent.js');
 const html=opponentHistoryHtml({used:0,missed:2,participation:0,matchups:{same:{n:0}}},'CW');
 assert.match(html,/0,0%/);
 assert.match(html,/Verpasste Angriffe/);
 assert.doesNotMatch(html,/cw-matchup-bar|Ø Sterne/);
});
test('finished wars lead with actual outcomes and keep forecasts separate',async()=>{
 const {opponentWarContextHtml}=await import('../public/js/views/liveOpponent.js');
 const enemy={tag:'#PYP',townhallLevel:15,bestOpponentAttack:{stars:3,destructionPercentage:100}};
 const war={id:'w',state:'warEnded',teamSize:1,attacksPerMember:2,clan:{tag:'#AAA',members:[]},opponent:{tag:'#BBB',members:[enemy]}};
 const {overview,combat}=opponentWarContextHtml(war,enemy,{attacker:{name:'A',th:15},tone:'warn',label:'Schwer',pct:20,mu:1.5,d:0});
 assert.match(overview,/3 \/ 3 ★/);
 assert.doesNotMatch(overview,/Sternprognose/);
 assert.match(combat,/Sternprognose/);
 assert.doesNotMatch(combat,/-0 TH/);
});
