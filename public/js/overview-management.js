import {absenceAt} from './assessment-window.js';
import {activeOverviewWars} from './overview-events.js';
import {effectivePlan,planApplies} from './warPlan.js';
import {managementNotification,notificationIdentity} from './notification-policy.js';
import {warAttackSlots} from './combat-statistics.js';
import {gameObservation,gameBaselineKnown,gameEventSummary,confirmedRaidMembers,liveRaidMetrics} from './event-evidence.js';
/** Aggregation for the overview. Use recorded event totals and explicit denominators. */
import {parseCoc,warPhase} from './util.js';
import {attackUsageRows,averageAttackUsage} from './attack-usage.js';
import {activityState} from './member-activity.js';
import {isNewMember} from './member-new.js';
import {recommendationPriority} from './management-policy.js';
const DAY=86400000;
export const time=s=>typeof s==='string'?(/^\d{8}T/.test(s)?+parseCoc(s):Date.parse(s)):NaN;
const valid=n=>Number.isInteger(n)&&n>=0;
const day=t=>new Date(t).toISOString().slice(0,10);
const startWeek=t=>{const d=new Date(t);d.setUTCHours(0,0,0,0);d.setUTCDate(d.getUTCDate()-((d.getUTCDay()+6)%7));return +d;};
const mean=a=>a.length?a.reduce((n,x)=>n+x,0)/a.length:null;
const knownRate=n=>Number.isFinite(n)&&n>=0&&n<=1;
export const statusKeys=['active','review','violation','grace','unknown','unrated'];

export function summaryRates(wars,log,tag,raidRows,now=Date.now()){
    const all=attackUsageRows(wars,log,tag).filter(r=>time(r.endTime)<=now);
    const cw=all.filter(r=>r.kind==='regular'),cwl=all.filter(r=>r.kind==='cwl');
    const recent=cw.filter(r=>time(r.endTime)>=now-30*DAY), raids=(raidRows||[]).filter(r=>time(r.endTime||r.startTime)<=now&&(knownRate(r.participationRate)||knownRate(r.cohortAttackUsage)));
    const recentRaids=raids.filter(r=>knownRate(r.participationRate)&&time(r.endTime||r.startTime)>=now-30*DAY);
    return {cw:averageAttackUsage(recent),cwl:averageAttackUsage(cwl.filter(r=>time(r.endTime)>=now-30*DAY)),raid:{rate:mean(recentRaids.map(r=>r.participationRate)),count:recentRaids.length},cwRows:cw,cwlRows:cwl,raidRows:raids};
}
export function weeklyPerformance(cws,raids,now=Date.now(),weeks=12,cwls=[]){
    const first=startWeek(now)-(weeks-1)*7*DAY;
    const rows=Array.from({length:weeks},(_,i)=>({date:day(first+i*7*DAY),cw:[],cwl:[],raid:[]}));
    for(const [list,kind,field,rate] of [[cws,'cw','endTime','rate'],[cwls,'cwl','endTime','rate'],[raids,'raid','startTime','participationRate']])
        for(const r of list){const t=time(r[field]),index=(startWeek(t)-first)/(7*DAY);if(t<=now&&knownRate(r[rate])&&rows[index])rows[index][kind].push(r[rate]);}
    return rows.map(r=>({date:r.date,cw:mean(r.cw),cwl:mean(r.cwl),raid:mean(r.raid),cwCount:r.cw.length,cwlCount:r.cwl.length,raidCount:r.raid.length}));
}
export function activitySummary(rows){
    if(!Array.isArray(rows))return null;
    const counts=Object.fromEntries(statusKeys.map(k=>[k,rows.filter(r=>r.status===k).length]));
    return {counts,total:rows.length};
}
export function cgParticipation(season,roster){
    if(!season?.end||season.endConfirmed===false)return null;
    const summary=gameEventSummary(season,roster);
    return summary.rosterCount==null?null:{rate:summary.participation,participated:summary.playedEligible,known:summary.knownEligible,total:summary.rosterCount};
}
export function cgHistory(seasons=[],now=Date.now()){
    return seasons.filter(s=>time(s.end)<=now&&time(s.end)>=now-360*DAY).map(s=>({end:s.end,participation:cgParticipation(s)})).filter(r=>r.participation).sort((a,b)=>time(b.end)-time(a.end));
}
export function inactivityAlerts(roster,evidence,data,now=Date.now()){
    if(!evidence)return [];
    return roster.flatMap(m=>{
        const a=activityState(m.tag,evidence[m.tag],data,now);
        return a.state==='flagged'?[{type:'inactive',count:1,names:[m.name],days:a.days,href:'#/members/'+encodeURIComponent(m.tag.replace(/^#/,'')),tone:'warning'}]:[];
    }).sort((a,b)=>b.days-a.days||a.names[0].localeCompare(b.names[0]));
}
export function managementAlerts(rows=[],{joinedAt={},records=[],history=[]}={}){
    const byTag=new Map();
    for(const row of rows||[]){
        if(!row.tag||!row.requiresAction)continue;
        const old=byTag.get(row.tag);
        if(!old||recommendationPriority[row.recommendation]>recommendationPriority[old.recommendation])byTag.set(row.tag,row);
    }
    return [...byTag.values()].sort((a,b)=>recommendationPriority[b.recommendation]-recommendationPriority[a.recommendation]||String(a.name).localeCompare(String(b.name))).map(row=>({
        notification:managementNotification(row,joinedAt[row.tag],records,history),type:row.recommendation,tag:row.tag,count:1,names:[row.name],reasons:row.reasons||[],days:row.inactivity?.days,
        tone:['recruitKick','kickReview'].includes(row.recommendation)?'danger':'warning',href:'#/members/'+encodeURIComponent(row.tag.replace(/^#/,''))}));
}
// The HTTP request may succeed with a cached snapshot after a collector error.
export function notificationSources(available={},status={}){
    const steps=status?.lastCollect?.steps||{},healthy=k=>!String(steps[k]||'').startsWith('error');
    return {clan:available.clan!==false&&healthy('clan'),wars:available.wars!==false&&healthy('currentWar'),cwl:available.cwl!==false&&healthy('cwl'),raids:available.raids!==false&&healthy('raids'),games:available.games!==false&&healthy('games'),history:available.history!==false};
}
export function currentAlerts({wars=[],raids=[],members=[],joinedAt={},activity=null,games=[],clanTag,rules=null,notificationRecords=[],monitorHistory=[],warPlans=null,sources={}},now=Date.now()){
    const alerts=[];
    for(const w of activeOverviewWars(wars.filter(w=>sources[w.kind==='cwl'?'cwl':'wars']!==false),now,clanTag)){
        const end=time(w.endTime),live=w.state==='inWar'&&warPhase(w,now)==='inWar';
        const {remaining,players}=warAttackSlots(w,w.clan);
        if(live&&remaining>0&&end-now<=12*3600000&&!(w.kind==='cwl'&&w.clan.stars===w.teamSize*3&&(rules?.rules??rules)?.missedCwl?.enabled===false)){
            const names=players?.filter(m=>m.remaining>0).map(m=>m.name)??[];
            alerts.push({type:'war',count:remaining,end,kind:w.kind,href:w.kind==='cwl'&&w.season&&w.round?'#/cwl/rounds/'+encodeURIComponent(w.season)+'/'+w.round:'#/wars/'+encodeURIComponent(w.id),names,tone:end-now<6*3600000?'danger':'warning'});
        }
        if(warPlans&&planApplies(w)&&warAttackSlots(w,w.clan,{preparation:!live}).players&&warAttackSlots(w,w.opponent,{preparation:!live}).players&&(!live||remaining>0)){
            const plan=effectivePlan(warPlans.plans?.[w.id],warPlans.defaults);
            if(!plan.saved&&(plan.rules.firstAttack==='assigned'||plan.rules.secondAttack==='assigned')&&(!live||plan.rules.liveEdits!=='never'))
                alerts.push({type:'cwPlan',count:1,end,kind:w.kind,names:[w.opponent.name||w.opponent.tag],href:'#/wars/plan',tone:live?'danger':'warning'});
        }
    }
    const management=managementAlerts(sources.clan===false?[]:activity,{joinedAt,records:notificationRecords,history:monitorHistory});
    alerts.push(...management);
    const eligible=(m,start)=>{
        const joined=joinedAt[m.tag];
        if(absenceAt(warPlans?.availability?.absences,m.tag,start))return false;
        return !joined||joined.beforeTracking||time(start)>=time(joined.date)+(rules?.graceDays||0)*DAY;
    };
    const raid=raids.find(r=>r.state==='ongoing'&&time(r.startTime)<=now&&time(r.endTime)>now);
    if(sources.clan!==false&&sources.raids!==false&&raid&&time(raid.endTime)-now<=DAY&&confirmedRaidMembers(raid.members,raid.totalAttacks)){
        const missing=(liveRaidMetrics(raid,members)?.players||[]).filter(m=>m.remaining>0&&eligible(m,raid.startTime));
        if(missing.length)alerts.push({type:'raid',count:missing.length,names:missing.map(m=>m.name),end:time(raid.endTime),href:'#/raids/'+encodeURIComponent(raid.startTime),tone:time(raid.endTime)-now<6*3600000?'danger':'warning'});
    }
    // Clan Games are inferred from achievement changes. No confirmed end
    // timestamp is exposed for an ongoing event. Do not invent a deadline or
    // raise urgent reminders based on partial points. Progress stays in the event card.
    const game=games.find(g=>!g.end&&time(g.start)<=now);
    const target=(rules?.rules??rules)?.games;
    if(sources.clan!==false&&sources.games!==false&&game&&target?.enabled&&Number.isFinite(target.value)&&target.value>0&&Array.isArray(game.players)&&now-time(game.start)>=2*DAY){
        const byTag=new Map(game.players.map(p=>[p.tag,p]));
        // Conservative, non-urgent reminder only for observed zero progress
        // with a pre-event baseline and a recent (within 24h) valid reading.
        const missing=members.filter(m=>{const p=byTag.get(m.tag);return eligible(m,game.start)&&p&&gameObservation(p,game).points===0&&gameBaselineKnown(p,game)&&time(p.valueAt)>=Math.max(time(game.start),now-DAY)&&time(p.valueAt)<=now;});
        if(missing.length)alerts.push({type:'games',count:missing.length,names:missing.map(m=>m.name),href:'#/games',tone:'info'});
    }
    const handled=new Set((activity||[]).filter(r=>r.requiresAction||r.activeWarningCount>0).map(r=>r.tag));
    const newcomers=sources.clan===false||sources.history===false?[]:members.filter(m=>!handled.has(m.tag)&&isNewMember(joinedAt[m.tag],now));
    for(const m of newcomers)alerts.push({type:'new',count:1,names:[m.name],notification:notificationIdentity('new',m.tag,[joinedAt[m.tag].date]),href:'#/members/'+encodeURIComponent(m.tag.replace(/^#/,'')),tone:'info'});
    return alerts;
}
export function clanFeed(events,upgrades,wars,now=Date.now()){
    const members=(events||[]).filter(e=>['join','leave'].includes(e.type)).map(e=>({...e,at:time(e.date)}));
    const th=(upgrades||[]).filter(e=>valid(e.from)&&valid(e.to)&&e.to>e.from).map(e=>({...e,type:'upgrade',at:time(e.date)}));
    const finished=(wars||[]).filter(w=>!w.aggregate&&['win','loss','draw'].includes(w.result)&&w.phase!=='preparation'&&w.phase!=='inWar').map(w=>({type:'war',at:time(w.endTime),...w}));
    return [...members,...th,...finished].filter(e=>Number.isFinite(e.at)&&e.at<=now&&e.at>=now-30*DAY).sort((a,b)=>b.at-a.at).slice(0,8);
}
