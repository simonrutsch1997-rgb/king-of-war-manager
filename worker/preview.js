// The preview-only seed contains synthetic data from scripts/demo-seed.mjs.
// Never clear existing rows, never use production credentials, and never reseed
// a populated database. The batch is atomic and inserts are idempotent.
import statements from './preview-fixtures.json' with { type: 'json' };

export function isDemoPreview(env) {
    return env.PREVIEW_DEMO === '1' && env.CLAN_TAG === '#2PYQ8LUV0';
}

let ready;
export async function ensurePreviewDemo(env) {
    if (!isDemoPreview(env)) return;
    if (!ready) {
        ready = (async () => {
            const db = env.DB;
            const existing = await db.prepare("SELECT 1 FROM clan_daily LIMIT 1").first();
            if (existing) return;
            await db.batch(statements.map(sql => db.prepare(sql)));
        })().catch(error => { ready = undefined; throw error; });
    }
    await ready;
}
