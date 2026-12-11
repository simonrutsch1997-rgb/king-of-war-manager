import {raidAttackLimit,confirmedRaidMembers,gameObservation,gameTotals,gameRewardTiers} from './event-evidence.js';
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
    const rows=confirmedRaidMembers(raid.members,raid.totalAttacks);
    if(!rows)return {remaining:null,players:null,unobserved:null};
    const byTag=new Map(rows.map(m=>[m.tag,m]));
    const unobserved=roster.filter(m=>!byTag.get(m.tag)?.attacks);
    const started=rows.filter(m=>m.attacks>0);
    const players=started.flatMap(m=>{
        const limit=raidAttackLimit(m);
        return limit!==null&&limit>m.attacks?[{...roster.find(r=>r.tag===m.tag),...m,remaining:limit-m.attacks}]:[];
    });
    // Before the first attack every current member has five base attacks;
    // the bonus attack is earned later, so this is a minimum, not a six-attack quota.
    players.push(...unobserved.map(m=>({...m,remaining:5,minimum:true})));
    const remaining=info.remaining===null?null:info.remaining+5*unobserved.length;
    return {remaining,players,unobserved,minimum:unobserved.length>0};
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
