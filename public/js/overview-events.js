import {time} from './overview-management.js';
import {warPhase} from './util.js';

const count=n=>Number.isInteger(n)&&n>=0;
export function activeOverviewWars(wars,now=Date.now()){
    return (wars||[]).filter(w=>{
        if(!['preparation','inWar'].includes(w.state)||!Number.isFinite(time(w.endTime))||time(w.endTime)<=now)return false;
        return ['preparation','inWar'].includes(warPhase(w,now));
    }).sort((a,b)=>(warPhase(a,now)==='inWar'?0:1)-(warPhase(b,now)==='inWar'?0:1)||time(a.startTime)-time(b.startTime));
}
export function openWarAttacks(w,side='clan'){
    const limit=w.teamSize*(w.attacksPerMember??(w.kind==='cwl'?1:2)),used=w[side]?.attacks;
    return count(limit)&&limit>0&&count(used)&&used<=limit?limit-used:null;
}
export function overviewRaid(raids,now=Date.now()){
    const valid=(raids||[]).filter(r=>Number.isFinite(time(r.startTime))&&time(r.startTime)<=now);
    const live=valid.find(r=>r.state==='ongoing'&&time(r.endTime)>now);
    const raid=live||valid.filter(r=>r.state==='ended').sort((a,b)=>time(b.startTime)-time(a.startTime))[0];
    if(!raid)return null;
    const rows=raid.members,known=Array.isArray(rows)&&count(raid.totalAttacks)&&rows.every(r=>count(r.attacks))&&rows.reduce((n,r)=>n+r.attacks,0)===raid.totalAttacks;
    const active=known?rows.filter(r=>r.attacks>0):null;
    const limits=known&&rows.every(r=>count(r.attackLimit)&&count(r.bonusAttackLimit)&&r.attackLimit+r.bonusAttackLimit>=r.attacks);
    return {raid,live:!!live,participants:active?.length??null,remaining:limits?rows.reduce((n,r)=>n+r.attackLimit+r.bonusAttackLimit-r.attacks,0):null};
}
export function overviewGames(seasons,now=Date.now()){
    const valid=(seasons||[]).filter(s=>Number.isFinite(time(s.start))&&time(s.start)<=now);
    const live=valid.find(s=>!s.end);
    const season=live||valid.filter(s=>Number.isFinite(time(s.end))&&time(s.end)<=now).sort((a,b)=>time(b.start)-time(a.start))[0];
    if(!season)return null;
    const players=season.players;
    const known=Array.isArray(players)&&players.every(p=>count(p.value)&&count(p.startValue)&&p.value>=p.startValue);
    const points=known?players.reduce((n,p)=>n+p.value-p.startValue,0):null;
    return {season,live:!!live,points,participants:known?players.filter(p=>p.value>p.startValue).length:null};
}


/** Operational blocks precede contextual and historical data. */
export function overviewPriority({hasWar=false,management=false,raidLive=false,gamesLive=false}={}){
    const liveEvents=[...(raidLive?['raid']:[]),...(gamesLive?['games']:[])];
    const pastEvents=[...(!raidLive?['raid']:[]),...(!gamesLive?['games']:[])];
    return [
        ...(hasWar?['wars','roster']:[]),
        ...(management?['management']:[]),
        ...(liveEvents.length?['liveEvents']:[]),
        ...(!hasWar?['roster']:[]),
        'benchmark',
        ...(pastEvents.length?['pastEvents']:[]),
        ...(!hasWar?['wars']:[]),
        'development'
    ];
}
