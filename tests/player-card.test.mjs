import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {playerIdentityHtml,playerCardHtml,playerStatCardHtml,playerProfileHref} from '../public/js/views/playerCard.js';
import {card,sportingCard,rosterStatusTiles,rosterStatusGroup} from '../public/js/views/members.js';
import {operationalPlayer} from '../public/js/views/operational.js';
import {playerTile} from '../public/js/views/games.js';
import {raidMemberCard} from '../public/js/views/raids.js';
import {dashboardDepartedPlayersHtml} from '../public/js/views/warParts.js';
import {store} from '../public/js/store.js';

const player={tag:'#ABC',name:'Long <name> & text',townHallLevel:17,role:'member',expLevel:10,trophies:1234,attacks:3,limit:6,capitalResourcesLooted:12345};
test('player identity uses known TH or a fixed placeholder, escaped names, and no assumed TH1',()=>{
    const known=playerIdentityHtml({name:player.name,th:17});
    assert.match(known,/Town_Hall17\.webp/);
    assert.match(known,/TH 17/);
    assert.match(known,/Long &lt;name&gt; &amp; text/);
    for(const th of [null,undefined,0,-1]){
        const unknown=playerIdentityHtml({name:player.name,th});
        assert.match(unknown,/player-identity-placeholder/);
        assert.doesNotMatch(unknown,/Town_Hall1\.webp|TH undefined|TH null/);
    }
    assert.equal(playerProfileHref('#ABC'),'#/members/ABC');
});
test('compact tiles use one layout with preserved actions, metrics and status',()=>{
    const prev=store.clan;store.clan={memberList:[player]};
    try{
        const task=operationalPlayer(player,{metric:'3 Angriffe'});
        const raid=raidMemberCard(player,{rosterTownHalls:{'#ABC':17}},'Erfasst');
        assert.match(task,/class="player-card-compact /);
        assert.match(task,/player-card-result/);
        assert.match(task,/3 Angriffe/);
        assert.match(raid,/class="player-card-stat /);
        assert.match(raid,/<b>3\/6<\/b><span>Angriffe/);
        assert.match(raid,/Hauptstadtgold/);
        for(const html of [task,raid]){
            assert.match(html,/player-identity-icon/);
            assert.match(html,/href="#\/members\/ABC"/);
        }
        assert.match(raid,/data-raid-membership="Im Clan"/);
        const passive=dashboardDepartedPlayersHtml([player]);
        assert.match(passive,/player-card-loss/);
        assert.match(passive,/Ausgetreten/);
        assert.doesNotMatch(passive,/href="#\/members/);
        const event=playerCardHtml({name:player.name,th:17,metric:'3.000',metricLabel:'Punkte',footerHtml:'<span>Bonus</span>'});
        assert.match(event,/player-card-footer/);
        assert.match(event,/3\.000/);
    }finally{store.clan=prev}
});
test('full roster cards retain the separate role-specific content',()=>{
    const full=card(player,'active',null,true,{score:90},null,Date.now(),true,null,false,null,null,'overall',{});
    assert.match(full,/player-identity-large member-identity/);
    assert.match(full,/member-card-metrics/);
    const publicCard=sportingCard(player,{attacks:2,avgStars:2.5},'combat');
    assert.match(publicCard,/player-identity-large member-identity/);
    assert.doesNotMatch(publicCard,/member-card-metrics|activity-status-|member-signin|recruitment/);
});
test('all individual-card renderers use the shared identity or compact tile rather than creating their own TH image',()=>{
    for(const file of ['members','operational','raids','games','event-player-summary','activityMonitor','memberAnalytics','clan','war','warParts','liveOpponent']){
        const source=readFileSync(new URL('../public/js/views/'+file+'.js',import.meta.url),'utf8');
        assert.match(source,/from '\.\/playerCard\.js'/,file);
        assert.match(source,/player(?:Identity|Card|StatCard)Html\(/,file);
    }
    const css=readFileSync(new URL('../public/css/app.css',import.meta.url),'utf8');
    assert.match(css,/\.player-card-compact\s*\{/);
    assert.match(css,/\.player-card-compact\.player-card-loss\s*\{border-color:var\(--bad\)/);
    assert.doesNotMatch(css,/\.operational-person\s*\{/);
});

test('five roster filters group all three non-evaluable statuses without changing player status',()=>{
 const statuses=['active','review','violation','unknown','grace','unrated'];
 const roster=statuses.map(tag=>({tag}));const rows=new Map(statuses.map(status=>[status,{status}]));
 assert.deepEqual(rosterStatusTiles(roster,rows).map(x=>[x.key,x.count]),[['all',6],['active',1],['review',1],['violation',1],['unratedGroup',3]]);
 assert.deepEqual(statuses.slice(3).map(rosterStatusGroup),['unratedGroup','unratedGroup','unratedGroup']);
 assert.equal(rows.get('grace').status,'grace');assert.equal(rosterStatusTiles(roster,new Map())[4].count,'—');
});
test('matrix-style cards have two labeled slots with unknown and partial data preserved',()=>{
 const html=playerStatCardHtml({name:'A',th:17,metrics:[{value:null,label:'A'},{value:0,label:'B'}],footerHtml:'Evidence'});
 assert.match(html,/player-stat-values.*<b>—<\/b>.*<b>0<\/b>.*player-stat-footer/);
 const unknown=playerTile({tag:'#A',name:'A',townHall:17,points:null,inClan:false},{season:'2026-11'});
 assert.match(unknown,/player-card-stat player-card-loss/);assert.match(unknown,/<b>—<\/b><span>Punkte/);assert.match(unknown,/<b>—<\/b><span>Fortschritt/);assert.doesNotMatch(unknown,/bar-fill/);
 const partial=playerTile({tag:'#A',name:'A',townHall:17,points:1000,partial:true,inClan:true},{season:'2026-11'});
 assert.match(partial,/<b>≥ 1.000<\/b>/);assert.match(partial,/<b>≥ \d+%<\/b>/);
});

test('open war tasks use the matrix-style player card and verified attack allowance',()=>{
 const html=operationalPlayer({...player,remaining:1,mapPosition:3},{limit:2});
 assert.match(html,/player-card-stat operational-person/);
 assert.match(html,/<b>1<\/b><span>Angriffe offen/);
 assert.match(html,/<b>1\/2<\/b><span>Angriffe genutzt/);
 assert.match(html,/Position #3/);
});

test('game tiles link directly and show only reliable live gaps',()=>{
    const tile=(points,partial=false,event={})=>playerTile({...player,points,inClan:true,partial},{bonusPoints:4000,maxPoints:10000,...event},'#/members/ABC');
    assert.match(tile(3150),/^<a .*href="#\/members\/ABC"/);
    assert.doesNotMatch(tile(3150),/<name>|analysis-toggle|Persönliches Maximum/);
    assert.match(tile(3150),/Noch 850 Punkte bis zum Bonus/);
    assert.match(tile(3999),/Noch 1 Punkt bis zum Bonus/);
    assert.match(tile(0),/Nicht begonnen/);
    assert.match(tile(4000),/Bonus erreicht/);
    assert.match(tile(10000),/Maximum erreicht/);
    assert.match(tile(3150,false,{maxPoints:null}),/Richtwert/);
    for(const html of [tile(null),tile(0),tile(3150,true),tile(3150,false,{end:'2026-11-28'}),tile(4000)])assert.doesNotMatch(html,/bis zum Bonus/);
});
test('combat shows confirmed war sample without an expandable card',()=>{
    const html=sportingCard(player,{observedWars:7,observedUsage:0.8},'combat');
    assert.match(html,/Kriege mit Daten · 7/);
    assert.match(html,/80%/);
    assert.doesNotMatch(html,/analysis-toggle/);
});
test('raid details distinguish zero results from missing hit data',()=>{
    const tile=stats=>raidMemberCard({...player,...stats},{rosterTownHalls:{'#ABC':17}},'Erfasst');
    assert.doesNotMatch(tile({attacks:0}),/analysis-toggle/);
    assert.match(tile({attacks:0}),/Gold je Angriff <b>—/);
    assert.match(tile({}),/Gold je Angriff <b>4.115,0/);
    assert.doesNotMatch(tile({}),/analysis-toggle/);
    assert.match(tile({avgStars:2,damage:75,stars:6}),/class="analysis-profile".*<\/a>.*raid-gold-rate.*analysis-toggle/s);
    assert.doesNotMatch(tile({avgStars:null}),/Ø Sterne|Avg stars/);
    assert.match(tile({avgStars:0,stars:0,damage:0}),/0[.,]00/);
});
