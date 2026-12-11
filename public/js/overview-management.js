import {warAttackSlots} from './combat-statistics.js';
import {gameObservation,confirmedRaidMembers,liveRaidMetrics} from './event-evidence.js';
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
    // Full pre-event baseline and confirmed final reading; positive partial readings
    // show evidence of participation but incomplete zero readings remain unknown.
    if(!season?.end||!Array.isArray(roster))return null;
    const byTag=new Map((season.players||[]).map(p=>[p.tag,p]));
    let known=0,participated=0;
    for(const m of roster){
        const observed=gameObservation(byTag.get(m.tag),season);
        if(observed.participated!==null){known++;if(observed.participated)participated++;}
    }
    return {rate:known?participated/known:null,participated,known,total:roster.length};
}
export function inactivityAlerts(roster,evidence,data,now=Date.now()){
    if(!evidence)return [];
    return roster.flatMap(m=>{
        const a=activityState(m.tag,evidence[m.tag],data,now);
        return a.state==='flagged'?[{type:'inactive',count:1,names:[m.name],days:a.days,href:'#/members/'+encodeURIComponent(m.tag.replace(/^#/,'')),tone:'warning'}]:[];
    }).sort((a,b)=>b.days-a.days||a.names[0].localeCompare(b.names[0]));
}
export function managementAlerts(rows=[]){
    const byTag=new Map();
    for(const row of rows||[]){
        if(!row.tag||!row.requiresAction)continue;
        const old=byTag.get(row.tag);
        if(!old||recommendationPriority[row.recommendation]>recommendationPriority[old.recommendation])byTag.set(row.tag,row);
    }
    return [...byTag.values()].sort((a,b)=>recommendationPriority[b.recommendation]-recommendationPriority[a.recommendation]||String(a.name).localeCompare(String(b.name))).map(row=>({
        type:row.recommendation,tag:row.tag,count:1,names:[row.name],reasons:row.reasons||[],days:row.inactivity?.days,
        tone:['recruitKick','kickReview'].includes(row.recommendation)?'danger':'warning',href:'#/members/'+encodeURIComponent(row.tag.replace(/^#/,''))}));
}
export function currentAlerts({wars=[],raids=[],members=[],joinedAt={},activity=null,games=[],clanTag,rules=null},now=Date.now()){
    const alerts=[],seenWars=new Set();
    for(const w of wars){
        if(w.state!=='inWar'||warPhase(w,now)!=='inWar'||time(w.endTime)<=now)continue;
        const side=w.clan?.tag===clanTag?w.clan:w.opponent?.tag===clanTag?w.opponent:null;
        const key=[w.kind,w.endTime,...[w.clan?.tag,w.opponent?.tag].sort()].join('|');if(seenWars.has(key))continue;
        const {remaining,players}=warAttackSlots(w,side);
        if(!remaining||(side.stars===w.teamSize*3&&(w.kind!=='cwl'||rules?.missedCwl?.enabled===false)))continue;
        seenWars.add(key);
        const names=players?.filter(m=>m.remaining>0).map(m=>m.name)??[];
        alerts.push({type:'war',count:remaining,end:time(w.endTime),kind:w.kind,href:'#/wars/'+encodeURIComponent(w.id),names,tone:time(w.endTime)-now<6*3600000?'danger':'warning'});
    }
    const management=managementAlerts(activity);
    alerts.push(...management);
    const raid=raids.find(r=>r.state==='ongoing'&&time(r.startTime)<=now&&time(r.endTime)>now);
    if(raid&&time(raid.endTime)-now<=DAY&&confirmedRaidMembers(raid.members,raid.totalAttacks)){
        const missing=(liveRaidMetrics(raid,members)?.players||[]).filter(m=>m.remaining>0);
        if(missing.length)alerts.push({type:'raid',count:missing.length,names:missing.map(m=>m.name),end:time(raid.endTime),href:'#/raids/'+encodeURIComponent(raid.startTime),tone:'warning'});
    }
    const game=games.find(g=>!g.end&&time(g.start)<=now);
    if(game&&Array.isArray(game.players)){
        const byTag=new Map(game.players.map(p=>[p.tag,p]));
        // Only confirmed, observed zero progress; absent or partial records are unknown.
        const missing=members.filter(m=>{const p=byTag.get(m.tag);return p&&gameObservation(p,game).points===0&&time(p.startAt)<time(game.start)&&time(p.valueAt)>=time(game.start);});
        if(missing.length)alerts.push({type:'games',count:missing.length,names:missing.map(m=>m.name),href:'#/games',tone:'warning'});
    }
    const handled=new Set((activity||[]).filter(r=>r.requiresAction||r.activeWarningCount>0).map(r=>r.tag));
    const newcomers=members.filter(m=>!handled.has(m.tag)&&isNewMember(joinedAt[m.tag],now));
    if(newcomers.length)alerts.push({type:'new',count:newcomers.length,names:newcomers.map(m=>m.name),href:'#/members',tone:'info'});
    return alerts;
}
export function clanFeed(events,upgrades,wars,now=Date.now()){
    const members=(events||[]).filter(e=>['join','leave'].includes(e.type)).map(e=>({...e,at:time(e.date)}));
    const th=(upgrades||[]).filter(e=>valid(e.from)&&valid(e.to)&&e.to>e.from).map(e=>({...e,type:'upgrade',at:time(e.date)}));
    const finished=(wars||[]).filter(w=>['win','loss','draw'].includes(w.result)&&w.phase!=='preparation'&&w.phase!=='inWar').map(w=>({type:'war',at:time(w.endTime),...w}));
    return [...members,...th,...finished].filter(e=>Number.isFinite(e.at)&&e.at<=now&&e.at>=now-30*DAY).sort((a,b)=>b.at-a.at).slice(0,8);
}
