import { CocApi, encodeTag } from './coc.js';
import { getClan } from './api.js';
import { clanWarProfile, summarizeWarLog } from './opponent.js';
import { isDemoPreview, isSnapshotPreview } from './preview.js';
import { isPet, offenseScore, profileStatement, historyStatement, PROFILE_TTL, demoPlayer, compactPlayer } from './offense.js';

const warSide = (war, tag) => war.clan?.tag === tag ? war.clan : war.opponent?.tag === tag ? war.opponent : null;

export async function scoutClan(env, tag) {
    const db = env.DB;
    if (isDemoPreview(env)) {
        const own = await getClan(db);
        if (tag === own?.tag) return {...own, recent:summarizeWarLog((await db.prepare('SELECT data FROM warlog ORDER BY end_time DESC LIMIT 30').all()).results.map(r=>JSON.parse(r.data))), fetchedAt:own.snapshotDate};
        const {results} = await db.prepare(`SELECT data FROM wars WHERE json_extract(data,'$.clan.tag')=? OR json_extract(data,'$.opponent.tag')=? ORDER BY start_time DESC LIMIT 12`).bind(tag,tag).all();
        const wars = results.map(r=>JSON.parse(r.data));
        const latest = wars.find(w=>warSide(w,tag)?.members?.length);
        const side = latest && warSide(latest,tag);
        const info = wars.find(w=>w.opponentProfile?.tag===tag)?.opponentProfile || {};
        const groupRows = (await db.prepare('SELECT data FROM cwl_groups ORDER BY season DESC LIMIT 3').all()).results;
        const group = groupRows.flatMap(r=>JSON.parse(r.data).clans || []).find(c=>c.tag===tag);
        const cache=await db.prepare('SELECT data,fetched_at FROM scouting_clans WHERE tag=?').bind(tag).first();
        const cached=cache?JSON.parse(cache.data):null;
        const logs=(await db.prepare("SELECT data FROM warlog WHERE json_extract(data,'$.opponent.tag')=? ORDER BY end_time DESC").bind(tag).all()).results.map(r=>JSON.parse(r.data));
        const known=side||wars.map(w=>warSide(w,tag)).find(Boolean)||group||logs[0]?.opponent||cached;
        if(!known)return null;
        const recorded=(side?.members||group?.members||[]).map(m=>({tag:m.tag,name:m.name,townHallLevel:m.townhallLevel??m.townHallLevel,mapPosition:m.mapPosition}));
        return {...known,...info,...cached,tag,name:cached?.name||known.name,badgeUrls:cached?.badgeUrls||known.badgeUrls,
            memberList:cached?.memberList?.length?cached.memberList:isSnapshotPreview(env)?[]:recorded,
            recordedRoster:recorded,rosterIsSample:!isSnapshotPreview(env),snapshot:isSnapshotPreview(env),
            rosterSource:cached?.memberList?.length?'cached-clan':recorded.length?'recorded-war':'unavailable',
            fetchedAt:cache?.fetched_at||null};
    }
    const cached = await db.prepare('SELECT data, fetched_at FROM scouting_clans WHERE tag=?').bind(tag).first();
    if (cached && Date.now()-Date.parse(cached.fetched_at)<3600_000) return JSON.parse(cached.data);
    try {
        const profile = await clanWarProfile(new CocApi(env),tag,{roster:true});
        if (!profile) return null;
        await db.prepare('INSERT OR REPLACE INTO scouting_clans (tag,data,fetched_at) VALUES (?,?,?)').bind(tag,JSON.stringify(profile),profile.fetchedAt).run();
        return profile;
    } catch (e) {
        if (cached) return {...JSON.parse(cached.data), stale:true};
        throw e;
    }
}

export async function scoutPlayers(env, entries, {comparison=false}={}) {
    const db=env.DB;
    if(isSnapshotPreview(env)){
        const result={};for(const {tag} of entries){const row=await db.prepare("SELECT data,fetched_at FROM offense_profiles WHERE tag=?").bind(tag).first();if(row){const p=JSON.parse(row.data);result[tag]={...offenseScore(p),name:p.name,clan:p.clan,fetchedAt:row.fetched_at};}}return result;
    }
    if (isDemoPreview(env)) return Object.fromEntries(entries.map(({tag,th})=>[tag,{...offenseScore(demoPlayer(tag,th)),fetchedAt:new Date().toISOString(),demo:true}]));
    const tags=entries.map(e=>e.tag);
    const cached=(await db.prepare(`SELECT tag,data,fetched_at FROM offense_profiles WHERE tag IN (${tags.map(()=>'?').join(',')})`).bind(...tags).all()).results;
    const byTag=new Map(cached.map(r=>[r.tag,r]));
    const result={};
    const due=entries.filter(({tag,th})=>{
        const row=byTag.get(tag);
        if (!row) return true;
        const p=JSON.parse(row.data);
        if (Date.now()-Date.parse(row.fetched_at)>=PROFILE_TTL) return true;
        if(comparison&&(p.townHallLevel!==th||!Number.isFinite(offenseScore(p)?.score)))return true;
        result[tag]={...offenseScore(p),name:p.name,clan:p.clan,fetchedAt:row.fetched_at};
        return false;
    });
    if (due.length) {
        const api=new CocApi(env);
        const at=new Date().toISOString();
        const fetched=await Promise.allSettled(due.map(e=>api.get('/players/'+encodeTag(e.tag))));
        const writes=[];
        for (let i=0;i<due.length;i++){
            const {tag}=due[i], r=fetched[i];
            if (r.status==='fulfilled' && r.value?.tag===tag) {
                const p=r.value;
                // Filter builder-base units before scoring as well as storage.
                result[tag]={...offenseScore(compactPlayer(p)),name:p.name,clan:p.clan,fetchedAt:at};
                if(!comparison)writes.push(profileStatement(db,p,at),historyStatement(db,p,at));
            } else {
                const row=byTag.get(tag);
                result[tag]=row ? {...offenseScore(JSON.parse(row.data)),fetchedAt:row.fetched_at,stale:true} : null;
            }
        }
        if(writes.length) await db.batch(writes);
    }
    return result;
}

// On-demand opponent detail: no profile/history writes, no persistent cache.
export async function liveOpponent(env, warId, tag, getPlayer = t => new CocApi(env).get('/players/'+encodeTag(t))) {
    const row=await env.DB.prepare('SELECT data FROM wars WHERE id=? AND ours=1').bind(warId).first();
    if(!row)return null;
    const war=JSON.parse(row.data);
    const enemy=war.opponent?.members?.find(m=>m.tag===tag);
    if(!enemy)return null;
    const demo=isDemoPreview(env);
    const cached=!demo||isSnapshotPreview(env)?await env.DB.prepare('SELECT data, fetched_at FROM offense_profiles WHERE tag=?').bind(tag).first():null;
    const reusable=cached?.fetched_at&&(isSnapshotPreview(env)||Date.now()-Date.parse(cached.fetched_at)<PROFILE_TTL);
    const raw=reusable?JSON.parse(cached.data):isSnapshotPreview(env)?null:demo?{...demoPlayer(tag,enemy.townhallLevel),name:enemy.name,clan:{tag:war.opponent.tag,name:war.opponent.name}}:await getPlayer(tag);
    if(!raw||raw.tag!==tag)return null;
    const p=compactPlayer(raw);
    return {...p,petNames:p.troops?.filter(t=>isPet(t.name)).map(t=>t.name)??[],leagueId:raw.leagueTier?.id??raw.league?.id,league:raw.leagueTier?.name||raw.league?.name||null,offense:offenseScore(p),fetchedAt:reusable?cached.fetched_at:new Date().toISOString(),demo,snapshot:isSnapshotPreview(env)};
}
