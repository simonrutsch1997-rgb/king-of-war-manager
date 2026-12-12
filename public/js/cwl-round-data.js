import {forecastOpponent,seasonRoster,memberTh,reconcilePublishedRoster,registeredCwlRoster} from './cwl-planner.js';
import {cwlReleaseConfirmed} from './cwl-tactics.js';
import {roundComparison} from './views/cwlLineups.js';
import {warPhase} from './util.js';

const full=(list,size)=>Number.isInteger(size)&&size>0&&Array.isArray(list)&&list.length===size&&new Set(list.map(m=>m?.tag??m)).size===size;
export function resolveCwlRound({season,clan,round,published=null,forecast=null,now=Date.now()}){
    const war=season.wars.find(w=>w.clan?.tag===clan.tag&&w.round===round);
    const size=war?.teamSize||season.wars.find(w=>w.clan?.tag===clan.tag&&[15,30].includes(w.teamSize))?.teamSize||published?.teamSize||([15,30].includes(published?.lineups?.[round]?.length)?published.lineups[round].length:null);
    if(size)published=reconcilePublishedRoster(published,registeredCwlRoster(clan.tag,season.group),size,Object.fromEntries(season.wars.filter(w=>w.clan?.tag===clan.tag).map(w=>[w.round,w])));
    const phase=war?warPhase(war,now):season.state==='ended'?'unconfirmed':'future';
    const fixed=phase==='ended'||phase==='inWar'||phase==='unconfirmed';
    const actual=war?.clan?.members||[],actualEnemy=war?.opponent?.members||[];
    const registered=seasonRoster(clan,season);
    const roster=new Map([...registered,...actual].map(m=>[m.tag,m]));
    const planned=published?.lineups?.[round]||[];
    const released=full(planned,size)&&planned.every(t=>roster.has(t));
    const estimate=forecast?.dashboardLineups?.[round]||[];
    const sameAsActual=released&&full(actual,size)&&planned.every(t=>actual.some(m=>m.tag===t));
    const own=fixed||sameAsActual?actual:released?planned.map(t=>roster.get(t)):full(actual,size)?actual:estimate;
    const ownSource=fixed?(full(actual,size)?'actual':actual.length?'partial':'unknown'):sameAsActual?'actual':released?'released':full(actual,size)?'actual':own.length?'forecast':'unknown';
    const match=season.group?.schedule?.find(m=>m.round===round&&[m.clanTag,m.opponentTag].includes(clan.tag));
    const scheduled=match&&(match.clanTag===clan.tag?match.opponentTag:match.clanTag);
    const tactic=published?.tactics?.[round];
    const candidates=forecast?.rounds?.find(r=>r.round===round)?.opponents||[];
    const opponentTag=war?.opponent?.tag||scheduled||(!fixed&&(tactic?.opponentTag||candidates[0]?.tag));
    const group=season.group?.clans?.find(c=>c.tag===opponentTag);
    const opponent=war?.opponent?.tag?{...group,...war.opponent}:group||null;
    const estimated=!fixed&&group&&size?forecastOpponent(group,season.wars,size,round):[];
    const comparison=roundComparison({fixed,war,preserveOwnOrder:released,scenarios:opponent?[{...opponent,players:estimated}]:[]},own,size||Math.max(own.length,actualEnemy.length,estimated.length));
    const lineup=comparison.rows.flatMap(r=>r.ours?[r.ours.tag]:[]);
    const enemy=comparison.rows.flatMap(r=>r.enemy?[r.enemy]:[]);
    const confirmed=cwlReleaseConfirmed(war,published);
    const permitted=tactic&&(tactic.opponentTag??null)===(opponentTag??null)&&(confirmed||!fixed&&released);
    const effectiveTactic=permitted?{...tactic,confirmed,targets:Object.fromEntries(Object.entries(tactic.targets||{}).filter(([tag,target])=>lineup.includes(tag)&&enemy.some(e=>e.tag===target)))}:null;
    return {war,size,phase,fixed,opponent,comparison,own:comparison.rows.flatMap(r=>r.ours?[r.ours]:[]),enemy,lineup,roster,ownSource,enemySource:comparison.mode,tactic:effectiveTactic,confirmed,candidates,released,memberTh};
}
