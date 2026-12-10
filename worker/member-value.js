import {defaultValueSettings,validateValueSettings} from '../public/js/member-value-settings.js';
import {getSession,checkCsrf,readJson} from './auth.js';

const response=(body,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'private, no-store',Vary:'Cookie'}});
export async function handleMemberValue(req,env){
    if(!['GET','PUT'].includes(req.method))return response({error:'Method not allowed'},405);
    const user=await getSession(req,env);
    if(!user)return response({error:'Sign in first.'},401);
    const canEdit=user.shared===true;
    if(!canEdit)return response({error:'Forbidden'},403);
    if(req.method==='PUT'&&!canEdit)return response({error:'Forbidden'},403);
    if(req.method==='GET'){
        const row=await env.DB.prepare('SELECT data,revision,updated_at FROM member_value_settings WHERE id=1').first();
        const settings=row?validateValueSettings(JSON.parse(row.data)):defaultValueSettings();
        if(!settings)throw Error('Invalid member value settings');
        return response({settings,revision:row?.revision??0,updatedAt:row?.updated_at??null,canEdit});
    }
    checkCsrf(req);
    const body=await readJson(req), settings=validateValueSettings(body.settings), rev=body.expectedRevision;
    if(!settings||!Number.isSafeInteger(rev)||rev<0||rev>=Number.MAX_SAFE_INTEGER)return response({error:'Invalid member value settings.'},400);
    const at=new Date().toISOString();
    const result=rev===0?
        await env.DB.prepare('INSERT OR IGNORE INTO member_value_settings(id,data,revision,updated_at) VALUES(1,?,1,?)').bind(JSON.stringify(settings),at).run():
        await env.DB.prepare('UPDATE member_value_settings SET data=?,revision=revision+1,updated_at=? WHERE id=1 AND revision=?').bind(JSON.stringify(settings),at,rev).run();
    if(result.meta?.changes!==1)return response({error:'Member value settings changed. Reload before saving.'},409);
    return response({settings,revision:rev+1,updatedAt:at,canEdit:true});
}
