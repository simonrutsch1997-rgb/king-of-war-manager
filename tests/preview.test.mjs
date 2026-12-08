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
                async all() { return { results: sqlite.prepare(sql).all(...args) }; }
            };
        },
        async batch(stmts) {
            sqlite.exec('BEGIN');
            try {
                for (const { sql } of stmts) sqlite.exec(sql);
                sqlite.exec('COMMIT');
            } catch (e) { sqlite.exec('ROLLBACK'); throw e; }
        }
    };
    const production = { DB: db, CLAN_TAG: '#280RQCV22' };
    const preview = { DB: db, CLAN_TAG: '#2PYQ8LUV0', PREVIEW_DEMO: '1' };
    assert.equal(isDemoPreview(production), false);
    assert.equal(isDemoPreview({ ...production, PREVIEW_DEMO: '1' }), false);
    assert.equal(isDemoPreview(preview), true);
    for (const sql of STATEMENTS) sqlite.exec(sql);
    await ensurePreviewDemo(production);
    assert.equal(sqlite.prepare('SELECT count(*) AS n FROM clan_daily').get().n, 0);
    const ctx = { waitUntil() { throw new Error('No background collection expected in preview'); } };
    const res = await worker.fetch(new Request('https://preview.example/api/clan'), preview, ctx);
    assert.equal(res.status, 200);
    const clan = await res.json();
    assert.equal(clan.name, 'Seeded Clan');
    assert.equal(clan.tag, preview.CLAN_TAG);
    assert.equal(clan.memberList.length, 46);
    const counts = Object.fromEntries(['clan_daily','member_daily','wars','raids','cwl_groups','clan_games'].map(t => [t, sqlite.prepare('SELECT count(*) AS n FROM '+t).get().n]));
    for (const n of Object.values(counts)) assert.ok(n > 0);
    await ensurePreviewDemo(preview);
    for (const [t,n] of Object.entries(counts)) assert.equal(sqlite.prepare('SELECT count(*) AS n FROM '+t).get().n,n);
    assert.equal(sqlite.prepare('SELECT count(*) AS n FROM auth_sessions').get().n,0);
    await worker.scheduled({ scheduledTime: Date.now() }, preview, ctx);
});
