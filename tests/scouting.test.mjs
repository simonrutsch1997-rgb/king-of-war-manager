import {test} from 'node:test';
import assert from 'node:assert/strict';
import ref from '../worker/offense-reference.json' with {type:'json'};
import {offenseScore,compactPlayer,demoPlayer,MAX_REFERENCE_TH} from '../worker/offense.js';
import {trimCwlWar,trimCwlGroup} from '../worker/store.js';
import {trackedPerformance,rushBadge,offenseScoreColor} from '../public/js/scouting.js';
import {clanWarProfile} from '../worker/opponent.js';

function fresh(th) {
    const p={tag:'#PQL',townHallLevel:th,heroes:[],troops:[],spells:[],heroEquipment:[]};
    for(const [cat,items] of Object.entries(ref.categories)){
        const list=p[cat==='pets'?'troops':cat==='equipment'?'heroEquipment':cat];
        for(const [name,item] of Object.entries(items)){
            const level=item.caps[th-2];
            if(level) list.push({name,level,village:'home'});
        }
    }
    return p;
}

test('fresh town hall is 100%, three excluded pets never affect score; new unlocks do not penalize',()=>{
    for(const th of [8,14,15,16,17,18,19]){
        const p=fresh(th), score=offenseScore(p);
        assert.equal(score.score,100, String(th));
        assert.equal(score.status,'healthy');
        const originalPets=score.categories.pets.score;
        for(const pet of ['L.A.S.S.I','Mighty Yak','Poison Lizard']){
            p.troops=p.troops.filter(x=>x.name!==pet);
            p.troops.push({name:pet,level:1});
            assert.equal(offenseScore(p).score,100);
            assert.equal(offenseScore(p).categories.pets.score,originalPets);
        }
    }
});
test('owned equipment is informational, missing category is unknown, builder base ignored',()=>{
    const p=fresh(18);
    p.heroEquipment=[];
    assert.equal(offenseScore(p).score,100);
    p.heroes=null;
    assert.equal(offenseScore(p).score,null);
    assert.equal(offenseScore(p).status,'unknown');
    p.troops.push({name:'Barbarian',level:3,village:'builderBase'});
    assert.equal(compactPlayer(p).troops.filter(x=>x.name==='Barbarian').length,1);
    assert.equal(offenseScore({...p,townHallLevel:MAX_REFERENCE_TH+1}),null);
    const demo=offenseScore(demoPlayer('#PQL',18));
    assert.ok(demo.score>=0&&demo.score<=100);
    assert.match(rushBadge(demo,17),/keine Daten[\s\S]*Rush —/);
    assert.match(rushBadge({score:53,th:18,target:17,status:'severe'}),/class="badge loss"[^>]*>Rush 53 %<\/span>/);
});
test('CWL compact data preserves attacks and lineup, statistics deduplicate and preserve observed attacks from incomplete logs',()=>{
    const w={id:'w',kind:'cwl',season:'2026-12',state:'warEnded',teamSize:1,attacksPerMember:1,
        clan:{tag:'#PQL',attacks:1,members:[{tag:'#QPG',name:'A',townhallLevel:16,attacks:[{defenderTag:'#YQL',stars:3,destructionPercentage:100,order:1}]}]},
        opponent:{tag:'#YYY',attacks:0,members:[{tag:'#YQL',name:'B',townhallLevel:17}]}};
    const slim=trimCwlWar(w);
    const a=trackedPerformance([w,slim,{...w,id:'partial',finalizedFromWarLog:true},{...w,id:'live',state:'inWar'},{...w,id:'incomplete',clan:{...w.clan,members:[]}}],'#PQL','2026-12').get('#QPG');
    assert.equal(a.used,2);assert.equal(a.available,1);assert.equal(a.knownUsed,1);assert.equal(a.matchups.higher.stars,6);
    const b=trackedPerformance([slim],'#YYY').get('#YQL');
    assert.equal(b.used,0);assert.equal(b.available,1);
    assert.deepEqual(trimCwlGroup({clans:[{tag:'#PQL',members:[{tag:'#QPG',name:'A',townHallLevel:16}]}]}).clans[0].members,[{tag:'#QPG',name:'A',townHallLevel:16}]);
});
test('clan profile includes roster even with a closed war log; missing attack data is not 100%',async()=>{
    const clan={name:'Clan',tag:'#PQL',memberList:[{tag:'#QPG',townHallLevel:16}],isWarLogPublic:true};
    const profile=await clanWarProfile({get:async path=>path.includes('warlog')?{items:[{result:'win',teamSize:1,clan:{stars:3,destructionPercentage:100},opponent:{stars:2}}]}:clan},'#PQL',{roster:true});
    assert.equal(profile.memberList.length,1);assert.equal(profile.recent.attackUsage,null);
    const blocked=await clanWarProfile({get:async path=>{if(path.includes('warlog'))throw Error('403');return clan}},'#PQL',{roster:true});
    assert.equal(blocked.memberList.length,1);assert.equal(blocked.recent,null);
});

test('opponent profile renders the lineup, switches to the current roster, and opens player details',async()=>{
    const {store}=await import('../public/js/store.js');
    const {render}=await import('../public/js/views/clan.js');
    const player={tag:'#QPG',name:'Opponent One',townhallLevel:16,mapPosition:1,attacks:[]};
    const live={tag:'#YQL',name:'Current member',townHallLevel:17};
    store.wars=[{id:'war_test',kind:'regular',state:'warEnded',endTime:'20261201T120000.000Z',teamSize:1,attacksPerMember:2,clan:{tag:'#PQL',members:[{tag:'#PPQ',townhallLevel:16}],attacks:0},opponent:{tag:'#YYY',name:'Rival',members:[player],attacks:0}}];
    store.cwl=[];
    globalThis.window={addEventListener(){}};
    globalThis.fetch=async path=>path.includes('/clans/')?Response.json({name:'Rival',tag:'#YYY',memberList:[live]}):Response.json(Object.fromEntries(new URLSearchParams(path.split('?')[1]).get('tags').split(',').map(tag=>[tag,{...offenseScore(fresh(tag===live.tag?17:16)),fetchedAt:new Date().toISOString()}])));
    const nodes=new Map();
    const getNode=key=>{
        if(!nodes.has(key))nodes.set(key,{innerHTML:'',textContent:'',clientWidth:1000,addEventListener(n,fn){((this.events??={})[n]??=[]).push(fn)},scrollIntoView(){},querySelector:getNode,querySelectorAll:()=>[]});
        return nodes.get(key);
    };
    const root={innerHTML:'',querySelector:getNode};
    let opened;
    const cleanup=render(root,{tag:'#YYY',context:'war_test',openProfile:(...args)=>{opened=args;}});
    await new Promise(resolve=>setImmediate(resolve));
    assert.match(getNode('#scoutTable').innerHTML,/Opponent One/);
    assert.match(getNode('#scoutWar').innerHTML,/scout-dual-bar/);
    assert.doesNotMatch(getNode('#scoutWar').innerHTML,/<table/);
    assert.match(getNode('#scoutResults').innerHTML,/scout-result-chart/);
    assert.match(getNode('#scoutKpis').innerHTML,/Angriffsquote/);
    assert.match(getNode('#scoutTable').innerHTML,/Ausbau 100 %/);
    for(const fn of getNode('#scoutTable').events.click)fn({target:{closest:selector=>selector==='[data-player]'?{dataset:{player:player.tag}}:null}});
    assert.equal(opened[1],player.tag);
    assert.equal(opened[3].player.name,'Opponent One');
    assert.equal(opened[3].profile.score,100);
    getNode('[data-seg="scoutScope"], [data-chips="scoutScope"]').events.click[0]({target:{closest:()=>({dataset:{value:'clan'}})}});
    await new Promise(resolve=>setImmediate(resolve));
    assert.match(getNode('#scoutTable').innerHTML,/Current member/);
    assert.doesNotMatch(getNode('#scoutTable').innerHTML,/Opponent One/);
    cleanup();
});

test('Rush green starts at exactly 85 percent even for cached classifications',()=>{
    for(const [score,c] of [[84.9,'warn'],[85,'win'],[100,'win'],[60,'warn'],[59.9,'loss']]) assert.match(rushBadge({score,status:'light'}),new RegExp('badge '+c));
    assert.equal(offenseScoreColor(85),'var(--good)');
    assert.equal(offenseScoreColor(84.9),'var(--warn)');
    assert.match(rushBadge({score:null}),/Rush —/);
});

test('current scouting separates confirmed open attacks from incomplete snapshots',async()=>{
    const {currentScouting}=await import('../public/js/scouting.js');
    const war={kind:'regular',teamSize:1,attacksPerMember:2,clan:{tag:'#A',members:[{tag:'#P',townhallLevel:16}]},opponent:{tag:'#B',attacks:1,members:[{tag:'#Q',attacks:[{defenderTag:'#P',stars:2,destructionPercentage:80}]}]}};
    const result=currentScouting(war,'#B').get('#Q');
    assert.equal(result.remaining,1);
    assert.equal(result.attacks[0].target.townhallLevel,16);
    war.opponent.attacks=2;
    assert.equal(currentScouting(war,'#B').get('#Q').remaining,null);
});

test('historical opponent attacks survive incomplete snapshots without inventing missed attacks',()=>{
 const w={id:'partial-enemy',state:'warEnded',kind:'regular',teamSize:15,clan:{tag:'#A',members:[{tag:'#P',townHallLevel:16}]},opponent:{tag:'#B',attacks:4,members:[{tag:'#Q',townHallLevel:15,attacks:[{defenderTag:'#P',stars:2,destructionPercentage:80}]}]}};
 const p=trackedPerformance([w,w],'#B').get('#Q');
 assert.equal(p.used,1);assert.equal(p.stars,2);assert.equal(p.destruction,80);assert.equal(p.available,0);assert.equal(p.knownUsed,0);assert.equal(p.matchups.higher.n,1);
});
test('clan destruction remains a percent, and unknown usage is not counted as used',async()=>{
 const {destructionPercent}=await import('../public/js/views/clan.js');
 const {summarizeWarLog}=await import('../worker/opponent.js');
 const result=summarizeWarLog([{result:'win',teamSize:5,clan:{stars:12,destructionPercentage:50.522,attacks:4},opponent:{stars:5}},{result:'lose',teamSize:5,clan:{stars:4},opponent:{stars:6}}]);
 assert.equal(result.attackUsage,0.4);
 assert.equal(result.attackUsageWars,1);
 assert.equal(result.destructionWars,1);
 assert.equal(result.destruction,50.522);
 assert.match(destructionPercent(result.destruction),/50[,.]5%/);
 assert.equal(destructionPercent(5052),'—');
});

test('nominal scouting counts unused attacks even in a perfect war',()=>{
 const w={id:'perfect',state:'warEnded',kind:'regular',teamSize:1,attacksPerMember:2,clan:{tag:'#A',stars:3,attacks:1,members:[{tag:'#P',townhallLevel:16,attacks:[{defenderTag:'#Q',stars:3,destructionPercentage:100}]}]},opponent:{tag:'#B',members:[{tag:'#Q',townhallLevel:16}]}};
 assert.equal(trackedPerformance([w],'#A',null,{nominal:true}).get('#P').participation,.5);
 assert.equal(trackedPerformance([w],'#A').get('#P').participation,1);
});

test('historical log-only clan survives unavailable profile request and returns to history',async()=>{
 const {store}=await import('../public/js/store.js');
 const {render}=await import('../public/js/views/clan.js');
 const {warRow}=await import('../public/js/views/warParts.js');
 store.wars=[];store.cwl=[];store.history={warlog:[{endTime:'20261201T120000.000Z',result:'lose',teamSize:15,clan:{stars:30},opponent:{tag:'#YYY',name:'Historical rival',stars:40,attacks:27,destructionPercentage:91}}]};
 globalThis.fetch=async()=>{throw Error('offline');};
 const nodes=new Map();const getNode=key=>{if(!nodes.has(key))nodes.set(key,{innerHTML:'',textContent:'',addEventListener(){},querySelector:getNode,querySelectorAll:()=>[]});return nodes.get(key);};
 const root={innerHTML:'',querySelector:getNode};
 const clean=render(root,{tag:'#YYY',context:'history'});
 await new Promise(resolve=>setImmediate(resolve));
 assert.match(root.innerHTML,/#\/wars\/history/);
 assert.equal(getNode('#scoutName').textContent,'Historical rival');
 assert.match(getNode('#scoutKpis').innerHTML,/90[,.]0%/);
 assert.match(getNode('#scoutResults').innerHTML,/scout-result-win/);
 assert.match(warRow({endTime:'20261201T120000.000Z',opponent:{tag:'#YYY',name:'Historical rival'},teamSize:15,result:'loss'},{visual:true}),/#\/clans\/YYY\/history/);
 clean();
});

test('snapshot opponent endpoint restores cached clan roster even for log-only opponent',async()=>{
 const {scoutClan}=await import('../worker/scouting.js');
 const cached={tag:'#YYY',name:'Rival',memberList:[{tag:'#PQL',name:'Member',townHallLevel:16}],recent:{wars:5,wins:4}};
 const db={prepare(sql){return {bind(){return this;},async first(){return sql.includes('scouting_clans')?{data:JSON.stringify(cached),fetched_at:'2026-12-01'}:null;},async all(){return {results:[]};}}}};
 const profile=await scoutClan({DB:db,PREVIEW_DEMO:'1',PREVIEW_SNAPSHOT:'1',CLAN_TAG:'#2PYQ8LUV0'},'#YYY');
 assert.deepEqual(profile.memberList,cached.memberList);
 assert.equal(profile.rosterSource,'cached-clan');
 assert.equal(profile.snapshot,true);
});
