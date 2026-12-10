import * as api from './api.js';
import {getClanGames} from './games.js';
import {memberActivity} from './member-activity.js';
import {archiveEvidence} from './player-history.js';
import {villageScores} from './village.js';
import {offenseScore} from './offense.js';
import {assessmentRows} from '../public/js/management-assessment.js';
import {defaultRules,validateRules} from '../public/js/activity-rules.js';
import {defaultValueSettings,validateValueSettings} from '../public/js/member-value-settings.js';
import {checkCsrf,readJson} from './auth.js';
import {normalizeTag} from './coc.js';

const decode=x=>x instanceof api.RawJson?JSON.parse(x.text):x;
const response=(body,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'private, no-store',Vary:'Cookie'}});
export async function saveMonitorSnapshot(env,now=Date.now()){
    const db=env.DB, date=new Date(now).toISOString().slice(0,10);
    if(await db.prepare('SELECT date FROM activity_monitor_daily WHERE date=?').bind(date).first())return;
    const [clan,wars,raids,games,history,memberDates,status,evidence,cwl,archiveWars,villages,rulesDoc,valueDoc,profiles]=await Promise.all([
        api.getClan(db),api.getWars(db),api.getRaids(db),getClanGames(db),api.getHistory(db),api.getMemberDates(db),api.getStatus(db),memberActivity(db,now),api.getCwl(db),archiveEvidence(env),villageScores(db),
        db.prepare('SELECT data,revision FROM clan_rules WHERE id=1').first(),db.prepare('SELECT data,revision FROM member_value_settings WHERE id=1').first(),
        db.prepare('SELECT tag,data FROM offense_profiles WHERE tag IN (SELECT tag FROM member_daily WHERE date=(SELECT MAX(date) FROM member_daily))').all()
    ]);
    if(!clan?.memberList?.length||clan.snapshotDate!==date||!status.lastSuccess||now-Date.parse(status.lastSuccess)>3*3600000)return;
    const rules=rulesDoc?validateRules(JSON.parse(rulesDoc.data)):defaultRules();
    const settings=valueDoc?validateValueSettings(JSON.parse(valueDoc.data)):defaultValueSettings();
    if(!rules||!settings)return;
    const steps=status.lastCollect?.steps||{}, healthy=k=>!String(steps[k]||'').startsWith('error');
    const data={clan,members:clan.memberList,wars:decode(wars),raids:decode(raids),games:decode(games),history:decode(history),memberDates,status,foreignWars:decode(cwl).flatMap(s=>s.wars||[]),archiveWars,villageScores:villages,available:{wars:healthy('currentWar')&&healthy('cwl'),raids:healthy('raids'),games:healthy('games'),clan:healthy('clan')}};
    if(!data.available.clan)return;
    const profileMap=Object.fromEntries(profiles.results.map(p=>[p.tag,offenseScore(JSON.parse(p.data))]));
    const allWars=new Map([...data.foreignWars,...data.wars].filter(w=>w.id).map(w=>[w.id,w]));
    const rows=assessmentRows({...data,activityWars:[...allWars.values()]},rules,{settings,profiles:profileMap,evidence:evidence.members},now).map(r=>({
        tag:r.tag,status:r.status,inactivity:r.inactivity.state,days:r.days,score:r.value.score,coverage:r.value.coverage,provisional:r.value.provisional
    }));
    await db.prepare('INSERT OR IGNORE INTO activity_monitor_daily(date,data) VALUES(?,?)').bind(date,JSON.stringify({rows,rulesRevision:rulesDoc?.revision||0,valueRevision:valueDoc?.revision||0})).run();
    await db.prepare("DELETE FROM activity_monitor_daily WHERE date<date(?,'-365 days')").bind(date).run();
}

export async function handleActivityMonitor(req,env,user){
    if(user?.shared!==true)return response({error:'Forbidden'},403);
    const db=env.DB;
    if(req.method==='GET'){
        const [history,notes]=await Promise.all([
            db.prepare('SELECT date,data FROM activity_monitor_daily ORDER BY date DESC LIMIT 90').all(),
            db.prepare('SELECT id,tag,kind,text,start_date,end_date,created_at FROM activity_monitor_notes ORDER BY id DESC LIMIT 1000').all()
        ]);
        return response({history:history.results.reverse().map(r=>({date:r.date,...JSON.parse(r.data)})),notes:notes.results});
    }
    if(req.method!=='POST')return response({error:'Method not allowed'},405);
    checkCsrf(req);
    const b=await readJson(req);
    if(b.action==='delete'){
        if(!Number.isSafeInteger(b.id)||b.id<1)return response({error:'Invalid entry'},400);
        await db.prepare('DELETE FROM activity_monitor_notes WHERE id=? AND kind<>\'warning\'').bind(b.id).run();
        return response({ok:true});
    }
    const tag=normalizeTag(b.tag),kind=b.kind,text=typeof b.text==='string'?b.text.trim():'';
    const validDate=s=>typeof s==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(s)&&Number.isFinite(Date.parse(s))&&new Date(s).toISOString().slice(0,10)===s;
    if(!tag||tag!==b.tag||!['warning','note','absence'].includes(kind)||!text||text.length>1000||
        (kind==='absence'&&(!validDate(b.start)||!validDate(b.end)||b.start>b.end)))return response({error:'Invalid entry'},400);
    if(!await db.prepare('SELECT 1 FROM member_daily WHERE tag=? AND date=(SELECT MAX(date) FROM member_daily)').bind(tag).first())return response({error:'Roster changed'},409);
    await db.prepare('INSERT INTO activity_monitor_notes(tag,kind,text,start_date,end_date,created_at) VALUES(?,?,?,?,?,?)').bind(tag,kind,text,kind==='absence'?b.start:null,kind==='absence'?b.end:null,new Date().toISOString()).run();
    return response({ok:true});
}
