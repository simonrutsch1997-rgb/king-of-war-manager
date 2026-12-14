import {STATUS_REVISION} from '../public/js/assessment-status.js';
import {assessmentAvailability} from '../public/js/assessment-window.js';
import {recordNotificationRecoveries} from './notifications.js';
import {managementNotificationEvidence} from '../public/js/notification-policy.js';
import * as api from './api.js';
import {getWarPlans} from './plans.js';
import {getClanGames} from './games.js';
import {memberActivity} from './member-activity.js';
import {archiveEvidence} from './player-history.js';
import {villageScores} from './village.js';
import {matchupProfiles} from './matchup-profiles.js';
import {overviewScores} from './overview.js';
import {assessmentRows} from '../public/js/management-assessment.js';
import {advanceWarning} from '../public/js/management-policy.js';
import {defaultRules,validateRules} from '../public/js/activity-rules.js';
import {defaultValueSettings,validateValueSettings} from '../public/js/member-value-settings.js';
import {checkCsrf,readJson} from './auth.js';
import {normalizeTag} from './coc.js';

const decode=x=>x instanceof api.RawJson?JSON.parse(x.text):x;
const response=(body,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'private, no-store',Vary:'Cookie'}});
async function ruleOverrides(db){
 const {results}=await db.prepare('SELECT * FROM rule_violation_overrides ORDER BY id').all();
 // Preserve the most recent decision across both historical rule keys.
 const latest=new Map();
 for(const entry of results){
    const row=entry.rule==='raidAttacks'?{...entry,rule:'raids'}:entry;
    latest.set(JSON.stringify([row.tag,row.rule,row.event_key]),row);
 }
 return [...latest.values()];
}
export async function saveMonitorSnapshot(env,now=Date.now()){
    const db=env.DB, date=new Date(now).toISOString().slice(0,10);
    if(await db.prepare('SELECT date FROM activity_monitor_daily WHERE date=?').bind(date).first())return;
    const [clan,wars,raids,games,history,memberDates,status,evidence,cwl,archiveWars,villages,rulesDoc,valueDoc,profiles,warPlans,datedProfiles]=await Promise.all([
        api.getClan(db),api.getWars(db),api.getRaids(db),getClanGames(db),api.getHistory(db),api.getMemberDates(db),api.getStatus(db),memberActivity(db,now),api.getCwl(db),archiveEvidence(env),villageScores(db),
        db.prepare('SELECT data,revision FROM clan_rules WHERE id=1').first(),db.prepare('SELECT data,revision FROM member_value_settings WHERE id=1').first(),
        overviewScores(db),getWarPlans(db),matchupProfiles(db,now)
    ]);
    if(!clan?.memberList?.length||clan.snapshotDate!==date||!status.lastSuccess||now-Date.parse(status.lastSuccess)>3*3600000)return;
    const rules=rulesDoc?validateRules(JSON.parse(rulesDoc.data)):defaultRules({strictCwl:true});
    const settings=valueDoc?validateValueSettings(JSON.parse(valueDoc.data)):defaultValueSettings();
    if(!rules||!settings)return;
    const absences=(await db.prepare("SELECT tag,kind,start_date,end_date FROM activity_monitor_notes WHERE kind='absence'").all()).results;
    const active=await db.prepare("SELECT * FROM activity_monitor_notes WHERE kind='warning' AND revoked_at IS NULL AND expired_at IS NULL").all();
    const data={ruleOverrides:await ruleOverrides(db),clan,members:clan.memberList,wars:decode(wars),raids:decode(raids),games:decode(games),history:decode(history),memberDates,status,foreignWars:decode(cwl).flatMap(s=>s.wars||[]),archiveWars,warPlans,matchupProfiles:datedProfiles,villageScores:villages,absences,available:assessmentAvailability({wars:true,raids:true,games:true,clan:true},status)};
    if(!data.available.clan)return;
    const profileMap=profiles;
    const donations=rules.rules.donations.enabled?await api.getDonations(db,new Date(now-(rules.periodDays+1)*86400000).toISOString().slice(0,10),date):null;
    const allWars=new Map([...data.foreignWars,...data.wars].filter(w=>w.id).map(w=>[w.id,w]));
    const rows=assessmentRows({...data,activityWars:[...allWars.values()]},rules,{settings,monitor:{notes:[...absences,...active.results]},profiles:profileMap,evidence:evidence.members,donations,rulesRevision:rulesDoc?.revision||0},now).map(r=>({
        tag:r.tag,status:r.status,inactivity:r.inactivity.state,days:r.days,score:r.value.score,coverage:r.value.coverage,provisional:r.value.provisional,rush:r.rush,observation:r.observation,notificationGroups:managementNotificationEvidence(r).groups
    }));
    await recordNotificationRecoveries(db,rows);
    // Advance durable warning state before retaining the daily observation.
    const observations=new Map(rows.map(r=>[r.tag,r.observation]));
    for(const note of active.results){
        const observation=observations.get(note.tag);
        if(!observation)continue;
        const state=advanceWarning(note,observation);
        await db.prepare("UPDATE activity_monitor_notes SET warning_state=?,expired_at=? WHERE id=? AND revoked_at IS NULL AND expired_at IS NULL").bind(JSON.stringify(state),state.expiredAt||null,note.id).run();
    }
    await db.prepare('INSERT OR IGNORE INTO activity_monitor_daily(date,data) VALUES(?,?)').bind(date,JSON.stringify({rows,scoreComparable:data.available.wars&&data.available.raids&&data.available.games,rulesRevision:rulesDoc?.revision||0,valueRevision:valueDoc?.revision||0,modelRevision:4,statusRevision:STATUS_REVISION})).run();
    // Retain the existing one-year archive; the longest comparison needs 360 days.
    await db.prepare("DELETE FROM activity_monitor_daily WHERE date<date(?,'-365 days')").bind(date).run();
}

export async function handleActivityMonitor(req,env,user){
    if(user?.shared!==true)return response({error:'Forbidden'},403);
    const db=env.DB;
    if(req.method==='GET'){
        const requested=new URL(req.url).searchParams.get('tag');
        if(requested!==null){
            const tag=normalizeTag(requested);
            if(!tag||tag!==requested)return response({error:'Invalid tag'},400);
            const notes=await db.prepare('SELECT id,tag,kind,text,start_date,end_date,created_at,author_tag,author_name,warning_state,expired_at,revoked_at,revoked_by FROM activity_monitor_notes WHERE tag=? ORDER BY id DESC').bind(tag).all();
            return response({notes:notes.results});
        }
        const [history,notes,scoreHistory]=await Promise.all([
            db.prepare('SELECT date,data FROM activity_monitor_daily ORDER BY date DESC LIMIT 90').all(),
            db.prepare('SELECT id,tag,kind,text,start_date,end_date,created_at,author_tag,author_name,warning_state,expired_at,revoked_at,revoked_by FROM activity_monitor_notes ORDER BY id DESC').all(),
            db.prepare(`SELECT d.date,
                AVG(CASE WHEN json_type(r.value,'$.score') IN ('integer','real') AND json_extract(r.value,'$.score') BETWEEN 0 AND 100 THEN json_extract(r.value,'$.score') END) AS score,
                AVG(CASE WHEN json_type(r.value,'$.score') IN ('integer','real') AND json_extract(r.value,'$.score') BETWEEN 0 AND 100 THEN json_extract(r.value,'$.coverage') END) AS coverage,
                COUNT(CASE WHEN json_type(r.value,'$.score') IN ('integer','real') AND json_extract(r.value,'$.score') BETWEEN 0 AND 100 THEN 1 END) AS rated,
                COUNT(r.value) AS total, CASE WHEN json_extract(d.data,'$.modelRevision')>=4 THEN json_extract(d.data,'$.valueRevision')||'.'||json_extract(d.data,'$.rulesRevision') ELSE json_extract(d.data,'$.valueRevision') END AS revision, COALESCE(json_extract(d.data,'$.modelRevision'),1) AS modelRevision
                FROM activity_monitor_daily d JOIN json_each(d.data,'$.rows') r
                WHERE d.date>=date('now','-359 days') AND json_extract(d.data,'$.scoreComparable')=1 GROUP BY d.date ORDER BY d.date`).all()
        ]);
        return response({ruleOverrides:await ruleOverrides(db),history:history.results.reverse().map(r=>({date:r.date,...JSON.parse(r.data)})),notes:notes.results,scoreHistory:scoreHistory.results});
    }
    if(req.method!=='POST')return response({error:'Method not allowed'},405);
    checkCsrf(req);
    const b=await readJson(req);
    if(b.action==='waive-violation'||b.action==='restore-violation'){
        const tag=normalizeTag(b.tag),rule=b.rule==='raidAttacks'?'raids':b.rule,key=b.event_key,reason=typeof b.reason==='string'?b.reason.trim():'';
        if(!tag||tag!==b.tag||!['missed','missedCwl','games','raids','cw','stars','donations'].includes(rule)||typeof key!=='string'||key.length>500||!key.startsWith(rule==='games'?'games:':rule==='raids'?'raid:':['cw','stars','donations'].includes(rule)?'assessment:'+rule+':':'war:')||reason.length>1000)return response({error:'Invalid violation'},400);
        const previous=await db.prepare('SELECT action FROM rule_violation_overrides WHERE tag=? AND rule IN (?,?) AND event_key=? ORDER BY id DESC LIMIT 1').bind(tag,rule,rule==='raids'?'raidAttacks':rule,key).first();
        const action=b.action==='waive-violation'?'waive':'restore';
        if(previous?.action===action||action==='restore'&&previous?.action!=='waive')return response({ok:true});
        await db.prepare('INSERT INTO rule_violation_overrides(tag,rule,event_key,action,reason,actor,created_at) VALUES(?,?,?,?,?,?,?)').bind(tag,rule,key,action,reason,user.name||user.tag||'Admin',new Date().toISOString()).run();
        return response({ok:true});
    }
    if(b.action==='delete'){
        if(!Number.isSafeInteger(b.id)||b.id<1)return response({error:'Invalid entry'},400);
        const result=await db.prepare('DELETE FROM activity_monitor_notes WHERE id=? AND kind<>\'warning\'').bind(b.id).run();
        return response(result.meta?.changes?{ok:true}:{error:'Entry not removable'},result.meta?.changes?200:409);
    }
    if(b.action==='revoke'){
        if(!Number.isSafeInteger(b.id)||b.id<1)return response({error:'Invalid entry'},400);
        const result=await db.prepare("UPDATE activity_monitor_notes SET revoked_at=?,revoked_by=? WHERE id=? AND kind='warning' AND revoked_at IS NULL AND expired_at IS NULL").bind(new Date().toISOString(),user.tag==='shared-admin'?'Admin (gemeinsamer Zugang)':user.name||user.tag||'Admin',b.id).run();
        return response(result.meta?.changes?{ok:true}:{error:'Warning not active'},result.meta?.changes?200:409);
    }
    const tag=normalizeTag(b.tag),kind=b.kind,text=typeof b.text==='string'?b.text.trim():'';
    const validDate=s=>typeof s==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(s)&&Number.isFinite(Date.parse(s))&&new Date(s).toISOString().slice(0,10)===s;
    if(!tag||tag!==b.tag||!['warning','note','absence'].includes(kind)||!text||text.length>1000||
        (kind==='absence'&&(!validDate(b.start)||!validDate(b.end)||b.start>b.end)))return response({error:'Invalid entry'},400);
    if(!await db.prepare(kind==='note'?'SELECT 1 FROM member_daily WHERE tag=? LIMIT 1':'SELECT 1 FROM member_daily WHERE tag=? AND date=(SELECT MAX(date) FROM member_daily)').bind(tag).first())return response({error:'Roster changed'},409);
    await db.prepare('INSERT INTO activity_monitor_notes(tag,kind,text,start_date,end_date,created_at,author_tag,author_name) VALUES(?,?,?,?,?,?,?,?)').bind(tag,kind,text,kind==='absence'?b.start:null,kind==='absence'?b.end:null,new Date().toISOString(),user.tag||null,user.tag==='shared-admin'?'Admin (gemeinsamer Zugang)':user.name||user.tag||null).run();
    return response({ok:true});
}
