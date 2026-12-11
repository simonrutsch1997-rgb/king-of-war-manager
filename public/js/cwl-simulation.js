/** Monte Carlo CWL forecast: known wars are immutable, unknown pairings are
 * sampled without repeat opponents or double-booking a clan. Each match is
 * simulated once per league run and contributes its stars and win bonus to
 * both sides. Reuses the CW predictor's attack, TH, destruction and pace model. */
import {makeSide,paceScenarios} from './predict.js';
import {PRIOR_SKILL,neutralAttackStars,estimateMatchup} from './matchup-model.js';
import {completeWar,forecastAttackHistory,matchupEvidence,destructionEvidence,learnedUsage} from './matchup-history.js';
import {forecastOpponent,memberTh} from './cwl-planner.js';
import {parseCoc,scoreResult} from './util.js';
const sum=a=>a.reduce((s,n)=>s+n,0);
const clamp=(x,lo,hi)=>Math.max(lo,Math.min(hi,x));
const pair=(a,b)=>[a,b].sort().join('|');
const shuffle=(a,r)=>{const b=a.slice();for(let i=b.length-1;i>0;i--){const j=Math.floor(r()*(i+1));[b[i],b[j]]=[b[j],b[i]];}return b;};
function rng(seed){let a=seed>>>0;return ()=>{a=(a+0x6D2B79F5)>>>0;let t=a;t=Math.imul(t^t>>>15,t|1);t^=t+Math.imul(t^t>>>7,t|61);return ((t^t>>>14)>>>0)/4294967296;};}
const hash=s=>[...s].reduce((h,c)=>Math.imul(h^c.charCodeAt(0),16777619),2166136261);
const timeString=t=>new Date(t).toISOString().replace(/[-:]/g,'');
const range=n=>Array.from({length:n},(_,i)=>i);
const th=m=>memberTh(m)??m?.th;
const safeTh=m=>Number.isInteger(th(m))&&th(m)>0;

/** Sample a valid round robin that respects the observed schedule. If the
 * API has not revealed the next war tags, full fixture order is uncertain. */
export function sampleSchedule(tags,known,roundCount,r,limit=25000){
    if(tags.length<2||tags.length%2||roundCount!==tags.length-1)return null;
    const valid=new Set(tags),used=new Set(),rounds=range(roundCount).map(()=>[]);
    for(const w of known){
        const a=w.clan?.tag,b=w.opponent?.tag,i=w.round-1,k=pair(a,b);
        if(!valid.has(a)||!valid.has(b)||a===b||!rounds[i]||used.has(k)||rounds[i].some(([x,y])=>[x,y].includes(a)||[x,y].includes(b)))return null;
        rounds[i].push([a,b]);used.add(k);
    }
    const order=range(roundCount).sort((a,b)=>rounds[b].length-rounds[a].length);
    let visits=0;
    function fill(i){
        if(++visits>limit)return false;
        if(i===order.length)return true;
        const rd=rounds[order[i]],busy=new Set(rd.flat()),free=tags.filter(t=>!busy.has(t));
        if(!free.length)return fill(i+1);
        // Most constrained clan first.
        free.sort((a,b)=>free.filter(t=>t!==a&&!used.has(pair(a,t))).length-free.filter(t=>t!==b&&!used.has(pair(b,t))).length);
        const a=free[0];
        for(const b of shuffle(free.slice(1).filter(t=>!used.has(pair(a,t))),r)){
            const k=pair(a,b);used.add(k);rd.push([a,b]);
            if(fill(i))return true;
            rd.pop();used.delete(k);
        }
        return false;
    }
    return fill(0)?rounds:null;
}
function dedup(wars){const seen=new Set();return wars.filter(w=>w.id&&!seen.has(w.id)&&(seen.add(w.id),true));}
function unitMembers(list){return (list||[]).filter(safeTh).map((m,i)=>({...m,townhallLevel:th(m),mapPosition:m.mapPosition||i+1,attacks:m.attacks||[]}));}

/** Preserve known board scores for compact live foreign wars: rebuild best
 * attacks from recorded attacks. Refuse to treat inconsistent data as zero. */
function board(side,other){
    const members=unitMembers(side.members),defenders=unitMembers(other.members);
    if(!members.length||!defenders.length)return null;
    const best=new Map(defenders.map(m=>[m.tag,{tag:m.tag,th:m.townhallLevel,best:0,bestDest:0}]));
    for(const m of members)for(const a of m.attacks){
        const b=best.get(a.defenderTag);
        if(!b||!Number.isInteger(a.stars)||a.stars<0||a.stars>3||!Number.isFinite(a.destructionPercentage))return null;
        if(a.stars>b.best||a.stars===b.best&&a.destructionPercentage>b.bestDest){b.best=a.stars;b.bestDest=a.destructionPercentage;}
    }
    const bases=[...best.values()],stars=sum(bases.map(b=>b.best)),dest=sum(bases.map(b=>b.bestDest))/bases.length;
    if(stars!==(side.stars||0)||Math.abs(dest-(side.destructionPercentage||0))>.12||sum(members.map(m=>m.attacks.length))!==(side.attacks||0))return null;
    return {members,bases};
}
function observedForm(history,tag,known){
    const attacks=history.attacks.filter(a=>!a.external&&a.clan===tag);
    const neutral=a=>neutralAttackStars(a.stars,a.gap);
    const groups=new Map();
    for(const a of attacks){const row=groups.get(a.end)||[];row.push(neutral(a));groups.set(a.end,row);}
    const recent=attacks.slice().sort((a,b)=>b.end.localeCompare(a.end)).slice(0,180);
    const weight=a=>a.kind==='cwl'?1:.35;
    let skillSum=sum(recent.map(a=>neutral(a)*weight(a))),skillWeight=sum(recent.map(weight));
    let extraUsed=0,extraSlots=0;
    for(const w of known){
        const side=w.clan?.tag===tag?w.clan:w.opponent?.tag===tag?w.opponent:null;
        if(!side||completeWar(w)||side.members?.length||!(side.attacks>0)||!Number.isFinite(side.stars))continue;
        // Score-only observations can still inform rough strength/usage,
        // but are downweighted because matchup and cleanup are unknown.
        const n=.25*side.attacks;
        skillSum+=n*clamp(side.stars/side.attacks,0,3);skillWeight+=n;
        if(w.state==='warEnded'){extraUsed+=side.attacks;extraSlots+=w.teamSize||side.attacks;}
    }
    const skill=(skillSum+12*PRIOR_SKILL)/(skillWeight+12);
    const daily=[...groups.values()].filter(a=>a.length>=4).map(a=>sum(a)/a.length);
    const variance=daily.length>1?sum(daily.map(x=>(x-skill)**2))/daily.length:.04;
    const spread=clamp(Math.sqrt(variance),.10,.35);
    const appearances=history.appearances.filter(a=>!a.external&&a.clan===tag&&a.kind==='cwl');
    const usage=clamp((sum(appearances.map(a=>a.used))+extraUsed+8*.9)/(sum(appearances.map(a=>a.available))+extraSlots+8),0,1);
    return {skill,spread,usage,n:attacks.length};
}
export function cwlTacticalOdds(wars,clanTag,{archiveWars=[],matchupProfiles=[],now=Date.now()}={}){
    const context={kind:'cwl',startTime:timeString(now)},known=dedup(wars);
    const history=forecastAttackHistory(known,context.startTime,{includeLive:true,archiveWars,matchupProfiles});
    const form=observedForm(history,clanTag,known),cache=new Map();
    return (tag,level,target,targetTag)=>{
        const key=[tag,level,target,targetTag].join('|');
        if(!cache.has(key)){
            const estimates=[-1,0,1].map(offset=>estimateMatchup(history,context,clanTag,tag,level,target,clamp(form.skill+offset*form.spread,.3,3),targetTag));
            const distribution=[0,1,2,3].map(i=>.25*estimates[0].distribution[i]+.5*estimates[1].distribution[i]+.25*estimates[2].distribution[i]);
            cache.set(key,{distribution,mu:distribution.reduce((n,p,i)=>n+p*i,0),p3:distribution[3],usage:learnedUsage(history,context,tag,form.usage)});
        }
        return cache.get(key);
    };
}
function sampler(side,other,history,context,form,now,war,targets={}){
    const b=board(side,other);
    if(!b)return null;
    const {members,bases}=b;
    const evidence=members.map(m=>{
        const ev=new Map(),dest=new Map();
        for(const b of bases){
            const e=matchupEvidence(history,context,side.tag,m.tag,m.townhallLevel,b.th,b.tag);
            ev.set(b.tag,e);dest.set(b.tag,destructionEvidence(e));
        }
        return {ev,dest};
    });
    const usage=new Map(members.map(m=>[m.tag,learnedUsage(history,context,m.tag,form.usage)]));
    const start=war&&parseCoc(war.startTime)?.getTime(),end=war&&parseCoc(war.endTime)?.getTime();
    const tau=war?.state==='inWar'&&end>start?clamp((now-start)/(end-start),0,.995):0;
    const pace=paceScenarios(members,m=>usage.get(m.tag),1,1-(1-tau)**1.4,tau**3,.25);
    const draws=[form.skill-form.spread,form.skill,form.skill+form.spread].map(skill=>makeSide(members.map((m,i)=>({skill:clamp(skill,.3,3),th:m.townhallLevel,remaining:Math.max(0,1-m.attacks.length),usage:pace.slot(i),pos:m.mapPosition,targetTag:targets[m.tag],evidence:evidence[i].ev,destruction:evidence[i].dest})),bases));
    return r=>{const u=r();return draws[u<.25?0:u<.75?1:2](r,pace.draw(r()));};
}
const stat=xs=>{const s=xs.slice().sort((a,b)=>a-b);return {mean:sum(xs)/xs.length,lo:s[Math.floor(.1*(s.length-1))],hi:s[Math.floor(.9*(s.length-1))]};};
const accumulator=()=>({s:[],t:[],d:[],e:[],w:0,l:0,draw:0,n:0,opponents:new Map(),observed:0});
function addMatch(acc,s,t,d,e,opp,observed){
    acc.s.push(s);acc.t.push(t);acc.d.push(d);acc.e.push(e);acc.n++;
    const res=scoreResult(s,t,Math.round(d*100),Math.round(e*100));
    if(res==='win')acc.w++;else if(res==='loss')acc.l++;else acc.draw++;
    acc.opponents.set(opp,(acc.opponents.get(opp)||0)+1);if(observed)acc.observed++;
    return res;
}
function result(acc){return acc.n?{us:{...stat(acc.s),dest:sum(acc.d)/acc.n},them:{...stat(acc.t),dest:sum(acc.e)/acc.n},pWin:acc.w/acc.n,pDraw:acc.draw/acc.n,pLoss:acc.l/acc.n,observed:acc.observed===acc.n,opponents:[...acc.opponents].map(([tag,n])=>({tag,p:n/acc.n})).sort((a,b)=>b.p-a.p)}:null;}

/** Real final wars are always exact; future rounds need real registered
 * player rosters and a complete own planned lineup. No fabricated league. */
export function simulateCwl({season,ownTag,roster,lineups,teamSize,historyWars=[],archiveWars=[],matchupProfiles=[],now=Date.now(),sims=1200,detailPairs=[],tactics={}}){
    const clans=season?.group?.clans||[];
    if(!clans.some(c=>c.tag===ownTag)||clans.length<2)return {reason:'No opponent group known yet.'};
    const roundCount=season.group.rounds?.length||clans.length-1,tags=clans.map(c=>c.tag);
    const known=dedup(season.wars||[]).filter(w=>w.state!=='notInWar');
    const cutoff=timeString(now),history=forecastAttackHistory(dedup([...known,...historyWars]),cutoff,{includeLive:true,archiveWars,matchupProfiles});
    const context={kind:'cwl',startTime:cutoff};
    const forms=new Map(tags.map(t=>[t,observedForm(history,t,known)]));
    const r=rng(hash(season.season+'|'+sims+'|'+known.map(w=>w.id+':'+w.clan.stars+':'+w.opponent.stars).join('|')));
    const schedules=[];
    const scheduleEvidence=[...known,...(season.group.schedule||[]).filter(m=>!known.some(w=>w.round===m.round&&pair(w.clan.tag,w.opponent.tag)===pair(m.clanTag,m.opponentTag))).map(m=>({round:m.round,clan:{tag:m.clanTag},opponent:{tag:m.opponentTag}}))];
    for(let i=0;i<24;i++){const s=sampleSchedule(tags,scheduleEvidence,roundCount,r);if(s)schedules.push(s);}
    if(!schedules.length)return {reason:'CWL schedule incomplete or inconsistent.'};
    const knownByPair=new Map(known.map(w=>[pair(w.clan.tag,w.opponent.tag),w]));
    const rosterByTag=new Map(roster.map(m=>[m.tag,m]));
    const clansByTag=new Map(clans.map(c=>[c.tag,c]));
    const membersFor=(tag,rd)=>tag===ownTag?unitMembers((lineups[rd]||[]).map(t=>rosterByTag.get(t)).filter(Boolean))
        :unitMembers(forecastOpponent(clansByTag.get(tag),known,teamSize,rd));
    const fixtures=new Map();
    function fixture(a,b,rd){
        const k=pair(a,b)+'|'+rd;
        if(fixtures.has(k))return fixtures.get(k);
        const w=knownByPair.get(pair(a,b)),actual=w?.round===rd?w:null;
        const score=s=>[s.stars||0,s.destructionPercentage||0];
        let f=null;
        if(actual?.state==='warEnded'){
            const x=actual.clan.tag===a?actual.clan:actual.opponent,y=actual.clan.tag===a?actual.opponent:actual.clan;
            if([x.stars,y.stars,x.destructionPercentage,y.destructionPercentage].every(Number.isFinite)){const [s,d]=score(x),[t,e]=score(y);f=()=>({s,t,d,e,observed:true});}
        }else if((!actual&&season.state!=='ended')||(actual&&['inWar','preparation'].includes(actual.state))){
            const side=tag=>({tag,members:membersFor(tag,rd),stars:0,destructionPercentage:0,attacks:0});
            const x=actual?(actual.clan.tag===a?actual.clan:actual.opponent):side(a);
            const y=actual?(actual.clan.tag===a?actual.opponent:actual.clan):side(b);
            if(x.members?.length===teamSize&&y.members?.length===teamSize){
                const tactic=tactics[rd],targets=tactic?.strategy!=='free'&&tactic?.opponentTag===(a===ownTag?b:a)?tactic.targets:{};
                const X=sampler(x,y,history,context,forms.get(a),now,actual,a===ownTag?targets:{}),Y=sampler(y,x,history,context,forms.get(b),now,actual,b===ownTag?targets:{});
                if(X&&Y)f=()=>{const [s,d]=X(r),[t,e]=Y(r);return {s,t,d,e,observed:false};};
            }
        }
        fixtures.set(k,f);return f;
    }
    // A final ranking is only projected if every scheduled match has enough data.
    const allSchedules=schedules.map(s=>s.map((pairs,i)=>pairs.map(p=>{const [a,b]=p.slice().sort();return {a,b,rd:i+1,sample:fixture(a,b,i+1)};})));
    const complete=allSchedules.every(s=>s.every(rd=>rd.every(m=>m.sample)));
    const perRound=range(roundCount).map(accumulator);
    const standing=new Map(tags.map(t=>[t,{ranks:[],stars:[],wins:[],dest:[],progress:range(roundCount).map(()=>[])}]));
    const observedMatches=new Set(known.filter(w=>w.state==='warEnded').map(w=>pair(w.clan.tag,w.opponent.tag))).size;
    for(let i=0;i<sims;i++){
        const s=allSchedules[Math.floor(r()*allSchedules.length)];
        const totals=new Map(tags.map(t=>[t,{stars:0,dest:0,wins:0}]));
        for(const matches of s){
            for(const {a,b,rd,sample} of matches){
                if(!sample)continue;
                const {s,t,d,e,observed}=sample();
                const res=scoreResult(s,t,Math.round(d*100),Math.round(e*100));
                const x=totals.get(a),y=totals.get(b);
                x.stars+=s+(res==='win'?10:0);y.stars+=t+(res==='loss'?10:0);x.dest+=d*teamSize;y.dest+=e*teamSize;
                x.wins+=Number(res==='win');y.wins+=Number(res==='loss');
                if(a===ownTag)addMatch(perRound[rd-1],s,t,d,e,b,observed);
                else if(b===ownTag)addMatch(perRound[rd-1],t,s,e,d,a,observed);
            }
            if(complete)for(const [tag,tot] of totals)standing.get(tag).progress[matches[0].rd-1].push(tot.stars);
        }
        if(complete){
            const ranked=[...totals].sort((a,b)=>b[1].stars-a[1].stars||b[1].dest-a[1].dest);
            for(let j=0;j<ranked.length;j++){
                const [tag,x]=ranked[j],p=standing.get(tag);
                // Equal stars and destruction share the same position; no fake tiebreaker.
                p.ranks.push(ranked.findIndex(([,v])=>v.stars===x.stars&&Math.abs(v.dest-x.dest)<.005)+1);
                p.stars.push(x.stars);p.wins.push(x.wins);p.dest.push(x.dest);
            }
        }
    }
    const rounds=perRound.map((a,i)=>({round:i+1,...result(a),available:a.n===sims}));
    const standings=complete?[...standing].map(([tag,p])=>({tag,name:clansByTag.get(tag).name,rank:stat(p.ranks),stars:stat(p.stars),wins:stat(p.wins),rankProbabilities:tags.map((_,i)=>p.ranks.filter(n=>n===i+1).length/sims),pFirst:p.ranks.filter(n=>n===1).length/sims,pTop3:p.ranks.filter(n=>n<=3).length/sims,progress:p.progress.map(stat)})).sort((a,b)=>a.rank.mean-b.rank.mean):[];
    // Conditional attack odds use the same three clan-form scenarios and
    // individual matchup evidence as the season simulation, excluding absence.
    const matchupOdds={};
    for(const {ours,enemy,enemyClan} of detailPairs){
        for(const [attacker,target,clan] of [[ours,enemy,ownTag],[enemy,ours,enemyClan]]){
            const form=forms.get(clan);
            if(!form||!safeTh(attacker)||!safeTh(target))continue;
            const estimates=[-1,0,1].map(offset=>estimateMatchup(history,context,clan,attacker.tag,th(attacker),th(target),clamp(form.skill+offset*form.spread,.3,3),target.tag));
            const weighted=key=>.25*estimates[0][key]+.5*estimates[1][key]+.25*estimates[2][key];
            matchupOdds[attacker.tag+'|'+target.tag]={mu:weighted('mu'),p3:weighted('p3')};
        }
    }
    return {rounds,standings,complete,matchupOdds,observedMatches,possibleMatches:tags.length*roundCount/2,sims,scheduleScenarios:new Set(schedules.map(s=>s.map(rd=>rd.map(([a,b])=>pair(a,b)).sort().join(',')).join(';'))).size,liveAttacks:history.attacks.length,form:Object.fromEntries(forms)};
}
