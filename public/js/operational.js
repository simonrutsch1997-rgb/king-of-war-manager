import {liveRaidMetrics,gameObservation,gameBaselineKnown,gameEventSummary,gameRewardConfig} from './event-evidence.js';
import {warPhase} from './util.js';
import {warAttackSlots} from './combat-statistics.js';
import {overviewRaid} from './overview-events.js';

export function warTasks(w,now=Date.now()){
    if(w.state!=='inWar'||warPhase(w,now)!=='inWar')return null;
    const {remaining,players,limit}=warAttackSlots(w,w.clan);
    return {remaining,limit,players:players?.filter(m=>m.remaining>0)??null};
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
