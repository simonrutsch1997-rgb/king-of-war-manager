// A season counter is not an amount donated on a given day. Only an observed
// cohort reset splits seasons; an isolated decline is unknown, never a gain.
export const validDonation=v=>Number.isSafeInteger(v)&&v>=0;
const validRow=r=>r&&validDonation(r[1])&&validDonation(r[2]);
export function observedDonationReset(previous,current){
    const old=new Map(previous.map(m=>[m.tag,m]));let active=0,drops=0;
    for(const m of current){
        const p=old.get(m.tag),a=p?.donations,b=p?.donations_received??p?.donationsReceived,c=m.donations,d=m.donations_received??m.donationsReceived;
        if(![a,b,c,d].every(validDonation)||a+b===0)continue;
        active++;if(c<=a&&d<=b&&(c<a||d<b)&&c+d<=(a+b)*.5)drops++;
    }
    return drops>=3&&drops>=Math.ceil(active*.6);
}
export function donationHistory(rows){
    const frames=new Map();
    for(const r of rows){const key=r.date+'|'+String(r.seq??0).padStart(4,'0');if(!frames.has(key))frames.set(key,[]);frames.get(key).push(r);}
    const seasons=[],players={},identities={};let previous=[],season=null;
    for(const [key,frame] of [...frames].sort(([a],[b])=>a.localeCompare(b))){
        const date=frame[0].date,reset=previous.length&&(frame.some(r=>r.reset===1)||observedDonationReset(previous,frame));
        if(!season||reset){season={id:key,start:date,confirmed:!!reset,last:date,players:{}};seasons.push(season);}
        season.last=date;
        for(const r of frame){
            const row=[date,r.donations,r.donations_received,season.id];
            const list=players[r.tag]??=[];
            const prior=list.at(-1);
            if(prior?.[0]===date){
                if(prior[3]!==row[3])row[4]=prior;else if(prior[4])row[4]=prior[4];
                list[list.length-1]=row;
            }else list.push(row);
            identities[r.tag]={name:r.name,townHallLevel:r.town_hall};
            season.players[r.tag]=row.slice(0,4);
        }
        previous=frame;
    }
    return {players,seasons,identities};
}
// A reset proves a new season, not the final value of the old season.
// Even a same-day reading before the reset cannot prove the unobserved tail.
export function donationResetInterval(a,b){
    return !!(validRow(a)&&validRow(b)&&a[3]&&b[3]&&a[3]!==b[3]);
}
export function donationDelta(a,b){
    if(!validRow(a)||!validRow(b)||!!a[3]!==!!b[3]||donationResetInterval(a,b))return null;
    if(b[1]<a[1]||b[2]<a[2])return null;
    return {donated:b[1]-a[1],received:b[2]-a[2]};
}
export function donationRange(records,first,last){
    const byDate=new Map((records||[]).map(r=>[r[0],r]));
    const from=Date.parse(first),to=Date.parse(last),count=Math.round((to-from)/86400000);
    let donated=0,received=0,observed=0,resetDays=0;
    if(!Number.isFinite(count)||count<1)return {donated:null,received:null,days:0,expectedDays:0,resetDays:0,missingDays:0,complete:false};
    for(let i=1;i<=count;i++){
        const key=t=>new Date(t).toISOString().slice(0,10),a=byDate.get(key(from+(i-1)*86400000)),b=byDate.get(key(from+i*86400000)),delta=donationDelta(a,b);
        if(!delta){if(donationResetInterval(a,b))resetDays++;continue;}
        donated+=delta.donated;received+=delta.received;observed++;
    }
    return {donated:observed?donated:null,received:observed?received:null,days:observed,expectedDays:count,resetDays,missingDays:count-observed-resetDays,complete:observed===count};
}
// Only explicitly recognized reset intervals may be excluded from rule evidence.
export const donationAssessable=range=>range.days>=7&&range.missingDays===0;
export function donationSeasonTotals(season,roster=[]){
    const active=new Map(roster.map(p=>[p.tag,p])),rows=new Map(Object.entries(season?.players||{}));
    // The latest official roster is the authoritative current counter even on
    // the first tracked day; not a delta relative to our tracking start.
    for(const p of active.values())rows.set(p.tag,[season?.last,p.donations,p.donationsReceived]);
    const totals=[...rows].map(([tag,r])=>({tag,given:validDonation(r[1])?r[1]:null,received:validDonation(r[2])?r[2]:null,last:r[0],departed:roster.length>0&&!active.has(tag)}));
    const known=totals.filter(r=>r.given!==null&&r.received!==null);
    const g=totals.filter(r=>r.given!==null),r=totals.filter(r=>r.received!==null);
    return {totals,given:g.length?g.reduce((n,r)=>n+r.given,0):null,received:r.length?r.reduce((n,r)=>n+r.received,0):null,donors:g.filter(r=>r.given>0).length,known:g.length,ratio:known.length===totals.length&&known.length&&r.reduce((n,x)=>n+x.received,0)>0?g.reduce((n,x)=>n+x.given,0)/r.reduce((n,x)=>n+x.received,0):null};
}
