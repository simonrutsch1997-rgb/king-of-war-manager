import {buildRushModel,rushAdjustment} from './rush-matchup.js';
import {store} from './store.js';
import {mergeAppearances,normalizedDate} from './combat-evidence.js';
import {knownParticipation,validCombatAttack} from './combat-statistics.js';
/** Historical attack evidence for forecasts. All observations must predate the
 * forecast (including overlapping CWL rounds). Scores-only logs are not attacks.
 */
import { parseCoc } from './util.js';
import {lossPlanPenalties} from './warPlan.js';

const th = m => m?.townhallLevel ?? m?.townHallLevel;
const validTh = n => Number.isInteger(n) && n > 0;
const kind = w => w.kind === 'cwl' ? 'cwl' : 'regular';
const valid = a => Number.isInteger(a.stars) && a.stars >= 0 && a.stars <= 3 &&
    Number.isFinite(a.destructionPercentage) && a.destructionPercentage >= 0 &&
    a.destructionPercentage <= 100 && (a.stars !== 3 || a.destructionPercentage === 100);

export function completeWar(w) {
    const rosterValid=side=>side.members.every(m=>m.tag&&validTh(th(m)))&&new Set(side.members.map(m=>m.tag)).size===w.teamSize;
    const validSide=(side,other)=>{const targets=new Set(other.members.map(m=>m.tag));return side.members.every(m=>(m.attacks||[]).every(a=>targets.has(a.defenderTag)&&valid(a)));};
    return !!(w.state==='warEnded' && !w.finalizedFromWarLog && w.teamSize &&
        [w.clan,w.opponent].every(s => s?.tag && s.members?.length === w.teamSize &&
        Number.isFinite(s.attacks) && s.members.reduce((n,m)=>n+(m.attacks||[]).length,0) === s.attacks && rosterValid(s)) &&
        validSide(w.clan,w.opponent) && validSide(w.opponent,w.clan));
}

export function completedAttackHistory(wars, before, {includeLive=false,includePartial=false,archiveWars=[],warPlans=store.warPlans}={}) {
    const cutoff=Date.parse(normalizedDate(before)), seen=new Set(), local=[], liveRows=[], attacks=[], appearances=[];
    if(!Number.isFinite(cutoff))return {attacks,appearances,byGap:new Map()};
    for(const w of wars){
        const end=normalizedDate(w.endTime), start=normalizedDate(w.startTime);
        const finished=!!(end&&Date.parse(end)<cutoff&&completeWar(w));
        const live=includeLive&&w.kind==='cwl'&&w.state==='inWar'&&start&&end&&Date.parse(start)<cutoff&&Date.parse(end)>=cutoff;
        const partial=includePartial&&w.state==='warEnded'&&end&&Date.parse(end)<cutoff&&!finished;
        if(!w.id||seen.has(w.id)||(!finished&&!live&&!partial))continue;
        seen.add(w.id);
        const penalties=finished?lossPlanPenalties(w,warPlans?.plans?.[w.id]):new Map();
        for(const [side,other] of [[w.clan,w.opponent],[w.opponent,w.clan]]){
            if(!side?.tag||!other?.tag)continue;
            const targets=new Map((other.members||[]).map(m=>[m.tag,m]));
            const apm=w.attacksPerMember||(kind(w)==='cwl'?1:2);
            for(const m of side.members||[]){
                if(!m.tag||!validTh(th(m)))continue;
                const observed=(m.attacks||[]).filter(valid).map(a=>({th:th(m),target:th(targets.get(a.defenderTag)),stars:a.stars,destruction:a.destructionPercentage,order:a.order,defender:a.defenderTag,external:false}));
                const row={tag:m.tag,clan:side.tag,enemy:other.tag,kind:kind(w)==='cwl'?'CWL':'CW',date:live?normalizedDate(before):end,attacks:observed,external:false};
                if(finished){row.planPenalty=side===w.clan?(penalties.get(m.tag)||0):0;row.used=observed.length;row.available=side.stars===w.teamSize*3?Math.max(observed.length,1):apm;row.usageAvailable=row.available;}
                (live?liveRows:local).push(row);
            }
        }
    }
    const external=(archiveWars||[]).filter(w=>w.tag&&w.clan&&w.enemy&&['CW','CWL'].includes(w.kind)&&normalizedDate(w.date)&&Date.parse(normalizedDate(w.date))<cutoff)
        .map(w=>({...w,external:true,attacks:(w.attacks||[]).filter(validCombatAttack).map(a=>({...a,external:true}))}));
    for(const w of [...mergeAppearances(external,local),...liveRows]){
        const end=w.date.replace(/[-:]/g,''), k=w.kind==='CWL'?'cwl':'regular';
        for(const a of w.attacks||[]){
            if(!validTh(a.th)||!validTh(a.target)||!validCombatAttack(a))continue;
            attacks.push({tag:w.tag,clan:w.clan,kind:k,end,th:a.th,targetTh:a.target,gap:a.th-a.target,stars:a.stars,dest:a.destruction,...(a.external?{external:true}:{})});
        }
        if(knownParticipation(w))appearances.push({tag:w.tag,clan:w.clan,kind:k,end,used:Math.max(0,w.used-(w.planPenalty||0)),available:w.usageAvailable??w.available,...(w.external?{external:true}:{})});
    }
    const byGap=new Map();
    for(const a of attacks){if(!byGap.has(a.gap))byGap.set(a.gap,[]);byGap.get(a.gap).push(a);}
    return {attacks,appearances,byGap};
}

/** Shared forecast evidence policy: valid observed attacks from incomplete
 * ended wars inform skill; only complete/verified appearances inform usage. */
export function forecastAttackHistory(wars,before,options={}){
    const history=completedAttackHistory(wars,before,{...options,includePartial:true});
    const profiles=options.matchupProfiles??store.matchupProfiles;
    if(!profiles?.length)return history;
    const observations=[];
    for(const w of wars){
        if(!completeWar(w))continue;
        for(const [side,other] of [[w.clan,w.opponent],[w.opponent,w.clan]]){
            const targets=new Map(other.members.map(m=>[m.tag,m]));
            for(const m of side.members)for(const a of m.attacks||[]){
                const target=targets.get(a.defenderTag);
                if(!target||!valid(a))continue;
                observations.push({id:[normalizedDate(w.endTime),side.tag,m.tag,a.defenderTag,a.order??a.stars].join('|'),tag:m.tag,target:target.tag,th:th(m),targetTh:th(target),stars:a.stars,start:w.startTime,end:w.endTime});
            }
        }
    }
    return {...history,rush:buildRushModel(profiles,observations,before)};
}

/** Older games, different war format and old TH levels contribute less.
 * 90-day half life, other format 35%, adjacent TH 50%, no borrowing >2 TH.
 */
function timeWeight(row, context) {
    const age = Math.max(0, (parseCoc(context.startTime)-parseCoc(row.end))/86400000);
    return 2**(-age/90) * (context.equalFormats||row.kind===kind(context)?1:0.35);
}
function weight(row, context, level) {
    const delta=Math.abs(row.th-level);
    return delta>2?0:timeWeight(row,context)*0.5**delta;
}

export function matchupEvidence(history, context, clan, tag, level, targetLevel,targetTag=null) {
    const gap=level-targetLevel;
    const pool={n:0,weight:0,counts:[0,0,0,0],dest:[[],[],[],[]]};
    const personal={n:0,weight:0,counts:[0,0,0,0],dest:[[],[],[],[]]};
    for (const row of history.byGap.get(gap)||[]) {
        if(row.gap!==gap || (row.tag!==tag && (row.external||row.clan!==clan)))continue;
        const w=weight(row,context,level);
        if(!w)continue;
        const bucket=row.tag===tag?personal:pool;
        bucket.n++;bucket.weight+=w;bucket.counts[row.stars]+=w;bucket.dest[row.stars].push([row.dest,w]);
    }
    return {personal,pool,rush:rushAdjustment(history.rush,tag,level,targetTag,targetLevel)};
}

/** Pool is shrunk toward the original model, personal evidence toward that
 * pooled estimate. Always retain a model prior for small samples.
 */
export function learnedDistribution(prior, evidence) {
    const p=evidence.pool, m=evidence.personal;
    const pooled=prior.map((v,i)=>(12*v+p.counts[i])/(12+p.weight));
    return pooled.map((v,i)=>(6*v+m.counts[i])/(6+m.weight));
}

export function destructionEvidence(evidence) {
    return evidence.personal.dest.map((rows,i)=>{
        const points=[...rows,...evidence.pool.dest[i].map(([d,w])=>[d,w*0.25])];
        let total=0;
        const cdf=points.map(([d,w])=>[d,total+=w]);
        return {total,cdf};
    });
}

export function learnedDestruction(stars, random, evidence, fallback) {
    if(stars===3)return 100;
    const {total,cdf}=evidence[stars];
    const share=total/(total+6);
    if(random>=share)return fallback(stars,(random-share)/(1-share));
    const u=random/share*total;
    return cdf.find(([,c])=>c>=u)?.[0]??fallback(stars,random);
}

export function learnedUsage(history,context,tag,prior) {
    let used=0,available=0;
    for(const a of history.appearances){
        if(a.tag!==tag)continue;
        const w=timeWeight(a,context);
        used+=a.used*w;available+=a.available*w;
    }
    return (used+4*prior)/(available+4);
}

export function matchupRows(history,tag) {
    const groups=new Map();
    for(const a of history.attacks.filter(a=>a.tag===tag)){
        const key=[a.kind,a.th,a.targetTh].join(':');
        const r=groups.get(key)||{kind:a.kind,th:a.th,targetTh:a.targetTh,n:0,stars:0,dest:0,triples:0};
        r.n++;r.stars+=a.stars;r.dest+=a.dest;r.triples+=Number(a.stars===3);
        groups.set(key,r);
    }
    return [...groups.values()].sort((a,b)=>b.th-a.th||b.targetTh-a.targetTh||a.kind.localeCompare(b.kind));
}
