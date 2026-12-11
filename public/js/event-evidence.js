const count=n=>Number.isInteger(n)&&n>=0;
const time=s=>typeof s==='string'?Date.parse(s.replace(/^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})/,'$1-$2-$3T$4:$5:$6')):NaN;
export function confirmedRaidMembers(members,total){
    return Array.isArray(members)&&count(total)&&members.every(m=>m&&typeof m.tag==='string'&&m.tag&&count(m.attacks))&&new Set(members.map(m=>m.tag)).size===members.length&&members.reduce((n,m)=>n+m.attacks,0)===total?members:null;
}
export function raidAttackLimit(m){
    return m&&count(m.attacks)&&count(m.attackLimit)&&m.attackLimit>0&&count(m.bonusAttackLimit)&&m.attacks<=m.attackLimit+m.bonusAttackLimit?m.attackLimit+m.bonusAttackLimit:null;
}
export function raidPlayerEvidence(raid,tag,eligible){
    const members=confirmedRaidMembers(raid.members,raid.totalAttacks);
    if(!members)return null;
    const m=members.find(m=>m.tag===tag),participated=!!m&&m.attacks>0;
    return {eligible,participated,used:m?.attacks??(eligible?0:null),available:raidAttackLimit(m),gold:m?.capitalResourcesLooted??(eligible&&!m?0:null)};
}
export function gameBaselineKnown(p,season){
    return !!p&&p.continuous!==false&&time(p.startAt)<time(season?.start);
}
export function gameObservation(p,season){
    const raw=p&&count(p.value)&&count(p.startValue)&&p.value>=p.startValue?p.value-p.startValue:null;
    const points=p&&Object.hasOwn(p,'observedPoints')?(count(p.observedPoints)?p.observedPoints:null):raw;
    const complete=points!==null&&gameBaselineKnown(p,season)&&time(p.valueAt)>=time(season?.closureCutoff??season?.end);
    return {points,complete,participated:points>0?true:complete?false:null};
}

// Completed player assessments require membership on the recorded event start day.
export function completedGameObservation(season,tag){
    if(!season?.end)return null;
    if(Object.hasOwn(season,'rosterTags')&&!season.rosterTags?.includes(tag))return null;
    const player=season.players?.find(p=>p.tag===tag);
    const evidence=gameObservation(player,season);
    return evidence.complete?evidence:null;
}

// Participant-only allowance: zero-attack rows do not establish participation.
export function raidTotals(raid){
    const rows=confirmedRaidMembers(raid.members,raid.totalAttacks);
    if(!rows)return {participants:null,used:null,available:null,remaining:null};
    const active=rows.filter(m=>m.attacks>0);
    const available=active.every(m=>raidAttackLimit(m)!==null)?active.reduce((n,m)=>n+raidAttackLimit(m),0):null;
    return {participants:active.length,used:raid.totalAttacks,available,remaining:available===null?null:available-raid.totalAttacks};
}

// Live cohort: current clan members only; recorded outsiders are reported separately.
export function liveRaidMetrics(raid,roster){
    const rows=confirmedRaidMembers(raid.members,raid.totalAttacks);
    const unique=[...new Map((roster||[]).filter(m=>m?.tag).map(m=>[m.tag,m])).values()];
    if(!rows||!Array.isArray(roster))return null;
    const byTag=new Map(rows.map(m=>[m.tag,m])), tags=new Set(unique.map(m=>m.tag));
    const players=unique.map(m=>{
        const row=byTag.get(m.tag),used=row?.attacks??0,limit=raidAttackLimit(row);
        const available=limit??(used===0?5:null);
        const remaining=available===null?null:available-used;
        return {...m,...row,attacks:used,limit:available,remaining,minimum:used===0&&limit===null,
            capitalResourcesLooted:row?.capitalResourcesLooted??(used===0?0:null),
            raidStatus:remaining===null?'unknown':used===0?'notStarted':remaining===0?'done':'started'};
    });
    const used=players.reduce((n,m)=>n+m.attacks,0);
    const available=players.every(m=>m.limit!==null)?players.reduce((n,m)=>n+m.limit,0):null;
    const outside=rows.filter(m=>!tags.has(m.tag)&&m.attacks>0);
    const participants=players.filter(m=>m.attacks>0).length;
    return {players,rosterCount:players.length,participants,used,available,remaining:available===null?null:available-used,
        potential:players.length*6,done:players.filter(m=>m.raidStatus==='done').length,
        started:players.filter(m=>m.raidStatus==='started').length,notStarted:players.filter(m=>m.raidStatus==='notStarted').length,
        unknown:players.filter(m=>m.raidStatus==='unknown').length,outside:outside.length,outsideAttacks:outside.reduce((n,m)=>n+m.attacks,0),
        minimum:players.some(m=>m.minimum)};
}

// A zero for a completed event requires a recorded eligible roster.
export function historicalRaidEvidence(raid,tag){
    if(raid.state!=='ended'||!Array.isArray(raid.rosterTags)||!raid.rosterTags.includes(tag))return null;
    const rows=confirmedRaidMembers(raid.members,raid.totalAttacks);
    if(!rows)return null;
    const row=rows.find(m=>m.tag===tag),used=row?.attacks??0,available=raidAttackLimit(row)??(used===0?5:null);
    return {participated:used>0,used,available,rate:available!==null?used/available:null};
}
export function raidLogRows(log,key){
    if(!Array.isArray(log))return [];
    return log.map((c,i)=>{
        const destroyed=count(c.districtsDestroyed)?c.districtsDestroyed:null,districts=count(c.districtCount)?c.districtCount:null;
        return {n:i+1,clan:c[key]?.name??c[key]?.tag??'—',badge:c[key]?.badgeUrls?.small,level:c[key]?.level??null,
            attacks:count(c.attackCount)?c.attackCount:null,destroyed,districts,done:districts!==null&&districts>0&&destroyed===districts};
    });
}

// Detailed district hits are a separate observation from the member totals.
// A missing or incomplete hit log cannot establish zero stars or damage.
export function raidHitStatistics(raid,member){
    const hits=[];
    for(const clan of raid.attackLog||[])for(const district of clan.districts||[])for(const a of district.attacks||[]){
        if(a.attacker?.tag===member.tag)hits.push(a);
    }
    const known=count(member.attacks)&&hits.length===member.attacks&&hits.every(a=>count(a.stars)&&a.stars<=3&&Number.isFinite(a.destructionPercent)&&a.destructionPercent>=0&&a.destructionPercent<=100);
    if(!known)return {stars:null,damage:null,avgStars:null};
    const stars=hits.reduce((n,a)=>n+a.stars,0),damage=hits.length?hits.reduce((n,a)=>n+a.destructionPercent,0)/hits.length:0;
    return {stars,damage,avgStars:hits.length?stars/hits.length:null};
}

export const GAME_BONUS_POINTS=4000;
export const GAME_MAX_POINTS=10000;
export const GAME_TIERS=[3000,7500,12000,18000,30000,50000];
export function validGameTiers(tiers){
    return Array.isArray(tiers)&&tiers.length>0&&tiers.length<=15&&tiers.every((v,i)=>Number.isSafeInteger(v)&&v>0&&v<=1000000&&(!i||v>tiers[i-1]));
}
export function gameRewardTiers(season){
    const confirmed=validGameTiers(season?.rewardTiers);
    return {tiers:confirmed?season.rewardTiers:GAME_TIERS,confirmed};
}
// Achievement deltas are observed points, not an official clan score.
export function gameTotals(season){
    const rows=season?.players;
    if(!Array.isArray(rows))return {points:null,participants:null,bonus:null,maxed:null,known:0,recorded:0};
    const observations=rows.map(p=>gameObservation(p,season));
    const known=observations.filter(p=>p.points!==null);
    const allKnown=known.length>0&&known.length===rows.length;
    return {points:allKnown?known.reduce((n,p)=>n+p.points,0):null,
        participants:allKnown?known.filter(p=>p.points>0).length:null,
        bonus:allKnown?known.filter(p=>p.points>=GAME_BONUS_POINTS).length:null,
        maxed:allKnown?known.filter(p=>p.points>=GAME_MAX_POINTS).length:null,
        known:known.length,recorded:rows.length};
}
