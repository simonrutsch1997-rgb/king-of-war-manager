/** Shared administrator clan rules with optimistic revision checks. */
import { defaultRules, validateRules } from '../public/js/activity-rules.js';
import { isDemoPreview } from './preview.js';
import { getSession, checkCsrf, readJson } from './auth.js';

const response = (body,status=200) => Response.json(body,{status,headers:{'Cache-Control':'private, no-store',Vary:'Cookie'}});
const read = async (env) => {
    const row = await env.DB.prepare('SELECT data, revision, updated_at FROM clan_rules WHERE id = 1').first();
    if (!row) return {settings:defaultRules({demo:isDemoPreview(env),strictCwl:true}),revision:0,updatedAt:null};
    const settings = validateRules(JSON.parse(row.data));
    if (!settings) throw new Error('Invalid saved clan rules');
    return {settings,revision:row.revision,updatedAt:row.updated_at};
};

export async function handleActivityRules(req,env,ctx) {
    if (req.method !== 'GET' && req.method !== 'PUT') return response({error:'Method not allowed'},405);
    const user = await getSession(req,env);
    const canEdit = user?.shared === true;
    if (!user) return response({error:'Sign in first.'},401);
    if (!canEdit) return response({error:'Forbidden'},403);
    if (req.method === 'GET') return response({...await read(env),canEdit});
    checkCsrf(req);
    const body = await readJson(req);
    const settings = validateRules(body.settings);
    const revision = body.expectedRevision;
    if (!settings || !Number.isSafeInteger(revision) || revision < 0 || revision >= Number.MAX_SAFE_INTEGER)
        return response({error:'Invalid clan rules.'},400);
    const updatedAt = new Date().toISOString();
    const data = JSON.stringify(settings);
    const result = revision === 0
        ? await env.DB.prepare('INSERT OR IGNORE INTO clan_rules (id,data,revision,updated_at) VALUES (1,?,1,?)').bind(data,updatedAt).run()
        : await env.DB.prepare('UPDATE clan_rules SET data=?,revision=revision+1,updated_at=? WHERE id=1 AND revision=?').bind(data,updatedAt,revision).run();
    if (result.meta?.changes !== 1) return response({error:'Clan rules were changed by someone else. Reload before saving.'},409);
    return response({settings,revision:revision+1,updatedAt,canEdit:true});
}
