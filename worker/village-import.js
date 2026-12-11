import {checkCsrf,readJson,isPrimaryAdmin,HttpError} from './auth.js';
import {parseVillage,VILLAGE_LIMIT,villageHistory} from './village.js';
import {CocApi,encodeTag,normalizeTag} from './coc.js';
import {isDemoPreview} from './preview.js';

export function canImportVillage(user,tag){
    return !!normalizeTag(tag)&&(isPrimaryAdmin(user)||!!user&&user.role!=='guest'&&user.tag===tag&&user.tag.startsWith('#'));
}
export async function importVillage(req,env,user,rawTag,{now=Date.now(),readPlayer}={}){
    const tag=normalizeTag(rawTag);
    if(!canImportVillage(user,tag))throw new HttpError(403,'Forbidden');
    checkCsrf(req);
    const {village:raw}=await readJson(req,VILLAGE_LIMIT),village=parseVillage(raw,now);
    if(village.tag!==tag)throw new HttpError(400,'Player tag and village export do not match.');
    let player;
    if(readPlayer)player=await readPlayer(tag);
    else if(isDemoPreview(env)){
        const row=await env.DB.prepare('SELECT data FROM member_daily WHERE tag=? ORDER BY date DESC LIMIT 1').bind(tag).first();
        player=row?JSON.parse(row.data):null;
    }else{
        try{player=await new CocApi(env).get('/players/'+encodeTag(tag));}catch{throw new HttpError(503,'Player verification unavailable. Try again later.');}
    }
    if(player?.tag!==tag||!Number.isInteger(player.townHallLevel))throw new HttpError(400,'Player data unavailable.');
    if(!isPrimaryAdmin(user)&&!isDemoPreview(env)&&player.clan?.tag!==env.CLAN_TAG)throw new HttpError(403,'Only current clan members can import their village.');
    await env.DB.prepare('INSERT OR IGNORE INTO village_snapshots (tag,exported_at,imported_at,th,data,summary) VALUES (?,?,?,?,?,?)')
        .bind(tag,village.exportedAt,new Date(now).toISOString(),player.townHallLevel,JSON.stringify(village.data),JSON.stringify(village.summary)).run();
    return villageHistory(env.DB,tag);
}
