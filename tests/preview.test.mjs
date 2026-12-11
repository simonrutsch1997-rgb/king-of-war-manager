import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { STATEMENTS } from '../worker/schema.js';
import { isDemoPreview, ensurePreviewDemo } from '../worker/preview.js';
import worker from '../worker/index.js';

test('preview seed is isolated, synthetic, repeat-safe and bootstraps the dashboard without live API collection', async () => {
    const sqlite = new DatabaseSync(':memory:');
    const db = {
        prepare(sql) {
            let args = [];
            return {
                sql,
                bind(...values) { args = values; return this; },
                async first() { return sqlite.prepare(sql).get(...args) ?? null; },
                async all() { return { results: sqlite.prepare(sql).all(...args) }; },
                async run() { return {meta:{changes:Number(sqlite.prepare(sql).run(...args).changes)}}; }
            };
        },
        async batch(stmts) {
            sqlite.exec('BEGIN');
            try {
                for (const stmt of stmts) await stmt.run();
                sqlite.exec('COMMIT');
            } catch (e) { sqlite.exec('ROLLBACK'); throw e; }
        }
    };
    const production = { DB: db, CLAN_TAG: '#280RQCV22' };
    const preview = { DB: db, CLAN_TAG: '#2PYQ8LUV0', PREVIEW_DEMO: '1', PREVIEW_SCENARIO:'cwl' };
    assert.equal(isDemoPreview(production), false);
    assert.equal(isDemoPreview({ ...production, PREVIEW_DEMO: '1' }), false);
    assert.equal(isDemoPreview(preview), true);
    for (const sql of STATEMENTS) sqlite.exec(sql);
    await ensurePreviewDemo(production);
    assert.equal(sqlite.prepare('SELECT count(*) AS n FROM clan_daily').get().n, 0);
    const ctx = { waitUntil() { throw new Error('No background collection expected in preview'); } };
    for(const path of ['clan','wars','raids','raid-participation','overview-evidence','history','status','clan-games','clan-rules','member-value','war-plans','blacklist','clan-badge','players/%23AAAA','scouting/clans/%23PQL','scouting/players?tags=%23PQL','scouting/player-history/%23PQL']){
        const forbidden=await worker.fetch(new Request('https://preview.example/api/'+path,{headers:{Cookie:'__Host-session=legacy'}}),preview,ctx);
        assert.equal(forbidden.status,401,path);
        assert.match(forbidden.headers.get('Cache-Control'),/no-store/);
    }
    const retired=await worker.fetch(new Request('https://preview.example/api/auth/discord/start'),preview,ctx);
    assert.equal(retired.status,404);
    const prodLogin=await worker.fetch(new Request('https://preview.example/api/auth/login',{method:'POST',headers:{Origin:'https://preview.example','Content-Type':'application/json','X-Requested-With':'fetch'},body:JSON.stringify({password:'admin'})}),production,ctx);
    assert.equal(prodLogin.status,503);
    const login=await worker.fetch(new Request('https://preview.example/api/auth/login',{method:'POST',headers:{Origin:'https://preview.example','Content-Type':'application/json','X-Requested-With':'fetch'},body:JSON.stringify({password:'admin'})}),preview,ctx);
    assert.equal(login.status,200);
    const cookie=login.headers.get('Set-Cookie').split(';')[0];
    const res = await worker.fetch(new Request('https://preview.example/api/clan',{headers:{Cookie:cookie}}), preview, ctx);
    assert.equal(res.status, 200);
    const clan = await res.json();
    assert.equal(clan.name, 'Seeded Clan');
    assert.equal(clan.tag, preview.CLAN_TAG);
    assert.equal(clan.memberList.length, 50);
    const counts = Object.fromEntries(['clan_daily','member_daily','wars','raids','cwl_groups','clan_games'].map(t => [t, sqlite.prepare('SELECT count(*) AS n FROM '+t).get().n]));
    for (const n of Object.values(counts)) assert.ok(n > 0);
    await ensurePreviewDemo(preview);
    for (const [t,n] of Object.entries(counts)) assert.equal(sqlite.prepare('SELECT count(*) AS n FROM '+t).get().n,n);
    assert.equal(sqlite.prepare('SELECT count(*) AS n FROM shared_sessions').get().n,1);
    assert.equal(res.headers.get('Cache-Control'),'private, no-store');
    const request=(path,method='GET',body)=>worker.fetch(new Request('https://preview.example/api/'+path,{method,headers:{Cookie:cookie,Origin:'https://preview.example','Content-Type':'application/json','X-Requested-With':'fetch'},...(body?{body:JSON.stringify(body)}:{})}),preview,ctx);
    const refresh=await request('refresh-members','POST',{});
    assert.equal(refresh.status,200);
    const refreshData=await refresh.json();
    assert.equal(refreshData.demo,true);
    assert.deepEqual(refreshData.tags,clan.memberList.map(m=>m.tag));
    for(let i=0;i<refreshData.tags.length;i+=5){
        const tags=refreshData.tags.slice(i,i+5);
        const result=await request('refresh-members/profiles','POST',{tags});
        assert.equal(result.status,200);
        assert.equal((await result.json()).updated,tags.length);
    }
    const raidStatsRes=await request('raid-participation');
    assert.equal(raidStatsRes.status,200);
    const raidStats=await raidStatsRes.json();
    assert.equal(raidStats.length,sqlite.prepare("SELECT count(*) AS n FROM raids WHERE state='ended'").get().n);
    assert.ok(raidStats.some(r=>r.participationRate!=null));
    assert.ok(raidStats.some(r=>r.attackUsage!=null));
    assert.ok(raidStats.every(r=>r.participationRate==null || (r.participationRate>=0 && r.participationRate<=1)));
    const overviewRes=await request('overview-evidence');
    assert.equal(overviewRes.status,200);
    const overview=await overviewRes.json();
    assert.ok(Array.isArray(overview.upgrades));
    assert.equal(typeof overview.scores,'object');
    const rules=await (await request('clan-rules')).json();
    assert.equal(rules.canEdit,true);
    assert.equal((await request('clan-rules','PUT',{settings:rules.settings,expectedRevision:rules.revision})).status,200);
    const value=await (await request('member-value')).json();
    assert.equal(value.canEdit,true);
    assert.equal(value.settings.weights.combat,35);
    const changed={...value.settings,weights:{combat:40,reliability:20,participation:15,raids:15,games:10}};
    assert.equal((await request('member-value','PUT',{settings:changed,expectedRevision:value.revision})).status,200);
    assert.deepEqual((await (await request('member-value')).json()).settings,changed);
    assert.equal((await request('member-value','PUT',{settings:changed,expectedRevision:value.revision})).status,409);
    assert.equal((await request('member-value','PUT',{settings:{...changed,weights:{...changed.weights,combat:50}},expectedRevision:1})).status,400);
    assert.equal((await request('blacklist')).status,404);
    assert.equal((await request('blacklist/lookup/%23AAAA')).status,404);
    assert.equal((await request('blacklist/%23AAAA','PUT',{reason:'retired'})).status,404);
    assert.equal((await request('blacklist/%23AAAA','DELETE')).status,404);
    assert.equal((await request('blacklist/alerts/1/handled','POST',{})).status,404);
    assert.equal(sqlite.prepare("SELECT count(*) AS n FROM sqlite_master WHERE name LIKE 'blacklist%' OR name = 'player_checks'").get().n,0);
    const wars=await (await request('wars')).json();
    const {recruitmentAssessments}=await import('../public/js/recruitment-assessment.js');
    const weak=clan.memberList.find(m=>m.name==='Rusty Recruit');
    assert.ok(weak);
    const history=await (await request('history')).json();
    const archiveWars=await (await request('scouting/archive-evidence')).json();
    const benchmark=await (await request('clan-benchmark')).json();
    const review=recruitmentAssessments({clan,members:clan.memberList,wars,history,archiveWars},benchmark).get(weak.tag);
    assert.equal(review?.status,'reject',JSON.stringify(review));
    const {isNewMember}=await import('../public/js/member-new.js');
    assert.equal(isNewMember(history.joinedAt[weak.tag]),true);
    assert.equal(clan.memberList.filter(m=>m.tag.startsWith('#VVVVVV')).length,10);
    assert.ok(clan.memberList.filter(m=>m.tag.startsWith('#VVVVVVQ')).every(m=>!isNewMember(history.joinedAt[m.tag])));
    assert.equal(new Set(clan.memberList.map(m=>m.tag)).size,50);
    const active=wars.find(w=>w.kind==='cwl'&&w.state==='inWar');
    assert.equal(active.round,3);
    assert.ok(active.clan.attacks>0&&active.clan.attacks<active.teamSize);
    assert.ok(active.opponent.attacks>0&&active.opponent.attacks<active.teamSize);
    assert.equal(active.clan.members.flatMap(m=>m.attacks||[]).length,active.clan.attacks);
    {
    // Real SQLite -> authenticated API -> view models, with independent expected values.
    const opponentTag=active.opponent.members[0].tag;
    const evidenceDate=new Date(Date.now()-86400000).toISOString();
    const evidenceClan='#PQL',evidenceEnemy='#QPG';
    const sample={tag:opponentTag,clan:evidenceClan,enemy:evidenceEnemy,date:evidenceDate,kind:'CW',used:2,available:2,attacks:[
        {th:15,target:16,stars:3,destruction:100,order:1,defender:'#YQL',date:evidenceDate,clan:evidenceClan,enemy:evidenceEnemy,kind:'CW'},
        {th:15,target:15,stars:1,destruction:60,order:2,defender:'#QPG',date:evidenceDate,clan:evidenceClan,enemy:evidenceEnemy,kind:'CW'}
    ],defenses:[]};
    sqlite.prepare('INSERT OR REPLACE INTO player_archive(tag,source,data,fetched_at) VALUES (?,?,?,?)').run(opponentTag,'war-stats-v2',JSON.stringify({items:[sample,sample]}),new Date().toISOString());
    const opponentPath='scouting/opponent-performance?war='+encodeURIComponent(active.id)+'&tags='+encodeURIComponent(opponentTag);
    const opponentResponse=await request(opponentPath);
    assert.equal(opponentResponse.status,200);
    const opponentResult=(await opponentResponse.json())[opponentTag];
    const sampleRows=opponentResult.evidence.filter(w=>w.clan===evidenceClan&&w.date===evidenceDate);
    assert.equal(sampleRows.length,1);
    assert.equal(sampleRows[0].attacks.length,2);
    const feed=await (await request('scouting/archive-evidence')).json();
    const {profileDashboard}=await import('../public/js/player-dashboard.js');
    const {recordedCombat}=await import('../public/js/clan-benchmark.js');
    const {completedAttackHistory}=await import('../public/js/matchup-history.js');
    const profile=profileDashboard({tag:opponentTag,clan:evidenceClan,archive:{appearances:sampleRows}});
    assert.equal(profile.avgStars,2);assert.equal(profile.avgDestruction,80);
    const benchmarkSample=recordedCombat([],evidenceClan,'cw',feed.filter(w=>w.tag===opponentTag&&w.date===evidenceDate));
    assert.equal(benchmarkSample.attacks,2);assert.equal(benchmarkSample.stars,2);assert.equal(benchmarkSample.dest,80);
    const forecastSample=completedAttackHistory([],new Date().toISOString(),{archiveWars:sampleRows});
    assert.equal(forecastSample.attacks.length,2);
    assert.equal(forecastSample.attacks.reduce((n,a)=>n+a.stars,0),4);
    assert.equal((await request('scouting/opponent-performance?war='+encodeURIComponent(active.id)+'&tags='+encodeURIComponent(clan.memberList[0].tag))).status,403);
    assert.equal((await worker.fetch(new Request('https://preview.example/api/'+opponentPath),preview,ctx)).status,401);
    }
    const season=(await (await request('cwl')).json()).find(s=>s.state==='inWar');
    assert.equal(season.group.clans.length,8);
    assert.equal(season.group.schedule.length,28);
    const ownSchedule=season.group.schedule.filter(m=>[m.clanTag,m.opponentTag].includes(preview.CLAN_TAG));
    assert.equal(ownSchedule.length,7);
    assert.equal(new Set(ownSchedule.map(m=>m.clanTag===preview.CLAN_TAG?m.opponentTag:m.clanTag)).size,7);
    const {seasonRounds,seasonRoster,plannerDisplayRoster}=await import('../public/js/cwl-planner.js');
    const display=plannerDisplayRoster(clan,season);
    assert.equal(display.filter(m=>m.current).length,50);
    assert.equal(display.filter(m=>m.eligible).length,30);
    assert.equal(seasonRoster(clan,season).length,30);
    assert.equal(display.find(m=>m.name==='Rusty Recruit').eligible,false);
    assert.equal(plannerDisplayRoster(clan,null).filter(m=>m.eligible).length,50);
    const {forecastCwlOverview}=await import('../public/js/cwl-overview-forecast.js');
    const forecast=forecastCwlOverview({clan,season:{...season,wars:[...season.wars,...wars.filter(w=>w.season===season.season).map(w=>({...w,ours:true}))]},historyWars:wars,sims:100});
    assert.equal(forecast.rounds.length,7);
    assert.ok(forecast.rounds.every(r=>r.available));
    assert.ok(forecast.rounds.slice(0,2).every(r=>r.observed));
    assert.ok(forecast.rounds.slice(2).every(r=>!r.observed&&Number.isFinite(r.us.mean)&&Number.isFinite(r.them.mean)));
    const planned=seasonRounds({...season,wars:[...season.wars,...wars.filter(w=>w.season===season.season).map(w=>({...w,ours:true}))]},preview.CLAN_TAG,15,clan.memberList.map(m=>({tag:m.tag,th:m.townHallLevel})));
    for(const round of planned.slice(4)){
        assert.ok(round.opponent);
        assert.equal(round.fixed,false);
        assert.equal(round.estimated,true);
        assert.equal(round.scenarios.length,1);
        assert.equal(round.scenarios[0].players.length,15);
    }
    assert.equal(season.wars.filter(w=>w.round===3&&w.state==='inWar').length,3);
    assert.equal(wars.filter(w=>w.season===season.season&&w.state==='warEnded').length,2);
    assert.equal(wars.find(w=>w.season===season.season&&w.round===4).state,'preparation');
    assert.ok(wars.some(w=>w.kind==='cwl'&&w.season!==season.season&&w.state==='warEnded'));
    const war=wars.find(w=>w.kind==='regular'&&w.state==='warEnded');
    assert.ok(war);
    const profileRes=await request('scouting/clans/'+encodeURIComponent(war.opponent.tag));
    assert.equal(profileRes.status,200);
    const profile=await profileRes.json();
    assert.equal(profile.tag,war.opponent.tag);
    assert.ok(profile.memberList.length>0);
    const m=clan.memberList[0];
    const offenseRes=await request('scouting/players?tags='+encodeURIComponent(m.tag)+'&ths='+m.townHallLevel);
    assert.equal(offenseRes.status,200);
    const offense=(await offenseRes.json())[m.tag];
    assert.equal(offense.demo,true);
    assert.equal(offense.th,m.townHallLevel);
    assert.ok(Number.isFinite(offense.score));
    const {plan}=await (await request('war-plans/'+war.id)).json();
    assert.equal((await request('war-plans/'+war.id,'PUT',{slots:Object.fromEntries(war.clan.members.map(m=>[m.tag,[{target:war.opponent.members.find(e=>e.mapPosition===m.mapPosition)?.tag??null,locked:false,manual:false},{target:null,locked:false,manual:false}]])),rules:plan?.rules,expectedUpdatedAt:plan?.updatedAt??null})).status,200);
    const cwlPlan={teamSize:15,minRounds:3,selected:clan.memberList.slice(0,15).map(m=>m.tag),unavailable:{},lineups:{1:clan.memberList.slice(0,15).map(m=>m.tag)},expectedRevision:0};
    assert.equal((await request('cwl-plans/2099-01','PUT',cwlPlan)).status,400);
    const confirmed=await request('cwl-plans/2099-01','PUT',{...cwlPlan,lineups:{},confirmRoster:true});
    assert.equal(confirmed.status,200);
    const saved=await request('cwl-plans/2099-01','PUT',{...cwlPlan,expectedRevision:1});
    assert.equal(saved.status,200);assert.equal((await saved.json()).revision,2);
    assert.equal((await (await request('cwl-plans/2099-01')).json()).plan.lineups[1].length,15);
    assert.equal((await (await request('cwl-plans/2099-01-02')).json()).plan.lineups[1].length,15);
    const passwordGuest=await worker.fetch(new Request('https://preview.example/api/auth/login',{method:'POST',headers:{Origin:'https://preview.example','Content-Type':'application/json','X-Requested-With':'fetch'},body:JSON.stringify({password:'gast'})}),preview,ctx);
    assert.equal(passwordGuest.status,200);
    assert.equal((await passwordGuest.json()).user.tag,'shared-guest');
    const pgc=passwordGuest.headers.get('Set-Cookie').split(';')[0];
    const pg=(path,method='GET')=>worker.fetch(new Request('https://preview.example/api/'+path,{method,headers:{Cookie:pgc,Origin:'https://preview.example','X-Requested-With':'fetch'}}),preview,ctx);
    assert.equal((await pg('clan')).status,200);
    assert.equal((await pg('member-value')).status,403);
    assert.equal((await pg('player-admin/'+encodeURIComponent(m.tag))).status,403);
    assert.equal((await pg('clan-rules','PUT')).status,403);
    const beforeSignin=await pg('member-signins');
    assert.equal(beforeSignin.status,403);
    assert.match(beforeSignin.headers.get('Cache-Control'),/no-store/);
    const unauth=await worker.fetch(new Request('https://preview.example/api/member-signins'),preview,ctx);
    assert.equal(unauth.status,401);
    const guest=await worker.fetch(new Request('https://preview.example/api/auth/member-login',{method:'POST',headers:{Origin:'https://preview.example','Content-Type':'application/json','X-Requested-With':'fetch'},body:JSON.stringify({playerToken:'KOW-Preview-Member',village:{tag:m.tag,timestamp:Math.floor(Date.now()/1000),buildings:[{data:1000001,lvl:15}]}})}),preview,ctx);
    assert.equal(guest.status,200);
    const gc=guest.headers.get('Set-Cookie').split(';')[0];
    const g=(path,method='GET')=>worker.fetch(new Request('https://preview.example/api/'+path,{method,headers:{Cookie:gc,Origin:'https://preview.example','X-Requested-With':'fetch'}}),preview,ctx);
    const villageHistory=await g('village-history/'+encodeURIComponent(m.tag));
    assert.equal(villageHistory.status,200);
    assert.equal((await villageHistory.json()).snapshots.length,1);
    assert.equal((await g('member-signins')).status,403);
    assert.equal((await pg('member-signins')).status,403);
    for(const get of [request]){
        const res=await get('member-signins');
        assert.equal(res.status,200);
        assert.deepEqual(await res.json(),{tags:[m.tag]});
    }
    assert.equal((await g('member-signins','POST')).status,403);
    const rolePath='player-admin/'+encodeURIComponent(m.tag);
    assert.equal((await g(rolePath)).status,403);
    assert.equal((await request(rolePath,'PUT',{admin:true})).status,200);
    assert.equal((await g('member-signins')).status,200);
    assert.equal((await g(rolePath)).status,403);
    assert.equal((await g(rolePath,'PUT')).status,403);
    assert.equal((await request(rolePath,'PUT',{admin:false})).status,200);
    assert.equal((await g('member-signins')).status,403);
    sqlite.prepare('INSERT INTO village_snapshots (tag,exported_at,imported_at,th,data,summary) VALUES (?,?,?,?,?,?)').run('#DEPARTED','2000-01-01','2000-01-01',15,'{}','{}');
    assert.deepEqual(await (await request('member-signins')).json(),{tags:[m.tag]});
    assert.equal((await g('village-history/'+encodeURIComponent(m.tag),'POST')).status,415);
    const upload={village:{tag:m.tag,timestamp:Math.floor(Date.now()/1000),buildings:[{data:1000001,lvl:15}]}};
    const uploadRequest=(cookie,target,body=upload)=>worker.fetch(new Request('https://preview.example/api/village-history/'+encodeURIComponent(target),{method:'POST',headers:{Cookie:cookie,Origin:'https://preview.example','X-Requested-With':'fetch','Content-Type':'application/json'},body:JSON.stringify(body)}),preview,ctx);
    assert.equal((await uploadRequest(gc,m.tag)).status,200);
    assert.equal((await uploadRequest(gc,'#PQL')).status,403);
    assert.equal((await uploadRequest(gc,m.tag,{village:{...upload.village,tag:'#PQL'}})).status,400);
    assert.equal((await g('clan-rules')).status,403);
    assert.equal((await g('clan-rules','PUT')).status,403);
    const guestValue=await g('member-value');
    assert.equal(guestValue.status,403);
    assert.match(guestValue.headers.get('Cache-Control'),/no-store/);
    assert.equal((await g('member-value','PUT')).status,403);
    assert.equal((await g('raid-participation')).status,200);
    assert.equal((await g('war-plans/'+war.id)).status,200);
    assert.equal((await g('war-plans/'+war.id,'PUT')).status,403);
    assert.equal((await g('cwl-plans/2099-01')).status,403);
    assert.equal((await pg('cwl-published/2099-01')).status,403);
    assert.deepEqual(await (await g('cwl-published/2099-01')).json(),{published:null});
    assert.equal((await request('cwl-plans/2099-01','PUT',{...cwlPlan,expectedRevision:2,publish:true})).status,200);
    const release=(await (await g('cwl-published/2099-01')).json()).published;
    assert.equal(release.lineups[1].length,15);
    assert.deepEqual(Object.keys(release).sort(),['at','lineups','rounds','teamSize']);
    assert.equal((await request('cwl-plans/2099-01','PUT',{...cwlPlan,lineups:{},expectedRevision:3})).status,200);
    assert.deepEqual((await (await g('cwl-published/2099-01')).json()).published,release);
    assert.equal((await g('cwl-published/2099-01','PUT')).status,403);

    assert.equal((await g('cwl-plans/2099-01','PUT')).status,403);
    for (const get of [pg,g]) {
        for (const path of ['donations','member-activity-evidence','activity-monitor','member-value','clan-rules','village-scores','cwl-plans/2099-01']) {
            const response=await get(path);
            assert.equal(response.status,403,path);
            assert.match(response.headers.get('Cache-Control'),/no-store/);
        }
        const history=await (await get('players/'+encodeURIComponent(m.tag))).json();
        assert.ok(history.daily.length);
        assert.ok(history.daily.every(row=>get===g?Object.hasOwn(row,'donations')&&Object.hasOwn(row,'donations_received'):!Object.hasOwn(row,'donations')&&!Object.hasOwn(row,'donations_received')));
        const historical=await (await get('members?date='+clan.snapshotDate)).json();
        assert.ok(historical.members.length);
        assert.ok(historical.members.every(row=>!Object.hasOwn(row,'donations')&&!Object.hasOwn(row,'donationsReceived')));
    }
    assert.equal((await pg('village-history/'+encodeURIComponent(m.tag))).status,403);
    assert.equal((await g('village-history/'+encodeURIComponent('#PQL'))).status,403);
    assert.equal((await request('village-history/'+encodeURIComponent(m.tag))).status,200);
    const adminHistory=await (await request('players/'+encodeURIComponent(m.tag))).json();
    assert.ok(adminHistory.daily.every(row=>Object.hasOwn(row,'donations')));
    const archive=await (await g('scouting/player-history/'+encodeURIComponent(m.tag))).json();
    assert.equal(archive.demo,true);
    assert.ok(archive.snapshots.length>0);
    assert.ok(Array.isArray(archive.attacks.items));
    // Switching the demo keeps the CWL snapshot and plans intact, but exposes
    // only a regular preparation war to the UI.
    const regular={...preview,PREVIEW_SCENARIO:'regular'};
    const getRegular=path=>worker.fetch(new Request('https://preview.example/api/'+path,{headers:{Cookie:cookie}}),regular,ctx);
    const regularWars=await (await getRegular('wars')).json();
    const prep=regularWars.filter(w=>w.state==='preparation'||w.state==='inWar');
    assert.equal(prep.length,1);
    assert.equal(prep[0].kind,'regular');
    assert.equal(prep[0].state,'preparation');
    assert.equal(prep[0].attacksPerMember,2);
    assert.equal(prep[0].clan.members.length,prep[0].teamSize);
    assert.equal(prep[0].opponent.members.length,prep[0].teamSize);
    for(const side of [prep[0].clan,prep[0].opponent]){
        assert.equal(side.stars,0);assert.equal(side.attacks,0);
        assert.ok(side.members.every(m=>!m.attacks?.length));
    }
    assert.ok(prep[0].clan.members.every(m=>clan.memberList.some(p=>p.tag===m.tag)));
    const archived=await (await getRegular('cwl')).json();
    assert.ok(archived.every(s=>s.state==='ended'));
    assert.equal(archived.find(s=>s.season==='2026-10').group.warLeague.name,'Champion League II');
    assert.equal(sqlite.prepare("SELECT state FROM cwl_groups WHERE season=?").get(season.season).state,'inWar');
    assert.equal((await (await getRegular('war-plans/'+prep[0].id)).json()).plan,null);
    assert.ok((await (await request('cwl')).json()).some(s=>s.state==='inWar'));
    assert.ok((await (await request('wars')).json()).every(w=>w.id!==prep[0].id));
    const snapshot={...preview,PREVIEW_SNAPSHOT:'1'};
    const snap=(path,body)=>worker.fetch(new Request('https://preview.example/api/auth/'+path,{method:body?'POST':'GET',headers:{Origin:'https://preview.example','Content-Type':'application/json','X-Requested-With':'fetch'},...(body?{body:JSON.stringify(body)}:{})}),snapshot,ctx);
    const before=sqlite.prepare('SELECT count(*) AS n FROM wars').get().n;
    await ensurePreviewDemo(snapshot);
    assert.equal(sqlite.prepare('SELECT count(*) AS n FROM wars').get().n,before);
    const me=await (await snap('me')).json();
    assert.equal(me.demoProtected,true);
    assert.equal(me.demoTag,undefined);
    assert.equal((await snap('demo-village',{password:'wrong'})).status,401);
    const correct=await snap('demo-village',{password:'demo'});
    assert.equal(correct.status,200);
    const {demoTag}=await correct.json();
    assert.equal((await snap('member-login',{tag:demoTag,playerToken:'KOW-Preview-Member'})).status,401);
    assert.equal((await snap('member-login',{tag:demoTag,playerToken:'demo'})).status,200);
    await worker.scheduled({scheduledTime:Date.now()},snapshot,ctx);
    await worker.scheduled({ scheduledTime: Date.now() }, preview, ctx);
});
