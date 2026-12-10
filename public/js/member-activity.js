import {t as tr} from './i18n.js';
import {esc,fmtDate} from './util.js';
import {dateMs} from './player-dashboard.js';
const DAY=86400000;
export async function readMemberActivity(){
    const r=await fetch('api/member-activity-evidence',{cache:'no-store',credentials:'same-origin'});
    if(!r.ok)throw Error('Activity evidence unavailable');
    return (await r.json()).members||{};
}
/** Event end times are conservative upper bounds, never exact attack times. */
export function activityState(tag,snapshot,data={},now=Date.now()){
    const {wars=[],raids=[],games,available={},status}=data;
    const from=now-7*DAY;
    let evidence=dateMs(snapshot?.lastEvidence);
    const add=t=>{if(Number.isFinite(t)&&t<=now)evidence=Number.isFinite(evidence)?Math.max(evidence,t):t;};
    add(dateMs(snapshot?.detail?.lastEvidence));
    const end=s=>{const t=dateMs(s);return Number.isFinite(t)?Math.min(now,t):NaN;};
    for(const w of wars){
        if(!['inWar','warEnded'].includes(w.state))continue;
        if([w.clan,w.opponent].some(s=>s?.members?.some(m=>m.tag===tag&&Array.isArray(m.attacks)&&m.attacks.length)))add(end(w.endTime));
    }
    for(const r of raids)if(r.members?.some(m=>m.tag===tag&&Number.isInteger(m.attacks)&&m.attacks>0))add(end(r.endTime));
    for(const s of games?.seasons||[]){
        const p=s.players?.find(x=>x.tag===tag);
        if(p&&Number.isFinite(p.value)&&Number.isFinite(p.startValue)&&p.value>p.startValue)add(s.end?end(s.end):now);
    }
    if(Number.isFinite(evidence)&&evidence>from)return {state:'observed',lastEvidence:new Date(evidence).toISOString()};
    const since=dateMs(snapshot?.since),through=dateMs(snapshot?.through);
    const sourceError=Object.entries(status?.lastCollect?.steps||{}).some(([k,v])=>['clan','currentWar','cwl','raids'].includes(k)&&typeof v==='string'&&v.startsWith('error'));
    if(!snapshot||!Number.isFinite(since)||!Number.isFinite(through)||through>now||now-through>26*3600000||snapshot.days<8||through-since<7*DAY||sourceError||!['wars','raids','games'].every(k=>available[k]===true))return {state:'unknown'};
    // Require seven observed days after the latest positive signal, not just
    // seven days since the browser was opened.
    const detailSince=dateMs(snapshot?.detail?.since),detailThrough=dateMs(snapshot?.detail?.through);
    if(!Number.isFinite(detailSince)||!Number.isFinite(detailThrough)||detailThrough>now||now-detailThrough>12*3600000)return {state:'unknown'};
    const start=Math.max(since,detailSince,Number.isFinite(evidence)?evidence:-Infinity),endOfCoverage=Math.min(through,detailThrough);
    if(endOfCoverage-start<7*DAY)return {state:'unknown'};
    return {state:'flagged',days:Math.floor((endOfCoverage-start)/DAY),since:new Date(start).toISOString()};
}
export function activityBadge(activity,showUnknown=false){
    if(activity?.state==='flagged')return `<span class="badge warn" title="${esc(tr('No observed activity for {0} days. This is not a last-online measurement.',activity.days))}">${tr('No activity observed: {0}d',activity.days)}</span>`;
    if(showUnknown&&activity?.state==='observed')return `<span class="badge win" title="${esc(tr('Activity evidence observed by {0}; not an exact login time.',fmtDate(new Date(activity.lastEvidence))))}">${tr('Activity observed')}</span>`;
    if(showUnknown)return `<span class="badge" title="${esc(tr('Insufficient continuous activity evidence'))}">${tr('Activity unknown')}</span>`;
    return '';
}
