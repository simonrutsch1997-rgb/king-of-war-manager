import {combineCombatEvidence} from './combat-evidence.js';
import {raidUsage,raidPlayerEvidence,gameObservation,gameRuleTarget} from './event-evidence.js';
import {attackStatistics,combatStatistics,knownParticipation,validCombatAttack,confirmedWarSide,nominalCombatEvidence} from './combat-statistics.js';
/** Pure profile aggregates. Observations, not projected skill or inferred absences. */
import {parseCoc} from './util.js';
import {completeWar} from './matchup-history.js';
const DAY=86400000;
export const dateMs=s=>typeof s==='string'?(/^\d{8}T/.test(s)?+parseCoc(s):Date.parse(s)):NaN;
const day=s=>Number.isFinite(dateMs(s))?new Date(dateMs(s)).toISOString().slice(0,10):null;
const valid=n=>Number.isFinite(n);
const count=n=>Number.isInteger(n)&&n>=0;
const average=(a,key)=>a.length?a.reduce((n,r)=>n+r[key],0)/a.length:null;
const type=w=>w.kind==='cwl'||w.kind==='CWL'?'CWL':'CW';
const th=m=>m?.townhallLevel??m?.townHallLevel;
const attackValid=validCombatAttack;
export function localRows(wars,tag){
    const rows=[];
    for(const w of wars){
        if(w.state!=='warEnded'||w.finalizedFromWarLog)continue;
        const side=[w.clan,w.opponent].find(s=>s?.members?.some(m=>m.tag===tag));
        if(!side)continue;
        const other=side===w.clan?w.opponent:w.clan, m=side.members.find(m=>m.tag===tag);
        if(!other?.tag||!side.tag)continue;
        const full=confirmedWarSide(w,side);
        const attacks=(m.attacks||[]).map(a=>({date:w.endTime,clan:side.tag,enemy:other.tag,kind:type(w),th:th(m),target:th(other.members?.find(t=>t.tag===a.defenderTag)),stars:a.stars,destruction:a.destructionPercentage,order:a.order,defender:a.defenderTag}));
        const defenses=(other.members||[]).flatMap(x=>(x.attacks||[]).filter(a=>a.defenderTag===tag).map(a=>({date:w.endTime,clan:other.tag,enemy:side.tag,kind:type(w),stars:a.stars,destruction:a.destructionPercentage,order:a.order,defender:tag})));
        const used=attacks.length, apm=w.attacksPerMember??(type(w)==='CWL'?1:2);
        rows.push({date:w.endTime,clan:side.tag,enemy:other.tag,kind:type(w),th:th(m),used:full?used:null,available:full?apm:null,usageAvailable:full?apm:null,attacks,defenses,round:w.round,season:w.season,localComplete:full});
    }
    return rows;
}
export function profileDashboard(data,{days=90,kind='all',scope='own',now=Date.now()}={}){
    const {tag,clan,daily=[],wars:inputWars=[],archive,archiveWars=[],raids=[],games,memberDates=[],cgTarget=null}=data;
    const wars=[...new Map(inputWars.map(w=>[w.id??[w.clan?.tag,w.opponent?.tag,w.endTime].join('|'),w])).values()];
    const from=days==='all'?-Infinity:now-Number(days)*DAY;
    const inRange=s=>dateMs(s)>=from&&dateMs(s)<=now;
    const matches=w=>(kind==='all'||w.kind===kind)&&(scope==='all'||w.clan===clan)&&inRange(w.date);
    const local=localRows(wars,tag);
    const appearances=nominalCombatEvidence(combineCombatEvidence(tag,[...archiveWars.filter(w=>w.tag===tag),...(archive?.appearances||[])],local,archive?.attacks?.items||[])).filter(matches).sort((a,b)=>dateMs(a.date)-dateMs(b.date));
    const attacks=appearances.flatMap(w=>(w.attacks||[]).filter(attackValid).map(a=>({...a,date:w.date,clan:w.clan,enemy:w.enemy,kind:w.kind})));
    attacks.sort((a,b)=>dateMs(a.date)-dateMs(b.date));
    const known=appearances.filter(knownParticipation);
    const {knownUsed:used,available}=combatStatistics(appearances);
    const defenses=appearances.flatMap(w=>(w.defenses||[]).filter(attackValid).map(a=>({...a,date:w.date})));
    const metrics=attackStatistics(attacks), stars=metrics.distribution;
    const byGap=new Map();
    for(const a of attacks)if(Number.isInteger(a.th)&&Number.isInteger(a.target)){
        const gap=a.target-a.th, list=byGap.get(gap)||[];list.push(a);byGap.set(gap,list);
    }
    const matchups=[...byGap].sort((a,b)=>a[0]-b[0]).map(([gap,a])=>({gap,n:a.length,stars:average(a,'stars'),destruction:average(a,'destruction')}));
    const rosterDays=new Set(daily.map(d=>d.date)), snapshotDays=new Set(memberDates);
    const raidRows=raids.filter(r=>r.state==='ended'&&inRange(r.endTime)).flatMap(r=>{
        const d=day(r.startTime), eligible=Object.hasOwn(r,'rosterTags')?Array.isArray(r.rosterTags)&&r.rosterTags.includes(tag):rosterDays.has(d)&&snapshotDays.has(d);
        const evidence=raidPlayerEvidence(r,tag,eligible);
        return evidence?[{date:r.startTime,...evidence,available:evidence.available??(eligible&&evidence.used===0?5:null)}]:[];
    }).filter(r=>r.eligible||r.participated).sort((a,b)=>dateMs(a.date)-dateMs(b.date));
    const eligible=raidRows.filter(r=>r.eligible), raided=eligible.filter(r=>r.participated).length;
    const cg=(games?.seasons||[]).filter(s=>inRange(s.end)).map(s=>{
        const p=s.players?.find(x=>x.tag===tag);
        const start=day(s.start), eligible=Object.hasOwn(s,'rosterTags')?Array.isArray(s.rosterTags)&&s.rosterTags.includes(tag):rosterDays.has(start)&&snapshotDays.has(start);
        const observation=gameObservation(p,s);
        return {date:s.end,eligible,points:eligible&&observation.complete?observation.points:null,...(cgTarget!=null?{target:gameRuleTarget(s,cgTarget)}:{})};
    }).filter(s=>s.eligible).sort((a,b)=>dateMs(a.date)-dateMs(b.date));
    const benchmark=local.filter(w=>w.localComplete&&matches(w)); // only verified local wars are suitable for like-for-like comparison
    const peers=[], sameTh=[],peerByWar=new Map();
    for(const w of wars){
        if(!completeWar(w)||!matches({date:w.endTime,kind:type(w),clan}))continue;
        const side=[w.clan,w.opponent].find(s=>s.tag===clan), m=side?.members.find(m=>m.tag===tag);
        if(!m)continue;
        const ownPeers=[];
        for(const p of side.members)if(p.tag!==tag)for(const a of p.attacks||[]){
            if(!attackValid({...a,destruction:a.destructionPercentage}))continue;
            peers.push(a.stars);if(th(p)===th(m)){sameTh.push(a.stars);ownPeers.push(a.stars);}
        }
        if(ownPeers.length)peerByWar.set([dateMs(w.endTime),side.tag,(side===w.clan?w.opponent:w.clan).tag].join('|'),ownPeers.reduce((a,b)=>a+b,0)/ownPeers.length);
    }
    const snapshots=(archive?.snapshots||[]).filter(s=>inRange(s.date)&&valid(s.score)).sort((a,b)=>dateMs(a.date)-dateMs(b.date));
    const latest=snapshots.at(-1), comparable=snapshots.filter(s=>s.th===latest?.th&&s.target===latest?.target&&s.build===latest?.build);
    // For CWL rounds use the actual recorded round numbers. No guessed labels.
    const cwl=appearances.filter(w=>w.kind==='CWL'&&w.season&&Number.isInteger(w.round));
    const season=cwl.at(-1)?.season;
    const cwlRounds=cwl.filter(w=>w.season===season).sort((a,b)=>a.round-b.round);
    return {attacks,appearances,known,used,available,stars,avgStars:metrics.avgStars,avgDestruction:metrics.avgDestruction,defenses,
        peerByWar,matchups,raidRows,raidUsage:raidUsage(eligible),raidEligible:eligible.length,raided,cg,cgTarget,cgLifetime:games?.lifetime?.[tag]?.value??null,
        donations:Array.isArray(data.donation)?data.donation.filter(d=>inRange(d[0])):[],snapshots:comparable,cwlRounds,season,
        cwlSeasons:(kind==='CW'?[]:archive?.cwl?.items||[]).filter(s=>inRange(s.date)&&(scope==='all'||s.clan===clan)).sort((a,b)=>dateMs(a.date)-dateMs(b.date)),
        peerAvg:peers.length?peers.reduce((a,b)=>a+b,0)/peers.length:null,sameThAvg:sameTh.length?sameTh.reduce((a,b)=>a+b,0)/sameTh.length:null,benchmarkCount:benchmark.length};
}

export function monthlyAttackUsage(known){
    const months=new Map();
    for(const r of known){
        const date=day(r.date);if(!date||!knownParticipation(r))continue;
        const key=date.slice(0,7), row=months.get(key)||{month:key,CW:{used:0,available:0},CWL:{used:0,available:0}};
        const v=row[r.kind];if(!v)continue;
        v.used+=r.used;v.available+=r.usageAvailable??r.available;months.set(key,row);
    }
    const keys=[...months.keys()].sort();if(!keys.length)return [];
    const result=[],cursor=new Date(keys[0]+'-01T00:00:00Z');
    while(cursor.toISOString().slice(0,7)<=keys.at(-1)){
        const key=cursor.toISOString().slice(0,7);result.push(months.get(key)||{month:key,CW:null,CWL:null});cursor.setUTCMonth(cursor.getUTCMonth()+1);
    }
    return result;
}

// Actual attack-weighted monthly stars; peer series averages each shared war once.
export function monthlyPerformance(attacks,peerByWar=new Map()){
    const groups=new Map();
    for(const a of attacks){
        const date=day(a.date);if(!date||!validCombatAttack(a))continue;
        const month=date.slice(0,7),r=groups.get(month)||{month,stars:0,n:0,peers:new Map()};
        r.stars+=a.stars;r.n++;
        const key=[dateMs(a.date),a.clan,a.enemy].join('|'),peer=peerByWar.get(key);
        if(Number.isFinite(peer))r.peers.set(key,peer);
        groups.set(month,r);
    }
    const keys=[...groups.keys()].sort();if(!keys.length)return [];
    const result=[],cursor=new Date(keys[0]+'-01T00:00:00Z');
    while(cursor.toISOString().slice(0,7)<=keys.at(-1)){
        const month=cursor.toISOString().slice(0,7),r=groups.get(month);
        result.push({month,stars:r?r.stars/r.n:null,peer:r?.peers.size?[...r.peers.values()].reduce((a,b)=>a+b,0)/r.peers.size:null});
        cursor.setUTCMonth(cursor.getUTCMonth()+1);
    }
    return result;
}
