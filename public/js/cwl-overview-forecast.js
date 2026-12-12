import {cwlReleaseConfirmed} from './cwl-tactics.js';
import {roundComparison} from './views/cwlLineups.js';
import {seasonRoster,seasonRounds,makeCwlRating,competitiveBaseline,reconcilePublishedRoster,registeredCwlRoster} from './cwl-planner.js';
import {simulateCwl} from './cwl-simulation.js';

// Overview does not depend on private planner access or an existing saved plan.
export function forecastCwlOverview({season,clan,historyWars=[],archiveWars=[],matchupProfiles=[],now=Date.now(),sims=1200,detailRound=null,published=null}){
    const ownTag=clan.tag;
    const teamSize=season.wars.find(w=>w.ours&&[15,30].includes(w.teamSize))?.teamSize;
    if(!teamSize)return {reason:'No confirmed CWL team size yet.'};
    published=reconcilePublishedRoster(published,registeredCwlRoster(ownTag,season.group),teamSize,Object.fromEntries(season.wars.filter(w=>w.clan?.tag===ownTag).map(w=>[w.round,w])));
    const roster=seasonRoster(clan,season);
    const cutoff=new Date(now).toISOString().replace(/[-:]/g,'');
    const {rating}=makeCwlRating([...historyWars,...(season.wars||[])],ownTag,cutoff,roster,archiveWars,{matchupProfiles,clanForm:true});
    const rounds=seasonRounds(season,ownTag,teamSize,roster);
    const lineups=Object.fromEntries(rounds.map(r=>[r.round,r.fixed?r.actual:published?.lineups?.[r.round]?.length===teamSize&&new Set(published.lineups[r.round]).size===teamSize&&published.lineups[r.round].every(t=>roster.some(m=>m.tag===t))?published.lineups[r.round]:r.war?.state==='preparation'&&r.actual.length===teamSize?r.actual:competitiveBaseline(roster,r,teamSize,rating).baseline]));
    const round=rounds.find(r=>r.round===detailRound);
    const detail=round?{round,planned:roster.filter(m=>lineups[detailRound]?.includes(m.tag)),teamSize}:null;
    const tactics=Object.fromEntries(rounds.filter(r=>published?.tactics?.[r.round]&&(!r.fixed||cwlReleaseConfirmed(r.war,published))&&published.lineups?.[r.round]?.length===teamSize&&published.lineups[r.round].every(t=>lineups[r.round].includes(t))).map(r=>[r.round,published.tactics[r.round]]));
    const tactic=tactics[detailRound];
    const comparison=detail?roundComparison(round,detail.planned,teamSize,tactic?.opponentTag):null;
    if(comparison&&tactic){
        const enemies=comparison.rows.map(r=>r.enemy).filter(Boolean);
        comparison.strategy=tactic.strategy;
        comparison.rows=comparison.rows.map(r=>({...r,enemy:tactic.strategy==='free'?null:(tactic.opponentTag===comparison.opponent?.tag&&enemies.find(e=>e.tag===tactic.targets?.[r.ours?.tag]))||(tactic.strategy==='mirror'?r.enemy:null)}));
    }
    const detailPairs=comparison?.rows.filter(r=>r.ours&&r.enemy).map(r=>({ours:r.ours,enemy:r.enemy,enemyClan:comparison.opponent?.tag}))||[];
    const result=simulateCwl({season,ownTag,roster,lineups,teamSize,historyWars,archiveWars,matchupProfiles,now,sims,detailPairs,tactics});
    result.dashboardLineups=Object.fromEntries(rounds.map(r=>[r.round,roster.filter(m=>lineups[r.round]?.includes(m.tag)).map(m=>({tag:m.tag,name:m.name,townHallLevel:m.th}))]));
    if(detail)result.detail={...detail,comparison};
    return result;
}
