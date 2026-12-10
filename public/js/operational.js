import {raidAttackLimit,gameObservation,gameTotals,GAME_TIERS} from './event-evidence.js';
import {warPhase} from './util.js';
import {openWarAttacks,overviewRaid} from './overview-events.js';

export function warTasks(w,now=Date.now()){
    if(w.state!=='inWar'||warPhase(w,now)!=='inWar')return null;
    const remaining=openWarAttacks(w);
    const limit=w.attacksPerMember??(w.kind==='cwl'?1:2);
    const roster=w.clan?.members;
    const known=remaining!==null&&Number.isInteger(limit)&&limit>0&&Array.isArray(roster)&&roster.length===w.teamSize&&roster.every(m=>(Array.isArray(m.attacks)||m.attacks==null)&&(m.attacks?.length||0)<=limit)&&roster.reduce((n,m)=>n+(m.attacks?.length||0),0)===w.clan?.attacks;
    return {remaining,players:known?roster.map(m=>({...m,remaining:Math.max(0,limit-(m.attacks?.length||0))})).filter(m=>m.remaining>0):null};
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
    const points=p=>gameObservation(p,season).points;
    const valid=p=>points(p)!==null;
    const players=roster.flatMap(m=>{const p=rows.find(p=>p.tag===m.tag);return p&&valid(p)&&points(p)<target?[{...m,remaining:target-points(p)}]:[];});
    return {players,unobserved:roster.filter(m=>!rows.some(p=>p.tag===m.tag&&valid(p))),remaining:rows.length&&gameTotals(season).points!==null?Math.max(0,GAME_TIERS.at(-1)-gameTotals(season).points):null};
}

/** Reminder from verified live attack counts, independent of any saved plan. */
export function openAttackMessage(w,now=Date.now()){
    const tasks=warTasks(w,now);
    if(!tasks||tasks.players===null)return null;
    if(!tasks.players.length)return '';
    const players=[...tasks.players].sort((a,b)=>a.mapPosition-b.mapPosition);
    return 'Bitte macht noch eure offenen Angriffe im Clankrieg: '+players.map(m=>'@'+m.name+' ('+m.remaining+' '+(m.remaining===1?'Angriff':'Angriffe')+')').join(', ')+'. Danke!';
}
