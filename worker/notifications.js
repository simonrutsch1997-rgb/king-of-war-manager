import {checkCsrf,readJson} from './auth.js';
import {notificationModes,notificationDecisionReasons} from '../public/js/notification-policy.js';

const response=(data,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'private, no-store',Vary:'Cookie'}});
export async function handleNotifications(req,env,user){
    if(user?.shared!==true)return response({error:'Forbidden'},403);
    const db=env.DB;
    if(req.method==='GET'){
        const {results}=await db.prepare(`SELECT a.*,(SELECT json_group_array(group_name) FROM notification_recoveries WHERE ack_id=a.id) AS recovered_groups FROM notification_acknowledgements a
            JOIN (SELECT key,MAX(id) AS id FROM notification_acknowledgements GROUP BY key) latest
            ON a.id=latest.id ORDER BY a.id DESC`).all();
        return response({records:results});
    }
    if(req.method!=='POST')return response({error:'Method not allowed'},405);
    checkCsrf(req);
    const b=await readJson(req,24576),mode=Object.hasOwn(notificationModes,b?.type)?notificationModes[b.type]:null;
    const reason=typeof b?.reason==='string'?b.reason.trim():'';
    if(!mode||typeof b.key!=='string'||!b.key.startsWith(b.type+':')||b.key.length<=b.type.length+1||b.key.length>300||
       typeof b.revision!=='string'||!b.revision||b.revision.length>16384||reason.length>1000||
       (mode==='decision'&&!Object.values(notificationDecisionReasons).includes(reason))||
       (mode==='acknowledge'&&reason)||
       (b.expectedAckId!=null&&(!Number.isSafeInteger(b.expectedAckId)||b.expectedAckId<0)))return response({error:'Invalid acknowledgement'},400);
    // Compare-and-set: another admin may have acknowledged a newer case
    // while this dashboard was open. Never replace it with a stale revision.
    const latest=await db.prepare('SELECT * FROM notification_acknowledgements WHERE key=? ORDER BY id DESC LIMIT 1').bind(b.key).first();
    if(latest?.revision===b.revision)return response({record:latest});
    const expected=b.expectedAckId??0;
    if(expected!==(latest?.id??0))return response({error:'Notification changed'},409);
    await db.prepare(`INSERT INTO notification_acknowledgements(key,type,revision,reason,author_tag,author_name,created_at)
        SELECT ?,?,?,?,?,?,? WHERE COALESCE((SELECT MAX(id) FROM notification_acknowledgements WHERE key=?),0)=?`).bind(b.key,b.type,b.revision,reason||null,user.tag||null,
        user.tag==='shared-admin'?'Admin (gemeinsamer Zugang)':user.name||user.tag||'Admin',new Date().toISOString(),b.key,expected).run();
    const record=await db.prepare('SELECT * FROM notification_acknowledgements WHERE key=? ORDER BY id DESC LIMIT 1').bind(b.key).first();
    if(record?.revision!==b.revision)return response({error:'Notification changed'},409);
    return response({record});
}

// Persist confirmed recovery from the ordinary daily monitoring stream even
// when no admin visits the dashboard; unknowns never clear a case.
export async function recordNotificationRecoveries(db,rows){
    const {results}=await db.prepare(`SELECT a.* FROM notification_acknowledgements a
      JOIN (SELECT key,MAX(id) AS id FROM notification_acknowledgements GROUP BY key) latest ON latest.id=a.id
      WHERE a.type IN ('watch','warn','kickReview','recruitKick')`).all();
    const byTag=new Map(rows.map(r=>[r.tag,r]));
    for(const a of results){
        const row=byTag.get(a.key.slice(a.type.length+1)),o=row?.observation;
        if(!o||Date.parse(o.at)<=Date.parse(a.created_at))continue;
        let prior;try{prior=JSON.parse(a.revision);}catch{continue;}
        if(prior?.revision!==o.revision)continue;
        for(const [k,v] of Object.entries(row.notificationGroups||o.groups||{})){
            if(v==='pass'&&prior.groups?.[k]==='fail')await db.prepare('INSERT OR IGNORE INTO notification_recoveries(ack_id,group_name,at) VALUES(?,?,?)').bind(a.id,k,o.at).run();
        }
    }
}
