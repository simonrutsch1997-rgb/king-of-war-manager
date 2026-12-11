// Observed combat metrics only; prediction weights remain separate.
export const validCombatAttack=a=>Number.isInteger(a?.stars)&&a.stars>=0&&a.stars<=3&&Number.isFinite(a.destruction)&&a.destruction>=0&&a.destruction<=100&&(a.stars!==3||a.destruction===100);
export function attackStatistics(attacks=[]){
    const r={used:0,stars:0,destruction:0,triples:0,distribution:[0,0,0,0],matchups:{higher:{n:0,stars:0},same:{n:0,stars:0},lower:{n:0,stars:0}}};
    for(const a of attacks){
        if(!validCombatAttack(a))continue;
        r.used++;r.stars+=a.stars;r.destruction+=a.destruction;r.triples+=Number(a.stars===3);r.distribution[a.stars]++;
        if(Number.isInteger(a.th)&&Number.isInteger(a.target)){
            const b=r.matchups[a.target>a.th?'higher':a.target<a.th?'lower':'same'];b.n++;b.stars+=a.stars;
        }
    }
    return {...r,avgStars:r.used?r.stars/r.used:null,avgDestruction:r.used?r.destruction/r.used:null,tripleRate:r.used?r.triples/r.used:null};
}
export function knownParticipation(w){
    const available=w.usageAvailable??w.available;
    return Number.isInteger(available)&&available>0&&Number.isInteger(w.used)&&w.used>=0&&w.used<=available&&Array.isArray(w.attacks)&&w.attacks.length===w.used&&w.attacks.every(validCombatAttack);
}
// Input must already be normalized, filtered and deduplicated.
export function combatStatistics(rows=[]){
    const known=rows.filter(knownParticipation);
    const attacks=rows.flatMap(w=>(w.attacks||[]).filter(validCombatAttack));
    const available=known.reduce((n,w)=>n+(w.usageAvailable??w.available),0);
    const knownUsed=known.reduce((n,w)=>n+w.used,0);
    const wars=rows.filter(w=>knownParticipation(w)||(w.attacks||[]).some(validCombatAttack)).length;
    return {...attackStatistics(attacks),wars,available,knownUsed,knownWars:known.length,participation:available?knownUsed/available:null,missed:available?available-knownUsed:null};
}

// Shared nominal attack allowance for live tasks, alerts and scouting.
// A verified team total does not imply a verified individual lineup.
export function warAttackSlots(w,side,{preparation=false}={}){
    const limit=w.attacksPerMember??(w.kind==='cwl'?1:2);
    const total=w.teamSize*limit, used=side?.attacks;
    const validLimit=Number.isInteger(w.teamSize)&&w.teamSize>0&&[1,2].includes(limit);
    const remaining=validLimit&&Number.isInteger(used)&&used>=0&&used<=total?total-used:null;
    const roster=side?.members;
    const known=validLimit&&!w.finalizedFromWarLog&&Array.isArray(roster)&&roster.length===w.teamSize&&
        roster.every(m=>typeof m.tag==='string'&&m.tag&&(m.attacks==null||Array.isArray(m.attacks))&&(m.attacks?.length||0)<=limit)&&
        new Set(roster.map(m=>m.tag)).size===roster.length&&
        (preparation||(remaining!==null&&roster.reduce((n,m)=>n+(m.attacks?.length||0),0)===used));
    return {remaining,limit:validLimit?limit:null,players:known?roster.map(m=>({...m,remaining:limit-(m.attacks?.length||0)})):null};
}

// Completed side evidence uses the same slot validation plus attack values.
// Full two-sided matchup validation remains stricter for forecasts.
export function confirmedWarSide(w,side){
    return w.state==='warEnded'&&warAttackSlots(w,side).players!==null&&
        side.members.every(m=>(m.attacks||[]).every(a=>validCombatAttack({stars:a.stars,destruction:a.destructionPercentage})));
}

// Descriptive statistics always use the actual game allowance, not a tactical exemption.
export const nominalCombatEvidence=rows=>rows.map(w=>({...w,usageAvailable:w.available??null}));
