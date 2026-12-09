import {t as tr} from '../i18n.js';
import {esc,num,chance,assetUrl} from '../util.js';
import {clanHref} from '../scouting.js';
import {kpi} from '../ui.js';

const pct=(p,known=false)=>chance(p,known);
const interval=x=>num(x.mean,1)+' ('+num(x.lo)+'–'+num(x.hi)+')';
export function roundSimulationHtml(sim,rd,clans){
    if(!sim)return '<p class="note">'+tr('Calculating CWL simulation…')+'</p>';
    if(sim.reason)return '<p class="note">'+esc(tr(sim.reason))+'</p>';
    const r=sim.rounds?.find(r=>r.round===rd);
    if(!r?.available)return '<p class="note">'+tr('This round cannot be simulated with the available lineups and war data.')+'</p>';
    const outcomes=[['w','Win',r.pWin],['d','Draw',r.pDraw],['l','Loss',r.pLoss]];
    const names=new Map(clans.map(c=>[c.tag,c.name||c.tag]));
    return `<div class="cwl-simulation-round"><p class="prob-title">${tr(r.observed?'Actual war result':'Simulated war result')}</p>
        <div class="prob-bar" role="img" aria-label="${esc(outcomes.map(([,label,p])=>tr(label)+' '+pct(p,r.observed)).join(' · '))}">${outcomes.filter(([, ,p])=>p>0).map(([cls,,p])=>`<span class="${cls}" style="width:${p*100}%"></span>`).join('')}</div>
        <div class="prob-legend">${outcomes.map(([cls,label,p])=>`<span>${tr(label)} <b>${esc(pct(p,r.observed))}</b></span>`).join('')}</div>
        <p class="prob-stats">${tr('Expected final score')}: <b>${num(r.us.mean,1)} – ${num(r.them.mean,1)} ★</b> · ${num(r.us.dest,1)}% – ${num(r.them.dest,1)}%</p>
        ${!r.observed?`<p class="note">${tr('80% expected star range')}: ${r.us.lo}–${r.us.hi} / ${r.them.lo}–${r.them.hi}</p>`:''}
        ${r.opponents.length>1?`<p class="note">${tr('Sampled opponents')}: ${r.opponents.map(o=>esc(names.get(o.tag)||o.tag)+' '+num(o.p*100)+'%').join(' · ')}</p>`:''}</div>`;
}
function progressionPlot(standings,ownTag){
    if(!standings.length)return '';
    const n=standings[0].progress.length,w=640,h=190,left=39,right=18,top=12,bottom=28;
    const maximum=Math.max(1,...standings.map(c=>c.progress.at(-1)?.mean||0));
    const max=Math.ceil(maximum/50)*50;
    const x=i=>left+i*(w-left-right)/n,y=v=>top+(1-v/max)*(h-top-bottom);
    const lines=standings.slice().sort((a,b)=>Number(a.tag===ownTag)-Number(b.tag===ownTag)).map(c=>{
        const isOwn=c.tag===ownTag,points=[[x(0),y(0)],...c.progress.map((p,i)=>[x(i+1),y(p.mean)])].map(p=>p.join(',')).join(' ');
        return `<polyline fill="none" stroke="${isOwn?'var(--series-1)':'var(--muted)'}" opacity="${isOwn?1:.4}" stroke-width="${isOwn?3:1.4}" points="${points}"><title>${esc(c.name||c.tag)}</title></polyline>`;
    }).join('');
    return `<div class="cwl-simulation-plot"><svg viewBox="0 0 ${w} ${h}" width="100%" role="img" aria-label="${esc(tr('Projected league progression'))}">
        ${[0,.25,.5,.75,1].map(f=>`<line x1="${left}" y1="${y(max*f)}" x2="${w-right}" y2="${y(max*f)}" stroke="var(--chart-grid)"/><text x="${left-7}" y="${y(max*f)+4}" text-anchor="end" fill="var(--muted)" font-size="11">${num(max*f)}</text>`).join('')}
        ${lines}
        ${Array.from({length:n},(_,i)=>`<text x="${x(i+1)}" y="${h-8}" text-anchor="middle" fill="var(--muted)" font-size="11">R${i+1}</text>`).join('')}
    </svg><p class="note"><span style="color:var(--series-1);font-weight:700">━ ${tr('Our clan')}</span> · ━ ${tr('Other clans')}</p></div>`;
}
export function leagueSimulationHtml(sim,ownTag,clans=[],season=''){
    if(!sim)return '<p class="note">'+tr('Calculating CWL simulation…')+'</p>';
    if(sim.reason)return '<p class="note">'+esc(tr(sim.reason))+'</p>';
    const own=sim.standings.find(c=>c.tag===ownTag);
    const byTag=new Map(clans.map(c=>[c.tag,c]));
    const clanCell=c=>{
        const clan=byTag.get(c.tag)||c;
        const name=clan.name||c.name||c.tag;
        return `<a class="cell-player scout-clan-link" href="${esc(clanHref(c.tag,season))}"><img src="${esc(assetUrl(clan.badgeUrls?.small))}" alt=""><span class="${c.tag===ownTag?'strong':''}" title="${esc(name)}">${esc(name)}</span></a>`;
    };
    return `<div class="stack"><p class="note">${tr('{0} simulations · {1}/{2} wars final',num(sim.sims),sim.observedMatches,sim.possibleMatches)}${sim.observedMatches<sim.possibleMatches?' · '+tr('{0} sampled schedule scenarios',sim.scheduleScenarios):''}</p>
        ${!sim.complete?`<p class="note">${tr('Full league projection requires complete planned lineups and available opponent data. Known rounds can still be viewed.')}</p>`:''}
        ${own?`<div class="kpis cwl-projection-kpis">${kpi(tr('Expected final rank'),num(own.rank.mean,1),tr('80% range')+': '+own.rank.lo+'–'+own.rank.hi)}${kpi(tr('Probability of first place'),pct(own.pFirst,sim.observedMatches===sim.possibleMatches))}${kpi(tr('Expected league stars'),num(own.stars.mean,1),own.stars.lo+'–'+own.stars.hi)}</div>
        <div class="table-wrap"><table class="table"><thead><tr><th>${tr('Clan')}</th><th class="num">${tr('Expected final rank')}</th><th class="num">${tr('League stars incl. win bonus')}</th><th class="num">${tr('First place')}</th><th class="num">${tr('Top 3')}</th></tr></thead><tbody>${sim.standings.map(c=>`<tr class="${c.tag===ownTag?'highlight':''}"><td>${clanCell(c)}</td><td class="num">${interval(c.rank)}</td><td class="num">${interval(c.stars)}</td><td class="num">${esc(pct(c.pFirst,sim.observedMatches===sim.possibleMatches))}</td><td class="num">${esc(pct(c.pTop3,sim.observedMatches===sim.possibleMatches))}</td></tr>`).join('')}</tbody></table></div>
        ${progressionPlot(sim.standings,ownTag)}<details class="disclosure"><summary>${tr('Projected league progression')}</summary><div class="table-wrap"><table class="table"><thead><tr><th>${tr('Clan')}</th>${own.progress.map((_,i)=>`<th class="num">R${i+1}</th>`).join('')}</tr></thead><tbody>${sim.standings.map(c=>`<tr class="${c.tag===ownTag?'highlight':''}"><td>${clanCell(c)}</td>${c.progress.map(p=>`<td class="num">${num(p.mean,1)}</td>`).join('')}</tr>`).join('')}</tbody></table></div><p class="note">${tr('Cumulative expected stars including the win bonus after each round.')}</p></details>`:''}
        <p class="note">${tr('Known results remain fixed; open wars use recorded matchup evidence, live attack usage and inferred clan form. Future lineups and schedules are estimates, not guaranteed results.')}</p></div>`;
}
