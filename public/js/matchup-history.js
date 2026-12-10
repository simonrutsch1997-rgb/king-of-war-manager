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

export function completedAttackHistory(wars, before, {includeLive=false,includePartial=false,archiveWars=[]}={}) {
    const seen = new Set(), localAppearances=new Set(), localAttackKeys=new Set(), attacks = [], appearances = [];
    const appearanceKey=(tag,clan,enemy,end)=>[tag,clan,enemy,end.slice(0,15)].join('|');
    for (const w of wars) {
        const finished=!!(w.endTime&&w.endTime<before&&completeWar(w));
        // A live CWL forecast may learn from already observed attacks in
        // parallel games, but not count unplayed slots as missed attacks.
        const live=includeLive&&w.kind==='cwl'&&w.state==='inWar'&&w.startTime<before&&w.endTime>=before;
        const partial=includePartial&&w.state==='warEnded'&&w.endTime&&w.endTime<before&&!finished;
        if(!w.id||seen.has(w.id)||(!finished&&!live&&!partial))continue;
        seen.add(w.id);
        for (const [side,other] of [[w.clan,w.opponent],[w.opponent,w.clan]]) {
            if(!side?.tag||!other?.tag)continue;
            const targets = new Map((other.members||[]).map(m=>[m.tag,m]));
            const apm = w.attacksPerMember || (kind(w)==='cwl'?1:2);
            for (const m of side.members||[]) {
                if (!m.tag || !validTh(th(m))) continue;
                const made = (m.attacks||[]).length;
                if(finished)localAppearances.add(appearanceKey(m.tag,side.tag,other.tag,w.endTime));
                if(finished)appearances.push({tag:m.tag, clan:side.tag, kind:kind(w), end:w.endTime,
                    used:made, available:side.stars===w.teamSize*3?Math.max(made,1):apm});
                for (const a of m.attacks||[]) {
                    const target=targets.get(a.defenderTag);
                    if (!validTh(th(target)) || !valid(a)) continue;
                    localAttackKeys.add([appearanceKey(m.tag,side.tag,other.tag,w.endTime),a.defenderTag,a.stars,a.destructionPercentage].join('|'));
                    attacks.push({tag:m.tag,clan:side.tag,kind:kind(w),end:finished||partial?w.endTime:before,
                        th:th(m),targetTh:th(target),gap:th(m)-th(target),stars:a.stars,dest:a.destructionPercentage});
                }
            }
        }
    }
    // External records describe individual participants, not entire wars.
    // Avoid duplicates with our complete snapshots and prevent future leakage.
    const externalSeen=new Set();
    for(const w of archiveWars||[]){
        if(!w.tag||!w.clan||!w.enemy||!['CW','CWL'].includes(w.kind)||!Number.isFinite(Date.parse(w.date)))continue;
        const end=new Date(w.date).toISOString().replace(/[-:]/g,'');
        const key=appearanceKey(w.tag,w.clan,w.enemy,end);
        if(end>=before||localAppearances.has(key)||externalSeen.has(key))continue;
        externalSeen.add(key);
        const k=w.kind==='CWL'?'cwl':'regular';
        const seenAttacks=new Set();
        for(const a of w.attacks||[]){
            const attackKey=[a.order,a.defender,a.stars,a.destruction].join('|');
            if(seenAttacks.has(attackKey)||localAttackKeys.has([key,a.defender,a.stars,a.destruction].join('|'))||!validTh(a.th)||!validTh(a.target)||!valid({stars:a.stars,destructionPercentage:a.destruction}))continue;
            seenAttacks.add(attackKey);
            attacks.push({tag:w.tag,clan:w.clan,kind:k,end,th:a.th,targetTh:a.target,gap:a.th-a.target,stars:a.stars,dest:a.destruction,external:true});
        }
        if(Number.isInteger(w.used)&&Number.isInteger(w.available)&&w.used>=0&&w.available>=1&&w.used<=w.available)
            appearances.push({tag:w.tag,clan:w.clan,kind:k,end,used:w.used,available:w.available,external:true});
    }
    const byGap=new Map();
    for(const a of attacks){if(!byGap.has(a.gap))byGap.set(a.gap,[]);byGap.get(a.gap).push(a);}
    return {attacks,appearances,byGap};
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

export function matchupEvidence(history, context, clan, tag, level, targetLevel) {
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
    return {personal,pool};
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
