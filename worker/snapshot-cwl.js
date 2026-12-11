// Read-only replay of the latest recorded CWL, exclusively for the snapshot preview.
const DAY=86400000;
const coc=ms=>new Date(ms).toISOString().replace(/[-:]/g,'');
export const replayAnchor=now=>Math.floor(now/DAY)*DAY+8*3600000;
export function replayWar(w,round,now){
    const start=replayAnchor(now)+(round-3)*DAY-8*3600000;
    // Keep day three active for the whole UTC day.
    Object.assign(w,{state:round<3?'warEnded':round===3?'inWar':'preparation',startTime:coc(start),warStartTime:coc(start),endTime:coc(start+DAY),preparationStartTime:coc(start-DAY),previewReplay:true});
    if(round<3)return w;
    const sides=[w.clan,w.opponent];
    for(const s of sides)for(const m of s.members||[]){
        m.attacks=(m.attacks||[]).filter(a=>round===3&&a.order<=12);
        delete m.bestOpponentAttack;m.opponentAttacks=0;
    }
    for(let i=0;i<2;i++){
        const s=sides[i],other=sides[1-i],best=new Map();
        const attacks=(s.members||[]).flatMap(m=>m.attacks||[]);
        for(const a of attacks){
            const target=other.members?.find(m=>m.tag===a.defenderTag);
            if(target)target.opponentAttacks++;
            const old=best.get(a.defenderTag);
            if(!old||a.stars>old.stars||a.stars===old.stars&&a.destructionPercentage>old.destructionPercentage)best.set(a.defenderTag,a);
        }
        for(const m of other.members||[])if(best.has(m.tag))m.bestOpponentAttack=best.get(m.tag);
        s.attacks=attacks.length;s.stars=[...best.values()].reduce((v,a)=>v+a.stars,0);
        s.destructionPercentage=Math.round([...best.values()].reduce((v,a)=>v+a.destructionPercentage,0)/w.teamSize*100)/100;
    }
    w.timeline=[];
    return w;
}
export async function replaySeason(db){
    return (await db.prepare("SELECT season FROM cwl_groups WHERE state='ended' ORDER BY season DESC LIMIT 1").first())?.season;
}
export async function replaySchedule(db,season){
    const {results}=await db.prepare("SELECT round,data FROM wars WHERE kind='cwl' AND season=? ORDER BY round").bind(season).all();
    return results.map(r=>{const w=JSON.parse(r.data);return {round:r.round,clanTag:w.clan.tag,opponentTag:w.opponent.tag};});
}
