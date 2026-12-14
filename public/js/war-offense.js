// Display-only scores. Never append current lookups to historical model inputs.
import {parseCoc} from './util.js';

const MAX_AGE=6*86400000;
const key=([tag,th])=>tag+'|'+th;
const eligible=([tag,th])=>!!tag&&Number.isInteger(th)&&th>=2;
const valid=p=>Number.isFinite(p.score)&&p.score>=0&&p.score<=100;

function scoresAt(profiles,cutoff,roster){
    const latest=new Map();
    for(const p of profiles){
        const id=key([p.tag,p.th]);
        if(!roster.has(id)||!valid(p))continue;
        const at=Date.parse(p.at);
        if(at<=cutoff&&cutoff-at<=MAX_AGE&&at>(latest.get(id)?.at??-Infinity))latest.set(id,{at,score:p.score});
    }
    return latest;
}

function totals(rosters,profiles){
    return rosters.map(side=>{
        const values=side.map(m=>profiles.get(key(m))?.score).filter(Number.isFinite);
        return {count:values.length,mean:values.length?values.reduce((a,b)=>a+b,0)/values.length:null};
    });
}

export function comparisonOffense(input,profiles,additional=[],now=Date.now()){
    const {rosters,phase,start}=input;
    const roster=new Map(rosters.flat().filter(eligible).map(m=>[key(m),m]));
    const ended=phase==='ended'||phase==='unconfirmed';
    const before=ended&&start?scoresAt(profiles,+parseCoc(start),roster):new Map();
    if(ended&&before.size===roster.size)return {sides:totals(rosters,before),current:false,missing:[]};
    // An incomplete archive can be replaced only as a whole. Never average
    // measurements from the two comparison windows in a single matchup.
    const latest=scoresAt([...profiles,...additional],now,roster);
    const missing=[...roster].filter(([id])=>!latest.has(id)).map(([,entry])=>entry);
    const historical=totals(rosters,before),recent=totals(rosters,latest);
    const covered=rows=>rows.filter(r=>r.count>0).length;
    const keep=before.size>0&&(covered(historical)>covered(recent)||
        (covered(historical)===covered(recent)&&before.size>=latest.size));
    return {sides:keep?historical:recent,current:ended&&!keep&&latest.size>0,missing};
}

// A single queue across cards, re-renders and route changes. Fetch only visible
// selections, at most five profiles per request. Failed lookups back off.
export function offenseSource(request){
    const cache=new Map(),pending=new Map(),retry=new Map();
    let queue=Promise.resolve();
    function lookup(entries,active){
        const waits=[],batch=[];
        for(const m of entries){
            const id=key(m);
            if(pending.has(id))waits.push(pending.get(id));
            else if(!(retry.get(id)>Date.now())&&!cache.has(id))batch.push(m);
        }
        if(batch.length){
            const job=queue.then(async()=>{
                if(!active())return;
                let data;
                try{data=await request(batch);}catch{data=null;}
                for(const [tag,th] of batch){
                    const id=key([tag,th]),p=data?.[tag],age=Date.now()-Date.parse(p?.fetchedAt);
                    if(p?.th===th&&valid(p)&&!p.stale&&age>=-60000&&age<=MAX_AGE){
                        cache.set(id,{tag,th,score:p.score,at:new Date(Math.min(Date.now(),Date.parse(p.fetchedAt))).toISOString(),until:Date.now()+900000});
                        retry.delete(id);
                    }else retry.set(id,Date.now()+60000);
                }
            }).finally(()=>{for(const m of batch)pending.delete(key(m));});
            for(const m of batch)pending.set(key(m),job);
            queue=job.catch(()=>{});
            waits.push(job);
        }
        return Promise.all(waits);
    }
    return {
        values(){
            for(const [id,p] of cache)if(p.until<=Date.now())cache.delete(id);
            return [...cache.values()];
        },
        async ensure(missing,active=()=>true){
            for(let i=0;i<missing.length&&active();i+=5){
                const batch=missing.slice(i,i+5);
                await lookup(batch,active);
                // A superseded card can cancel its queued batch before it runs.
                if(active()&&batch.some(m=>!cache.has(key(m))&&!retry.has(key(m))))await lookup(batch,active);
            }
        }
    };
}

export const liveOffense=offenseSource(async entries=>{
    const params=new URLSearchParams({tags:entries.map(m=>m[0]).join(','),ths:entries.map(m=>m[1]).join(','),comparison:'1'});
    const res=await fetch('api/scouting/players?'+params,{cache:'no-store',signal:AbortSignal.timeout(15000)});
    return res.ok?res.json():null;
});
