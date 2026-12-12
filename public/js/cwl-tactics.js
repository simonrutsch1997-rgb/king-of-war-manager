import {parseCoc,warPhase} from './util.js';
import {attackWindow} from './warPlan.js';
// One attack per player, independent of lineup selection. Shared CW marginal
// star model; only the additional best score on a base counts.
import {bestTargets,memberTh} from './cwl-planner.js';
import {warAttackSlots} from './combat-statistics.js';
import {expectedGain,combineStars,targetChoiceGrade} from './war-slots.js';
export const CWL_STRATEGIES=['mirror','max','manual','free'];
export const defaultCwlTactic=()=>({strategy:'mirror',binding:false,updateMode:'suggest',opponentTag:null,confirmed:false,targets:{},locks:[]});
const point=n=>[0,1,2,3].map(i=>Number(i===n));
const valid=p=>Array.isArray(p)&&p.length===4&&p.every(Number.isFinite);
export function cwlTacticPlan({players,bases,odds,settings={},opponentTag,confirmed=false,departed=new Set()}){
    const same=settings.opponentTag===opponentTag;
    const plan={...defaultCwlTactic(),...settings,opponentTag,confirmed,targets:{},locks:[]};
    if(confirmed)plan.enemyTags=bases.map(b=>b.tag).sort();else delete plan.enemyTags;
    const byBase=new Map(bases.map(b=>[b.tag,b]));
    const active=players.filter(p=>!p.attacks?.length&&!departed.has(p.tag));
    const board=new Map(bases.map(b=>[b.tag,point(Math.max(b.bestOpponentAttack?.stars||0,...players.flatMap(p=>(p.attacks||[]).filter(a=>a.defenderTag===b.tag).map(a=>a.stars||0))))]));
    const dist=(p,b)=>{const o=odds(p.tag,memberTh(p),memberTh(b),b.tag);return valid(o?.distribution)?o.distribution.map((v,i)=>v*(o.usage??1)+(i===0?1-(o.usage??1):0)):null;};
    const commit=(p,b)=>{plan.targets[p.tag]=b.tag;const d=dist(p,b);if(valid(d))board.set(b.tag,combineStars(board.get(b.tag),d));};
    // Keep already executed targets as historical assignment, never optimize them.
    for(const p of players.filter(p=>p.attacks?.length))if(same&&byBase.has(settings.targets?.[p.tag]))plan.targets[p.tag]=settings.targets[p.tag];
    if(plan.strategy==='free')return plan;
    for(const p of active){
        const b=same&&byBase.get(settings.targets?.[p.tag]);
        if(b&&(settings.locks?.includes(p.tag)||plan.strategy==='manual')){
            commit(p,b);if(settings.locks?.includes(p.tag))plan.locks.push(p.tag);
        }
    }
    const pending=active.filter(p=>!plan.targets[p.tag]&&!plan.locks.includes(p.tag));
    if(plan.strategy==='manual')return plan;
    if(plan.strategy==='mirror'){
        for(const p of pending){const b=bases.find(b=>b.mapPosition===p.mapPosition);if(b&&!Object.values(plan.targets).includes(b.tag))commit(p,b);}
        return plan;
    }
    // Globally optimal one-to-one first pass, using existing Hungarian solver.
    const available=bases.filter(b=>!Object.values(plan.targets).includes(b.tag)&&board.get(b.tag)[3]!==1);
    const targets=available.map((b,i)=>({tag:b.tag,th:memberTh(b),position:i+1}));
    const matches=bestTargets(pending.map(p=>({tag:p.tag,th:memberTh(p)})),targets,(tag,th,target,targetTag)=>{
        const p=players.find(p=>p.tag===tag),b=byBase.get(targetTag),d=dist(p,b);
        return {stars:valid(d)?expectedGain(d,board.get(b.tag)):0};
    });
    for(const a of matches.assignments)if(a.stars>0)commit(players.find(p=>p.tag===a.tag),available[a.targetPosition-1]);
    // Live cleanup can be better than an unused base. Re-evaluate free players
    // using the marginal gain after all already planned attacks.
    for(const p of pending.filter(p=>!plan.targets[p.tag])){
        const best=bases.map(b=>{const d=dist(p,b);return {b,g:valid(d)?expectedGain(d,board.get(b.tag)):0};}).sort((a,b)=>b.g-a.g)[0];
        if(best?.g>0)commit(p,best.b);
    }
    if(players.some(p=>p.attacks?.length)||plan.locks.length){
        // Locally improve the whole board, allowing deliberate cleanup only when it increases the total.
        let score=cwlProjectedStars(players,bases,plan.targets,odds);
        for(let pass=0;pass<2;pass++)for(const p of pending){
            const old=plan.targets[p.tag];let best=old;
            for(const b of bases){plan.targets[p.tag]=b.tag;const value=cwlProjectedStars(players,bases,plan.targets,odds);if(value!==null&&(score===null||value>score+1e-8)){score=value;best=b.tag;}}
            if(best)plan.targets[p.tag]=best;else delete plan.targets[p.tag];
        }
    }
    return plan;
}
export function cwlProjectedStars(players,bases,targets,odds){
    if(!bases.length||new Set(bases.map(b=>b.tag)).size!==bases.length||new Set(players.map(p=>p.tag)).size!==players.length)return null;
    const board=new Map(bases.map(b=>[b.tag,point(Math.max(b.bestOpponentAttack?.stars||0,...players.flatMap(p=>(p.attacks||[]).filter(a=>a.defenderTag===b.tag).map(a=>a.stars||0))))]));
    for(const p of players){if(p.attacks?.length)continue;const b=bases.find(b=>b.tag===targets[p.tag]);if(!b)continue;const o=odds(p.tag,memberTh(p),memberTh(b),b.tag),d=valid(o?.distribution)?o.distribution.map((v,i)=>v*(o.usage??1)+(i===0?1-(o.usage??1):0)):null;if(!valid(d))return null;board.set(b.tag,combineStars(board.get(b.tag),d));}
    return [...board.values()].reduce((s,d)=>s+d.reduce((n,p,i)=>n+p*i,0),0);
}

// Use the identical assignment rules for previewing and accepting a swap.
export function cwlTacticAfterSwap(plan,out,incoming){
    const targets={...plan.targets},locks=[...(plan.locks||[])];
    if(!out)return {...plan,targets,locks};
    const target=targets[out],locked=locks.includes(out);
    delete targets[out];
    if(target&&(locked||plan.strategy==='manual'))targets[incoming]=target;
    return {...plan,targets,locks:locks.filter(t=>t!==out).concat(target&&locked?[incoming]:[])};
}

// Evaluate the actual effect of a manual target edit, keeping all other
// assignments unchanged. Duplicate targets only earn marginal stars.
export function assessCwlTargets({players,bases,targets,odds,attacker,departed=new Set(),candidatePlan=null}){
    const available=players.filter(p=>!departed.has(p.tag)||p.attacks?.length);
    if(!available.some(p=>p.tag===attacker.tag&&!p.attacks?.length))return [];
    const baseline=cwlProjectedStars(available,bases,targets,odds);
    const without={...targets};delete without[attacker.tag];
    const noAttack=cwlProjectedStars(available,bases,without,odds);
    const choices=bases.map(b=>{
        const o=odds(attacker.tag,memberTh(attacker),memberTh(b),b.tag);
        const known=valid(o?.distribution);
        const proposed=candidatePlan?candidatePlan(b.tag):{...targets,[attacker.tag]:b.tag};
        const score=known?cwlProjectedStars(available,bases,proposed,odds):null;
        const rest={...proposed};delete rest[attacker.tag];
        const alternative=candidatePlan?cwlProjectedStars(available,bases,rest,odds):noAttack;
        const contribution=score!==null&&alternative!==null?score-alternative:null;
        return {base:b,score,contribution,delta:score!==null&&baseline!==null?score-baseline:null,p3:known?o.distribution[3]:null,mu:known?o.distribution.reduce((sum,v,i)=>sum+i*v,0):null};
    });
    const best=Math.max(-Infinity,...choices.filter(c=>c.score!==null).map(c=>c.score));
    return choices.map(c=>({...c,grade:targetChoiceGrade(c,best)}));
}

// Compare the published targets against the same board and attendance odds.
export function cwlDynamicSuggestion({players,bases,odds,published,departed=new Set(),threshold=.15}){
    if(!published?.confirmed||published.strategy==='free'||published.updateMode==='static')return null;
    const available=players.filter(p=>!departed.has(p.tag)||p.attacks?.length);
    const candidate=cwlTacticPlan({players,bases,odds,settings:{...published,strategy:'max'},opponentTag:published.opponentTag,confirmed:true,departed});
    const before=cwlProjectedStars(available,bases,published.targets,odds),after=cwlProjectedStars(available,bases,candidate.targets,odds);
    const changes=available.filter(p=>!p.attacks?.length&&!(published.locks||[]).includes(p.tag)&&(published.targets[p.tag]||null)!==(candidate.targets[p.tag]||null)).map(p=>({tag:p.tag,from:published.targets[p.tag]||null,to:candidate.targets[p.tag]||null}));
    if(before===null||after===null||!changes.length||after-before<threshold)return null;
    return {before,after,changes,plan:{...candidate,updateMode:published.updateMode||'suggest'}};
}

/** Only a confirmed, published target in force over the entire observed attack
 * window is enforceable. A later/uncertain revision never penalizes a player. */
export function cwlPublishedDecision(war,tag,attack,history=[]){
    if(war.kind!=='cwl'||!attack||!Number.isInteger(attack.order)||attack.order<1||!war.clan?.members?.some(m=>m.tag===tag)||!war.opponent?.members?.some(m=>m.tag===attack.defenderTag))return null;
    const start=+parseCoc(war.startTime),end=+parseCoc(war.endTime);
    if(!Number.isFinite(start)||!Number.isFinite(end)||end<=start)return null;
    const window=attackWindow(war,attack.order);
    if(war.timeline?.length&&!window)return null;
    const {from,to}=window||{from:start,to:end};
    const decision=revision=>{
        if(!revision||!cwlReleaseConfirmed(war,revision))return null;
        const tactic=revision.tactics[war.round],target=tactic.targets?.[tag];
        if(!tactic.binding||tactic.strategy==='free'||!target)return null;
        const penalty=revision.roundPenalties?.[war.round]||revision.penalty||'loss';
        return {target,penalty};
    };
    const times=history.map(v=>Date.parse(v.at));
    if(times.some((t,i)=>!Number.isFinite(t)||i>0&&t<=times[i-1]))return null;
    let selected=null;
    for(let i=0;i<history.length;i++){
        const t=times[i],next=decision(history[i]);
        if(t<=from)selected=next;
        else if(t<=to){if(!selected||!next||selected.target!==next.target||selected.penalty!==next.penalty)return null;}
        else break;
    }
    if(!selected)return null;
    return {verdict:selected.target===attack.defenderTag?'onTarget':'violation',penalty:selected.penalty};
}

export const cwlPublishedVerdict=(...args)=>cwlPublishedDecision(...args)?.verdict??null;

// A release is only confirmed against the real, complete game lineup.
export function cwlReleaseConfirmed(war,published){
    const t=published?.tactics?.[war?.round],lineup=published?.lineups?.[war?.round];
    return !!(t?.confirmed&&war?.opponent?.tag===t.opponentTag&&war.teamSize>0&&war.opponent.members?.length===war.teamSize&&war.clan?.members?.length===war.teamSize&&new Set(war.clan.members.map(p=>p.tag)).size===war.teamSize&&new Set(war.opponent.members.map(p=>p.tag)).size===war.teamSize&&lineup?.length===war.teamSize&&new Set(lineup).size===war.teamSize&&war.clan.members.every(p=>lineup.includes(p.tag))&&Object.entries(t.targets||{}).every(([attacker,tag])=>lineup.includes(attacker)&&war.opponent.members.some(p=>p.tag===tag))&&(!t.enemyTags||t.enemyTags.length===war.teamSize&&war.opponent.members.every(p=>t.enemyTags.includes(p.tag))));
}
export function cwlReleaseStatus(war,published,round=war?.round){
    const lineup=published?.lineups?.[round],tactic=published?.tactics?.[round];
    if(war?.state==='warEnded')return 'ended';
    const releaseState=tactic?'provisional':lineup?.length?'lineup':'draft';
    const ownKnown=war?.teamSize>0&&war.clan?.members?.length===war.teamSize&&new Set(war.clan.members.map(p=>p.tag)).size===war.teamSize;
    const ownMatches=ownKnown&&lineup?.length===war.teamSize&&new Set(lineup).size===war.teamSize&&war.clan.members.every(p=>lineup.includes(p.tag));
    // During preparation the game roster is still editable. The published
    // draft remains valid; only the locked battle-day roster requires review.
    if(ownKnown&&!ownMatches)return war.state==='inWar'?'lineup-review':releaseState;
    const known=ownKnown&&war.opponent?.members?.length===war.teamSize&&new Set(war.opponent.members.map(p=>p.tag)).size===war.teamSize;
    if(known&&!tactic)return 'missing-tactics';
    if(cwlReleaseConfirmed(war,published))return 'confirmed';
    if(known&&tactic)return 'tactics-review';
    return releaseState;
}
export function cwlReviewReminders(seasons=[],releases={},clanTag,suggestionFor=null,now=Date.now()){
    const rows=seasons.filter(s=>s.state!=='ended').flatMap(s=>{
        const published=releases[String(s.season).slice(0,7)]?.published;
        return (s.wars||[]).filter(w=>w.ours&&w.clan?.tag===clanTag&&['preparation','inWar'].includes(w.state)&&Number.isFinite(+parseCoc(w.endTime))&&+parseCoc(w.endTime)>now&&w.teamSize>0&&w.clan?.members?.length===w.teamSize&&w.opponent?.members?.length===w.teamSize).flatMap(w=>{
            let status=cwlReleaseStatus(w,published);
            const live=w.state==='inWar'&&warPhase(w,now)==='inWar';
            const slots=warAttackSlots({...w,kind:'cwl'},w.clan,{preparation:!live});
            if(live&&slots.remaining===0)return [];
            if(!slots.players||!warAttackSlots({...w,kind:'cwl'},w.opponent,{preparation:true}).players)return [];
            const suggestion=status==='confirmed'&&live?suggestionFor?.(w,published.tactics[w.round]):null;
            if(suggestion)status='optimization';
            return ['lineup-review','missing-tactics','tactics-review','optimization'].includes(status)?[{season:s.season,round:w.round,opponent:w.opponent.name||w.opponent.tag,live,status,...(suggestion?{changes:suggestion.changes}: {})}]:[];
        });
    }).sort((a,b)=>Number(b.live)-Number(a.live)||a.round-b.round);
    const seen=new Set();return rows.filter(r=>{const key=String(r.season).slice(0,7)+'|'+r.round;if(seen.has(key))return false;seen.add(key);return true;});
}
