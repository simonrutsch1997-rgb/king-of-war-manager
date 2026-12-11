import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { STATEMENTS } from '../worker/schema.js';
import { isDemoPreview, ensurePreviewDemo } from '../worker/preview.js';
import worker from '../worker/index.js';
import {previewSql,isolatePreview} from '../worker/preview-isolation.js';

test('anonymous preview does not read or write legacy snapshot tables', async () => {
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
    const preview = { DB: db, CLAN_TAG: '#2PYQ8LUV0', PREVIEW_DEMO: '1', PREVIEW_ANONYMOUS:'1', PREVIEW_SCENARIO:'cwl' };
    assert.equal(isDemoPreview(production), false);
    assert.equal(isDemoPreview({ ...production, PREVIEW_DEMO: '1' }), false);
    assert.equal(isDemoPreview(preview), true);
    for (const sql of STATEMENTS) sqlite.exec(sql);
    await ensurePreviewDemo(production);
    assert.equal(sqlite.prepare('SELECT count(*) AS n FROM clan_daily').get().n, 0);
    sqlite.prepare('INSERT INTO clan_daily(date,member_count,data,updated_at) VALUES (?,?,?,?)').run('2026-12-11',1,JSON.stringify({name:'PRIVATE_SENTINEL',tag:'#PRIVATE_SENTINEL'}),'2026-12-11');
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
    const counts = Object.fromEntries(['clan_daily','member_daily','wars','raids','cwl_groups','clan_games'].map(t => [t, sqlite.prepare(previewSql('SELECT count(*) AS n FROM '+t)).get().n]));
    for (const n of Object.values(counts)) assert.ok(n > 0);
    await ensurePreviewDemo(isolatePreview(preview));
    for (const [t,n] of Object.entries(counts)) assert.equal(sqlite.prepare(previewSql('SELECT count(*) AS n FROM '+t)).get().n,n);
    assert.equal(sqlite.prepare(previewSql('SELECT count(*) AS n FROM shared_sessions')).get().n,1);
    assert.equal(res.headers.get('Cache-Control'),'private, no-store');
    const request=(path,method='GET',body)=>worker.fetch(new Request('https://preview.example/api/'+path,{method,headers:{Cookie:cookie,Origin:'https://preview.example','Content-Type':'application/json','X-Requested-With':'fetch'},...(body?{body:JSON.stringify(body)}:{})}),preview,ctx);
    for(const path of ['clan','wars','cwl','history','raids','clan-games','overview-evidence','clan-rules','member-value']){
        const response=await request(path);
        assert.equal(response.status,200,path);
        assert.doesNotMatch(await response.text(),/PRIVATE_SENTINEL/);
    }
    assert.equal(sqlite.prepare('SELECT count(*) AS n FROM clan_daily').get().n,1);
    assert.match(sqlite.prepare('SELECT data FROM clan_daily').get().data,/PRIVATE_SENTINEL/);
    assert.equal(sqlite.prepare('SELECT count(*) AS n FROM shared_sessions').get().n,0);
    assert.equal(isolatePreview(production),production);
    sqlite.close();
});
