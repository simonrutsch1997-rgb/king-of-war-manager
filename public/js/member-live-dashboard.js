import {resolveCwlRound} from './cwl-round-data.js';
import {resolveCwSlot,liveRecommendations} from './cw-live-targets.js';
import {attackSlots} from './war-slots.js';
import {memberOdds} from './predict.js';
import {forecastOpponent,memberTh} from './cwl-planner.js';
import {cwlReleaseConfirmed} from './cwl-tactics.js';
import {warAttackSlots} from './combat-statistics.js';
import {gameObservation,liveRaidMetrics,GAME_BONUS_POINTS} from './event-evidence.js';
import {activeOverviewWars,overviewRaid,overviewGames} from './overview-events.js';
import {time} from './overview-management.js';
import {warPhase} from './util.js';
import {effectivePlan,planApplies} from './warPlan.js';
import {recordedCombat} from './clan-benchmark.js';
const DAY=86400000;
export function personalMember(session,roster){
    return session&&session.role!=='guest'&&session.tag?.startsWith('#')?roster.find(m=>m.tag===session.tag)||null:null;
}
export function memberLiveTasks({tag,clanTag,wars=[],seasons=[],raids=[],games,plans={},cwlPublished={},plansState,now=Date.now()}){
    const tasks=[];
    for(const w of activeOverviewWars([...new Map([...seasons.flatMap(s=>s.wars||[]),...wars].map(w=>[w.id,w])).values()],now,clanTag)){
        if(w.clan?.tag!==clanTag)continue;
        const roster=w.clan.members,member=roster?.find(m=>m.tag===tag),phase=warPhase(w,now);
        const slots=warAttackSlots(w,w.clan,{preparation:phase==='preparation'});
        const limit=slots.limit, personal=slots.players?.find(m=>m.tag===tag), known=!!personal;
        const used=known?limit-personal.remaining:null;
        const complete=Array.isArray(roster)&&roster.length===w.teamSize;
        const plan=plansState==='ok'&&plans[w.id]?.slots&&!plans[w.id].frozen&&planApplies(w)&&complete&&w.opponent?.members?.length===w.teamSize?effectivePlan(plans[w.id]):null;
        let targets=[],targetSlots=[];
        if(w.kind!=='cwl'&&member&&plan&&known&&limit>used){
            const slots=attackSlots(w,plan);
            let recommendations=new Map();try{recommendations=liveRecommendations(w,plan,memberOdds(w),now);}catch{}
            targetSlots=Array.from({length:limit-used},(_,i)=>{
                const result=resolveCwSlot(w,member,plan,slots,recommendations,used+i,now);
                return {slot:used+i+1,tag:result.id,confirmed:!result.allowed.free&&!result.allowed.uncertain,suggested:!!result.rec&&result.id===result.rec.target,free:result.allowed.free};
            });
            targets=targetSlots.filter(x=>x.tag).map(x=>w.opponent.members.find(m=>m.tag===x.tag)).filter(Boolean);
        }
        const release=w.kind==='cwl'?cwlPublished[String(w.season).slice(0,7)]?.published:null;
        const season=seasons.find(s=>s.season===w.season);
        const data=w.kind==='cwl'&&season?.group?resolveCwlRound({season:{...season,wars:[w,...season.wars.filter(x=>x.id!==w.id)]},clan:{tag:clanTag,memberList:roster||[]},round:w.round,published:release,now}):null;
        const tactic=data?data.tactic:release?.tactics?.[w.round],released=data?data.lineup:release?.lineups?.[w.round];
        const matching=data?data.confirmed:cwlReleaseConfirmed(w,release);
        const lineupProvisional=phase==='preparation'&&(data?data.ownSource==='released':released?.length===w.teamSize&&!matching);
        const provisional=phase==='preparation'&&(data?!!tactic&&!matching:lineupProvisional&&tactic?.opponentTag===w.opponent?.tag);
        const selected=data?data.lineup.includes(tag)?true:data.lineup.length===data.size?false:null:lineupProvisional?released.includes(tag):member?true:complete?false:null;
        const ownOrder=(roster||[]).slice().sort((a,b)=>(a.mapPosition??Infinity)-(b.mapPosition??Infinity));
        const groupOpponent=season?.group?.clans?.find(c=>c.tag===w.opponent?.tag);
        const estimatedEnemy=w.kind==='cwl'&&phase==='preparation'&&w.opponent?.members?.length!==w.teamSize&&groupOpponent?forecastOpponent(groupOpponent,season.wars,w.teamSize,w.round).sort((a,b)=>b.th-a.th).map((m,i)=>({...m,townhallLevel:memberTh(m),mapPosition:i+1})):[];
        const enemyOrder=data?data.comparison.rows.filter(r=>r.enemy).map(r=>({...r.enemy,mapPosition:r.position})): (estimatedEnemy.length===w.teamSize?estimatedEnemy:w.opponent?.members||[]).slice().sort((a,b)=>(a.mapPosition??Infinity)-(b.mapPosition??Infinity));
        const index=data?(data.comparison.rows.find(r=>r.ours?.tag===tag)?.position??0)-1:lineupProvisional?released.indexOf(tag):ownOrder.findIndex(m=>m.tag===tag);
        const position=index>=0?index+1:null;
        const done=known&&limit===used&&!lineupProvisional;
        const target=(matching||provisional)&&released?.includes(tag)&&tactic?.strategy!=='free'?enemyOrder.find(e=>e.tag===tactic?.targets?.[tag]):null;
        const canSuggest=selected===true&&!done&&(w.kind==='cwl'||!plan&&known&&used===0)&&enemyOrder.length===w.teamSize;
        const explicitFree=(matching||provisional)&&tactic?.strategy==='free';
        const mirror=canSuggest&&!explicitFree&&(!(matching||provisional)||tactic?.strategy==='mirror')&&position!=null?(data?enemyOrder.find(e=>e.mapPosition===position):enemyOrder[index]):null;
        // A sparse official map position may refer to the full season roster; use the actual lineup order.
        if(target&&!done)targets.push(target);
        else if(mirror)targets.push(mirror);
        const actualTargets=(member?.attacks||[]).map(a=>enemyOrder.find(e=>e.tag===a.defenderTag)).filter(Boolean);
        tasks.push({suggested:!!mirror||lineupProvisional||!!estimatedEnemy.length,cwlBinding:!!target&&matching&&tactic.binding,type:w.kind==='cwl'?'CWL':'CW',phase,id:w.id,opponent:w.opponent?.name,round:w.round,selected,position,own:data?.own.find(m=>m.tag===tag)||member||season?.group?.clans?.find(c=>c.tag===clanTag)?.members?.find(m=>m.tag===tag)||null,war:w,remaining:lineupProvisional&&selected?1:known?limit-used:null,limit:lineupProvisional&&selected?1:known?limit:null,end:time(phase==='preparation'?w.startTime:w.endTime),targets,targetSlots,actualTargets,planKnown:!!plan||!!matching||!!provisional});

    }
    const raid=overviewRaid(raids,now);
    if(raid?.live){
        const evidence=liveRaidMetrics(raid.raid,[{tag}])?.players[0];
        const used=evidence?.attacks??null,limit=evidence?.limit??null;
        tasks.push({type:'raid',remaining:limit!=null&&used!=null&&used<=limit?limit-used:null,used,limit,end:time(raid.raid.endTime)});
    }
    const cg=overviewGames(games?.seasons,now);
    if(cg?.live){
        const p=cg.season.players?.find(x=>x.tag===tag);
        const points=gameObservation(p,cg.season).points;
        tasks.push({type:'games',points,remaining:points==null?null:Math.max(0,GAME_BONUS_POINTS-points),limit:GAME_BONUS_POINTS,end:NaN});
    }
    return tasks;
}
export function memberCombatPeriods({tag,clanTag,wars=[],archiveWars=[],now=Date.now()}){
    const own=wars.filter(w=>w.clan?.tag===clanTag).map(w=>({...w,clan:{...w.clan,members:w.clan.members?.filter(m=>m.tag===tag)}}));
    const archive=archiveWars.filter(w=>w.tag===tag&&w.clan===clanTag);
    const range=(from,to,kind)=>recordedCombat(own.filter(w=>time(w.endTime)>from&&time(w.endTime)<=to),clanTag,kind,archive.filter(w=>time(w.date)>from&&time(w.date)<=to),to);
    return ['cw','cwl'].map(kind=>({kind,current:range(now-90*DAY,now,kind),previous:range(now-180*DAY,now-90*DAY,kind)}));
}
