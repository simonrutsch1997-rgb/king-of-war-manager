import {warAttackSlots} from './combat-statistics.js';
import {attackEligibility,validAttackOrder} from './warPlan.js';
import {attackSlots,slotOwn,slotBinding} from './war-slots.js';
import {departedWarMembers} from './war-availability.js';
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
export function liveTargetContext(war,plan,odds,now=Date.now()){

    if(warPhase(war,now)!=='inWar'||plan.rules.recommendations===false||!odds)return null;
    const slots=warAttackSlots(war,war.clan);
    if(!slots.players)return null;
    const prior=war.clan.members.flatMap(m=>(m.attacks||[]).map(a=>({...a,attackerTag:m.tag})));
    if(!prior.length||!validAttackOrder(prior)||prior.some(a=>!Number.isInteger(a.stars)||a.stars<0||a.stars>3))return null;
    const bases=war.opponent.members.map(e=>({tag:e.tag,th:e.townhallLevel,position:e.mapPosition,hit:prior.some(a=>a.defenderTag===e.tag),best:Math.max(0,...prior.filter(a=>a.defenderTag===e.tag).map(a=>a.stars))}));
    const planned={...plan,slots:attackSlots(war,plan)};
    const players=slots.players.filter(m=>m.remaining>0&&!departedWarMembers(war,store.clan).has(m.tag)).map(m=>({tag:m.tag,th:m.townhallLevel,allowed:liveEligibility(slotBinding(plan,m.tag,slots.limit-m.remaining+1)?{...plan.rules,...(m.remaining===2?{firstAttack:'assigned'}:{secondAttack:'assigned'})}:plan.rules,slotOwn(planned,m.tag,slots.limit-m.remaining+1),m.tag,slots.limit-m.remaining+1,prior,bases.map(b=>b.tag))}));
    return {slots,players,bases};
}
export function liveRecommendations(war,plan,odds,now=Date.now()){
    const result=new Map(), context=liveTargetContext(war,plan,odds,now);
    if(!context)return result;
    const {slots,players,bases}=context;
    const reserved=new Set();
    for(const p of players){const m=slots.players.find(x=>x.tag===p.tag),s=plan.slots?.[p.tag]?.[slots.limit-m.remaining];if(s?.target&&(s.manual||s.locked)&&!(m.remaining===2&&p.allowed.free&&plan.rules.firstAttack==='assigned')){const b=bases.find(x=>x.tag===s.target);if(b&&p.allowed.tags.has(b.tag)){reserved.add(b.tag);p.fixed=true;}}}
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
    return result;
}

export function resolveCwSlot(war,m,plan,slots,recommendations,i,now=Date.now()){
    const phase=warPhase(war,now),actual=(m.attacks||[]).slice().sort((a,b)=>a.order-b.order);
    const all=war.clan.members.flatMap(p=>(p.attacks||[]).map(a=>({...a,attackerTag:p.tag})));
    const known=warAttackSlots(war,war.clan,{preparation:phase==='preparation'}).players!==null;
    const slot=slots[m.tag]?.[i]||{},a=actual[i],next=i===actual.length,rule=i===0?plan.rules.firstAttack:plan.rules.secondAttack;
    const departed=departedWarMembers(war,store.clan).has(m.tag);
    const allowed=liveEligibility(slotBinding(plan,m.tag,i+1)?{...plan.rules,...(i===0?{firstAttack:'assigned'}:{secondAttack:'assigned'})}:plan.rules,slotOwn({...plan,slots},m.tag,i+1),m.tag,i+1,all,war.opponent.members.map(e=>e.tag),known&&validAttackOrder(all));
    const used=new Set(actual.map(x=>x.defenderTag));
    const invalidTarget=!a&&!!slot.target&&used.has(slot.target);
    const proposed=a?null:recommendations.get(m.tag+':'+i)||(next?recommendations.get(m.tag):null);
    const rec=proposed&&allowed.tags.has(proposed.target)&&!allowed.uncertain?proposed:null;
    const fixed=!invalidTarget&&((slot.manual||slot.locked)&&!(i===0&&allowed.free&&plan.rules.firstAttack==='assigned')||!allowed.free&&rule==='assigned');
    const planned=slot.target&&!invalidTarget&&(!all.length||!next||!validAttackOrder(all))&&!all.some(x=>x.defenderTag===slot.target&&x.stars===3)?slot.target:null;
    const id=a?.defenderTag||(!departed&&(known||phase==='preparation')&&!['ended','unconfirmed'].includes(phase)&&(fixed?slot.target:phase==='preparation'?(invalidTarget?null:slot.target):rec?.target||planned))||null;
    return {a,next,rule,allowed,rec,id,known,departed,phase,invalidTarget};
}
