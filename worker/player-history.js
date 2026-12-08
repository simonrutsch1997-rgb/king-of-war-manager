/** Public third-party archive, independent of the official API and prediction.
 * No Supercell credentials are sent to ClashKing. No calls in demo previews.
 */
import { normalizeTag } from './coc.js';
import { isDemoPreview } from './preview.js';
import { offenseScore, demoPlayer } from './offense.js';

const ROOT='https://api.clashk.ing/v2/player/';
const TTL=12*3600_000, RETRY=30*60_000, LIMIT=500, PAGES=8;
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
    if(normalizeTag(a.attackerTag)!==tag||!end||!clan||!enemy||!['random','regular','cwl'].includes(kind)||stars===null||!Number.isInteger(stars)||destruction===null||stars===3&&destruction!==100)return null;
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
async function request(tag,path,params={},fetcher=fetch) {
    const u=new URL(ROOT+encodeURIComponent(tag)+'/'+path);
    for(const [k,v] of Object.entries(params))u.searchParams.set(k,String(v));
    const r=await fetcher(u,{headers:{Accept:'application/json'},redirect:'error',signal:AbortSignal.timeout(6000)});
    if(!r.ok)throw Error('Archive HTTP '+r.status);
    const body=await r.json();
    if(!Array.isArray(body?.items))throw Error('Unexpected archive response');
    return body.items;
}
/** Time cursor overlaps the boundary; dedup and explicit coverage flags. */
export async function archivePages(tag,path,timeField,transform,fetcher=fetch) {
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
                const earlier=earliest;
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
    if(old&&Date.now()-Date.parse(row.fetched_at)<(old.unavailable||old.failed?RETRY:TTL))return {...old,fetchedAt:row.fetched_at};
    const at=new Date().toISOString();
    let data;
    try {
        data=await loader();
        if(data.failed&&old?.items?.length){
            const items=new Map([...old.items,...data.items].map(x=>[JSON.stringify(x),x]));
            data={...data,items:[...items.values()].sort((a,b)=>(b.date||'').localeCompare(a.date||'')).slice(0,LIMIT*PAGES),stale:true};
        }
    } catch { data=old?{...old,stale:true,failed:true}:{items:[],unavailable:true}; }
    // A D1 row is limited to 2 MB; track bounded pages and keep compact records.
    await db.prepare('INSERT OR REPLACE INTO player_archive (tag,source,data,fetched_at) VALUES (?,?,?,?)').bind(tag,source,JSON.stringify(data),at).run();
    return {...data,fetchedAt:at};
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
    if(isDemoPreview(env)){
        const rows=(await db.prepare("SELECT data FROM wars WHERE state='warEnded' ORDER BY end_time DESC").all()).results;
        const items=[], names=new Map();
        for(const row of rows){
            const w=JSON.parse(row.data);
            if(w.finalizedFromWarLog)continue;
            for(const [side,other] of [[w.clan,w.opponent],[w.opponent,w.clan]]){
                const m=side?.members?.find(m=>m.tag===tag);
                if(!m||!other)continue;
                names.set(side.tag,side.name);
                for(const a of m.attacks||[]){
                    const d=other.members?.find(m=>m.tag===a.defenderTag);
                    const attack=archiveAttack({war_id:w.id,warEndTime:w.endTime,warType:w.kind,attackingClanTag:side.tag,defendingClanTag:other.tag,attackerTag:tag,attackerName:m.name,defenderTag:a.defenderTag,defenderName:d?.name,attackerTownhall:m.townhallLevel,defenderTownhall:d?.townhallLevel,stars:a.stars,destructionPercentage:a.destructionPercentage,attackOrder:a.order,duration:a.duration,warSize:w.teamSize},tag);
                    if(attack)items.push(attack);
                }
            }
        }
        items.sort((a,b)=>b.date.localeCompare(a.date));
        const latestTh=(await db.prepare('SELECT town_hall FROM member_daily WHERE tag=? ORDER BY date DESC LIMIT 1').bind(tag).first())?.town_hall||items[0]?.th;
        if(latestTh&&!snapshots.length){const score=offenseScore(demoPlayer(tag,latestTh));if(score)snapshots.push({...score,date:new Date().toISOString()});}
        return {demo:true,snapshots,attacks:{items},changes:{items:[]},clans:groupClans(items,names)};
    }
    const [attacks,changes,names]=await Promise.all([
        cache(db,tag,'attacks',()=>archivePages(tag,'war/attacks','warEndTime',archiveAttack)),
        cache(db,tag,'changes',()=>archivePages(tag,'history/changes','time',archiveChange)),
        cache(db,tag,'clan-names',async()=>({items:(await request(tag,'join-leave/totals')).flatMap(x=>{
            const tag=normalizeTag(x.clan?.tag);return tag?[{tag,name:string(x.clan?.name)}]:[];
        })}))
    ]);
    return {snapshots,attacks,changes,clans:groupClans(attacks.items,new Map(names.items.map(x=>[x.tag,x.name])))};
}
function groupClans(items,clanNames){
    const clans=new Map();
    // Only clans for which the archive has evidence of actual war attacks;
    // no inference of exact join/leave dates or historical privacy setting.
    for(const a of items){
        const c=clans.get(a.clan)||{tag:a.clan,name:clanNames.get(a.clan)||a.clan,first:a.date,last:a.date,n:0,stars:0};
        c.n++;c.stars+=a.stars;if(a.date<c.first)c.first=a.date;if(a.date>c.last)c.last=a.date;clans.set(a.clan,c);
    }
    return [...clans.values()].sort((a,b)=>b.last.localeCompare(a.last));
}
