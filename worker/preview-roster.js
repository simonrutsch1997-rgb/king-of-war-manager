import {demoPlayer,historyStatement,profileStatement} from './offense.js';

const DAY=86400000;
export const WEAK_DEMO_TAG='#VVVVVVP9';
const iso=n=>new Date(n).toISOString();
const names=['Ashford','Drake','Orion','Vesper','Wren','Sable','Flint','Cobalt','Rowan II','Rusty Recruit'];
const alphabet='0289PYLQGRJCUV';
export async function ensurePreviewRoster(db,now=Date.now()){
    if(await db.prepare("SELECT value FROM meta WHERE key='preview_roster_v1'").first())return;
    const latest=await db.prepare("SELECT * FROM clan_daily ORDER BY date DESC LIMIT 1").first();
    if(!latest)return;
    const {results:current}=await db.prepare('SELECT tag,role,town_hall FROM member_daily WHERE date=?').bind(latest.date).all();
    if(current.length!==46)return;
    const {results:groups}=await db.prepare("SELECT data FROM cwl_groups WHERE state='inWar'").all();
    const protectedTags=new Set(groups.flatMap(g=>JSON.parse(g.data).clans?.find(c=>c.tag==='#2PYQ8LUV0')?.members?.map(m=>m.tag)||[]));
    const {results:wars}=await db.prepare("SELECT data FROM wars WHERE kind='cwl' AND ours=1 AND state IN ('inWar','preparation')").all();
    for(const w of wars)for(const m of JSON.parse(w.data).clan.members||[])protectedTags.add(m.tag);
    const removed=current.filter(m=>m.role==='member'&&!protectedTags.has(m.tag)).sort((a,b)=>a.town_hall-b.town_hall||a.tag.localeCompare(b.tag)).slice(0,6);
    if(removed.length!==6)return;
    const newMembers=names.map((name,i)=>({tag:i===9?WEAK_DEMO_TAG:'#VVVVVVQ'+alphabet[i],name,role:'member',townHallLevel:i===9?15:13+i%5,expLevel:i===9?44:180+13*i,trophies:i===9?820:3500+140*i,donations:i===9?0:80+20*i,donationsReceived:i===9?0:100+i*9}));
    const today=iso(now).slice(0,10),since=iso(now-9*DAY).slice(0,10);
    const {results:days}=await db.prepare('SELECT date,member_count FROM clan_daily WHERE date>=? ORDER BY date').bind(since).all();
    const batch=[];
    // Keep older snapshots and war participation intact. Amend only the recent
    // synthetic roster window so nine additions are established members.
    for(const d of days){
        const date=d.date;
        const {results:rows}=await db.prepare('SELECT tag FROM member_daily WHERE date=?').bind(date).all();
        const present=new Set(rows.map(r=>r.tag));
        const leaving=removed.filter(m=>present.has(m.tag));
        const additions=newMembers.slice(0,9);
        if(rows.length-leaving.length+additions.length>50)continue;
        batch.push(db.prepare('DELETE FROM member_daily WHERE date=? AND tag IN (?,?,?,?,?,?)').bind(date,...removed.map(m=>m.tag)));
        batch.push(db.prepare(`INSERT OR IGNORE INTO member_daily(date,tag,name,role,town_hall,exp_level,trophies,donations,donations_received,data) SELECT ?,json_extract(value,'$.tag'),json_extract(value,'$.name'),json_extract(value,'$.role'),json_extract(value,'$.townHallLevel'),json_extract(value,'$.expLevel'),json_extract(value,'$.trophies'),json_extract(value,'$.donations'),json_extract(value,'$.donationsReceived'),value FROM json_each(?)`).bind(date,JSON.stringify(additions)));
        const count=rows.length-leaving.length+additions.length;
        batch.push(db.prepare("UPDATE clan_daily SET member_count=?,data=json_set(data,'$.members',?) WHERE date=?").bind(count,count,date));
    }
    // Latest roster is guaranteed to have 49 before adding the recruit.
    if(today!==latest.date){
        batch.push(db.prepare('INSERT OR IGNORE INTO member_daily SELECT ?,tag,name,role,town_hall,exp_level,trophies,donations,donations_received,data FROM member_daily WHERE date=?').bind(today,latest.date));
        batch.push(db.prepare('INSERT OR IGNORE INTO clan_daily SELECT ?,member_count,clan_level,clan_points,capital_points,war_wins,war_losses,war_ties,war_win_streak,data,? FROM clan_daily WHERE date=?').bind(today,iso(now),latest.date));
    }
    batch.push(insertMember(db,today,newMembers[9]));
    batch.push(db.prepare("UPDATE clan_daily SET member_count=50,data=json_set(data,'$.members',50),updated_at=? WHERE date=?").bind(iso(now),today));
    for(const m of newMembers){
        const p=demoPlayer(m.tag,m.townHallLevel);
        batch.push(historyStatement(db,p,iso(now)),profileStatement(db,p,iso(now)));
    }
    // Historical attacks from a previous fictional clan, not fabricated attacks
    // in the current CWL. The normal admission assessment consumes this evidence.
    const items=Array.from({length:24},(_,i)=>{
        const date=iso(now-(i+2)*DAY),tag=WEAK_DEMO_TAG,clan='#VVVVVYQ0',enemy='#VVVVVYQ'+alphabet[i%alphabet.length];
        return {tag,date,clan,clanName:'Demo Former Clan',enemy,enemyName:'Demo Opponent',kind:'CWL',th:15,used:1,available:1,attacks:[{tag,date,clan,enemy,th:15,target:15,stars:0,destruction:20+i%15,order:1,defender:'#VVVVVY99'}],defenses:[]};
    });
    batch.push(db.prepare("INSERT OR REPLACE INTO player_archive(tag,source,data,fetched_at) VALUES (?,'war-stats-v2',?,?)").bind(WEAK_DEMO_TAG,JSON.stringify({items,demo:true}),iso(now)));
    // Supply measurable promotion evidence for established high-TH demo players.
    for(const peer of current.filter(m=>m.town_hall>=16&&!removed.some(r=>r.tag===m.tag)).sort((a,b)=>b.town_hall-a.town_hall).slice(0,8)){
        const history=Array.from({length:16},(_,i)=>{
            const date=iso(now-(i+3)*DAY),tag=peer.tag,clan='#VVVVVYQ2',enemy='#VVVVVYQ'+alphabet[(i+3)%alphabet.length],th=peer.town_hall;
            return {tag,date,clan,clanName:'Demo Veteran Clan',enemy,enemyName:'Demo Opponent',kind:'CWL',th,used:1,available:1,attacks:[{tag,date,clan,enemy,th,target:i%2?19:th,stars:2,destruction:85,order:1,defender:'#VVVVVY98'}],defenses:[]};
        });
        batch.push(db.prepare("INSERT OR IGNORE INTO player_archive(tag,source,data,fetched_at) VALUES (?,'war-stats-v2',?,?)").bind(peer.tag,JSON.stringify({items:history,demo:true}),iso(now)));
    }
    batch.push(db.prepare("DELETE FROM meta WHERE key IN ('history_base','history_json')"));
    batch.push(db.prepare("INSERT OR REPLACE INTO meta(key,value) VALUES ('preview_roster_v1','true'),('data_version',?)").bind(JSON.stringify('demo-roster-'+now)));
    await db.batch(batch);
}
function insertMember(db,date,m){
    return db.prepare('INSERT OR IGNORE INTO member_daily(date,tag,name,role,town_hall,exp_level,trophies,donations,donations_received,data) VALUES (?,?,?,?,?,?,?,?,?,?)').bind(date,m.tag,m.name,m.role,m.townHallLevel,m.expLevel,m.trophies,m.donations,m.donationsReceived,JSON.stringify(m));
}

// Expand only the synthetic league registration; preserve every actual lineup.
export async function expandPreviewCwlRoster(db,now=Date.now()){
    const row=await db.prepare("SELECT season,data FROM cwl_groups WHERE state='inWar' ORDER BY season DESC LIMIT 1").first();
    if(!row)return;
    const group=JSON.parse(row.data);
    if(!group.previewScenario)return;
    const own=group.clans.find(c=>c.tag==='#2PYQ8LUV0');
    if(!own||own.members.length>=30)return;
    const {results}=await db.prepare("SELECT tag,name,town_hall FROM member_daily WHERE date=(SELECT MAX(date) FROM member_daily) ORDER BY town_hall DESC,tag").all();
    const seen=new Set(own.members.map(m=>m.tag));
    for(const m of results){
        if(own.members.length>=30)break;
        if(seen.has(m.tag)||m.tag===WEAK_DEMO_TAG)continue;
        own.members.push({tag:m.tag,name:m.name,townHallLevel:m.town_hall});seen.add(m.tag);
    }
    await db.batch([
        db.prepare('UPDATE cwl_groups SET data=? WHERE season=?').bind(JSON.stringify(group),row.season),
        db.prepare("INSERT OR REPLACE INTO meta(key,value) VALUES ('data_version',?)").bind(JSON.stringify('demo-cwl-roster-'+now))
    ]);
}
