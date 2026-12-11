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
export function gameObservation(p,season){
    const points=p&&count(p.value)&&count(p.startValue)&&p.value>=p.startValue?p.value-p.startValue:null;
    const complete=points!==null&&time(p.startAt)<time(season.start)&&time(p.valueAt)>=time(season.end);
    return {points,complete,participated:points>0?true:complete?false:null};
}

// Participant-only allowance: zero-attack rows do not establish participation.
export function raidTotals(raid){
    const rows=confirmedRaidMembers(raid.members,raid.totalAttacks);
    if(!rows)return {participants:null,used:null,available:null,remaining:null};
    const active=rows.filter(m=>m.attacks>0);
    const available=active.every(m=>raidAttackLimit(m)!==null)?active.reduce((n,m)=>n+raidAttackLimit(m),0):null;
    return {participants:active.length,used:raid.totalAttacks,available,remaining:available===null?null:available-raid.totalAttacks};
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
    const stars=hits.reduce((n,a)=>n+a.stars,0),damage=hits.reduce((n,a)=>n+a.destructionPercent,0);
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
    const allKnown=known.length===rows.length;
    return {points:allKnown?known.reduce((n,p)=>n+p.points,0):null,
        participants:allKnown?known.filter(p=>p.points>0).length:null,
        bonus:allKnown?known.filter(p=>p.points>=GAME_BONUS_POINTS).length:null,
        maxed:allKnown?known.filter(p=>p.points>=GAME_MAX_POINTS).length:null,
        known:known.length,recorded:rows.length};
}
