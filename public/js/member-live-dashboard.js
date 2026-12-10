import {activeOverviewWars,overviewRaid,overviewGames} from './overview-events.js';
import {time} from './overview-management.js';
import {warPhase} from './util.js';
import {baseOwners,effectivePlan,targetsByAttacker,planApplies} from './warPlan.js';
import {recordedCombat} from './clan-benchmark.js';
const DAY=86400000;
export function personalMember(session,roster){
    return session&&!session.shared&&session.role!=='guest'&&session.tag?roster.find(m=>m.tag===session.tag)||null:null;
}
export function memberLiveTasks({tag,clanTag,wars=[],raids=[],games,plans={},plansState,now=Date.now()}){
    const tasks=[];
    for(const w of activeOverviewWars(wars,now)){
        if(w.clan?.tag!==clanTag)continue;
        const roster=w.clan.members,member=roster?.find(m=>m.tag===tag),phase=warPhase(w,now);
        const limit=w.attacksPerMember??(w.kind==='cwl'?1:2);
        const used=member&&(Array.isArray(member.attacks)||member.attacks==null)?member.attacks?.length||0:null;
        const known=Array.isArray(roster)&&roster.length===w.teamSize&&Number.isInteger(used)&&Number.isInteger(limit)&&limit>0&&used<=limit&&(!w.finalizedFromWarLog)&&(phase==='preparation'||(Number.isInteger(w.clan.attacks)&&roster.reduce((n,m)=>n+(m.attacks?.length||0),0)===w.clan.attacks));
        const complete=Array.isArray(roster)&&roster.length===w.teamSize;
        const plan=plansState==='ok'&&plans[w.id]&&!plans[w.id].frozen&&planApplies(w)&&complete&&w.opponent?.members?.length===w.teamSize?effectivePlan(plans[w.id]):null;
        const targets=member&&plan&&(!known||limit>used)?(targetsByAttacker(baseOwners(w,plan)).get(tag)||[]).filter(t=>!(member.attacks||[]).some(a=>a.defenderTag===t)).map(t=>w.opponent.members.find(m=>m.tag===t)).filter(Boolean):[];
        // CWL has its own lineup planner, not the regular-war target editor.
        // Show the mirror as a suggestion only, never as an administrator assignment.
        const mirror=w.kind==='cwl'&&member&&complete&&known&&limit>used&&w.opponent?.members?.length===w.teamSize
            ?w.opponent.members.find(e=>e.mapPosition===member.mapPosition):null;
        if(mirror)targets.push(mirror);
        tasks.push({suggested:!!mirror,type:w.kind==='cwl'?'CWL':'CW',phase,id:w.id,opponent:w.opponent?.name,round:w.round,selected:member?true:complete?false:null,remaining:known?limit-used:null,limit:known?limit:null,end:time(phase==='preparation'?w.startTime:w.endTime),targets,planKnown:!!plan});
    }
    const raid=overviewRaid(raids,now);
    if(raid?.live){
        const m=raid.raid.members?.find(x=>x.tag===tag),limit=m&&Number.isInteger(m.attackLimit)&&Number.isInteger(m.bonusAttackLimit)?m.attackLimit+m.bonusAttackLimit:null;
        const used=m&&Number.isInteger(m.attacks)&&m.attacks>=0?m.attacks:null;
        tasks.push({type:'raid',remaining:limit!=null&&used!=null&&used<=limit?limit-used:null,used,limit,end:time(raid.raid.endTime)});
    }
    const cg=overviewGames(games?.seasons,now);
    if(cg?.live){
        const p=cg.season.players?.find(x=>x.tag===tag);
        const points=p&&Number.isFinite(p.value)&&Number.isFinite(p.startValue)&&p.value>=p.startValue?p.value-p.startValue:null;
        tasks.push({type:'games',points,remaining:points==null?null:Math.max(0,4000-points),limit:4000,end:NaN});
    }
    return tasks;
}
export function memberCombatPeriods({tag,clanTag,wars=[],archiveWars=[],now=Date.now()}){
    const own=wars.filter(w=>w.clan?.tag===clanTag).map(w=>({...w,clan:{...w.clan,members:w.clan.members?.filter(m=>m.tag===tag)}}));
    const archive=archiveWars.filter(w=>w.tag===tag&&w.clan===clanTag);
    const range=(from,to,kind)=>recordedCombat(own.filter(w=>time(w.endTime)>from&&time(w.endTime)<=to),clanTag,kind,archive.filter(w=>time(w.date)>from&&time(w.date)<=to),to);
    return ['cw','cwl'].map(kind=>({kind,current:range(now-90*DAY,now,kind),previous:range(now-180*DAY,now-90*DAY,kind)}));
}
