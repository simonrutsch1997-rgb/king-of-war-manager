import {bonusBudget} from '../public/js/cwl-bonus.js';
import {getMeta,setMeta} from './store.js';
import {HttpError,checkCsrf} from './auth.js';
import {readJson} from './plans.js';
import {getClan} from './api.js';
import {isSnapshotPreview} from './preview.js';

export async function handleCwlBonus(req,env,month,user){
    if(!/^20\d\d-(0[1-9]|1[0-2])$/.test(month))throw new HttpError(400,'Invalid CWL season.');
    if(!user.shared&&(!user.tag?.startsWith('#')||user.role==='guest'))throw new HttpError(403,'Forbidden');
    const key='cwl_bonus:'+month;
    if(req.method==='GET')return {published:await getMeta(env.DB,key)};
    if(req.method!=='POST'||!user.shared)throw new HttpError(403,'Forbidden');
    checkCsrf(req);
    const {tags}=await readJson(req);
    if(!Array.isArray(tags)||tags.length>50||new Set(tags).size!==tags.length||tags.some(t=>typeof t!=='string'))throw new HttpError(400,'Invalid bonus recipients.');
    const clan=await getClan(env.DB);
    const g=await env.DB.prepare('SELECT state,data FROM cwl_groups WHERE substr(season,1,7)=? ORDER BY season DESC LIMIT 1').bind(month).first();
    if(!g||!clan||g.state!=='ended'||(isSnapshotPreview(env)&&env.PREVIEW_SCENARIO==='cwl'))throw new HttpError(409,'CWL not finished.');
    const group=JSON.parse(g.data);
    if(!group.warLeague){
        const row=await env.DB.prepare("SELECT json_extract(data,'$.warLeague') AS league FROM clan_daily WHERE date BETWEEN ? AND ? AND json_extract(data,'$.warLeague.name') IS NOT NULL ORDER BY date LIMIT 1").bind(month+'-01',month+'-07').first();
        if(row?.league)group.warLeague=JSON.parse(row.league);
    }
    const rows=(await env.DB.prepare("SELECT round,data FROM wars WHERE kind='cwl' AND ours=1 AND substr(season,1,7)=?").bind(month).all()).results;
    const wars=rows.map(r=>({...JSON.parse(r.data),round:r.round,ours:true}));
    const budget=bonusBudget({season:month,state:g.state,group,wars},clan.tag);
    const roster=new Set([...group.clans?.find(c=>c.tag===clan.tag)?.members||[],...wars.flatMap(w=>w.clan?.members||[])].map(m=>m.tag));
    if(!budget.complete||budget.secured==null||tags.length!==budget.secured||tags.some(t=>!roster.has(t)))throw new HttpError(409,'Bonus budget or roster changed.');
    const published={tags,at:new Date().toISOString(),budget:budget.secured,medals:budget.medals};
    await setMeta(env.DB,key,published);
    return {published};
}
