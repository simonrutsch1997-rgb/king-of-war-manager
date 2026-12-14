import {t as tr} from './i18n.js';
import {esc,fmtDate} from './util.js';
import {gameObservation, raidPlayerEvidence,confirmedRaidMembers} from './event-evidence.js';
import {dateMs} from './player-dashboard.js';
const DAY=86400000;
export async function readMemberActivity(){
    const r=await fetch('api/member-activity-evidence',{cache:'no-store',credentials:'same-origin'});
    if(!r.ok)throw Error('Activity evidence unavailable');
    return (await r.json()).members||{};
}
/** Event end times are conservative upper bounds, never exact attack times. */
export function activityAssessment(tag,snapshot,data={},now=Date.now()){
    const {wars=[],raids=[],games,available={},status}=data;
    const from=now-7*DAY;
    let evidence=NaN;
    const add=t=>{if(Number.isFinite(t)&&t<=now)evidence=Number.isFinite(evidence)?Math.max(evidence,t):t;};
    add(dateMs(snapshot?.lastEvidence));
    add(dateMs(snapshot?.detail?.lastEvidence));
    const end=s=>{const t=dateMs(s);return Number.isFinite(t)?Math.min(now,t):NaN;};
    for(const w of wars){
        if(!['inWar','warEnded'].includes(w.state))continue;
        if([w.clan,w.opponent].some(s=>s?.members?.some(m=>m.tag===tag&&Array.isArray(m.attacks)&&m.attacks.length)))add(end(w.endTime));
    }
    for(const r of raids)if(raidPlayerEvidence(r,tag,false)?.participated)add(end(r.endTime));
    for(const s of games?.seasons||[]){
        const p=s.players?.find(x=>x.tag===tag);
        if(gameObservation(p,s).participated===true)add(end(p.valueAt));
    }
    const lastEvidence=Number.isFinite(evidence)?new Date(evidence).toISOString():null;
    const observed=Number.isFinite(evidence)&&evidence>from;
    const since=dateMs(snapshot?.since),through=dateMs(snapshot?.through);
    const recentRaid=raids.some(r=>r.state==='ended'&&dateMs(r.endTime)>from&&dateMs(r.endTime)<=now&&confirmedRaidMembers(r.members,r.totalAttacks));
    const sourceError=Object.entries(status?.lastCollect?.steps||{}).some(([k,v])=>['clan','currentWar','cwl','raids','games'].includes(k)&&!(k==='raids'&&recentRaid)&&typeof v==='string'&&v.startsWith('error'));
    const detailSince=dateMs(snapshot?.detail?.since),detailThrough=dateMs(snapshot?.detail?.through);
    const covered=!!snapshot&&Number.isFinite(since)&&Number.isFinite(through)&&since<=through&&through<=now&&now-through<=26*3600000&&Number.isInteger(snapshot.days)&&snapshot.days>=2&&!sourceError&&['wars','raids','games'].every(k=>available[k]===true)&&Number.isFinite(detailSince)&&Number.isFinite(detailThrough)&&detailSince<=detailThrough&&detailThrough<=now&&now-detailThrough<=12*3600000&&Math.max(since,detailSince)<=Math.min(through,detailThrough);
    const start=Math.max(since,detailSince,Number.isFinite(evidence)?evidence:-Infinity),endOfCoverage=Math.min(through,detailThrough);
    // Only the overlapping continuous coverage can support a count of days.
    // The date of the last signal alone is never evidence of subsequent inactivity.
    const elapsed=covered?Math.max(0,Math.floor((endOfCoverage-start)/DAY)):null;
    const flagged=!observed&&covered&&snapshot.days>=8&&through-since>=7*DAY&&endOfCoverage-start>=7*DAY;
    const daysWithoutEvidence=elapsed===null?null:flagged?elapsed:Math.min(elapsed,snapshot.days-1,6);
    const activity=observed?{state:'observed',lastEvidence}:flagged?{state:'flagged',days:elapsed,since:new Date(start).toISOString()}:{state:'unknown'};
    return {activity,lastEvidence,daysWithoutEvidence,covered};
}
export function activityState(tag,snapshot,data={},now=Date.now()){
    return activityAssessment(tag,snapshot,data,now).activity;
}
export function activityPanelHtml(assessment){
    const state=assessment?.activity?.state||'unknown',days=assessment?.daysWithoutEvidence;
    const known=Number.isInteger(days)&&days>=0;
    const stateText=assessment===undefined?tr('Loading…'):state==='flagged'?tr('No activity observed: {0}d',assessment.activity.days):state==='observed'?tr('Activity observed'):tr('Insufficient continuous activity evidence');
    const label=known?tr('{0} confirmed days without activity evidence',days):tr('Insufficient continuous activity evidence');
    const progress=Array.from({length:7},(_,i)=>`<i class="${known&&i<days?'filled':''}"></i>`).join('');
    return `<div class="card-head"><div><h2 class="card-title">${tr('Activity')}</h2><p class="card-sub">${tr('Gameplay evidence, not online status')}</p></div><span class="badge ${state==='flagged'?'warn':state==='observed'?'win':''}">${esc(stateText)}</span></div>
        <div class="ps-activity-grid"><div><span class="note">${tr('Latest activity evidence')}</span><strong class="ps-number">${assessment?.lastEvidence?esc(fmtDate(new Date(assessment.lastEvidence))):'—'}</strong></div><div><span class="note">${tr('Continuous days without activity evidence')}</span><strong class="ps-number">${known?esc(tr('{0} days',days)):'—'}</strong><div class="ps-activity-days ${state==='flagged'?'flagged':''}" role="img" aria-label="${esc(label)}">${progress}</div><div class="ps-meta"><span>0</span><span>${tr('Warning at 7 days')}</span></div></div></div>
        <p class="note">${tr('Based on observed gameplay changes and recorded clan events. Dates are observation bounds, not exact login times.')}</p>`;
}
export function activityBadge(activity,showUnknown=false){
    if(activity?.state==='flagged')return `<span class="badge warn" title="${esc(tr('No observed activity for {0} days. This is not a last-online measurement.',activity.days))}">${tr('No activity observed: {0}d',activity.days)}</span>`;
    if(showUnknown&&activity?.state==='observed')return `<span class="badge win" title="${esc(tr('Activity evidence observed by {0}; not an exact login time.',fmtDate(new Date(activity.lastEvidence))))}">${tr('Activity observed')}</span>`;
    if(showUnknown)return `<span class="badge" title="${esc(tr('Insufficient continuous activity evidence'))}">${tr('Activity unknown')}</span>`;
    return '';
}
