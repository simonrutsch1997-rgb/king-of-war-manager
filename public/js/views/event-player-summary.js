/** Shared player identity, selection and summary for CG and raid statistics.
 * Event-specific performance calculations remain with their respective views. */
import {store} from '../store.js';
import {esc,thImg,icons,cocDay} from '../util.js';
import {uiText,locale} from '../i18n.js';
import {membershipStatus,membershipTone} from '../membership-status.js';
import {select} from '../ui.js';

export const validEventHall=n=>Number.isInteger(n)&&n>0?n:null;
export const playerEventHall=m=>validEventHall(m?.townHallLevel)??validEventHall(m?.townhallLevel)??validEventHall(m?.townHall);

/** Resolve latest known TH from dated evidence; a current roster TH wins.
 * Never infer the TH of a departed player from the current clan average. */
export function eventTownHalls(data=store,roster=data.clan?.memberList||[]){
    const latest=new Map();
    const observe=(tag,date,n)=>{
        if(!tag||!date||!validEventHall(n))return;
        const day=/^\d{8}T/.test(date)?cocDay(date):String(date).slice(0,10);
        if(!/^\d{4}-\d{2}-\d{2}$/.test(day))return;
        if(!latest.has(tag)||day>=latest.get(tag).day)latest.set(tag,{day,th:n});
    };
    for(const e of data.history?.events||[])observe(e.tag,e.date,e.townHall);
    for(const r of data.raids||[]){
        for(const [tag,th] of Object.entries(r.rosterTownHalls||{}))observe(tag,r.startTime,th);
        for(const p of r.members||[])observe(p.tag,r.startTime,validEventHall(r.rosterTownHalls?.[p.tag])??playerEventHall(p));
    }
    for(const w of data.wars||[])for(const p of w.clan?.members||[])observe(p.tag,w.startTime,playerEventHall(p));
    for(const s of data.games?.seasons||[])for(const p of s.players||[])observe(p.tag,p.valueAt||s.end||s.start,playerEventHall(p));
    for(const [tag,snapshot] of Object.entries(data.history?.lastTownHalls||{}))observe(tag,snapshot?.date,snapshot?.level);
    const halls=new Map([...latest].map(([tag,{th}])=>[tag,th]));
    for(const p of roster)if(playerEventHall(p))halls.set(p.tag,playerEventHall(p));
    return halls;
}

const membershipOrder={'Im Clan':0,'Kaderstand offen':1,'Ausgetreten':2};
export function eventPlayerChoices(players,data=store){
    const roster=data.clan?.memberList||[],halls=eventTownHalls(data,roster);
    return players.map(p=>({...p,th:halls.get(p.tag)??playerEventHall(p),
        membership:membershipStatus(p.tag,data.clan,data.dataAvailability?.clan)}))
        .sort((a,b)=>membershipOrder[a.membership]-membershipOrder[b.membership]||
            (b.th||0)-(a.th||0)||String(a.name).localeCompare(String(b.name),locale));
}

export function eventPlayerSummary({player,players,selectName,period,kpis}){
    const {tag,name,th,membership}=player;
    const icon=th?`<img class="th-img" src="${thImg(th)}" alt="TH ${th}">`:`<span class="th-sm" aria-hidden="true">${icons.members}</span>`;
    const hall=th?(membership==='Im Clan'?'TH '+th:uiText('Zuletzt erfasst: TH')+' '+th):'';
    const title=`<div class="member-identity">${icon}<div class="event-player-identity-text"><h2 class="card-title">${esc(name||tag)}</h2><div class="event-player-meta"><span class="badge ${membershipTone(membership)}">${esc(uiText(membership))}</span>${hall?`<span>${esc(hall)}</span>`:''}<span>${esc(period)}</span></div></div></div>`;
    const options=players.map(p=>({value:p.tag,label:p.name+(p.th?' · TH '+p.th:''),status:uiText(p.membership),tone:membershipTone(p.membership)}));
    const picker=select(selectName,uiText('Spieler'),options,tag);
    const profile=membership==='Im Clan'?`<a class="btn" href="#/members/${encodeURIComponent(tag.replace(/^#/,''))}">${esc(uiText('Profil'))}</a>`:'';
    return `<section class="card event-player-summary"><div class="raid-week-heading event-player-heading">${title}<div class="controls event-player-controls">${picker}${profile}</div></div><div class="raid-week-kpis event-player-kpis" style="--event-kpi-count:${kpis.length}">${kpis.join('')}</div></section>`;
}
