import {warAttackSlots} from './combat-statistics.js';
import {attackEligibility,validAttackOrder,effectivePlan,planApplies} from './warPlan.js';
import {attackSlots,slotOwn,slotBinding,cwTargetProblem} from './war-slots.js';
import {unavailableForPlan} from './war-availability.js';
import {bestTargets} from './cwl-planner.js';
import {store} from './store.js';
import {warPhase} from './util.js';
// Game constraint, independent of the configured plan/rule: the same
// attacker cannot hit a base twice. Keep historical rule auditing unchanged.
export function unusedCwTargets(tag,prior,enemyTags){
    const used=new Set(prior.filter(a=>a.attackerTag===tag).map(a=>a.defenderTag));
    return enemyTags.filter(t=>!used.has(t));
}
function liveEligibility(rules,own,tag,nth,prior,enemyTags,reliable=true){
    const allowed=attackEligibility(rules,own,tag,nth,prior,enemyTags,reliable);
    const unused=new Set(unusedCwTargets(tag,prior,enemyTags));
    return {...allowed,tags:new Set([...allowed.tags].filter(t=>unused.has(t)))};
}
// Reserve a distinct already planned second target when the first is free.
// A binding first target retains priority over a contradictory legacy pair.
function liveSlotEligibility(war,plan,slots,m,i,prior,reliable=true){
    const rules=slotBinding({...plan,slots},m.tag,i+1)?{...plan.rules,...(i===0?{firstAttack:'assigned'}:{secondAttack:'assigned'})}:plan.rules;
    const enemyTags=war.opponent.members.map(e=>e.tag);
    const allowed=liveEligibility(rules,slotOwn({...plan,slots},m.tag,i+1),m.tag,i+1,prior,enemyTags,reliable);
    const pending=slots[m.tag]?.[1]?.target;
    if(i===0&&allowed.free&&pending&&pending!==slots[m.tag]?.[0]?.target)allowed.tags.delete(pending);
    return allowed;
}
export function liveTargetContext(war,plan,odds,now=Date.now()){

    const phase=warPhase(war,now);
    if(!['preparation','inWar'].includes(phase)||plan.rules.recommendations===false||!odds||war.opponent?.members?.length!==war.teamSize)return null;
    const slots=warAttackSlots(war,war.clan,{preparation:phase==='preparation'});
    if(!slots.players)return null;
    const prior=war.clan.members.flatMap(m=>(m.attacks||[]).map(a=>({...a,attackerTag:m.tag})));
    if(!validAttackOrder(prior)||prior.some(a=>!Number.isInteger(a.stars)||a.stars<0||a.stars>3))return null;
    const bases=war.opponent.members.map(e=>({tag:e.tag,th:e.townhallLevel,position:e.mapPosition,hit:prior.some(a=>a.defenderTag===e.tag),best:Math.max(0,...prior.filter(a=>a.defenderTag===e.tag).map(a=>a.stars))}));
    const planned=attackSlots(war,plan),members=new Map(war.clan.members.map(m=>[m.tag,m]));
    const departed=unavailableForPlan(war,store.clan,store.warPlans?.availability,now);
    const players=slots.players.filter(m=>m.remaining>0&&!departed.has(m.tag)).map(m=>({tag:m.tag,th:m.townhallLevel,
        allowed:liveSlotEligibility(war,plan,planned,members.get(m.tag),slots.limit-m.remaining,prior)}));
    return {slots,players,bases,prior,planned,members,phase};
}
export function liveRecommendations(war,plan,odds,now=Date.now()){
    const result=new Map(), context=liveTargetContext(war,plan,odds,now);
    if(!context)return result;
    const {slots,players,bases,prior,planned,members}=context;
    const reserved=new Set();
    for(const p of players){
        const m=members.get(p.tag),used=m.attacks?.length||0;
        for(let i=used;i<slots.limit;i++){
            const r=resolveCwSlot(war,m,plan,planned,result,i,now),s=planned[m.tag]?.[i];
            if(r.id&&r.id===s?.target&&(r.assigned||r.binding||s.manual||s.locked)){
                reserved.add(r.id);if(i===used)p.fixed=true;
            }
        }
    }
    for(const group of [players.filter(p=>!p.fixed&&!p.allowed.free&&p.allowed.reason==='Zugewiesenes Ziel.'),players.filter(p=>!p.fixed&&(p.allowed.free||p.allowed.reason!=='Zugewiesenes Ziel.'))]){
        const available=bases.filter(b=>b.best<3&&!reserved.has(b.tag));
        const score=(tag,th,target,targetTag)=>{
            const p=group.find(x=>x.tag===tag),b=available.find(x=>x.tag===targetTag);
            const d=b&&p.allowed.tags.has(b.tag)&&!p.allowed.uncertain?odds(tag,th,target,targetTag)?.distribution:null;
            return {stars:Array.isArray(d)&&d.length===4?d.reduce((sum,v,i)=>sum+Math.max(0,i-b.best)*v,0):0};
        };
        for(const a of bestTargets(group,available,score).assignments){
            const b=available.find(x=>x.position===a.targetPosition);
            if(!b||a.stars<=0)continue;
            reserved.add(b.tag);result.set(a.tag,{target:b.tag,gain:a.stars,best:b.best,hit:b.hit});
        }
    }
    // The team allocation is the priority for the next attack. With more
    // available attacks than open bases, rank additional suggestions individually.
    // A future second target is conditional on the live board, never a commitment.
    const bestFor=(m,allowed,excluded)=>{
        if(allowed.uncertain)return null;
        return bases.filter(b=>b.best<3&&allowed.tags.has(b.tag)&&!excluded.has(b.tag)).map(b=>{
            const d=odds(m.tag,m.townhallLevel,b.th,b.tag)?.distribution;
            if(!Array.isArray(d)||d.length!==4||!d.every(Number.isFinite))return null;
            return {target:b.tag,gain:d.reduce((sum,v,i)=>sum+Math.max(0,i-b.best)*v,0),best:b.best,hit:b.hit,position:b.position,p3:d[3]};
        }).filter(b=>b&&b.gain>0).sort((a,b)=>b.gain-a.gain||b.p3-a.p3||a.position-b.position)[0]||null;
    };
    for(const p of players){
        const m=members.get(p.tag),used=m.attacks?.length||0;
        // Resolve the existing assignments first: binding or planned targets win.
        let next=resolveCwSlot(war,m,plan,planned,result,used,now);
        if(!next.id){
            const rec=bestFor(m,p.allowed,new Set());
            if(rec){result.set(m.tag,rec);next=resolveCwSlot(war,m,plan,planned,result,used,now);}
        }
        if(used===0&&slots.limit===2){
            const second=resolveCwSlot(war,m,plan,planned,result,1,now);
            if(!second.id||!second.assigned&&!second.binding&&second.id===next.id){
                const allowed=liveSlotEligibility(war,plan,planned,m,1,prior,true);
                const rec=bestFor(m,allowed,new Set([next.id]));
                if(rec)result.set(m.tag+':1',{...rec,provisional:true});
            }
        }
    }
    return result;
}

export function resolveCwSlot(war,m,plan,slots,recommendations,i,now=Date.now()){
    const phase=warPhase(war,now),actual=(m.attacks||[]).slice().sort((a,b)=>a.order-b.order);
    const all=war.clan.members.flatMap(p=>(p.attacks||[]).map(a=>({...a,attackerTag:p.tag})));
    const known=warAttackSlots(war,war.clan,{preparation:phase==='preparation'}).players!==null;
    const slot=slots[m.tag]?.[i]||{},a=actual[i],next=i===actual.length,rule=i===0?plan.rules.firstAttack:plan.rules.secondAttack;
    const departed=unavailableForPlan(war,store.clan,store.warPlans?.availability,now).has(m.tag);
    const allowed=liveSlotEligibility(war,plan,slots,m,i,all,known&&validAttackOrder(all));
    const invalidReason=!a?cwTargetProblem(war,m,i,slot.target,slots[m.tag],plan.rules,{phase,known:known&&validAttackOrder(all),checkPair:i===1}):null;
    const invalidTarget=!!invalidReason;
    const proposed=a?null:recommendations.get(m.tag+':'+i)||(next?recommendations.get(m.tag):null);
    const rec=proposed&&plan.rules.recommendations!==false&&allowed.tags.has(proposed.target)&&!allowed.uncertain?proposed:null;
    const alreadyTripled=all.some(x=>x.defenderTag===slot.target&&x.stars===3);
    const fixed=!invalidTarget&&((slot.manual||slot.locked||plan.saved&&slot.target)&&!(i===0&&allowed.free&&plan.rules.firstAttack==='assigned')&&(!allowed.free||!alreadyTripled)||!allowed.free&&rule==='assigned');
    const planned=slot.target&&!invalidTarget&&(!all.length||!next||!validAttackOrder(all))&&!all.some(x=>x.defenderTag===slot.target&&x.stars===3)?slot.target:null;
    const id=a?.defenderTag||(!departed&&(known||phase==='preparation')&&!['ended','unconfirmed'].includes(phase)&&(fixed?slot.target:rec?.target||(phase==='preparation'?(invalidTarget?null:slot.target):planned)))||null;
    const binding=!!id&&!a&&plan.saved===true&&!allowed.uncertain&&allowed.reason==='Zugewiesenes Ziel.'&&id===slot.target;
    const assigned=!!id&&!a&&plan.saved===true&&!invalidTarget&&id===slot.target&&(fixed||!rec);
    return {a,next,rule,allowed,rec,id,known,departed,phase,invalidTarget,invalidReason,binding,assigned};
}

export function liveTargetOptions(war,plan,odds,now=Date.now()){
    const c=liveTargetContext(war,plan,odds,now);if(!c)return [];
    return c.bases.filter(b=>b.best<3).map(b=>({...b,options:c.players.filter(p=>!p.allowed.uncertain&&p.allowed.tags.has(b.tag)).map(p=>{
        const m=c.slots.players.find(m=>m.tag===p.tag),slot=plan.slots?.[p.tag]?.[c.slots.limit-m.remaining];
        if(slot?.target&&(slot.manual||slot.locked)&&!(m.remaining===2&&p.allowed.free&&plan.rules.firstAttack==='assigned')&&p.allowed.tags.has(slot.target)&&slot.target!==b.tag)return null;
        const o=odds(p.tag,p.th,b.th,b.tag);
        if(!Array.isArray(o?.distribution)||o.distribution.length!==4)return null;
        const gain=o.distribution.reduce((n,v,i)=>n+Math.max(0,i-b.best)*v,0);
        return gain>0?{m,gain,p3:o.p3}:null;
    }).filter(Boolean).sort((a,b)=>b.gain-a.gain)})).sort((a,b)=>(b.options[0]?.gain||0)-(a.options[0]?.gain||0)||a.position-b.position);
}

export function displayedCwSlots(war,stored,odds,now=Date.now()){
    const saved=!!(planApplies(war)&&stored?.slots&&!stored.frozen);
    const plan=saved?effectivePlan(stored):{...effectivePlan(null),rules:{...effectivePlan(null).rules,firstAttack:'free',secondAttack:'free'},slots:{}};
    const slots=attackSlots(war,plan);
    return {saved,plan,slots,recommendations:liveRecommendations(war,plan,odds,now)};
}
