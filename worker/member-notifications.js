import {getWarPlans} from './plans.js';
import {publishedTargetChanges} from '../public/js/member-target-notifications.js';
import {getClan,getWars,getCwl,getStatus} from './api.js';
import {memberLiveTasks,visibleMemberTasks} from '../public/js/member-live-dashboard.js';

const response=(data,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'private, no-store',Vary:'Cookie'}});
import {notificationSources} from '../public/js/overview-management.js';
import {relevantTargetChanges} from '../public/js/member-target-notifications.js';
export async function handleMemberNotifications(req,env,user){
    if(!user?.tag?.startsWith('#')||user.role==='guest')return response({error:'Forbidden'},403);
    if(req.method!=='GET')return response({error:'Method not allowed'},405);
    const db=env.DB,clan=await getClan(db);
    if(!clan?.memberList?.some(m=>m.tag===user.tag))return response({error:'Forbidden'},403);
    const [plans,wars,seasons,status]=await Promise.all([getWarPlans(db),getWars(db),getCwl(db),getStatus(db)]);
    const now=Date.now();
    const tasks=visibleMemberTasks(memberLiveTasks({tag:user.tag,clanTag:clan.tag,wars:JSON.parse(wars.text),seasons:JSON.parse(seasons.text),plans:plans.plans,cwlPublished:plans.cwlPublished,plansState:'ok',sources:notificationSources({},status),now}),now);
    const changes=relevantTargetChanges(publishedTargetChanges(plans,user.tag),tasks);
    // Informational state of the current published target, not an inbox item.
    // Keep it visible until the corresponding attack is no longer outstanding.
    return response({changes});
}
