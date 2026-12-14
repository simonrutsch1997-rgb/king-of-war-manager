import {parseCoc} from './util.js';
import {historicalRaidEvidence,completedGameObservation,gameRuleTarget} from './event-evidence.js';

export const DAY=86400000;
export const eventTime=s=>typeof s==='string'&&/^\d{8}T/.test(s)?+parseCoc(s):Date.parse(s);
export function absenceAt(notes,tag,at){
    const t=eventTime(at);
    if(!Number.isFinite(t))return false;
    const day=new Date(t).toISOString().slice(0,10);
    return (notes||[]).some(n=>n.tag===tag&&n.kind==='absence'&&n.start_date<=day&&day<=n.end_date);
}

// A failed refresh does not invalidate a previously confirmed, finished raid.
// Fetch failures still take precedence over cached browser data.
export function assessmentAvailability(available,status){
    const out={...available};
    for(const [key,step] of [['clan','clan'],['wars','currentWar'],['wars','cwl'],['games','games']]){
        if(String(status?.lastCollect?.steps?.[step]||'').startsWith('error'))out[key]=false;
    }
    return out;
}
export const refreshFailed=(status,key)=>String(status?.lastCollect?.steps?.[key]||'').startsWith('error');

export function eventWindow(data,tag,from,now,cgTarget){
    const eligible=t=>Number.isFinite(from)&&eventTime(t)>=from&&!absenceAt(data.absences,tag,t);
    const raids=[],games=[];
    let missingRaid=false;
    for(const r of data.available?.raids===false?[]:data.raids||[]){
        if(r.state!=='ended'||!eligible(r.startTime)||!(eventTime(r.endTime)<=now))continue;
        if(Array.isArray(r.rosterTags)&&!r.rosterTags.includes(tag))continue;
        const e=historicalRaidEvidence(r,tag);
        if(e?.rate==null){missingRaid=true;continue;}
        raids.push({...e,r,event_key:'raid:'+r.startTime});
    }
    for(const season of data.available?.games===false?[]:data.games?.seasons||[]){
        if(!season.end||!eligible(season.start)||!(eventTime(season.end)<=now))continue;
        if(Array.isArray(season.rosterTags)&&!season.rosterTags.includes(tag))continue;
        games.push({season,evidence:completedGameObservation(season,tag),limit:gameRuleTarget(season,cgTarget)});
    }
    return {raids,games,missingRaid};
}
