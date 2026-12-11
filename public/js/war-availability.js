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
