/** Aggregate only observed, deduplicated archive records. No missing attack is inferred. */
import {attackStatistics,knownParticipation,validCombatAttack} from './combat-statistics.js';
const valid=validCombatAttack;
function metrics(rows){
    const s=attackStatistics(rows);
    return {n:s.used,stars:s.avgStars,destruction:s.avgDestruction,triple:s.used?100*s.triples/s.used:null};
}
export function historySummary(attacks=[],appearances=[]){
    const formats=[],matchups=[];
    for(const kind of ['CW','CWL']){
        const rows=attacks.filter(a=>a.kind===kind&&valid(a));
        const wars=appearances.filter(w=>w.kind===kind);
        const known=wars.filter(knownParticipation);
        const used=known.reduce((s,w)=>s+w.used,0),available=known.reduce((s,w)=>s+(w.usageAvailable??w.available),0);
        formats.push({kind,...metrics(rows),wars:wars.length,known:known.length,used,available,rate:available?100*used/available:null,missed:available?available-used:null});
        const gaps=new Map();
        for(const a of rows){if(!Number.isInteger(a.th)||!Number.isInteger(a.target)||a.th<1||a.target<1)continue;const gap=a.target-a.th;const list=gaps.get(gap)||[];list.push(a);gaps.set(gap,list);}
        for(const [gap,list] of [...gaps].sort((a,b)=>a[0]-b[0]))matchups.push({kind,gap,...metrics(list)});
    }
    return {formats,matchups};
}
/** Modern ranked tiers only, never infer a tier from trophies or legacy leagues. */
export function leagueHistory(daily=[]){
    const rows=[];
    for(const d of [...daily].sort((a,b)=>a.date.localeCompare(b.date))){
        if(!Number.isInteger(d.league_id)||d.league_id<=0||typeof d.league_name!=='string'||!d.league_name.trim())continue;
        const previous=rows.at(-1);
        if(!previous||previous.league_id!==d.league_id||previous.th!==d.town_hall||Date.parse(d.date)-Date.parse(previous.last)!==86400000)rows.push({date:d.date,last:d.date,league_id:d.league_id,league_name:d.league_name,th:d.town_hall});
        else previous.last=d.date;
    }
    return rows.reverse();
}
