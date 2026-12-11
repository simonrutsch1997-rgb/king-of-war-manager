import {test} from 'node:test';
import assert from 'node:assert/strict';
import {archiveAttack,archiveChange,archivePages} from '../worker/player-history.js';
const tag='#PQL',sample={war_id:'a',warEndTime:'2026-12-01T10:00:00Z',warType:'random',attackingClanTag:'#PQL',defendingClanTag:'#YYY',attackerTag:tag,attackerTownhall:16,defenderTownhall:17,defenderTag:'#YQL',stars:2,destructionPercentage:91,attackOrder:1,duration:150};
test('archived data accepts verified attack shape and rejects defense, friendly and invalid records',()=>{
    const a=archiveAttack(sample,tag);
    assert.equal(a.date,'2026-12-01T10:00:00.000Z');assert.equal(a.kind,'CW');
    assert.equal(a.target,17);assert.equal(a.stars,2);
    assert.equal(archiveAttack({...sample,warType:'cwl'},tag).kind,'CWL');
    for(const override of [{attackerTag:'#YYY'},{warType:'friendly'},{stars:3},{warEndTime:'bogus'}])assert.equal(archiveAttack({...sample,...override},tag),null);
    assert.equal(archiveChange({time:sample.warEndTime,type:'hero',item:{name:'Barbarian King'},previous:90,current:91}).category,'heroes');
    assert.equal(archiveChange({time:sample.warEndTime,type:'builder_troop',previous:1,current:2}),null);
    assert.equal(archiveChange({time:sample.warEndTime,type:'pet',item:{name:'Mighty Yak'},previous:1,current:2}),null);
});
test('archive follows time cursor, deduplicates overlap and marks failed continuation',async()=>{
    const older={...sample,war_id:'b',warEndTime:'2026-11-30T10:00:00Z'};
    const calls=[];
    const result=await archivePages(tag,'war/attacks','warEndTime',archiveAttack,async(url,init)=>{
        calls.push(url);assert.equal(url.origin,'https://api.clashk.ing');assert.equal(init.headers.Authorization,undefined);
        return Response.json({items:calls.length===1?[sample]:calls.length===2?[sample,older]:[]});
    });
    assert.equal(result.items.length,2);assert.equal(result.truncated,false);
    assert.ok(calls[1].searchParams.has('time[before]'));
    let count=0;
    const partial=await archivePages(tag,'war/attacks','warEndTime',archiveAttack,async()=>++count===1?Response.json({items:[sample]}):new Response('',{status:429}));
    assert.equal(partial.failed,true);assert.equal(partial.truncated,true);assert.equal(partial.items.length,1);
});

import {archiveWar,mergeAppearances,localAppearances,refreshPlayerWars} from '../worker/player-history.js';
import {completedAttackHistory,matchupEvidence,learnedUsage} from '../public/js/matchup-history.js';
const warRecord={endTime:'20261201T100000.000Z',type:'cwl',teamSize:15,attacksPerMember:1,
    clan:{tag:'#PQL',name:'Our clan',stars:35},opponent:{tag:'#YYY',name:'Enemy'},
    player:{tag,name:'Player',townhallLevel:16},attacks:[{stars:2,destructionPercentage:91,order:1,player:{tag:'#YQL',name:'Target',townhallLevel:17}}],
    defenses:[{stars:3,destructionPercentage:100,order:2,player:{tag:'#YQL',name:'Target',townhallLevel:17}}]};
test('war stats preserve past clan, actual matchups, defense and zero-attack participation',()=>{
    const row=archiveWar(warRecord,tag);
    assert.equal(row.clanName,'Our clan');assert.equal(row.attacks[0].target,17);assert.equal(row.defenses[0].target,16);
    assert.equal(row.used,1);assert.equal(row.available,1);assert.equal(row.kind,'CWL');
    const missed=archiveWar({...warRecord,attacks:[]},tag);
    assert.equal(missed.used,0);assert.equal(missed.available,1);assert.equal(missed.attacks.length,0);
    assert.equal(archiveWar({...warRecord,type:'friendly'},tag),null);
    assert.equal(mergeAppearances([row],[row]).length,1);
    assert.equal(mergeAppearances([row],[row])[0].attacks.length,1);
    assert.equal(mergeAppearances([row],[row])[0].defenses.length,1);
});
test('external evidence is personal, dated before forecast, deduplicated and not clan form',()=>{
    const row=archiveWar(warRecord,tag);
    const missed=archiveWar({...warRecord,endTime:'20261202T100000.000Z',attacks:[],defenses:[]},tag);
    const future=archiveWar({...warRecord,endTime:'20261206T100000.000Z'},tag);
    const cutoff='20261205T100000.000Z',context={kind:'cwl',startTime:cutoff};
    const history=completedAttackHistory([],cutoff,{archiveWars:[row,row,missed,future]});
    assert.equal(history.attacks.length,1);assert.equal(history.appearances.length,2);
    assert.equal(matchupEvidence(history,context,'#PQL',tag,16,17).personal.n,1);
    assert.equal(matchupEvidence(history,context,'#PQL','#YQL',16,17).pool.n,0);
    assert.ok(learnedUsage(history,context,tag,.9)<.9);
});
test('complete local war supersedes identical external appearance',()=>{
    const local={id:'w',state:'warEnded',kind:'cwl',teamSize:1,attacksPerMember:1,endTime:warRecord.endTime,
      clan:{tag:'#PQL',name:'Our clan',stars:2,attacks:1,members:[{tag,townhallLevel:16,attacks:[{defenderTag:'#YQL',stars:2,destructionPercentage:91,order:1}]}]},
      opponent:{tag:'#YYY',name:'Enemy',stars:3,attacks:1,members:[{tag:'#YQL',townhallLevel:17,attacks:[{defenderTag:tag,stars:3,destructionPercentage:100,order:2}]}]}};
    const localRows=localAppearances([local],tag);
    assert.equal(localRows[0].attacks.length,1);assert.equal(localRows[0].defenses.length,1);
    const history=completedAttackHistory([local],'20261205T100000.000Z',{archiveWars:[archiveWar(warRecord,tag)]});
    assert.equal(history.attacks.filter(a=>a.tag===tag).length,1);
    assert.equal(history.attacks.filter(a=>a.external).length,0);
});
test('new archive source bypasses failed legacy cache and records safe error reasons',async()=>{
    let persisted;
    const db={prepare(sql){return {bind(...args){return {first:async()=>null,run:async()=>{persisted=args;}};}};}};
    const result=await refreshPlayerWars(db,tag,async()=>new Response('',{status:503}));
    assert.equal(result.unavailable,true);assert.equal(result.reason,'Archive HTTP 503');
    assert.equal(persisted[1],'war-stats-v2');
});

import {personalCombatEvidence} from '../worker/player-history.js';
import {memberCombatPeriods} from '../public/js/member-live-dashboard.js';
test('first login reads previously stored CW/CWL evidence without a roster or login record',async()=>{
    const cwl=archiveWar(warRecord,tag);
    const cw=archiveAttack({...sample,warEndTime:'2026-08-01T10:00:00Z'},tag);
    const overlap={...cwl.attacks[0],date:cwl.date,clan:cwl.clan,enemy:cwl.enemy,kind:cwl.kind};
    const db={prepare(sql){
        assert.doesNotMatch(sql,/member_daily|signins|session/);
        return {bind(t){assert.equal(t,tag);return this;},async all(){
            return {results:sql.includes('player_archive')?[
                {source:'war-stats-v2',data:JSON.stringify({items:[cwl,{...cwl,tag:'#YYY'}]})},
                {source:'attacks',data:JSON.stringify({items:[cw,overlap]})}
            ]:[]};
        }};
    }};
    const evidence=await personalCombatEvidence(db,tag);
    const [regular,league]=memberCombatPeriods({tag,clanTag:'#PQL',archiveWars:evidence,now:Date.parse('2026-12-10T12:00:00Z')});
    assert.equal(regular.previous.attacks,1);
    assert.equal(league.current.attacks,1);
    assert.equal(league.current.stars,2);
});

import {scoutingPerformance} from '../worker/player-history.js';
test('opponent statistics use 90 days, deduplicate wars and preserve unknown participation',()=>{
 const now=Date.parse('2026-12-10T12:00:00Z');
 const row={tag:'#PQL',date:'2026-12-01T12:00:00Z',clan:'#GRC',enemy:'#YYY',kind:'CW',used:1,available:2,attacks:[{order:1,defender:'#YQL',stars:3,destruction:100,th:15,target:16}],defenses:[]};
 const partial={...row,date:'2026-12-02T12:00:00Z',used:null,available:null,attacks:[{...row.attacks[0],stars:2,destruction:80}]};
 const result=scoutingPerformance([row,row,partial,{...row,date:'2026-01-01T12:00:00Z'}],'#PQL',now);
 assert.equal(result.wars,2);assert.equal(result.used,2);assert.equal(result.stars,5);assert.equal(result.available,2);assert.equal(result.knownUsed,1);assert.equal(result.matchups.higher.n,2);
});

import {combineCombatEvidence} from '../worker/player-history.js';
test('shared evidence prefers local corrections, fills missing details and retains legacy attacks without inventing participation',()=>{
    const external=archiveWar(warRecord,tag);
    const local={...external,attacks:[{...external.attacks[0],stars:3,destruction:100,target:null}]};
    const legacy={...external.attacks[0],date:'2026-11-01T10:00:00.000Z',clan:external.clan,enemy:external.enemy,kind:'CWL'};
    const rows=combineCombatEvidence(tag,[external,{...external,tag:'#YYY'}],[local],[legacy,legacy,external.attacks[0]]);
    assert.equal(rows.length,2);
    assert.equal(rows[0].attacks.length,1);
    assert.equal(rows[0].attacks[0].stars,3);
    assert.equal(rows[0].attacks[0].target,17);
    assert.equal(rows[1].attacks.length,1);
    assert.equal(rows[1].available,undefined);
    assert.equal(external.attacks[0].stars,2);
    const stats=scoutingPerformance(rows,tag,Date.parse('2026-12-10T12:00:00Z'));
    assert.equal(stats.used,2);
    assert.equal(stats.stars,5);
    assert.equal(stats.available,1);
});

import {archiveEvidence} from '../worker/player-history.js';
test('forecast feed reuses only cached current roster and active opponent archives',async()=>{
    const now=new Date(),date=new Date(+now-86400000).toISOString();
    const row={...archiveWar(warRecord,tag),date};
    const enemy='#YYY',enemyRow={...row,tag:enemy};
    const legacy={...row.attacks[0],tag,date:new Date(+now-2*86400000).toISOString(),clan:row.clan,enemy:row.enemy,kind:row.kind};
    const db={prepare(sql){let args=[];return {bind(...a){args=a;return this;},async all(){
        if(sql.includes('JOIN member_daily'))return {results:[{tag,source:'war-stats-v2',data:JSON.stringify({items:[row]})},{tag,source:'attacks',data:JSON.stringify({items:[legacy]})}]};
        if(sql.includes('FROM wars'))return {results:[{data:JSON.stringify({clan:{tag:'#PQL'},opponent:{members:[{tag:enemy}]},endTime:new Date(+now+86400000).toISOString()})}]};
        assert.deepEqual(args,['war-stats-v2',enemy]);
        return {results:[{tag:enemy,source:'war-stats-v2',data:JSON.stringify({items:[enemyRow]})}]};
    }}}};
    const result=await archiveEvidence({DB:db,CLAN_TAG:'#PQL'});
    assert.deepEqual(result.map(w=>w.tag),[tag,tag,enemy]);
    const legacyRow=result.find(w=>w.date===legacy.date);
    assert.equal(legacyRow.attacks.length,1);assert.equal(legacyRow.available,null);
});

import {opponentPerformanceBatch} from '../worker/player-history.js';
test('opponent batch reads local history once and returns each cached player evidence independently',async()=>{
    let scans=0;
    const date=new Date(Date.now()-86400000).toISOString();
    const row={...archiveWar(warRecord,tag),date};
    const other='#YYY';
    const db={prepare(sql){let args=[];return {bind(...a){args=a;return this;},async all(){
        if(sql.includes('FROM wars')){scans++;return {results:[]};}
        assert.equal(args[1],'war-stats-v2');
        return {results:[{source:'war-stats-v2',data:JSON.stringify({items:[{...row,tag:args[0]}]})}]};
    }}}};
    const result=await opponentPerformanceBatch({DB:db,PREVIEW_DEMO:'1',CLAN_TAG:'#2PYQ8LUV0'},[tag,other]);
    assert.equal(scans,1);
    for(const t of [tag,other]){
        assert.equal(result[t].stats.used,row.attacks.length);
        assert.equal(result[t].evidence[0].tag,t);
    }
});

test('opponent batch reuses fresh archive row without a second cache query or network request',async()=>{
    let archiveReads=0,warReads=0;
    const date=new Date(Date.now()-86400000).toISOString();
    const row={...archiveWar(warRecord,tag),date};
    const db={prepare(sql){
        return {bind(){return this;},async all(){
            if(sql.includes('FROM wars')){warReads++;return {results:[]};}
            archiveReads++;
            return {results:[{source:'war-stats-v2',fetched_at:new Date().toISOString(),data:JSON.stringify({items:[row],transportVersion:4})}]};
        },async first(){throw Error('Redundant cache read');},async run(){throw Error('Unexpected cache write');}};
    }};
    const result=await opponentPerformanceBatch({DB:db,CLAN_TAG:'#PQL'},[tag]);
    assert.equal(archiveReads,1);assert.equal(warReads,1);
    assert.equal(result[tag].unavailable,false);
    assert.equal(result[tag].stats.used,row.attacks.length);
});

test('compact archive preserves both nominal and perfect-war adjusted attack allowance',async()=>{
    const {compactCombatEvidence}=await import('../worker/player-history.js');
    const row={...archiveWar(warRecord,tag),kind:'CW',used:1,available:2,usageAvailable:1};
    const [compact]=compactCombatEvidence([row],Date.parse('2026-12-10T00:00:00Z'));
    assert.equal(compact.available,2);
    assert.equal(compact.usageAvailable,1);
    assert.equal(compact.used,1);
});

test('legacy persisted defender-side archive records backfill without inventing attacker identities',async()=>{
 const {compactCombatEvidence}=await import('../worker/player-history.js');
 const row=archiveWar(warRecord,tag);
 delete row.defenses[0].attackerTag;
 const [compact]=compactCombatEvidence([row],Date.parse('2026-12-10T00:00:00Z'));
 assert.equal(compact.defenses.length,1);
 assert.equal(compact.defenses[0].attackerTag,null);
 assert.equal(compact.defenses[0].defender,tag);
 assert.equal(compact.defenses[0].target,row.th);
 assert.equal(compact.defenses[0].stars,3);
});
test('archive refresh prioritizes new recruits, then pre-backfill archives, and keeps normal retry windows',async()=>{
 const {archiveRefreshCandidates}=await import('../worker/player-history.js');
 const at=new Date('2026-12-10T12:00:00Z'),fresh=at.toISOString(),old='2026-11-20T12:00:00Z';
 const rows=[{tag:'#OLD',fetched_at:fresh,transportVersion:3},{tag:'#DUE',fetched_at:old,transportVersion:4},{tag:'#FRESH',fetched_at:fresh,transportVersion:4},{tag:'#FAILED',fetched_at:fresh,transportVersion:4,failed:true}];
 assert.deepEqual(archiveRefreshCandidates(['#OLD','#NEW','#DUE','#FRESH','#FAILED'],rows,at),['#NEW','#OLD','#DUE']);
});
