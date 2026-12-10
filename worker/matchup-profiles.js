// Compact dated measurements; no new tracking or external calls. Only local
// offense_history observations can train the rush adjustment.
export async function matchupProfiles(db,now=Date.now()){
    const since=new Date(now-180*86400000).toISOString().slice(0,10);
    const {results}=await db.prepare(`SELECT tag,fetched_at AS at,json_extract(data,'$.th') AS th,json_extract(data,'$.score') AS score
        FROM offense_history WHERE date>=? AND json_type(data,'$.score') IN ('integer','real')
        AND json_type(data,'$.th')='integer' ORDER BY date DESC,tag LIMIT 20000`).bind(since).all();
    return results.filter(p=>Number.isFinite(p.score)&&p.score>=0&&p.score<=100&&Number.isInteger(p.th)&&Date.parse(p.at)<=now);
}

import {CocApi,encodeTag,parseCocDate} from './coc.js';
import {historyStatement,profileStatement,offenseScore,compactPlayer} from './offense.js';

// Small, bounded preparation-only batch. Existing dated measurements are reused;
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
            if(m.tag&&Number.isInteger(th))candidates.set(m.tag,{tag:m.tag,th,start});
        }
    }
    const due=[];
    for(const m of candidates.values()){
        const row=await db.prepare("SELECT fetched_at,json_extract(data,'$.th') AS th,json_extract(data,'$.score') AS score FROM offense_history WHERE tag=? ORDER BY date DESC LIMIT 1").bind(m.tag).first();
        if(!row||row.th!==m.th||!Number.isFinite(row.score)||now-Date.parse(row.fetched_at)>6*86400000)due.push(m);
        if(due.length>=3)break;
    }
    if(!due.length)return 0;
    const read=getPlayer|| (tag=>new CocApi(env).get('/players/'+encodeTag(tag)));
    const writes=[];
    for(const m of due){
        try{
            const p=await read(m.tag),observed=Date.now();
            if(observed>=m.start||p?.tag!==m.tag||p.townHallLevel!==m.th||!Number.isFinite(offenseScore(compactPlayer(p))?.score))continue;
            const stamp=new Date(observed).toISOString();
            writes.push(profileStatement(db,p,stamp),historyStatement(db,p,stamp));
        }catch{/* Unknown data remains unknown; next bounded tick can retry. */}
    }
    if(writes.length)await db.batch(writes);
    return writes.length/2;
}
