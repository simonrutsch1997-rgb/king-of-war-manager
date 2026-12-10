import { normalizeTag } from './coc.js';
import {villageScore} from './village-score.js';

const DAY=86400000;
export const VILLAGE_LIMIT=256*1024;
const groups={
    buildings:'buildings',traps:'traps',units:'troops',troops:'troops',spells:'spells',
    heroes:'heroes',pets:'pets',equipment:'equipment',heroEquipment:'equipment',hero_equipment:'equipment',
    siege_machines:'troops',siegeMachines:'troops',helpers:'helpers',
    buildings2:'builderBuildings',traps2:'builderTraps',units2:'builderTroops',heroes2:'builderHeroes'
};
const wallId=1000010;
const safeInt=(n,min,max)=>Number.isSafeInteger(n)&&n>=min&&n<=max;

export class VillageError extends Error { constructor(message){super(message);this.status=400;} }

/** Only retain numeric game records, not arbitrary fields from an uploaded export. */
export function parseVillage(value,now=Date.now()){
    if(!value||typeof value!=='object'||Array.isArray(value))throw new VillageError('Paste a valid village export.');
    const tag=normalizeTag(value.tag);
    if(!tag)throw new VillageError('Village export has no valid player tag.');
    if(!safeInt(value.timestamp,1,1e12))throw new VillageError('Village export has no valid timestamp.');
    const exported=value.timestamp*1000;
    if(exported<now-DAY||exported>now+5*60000)throw new VillageError('Copy a fresh village export from the game (less than 24 hours old).');
    if(!Array.isArray(value.buildings)||!value.buildings.length)throw new VillageError('Export your home village, including buildings.');
    const records={},summary={};
    let total=0;
    for(const [key,rows] of Object.entries(value)){
        if(!Array.isArray(rows)||!Object.hasOwn(groups,key))continue;
        // New IDs need no reference-data update; only typed level entries count.
        if(rows.length>1500)throw new VillageError('Village export is too large.');
        const accepted=[];
        for(const row of rows){
            if(!row||!safeInt(row.data,1,1e9)||!safeInt(row.lvl,0,1000))continue;
            const count=row.cnt===undefined?1:row.cnt;
            if(!safeInt(count,1,1000))throw new VillageError('Invalid village item count.');
            const timer=safeInt(row.timer,1,365*86400)?row.timer:0;
            const item={data:row.data,lvl:row.lvl,cnt:count,...(timer?{timer}:{})};
            accepted.push(item);
            const category=key==='buildings'&&row.data===wallId?'walls':groups[key];
            const stat=summary[category]??={count:0,levels:0,upgrading:0};
            stat.count+=count;stat.levels+=count*row.lvl;stat.upgrading+=timer?1:0;
            if(category==='walls'){
                stat.distribution??={};stat.distribution[row.lvl]=(stat.distribution[row.lvl]||0)+count;
            }
            total++;
        }
        records[key]=accepted;
    }
    if(!records.buildings?.some(r=>r.data!==wallId)||total>5000)throw new VillageError('Paste the complete home village export.');
    return {tag,exportedAt:new Date(exported).toISOString(),data:records,summary};
}

export async function villageHistory(db,tag){
    const {results}=await db.prepare('SELECT exported_at, imported_at, th, summary, data FROM village_snapshots WHERE tag=? ORDER BY exported_at DESC LIMIT 26').bind(tag).all();
    return {snapshots:results.map(r=>({exportedAt:r.exported_at,importedAt:r.imported_at,th:r.th,summary:JSON.parse(r.summary),progress:villageScore(JSON.parse(r.data),r.th)}))};
}

// Village snapshots are only written after a verified member sign-in.
export async function memberSignins(db){
    const {results}=await db.prepare(`SELECT m.tag FROM member_daily m
        WHERE m.date=(SELECT MAX(date) FROM member_daily)
        AND (EXISTS(SELECT 1 FROM village_snapshots v WHERE v.tag=m.tag) OR EXISTS(SELECT 1 FROM member_first_signin l WHERE l.tag=m.tag))
        ORDER BY m.tag`).all();
    return {tags:results.map(r=>r.tag)};
}

export async function villageScores(db){
    const {results}=await db.prepare(`SELECT v.tag,v.th,v.data FROM village_snapshots v
        JOIN member_daily m ON m.tag=v.tag AND m.date=(SELECT MAX(date) FROM member_daily)
        WHERE v.exported_at=(SELECT MAX(s.exported_at) FROM village_snapshots s WHERE s.tag=v.tag)`).all();
    const out={};
    for(const r of results){const p=villageScore(JSON.parse(r.data),r.th);if(!p)continue;
        const scores=['defenses','walls','traps'].map(k=>p.categories[k]).filter(x=>x?.expected).map(x=>x.score);
        if(scores.length&&scores.every(Number.isFinite))out[r.tag]={th:r.th,defense:scores.reduce((a,b)=>a+b,0)/scores.length};}
    return out;
}
