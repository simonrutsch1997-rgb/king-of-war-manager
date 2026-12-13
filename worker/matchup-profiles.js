// Compact dated measurements; no new tracking or external calls. Only local
// offense_history observations can train the rush adjustment.
export async function matchupProfiles(db,now=Date.now()){
    const since=new Date(now-180*86400000).toISOString().slice(0,10);
    const {results}=await db.prepare(`SELECT tag,fetched_at AS at,json_extract(data,'$.th') AS th,json_extract(data,'$.score') AS score
        FROM offense_history WHERE date>=? AND json_type(data,'$.score') IN ('integer','real')
        AND json_type(data,'$.th')='integer' ORDER BY date DESC,tag LIMIT 20000`).bind(since).all();
    return results.filter(p=>Number.isFinite(p.score)&&p.score>=0&&p.score<=100&&Number.isInteger(p.th)&&Date.parse(p.at)<=now);
}

import {getMeta,setMeta} from './store.js';
import {CocApi,encodeTag,parseCocDate} from './coc.js';
import {historyStatement,profileStatement,offenseScore,compactPlayer} from './offense.js';

// One bounded batch on detection, then on each five-minute scheduler tick.
const BATCH_SIZE=5;
// Existing dated measurements are reused;
// no retroactive lookups of opponents whose battle already began.
export async function refreshMatchupOpponents(env,at=new Date(),getPlayer=null){
    const db=env.DB,now=+at;
    const {results}=await db.prepare("SELECT data FROM wars WHERE ours=1 AND state='preparation' ORDER BY start_time LIMIT 10").all();
    const candidates=new Map();
    for(const row of results){
        const w=JSON.parse(row.data),start=+parseCocDate(w.startTime);
        if(!Number.isFinite(start)||start<=now)continue;
        for(const m of w.opponent?.members||[]){
            const th=m.townhallLevel??m.townHallLevel;
            if(m.tag&&Number.isInteger(th)&&!candidates.has(m.tag))candidates.set(m.tag,{tag:m.tag,th,start});
        }
    }
    if(!candidates.size)return 0;
    // Look up all fresh observations in chunks below D1's parameter limit.
    const tags=[...candidates.keys()];
    for(let i=0;i<tags.length;i+=80){
        const chunk=tags.slice(i,i+80);
        const {results}=await db.prepare(`SELECT tag,fetched_at,json_extract(data,'$.th') AS th,json_extract(data,'$.score') AS score
            FROM offense_history WHERE tag IN (${chunk.map(()=>'?').join(',')}) AND date>=?`)
            .bind(...chunk,new Date(now-6*86400000).toISOString().slice(0,10)).all();
        for(const row of results){
            const age=now-Date.parse(row.fetched_at);
            if(candidates.get(row.tag)?.th===row.th&&Number.isFinite(row.score)&&row.score>=0&&row.score<=100&&age>=0&&age<=6*86400000)candidates.delete(row.tag);
        }
    }
    const due=[...candidates.values()];
    if(!due.length)return 0;
    // A failed API call must not keep the same five accounts at the front.
    const cursor=due.length>BATCH_SIZE?await getMeta(db,'opponent_profile_cursor'):null;
    const start=due.findIndex(m=>m.tag===cursor);
    const batch=(start>0?due.slice(start).concat(due.slice(0,start)):due).slice(0,BATCH_SIZE);
    const api=getPlayer?null:new CocApi(env);
    const read=getPlayer|| (tag=>api.get('/players/'+encodeTag(tag)));
    const writes=[];
    // Fetch at most five in parallel to bound the delay on a manual refresh.
    await Promise.all(batch.map(async m=>{
        if(Date.now()>=m.start)return;
        try{
            const p=await read(m.tag),observed=Date.now();
            if(observed>=m.start||p?.tag!==m.tag||p.townHallLevel!==m.th||!Number.isFinite(offenseScore(compactPlayer(p))?.score))return;
            const stamp=new Date(observed).toISOString();
            writes.push(profileStatement(db,p,stamp),historyStatement(db,p,stamp));
        }catch{/* Unknown data remains unknown; next bounded tick can retry. */}
    }));
    if(writes.length){
        const version=db.prepare("INSERT OR REPLACE INTO meta (key,value) VALUES ('data_version',?)").bind(JSON.stringify(new Date().toISOString()));
        await db.batch([...writes,version]);
    }
    if(due.length>BATCH_SIZE&&writes.length<2*BATCH_SIZE){
        await setMeta(db,'opponent_profile_cursor',due[(Math.max(0,start)+BATCH_SIZE)%due.length].tag);
    }
    return writes.length/2;
}
