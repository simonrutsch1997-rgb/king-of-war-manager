import {requiredAllowance} from './warPlan.js';
import {absenceAt} from './assessment-window.js';
import {thShift,matchupSkill} from './matchup-prior.js';
import {buildRushModel,rushAdjustment} from './rush-matchup.js';
import {store} from './store.js';
import {mergeAppearances,normalizedDate} from './combat-evidence.js';
import {knownParticipation,validCombatAttack} from './combat-statistics.js';
/** Historical attack evidence for forecasts. All observations must predate the
 * forecast (including overlapping CWL rounds). Scores-only logs are not attacks.
 */
import { parseCoc } from './util.js';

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

export function completedAttackHistory(wars, before, {includeLive=false,includeLiveRegular=false,includePartial=false,archiveWars=[],warPlans=store.warPlans,absences=warPlans?.availability?.absences}={}) {
    const cutoff=Date.parse(normalizedDate(before)), seen=new Set(), local=[], liveRows=[], attacks=[], appearances=[];
    if(!Number.isFinite(cutoff))return {attacks,appearances,byGap:new Map()};
    for(const w of wars){
        const end=normalizedDate(w.endTime), start=normalizedDate(w.startTime);
        const finished=!!(end&&Date.parse(end)<cutoff&&completeWar(w));
        const live=includeLive&&(w.kind==='cwl'||includeLiveRegular)&&w.state==='inWar'&&start&&end&&Date.parse(start)<cutoff&&Date.parse(end)>=cutoff;
        const partial=includePartial&&w.state==='warEnded'&&end&&Date.parse(end)<cutoff&&!finished;
        if(!w.id||seen.has(w.id)||(!finished&&!live&&!partial))continue;
        seen.add(w.id);
        for(const [side,other] of [[w.clan,w.opponent],[w.opponent,w.clan]]){
            if(!side?.tag||!other?.tag)continue;
            const targets=new Map((other.members||[]).map(m=>[m.tag,m]));
            const apm=w.attacksPerMember||(kind(w)==='cwl'?1:2);
            for(const m of side.members||[]){
                if(!m.tag||!validTh(th(m)))continue;
                const observed=(m.attacks||[]).filter(valid).map(a=>({th:th(m),target:th(targets.get(a.defenderTag)),stars:a.stars,destruction:a.destructionPercentage,order:a.order,defender:a.defenderTag,external:false}));
                const row={tag:m.tag,clan:side.tag,enemy:other.tag,kind:kind(w)==='cwl'?'CWL':'CW',date:live?normalizedDate(before):end,attacks:observed,external:false,live};
                if(finished){
                    row.used=observed.length;
                    row.available=apm;
                    row.start=w.startTime;
                    row.usageAvailable=requiredAllowance(w,m,warPlans?.plans?.[w.id],side);
                    row.uncertainAllowance=row.usageAvailable===null;
                }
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
            attacks.push({tag:w.tag,clan:w.clan,kind:k,end,th:a.th,targetTh:a.target,gap:a.th-a.target,stars:a.stars,dest:a.destruction,defender:a.defender,enemy:w.enemy,live:!!w.live,...(a.external?{external:true}:{})});
        }
        if(!w.uncertainAllowance&&!absenceAt(absences,w.tag,w.start||new Date(Date.parse(w.date)-86400000).toISOString())&&knownParticipation(w))appearances.push({tag:w.tag,clan:w.clan,kind:k,end,used:w.used,available:w.usageAvailable??w.available,...(w.external?{external:true}:{})});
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
    const liveDefense=options.defenseWars?.length?completedAttackHistory(options.defenseWars,before,{includeLive:true,includeLiveRegular:true,archiveWars:[]}).attacks:[];
    const defenseAttacks=[...history.attacks,...liveDefense];
    const defense=buildDefenseEvidence([...defenseAttacks,...archiveDefenseAttacks(options.archiveWars||[],defenseAttacks,before)],before);
    if(!profiles?.length)return {...history,defense};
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
    return {...history,defense,rush:buildRushModel(profiles,observations,before)};
}

// Explicit defender-side archive records only; prefer tracked war evidence
// for the entire target/war. Archive rows never establish attack usage.
export function archiveDefenseAttacks(wars,local,before){
    const cutoff=Date.parse(normalizedDate(before));
    const key=a=>[a.defender,a.clan,a.enemy,a.kind].join('|');
    const tracked=new Map(), candidates=new Map();
    const add=(map,row)=>{const k=key(row);if(!map.has(k))map.set(k,[]);map.get(k).push(row);};
    for(const a of local)if(!a.external)add(tracked,a);
    const sameWar=(a,b)=>Math.abs(Date.parse(normalizedDate(a.end))-Date.parse(normalizedDate(b.end)))<=1000;
    for(const w of wars){
        const end=normalizedDate(w.date), k=w.kind==='CWL'?'cwl':w.kind==='CW'?'regular':null;
        if(!end||Date.parse(end)>=cutoff||!k||!w.tag||!w.enemy||!w.clan)continue;
        for(const a of w.defenses||[]){
            // Older verified defender-side imports lack the attacker tag, but
            // still contain the actual THs, defender, stars and war context.
            // Never fabricate a player identity or infer individual skill.
            if(a.defender!==w.tag||!validTh(a.th)||!validTh(a.target)||!validCombatAttack(a))continue;
            if(a.clan&&a.clan!==w.enemy||a.enemy&&a.enemy!==w.clan||a.attackerTag===w.tag)continue;
            const row={tag:a.attackerTag||null,clan:w.enemy,enemy:w.clan,kind:k,end,th:a.th,targetTh:a.target,gap:a.th-a.target,stars:a.stars,dest:a.destruction,defender:w.tag,archiveDefense:true,order:a.order??null,position:a.position??null};
            if((tracked.get(key(row))||[]).some(x=>sameWar(x,row)))continue;
            const list=candidates.get(key(row))||[];
            const match=list.findIndex(x=>sameWar(x,row)&&(
                x.order!=null&&row.order!=null?x.order===row.order:
                x.tag&&row.tag?x.tag===row.tag:
                x.position!=null&&row.position!=null?x.position===row.position:
                x.th===row.th&&x.targetTh===row.targetTh&&x.stars===row.stars&&x.dest===row.dest));
            if(match>=0){if(!list[match].tag&&row.tag)list[match]={...row,end:list[match].end};continue;}
            // Use one canonical date for near-identical archive snapshots.
            const same=list.find(x=>sameWar(x,row));if(same)row.end=same.end;
            add(candidates,row);
        }
    }
    return [...candidates.values()].flat();
}

// Observed defense is a residual, not the raw stars conceded. Historical
// offensive strength is estimated from other targets only, so a defender
// cannot make their attacker look weak and thereby erase their own effect.
export function buildDefenseEvidence(attacks,before){
    const cutoff=Date.parse(normalizedDate(before));
    const local=attacks.filter(a=>!a.external&&a.defender&&Number.isInteger(a.stars)&&a.stars>=0&&a.stars<=3&&validTh(a.th)&&validTh(a.targetTh)&&Number.isFinite(Date.parse(normalizedDate(a.end)))&&(Date.parse(normalizedDate(a.end))<cutoff||a.live&&Date.parse(normalizedDate(a.end))===cutoff));
    const byAttacker=new Map(),byClan=new Map(),byDefender=new Map();
    
    const clamp=(v,l,h)=>Math.max(l,Math.min(h,v));
    const neutral=a=>clamp(a.stars-thShift(a.gap),0,3);
    const weight=a=>2**(-(cutoff-Date.parse(normalizedDate(a.end)))/86400000/90);
    const add=(map,key,a)=>{let levels=map.get(key);if(!levels)map.set(key,levels=new Map());let v=levels.get(a.th);if(!v)levels.set(a.th,v={n:0,sum:0,defenders:new Map()});const w=weight(a),score=w*neutral(a);v.n+=w;v.sum+=score;const d=v.defenders.get(a.defender)||[0,0];d[0]+=w;d[1]+=score;v.defenders.set(a.defender,d);};
    for(const a of local){if(a.tag)add(byAttacker,a.tag,a);add(byClan,a.clan,a);}
    const baseline=(levels,a,prior,k)=>{let n=k,v=prior*k;for(let th=a.th-2;th<=a.th+2;th++){const x=levels?.get(th);if(!x)continue;const d=x.defenders.get(a.defender)||[0,0],w=.5**Math.abs(th-a.th);n+=w*(x.n-d[0]);v+=w*(x.sum-d[1]);}return v/n;};
    for(const a of local){
        const clan=baseline(byClan.get(a.clan),a,2.2,12);
        const skill=a.tag?baseline(byAttacker.get(a.tag),a,clan,6):clan;
        const expected=matchupSkill(skill,a.gap);
        const rows=byDefender.get(a.defender)||[];
        rows.push({th:a.targetTh,gap:a.gap,kind:a.kind,end:a.end,tag:a.tag,attackKey:a.tag||"anonymous",war:[normalizedDate(a.end),a.clan,a.enemy,a.kind].join("|"),live:!!a.live,archive:!!a.archiveDefense,delta:a.stars-expected,dest:a.dest,stars:a.stars,weight:weight(a)});
        byDefender.set(a.defender,rows);
    }
    return byDefender;
}
// Same gap-weighted residual used by forecasts and the management indicator.
export const defenseGapWeight=r=>r.stars===3&&r.gap<=-2?Math.min(3,1+(-r.gap-1)*.65):1;
export function defenseRisk(history,tag,level){
    const rows=(history?.defense?.get(tag)||[]).filter(r=>r.th===level&&!r.live&&r.weight>=.25);
    const wars=new Map();
    const severity=r=>Math.min(100,Math.max(0,r.delta)*18*defenseGapWeight(r)+(r.stars===3&&r.gap<=-2?(r.gap<=-3?45:24):0));
    // One representative (most concerning) defense per war. The score is a
    // risk index, not a probability or a measurement of building levels.
    for(const r of rows){const key=r.war||r.end,old=wars.get(key);if(!old||severity(r)>severity(old))wars.set(key,r);}
    const evidence=[...wars.values()], extreme=evidence.filter(r=>r.stars===3&&r.gap<=-3), hard=evidence.filter(r=>r.stars===3&&r.gap<=-2);
    const lower=evidence.filter(r=>r.gap<0), triples=lower.filter(r=>r.stars===3);
    const n=evidence.length, weight=evidence.reduce((v,r)=>v+r.weight*(r.archive?.7:1),0);
    const score=weight?Math.round(evidence.reduce((v,r)=>v+severity(r)*r.weight*(r.archive?.7:1),0)/weight):null;
    const reliable=(n>=3&&weight>=1.5)||(extreme.length>=2&&weight>=1.2);
    // Repeated severe up-hits can justify review even alongside other successful
    // defenses; isolated or ordinary one-level triples never justify removal.
    const status=!reliable?'unknown':extreme.length>=2&&extreme.length/n>=.3?'severe':hard.length>=3&&hard.length/n>=.4?'high':score>=20?'watch':'normal';
    const adjustment=defenseAdjustment({defense:new Map([[tag,rows]])},{kind:'regular',equalFormats:true},tag,level);
    return {score:reliable?score:null,status,n,trackedWars:evidence.filter(r=>!r.archive).length,archiveWars:evidence.filter(r=>r.archive).length,weight,lower:lower.length,triples:triples.length,hard:hard.length,extreme:extreme.length,delta:adjustment?.delta??null,reliable};
}

export function defenseAdjustment(history,context,targetTag,targetLevel,attackGap=null){
    const rows=history.defense?.get(targetTag)||[];
    // Only the same TH is comparable; limit repeated cleanup attempts by
    // equally weighting one attacker per war and weighting different formats down.
    const distinct=new Map();
    for(const r of rows){if(r.th!==targetLevel)continue;const k=[r.war||r.end,r.attackKey||r.tag].join('|');const old=distinct.get(k);if(!old)distinct.set(k,r);}
    let n=0,v=0;const dest=[[],[],[],[]];
    for(const r of distinct.values()){const similarity=attackGap===null||!Number.isFinite(r.gap)?1:Math.max(.15,.65**Math.abs(r.gap-attackGap));const w=r.weight*(context.equalFormats||r.kind===kind(context)?1:.35)*similarity*(r.archive?.7:1)*defenseGapWeight(r);n+=w;v+=w*r.delta;if(Number.isFinite(r.dest))dest[r.stars].push([r.dest,w*.35]);}
    if(!n)return null;
    return {n:distinct.size,weight:n,delta:Math.max(-2.5,Math.min(2.5,v/(n+3))),dest};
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
    return {personal,pool,rush:rushAdjustment(history.rush,tag,level,targetTag,targetLevel),defense:defenseAdjustment(history,context,targetTag,targetLevel,gap)};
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
        const points=[...rows,...evidence.pool.dest[i].map(([d,w])=>[d,w*0.25]),...(evidence.defense?.dest?.[i]||[])];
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
