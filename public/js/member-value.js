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
    const complete=[...new Map([...wars,...(data.foreignWars||[])].filter(w=>completeWar(w)&&time(w.endTime)<=now&&ownSide(w,clan)).map(w=>[w.id,w])).values()];
    const recent=complete.slice().sort((a,b)=>time(b.endTime)-time(a.endTime)).slice(0,10);
    // All players face the same pool of typical enemy bases, not their own TH.
    const targets=recent.flatMap(w=>(enemySide(w,clan)?.members||[]).map(th).filter(validTh));
    const fallback=(data.members||[]).map(th).filter(validTh);
    const targetCounts=new Map();
    for(const level of targets.length?targets:fallback)targetCounts.set(level,(targetCounts.get(level)||0)+1);
    const context={startTime:new Date(now).toISOString().replace(/[-:]/g,''),kind:'regular',equalFormats:true};
    const evidence=completedAttackHistory([...wars,...(data.foreignWars||[])],context.startTime,{archiveWars:has('archiveWars')?data.archiveWars||[]:[]});
    return {data,settings,now,from,clan,has,complete,targetCounts,context,evidence};
}

// Own observations gradually replace archive data; no historical rows remain
// once the corresponding metric has five valid tracked observations.
export function blendMetric(own,historical,n){
    if(n>=5)return own?{...own,source:'tracked'}:null;
    if(!own)return historical?{...historical,estimated:true,source:'historical'}:null;
    if(!historical)return {...own,estimated:true,source:'tracked'};
    const share=n/5;
    return {...own,value:clamp(share*own.value+(1-share)*historical.value),estimated:true,source:'mixed'};
}
const subset=(e,rows)=>{const byGap=new Map();for(const r of rows){if(!byGap.has(r.gap))byGap.set(r.gap,[]);byGap.get(r.gap).push(r);}return {...e,byGap};};
function combat(m,profile,c,activeFrom){
    const level=th(m);
    if(!validTh(level)||!c.targetCounts.size)return null;
    const p=profile?.th===level&&Number.isFinite(profile.score)?clamp(profile.score/100):null;
    const skill=2.4+(p===null?0:(p-.85)*.8);
    const relevant=c.evidence.attacks.filter(r=>r.tag===m.tag&&Math.abs(r.th-level)<=2&&c.targetCounts.has(level-r.gap));
    const own=relevant.filter(r=>!r.external&&r.clan===c.clan&&time(r.end)>=activeFrom);
    const ownSet=new Set(own), historical=relevant.filter(r=>!ownSet.has(r));
    const pool=c.evidence.attacks.filter(r=>r.tag!==m.tag);
    const estimate=rows=>{
        const history=subset(c.evidence,[...pool,...rows]);
        let sum=0,total=0,quality=0;
        for(const [target,count] of c.targetCounts){
            const e=matchupEvidence(history,c.context,c.clan,m.tag,level,target);
            const prior=starDist(matchupSkill(skill,level-target));
            // The prior retains strength for unobserved matchups, but shrinks
            // faster as individual evidence accumulates (3 vs. 6 pseudo-attacks).
            const pooled=learnedDistribution(prior,{...e,personal:{...e.personal,counts:[0,0,0,0],weight:0}});
            const d=pooled.map((v,i)=>(3*v+e.personal.counts[i])/(3+e.personal.weight));
            const stars=d.reduce((s,x,i)=>s+x*i,0);
            // Destruction is a tie-breaker within each star band, never worth
            // more than 0.25 stars. Three stars always retain the full value.
            const q=d.reduce((s,x,i)=>{
                const obs=e.personal.dest[i],w=obs.reduce((t,r)=>t+r[1],0);
                const dest=w?obs.reduce((t,r)=>t+r[0]*r[1],0)/w:(i===2?75:i===1?50:25);
                return s+x*(i===3?3:i+.25*clamp(dest/100));
            },0);
            sum+=stars*count;quality+=q*count;total+=count;
        }
        return {value:clamp(quality/total/3),expectedStars:sum/total,n:rows.length};
    };
    let metric=blendMetric(own.length?estimate(own):null,historical.length?estimate(historical):null,own.length);
    if(!metric)metric={...estimate([]),estimated:true,source:'model'};
    const village=c.data.villageScores?.[m.tag], defense=village?.th===level&&Number.isFinite(village.defense)?clamp(village.defense/100):null;
    // 85% offensive expectation, 15% defensive development. A missing
    // self-reported village is neutral and explicitly provisional.
    return {...metric,value:clamp(.85*metric.value+.15*(defense??.5)),defense,estimated:!!metric.estimated||defense===null};
}
function memberMetrics(m,profile,c){
    const {data,settings,now,from,clan,has,complete,evidence}=c;
    const joined=has('history')?data.history?.joinedAt?.[m.tag]:null;
    const joinedAt=time(joined?.date), exact=joined&&!joined.beforeTracking&&Number.isFinite(joinedAt);
    const tracking=time(data.history?.trackingSince);
    const observed=Number.isFinite(tracking)&&Number.isFinite(joinedAt)&&has('history')&&has('memberDates');
    const eligibleFrom=observed?Math.max(from,tracking,joinedAt):NaN;
    const activeFrom=exact?Math.max(from,joinedAt):from;
    const allAppearances=evidence.appearances.filter(a=>a.tag===m.tag&&time(a.end)<=now);
    const ownAll=allAppearances.filter(a=>!a.external&&a.clan===clan&&(!exact||time(a.end)>=joinedAt));
    const appearances=ownAll.filter(a=>time(a.end)>=activeFrom);
    const historicalRows=allAppearances.filter(a=>!ownAll.includes(a));
    const historicalEnd=Math.max(...historicalRows.map(a=>time(a.end)));
    // Use the last observed historical period even for a returning player
    // whose archive predates the current evaluation window.
    const history=historicalRows.filter(a=>time(a.end)>=historicalEnd-settings.periodDays*DAY);
    const rate=rows=>{
        const used=rows.reduce((s,a)=>s+a.used,0),available=rows.reduce((s,a)=>s+a.available,0);
        return available?{value:clamp(used/available),used,available,n:rows.length}:null;
    };
    const reliable=blendMetric(rate(appearances),rate(history),appearances.length);
    const opportunities=Number.isFinite(eligibleFrom)?complete.filter(w=>time(w.startTime)>=eligibleFrom&&time(w.endTime)<=now):[];
    const days=Number.isFinite(eligibleFrom)?Math.max(0,Math.ceil((now-eligibleFrom)/DAY)):0;
    const seenDays=new Set((data.memberDates||[]).map(time).filter(t=>t>=eligibleFrom-DAY&&t<=now).map(t=>Math.floor(t/DAY)));
    const untrackedLog=(data.history?.warlog||[]).some(w=>w.result&&time(w.endTime)>=eligibleFrom&&time(w.endTime)<=now&&!complete.some(x=>Math.abs(time(x.endTime)-time(w.endTime))<3600000&&enemySide(x,clan)?.tag===w.opponent?.tag));
    const participated=opportunities.filter(w=>ownSide(w,clan)?.members?.some(p=>p.tag===m.tag)).length;
    const need=Math.min(opportunities.length,Math.ceil(settings.cwTarget*days/30));
    const ownParticipation=days>=7&&seenDays.size>=Math.ceil(days*.8)&&!untrackedLog&&need>0?
        {value:clamp(participated/need),used:participated,available:need}:null;
    // External archives contain appearances, not all opportunities. Use the
    // observed count against the configured period target, not a fictional roster.
    const historicalNeed=Math.ceil(settings.cwTarget*settings.periodDays/30);
    const historicalParticipation=history.length?{value:clamp(history.length/historicalNeed),used:history.length,available:historicalNeed}:null;
    const participation=blendMetric(ownParticipation,historicalParticipation,ownParticipation?opportunities.length:0);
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
    const metrics={combat:combat(m,profile,c,exact?joinedAt:-Infinity),reliability:reliable,participation,raids,games};
    const zero=reason=>({value:0,reason,estimated:false});
    const since=Number.isFinite(joinedAt)?joinedAt:NaN;
    const lastWar=Math.max(since,...allAppearances.filter(a=>a.clan===clan&&time(a.end)>=since).map(a=>time(a.end)));
    // Do not punish a collection outage as inactivity. Require an observed
    // roster and a completed war during the inactivity interval.
    if(observed&&has('wars')&&now-lastWar>=21*DAY&&complete.some(w=>time(w.endTime)>lastWar)){
        for(const key of ['combat','reliability','participation'])metrics[key]=zero('war-inactivity');
    }
    const lastRaid=Math.max(since,...raidRows.filter(r=>{const p=r.members.find(x=>x.tag===m.tag);if(!p)return true;const max=p.attackLimit+(p.bonusAttackLimit??0);return Number.isInteger(p.attacks)&&p.attacks>=0&&Number.isInteger(max)&&max>0&&p.attacks<=max;}).map(r=>time(r.endTime)));
    if(observed&&has('raids')&&now-lastRaid>=14*DAY)metrics.raids=zero('raid-no-data');
    const lastGame=Math.max(since,...(data.games?.seasons||[]).filter(s=>time(s.end)<=now&&s.players?.some(p=>p.tag===m.tag&&p.value>p.startValue)).map(s=>time(s.end)));
    if(observed&&has('games')&&now-lastGame>=30*DAY)metrics.games=zero('cg-inactivity');
    if(observed&&now-since>=30*DAY)for(const key of VALUE_KEYS){
        const source=key==='raids'?'raids':key==='games'?'games':'wars';
        if(has(source)&&(!metrics[key]||(key==='combat'&&metrics[key].source==='model')))metrics[key]=zero('missing-after-grace');
    }
    return metrics;
}
export function memberValue(m,profile,c){
    const metrics=memberMetrics(m,profile,c);
    let points=0,coverage=0,knownWeight=0;
    const details=VALUE_KEYS.map(key=>{
        const metric=metrics[key],weight=c.settings.weights[key];
        // Missing observations are neutral only during the applicable grace period.
        const score=(metric?.value??.5)*weight;
        points+=score;
        if(metric){knownWeight+=weight;coverage+=weight*(metric.estimated ? .5 : 1);}
        return {key,weight,points:score,metric};
    });
    return {tag:m.tag,score:knownWeight?points:null,coverage,provisional:coverage<100,details};
}
