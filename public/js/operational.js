import {raidAttackLimit,gameObservation,gameTotals,gameRewardTiers} from './event-evidence.js';
import {warPhase} from './util.js';
import {warAttackSlots} from './combat-statistics.js';
import {overviewRaid} from './overview-events.js';

export function warTasks(w,now=Date.now()){
    if(w.state!=='inWar'||warPhase(w,now)!=='inWar')return null;
    const {remaining,players}=warAttackSlots(w,w.clan);
    return {remaining,players:players?.filter(m=>m.remaining>0)??null};
}
export function raidTasks(raid,roster,now=Date.now()){
    const info=overviewRaid([raid],now);
    if(!info?.live)return null;
    const rows=raid.members||[];
    return {remaining:info.remaining,players:info.remaining==null?null:rows.filter(m=>m.attacks>0).map(m=>({...m,remaining:raidAttackLimit(m)-m.attacks})).filter(m=>m.remaining>0),unobserved:info.participants==null?null:roster.filter(m=>!rows.some(r=>r.tag===m.tag&&r.attacks>0))};
}
export function gamesTasks(season,roster,target){
    if(!season||season.end)return null;
    const rows=Array.isArray(season.players)?season.players:[];
    const observations=new Map(rows.map(p=>[p.tag,gameObservation(p,season).points]));
    const players=roster.flatMap(m=>{const points=observations.get(m.tag);return points!=null&&points<target?[{...m,remaining:target-points}]:[];});
    const {points}=gameTotals(season);
    return {players,unobserved:roster.filter(m=>observations.get(m.tag)==null),remaining:rows.length&&points!==null?Math.max(0,gameRewardTiers(season).tiers.at(-1)-points):null};
}

/** Reminder from verified live attack counts, independent of any saved plan. */
export function openAttackMessage(w,now=Date.now()){
    const tasks=warTasks(w,now);
    if(!tasks||tasks.players===null)return null;
    if(!tasks.players.length)return '';
    const players=[...tasks.players].sort((a,b)=>a.mapPosition-b.mapPosition);
    return 'Bitte macht noch eure offenen Angriffe im Clankrieg: '+players.map(m=>'@'+m.name+' ('+m.remaining+' '+(m.remaining===1?'Angriff':'Angriffe')+')').join(', ')+'. Danke!';
}
