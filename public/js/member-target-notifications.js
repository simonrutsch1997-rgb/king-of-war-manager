// Derive the latest semantic change in each published attack slot.
// Initial publication, re-saving the same target and optimizer drafts are not changes.
function lastChange(history,read){
    if(history.length<2)return null;
    const current=read(history.at(-1));
    for(let i=history.length-2;i>=0;i--){
        const before=read(history[i]);
        if(before===current)continue;
        if(before===undefined)return null; // initial assignment, not a change
        const at=history[i+1].at;
        if(!at||!Number.isFinite(Date.parse(at)))return null;
        return {before:before??null,target:current??null,at};
    }
    return null;
}
export function publishedTargetChanges(plans,tag){
    const rows=[];
    for(const [id,p] of Object.entries(plans.plans||{})){
        if(!p?.slots||p.frozen||!p.slots[tag])continue;
        const history=[...(p.revisions||[]),{at:p.updatedAt,slots:p.slots}];
        for(let i=0;i<2;i++){
            const change=lastChange(history,h=>h.slots?.[tag]?.[i]?.target);
            if(change)rows.push({...change,key:'cw:'+id+':'+(i+1),warId:id,slot:i+1,type:'CW'});
        }
    }
    for(const [season,p] of Object.entries(plans.cwlPublished||{})){
        const published=p.published;
        for(const [round,lineup] of Object.entries(published?.lineups||{})){
            if(!lineup.includes(tag))continue;
            const read=h=>h.lineups?.[round]?.includes(tag)?h.tactics?.[round]?.targets?.[tag]??null:undefined;
            const change=lastChange([...(p.history||[]),published],read);
            if(change)rows.push({...change,key:'cwl:'+season+':'+round,season,round:Number(round),slot:1,type:'CWL'});
        }
    }
    return rows.map(r=>({...r,revision:JSON.stringify([r.at,r.before,r.target])}));
}
export function relevantTargetChanges(changes,tasks){
    return changes.filter(c=>tasks.some(t=>t.type===c.type&&t.selected===true&&t.remaining>0&&
        (c.type==='CW'?t.id===c.warId&&t.limit-t.remaining<c.slot:t.round===c.round&&String(t.season??t.war?.season??'').slice(0,7)===String(c.season).slice(0,7))));
}
