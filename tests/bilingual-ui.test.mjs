import test from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {readdirSync,readFileSync} from 'node:fs';
import catalog from '../public/js/i18n-en-static.js';

test('short shared TH and Score labels remain stable in English',()=>{
    assert.equal(catalog.Score,'Score');
    assert.equal(catalog['TH-Stufen'],'TH levels');
    assert.doesNotMatch(Object.values(catalog).join(' '),/\b(?:clan value|member value|town hall|RH)\b/i);
});

test('every explicitly marked static message has an English translation',()=>{
    for(const f of readdirSync(new URL('../public/js/views/',import.meta.url)).filter(f=>f.endsWith('.js'))){
        const code=readFileSync(new URL('../public/js/views/'+f,import.meta.url),'utf8');
        for(const m of code.matchAll(/uiText\(("(?:[^"\\]|\\.)*")\)/g)){
            const key=JSON.parse(m[1]);
            assert.ok(Object.hasOwn(catalog,key),f+': '+key);
            assert.ok(typeof catalog[key]==='string'&&catalog[key].length>0,f+': '+key);
        }
    }
});

for(const lang of ['de','en'])test('bilingual dashboards, CW/CWL, member tasks, raids and rules preserve data: '+lang,()=>{
    const script=`
globalThis.localStorage={getItem:()=>${JSON.stringify(lang)}};
const assert=(await import('node:assert/strict')).default;
const de=${JSON.stringify(lang)}==='de';
const {uiText}=await import('./public/js/i18n.js');
const {store}=await import('./public/js/store.js');
const {warHero,futureCwlHero,dashboardOpponentRosterHtml}=await import('./public/js/views/warParts.js');
const {dashboardPersonalMatchupHtml}=await import('./public/js/views/matchupMetrics.js');
const {raidMembershipOrder,raidMembershipLabel,raidMembershipBadge}=await import('./public/js/views/raids.js');
const {taskHtml}=await import('./public/js/views/memberLiveDashboard.js');
const {warRuleDescription}=await import('./public/js/warPlan.js');
const clan={tag:'#AAA',name:'Gegner & Spieler',stars:4,destructionPercentage:20,attacks:2,members:[]};
const opponent={tag:'#BBB',name:'Unbekannt',stars:3,destructionPercentage:18,attacks:2,members:[]};
const stamp=t=>new Date(t).toISOString().replace(/[-:]/g,'');
for(const kind of ['regular','cwl'])for(const state of ['preparation','inWar','warEnded']){
    const now=Date.now(),war={id:kind,state,kind,round:3,teamSize:15,clan,opponent,startTime:stamp(now-86400000),endTime:stamp(now+86400000)};
    const html=warHero(war,{overview:true,roundDashboard:true,link:false});
    assert.match(html,de?/Angriffsnutzung/:/Attack use/);
    assert.match(html,/Gegner &amp; Spieler/);
    assert.match(html,/Unbekannt/);
    assert.match(html,/dashboard-war-comparison/);
    if(state==='inWar')assert.match(html,kind==='cwl'?/2 \\/ 15/:/2 \\/ 30/);
}
assert.match(futureCwlHero({round:6,clan,opponent,teamSize:15,season:'2026-12'}),de?/Planung/:/Planning/);
assert.match(dashboardOpponentRosterHtml({opponent,warId:'id'}),de?/Keine Aufstellung verfügbar/:/No lineup available/);
const match=dashboardPersonalMatchupHtml({status:'Vorläufig',selected:true});
assert.match(match,de?/Vorläufig/:/Provisional/);assert.match(match,/badge prep/);
assert.match(taskHtml({type:'raid',remaining:3}),de?/Überfallwochenende/:/Raid Weekend/);
assert.match(taskHtml({type:'games',points:1200,limit:4000}),de?/Clanspiele/:/Clan Games/);
store.clan={members:1,memberList:[{tag:'#AAA'}]};
assert.equal(raidMembershipLabel('#BBB'),'Ausgetreten');
assert.deepEqual(['#BBB','#AAA'].sort(raidMembershipOrder(['#BBB','#AAA'])),['#AAA','#BBB']);
const badge=raidMembershipBadge('Ausgetreten');
assert.match(badge,/data-raid-membership="Ausgetreten"/);
assert.match(badge,de?/>Ausgetreten</:/>Left clan</);
assert.match(warRuleDescription({firstAttack:'free',secondAttack:'cleanup'},uiText),de?/Erster Angriff frei/:/First attack free/);
assert.match(warRuleDescription({firstAttack:'free',secondAttack:'cleanup'},uiText),de?/Nur Aufräumangriffe/:/Cleanup only/);
`;
    const run=spawnSync(process.execPath,['--input-type=module','-e',script],{cwd:new URL('../',import.meta.url),encoding:'utf8'});
    assert.equal(run.status,0,run.stderr);
});
