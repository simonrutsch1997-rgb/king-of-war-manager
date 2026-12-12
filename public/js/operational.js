import {liveRaidMetrics,gameObservation,gameBaselineKnown,gameEventSummary,gameRewardConfig} from './event-evidence.js';
import {cwOpenAttackCount} from './warPlan.js';
import {store} from './store.js';
import {warPhase,parseCoc} from './util.js';
import {warAttackSlots} from './combat-statistics.js';
import {overviewRaid} from './overview-events.js';

export function warTasks(w,now=Date.now()){
    if(w.state!=='inWar'||warPhase(w,now)!=='inWar')return null;
    const {remaining,players,limit}=warAttackSlots(w,w.clan);
    const effective=players?.map(m=>({...m,used:limit-m.remaining,remaining:cwOpenAttackCount(w,m,store.warPlans?.plans?.[w.id],m.remaining)}));
    return {remaining:effective?effective.reduce((n,m)=>n+m.remaining,0):remaining,limit,players:effective?.filter(m=>m.remaining>0)??null,end:+parseCoc(w.endTime)};
}
export function raidTasks(raid,roster,now=Date.now()){
    const info=overviewRaid([raid],now);
    if(!info?.live)return null;
    const metrics=liveRaidMetrics(raid,roster);
    if(!metrics)return {remaining:null,players:null,unobserved:null};
    const unobserved=roster.filter(m=>metrics.players.some(p=>p.tag===m.tag&&p.raidStatus==='notStarted'));
    return {remaining:metrics.remaining,players:metrics.players.filter(p=>p.remaining>0),unobserved,minimum:metrics.minimum};
}
export function gamesTasks(season,roster,target=gameRewardConfig(season).bonusPoints){
    if(!season||season.end)return null;
    const rows=Array.isArray(season.players)?season.players:[];
    const observations=new Map(rows.map(p=>{const points=gameObservation(p,season).points;return [p.tag,(p.continuous===false||!!season.start&&!gameBaselineKnown(p,season))&&!(points>=target)?null:points];}));
    const players=roster.flatMap(m=>{const points=observations.get(m.tag);return points!=null&&points<target?[{...m,remaining:target-points}]:[];});
    const {points,partial}=gameEventSummary(season);
    return {players,unobserved:roster.filter(m=>observations.get(m.tag)==null),remaining:rows.length&&points!==null&&(!partial||!Object.hasOwn(season,'rosterTags')&&!rows.some(p=>p.continuous===false))?Math.max(0,gameRewardConfig(season).tiers.at(-1)-points):null};
}

/** Reminder from verified live attack counts, independent of any saved plan. */
export function openAttackMessage(w,now=Date.now()){
    const tasks=warTasks(w,now);
    if(!tasks||tasks.players===null)return null;
    if(!tasks.players.length)return '';
    const players=[...tasks.players].sort((a,b)=>a.mapPosition-b.mapPosition);
    return 'Bitte macht noch eure offenen Angriffe im Clankrieg: '+players.map(m=>'@'+m.name+' ('+m.remaining+' '+(m.remaining===1?'Angriff':'Angriffe')+')').join(', ')+'. Danke!';
}

/** Copy-only tactical message; the supplied target resolver is the planner's own. */
export function tacticalWarMessage(w,resolve,{now=Date.now(),preparation=false}={}){
 const phase=warPhase(w,now);
 if(phase!=='inWar'&&!(preparation&&phase==='preparation'))return null;
 const {players}=phase==='inWar'?warTasks(w,now):warAttackSlots(w,w.clan,{preparation:true});
 if(!players)return null;
 const actual=new Map((w.clan.members||[]).map(m=>[m.tag,m]));
 const targets=new Map((w.opponent?.members||[]).map(m=>[m.tag,m]));
 const lines=players.filter(m=>m.remaining>0).sort((a,b)=>a.mapPosition-b.mapPosition).map(m=>{
  const player=actual.get(m.tag);if(!player)return '';
  const slots=Array.from({length:m.remaining},(_,i)=>{const slot=(player.attacks?.length||0)+i+1,r=resolve(player,slot-1)||{},target=targets.get(r.id);if(r.departed)return null;return 'A'+slot+': '+(target&&Number.isInteger(target.mapPosition)?'#'+target.mapPosition+' ('+(r.binding?'assigned':r.provisional?'conditional suggestion':r.assigned?'planned recommendation':'suggestion')+')':r.allowed?.free===true||r.free===true?'free target – check planner':'check planner – target not confirmed');}).filter(Boolean);
  return slots.length?'@'+m.name+' – '+slots.join(', '):'';
 }).filter(Boolean);
 return lines.length?'WAR UPDATE\n'+lines.join('\n')+'\nCheck the war planner for updated targets.':'';
}
