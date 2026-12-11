// Synthetic preview only; never clear or reseed a populated database.
import {ensurePreviewRoster,expandPreviewCwlRoster} from './preview-roster.js';
import {leagueAssets} from '../public/js/league-assets.js';
import statements from './preview-fixtures.json' with { type: 'json' };

export function isDemoPreview(env) {
    return env.PREVIEW_DEMO === '1' && env.CLAN_TAG === '#2PYQ8LUV0';
}

export const isSnapshotPreview=env=>isDemoPreview(env)&&env.PREVIEW_SNAPSHOT==="1";
export const previewClanTag=env=>isSnapshotPreview(env)?"#280RQCV22":env.CLAN_TAG;

const DAY=86400000;
const coc=ms=>new Date(ms).toISOString().replace(/[-:]/g,'');
const iso=ms=>new Date(ms).toISOString();

// Reuse a recorded synthetic round robin, retaining its original history.
// Keep the demo on day three even when revisited on a subsequent day.
export async function ensurePreviewCwl(db, now=Date.now()) {
    const season=iso(now).slice(0,7);
    const existing=await db.prepare('SELECT data FROM cwl_groups WHERE season=?').bind(season).first();
    if(existing){
        const group=JSON.parse(existing.data);
        if(!group.previewScenario || (group.previewUntil>now && group.schedule?.length===28))return;
    }
    const source=(await db.prepare("SELECT season,data FROM cwl_groups WHERE state='ended' ORDER BY season DESC LIMIT 1").first());
    if(!source)return;
    const group=JSON.parse(source.data);
    const {results}=await db.prepare("SELECT id,ours,round,data FROM wars WHERE kind='cwl' AND season=? ORDER BY round,id").bind(source.season).all();
    const prior=existing?JSON.parse(existing.data):null;
    const start3=prior?.previewUntil>now?prior.previewUntil-DAY:now-8*3600000;
    const batch=[],schedule=[];
    const rounds=Array.from({length:7},()=>({warTags:[]}));
    const roster=new Map(group.clans.map(c=>[c.tag,new Map()]));
    for(const row of results){
        const round=row.round;
        const w=JSON.parse(row.data);
        for(const side of [w.clan,w.opponent])for(const m of side.members||[])roster.get(side.tag)?.set(m.tag,{tag:m.tag,name:m.name,townHallLevel:m.townhallLevel??m.townHallLevel});
        schedule.push({round,clanTag:w.clan.tag,opponentTag:w.opponent.tag});
        if(round>4)continue;
        const start=start3+(round-3)*DAY, end=start+DAY;
        const state=round<3?'warEnded':round===3?'inWar':'preparation';
        const id='cwl_demo_'+season.replace('-','')+'_'+row.id.slice(4);
        rounds[round-1].warTags.push('#'+id.slice(4));
        // Recompute coherent scores from the retained attack prefix.
        if(round>=3){
            const sides=[w.clan,w.opponent];
            for(const s of sides)for(const m of s.members||[]){
                m.attacks=(m.attacks||[]).filter(a=>round===3&&a.order<=12);
                delete m.bestOpponentAttack;
                m.opponentAttacks=0;
            }
            for(let i=0;i<2;i++){
                const s=sides[i],other=sides[1-i];
                if(!Array.isArray(s.members)){
                    // Historical opponent-only rows are aggregate-only.
                    const share=round===3?0.4:0;
                    s.attacks=Math.floor(s.attacks*share);
                    s.stars=Math.min(3*s.attacks,Math.floor(s.stars*share));
                    s.destructionPercentage=Math.round(s.destructionPercentage*share*100)/100;
                    continue;
                }
                const best=new Map();
                const attacks=(s.members||[]).flatMap(m=>m.attacks||[]);
                for(const a of attacks){
                    const target=other.members?.find(m=>m.tag===a.defenderTag);
                    if(target)target.opponentAttacks++;
                    const old=best.get(a.defenderTag);
                    if(!old||a.stars>old.stars||a.stars===old.stars&&a.destructionPercentage>old.destructionPercentage)best.set(a.defenderTag,a);
                }
                for(const m of other.members||[])if(best.has(m.tag))m.bestOpponentAttack=best.get(m.tag);
                s.attacks=attacks.length;
                s.stars=[...best.values()].reduce((n,a)=>n+a.stars,0);
                s.destructionPercentage=Math.round([...best.values()].reduce((n,a)=>n+a.destructionPercentage,0)/w.teamSize*100)/100;
            }
            w.timeline=[];
        }
        Object.assign(w,{state,startTime:coc(start),warStartTime:coc(start),preparationStartTime:coc(start-DAY),endTime:coc(end)});
        batch.push(db.prepare("INSERT INTO wars(id,kind,ours,season,round,state,start_time,end_time,data,updated_at) VALUES (?,'cwl',?,?,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET state=excluded.state,start_time=excluded.start_time,end_time=excluded.end_time,data=excluded.data,updated_at=excluded.updated_at").bind(id,row.ours,season,round,state,w.startTime,w.endTime,JSON.stringify(w),iso(now)));
    }
    if(!batch.length)return;
    for(const r of rounds)if(!r.warTags.length)r.warTags=['#0','#0','#0','#0'];
    // Add stable synthetic reserves to each rival's registered roster.
    const demoNames=['Falcon','Raven','Ember','Atlas','Quartz'];
    const alphabet='0289PYLQGRJCUV';
    const clans=group.clans.map((c,i)=>{
        const members=[...(roster.get(c.tag)?.values()||[])];
        if(c.tag!=='#2PYQ8LUV0')for(let j=0;j<demoNames.length;j++){
            const tag='#VVVVVV'+alphabet[i]+alphabet[j];
            if(!members.some(m=>m.tag===tag))members.push({tag,name:demoNames[j]+' '+i,townHallLevel:14+(i+j)%5});
        }
        return {...c,members};
    });
    const scenario={...group,warLeague:prior?.warLeague||JSON.parse((await db.prepare('SELECT data FROM clan_daily ORDER BY date DESC LIMIT 1').first()).data).warLeague,clans,schedule,season,state:'inWar',rounds,previewScenario:true,previewUntil:start3+DAY};
    batch.push(db.prepare("INSERT INTO cwl_groups(season,state,data,updated_at) VALUES (?,'inWar',?,?) ON CONFLICT(season) DO UPDATE SET state=excluded.state,data=excluded.data,updated_at=excluded.updated_at").bind(season,JSON.stringify(scenario),iso(now)));
    batch.push(db.prepare("INSERT INTO meta(key,value) VALUES (?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value").bind("data_version",JSON.stringify("demo-cwl-"+now)));
    await db.batch(batch);
}

// A stable, independently saved preview war; changing scenarios never deletes
// the previous CWL or its saved plans.
export const previewScenario=env=>isSnapshotPreview(env)?(env.PREVIEW_SCENARIO==='cwl'?'snapshot-cwl':null):isDemoPreview(env)?(env.PREVIEW_SCENARIO==='cwl'?'cwl':'regular'):null;
export async function ensurePreviewRegularWar(db,now=Date.now()){
    const id='war_demo_preparation';
    const existing=await db.prepare('SELECT data FROM wars WHERE id=?').bind(id).first();
    let w=existing&&JSON.parse(existing.data);
    if(w&&w.previewUntil>now)return;
    if(!w){
        const source=await db.prepare("SELECT data FROM wars WHERE kind='regular' AND ours=1 AND state='warEnded' ORDER BY start_time DESC LIMIT 1").first();
        if(!source)return;
        w=JSON.parse(source.data);
        const {results}=await db.prepare("SELECT tag,name,town_hall FROM member_daily WHERE date=(SELECT MAX(date) FROM member_daily) ORDER BY town_hall DESC,tag").all();
        if(results.length<w.teamSize||w.opponent.members?.length!==w.teamSize)return;
        w.clan.members=results.slice(0,w.teamSize).map((m,i)=>({tag:m.tag,name:m.name,townhallLevel:m.town_hall,mapPosition:i+1}));
        for(const side of [w.clan,w.opponent]){
            side.attacks=0;side.stars=0;side.destructionPercentage=0;
            for(const m of side.members){delete m.attacks;delete m.bestOpponentAttack;m.opponentAttacks=0;}
        }
        w.timeline=[];
        delete w.id;delete w.filename;delete w.season;delete w.round;
    }
    const start=now+16*3600000,end=start+DAY;
    Object.assign(w,{state:'preparation',attacksPerMember:2,preparationStartTime:coc(start-DAY),startTime:coc(start),endTime:coc(end),previewUntil:start});
    await db.batch([
        db.prepare("INSERT INTO wars(id,kind,ours,season,round,state,start_time,end_time,data,updated_at) VALUES (?,'regular',1,NULL,NULL,'preparation',?,?,?,?) ON CONFLICT(id) DO UPDATE SET start_time=excluded.start_time,end_time=excluded.end_time,state=excluded.state,data=excluded.data,updated_at=excluded.updated_at").bind(id,w.startTime,w.endTime,JSON.stringify(w),iso(now)),
        db.prepare("INSERT OR REPLACE INTO meta(key,value) VALUES ('data_version',?)").bind(JSON.stringify('demo-regular-'+now))
    ]);
}

// Assign stable fictional tiers per player in the isolated demo history.
async function ensurePreviewLeagues(db) {
    if (await db.prepare("SELECT value FROM meta WHERE key='preview_rank_tiers_v1'").first()) return;
    const {results} = await db.prepare('SELECT tag, MAX(town_hall) AS th FROM member_daily GROUP BY tag').all();
    const updates = results.map(({tag, th}) => {
        const variation = [...tag].reduce((sum, char) => sum + char.charCodeAt(0), 0) % 9;
        const id = 105000000 + Math.max(1, Math.min(36, (th - 8) * 2 + variation));
        const {name, icon} = leagueAssets.get(id);
        const tier = JSON.stringify({id, name, iconUrls: {small: icon}});
        return db.prepare("UPDATE member_daily SET data=json_set(data,'$.leagueTier',json(?),'$.league',json(?)) WHERE tag=?").bind(tier, tier, tag);
    });
    updates.push(db.prepare("DELETE FROM meta WHERE key IN ('history_base','history_json')"));
    updates.push(db.prepare("INSERT OR REPLACE INTO meta(key,value) VALUES ('preview_rank_tiers_v1','true'),('data_version',?)").bind(JSON.stringify('demo-ranks-' + Date.now())));
    await db.batch(updates);
}

const initialized=new WeakMap();
export async function ensurePreviewDemo(env) {
    if (!isDemoPreview(env)||isSnapshotPreview(env)) return;
    const scenario=previewScenario(env);
    const existingState=initialized.get(env.DB);
    if (!existingState || existingState.scenario!==scenario || Date.now()>=existingState.checkedUntil) {
        const ready = (async () => {
            const db = env.DB;
            const existing = await db.prepare("SELECT 1 FROM clan_daily LIMIT 1").first();
            if (!existing) await db.batch(statements.map(sql => db.prepare(sql)));
            // Explicit fictional historical league for the synthetic October season.
            await db.prepare("UPDATE cwl_groups SET data=json_set(data,'$.warLeague',json(?)) WHERE season='2026-10' AND json_extract(data,'$.warLeague.name') IS NULL").bind(JSON.stringify({name:'Champion League II'})).run();
            if(scenario==='cwl')await ensurePreviewCwl(db);
            await ensurePreviewRoster(db);
            await ensurePreviewLeagues(db);
            if(scenario==='cwl')await expandPreviewCwlRoster(db);
            else await ensurePreviewRegularWar(db);
        })().catch(error => { initialized.delete(env.DB); throw error; });
        initialized.set(env.DB,{ready,scenario,checkedUntil:Date.now()+60000});
    }
    await initialized.get(env.DB).ready;
}
