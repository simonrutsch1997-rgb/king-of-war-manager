import {warKey} from './combat-evidence.js';
import {absenceAt} from './assessment-window.js';
import {attackStatistics,confirmedWarSide} from './combat-statistics.js';
/** A CWL lineup plans opportunities, not performed attacks. All fixed rounds
 * are immutable; the optimizer protects competitive team strength before allocating reward opportunities. */
import { forecastAttackHistory, learnedUsage } from './matchup-history.js';
import { PRIOR_SKILL, estimateMatchup, neutralAttackStars, observedForm, cwlConditionalOdds } from './matchup-model.js';

export const ROUND_COUNT=7;
// Only mutable planning fields cross the write boundary. Publication snapshots
// and their growing history are server-owned and must never be echoed by clients.
export function cwlPlanWritePayload(draft){
    const {teamSize,minRounds,selected,unavailable,lineups,excludeMissed,reinstatedMisses,lineupLocks,tactics,expectedRevision,confirmRoster,release}=draft;
    return {teamSize,minRounds,selected,unavailable,lineups,excludeMissed,reinstatedMisses,lineupLocks,tactics,expectedRevision,confirmRoster,release};
}
export const nextSeason=(now=new Date())=>new Date(Date.UTC(now.getUTCFullYear(),now.getUTCMonth()+1,1)).toISOString().slice(0,7);
export const memberTh=m=>m?.townHallLevel??m?.townhallLevel??m?.th;
const tags=a=>[...new Set(a)];
const sum=a=>a.reduce((s,v)=>s+v,0);
const validTh=n=>Number.isInteger(n)&&n>=1&&n<=100;
export function registeredCwlRoster(clanTag,group){
    return [...new Set((group?.clans?.find(c=>c.tag===clanTag)?.members||[]).map(m=>m.tag).filter(Boolean))];
}
export function cwlPlanningGate({clanTag,group,selected=[],teamSize,manualRoster=null}){
    const registered=registeredCwlRoster(clanTag,group);
    const manual=manualRoster?.teamSize===teamSize&&manualRoster.tags?.length===selected.length&&new Set(selected).size===selected.length&&selected.every(t=>manualRoster.tags.includes(t))&&selected.length>=teamSize;
    const api=registered.length>=teamSize&&Number.isInteger(teamSize)&&teamSize>0;
    return {open:api||!!manual,source:api?'api':manual?'manual':'none',registered};
}
// The first official roster supersedes a manually confirmed roster. Keep
// metadata for eligible players, but never silently add them to a daily lineup.
export function reconcileRegisteredRoster(plan,clanTag,group,roundWars={}){
    const registered=registeredCwlRoster(clanTag,group);
    if(!plan||registered.length<(plan.teamSize||plan.manualRoster?.teamSize||Infinity))return plan;
    const selectedSet=new Set(plan.selected||[]);
    const invalid=(plan.selected||[]).some(t=>!registered.includes(t))||selectedSet.size!==(plan.selected||[]).length;
    if(!plan.manualRoster&&!invalid)return plan;
    const valid=new Set(registered),filterMap=map=>Object.fromEntries(Object.entries(map||{}).filter(([tag])=>valid.has(tag)));
    const fixed=r=>['inWar','warEnded'].includes(roundWars[r]?.state);
    const lineups=Object.fromEntries(Object.entries(plan.lineups||{}).map(([r,tags])=>[r,fixed(r)?tags:tags.filter(t=>valid.has(t))]));
    const tactics=Object.fromEntries(Object.entries(plan.tactics||{}).map(([r,t])=>{
        const active=new Set(lineups[r]||[]),targets=Object.fromEntries(Object.entries(t.targets||{}).filter(([tag])=>active.has(tag)));
        return [r,{...t,targets,locks:(t.locks||[]).filter(tag=>targets[tag])}];
    }));
    return {...plan,selected:registered,manualRoster:null,unavailable:filterMap(plan.unavailable),reinstatedMisses:filterMap(plan.reinstatedMisses),lineups,tactics,lineupLocks:Object.fromEntries(Object.entries(plan.lineupLocks||{}).map(([r,tags])=>[r,tags.filter(t=>lineups[r]?.includes(t))]))};
}
// Keep historical rounds immutable. A future release containing an ineligible
// player or the wrong format is withdrawn rather than silently rewritten.
export function reconcilePublishedRoster(published,registered,teamSize,roundWars={}){
    if(!published||registered.length<teamSize)return published;
    const valid=new Set(registered),lineups={...published.lineups},tactics={...published.tactics},rounds={...published.rounds};
    let changed=false;
    for(const [r,players] of Object.entries(lineups)){
        if(roundWars[r]?.state==='warEnded')continue;
        const actual=roundWars[r]?.clan?.members||[];
        if(roundWars[r]?.state==='inWar'&&players.length===teamSize&&new Set(players).size===teamSize&&actual.length===teamSize&&new Set(actual.map(m=>m.tag)).size===teamSize&&actual.every(m=>players.includes(m.tag)))continue;
        if(players.length!==teamSize||new Set(players).size!==teamSize||players.some(t=>!valid.has(t))){
            delete lineups[r];delete tactics[r];delete rounds[r];changed=true;
        }
    }
    return changed||published.teamSize&&published.teamSize!==teamSize?{...published,lineups,tactics,rounds,teamSize}:published;
}
export function seasonRoster(clan,season){
    const registered=season?.group?.clans?.find(c=>c.tag===clan?.tag)?.members;
    const size=season?.wars?.find(w=>w.clan?.tag===clan?.tag&&[15,30].includes(w.teamSize))?.teamSize||15;
    return [...new Map((registeredCwlRoster(clan?.tag,season?.group).length>=size?registered:clan?.memberList||[]).map(m=>[m.tag,m])).values()].map(m=>({tag:m.tag,name:m.name||m.tag,th:memberTh(m),role:m.role})).filter(m=>m.tag&&validTh(m.th));
}
// The clan overview is broader than the roster eligible for CWL planning.
export function plannerDisplayRoster(clan,season){
    const eligible=seasonRoster(clan,season);
    const current=seasonRoster(clan,null);
    const currentTags=new Set(current.map(m=>m.tag));
    const all=new Map(eligible.map(m=>[m.tag,{...m,eligible:true,current:currentTags.has(m.tag)}]));
    for(const m of current)if(!all.has(m.tag))all.set(m.tag,{...m,eligible:false,current:true});
    return [...all.values()];
}
export const REWARD_STARS=8;
export function seasonProgress(season,clanTag){
    const progress={},seen=new Set();
    for(const w of [...(season?.wars||[])].sort((a,b)=>Number(b.state==='warEnded')-Number(a.state==='warEnded'))){
        if(!w.ours||w.clan?.tag!==clanTag)continue;
        const key=w.round||w.id;if(key&&seen.has(key))continue;if(key)seen.add(key);
        for(const m of new Map((w.clan.members||[]).map(m=>[m.tag,m])).values()){
            const p=progress[m.tag]??={stars:0,attacks:0,pending:0,appearances:0};
            p.appearances++;
            const attack=(m.attacks||[]).find(a=>Number.isInteger(a.stars)&&a.stars>=0&&a.stars<=3);
            if(attack){p.stars+=attack.stars;p.attacks++;}
            if(w.state==='inWar'&&!m.attacks?.length)p.pending++;
        }
    }
    return progress;
}
/** Only a complete final snapshot of our CWL lineup can establish a miss.
 * Pending attacks, cancelled/unknown wars and partial war-log data are not misses. */
export function confirmedCwlAttendance(w){
    return !!(w?.clan&&confirmedWarSide({...w,kind:'cwl',attacksPerMember:1},w.clan));
}
export function missedCwlRounds(season,clanTag,availability={}){
    const missed={};
    for(const w of season?.wars||[]){
        if(!w.ours||w.clan?.tag!==clanTag||!Number.isInteger(w.round)||w.round<1||w.round>ROUND_COUNT||!confirmedCwlAttendance(w))continue;
        const members=w.clan.members;
        for(const m of members)if(!m.attacks?.length){
            const key='war:'+warKey({tag:m.tag,date:w.endTime,clan:clanTag,enemy:w.opponent?.tag??w.id,kind:'CWL'});
            if(absenceAt(availability?.absences,m.tag,w.startTime)||availability?.waived?.includes(key))continue;
            const r=missed[m.tag]??=[];
            if(!r.includes(w.round))r.push(w.round);
        }
    }
    for(const r of Object.values(missed))r.sort((a,b)=>a-b);
    for(const [tag,list] of Object.entries(missed)){
        if(availability?.limit===null||list.length<=(availability?.limit??0))delete missed[tag];
    }
    return missed;
}
export const isAutoBlocked=(tag,missedRounds={},reinstatedMisses={})=>
    (missedRounds[tag]||[]).some(r=>!(reinstatedMisses[tag]||[]).includes(r));
/** Stable descending TH order, shared by generated and manually edited lineups. */
export function sortLineup(tags,roster){
    const byTag=new Map(roster.map(m=>[m.tag,m]));
    return tags.slice().sort((a,b)=>(byTag.get(b)?.th||0)-(byTag.get(a)?.th||0)||
        (byTag.get(a)?.name||a).localeCompare(byTag.get(b)?.name||b)||a.localeCompare(b));
}
/** Forecast each opponent separately: recent selection frequency, observed
 * stars and TH strength, using the registered roster. No invented player tags. */
export function forecastOpponent(clan,wars,size,beforeRound=8){
    const samples=wars.filter(w=>w.round<beforeRound).map(w=>[w,w.clan?.tag===clan.tag?w.clan:w.opponent?.tag===clan.tag?w.opponent:null]).filter(([,side])=>side?.members?.length);
    return (clan.members||[]).filter(m=>validTh(memberTh(m))).map(m=>{
        let appearances=0,weight=0,stars=0,attacks=0;
        for(const [w,side] of samples){
            const recency=0.8**Math.max(0,beforeRound-w.round-1),p=side.members.find(x=>x.tag===m.tag);
            weight+=recency;
            if(p){appearances+=recency;for(const a of p.attacks||[]){const other=w.clan?.tag===clan.tag?w.opponent:w.clan;const target=other?.members?.find(x=>x.tag===a.defenderTag);if(validTh(memberTh(p))&&validTh(memberTh(target))&&Number.isInteger(a.stars)&&a.stars>=0&&a.stars<=3){stars+=recency*neutralAttackStars(a.stars,memberTh(p)-memberTh(target));attacks+=recency;}}}
        }
        const th=memberTh(m),frequency=(appearances+1)/(weight+2),performance=(stars+4*PRIOR_SKILL)/(attacks+4);
        return {tag:m.tag,name:m.name||m.tag,th,frequency,score:th*.15+frequency*8+performance*.5};
    }).sort((a,b)=>b.score-a.score||b.th-a.th||a.tag.localeCompare(b.tag)).slice(0,size);
}
export function seasonRounds(season,clanTag,teamSize,roster){
    const group=season?.group?.clans||[],knownWars=season?.wars||[],other=group.filter(c=>c.tag!==clanTag);
    const faced=new Set(knownWars.filter(w=>w.ours&&w.opponent?.tag).map(w=>w.opponent.tag));
    const ownTH=roster.map(m=>m.th).filter(validTh).sort((a,b)=>b-a);
    const fallback=Array.from({length:teamSize},(_,i)=>ownTH[i]??ownTH.at(-1)??null);
    return Array.from({length:ROUND_COUNT},(_,i)=>{
        const round=i+1,w=knownWars.find(w=>w.ours&&w.round===round&&w.clan?.tag===clanTag);
        const scheduled=season?.group?.schedule?.find(m=>m.round===round&&[m.clanTag,m.opponentTag].includes(clanTag));
        const scheduledTag=scheduled&&(scheduled.clanTag===clanTag?scheduled.opponentTag:scheduled.clanTag);
        const fixed=season?.state==='ended'||!!(w&&w.state&&!['notInWar','preparation'].includes(w.state));
        const own=w?.clan?.members||[],enemy=w?.opponent?.members||[];
        // Exclude opponents already assigned elsewhere in the same round and
        // those we have faced (or already have a confirmed matchup against).
        const elsewhere=new Set(knownWars.filter(x=>!x.ours&&x.round===round).flatMap(x=>[x.clan?.tag,x.opponent?.tag]));
        const knownTag=w?.opponent?.tag||scheduledTag;
        const candidates=knownTag?other.filter(c=>c.tag===knownTag):other.filter(c=>!faced.has(c.tag)&&!elsewhere.has(c.tag));
        const pool=knownTag?candidates:candidates.length?candidates:other.filter(c=>!faced.has(c.tag));
        const scenarios=pool.map(c=>({tag:c.tag,name:c.name,badgeUrls:c.badgeUrls,players:forecastOpponent(c,knownWars,teamSize,round).sort((a,b)=>b.th-a.th)})).filter(c=>c.players.length===teamSize);
        const actualTargets=enemy.length===teamSize?enemy.slice().sort((a,b)=>(a.mapPosition??999)-(b.mapPosition??999)).map(m=>({th:memberTh(m),tag:m.tag,name:m.name,position:m.mapPosition})):null;
        const targets=actualTargets|| (scenarios.length?Array.from({length:teamSize},(_,j)=>{
            const levels=scenarios.map(c=>c.players[j].th);
            return {th:Math.round(sum(levels)/levels.length),levels,candidates:scenarios.map(c=>c.players[j])};
        }):fallback);
        return {round,fixed,war:w||null,actual:own.map(m=>m.tag),played:own.filter(m=>m.attacks?.length).map(m=>m.tag),
            targets,estimated:!actualTargets,source:scenarios.length?'group':'own',opponent:w?.opponent?.name||other.find(c=>c.tag===scheduledTag)?.name||(scenarios.length===1?scenarios[0].name:null),scenarios};
    });
}
const targetTh=t=>typeof t==='number'?t:t?.th;
const targetScore=(rating,m,t)=>{
    const candidates=t?.candidates|| (t?.levels||[targetTh(t)]).map(th=>({th,tag:t?.tag}));
    return sum(candidates.map(x=>validTh(x.th)?rating(m.tag,m.th,x.th,x.tag).stars:0))/Math.max(1,candidates.length);
};
/** Identical historical TH-gap evidence and decay to the existing predictor;
 * usage is learned for each player, and shrunk toward the clan's observed rate. */
export function makeCwlRating(wars,clanTag,cutoff,roster,archiveWars=[],options={}){
    const context={kind:'cwl',startTime:cutoff};
    const history=options.history??forecastAttackHistory(wars,cutoff,{includeLive:true,archiveWars,...options});
    const memo=new Map(), profile=new Map();
    const form=observedForm(history,clanTag,wars,cutoff),usage=form.usage;
    for(const m of roster){
        const appearances=history.appearances.filter(a=>a.tag===m.tag);
        const verifiedAppearances=appearances;
        const attacks=history.attacks.filter(a=>a.tag===m.tag);
        const comparable=attacks.filter(a=>a.gap===0&&Math.abs(a.th-m.th)<=2).sort((a,b)=>a.end.localeCompare(b.end));
        const avg=rows=>rows.length?sum(rows.map(a=>a.stars))/rows.length:null;
        const trend=comparable.length>=6?avg(comparable.slice(-3))-avg(comparable.slice(-6,-3)):null;
        const metrics=attackStatistics(attacks.map(a=>({stars:a.stars,destruction:a.dest,th:a.th,target:a.targetTh})));
        profile.set(m.tag,{attacks:metrics.used,avgStars:metrics.avgStars,destruction:metrics.avgDestruction,triples:metrics.tripleRate,trend,available:sum(verifiedAppearances.map(a=>a.available)),used:sum(verifiedAppearances.map(a=>a.used)),usage:learnedUsage(history,context,m.tag,usage)});
    }
    const rating=(tag,th,target,targetTag=null)=>{
        const key=[tag,th,target,targetTag].join('|');
        if(!memo.has(key)){
            const e=cwlConditionalOdds(history,context,clanTag,tag,th,target,form,targetTag);
            const u=profile.get(tag)?.usage??usage;
            if(!e)return {conditionalStars:null,conditionalP3:null,stars:0,p3:0,n:0,usage:u};
            memo.set(key,{conditionalStars:e.mu,conditionalP3:e.p3,stars:e.mu*u,p3:e.p3*u,n:e.n,usage:u});
        }
        return memo.get(key);
    };
    const reverseCache=new Map(),forms=new Map();
    rating.opponentRating=opponent=>{if(!opponent)return null;if(!forms.has(opponent))forms.set(opponent,observedForm(history,opponent,wars,cutoff));const f=forms.get(opponent);return (tag,th,target,targetTag)=>{const key=[opponent,tag,th,target,targetTag].join('|');if(!reverseCache.has(key)){const e=cwlConditionalOdds(history,context,opponent,tag,th,target,f,targetTag);reverseCache.set(key,{stars:(e?.mu??0)*learnedUsage(history,context,tag,f.usage)});}return reverseCache.get(key);};};
    return {rating,profile};
}

function addEdge(graph,a,b,cap,cost){
    const edge={to:b,rev:graph[b].length,cap,cost};
    graph[a].push(edge);graph[b].push({to:a,rev:graph[a].length-1,cap:0,cost:-cost});
    return edge;
}
/** Successive shortest augmenting paths. Negative quota costs are intentional.
 * Network is small (at most 50 players / 7 rounds); deterministic tie ordering. */
function flow(graph,start,end){
    let sent=0;
    for(;;){
        const d=Array(graph.length).fill(Infinity),prev=Array(graph.length).fill(null),queued=new Set([start]),q=[start];d[start]=0;
        for(let i=0;i<q.length;i++){
            const a=q[i];queued.delete(a);
            for(let j=0;j<graph[a].length;j++){
                const e=graph[a][j];
                if(e.cap&&d[a]+e.cost<d[e.to]-1e-8){
                    d[e.to]=d[a]+e.cost;prev[e.to]=[a,j];
                    if(!queued.has(e.to)){q.push(e.to);queued.add(e.to);}
                }
            }
        }
        if(!prev[end])break;
        for(let b=end;b!==start;){const [a,j]=prev[b],e=graph[a][j];e.cap--;graph[b][e.rev].cap++;b=a;}
        sent++;
    }
    return sent;
}
/** Maximum-weight one-to-one assignment via Hungarian algorithm (rectangular
 * matrix padded to square). This prevents planning several players on the same base. */
export function bestTargets(players,targets,rating){
    const n=Math.max(players.length,targets.length);
    if(!n)return {stars:0,assignments:[]};
    const cost=Array.from({length:n},(_,i)=>Array.from({length:n},(_,j)=>players[i]&&validTh(targetTh(targets[j]))?-targetScore(rating,players[i],targets[j]):0));
    const u=Array(n+1).fill(0),v=Array(n+1).fill(0),p=Array(n+1).fill(0),way=Array(n+1).fill(0);
    for(let i=1;i<=n;i++){
        p[0]=i;let j0=0;const min=Array(n+1).fill(Infinity),used=Array(n+1).fill(false);
        do{
            used[j0]=true;const i0=p[j0];let delta=Infinity,j1=0;
            for(let j=1;j<=n;j++)if(!used[j]){
                const cur=cost[i0-1][j-1]-u[i0]-v[j];
                if(cur<min[j]){min[j]=cur;way[j]=j0;}
                if(min[j]<delta){delta=min[j];j1=j;}
            }
            for(let j=0;j<=n;j++)if(used[j]){u[p[j]]+=delta;v[j]-=delta;}else min[j]-=delta;
            j0=j1;
        }while(p[j0]!==0);
        do{const j1=way[j0];p[j0]=p[j1];j0=j1;}while(j0);
    }
    const assignments=[];
    for(let j=1;j<=n;j++)if(players[p[j]-1]&&validTh(targetTh(targets[j-1]))){
        const m=players[p[j]-1];assignments.push({tag:m.tag,target:targetTh(targets[j-1]),targetName:targets[j-1]?.name,targetPosition:targets[j-1]?.position,stars:targetScore(rating,m,targets[j-1])});
    }
    return {stars:sum(assignments.map(a=>a.stars)),assignments};
}

// A TH-weighted strength proxy incorporates defensive roster strength without
// pretending to know opponent attack chances or each base's defense levels.
const DEFENSE_WEIGHT=.12;
const strengthRating=rating=>(tag,th,target,targetTag)=>({stars:rating(tag,th,target,targetTag).stars+DEFENSE_WEIGHT*th});
// Use every plausible opponent, not only the first entry. The estimate
// is an evenly weighted margin until a concrete enemy roster is known.
function opponentScoreModel(round,teamSize,rating){
    const candidates=round.war?.opponent?.members?.length===teamSize?[{tag:round.war.opponent.tag,players:round.war.opponent.members}]:round.scenarios||[];
    const scenarios=candidates.map(c=>({players:c.players.map(m=>({...m,th:memberTh(m)})).filter(m=>validTh(m.th)),rating:rating.opponentRating?.(c.tag)})).filter(c=>c.rating&&c.players.length===teamSize);
    if(!scenarios.length)return null;
    const cache=new Map();
    return members=>{const key=members.map(m=>m.tag).sort().join('|');if(!cache.has(key))cache.set(key,sum(scenarios.map(c=>bestTargets(c.players,members.map(m=>({th:m.th,tag:m.tag})),c.rating).stars))/scenarios.length);return cache.get(key);};
}
export function competitiveBaseline(players,round,teamSize,rating){
    const targets=Array.from({length:teamSize},(_,i)=>round.targets[i]??players[0]?.th??1);
    const strength=strengthRating(rating);
    const assignment=bestTargets(players,targets,strength);
    const baseline=assignment.assignments.map(a=>a.tag);
    const byTag=new Map(players.map(m=>[m.tag,m]));
    const strongest=baseline.map(t=>byTag.get(t));
    // Protect only meaningful replacement gaps, not every player with a
    // slightly better forecast. A unique high TH also matters defensively,
    // even if the historical attack model predicts similar scores.
    const scoreDrop=m=>{
        if(players.length<=teamSize)return {drop:Infinity,thGap:Infinity};
        const alternative=bestTargets(players.filter(p=>p.tag!==m.tag),targets,strength);
        const replacements=alternative.assignments.filter(a=>!baseline.includes(a.tag)).map(a=>byTag.get(a.tag).th);
        return {drop:assignment.stars-alternative.stars,thGap:m.th-Math.max(0,...replacements)};
    };
    const enemyScore=opponentScoreModel(round,teamSize,rating);
    const projectedMargin=members=>bestTargets(members,targets,rating).stars-(enemyScore?enemyScore(members):-sum(members.map(m=>m.th))*DEFENSE_WEIGHT);
    const margin=projectedMargin(strongest);
    const impacts=strongest.map(m=>{const alternative=bestTargets(players.filter(p=>p.tag!==m.tag),targets,strength).assignments.map(a=>byTag.get(a.tag));const alternativeMargin=alternative.length===teamSize?projectedMargin(alternative):-Infinity;return {m,...scoreDrop(m),marginDrop:margin-alternativeMargin,alternativeMargin};});
    const core=impacts
        .filter(x=>x.drop>.65+1e-8||x.thGap>=2||(enemyScore&&margin>0&&x.alternativeMargin<=0))
        .sort((a,b)=>b.drop-a.drop||b.m.th-a.m.th||a.m.tag.localeCompare(b.m.tag))
        .map(x=>x.m.tag);
    const score=members=>({stars:bestTargets(members,targets,rating).stars,th:sum(members.map(m=>m.th)),margin:enemyScore?projectedMargin(members):null});
    const benchmark=score(strongest);
    // Unknown opponents are a planning estimate, not a reason to block
    // almost all substitutions. Tighten the margin against comparable or
    // higher-TH confirmed/forecast rosters, and scale for 30v30.
    const enemyTH=targets.map(targetTh).filter(validTh);
    const known=round.source==='group'||round.estimated===false;
    const thMargin=benchmark.th/Math.max(1,strongest.length)-sum(enemyTH)/Math.max(1,enemyTH.length);
    const tight=known&&(thMargin<.75||(enemyScore&&margin<2));
    const limits={stars:(tight?1:1.5)*teamSize/15,th:(tight?4:6)*teamSize/15};
    return {baseline,core,benchmark,score,targets,limits,projectedMargin:enemyScore?margin:null,impacts:Object.fromEntries(impacts.map(x=>[x.m.tag,{marginDrop:x.marginDrop,alternativeMargin:x.alternativeMargin}]))};
}
// Evaluate a substitution against the complete lineup rather than comparing
// two raw TH values. Offensive expectation and defensive margin remain distinct.
export function assessCwlSwap({lineup,out,incoming,round,teamSize,rating,protection,progress={},tactical=null}){
    const targets=round.targets||[];
    const next=out?lineup.map(m=>m.tag===out.tag?incoming:m):[...lineup,incoming].slice(0,teamSize);
    // The roster protection budget deliberately remains independent of the
    // tactical plan. A poor manual assignment must not weaken that safeguard.
    const strength=protection?.score?.(next);
    const before=tactical?tactical.before:bestTargets(lineup,targets,rating).stars;
    const after=tactical?tactical.score(next):strength?.stars??bestTargets(next,targets,rating).stars;
    const enemyScore=opponentScoreModel(tactical?.round||round,teamSize,rating);
    const starDelta=Number.isFinite(before)&&Number.isFinite(after)?after-before:null;
    const marginDelta=starDelta!==null&&enemyScore&&lineup.length===teamSize&&next.length===teamSize?starDelta-(enemyScore(next)-enemyScore(lineup)):null;
    const gain=marginDelta??starDelta, rewardLeft=Math.max(0,REWARD_STARS-(progress[incoming.tag]?.stars||0));
    const removedCore=!!out&&protection?.core?.includes(out.tag);
    const rosterStars=protection?(strength?.stars??bestTargets(next,targets,rating).stars):null;
    const weakened=!!protection&&next.length===teamSize&&((protection.benchmark.margin!=null&&strength?.margin<protection.benchmark.margin-protection.limits.stars-1e-8)||rosterStars<protection.benchmark.stars-protection.limits.stars-1e-8||sum(next.map(m=>m.th))<protection.benchmark.th-protection.limits.th-1e-8);
    const grade=removedCore||weakened?'risk':gain===null?'unknown':gain<-.65?'risk':gain>.15?'better':gain>=-.15?'neutral':'tradeoff';
    return {grade,starDelta,marginDelta,rewardLeft,removedCore,weakened};
}

// Repair missing slots only; never silently replace a valid existing lineup.
// Preserve the season-wide opportunity budget when all rounds are new.
export function completeCwlLineups(options,existing){
    const {rounds,teamSize}=options;
    const incomplete=rounds.filter(r=>!r.fixed&&(existing[r.round]||[]).length<teamSize);
    if(!incomplete.length)return existing;
    const open=rounds.filter(r=>!r.fixed);
    if(open.every(r=>!(existing[r.round]||[]).length))return optimizeCwl(options).lineups;
    let result={...existing};
    for(const r of incomplete){
        const prior=result[r.round]||[];
        const locks={...options.lineupLocks,[r.round]:[...new Set([...(options.lineupLocks?.[r.round]||[]),...prior])]};
        const next=optimizeCwl({...options,lineupLocks:locks,onlyRound:r.round,existingLineups:result}).lineups[r.round]||[];
        // In case of impossible availability, preserve the remaining valid
        // members and leave open places rather than pretend the roster is full.
        result[r.round]=[...new Set([...prior,...next])].slice(0,teamSize);
    }
    return result;
}

export function optimizeCwl({roster,selected,unavailable={},teamSize,minRounds=3,rounds,rating,progress={},missedRounds={},reinstatedMisses={},lineupLocks={},excludeMissed=true,onlyRound=null,existingLineups={}}){
    const players=roster.filter(m=>selected.includes(m.tag)&&(!excludeMissed||!isAutoBlocked(m.tag,missedRounds,reinstatedMisses))).sort((a,b)=>a.tag.localeCompare(b.tag));
    const byTag=new Map(roster.map(m=>[m.tag,m]));
    const count=new Map(players.map(m=>[m.tag,rounds.filter(r=>r.fixed&&r.actual.includes(m.tag)).length]));
    const allOpen=rounds.filter(r=>!r.fixed);
    const open=allOpen.filter(r=>onlyRound===null||r.round===onlyRound);
    const held=allOpen.filter(r=>onlyRound!==null&&r.round!==onlyRound);
    const locked=(r,t)=>(lineupLocks[r]||[]).includes(t);
    // Actual earned stars, never projected stars, remove only reward priority. Until
    // then plan roughly enough opportunities to bridge the gap (including
    // extra attacks after a disappointing first three). Pending attacks help
    // the forecast but are not credited to the player's actual total.
    const goals=new Map(players.map(m=>{
        const p=progress[m.tag]||{stars:0,attacks:0,pending:0};
        const actual=count.get(m.tag)||0;
        if((p.stars||0)>=REWARD_STARS)return [m.tag,actual];
        const allowed=allOpen.filter(r=>!(unavailable[m.tag]||[]).includes(r.round));
        const scores=allowed.flatMap(r=>{const nearest=r.targets.slice().sort((a,b)=>Math.abs(targetTh(a)-m.th)-Math.abs(targetTh(b)-m.th));return nearest.slice(0,Math.max(1,Math.ceil(nearest.length/3))).map(t=>targetScore(rating,m,t));});
        const avg=scores.length?sum(scores)/scores.length:rating(m.tag,m.th,m.th).stars;
        const expected=Math.max(.5,Math.min(3,avg));
        const need=Math.max(0,minRounds-actual,Math.ceil(Math.max(0,REWARD_STARS-(p.stars||0)-expected*(p.pending||0))/expected));
        return [m.tag,actual+Math.min(ROUND_COUNT-actual,need)];
    }));
    // Count other planned opportunities without treating them as actual attacks.
    for(const r of held)for(const t of new Set(existingLineups[r.round]||[]))if(count.has(t))count.set(t,count.get(t)+1);
    // Give each still-eligible player the early opportunities first. Extra
    // predicted attempts for eight stars come only after the configured
    // minimum (and never outrank another player's first few opportunities).
    const opportunityValue=(tag,n)=>{
        if(n>goals.get(tag))return 0;
        if(n<=minRounds)return 1000-100*n;
        return Math.max(1,100-10*n);
    };
    const protection=new Map(open.map(r=>[r.round,competitiveBaseline(players.filter(m=>!(unavailable[m.tag]||[]).includes(r.round)),r,teamSize,rating)]));
    // Protect the opponent-specific core first, then optimize reward quotas
    // and matchup strength across the remaining slots in all open rounds.
    const start=0,g=[[]],node=()=>{g.push([]);return g.length-1;};
    const sink=node(),plNodes=players.map(()=>node());
    const slots=open.map(r=>Array.from({length:teamSize},(_,j)=>({node:node(),target:protection.get(r.round).targets[j]})));
    const links=[],quota=10000000,coreBonus=1e10;
    for(const slot of slots.flat())addEdge(g,slot.node,sink,1,0);
    players.forEach((m,i)=>{
        const pl=plNodes[i],need=Math.max(0,goals.get(m.tag)-count.get(m.tag));
        for(let ix=0;ix<Math.min(need,open.length);ix++)addEdge(g,start,pl,1,-quota/1000*opportunityValue(m.tag,count.get(m.tag)+ix+1));
        addEdge(g,start,pl,Math.max(0,open.length-need),0);
        open.forEach((r,j)=>{
            if((unavailable[m.tag]||[]).includes(r.round))return;
            const pr=node(),edge=addEdge(g,pl,pr,1,locked(r.round,m.tag)?-coreBonus*10:protection.get(r.round).core.includes(m.tag)?-coreBonus:0);
            links.push({tag:m.tag,round:r.round,edge});
            for(const slot of slots[j])addEdge(g,pr,slot.node,1,-Math.round(1000*(targetScore(rating,m,slot.target)+DEFENSE_WEIGHT*m.th)));
        });
    });
    flow(g,start,sink);
    const lineups=Object.fromEntries(rounds.map(r=>[r.round,r.fixed?tags(r.actual):held.includes(r)?(existingLineups[r.round]||[]).slice():links.filter(x=>x.round===r.round&&!x.edge.cap).map(x=>x.tag)]));
    for(const r of open)for(const t of lineups[r.round])count.set(t,count.get(t)+1);
    // Repair the flow if combined substitutions exceed a round's budget.
    // The strongest reference remains a hard fallback; never remove a core player.
    for(const r of open){
        const p=protection.get(r.round),lineup=lineups[r.round];
        const toMembers=ts=>ts.map(t=>byTag.get(t)).filter(Boolean);
        const loss=score=>Math.max(0,p.benchmark.stars-score.stars-p.limits.stars)+(p.benchmark.margin==null?0:Math.max(0,p.benchmark.margin-score.margin-p.limits.stars))+Math.max(0,p.benchmark.th-score.th-p.limits.th)*DEFENSE_WEIGHT;
        let current=p.score(toMembers(lineup));
        while(loss(current)>1e-8){
            const incoming=p.baseline.filter(t=>!lineup.includes(t));
            const outgoing=lineup.filter(t=>!p.baseline.includes(t)&&!p.core.includes(t)&&!locked(r.round,t));
            if(!incoming.length||!outgoing.length)break;
            let best=null;
            for(const a of incoming)for(const b of outgoing){
                const candidate=lineup.map(t=>t===b?a:t),score=p.score(toMembers(candidate));
                const damage=loss(score);
                const rewardCost=opportunityValue(b,count.get(b))-opportunityValue(a,count.get(a)+1);
                // First reduce strength loss; prefer preserving reward slots
                // for otherwise equivalent replacements.
                if(!best||damage<best.damage-1e-8||Math.abs(damage-best.damage)<=1e-8&&rewardCost<best.rewardCost)
                    best={a,b,score,damage,rewardCost};
            }
            if(!best)break;
            lineup[lineup.indexOf(best.b)]=best.a;
            count.set(best.a,count.get(best.a)+1);count.set(best.b,count.get(best.b)-1);
            current=best.score;
        }
    }
    // Repair can undo quotas unevenly across otherwise identical days.
    // Reinvest remaining safe capacity in players who still need opportunities.
    // Every accepted swap strictly increases the season-wide opportunity value;
    // a bounded scan avoids a costly full reoptimization in the browser.
    for(let pass=0;pass<teamSize*open.length;pass++){
        let best=null;
        for(const r of open){
            const p=protection.get(r.round),lineup=lineups[r.round];
            const current=lineup.map(t=>byTag.get(t));
            const totalTH=sum(current.map(m=>m.th));
            for(const a of players){
                if(lineup.includes(a.tag)||(unavailable[a.tag]||[]).includes(r.round))continue;
                const benefit=opportunityValue(a.tag,count.get(a.tag)+1);
                if(!benefit)continue;
                for(const b of current){
                    if(p.core.includes(b.tag)||locked(r.round,b.tag))continue;
                    const gain=benefit-opportunityValue(b.tag,count.get(b.tag));
                    if(gain<=0||best&&gain<best.gain)continue;
                    if(totalTH+a.th-b.th<p.benchmark.th-p.limits.th-1e-8)continue;
                    const score=p.score(current.map(m=>m.tag===b.tag?a:m));
                    if(score.stars<p.benchmark.stars-p.limits.stars-1e-8||p.benchmark.margin!=null&&score.margin<p.benchmark.margin-p.limits.stars-1e-8)continue;
                    const cost=(p.benchmark.margin==null?0:p.benchmark.margin-score.margin)+p.benchmark.stars-score.stars+DEFENSE_WEIGHT*(p.benchmark.th-score.th);
                    if(!best||gain>best.gain||gain===best.gain&&cost<best.cost-1e-8)best={r,a:a.tag,b:b.tag,gain,cost};
                }
            }
        }
        if(!best)break;
        const lineup=lineups[best.r.round];
        lineup[lineup.indexOf(best.b)]=best.a;
        count.set(best.a,count.get(best.a)+1);count.set(best.b,count.get(best.b)-1);
    }
    for(const r of open)lineups[r.round]=sortLineup(lineups[r.round],roster);
    const evaluate=r=>bestTargets(lineups[r.round].map(t=>byTag.get(t)).filter(Boolean),r.targets,rating);
    const deficits=players.filter(m=>count.get(m.tag)<goals.get(m.tag)).map(m=>({tag:m.tag,missing:goals.get(m.tag)-count.get(m.tag)}));
    return {lineups,deficits,goals:Object.fromEntries(goals),unfilled:open.reduce((n,r)=>n+Math.max(0,teamSize-lineups[r.round].length),0),counts:Object.fromEntries(count),rounds:open.map(r=>({round:r.round,...evaluate(r),core:protection.get(r.round).core,benchmarkStars:protection.get(r.round).benchmark.stars,benchmarkTh:protection.get(r.round).benchmark.th,limits:protection.get(r.round).limits}))};
}
