import {bestTargets} from './cwl-planner.js';
// Two explicit slots; a new unsaved plan starts with a mirror proposal.
export function attackSlots(war,plan){
    const blank=()=>({target:null,locked:false,manual:false});
    const mirror=new Map(war.opponent.members.map(e=>[e.mapPosition,e.tag]));
    return Object.fromEntries(war.clan.members.map(m=>[m.tag,[0,1].map(i=>plan.slots?{...(plan.slots[m.tag]?.[i]||blank())}:{...blank(),target:i===0?mirror.get(m.mapPosition)||null:null})]));
}
export function slotEditable(war,plan,m,index,phase){
    if(phase==='preparation')return true;
    return phase==='inWar'&&(m.attacks?.length||0)<=index&&plan.rules.liveEdits!=='never'&&(plan.rules.liveEdits!=='second'||index===1);
}
// A physical target must exist and may be attacked by the same player only
// once. A cleanup target is conditional in preparation, but during combat it
// must still be open (and, for the next attack, already hit).
export function cwTargetProblem(war,member,index,target,pair,rules,{phase='inWar',known=true,checkPair=true}={}){
    if(!target)return null;
    if(!war.opponent?.members?.some(e=>e.tag===target))return 'Ziel nicht mehr im Gegnerkader.';
    const actual=member.attacks||[];
    if(actual.some(a=>a.defenderTag===target))return 'Dieses Ziel wurde bereits von diesem Spieler angegriffen.';
    if(checkPair&&pair?.some((s,j)=>j!==index&&j>=actual.length&&s.target===target))return 'Dasselbe Ziel ist bereits für den anderen Angriff eingeplant.';
    if(phase==='inWar'&&index===1&&rules.secondAttack==='cleanup'&&known){
        const hits=war.clan.members.flatMap(p=>p.attacks||[]).filter(a=>a.defenderTag===target);
        if(hits.some(a=>a.stars===3))return 'Aufräumziel bereits mit 3 Sternen abgeschlossen.';
        if(actual.length===index&&!hits.length)return 'Aufräumziel wurde noch nicht angegriffen.';
    }
    return null;
}
// Batch moves are atomic: an incompatible first-target change must not
// silently displace a fixed slot or consume a player's second assignment.
export function applyCwFirstTargets(war,slots,owners,departed=new Set()){
    const out=structuredClone(slots),byTag=new Map();
    for(const [target,tag] of owners)if(tag)byTag.set(tag,target);
    for(const m of war.clan.members){
        const pair=out[m.tag],target=byTag.get(m.tag)||null;
        if(target===pair[0].target)continue;
        if(pair[0].locked||departed.has(m.tag))return {slots,error:'Fixiertes Ziel oder ausgeschiedener Spieler betroffen: '+m.name+'.'};
        const problem=cwTargetProblem(war,m,0,target,pair,{}, {phase:'preparation'});
        if(problem)return {slots,error:m.name+': '+problem};
        pair[0]={target,locked:false,manual:!!target};
    }
    return {slots:out,error:null};
}
export function slotOwn(plan,tag,nth){
    return [plan.slots?.[tag]?.[nth-1]?.target].filter(Boolean);
}
export function slotBinding(plan,tag,nth){
    return plan.rules.manualBinding==='binding'&&(nth===1?plan.rules.firstAttack:plan.rules.secondAttack)==='free'&&plan.slots?.[tag]?.[nth-1]?.manual===true;
}
/** Expected increase in best stars, with independent attack distributions. */
export function expectedGain(p,current){
    return p.reduce((n,x,i)=>n+x*current.reduce((s,y,j)=>s+y*Math.max(0,i-j),0),0);
}
export function combineStars(a,b){
    const c=[0,0,0,0];for(let i=0;i<4;i++)for(let j=0;j<4;j++)c[Math.max(i,j)]+=a[i]*b[j];return c;
}
/** Shared tactical choice grade. Compare marginal team contribution, not
 * only the probability of three stars. A legal but poor choice stays selectable. */
export function targetChoiceGrade({score,contribution,p3,mu},best){
    if(![score,contribution,p3,mu,best].every(Number.isFinite))return 'unknown';
    if(contribution<.05||best-score>.65||mu<1.8)return 'risk';
    if(best-score>.15||p3<.3)return 'tradeoff';
    return p3>=.6?'better':'neutral';
}

/** Preparation: one planned primary attack per enemy base. Max mode allocates
 * up to two attacks per player, and leaves unused capacity genuinely free.
 * The matching is globally optimal for the sum of conditional first-hit stars,
 * not a prediction of the final result or a multi-attack cleanup simulation.
 */
export function optimizePreparation(war,plan,slots,odds,mode,departed=new Set()){
    const out=structuredClone(slots),players=war.clan.members.filter(m=>!departed.has(m.tag)),bases=war.opponent.members;
    const reserved=new Set();
    for(const m of players)for(let i=0;i<2;i++){
        const s=out[m.tag][i];
        if(s.locked&&s.target)reserved.add(s.target);
        else out[m.tag][i]={target:null,locked:false,manual:false};
    }
    const assign=(m,i,b)=>{out[m.tag][i]={target:b.tag,locked:false,manual:false};reserved.add(b.tag);};
    if(mode==='mirror')for(const m of players){
        const b=bases.find(b=>b.mapPosition===m.mapPosition);
        if(b&&!reserved.has(b.tag)&&!out[m.tag][0].locked)assign(m,0,b);
    }
    const candidates=players.flatMap(m=>[0,1].filter(i=>!out[m.tag][i].locked&&!out[m.tag][i].target&&(i===0||mode==='max'&&plan.rules.secondAttack!=='cleanup'||plan.rules.secondAttack==='assigned')).map(i=>({tag:m.tag+':'+i,th:m.townhallLevel,m,i})));
    const remaining=bases.filter(b=>!reserved.has(b.tag)).map(b=>({tag:b.tag,th:b.townhallLevel,position:b.mapPosition}));
    const matches=bestTargets(candidates,remaining,(key,th,target,targetTag)=>{
        const c=candidates.find(x=>x.tag===key),p=odds?.(c.m.tag,th,target,targetTag)?.distribution;
        return {stars:Array.isArray(p)&&p.length===4?p.reduce((s,v,i)=>s+i*v,0):0};
    });
    for(const a of matches.assignments){
        if(a.stars<=0)continue;
        const c=candidates.find(x=>x.tag===a.tag),b=bases.find(x=>x.mapPosition===a.targetPosition);
        if(c&&b)assign(c.m,c.i,b);
    }
    // A player with only one planned target should have it in slot 1, unless
    // slot 2 was explicitly fixed. No invented second target for free attacks.
    for(const m of players){const [a,b]=out[m.tag];if(!a.target&&!a.locked&&b.target&&!b.locked){out[m.tag][0]=b;out[m.tag][1]={target:null,locked:false,manual:false};}}
    // In maximum mode, use otherwise open slots only when a follow-up
    // improves the expected best result. Perfectly covered bases need no
    // additional speculative target. Cleanup-only attacks stay dynamic.
    if(mode==='max'&&plan.rules.secondAttack!=='cleanup'){
        const current=new Map(bases.map(b=>[b.tag,[1,0,0,0]]));
        const dist=(m,b)=>odds?.(m.tag,m.townhallLevel,b.townhallLevel,b.tag)?.distribution;
        for(const m of players)for(const slot of out[m.tag]){
            const b=bases.find(x=>x.tag===slot.target),p=b&&dist(m,b);
            if(p?.length===4)current.set(b.tag,combineStars(current.get(b.tag),p));
        }
        while(true){
            let pick=null;
            for(const m of players)for(let i=0;i<2;i++){
                if(out[m.tag][i].target||out[m.tag][i].locked||i===1&&!out[m.tag][0].target)continue;
                for(const b of bases){
                    if(out[m.tag].some((s,j)=>j!==i&&s.target===b.tag)||(m.attacks||[]).some(a=>a.defenderTag===b.tag))continue;
                    const p=dist(m,b);if(p?.length!==4)continue;
                    const gain=expectedGain(p,current.get(b.tag));
                    if(gain>1e-6&&(!pick||gain>pick.gain))pick={m,i,b,p,gain};
                }
            }
            if(!pick)break;
            assign(pick.m,pick.i,pick.b);
            current.set(pick.b.tag,combineStars(current.get(pick.b.tag),pick.p));
        }
    }
    return out;
}

/** Greedy marginal allocation across both attack slots, respecting locks.
 * Balanced/mirror finish all first slots before allocating second slots.
 * Maximum mode allocates globally, with first slot preceding second for each player.
 */
export function optimizeSlots(war,plan,slots,odds,mode,eligible=()=>true){
    const out=structuredClone(slots),bases=war.opponent.members,players=war.clan.members;
    const firstTargets=new Set();
    const known=new Map(bases.map(b=>[b.tag,[1,0,0,0]]));
    const prior=players.flatMap(m=>m.attacks||[]);
    for(const b of bases){const best=Math.max(0,...prior.filter(a=>a.defenderTag===b.tag).map(a=>a.stars||0));known.set(b.tag,[0,1,2,3].map(i=>Number(i===best)));}
    const cache=new Map();const dist=(m,b)=>{const key=m.tag+'|'+b.tag;if(!cache.has(key))cache.set(key,odds?.(m.tag,m.townhallLevel,b.townhallLevel,b.tag)?.distribution);return cache.get(key);};
    const commit=(m,i,b)=>{if(i===0)firstTargets.add(b.tag);out[m.tag][i]={target:b.tag,locked:false,manual:false};const p=dist(m,b);if(p)known.set(b.tag,combineStars(known.get(b.tag),p));};
    for(const m of players)for(let i=0;i<2;i++){
        const s=out[m.tag][i],b=bases.find(b=>b.tag===s.target);
        if(s.locked||i<(m.attacks?.length||0)){if(i===0){const actual=m.attacks?.slice().sort((a,b)=>a.order-b.order)[0]?.defenderTag;if(actual||s.target)firstTargets.add(actual||s.target);}if(b&&i>=(m.attacks?.length||0)){const p=dist(m,b);if(p)known.set(b.tag,combineStars(known.get(b.tag),p));}}
        else out[m.tag][i]={target:null,locked:false,manual:false};
    }
    const pending=players.flatMap(m=>[0,1].filter(i=>i>=(m.attacks?.length||0)&&!out[m.tag][i].locked).map(i=>({m,i})));
    if(mode==='mirror')for(const q of pending.filter(q=>q.i===0)){const b=bases.find(b=>b.mapPosition===q.m.mapPosition);if(b&&!firstTargets.has(b.tag)&&eligible(q.m,q.i,b)&&!out[q.m.tag].some((s,j)=>j!==q.i&&s.target===b.tag)&&!(q.m.attacks||[]).some(a=>a.defenderTag===b.tag)){commit(q.m,q.i,b);pending.splice(pending.indexOf(q),1);}}
    while(pending.length){
        let pick=null;
        const first=pending.some(q=>q.i===0);
        for(const q of pending){
            if(mode!=='max'&&first&&q.i===1)continue;
            if(q.i===1&&pending.some(x=>x.m===q.m&&x.i===0))continue;
            for(const b of bases){
                if(!eligible(q.m,q.i,b)||q.i===0&&firstTargets.has(b.tag)||out[q.m.tag].some((s,j)=>j!==q.i&&j>=(q.m.attacks?.length||0)&&s.target===b.tag)||(q.m.attacks||[]).some(a=>a.defenderTag===b.tag))continue;
                const p=dist(q.m,b);if(!Array.isArray(p)||p.length!==4)continue;
                const gain=expectedGain(p,known.get(b.tag));
                if(!pick||gain>pick.gain)pick={q,b,gain};
            }
        }
        if(!pick||pick.gain<=0){const blocked=pending.filter(q=>q.i===0);if(blocked.length&&mode!=='max'){for(const q of blocked)pending.splice(pending.indexOf(q),1);continue;}break;}
        commit(pick.q.m,pick.q.i,pick.b);pending.splice(pending.indexOf(pick.q),1);
    }
    return out;
}
