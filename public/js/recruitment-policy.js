import {comparisonTier} from './league-reference.js';
import {benchmarkComparison} from './clan-benchmark.js';
const DAY=86400000;
const quantile=(values,share)=>[...values].sort((a,b)=>b-a)[Math.ceil(values.length*share)-1]??null;
export function recruitmentPolicy(clan,roster,daily=[],reference=null,now=Date.now()){
    const n=roster.length, th=roster.map(m=>m.townHallLevel).filter(v=>Number.isInteger(v)&&v>0);
    const tiers=roster.map(m=>m.leagueTier?.id??m.league?.id).filter(comparisonTier);
    const knownTier=tiers.length>=Math.ceil(n*.8);
    const complete=n>=10&&n===clan.members&&th.length===n;
    const min=Number.isInteger(clan.requiredTownhallLevel)?clan.requiredTownhallLevel:null;
    const dated=daily.filter(d=>{const t=Date.parse(d.date);return Number.isFinite(t)&&t<=now&&t>=now-30*DAY&&Number.isInteger(d.member_count);}).sort((a,b)=>a.date.localeCompare(b.date));
    const baseline=dated.find(d=>Date.parse(d.date)<=now-14*DAY);
    const growth=complete&&baseline?n-baseline.member_count:null;
    const stable=growth!=null&&growth>=0;
    const full=n>=45, ready=complete&&n>=40&&(full||stable);
    // Recruitment targets should improve the roster, not reproduce its lower tail.
    const share=.5;
    const floor=String(clan.tag||'').toUpperCase()==='#280RQCV22'?105000016:null;
    const targetTH=complete?quantile(th,share):null;
    const medianTier=complete&&knownTier?[...tiers].sort((a,b)=>b-a)[Math.ceil(n*share)-1]:null;
    const currentTier=comparisonTier(clan.requiredLeagueTier?.id)?clan.requiredLeagueTier.id:null;
    const targetTier=medianTier!=null||floor!=null||currentTier!=null?Math.max(medianTier??0,floor??0,currentTier??0):null;
    const nextTH=min!=null&&targetTH!=null&&targetTH>min?min+1:null;
    const coverage=(level)=>level==null?null:th.filter(v=>v>=level).length/n;
    const tierCoverage=targetTier==null||!n||!knownTier?null:tiers.filter(v=>v>=targetTier).length/n;
    const {actual}=benchmarkComparison(reference,clan.warLeague?.name,roster);
    const next=actual&&(reference.leagues||[]).filter(r=>r.order>actual.order).sort((a,b)=>a.order-b.order)[0];
    return {n,complete,min,growth,ready,targetTH,targetTier,nextTH,floor,medianTier,thCoverage:coverage(nextTH??min),tierCoverage,
        average:th.length?th.reduce((s,v)=>s+v,0)/th.length:null, tierCount:tiers.length,
        currentTier,
        nextLeague:next?.name??null,nextLeagueTH:Number.isFinite(next?.meanTH)?next.meanTH:null};
}

// A missing API setting is a request to verify, never proof it is too low.
export function recruitmentUpgradeNotice(p){
    const th=p.ready?p.nextTH:null;
    const league=p.ready?p.targetTier:p.floor;
    const leagueCheck=league!=null&&(p.currentTier==null||p.currentTier<league);
    if(th==null&&!leagueCheck)return null;
    return {th,league:leagueCheck?league:null,verifyLeague:leagueCheck&&p.currentTier==null};
}
