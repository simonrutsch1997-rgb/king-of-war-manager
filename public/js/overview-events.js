import {warAttackSlots} from './combat-statistics.js';
import {raidTotals,gameTotals,gameObservation} from './event-evidence.js';
import {warPhase,parseCoc} from './util.js';
const time=s=>typeof s==='string'?(/^\d{8}T/.test(s)?+parseCoc(s):Date.parse(s)):NaN;

export function activeOverviewWars(wars,now=Date.now(),clanTag=null){
    const active=(wars||[]).filter(w=>{
        if(clanTag&&w.clan?.tag!==clanTag)return false;
        if(!['preparation','inWar'].includes(w.state)||!Number.isFinite(time(w.endTime))||time(w.endTime)<=now)return false;
        return ['preparation','inWar'].includes(warPhase(w,now));
    }).sort((a,b)=>(warPhase(a,now)==='inWar'?0:1)-(warPhase(b,now)==='inWar'?0:1)||time(a.startTime)-time(b.startTime));
    // CWL and /currentwar can describe the same battle with different IDs.
    const cwl=active.filter(w=>w.kind==='cwl');
    const seen=new Set(),regularClans=new Set();
    return active.filter(w=>{
        const own=w.clan?.tag||clanTag||'',key=w.kind==='cwl'?own+'|'+(w.season&&w.round?w.season+'|'+w.round:w.id):own+'|'+w.id;
        if(seen.has(key))return false;
        if(w.kind!=='cwl'){
            if(regularClans.has(own)||cwl.some(c=>c.clan?.tag===w.clan?.tag&&c.opponent?.tag===w.opponent?.tag&&time(c.startTime)===time(w.startTime)))return false;
            regularClans.add(own);
        }
        seen.add(key);return true;
    });
}
export function openWarAttacks(w,side='clan'){
    return warAttackSlots(w,w[side]).remaining;
}
export function overviewRaid(raids,now=Date.now()){
    const valid=(raids||[]).filter(r=>Number.isFinite(time(r.startTime))&&time(r.startTime)<=now);
    const live=valid.find(r=>r.state==='ongoing'&&time(r.endTime)>now);
    const raid=live||valid.filter(r=>r.state==='ended'&&time(r.endTime)<=now).sort((a,b)=>time(b.startTime)-time(a.startTime))[0];
    if(!raid)return null;
    const {participants,remaining,used,available}=raidTotals(raid);
    return {raid,live:!!live,participants,remaining,used,available};
}
export function overviewGames(seasons,now=Date.now()){
    const valid=(seasons||[]).filter(s=>Number.isFinite(time(s.start))&&time(s.start)<=now);
    const live=valid.find(s=>!s.end);
    const season=live||valid.filter(s=>Number.isFinite(time(s.end))&&time(s.end)<=now).sort((a,b)=>time(b.start)-time(a.start))[0];
    if(!season)return null;
    const {points,participants}=gameTotals(season);
    return {season,live:!!live,points,participants,partial:!season.players?.length||season.players.some(p=>p.continuous===false||!live&&!gameObservation(p,season).complete)};
}


/** Operational blocks precede contextual and historical data. */
export function overviewPriority({hasWar=false,management=false,raidLive=false,gamesLive=false}={}){
    const liveEvents=[...(raidLive?['raid']:[]),...(gamesLive?['games']:[])];
    const pastEvents=[...(!raidLive?['raid']:[]),...(!gamesLive?['games']:[])];
    return [
        ...(management?['management']:[]),
        ...(hasWar?['wars']:[]),
        ...(liveEvents.length?['liveEvents']:[]),
        'development',
        'roster',
        ...(pastEvents.length?['pastEvents']:[]),
        'benchmark'
    ];
}
