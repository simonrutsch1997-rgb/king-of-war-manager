import {getWarPlans} from './plans.js';
import {checkCsrf,readJson} from './auth.js';
import {publishedTargetChanges} from '../public/js/member-target-notifications.js';
import {getClan,getWars,getCwl,getStatus} from './api.js';
import {memberLiveTasks,visibleMemberTasks} from '../public/js/member-live-dashboard.js';

const response=(data,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'private, no-store',Vary:'Cookie'}});
import {notificationSources} from '../public/js/overview-management.js';
import {relevantTargetChanges} from '../public/js/member-target-notifications.js';
export async function handleMemberNotifications(req,env,user){
    if(!user?.tag?.startsWith('#')||user.role==='guest')return response({error:'Forbidden'},403);
    if(!['GET','POST'].includes(req.method))return response({error:'Method not allowed'},405);
    if(req.method==='POST')checkCsrf(req);
    const db=env.DB,clan=await getClan(db);
    if(!clan?.memberList?.some(m=>m.tag===user.tag))return response({error:'Forbidden'},403);
    const [plans,wars,seasons,status]=await Promise.all([getWarPlans(db),getWars(db),getCwl(db),getStatus(db)]);
    const now=Date.now();
    const tasks=visibleMemberTasks(memberLiveTasks({tag:user.tag,clanTag:clan.tag,wars:JSON.parse(wars.text),seasons:JSON.parse(seasons.text),plans:plans.plans,cwlPublished:plans.cwlPublished,plansState:'ok',sources:notificationSources({},status),now}),now);
    const changes=relevantTargetChanges(publishedTargetChanges(plans,user.tag),tasks);
    if(req.method==='POST'){
        const b=await readJson(req),change=changes.find(c=>c.key===b.key&&c.revision===b.revision);
        if(!change)return response({error:'Target has changed or attack is no longer open'},409);
        await db.prepare('INSERT OR IGNORE INTO member_notification_ack(tag,key,revision,created_at) VALUES(?,?,?,?)').bind(user.tag,change.key,change.revision,new Date(now).toISOString()).run();
        return response({ok:true});
    }
    const {results}=await db.prepare('SELECT key,revision FROM member_notification_ack WHERE tag=?').bind(user.tag).all();
    return response({changes:changes.filter(c=>!results.some(r=>r.key===c.key&&r.revision===c.revision))});
}
