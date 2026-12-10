/** Public third-party archive, separate from official war snapshots.
 * No Supercell credentials are sent to ClashKing. No calls in demo previews.
 */
import { combatStatistics } from '../public/js/combat-statistics.js';
import { normalizeTag } from './coc.js';
import { isDemoPreview } from './preview.js';
import { offenseScore, demoPlayer } from './offense.js';

const ROOT='https://api.clashk.ing/v2/player/';
const TTL=7*86400_000, RETRY=60*60_000, LIMIT=500, PAGES=8;
export const WAR_SOURCE='war-stats-v2';
const transportVersion=3;
const archiveFetch=(url,init)=>globalThis.fetch(url.toString(),init);
const date = v => {
    if(typeof v!=='string')return null;
    const iso=v.replace(/^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})/,'$1-$2-$3T$4:$5:$6');
    const t=Date.parse(iso);
    return Number.isFinite(t)?new Date(t).toISOString():null;
};
const string = v => typeof v==='string'?v.slice(0,100):null;
const number = (v,min,max) => typeof v==='number'&&Number.isFinite(v)&&v>=min&&v<=max?v:null;
export function archiveAttack(a,tag) {
    const end=date(a.warEndTime), clan=normalizeTag(a.attackingClanTag), enemy=normalizeTag(a.defendingClanTag);
    const kind=String(a.warType||'').toLowerCase();
    const stars=number(a.stars,0,3), destruction=number(a.destructionPercentage,0,100);
    if(!tag||normalizeTag(a.attackerTag)!==tag||!end||!clan||!enemy||!['random','regular','cwl'].includes(kind)||stars===null||!Number.isInteger(stars)||destruction===null||stars===3&&destruction!==100)return null;
    return {date:end,warId:string(String(a.war_id??'')),clan,enemy,kind:kind==='cwl'?'CWL':'CW',attacker:string(a.attackerName),defender:normalizeTag(a.defenderTag),name:string(a.defenderName),th:number(a.attackerTownhall,1,100),target:number(a.defenderTownhall,1,100),stars,destruction,order:number(a.attackOrder,1,1000),duration:number(a.duration,0,300),size:number(a.warSize,1,100),position:number(a.attackerMapPosition,1,100),targetPosition:number(a.defenderMapPosition,1,100)};
}
export function archiveChange(a) {
    const day=date(a.time), type=String(a.type||'').toLowerCase();
    const category=/equipment/.test(type)?'equipment':/pet/.test(type)?'pets':/hero/.test(type)?'heroes':/spell/.test(type)?'spells':/troop|siege/.test(type)?'troops':/town.?hall/.test(type)?'th':null;
    const item=string(a.item?.name);
    if(!day||!category||/builder/.test(type)|| (category==='pets'&&['lassi','mightyyak','poisonlizard'].includes((item||'').toLowerCase().replace(/[^a-z0-9]/g,''))))return null;
    const previous=number(a.previous,0,1000),current=number(a.current,0,1000);
    if(current===null||previous!==null&&current<=previous)return null;
    return {date:day,category,item,th:number(a.townhall_level,1,100),previous,current};
}
async function request(tag,path,params={},fetcher=archiveFetch) {
    const u=new URL(ROOT+encodeURIComponent(tag)+'/'+path);
    for(const [k,v] of Object.entries(params))u.searchParams.set(k,String(v));
    // Use the runtime-portable AbortController, not AbortSignal.timeout().
    const controller=new AbortController(), timer=setTimeout(()=>controller.abort(),15000);
    try {
        const r=await fetcher(u,{headers:{Accept:'application/json','User-Agent':'King-of-War-Manager/1.0'},redirect:'manual',signal:controller.signal});
        if(!r.ok)throw Error('Archive HTTP '+r.status);
        const body=await r.json();
        if(!Array.isArray(body?.items))throw Error('Unexpected archive response');
        return body.items;
    }finally{clearTimeout(timer);}
}
/** Time cursor overlaps the boundary; dedup and explicit coverage flags. */
export async function archivePages(tag,path,timeField,transform,fetcher=archiveFetch) {
    let before=null, truncated=false, verified=false, failed=false;
    const rows=new Map();
    for(let i=0;i<PAGES;i++){
        let items;
        try {items=await request(tag,path,{limit:LIMIT,...(before?{'time[before]':before}:{})},fetcher);}
        catch(e){if(!verified)throw e;failed=true;truncated=true;break;}
        verified=true;
        if(!items.length)break;
        const dates=items.map(x=>date(x[timeField])).filter(Boolean).sort();
        for(const x of items){
            const r=transform(x,tag);
            if(r)rows.set(r.warId&&r.order?JSON.stringify([r.warId,r.order,r.clan]):JSON.stringify(r),r);
        }
        // Even when the provider uses a smaller page size, continue until empty.
        const earliest=dates[0];
        if(!earliest){truncated=true;break;}
        const next=new Date(Date.parse(earliest)+1).toISOString();
        if(before&&next>=before){
            // A page consisting entirely of the overlap cannot prove further coverage.
            if(items.length>=LIMIT)truncated=true;
            else {
                const earlier=new Date(Date.parse(earliest)-1).toISOString();
                if(earlier>=before) {truncated=true;break;}
                before=earlier;
                if(i===PAGES-1)truncated=true;
                continue;
            }
            break;
        }
        before=next;
        if(i===PAGES-1)truncated=true;
    }
    return {items:[...rows.values()].sort((a,b)=>b.date.localeCompare(a.date)),truncated,failed};
}
async function cache(db,tag,source,loader) {
    const row=await db.prepare('SELECT data,fetched_at FROM player_archive WHERE tag=? AND source=?').bind(tag,source).first();
    const old=row?JSON.parse(row.data):null;
    if(old&&(!(old.unavailable||old.failed)||old.transportVersion===transportVersion)&&Date.now()-Date.parse(row.fetched_at)<(old.unavailable||old.failed?RETRY:TTL))return {...old,fetchedAt:row.fetched_at};
    const at=new Date().toISOString();
    let data;
    try {
        data=await loader();
        if(old?.items?.length){
            const items=new Map([...old.items,...data.items].map(x=>[source===WAR_SOURCE?warKey(x):JSON.stringify(x),x]));
            data={...data,items:[...items.values()].sort((a,b)=>(b.date||'').localeCompare(a.date||'')).slice(0,source===WAR_SOURCE?1000:LIMIT*PAGES),...(data.failed?{stale:true}:{})};
        }
    } catch(e) {
        const reason=e?.message?.match(/^Archive HTTP \d{3}$/)?.[0]|| (e?.name==='AbortError'?'Archive timeout':e?.message==='Unexpected archive response'?'Unexpected archive response':'Archive connection failed: '+String(e?.message||e?.name||'unknown').replace(/https?:\/\/[^\s]+/g,'[URL]').slice(0,120));
        console.error('ClashKing archive',source,reason,e?.name||'');
        data=old?{...old,stale:true,failed:true,reason}:{items:[],unavailable:true,reason};
    }
    data.transportVersion=transportVersion;
    // Keep individual D1 values bounded even for very active players.
    if(source===WAR_SOURCE&&data.items.length>1000)data={...data,items:data.items.slice(0,1000),truncated:true};
    // A D1 row is limited to 2 MB; track bounded pages and keep compact records.
    while(JSON.stringify(data).length>1450000&&data.items.length){data={...data,items:data.items.slice(0,Math.floor(data.items.length*.8)),truncated:true};}
    await db.prepare('INSERT OR REPLACE INTO player_archive (tag,source,data,fetched_at) VALUES (?,?,?,?)').bind(tag,source,JSON.stringify(data),at).run();
    return {...data,fetchedAt:at};
}

// A player's recorded participation (even with zero attacks) is a
// different fact from an attack. Never construct full clan wars out of it.
const warKey=w=>[w.tag,w.date,w.clan,w.enemy].join('|');
export function archiveWar(w,tag) {
    const day=date(w.endTime),clan=normalizeTag(w.clan?.tag),enemy=normalizeTag(w.opponent?.tag);
    const kind=String(w.type||'').toLowerCase(),player=w.player;
    if(!day||!clan||!enemy||normalizeTag(player?.tag)!==tag||!['random','regular','cwl'].includes(kind))return null;
    const playerTh=player.townhallLevel??player.townHallLevel;
    const dto=(a,defense=false)=>{
        const attacker=defense?a.player:player, defender=defense?player:a.player;
        return archiveAttack({warEndTime:day,warType:kind,warSize:w.teamSize,attackingClanTag:defense?enemy:clan,defendingClanTag:defense?clan:enemy,
            attackerTag:attacker?.tag,attackerName:attacker?.name,attackerTownhall:attacker?.townhallLevel??attacker?.townHallLevel,
            defenderTag:defender?.tag,defenderName:defender?.name,defenderTownhall:defender?.townhallLevel??defender?.townHallLevel,
            stars:a.stars,destructionPercentage:a.destructionPercentage,attackOrder:a.order,duration:a.duration,
            attackerMapPosition:attacker?.mapPosition,defenderMapPosition:defender?.mapPosition},normalizeTag(attacker?.tag));
    };
    const attacks=(Array.isArray(w.attacks)?w.attacks:[]).map(a=>dto(a)).filter(Boolean);
    const defenses=(Array.isArray(w.defenses)?w.defenses:[]).map(a=>dto(a,true)).filter(Boolean);
    const apm=number(w.attacksPerMember,1,2)??(kind==='cwl'?1:2);
    const used=Array.isArray(w.attacks)?w.attacks.length:null;
    return {tag,date:day,clan,enemy,clanName:string(w.clan.name),enemyName:string(w.opponent.name),
        kind:kind==='cwl'?'CWL':'CW',th:number(playerTh,1,100),used,available:used===null?null:apm,
        usageAvailable:used===null?null:((w.clan.stars===w.teamSize*3)?Math.max(used,1):apm),
        attacks,defenses};
}
export function localAppearances(wars,tag){
    const rows=[];
    for(const w of wars){
        if(w.state!=='warEnded'||w.finalizedFromWarLog)continue;
        for(const [side,other] of [[w.clan,w.opponent],[w.opponent,w.clan]]){
            const m=side?.members?.find(x=>x.tag===tag);
            if(!m||!other?.members)continue;
            const attacks=(m.attacks||[]).map(a=>({...a,player:other.members.find(x=>x.tag===a.defenderTag)}));
            const defenses=other.members.flatMap(x=>(x.attacks||[]).filter(a=>a.defenderTag===tag).map(a=>({...a,player:x})));
            const full=[side,other].every(s=>s.members?.length===w.teamSize&&s.members.reduce((n,x)=>n+(x.attacks||[]).length,0)===s.attacks);
            const row=archiveWar({endTime:w.endTime,type:w.kind,teamSize:w.teamSize,attacksPerMember:w.attacksPerMember,
                clan:side,opponent:other,player:m,attacks,defenses},tag);
            if(row){if(!full){row.available=null;row.used=null;row.usageAvailable=null;}rows.push(row);}
        }
    }
    return rows;
}
export function mergeAppearances(...groups){
    const rows=new Map();
    for(const row of groups.flat()){
        const k=warKey(row),old=rows.get(k);
        if(!old){rows.set(k,row);continue;}
        // Preserve recorded attacks missing from either source, while preferring
        // the latest local snapshot for overlapping details.
        const merge=(a,b)=>{
            const out=[...(a||[])];
            for(const x of b||[]){
                const i=out.findIndex(y=>x.order!=null&&y.order!=null?x.order===y.order:
                    x.defender===y.defender&&x.stars===y.stars&&x.destruction===y.destruction);
                if(i<0)out.push(x);
                else out[i]={...out[i],...Object.fromEntries(Object.entries(x).filter(([,v])=>v!=null))};
            }
            return out;
        };
        rows.set(k,{...old,...row,used:row.used??old.used,available:row.available??old.available,usageAvailable:row.usageAvailable??old.usageAvailable,
            attacks:merge(old.attacks,row.attacks),defenses:merge(old.defenses,row.defenses)});
    }
    return [...rows.values()].sort((a,b)=>b.date.localeCompare(a.date));
}
export async function refreshPlayerWars(db,tag,fetcher=archiveFetch){
    return cache(db,tag,WAR_SOURCE,()=>archivePages(tag,'war/stats','endTime',archiveWar,fetcher));
}
export async function currentRosterTags(db){
    return (await db.prepare('SELECT tag FROM member_daily WHERE date=(SELECT MAX(date) FROM member_daily) ORDER BY tag').all()).results.map(r=>r.tag);
}
// Bounded batches each cron: current members first, failed imports retried
// later, successful archives retained and refreshed weekly. No extra DB.
export async function refreshRosterArchive(env,at=new Date()){
    if(isDemoPreview(env))return 0;
    const db=env.DB;
    const tags=await currentRosterTags(db);
    const rows=(await db.prepare("SELECT tag,fetched_at,json_extract(data,'$.unavailable') AS unavailable,json_extract(data,'$.failed') AS failed,json_extract(data,'$.transportVersion') AS transportVersion FROM player_archive WHERE source=?").bind(WAR_SOURCE).all()).results;
    const byTag=new Map(rows.map(r=>[r.tag,r]));
    const due=tags.filter(tag=>{
        const row=byTag.get(tag);
        if(!row||((row.unavailable||row.failed)&&row.transportVersion!==transportVersion))return true;
        return +at-Date.parse(row.fetched_at)>=(row.unavailable||row.failed?RETRY:TTL);
    }).sort((a,b)=>(byTag.get(a)?.fetched_at||'').localeCompare(byTag.get(b)?.fetched_at||'')).slice(0,3);
    await Promise.all(due.map(tag=>refreshPlayerWars(db,tag)));
    return due.length;
}
// Compact evidence shared by prediction and planning. Never fetch externally here.
export function compactCombatEvidence(rows,now=Date.now()){
    const cutoff=new Date(now-730*86400_000).toISOString();
    return rows.filter(w=>w.date>=cutoff&&Date.parse(w.date)<=now).slice(0,150).map(w=>({
        tag:w.tag,date:w.date,clan:w.clan,enemy:w.enemy,kind:w.kind,used:w.used,available:w.usageAvailable??w.available,
        attacks:w.attacks.map(a=>({th:a.th,target:a.target,stars:a.stars,destruction:a.destruction,order:a.order,defender:a.defender}))
    }));
}
export async function archiveEvidence(env){
    const db=env.DB;
    const rows=(await db.prepare('SELECT a.tag,a.data FROM player_archive a JOIN member_daily m ON m.tag=a.tag AND m.date=(SELECT MAX(date) FROM member_daily) WHERE a.source=?').bind(WAR_SOURCE).all()).results;
    const known=new Set(rows.map(r=>r.tag));
    const active=(await db.prepare("SELECT data FROM wars WHERE ours=1 AND state IN ('preparation','inWar') ORDER BY start_time DESC LIMIT 10").all()).results;
    const opponents=new Set();
    for(const row of active){
        const w=JSON.parse(row.data);
        if(Date.parse(String(w.endTime).replace(/^(\\d{4})(\\d{2})(\\d{2})T(\\d{2})(\\d{2})(\\d{2})/,'$1-$2-$3T$4:$5:$6'))<=Date.now())continue;
        const side=w.clan?.tag===env.CLAN_TAG?w.opponent:w.opponent?.tag===env.CLAN_TAG?w.clan:null;
        for(const m of side?.members||[])if(m.tag&&!known.has(m.tag))opponents.add(m.tag);
    }
    const tags=[...opponents].slice(0,100);
    for(let i=0;i<tags.length;i+=40){
        const batch=tags.slice(i,i+40);
        rows.push(...(await db.prepare('SELECT tag,data FROM player_archive WHERE source=? AND tag IN ('+batch.map(()=>'?').join(',')+')').bind(WAR_SOURCE,...batch).all()).results);
    }
    return rows.flatMap(r=>compactCombatEvidence((JSON.parse(r.data).items||[]).filter(w=>w.tag===r.tag)));
}
// Personal dashboard reads persisted evidence by player tag, independently of
// the current roster snapshot, first sign-in and third-party availability.
// Shared persisted combat evidence. Legacy attack-only rows supplement rather
// than replace confirmed appearances; they never establish participation.
export function combineCombatEvidence(tag,external=[],local=[],legacy=[]){
    const appearances=mergeAppearances(external.filter(w=>w.tag===tag),local.filter(w=>w.tag===tag));
    const byWar=new Map(appearances.map(w=>[warKey(w),w]));
    for(const a of legacy){
        if(!a.date||!a.clan||!a.enemy||!['CW','CWL'].includes(a.kind)||!Number.isInteger(a.stars)||a.stars<0||a.stars>3||!Number.isFinite(a.destruction)||a.destruction<0||a.destruction>100||(a.stars===3&&a.destruction!==100))continue;
        const row={tag,date:a.date,clan:a.clan,enemy:a.enemy,kind:a.kind,attacks:[],defenses:[]};
        const k=warKey(row),w=byWar.get(k)||row;
        if(!w.attacks.some(x=>x.order!=null&&a.order!=null?x.order===a.order:x.defender===a.defender&&x.stars===a.stars&&x.destruction===a.destruction)){
            byWar.set(k,{...w,attacks:[...w.attacks,a]});
        }
    }
    return [...byWar.values()].sort((a,b)=>b.date.localeCompare(a.date));
}
async function storedCombatRows(db,tag){
    const rows=(await db.prepare("SELECT source,data FROM player_archive WHERE tag=? AND source IN (?, 'attacks')").bind(tag,WAR_SOURCE).all()).results;
    return {external:JSON.parse(rows.find(r=>r.source===WAR_SOURCE)?.data||'{"items":[]}').items||[],
        legacy:JSON.parse(rows.find(r=>r.source==='attacks')?.data||'{"items":[]}').items||[]};
}
async function storedLocalCombat(db,tag){
    return localAppearances((await db.prepare("SELECT kind,data FROM wars WHERE state='warEnded' ORDER BY end_time DESC").all()).results.map(r=>({...JSON.parse(r.data),kind:r.kind})),tag);
}
export async function personalCombatEvidence(db,tag){
    const {external,legacy}=await storedCombatRows(db,tag);
    return combineCombatEvidence(tag,external,await storedLocalCombat(db,tag),legacy);
}
// Lightweight scouting: reuse the existing seven-day archive cache, without
// loading profile snapshots, clan changes or CWL season history.
export function scoutingPerformance(rows,tag,now=Date.now()){
    const cutoff=now-90*86400_000;
    const stats=combatStatistics(mergeAppearances(rows).filter(w=>w.tag===tag&&Date.parse(w.date)>cutoff&&Date.parse(w.date)<=now));
    return stats.wars?stats:null;
}
// Small batches bound third-party subrequests on the Workers Free plan.
export async function opponentPerformanceBatch(env,tags){
    const db=env.DB;
    const wars=(await db.prepare("SELECT kind,data FROM wars WHERE state='warEnded' ORDER BY end_time DESC").all()).results.map(r=>({...JSON.parse(r.data),kind:r.kind}));
    const result={};
    for(const tag of tags){
        try{
            const stored=await storedCombatRows(db,tag);
            const external=isDemoPreview(env)?{items:stored.external}:await refreshPlayerWars(db,tag);
            const evidence=combineCombatEvidence(tag,external.items||stored.external,localAppearances(wars,tag),stored.legacy);
            result[tag]={stats:scoutingPerformance(evidence,tag),evidence:compactCombatEvidence(evidence),unavailable:!!(external.unavailable||external.failed),stale:!!external.stale};
        }catch{
            result[tag]={unavailable:true};
        }
    }
    return result;
}
export async function opponentPerformance(env,tag){
    return (await opponentPerformanceBatch(env,[tag]))[tag];
}
export async function playerHistory(env,tag) {
    const db=env.DB;
    const snapshots=(await db.prepare('SELECT data,fetched_at FROM offense_history WHERE tag=? ORDER BY date DESC').bind(tag).all()).results.map(r=>({...JSON.parse(r.data),date:r.fetched_at}));
    const latest=await db.prepare('SELECT data,fetched_at FROM offense_profiles WHERE tag=?').bind(tag).first();
    if(latest&&!snapshots.some(s=>s.date.slice(0,10)===latest.fetched_at.slice(0,10))) {
        const score=offenseScore(JSON.parse(latest.data));
        if(score)snapshots.push({...score,date:latest.fetched_at});
    }
    snapshots.sort((a,b)=>b.date.localeCompare(a.date));
    const local=await storedLocalCombat(db,tag);
    const demo=isDemoPreview(env);
    const [external,changes,legacy,cwl]=demo?[JSON.parse((await db.prepare('SELECT data FROM player_archive WHERE tag=? AND source=?').bind(tag,WAR_SOURCE).first())?.data||'{"items":[]}'),{items:[]},null,{items:[]}]:await Promise.all([
        refreshPlayerWars(db,tag),
        cache(db,tag,'changes',()=>archivePages(tag,'history/changes','time',archiveChange)),
        db.prepare("SELECT data FROM player_archive WHERE tag=? AND source='attacks'").bind(tag).first(),
        cache(db,tag,'cwl-seasons-v2',async()=>({items:(await request(tag,'cwl/history',{limit:100})).flatMap(w=>{
            const day=date(w.season),clan=normalizeTag(w.clan?.tag);
            if(!day||!clan)return [];
            const a=Array.isArray(w.attacks)?w.attacks:null;
            return [{date:day,clan,name:string(w.clan.name),th:number(w.townHallLevel,1,100),attacks:a?.length??null,
                stars:a&&a.every(x=>Number.isInteger(x.stars)&&x.stars>=0&&x.stars<=3)?a.reduce((n,x)=>n+x.stars,0):null,
                missed:number(w.missedAttacks,0,7)}];
        })}))
    ]);
    if(demo){
        const latestTh=(await db.prepare('SELECT town_hall FROM member_daily WHERE tag=? ORDER BY date DESC LIMIT 1').bind(tag).first())?.town_hall||local[0]?.th;
        if(latestTh&&!snapshots.length){const score=offenseScore(demoPlayer(tag,latestTh));if(score)snapshots.push({...score,date:new Date().toISOString()});}
    }
    const appearances=combineCombatEvidence(tag,external.items||[],local,legacy?JSON.parse(legacy.data).items||[]:[]);
    const names=new Map(appearances.flatMap(w=>[[w.clan,w.clanName||w.clan],[w.enemy,w.enemyName||w.enemy]]));
    const attacks=appearances.flatMap(w=>w.attacks);
    attacks.sort((a,b)=>b.date.localeCompare(a.date));
    const defenses=appearances.flatMap(w=>w.defenses);
    return {demo,snapshots,attacks:{...external,items:attacks,externalCount:(external.items||[]).reduce((n,w)=>n+w.attacks.length,0)},
        appearances,defenses,changes,cwl,clans:groupClans(attacks,names,appearances)};
}
function groupClans(items,clanNames,appearances=[]){
    const clans=new Map();
    // Only clans for which the archive has evidence of actual war attacks;
    // no inference of exact join/leave dates or historical privacy setting.
    for(const a of items){
        const c=clans.get(a.clan)||{tag:a.clan,name:clanNames.get(a.clan)||a.clan,first:a.date,last:a.date,n:0,stars:0};
        c.n++;c.stars+=a.stars;if(a.date<c.first)c.first=a.date;if(a.date>c.last)c.last=a.date;clans.set(a.clan,c);
    }
    for(const w of appearances){
        const c=clans.get(w.clan)||{tag:w.clan,name:w.clanName||w.clan,first:w.date,last:w.date,n:0,stars:0};
        c.nWars=(c.nWars||0)+1;
        if(w.date<c.first)c.first=w.date;if(w.date>c.last)c.last=w.date;
        clans.set(w.clan,c);
    }
    return [...clans.values()].sort((a,b)=>b.last.localeCompare(a.last));
}
