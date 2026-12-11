/** Admission review uses completed historical evidence, not the grace-period rules.
 * No removal recommendation from missing evidence or town hall alone. */
import {isNewMember} from './member-new.js';
import {makeCwlRating,memberTh} from './cwl-planner.js';
import {forecastAttackHistory} from './matchup-history.js';
import {benchmarkComparison} from './clan-benchmark.js';
import {parseCoc} from './util.js';

const DAY=86400000;
const avg=a=>a.length?a.reduce((s,n)=>s+n,0)/a.length:null;
const finite=Number.isFinite;
export function recruitmentAssessments(data,reference,now=Date.now(),sharedHistory=null){
    const roster=data.members||[], result=new Map();
    const joined=data.history?.joinedAt||{};
    const newcomers=roster.filter(m=>isNewMember(joined[m.tag],now));
    if(!newcomers.length)return result;
    const known=roster.filter(m=>!isNewMember(joined[m.tag],now)&&Number.isInteger(memberTh(m)));
    const wars=[...new Map([...(data.foreignWars||[]),...(data.activityWars||data.wars||[])].filter(w=>w.id).map(w=>[w.id,w])).values()];
    const cutoff=new Date(now).toISOString().replace(/[-:]/g,'');
    const history=sharedHistory??forecastAttackHistory(wars,cutoff,{archiveWars:data.archiveWars||[],matchupProfiles:data.matchupProfiles});
    const {rating,profile}=makeCwlRating(wars,data.clan?.tag,cutoff,roster.map(m=>({...m,th:memberTh(m)})),data.archiveWars||[],{history});
    const ref=reference?.reference||reference, actual=benchmarkComparison(ref,data.clan?.warLeague?.name,known).actual;
    const next=actual&&(ref?.leagues||[]).filter(r=>r.order>actual.order).sort((a,b)=>a.order-b.order)[0];
    const currentTarget=avg(known.map(memberTh));
    const target=next&&finite(next.meanTH)?Math.max(Math.round(currentTarget||0),Math.round(next.meanTH)):null;
    const own=history.attacks.filter(a=>a.clan===data.clan?.tag&&!a.external&&a.gap===0&&known.some(m=>m.tag===a.tag));
    const window=(lo,hi)=>own.filter(a=>{const t=+parseCoc(a.end);return t>=now-hi*DAY&&t<now-lo*DAY;});
    const recent=window(0,30),prior=window(30,60);
    const growth=recent.length>=15&&prior.length>=15?avg(recent.map(a=>a.stars))-avg(prior.map(a=>a.stars)):null;
    const peers=known.filter(m=>{const p=profile.get(m.tag);return p?.available>=8&&rating(m.tag,memberTh(m),memberTh(m)).n>=8;});
    const baseline=peers.length>=5?avg(peers.map(m=>rating(m.tag,memberTh(m),memberTh(m)).stars)):null;
    const promotionBaseline=target&&peers.length>=5?avg(peers.map(m=>rating(m.tag,memberTh(m),target).stars)):null;
    for(const m of newcomers){
        const th=memberTh(m),p=profile.get(m.tag),same=rating(m.tag,th,th);
        const recentSamples=history.attacks.filter(a=>a.tag===m.tag&&a.gap===0&&Math.abs(a.th-th)<=2&&+parseCoc(a.end)>=now-180*DAY).length;
        const ready=Number.isInteger(th)&&recentSamples>=8&&p?.available>=8&&baseline!=null;
        const goal=baseline==null?null:Math.min(3,baseline+Math.max(0,growth??0));
        const promotionRating=target?rating(m.tag,th,target):null;
        // If a harder matchup has no personal evidence, carry the proven same-TH
        // shortfall into the promotion scenario instead of treating a pooled prior as skill.
        const promotionExpected=promotionRating?Math.max(0,promotionRating.stars-(promotionRating.n<8&&baseline!=null?Math.max(0,baseline-same.stars):0)):null;
        const belowClan=ready&&same.stars<=baseline-.35;
        const belowGrowth=ready&&growth!=null&&same.stars<=goal-.35;
        const belowPromotion=ready&&promotionBaseline!=null&&promotionExpected<=promotionBaseline-.35;
        const severe=ready&&(same.conditionalStars<1.8||p.used/p.available<.8||same.stars<=baseline-.65);
        // An imported league reference and two measured growth windows are required
        // for the explicit three-way admission decision.
        const reject=!!(belowClan&&belowGrowth&&belowPromotion&&severe);
        const status=reject?'reject':!ready||growth==null||promotionBaseline==null?'unknown':belowClan||belowGrowth||belowPromotion?'review':'fit';
        result.set(m.tag,{status,expected:ready?same.stars:null,baseline,goal,growth,promotionExpected:ready?promotionExpected:null,promotionBaseline,target,nextLeague:next?.name??null,promotionEstimated:!!promotionRating&&promotionRating.n<8,samples:recentSamples,used:p?.used??null,available:p?.available??null,peerCount:peers.length});
    }
    return result;
}
