import {t as tr} from '../i18n.js';
import {esc,num,chance,assetUrl} from '../util.js';
import {clanHref} from '../scouting.js';
import {kpi} from '../ui.js';

const pct=(p,known=false)=>chance(p,known);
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
    const maximum=Math.max(1,...standings.flatMap(c=>c.progress.map(p=>p.hi??p.mean)));
    const max=Math.ceil(maximum/50)*50;
    const x=i=>left+i*(w-left-right)/n,y=v=>top+(1-v/max)*(h-top-bottom);
    const own=standings.find(c=>c.tag===ownTag);
    const band=own?.progress?.length?`<polygon fill="var(--series-1)" opacity=".12" points="${[[x(0),y(0)],...own.progress.map((p,i)=>[x(i+1),y(p.hi??p.mean)]),...own.progress.map((p,i)=>[x(i+1),y(p.lo??p.mean)]).reverse()].map(p=>p.join(',')).join(' ')}"/>`:'';
    const lines=standings.slice().sort((a,b)=>Number(a.tag===ownTag)-Number(b.tag===ownTag)).map(c=>{
        const isOwn=c.tag===ownTag,points=[[x(0),y(0)],...c.progress.map((p,i)=>[x(i+1),y(p.mean)])].map(p=>p.join(',')).join(' ');
        return `<polyline fill="none" stroke="${isOwn?'var(--series-1)':'var(--muted)'}" opacity="${isOwn?1:.4}" stroke-width="${isOwn?3:1.4}" points="${points}"><title>${esc(c.name||c.tag)}</title></polyline>`;
    }).join('');
    return `<div class="cwl-simulation-plot"><svg viewBox="0 0 ${w} ${h}" width="100%" role="img" aria-label="${esc(tr('Projected league progression'))}">
        ${[0,.25,.5,.75,1].map(f=>`<line x1="${left}" y1="${y(max*f)}" x2="${w-right}" y2="${y(max*f)}" stroke="var(--chart-grid)"/><text x="${left-7}" y="${y(max*f)+4}" text-anchor="end" fill="var(--muted)" font-size="11">${num(max*f)}</text>`).join('')}
        ${band}${lines}
        ${Array.from({length:n},(_,i)=>`<text x="${x(i+1)}" y="${h-8}" text-anchor="middle" fill="var(--muted)" font-size="11">R${i+1}</text>`).join('')}
    </svg><p class="note"><span style="color:var(--series-1);font-weight:700">━ ${tr('Our clan')}</span> · ━ ${tr('Other clans')} · 80-%-Intervall (eigener Clan)</p></div>`;
}
export function rankDistributionHtml(probabilities=[],known=false){
    if(!probabilities.length)return '';
    const peak=Math.max(...probabilities);
    return `<div class="cwl-rank-distribution"><div class="cwl-rank-heading"><h3 class="card-title">Wahrscheinlichkeit je Platzierung</h3><span class="note">0–100 %</span></div><div class="cwl-rank-axis" aria-hidden="true"><span></span><div><span>0%</span><span>25%</span><span>50%</span><span>75%</span><span>100%</span></div><span></span></div>${probabilities.map((p,i)=>`<div class="cwl-rank-row ${p===peak&&peak>0?'is-most-likely':''}"><span>Platz ${i+1}</span><span class="cwl-rank-track"><span style="width:${Math.max(0,Math.min(100,p*100))}%"></span></span><b>${esc(pct(p,known))}</b></div>`).join('')}<p class="note">Anteil der Simulationen pro Abschlussplatz · hervorgehoben: wahrscheinlichste Platzierung.</p></div>`;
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
    const known=sim.observedMatches===sim.possibleMatches;
    const chanceCell=p=>`<div class="cwl-forecast-chance"><b>${esc(pct(p,known))}</b><div class="scout-bar-track"><i class="scout-own" style="width:${Math.max(0,Math.min(100,p*100))}%"></i></div></div>`;
    const meta=`${tr('{0} simulations · {1}/{2} wars final',num(sim.sims),sim.observedMatches,sim.possibleMatches)}${!known?' · '+tr('{0} sampled schedule scenarios',sim.scheduleScenarios):''}`;
    return `<section class="card cwl-forecast-section"><div class="card-head"><div><h2 class="card-title">Saisonprognose</h2><p class="card-sub">${esc(meta)}</p></div><span class="badge ${known?'win':'prep'}">${known?'Abgeschlossen':'Prognose'}</span></div>
        ${!sim.complete?`<p class="note">${tr('Full league projection requires complete planned lineups and available opponent data. Known rounds can still be viewed.')}</p>`:''}
        ${own?`<div class="kpis cwl-projection-kpis">${kpi(tr('Expected final rank'),num(own.rank.mean,1),tr('80% range')+': '+own.rank.lo+'–'+own.rank.hi)}${kpi(tr('Probability of first place'),pct(own.pFirst,known))}${kpi(tr('Expected league stars'),num(own.stars.mean,1),tr('80% range')+': '+own.stars.lo+'–'+own.stars.hi)}</div>${rankDistributionHtml(own.rankProbabilities,known)}`: ''}</section>
        ${own?`<section class="card cwl-forecast-section"><div class="card-head"><div><h2 class="card-title">Prognostizierte Abschlusstabelle</h2><p class="card-sub">Erwartungswerte und 80-%-Prognoseintervalle · inklusive Siegbonus</p></div></div><div class="table-wrap"><table class="table"><thead><tr><th>${tr('Clan')}</th><th class="num">${tr('Expected final rank')}</th><th class="num">${tr('League stars incl. win bonus')}</th><th class="num">${tr('First place')}</th><th class="num">${tr('Top 3')}</th></tr></thead><tbody>${sim.standings.map(c=>`<tr class="${c.tag===ownTag?'highlight':''}"><td>${clanCell(c)}</td><td class="num"><b>${num(c.rank.mean,1)}</b><span class="li-sub">${c.rank.lo}–${c.rank.hi}</span></td><td class="num"><b>${num(c.stars.mean,1)}</b><span class="li-sub">${c.stars.lo}–${c.stars.hi}</span></td><td class="num">${chanceCell(c.pFirst)}</td><td class="num">${chanceCell(c.pTop3)}</td></tr>`).join('')}</tbody></table></div></section>
        <section class="card cwl-forecast-section"><div class="card-head"><div><h2 class="card-title">${tr('Projected league progression')}</h2><p class="card-sub">${tr('Cumulative expected stars including the win bonus after each round.')}</p></div></div>${progressionPlot(sim.standings,ownTag)}<details class="disclosure"><summary>Rundenwerte im Detail</summary><div class="table-wrap"><table class="table"><thead><tr><th>${tr('Clan')}</th>${own.progress.map((_,i)=>`<th class="num">R${i+1}</th>`).join('')}</tr></thead><tbody>${sim.standings.map(c=>`<tr class="${c.tag===ownTag?'highlight':''}"><td>${clanCell(c)}</td>${c.progress.map(p=>`<td class="num">${num(p.mean,1)}</td>`).join('')}</tr>`).join('')}</tbody></table></div></details></section>`:''}
        <p class="note">${tr('Known results remain fixed; open wars use recorded matchup evidence, live attack usage and inferred clan form. Future lineups and schedules are estimates, not guaranteed results.')}</p>`;
}
