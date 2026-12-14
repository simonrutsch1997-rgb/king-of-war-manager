import {warPhase} from './util.js';

/** Only a complete, matching current clan roster can establish absence.
 * War roster and attack obligations remain intact, including after departure. */
export function absentWarMembers(war,clan){
    const absent=new Set();
    if(!clan?.tag||clan.tag!==war.clan?.tag||
       !Array.isArray(clan.memberList)||!Number.isInteger(clan.members)||clan.memberList.length!==clan.members)return absent;
    const present=new Set(clan.memberList.map(m=>m.tag));
    if(present.has(undefined)||present.has(null)||present.size!==clan.members)return absent;
    for(const m of war.clan.members||[])if(m.tag&&!present.has(m.tag))absent.add(m.tag);
    return absent;
}


// Only active wars affect current attack planning and simulation.
export function departedWarMembers(war,clan,now=Date.now()){
    return ['preparation','inWar'].includes(warPhase(war,now))
        ?absentWarMembers(war,clan):new Set();
}

/** A league departure is a season-wide condition, even before a round is drawn.
 * Use the registered roster plus actual and published lineups, never the
 * optimizer's choice of players for a single upcoming round. */
export function absentCwlPlayers(season,clan,published=null){
    const participants=new Map();
    const add=m=>{
        if(!m?.tag)return;
        const old=participants.get(m.tag);
        const hall=m.townhallLevel??m.townHallLevel??m.th;
        participants.set(m.tag,{
            tag:m.tag,
            name:m.name||old?.name||m.tag,
            townhallLevel:Number.isInteger(hall)&&hall>0?hall:old?.townhallLevel
        });
    };
    const registered=season?.group?.clans?.find(c=>c.tag===clan?.tag)?.members||[];
    registered.forEach(add);
    const wars=(season?.wars||[]).filter(w=>w.clan?.tag===clan?.tag)
        .sort((a,b)=>(a.round??0)-(b.round??0));
    for(const war of wars)(war.clan.members||[]).forEach(add);
    for(const tag of Object.values(published?.lineups||{}).flat())if(!participants.has(tag))add({tag});
    const absent=absentWarMembers({clan:{tag:clan?.tag,members:[...participants.values()]}},clan);
    return [...participants.values()].filter(m=>absent.has(m.tag));
}

import {absenceAt} from './assessment-window.js';
export function unavailableForPlan(war,clan,availability,now=Date.now()){
    const unavailable=departedWarMembers(war,clan,now);
    if(['preparation','inWar'].includes(warPhase(war,now)))for(const m of war.clan?.members||[]){
        if(absenceAt(availability?.absences,m.tag,war.startTime))unavailable.add(m.tag);
    }
    return unavailable;
}
