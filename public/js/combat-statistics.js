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
