import {parseCoc} from './util.js';
import {completedAttackHistory,completeWar,matchupEvidence,learnedDistribution} from './matchup-history.js';
import {starDist,matchupSkill} from './predict.js';
import {defaultValueSettings,validateValueSettings,VALUE_KEYS} from './member-value-settings.js';

const DAY=86400000;
const time=s=>typeof s==='string'?(/^\d{8}T/.test(s)?+parseCoc(s):Date.parse(s)):NaN;
const th=m=>m?.townHallLevel??m?.townhallLevel;
const validTh=n=>Number.isInteger(n)&&n>0;
const clamp=n=>Math.max(0,Math.min(1,n));
const mean=a=>a.length?a.reduce((s,n)=>s+n,0)/a.length:null;
const ownSide=(w,tag)=>w.clan?.tag===tag?w.clan:w.opponent?.tag===tag?w.opponent:null;
const enemySide=(w,tag)=>w.clan?.tag===tag?w.opponent:w.opponent?.tag===tag?w.clan:null;

export function valueContext(data,config,now=Date.now()){
    const settings=validateValueSettings(config)??defaultValueSettings(), from=now-settings.periodDays*DAY;
    const clan=data.clan?.tag, has=k=>data.available?.[k]!==false;
    const wars=has('wars')?[...(data.wars||[])]:[];
    const complete=wars.filter(w=>completeWar(w)&&time(w.endTime)<=now&&ownSide(w,clan));
    const recent=complete.slice().sort((a,b)=>time(b.endTime)-time(a.endTime)).slice(0,10);
    // All players face the same pool of typical enemy bases, not their own TH.
    const targets=recent.flatMap(w=>(enemySide(w,clan)?.members||[]).map(th).filter(validTh));
    const fallback=(data.members||[]).map(th).filter(validTh);
    const targetCounts=new Map();
    for(const level of targets.length?targets:fallback)targetCounts.set(level,(targetCounts.get(level)||0)+1);
    const context={startTime:new Date(now).toISOString().replace(/[-:]/g,''),kind:'regular'};
    const evidence=completedAttackHistory([...wars,...(data.foreignWars||[])],context.startTime,{archiveWars:has('archiveWars')?data.archiveWars||[]:[]});
    return {data,settings,now,from,clan,has,complete,targetCounts,context,evidence};
}

function combat(m,profile,c){
    const level=th(m);
    if(!validTh(level)||!c.targetCounts.size)return null;
    const p=profile?.th===level&&Number.isFinite(profile.score)?clamp(profile.score/100):null;
    // The existing forecast prior, lightly adjusted by relative offense development.
    const skill=2.4+(p===null?0:(p-.85)*.8);
    let sum=0,total=0,n=0;
    for(const [target,count] of c.targetCounts){
        const e=matchupEvidence(c.evidence,c.context,c.clan,m.tag,level,target);
        const d=learnedDistribution(starDist(matchupSkill(skill,level-target)),e);
        const stars=d.reduce((s,x,i)=>s+x*i,0);
        sum+=stars*count;total+=count;n+=e.personal.n;
    }
    return {value:clamp(sum/total/3),n,estimated:n<5,expectedStars:sum/total};
}
function memberMetrics(m,profile,c){
    const {data,settings,now,from,clan,has,complete,evidence}=c;
    const joined=has('history')?data.history?.joinedAt?.[m.tag]:null;
    const joinedAt=time(joined?.date), exact=joined&&!joined.beforeTracking&&Number.isFinite(joinedAt);
    const tracking=time(data.history?.trackingSince);
    const observed=Number.isFinite(tracking)&&Number.isFinite(joinedAt)&&has('history')&&has('memberDates');
    const eligibleFrom=observed?Math.max(from,tracking,joinedAt):NaN;
    const activeFrom=exact?Math.max(from,joinedAt):from;
    // Own-clan current membership only; historical external attacks are useful
    // for combat ability, but previous clans never affect reliability/activity.
    const appearances=evidence.appearances.filter(a=>a.tag===m.tag&&a.clan===clan&&time(a.end)>=activeFrom&&time(a.end)<=now);
    const used=appearances.reduce((s,a)=>s+a.used,0), available=appearances.reduce((s,a)=>s+a.available,0);
    const reliable=available?{value:clamp(used/available),used,available,estimated:available<5}:null;
    const opportunities=Number.isFinite(eligibleFrom)?complete.filter(w=>time(w.startTime)>=eligibleFrom&&time(w.endTime)<=now):[];
    const days=Number.isFinite(eligibleFrom)?Math.max(0,Math.ceil((now-eligibleFrom)/DAY)):0;
    const seenDays=new Set((data.memberDates||[]).map(time).filter(t=>t>=eligibleFrom-DAY&&t<=now).map(t=>Math.floor(t/DAY)));
    const untrackedLog=(data.history?.warlog||[]).some(w=>w.result&&time(w.endTime)>=eligibleFrom&&time(w.endTime)<=now&&!complete.some(x=>Math.abs(time(x.endTime)-time(w.endTime))<3600000&&enemySide(x,clan)?.tag===w.opponent?.tag));
    const participated=opportunities.filter(w=>ownSide(w,clan)?.members?.some(p=>p.tag===m.tag)).length;
    const need=Math.min(opportunities.length,Math.ceil(settings.cwTarget*days/30));
    const participation=days>=7&&seenDays.size>=Math.ceil(days*.8)&&!untrackedLog&&need>0?
        {value:clamp(participated/need),used:participated,available:need}:null;
    const raidRows=has('raids')&&Number.isFinite(eligibleFrom)?(data.raids||[]).filter(r=>r.state==='ended'&&time(r.startTime)>=eligibleFrom&&time(r.endTime)<=now&&Array.isArray(r.members)):[];
    const raidRates=raidRows.flatMap(r=>{
        const p=r.members.find(x=>x.tag===m.tag);
        if(!p)return [0];
        const max=p.attackLimit+(p.bonusAttackLimit??0);
        return Number.isInteger(p.attacks)&&p.attacks>=0&&Number.isInteger(max)&&max>0&&p.attacks<=max?[p.attacks/max]:[];
    });
    const raids=raidRates.length?{value:mean(raidRates),n:raidRates.length}:null;
    const gameRows=has('games')&&Number.isFinite(eligibleFrom)?(data.games?.seasons||[]).flatMap(s=>{
        if(!s.end||time(s.start)<eligibleFrom||time(s.end)>now||!Number.isFinite(time(s.end)))return [];
        const p=s.players?.find(x=>x.tag===m.tag);
        if(!p||!Number.isFinite(time(p.startAt))||time(p.startAt)>=time(s.start)||time(p.valueAt)<time(s.end)||!Number.isFinite(p.value)||!Number.isFinite(p.startValue))return [];
        return [clamp(Math.max(0,p.value-p.startValue)/settings.cgTarget)];
    }):[];
    const games=gameRows.length?{value:mean(gameRows),n:gameRows.length}:null;
    return {combat:combat(m,profile,c),reliability:reliable,participation,raids,games};
}
export function memberValue(m,profile,c){
    const metrics=memberMetrics(m,profile,c);
    let points=0,coverage=0,knownWeight=0;
    const details=VALUE_KEYS.map(key=>{
        const metric=metrics[key],weight=c.settings.weights[key];
        // Missing observations have a neutral prior; they cannot be 0 or 100.
        const score=(metric?.value??.5)*weight;
        points+=score;
        if(metric){knownWeight+=weight;coverage+=weight*(metric.estimated ? .5 : 1);}
        return {key,weight,points:score,metric};
    });
    return {tag:m.tag,score:knownWeight?points:null,coverage,provisional:coverage<100,details};
}
