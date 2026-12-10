import test from 'node:test';
import assert from 'node:assert/strict';
import {liveOpponent} from '../worker/scouting.js';
import {opponentProfileHtml} from '../public/js/views/liveOpponent.js';
test('live opponent only reads known war opponent and never writes profiles',async()=>{
 const tag='#PYP',war={opponent:{members:[{tag,townhallLevel:15}]}};
 let reads=0,fetches=0;
 const env={DB:{prepare(sql){assert.match(sql,/^SELECT /);reads++;return {bind(){return {first:async()=>({data:JSON.stringify(war)})}}}}}};
 const fetcher=async t=>{fetches++;return {tag:t,name:'<Enemy>',townHallLevel:15,heroes:[{name:'King',level:80,maxLevel:100},{name:'Builder',village:'builderBase',level:10}]}};
 assert.equal(await liveOpponent(env,'war','#QQQ',fetcher),null);
 const p=await liveOpponent(env,'war',tag,fetcher);
 assert.equal(reads,2);assert.equal(fetches,1);assert.equal(p.heroes.length,1);
 assert.match(opponentProfileHtml(p),/&lt;Enemy&gt;/);assert.match(opponentProfileHtml(p),/80 \/ 100/);
});
