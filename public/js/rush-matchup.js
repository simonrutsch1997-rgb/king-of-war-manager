// Learned adjustment from our own collected battle snapshots and dated offense
// measurements only. Opponent offense is a proxy, never a defense measurement.
const DAY=86400000;
const time=v=>Date.parse(String(v||'').replace(/^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})/,'$1-$2-$3T$4:$5:$6'));
const bucket=v=>v<60?0:v<80?1:v<95?2:3;
const valid=p=>p&&typeof p.tag==='string'&&Number.isInteger(p.th)&&Number.isFinite(p.score)&&p.score>=0&&p.score<=100&&Number.isFinite(time(p.at));
const blank=()=>({n:0,w:0,counts:[0,0,0,0]});
function add(map,key,stars,w){const x=map.get(key)||blank();x.n++;x.w+=w;x.counts[stars]+=w;map.set(key,x);}
export function buildRushModel(profiles,observations,cutoff){
    const byTag=new Map(),end=time(cutoff);
    if(!Number.isFinite(end))return null;
    for(const p of profiles||[])if(valid(p)&&time(p.at)<=end){const list=byTag.get(p.tag)||[];list.push({...p,ms:time(p.at)});byTag.set(p.tag,list);}
    for(const list of byTag.values())list.sort((a,b)=>b.ms-a.ms);
    const at=(tag,th,when)=>byTag.get(tag)?.find(p=>p.th===th&&p.ms<=when&&when-p.ms<=7*DAY);
    const groups=new Map(),base=new Map(),personal=new Map(),personalBase=new Map(),seen=new Set();
    const attackers=new Map(),personalAttackers=new Map(),defenders=new Map(),defenderBase=new Map();
    for(const a of observations||[]){
        const start=time(a.start),finished=time(a.end);
        if(!a.id||seen.has(a.id)||!Number.isFinite(start)||!Number.isFinite(finished)||finished>=end||start>=finished||!Number.isInteger(a.stars)||a.stars<0||a.stars>3)continue;
        seen.add(a.id);
        const x=at(a.tag,a.th,start),y=at(a.target,a.targetTh,start);
        const gap0=a.th-a.targetTh,w0=2**(-(end-finished)/(90*DAY));
        if(y){add(defenderBase,gap0,a.stars,w0);add(defenders,[gap0,bucket(y.score)].join(':'),a.stars,w0);}
        if(!x||!y)continue;
        const gap=a.th-a.targetTh,key=[gap,bucket(x.score),bucket(y.score)].join(':'),w=2**(-(end-finished)/(90*DAY));
        add(base,gap,a.stars,w);add(groups,key,a.stars,w);
        const ak=[gap,bucket(x.score)].join(':');add(attackers,ak,a.stars,w);add(personalAttackers,a.tag+'|'+ak,a.stars,w);
        add(personalBase,a.tag+'|'+gap,a.stars,w);add(personal,a.tag+'|'+key,a.stars,w);
    }
    return {at,groups,base,personal,personalBase,attackers,personalAttackers,defenders,defenderBase,cutoff:end};
}
function contrast(group,base,minGroup,minBase,shrink){
    if(!group||!base||group.n<minGroup||base.n<minBase||base.n-group.n<minGroup||group.w<=0||base.w<=0)return null;
    const weight=Math.min(.35,group.w/(group.w+shrink));
    return group.counts.map((v,i)=>weight*(v/group.w-base.counts[i]/base.w));
}
export function rushAdjustment(model,tag,th,targetTag,targetTh){
    if(!model)return null;
    const a=model.at(tag,th,model.cutoff),b=model.at(targetTag,targetTh,model.cutoff);
    const gap=th-targetTh;
    const defensive=b?contrast(model.defenders?.get([gap,bucket(b.score)].join(':')),model.defenderBase?.get(gap),8,24,24):null;
    if(!a)return defensive;
    const key=b?[gap,bucket(a.score),bucket(b.score)].join(':'):[gap,bucket(a.score)].join(':');
    const pooled=contrast((b?model.groups:model.attackers).get(key),model.base.get(gap),8,24,24);
    const own=contrast((b?model.personal:model.personalAttackers).get(tag+'|'+key),model.personalBase.get(tag+'|'+gap),5,12,16);
    if(!pooled&&!own)return defensive;
    // Personal contrast takes precedence gradually; avoid stacking full corrections.
    return own?own.map((v,i)=>.5*v+.5*(pooled?.[i]||0)):pooled;
}
export function applyRushAdjustment(p,delta){
    if(!delta)return p;
    const adjusted=p.map((v,i)=>Math.max(0,v+delta[i])),sum=adjusted.reduce((a,b)=>a+b,0);
    return sum>0?adjusted.map(v=>v/sum):p;
}
