import {uiText} from '../i18n.js';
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
export function progressionPlot(standings,ownTag,rounds=[],clans=[]){
    if(!standings.length||!standings[0].progress.length)return '';
    const n=standings[0].progress.length,w=900,h=330,left=57,right=25,top=30,bottom=48;
    const maximum=Math.max(1,...standings.flatMap(c=>c.progress.map(p=>p.hi??p.mean)));
    const step=maximum>400?100:maximum>200?50:maximum>80?25:maximum>30?10:5,max=Math.ceil(maximum/step)*step;
    const x=i=>left+i*(w-left-right)/n,y=v=>top+(1-v/max)*(h-top-bottom);
    const own=standings.find(c=>c.tag===ownTag);
    let observed=0;while(observed<n&&rounds.find(r=>r.round===observed+1)?.observed)observed++;
    const colors=['#8c9aad','#a68bc6','#d19a62','#5ba39d','#c47e91','#a0aa65','#9c8b7b'];
    let other=0;const series=standings.map(c=>({...c,color:c.tag===ownTag?'var(--series-1)':colors[other++%colors.length]}));
    const points=c=>[[x(0),y(0)],...c.progress.map((p,i)=>[x(i+1),y(p.mean)])];
    const poly=(ps,color,width,dash='')=>`<polyline fill="none" stroke="${color}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round" ${dash?'stroke-dasharray="'+dash+'"':''} points="${ps.map(p=>p.join(',')).join(' ')}"/>`;
    const band=own?.progress?.length&&observed<n?`<polygon fill="var(--series-1)" opacity=".15" points="${[[x(observed),y(observed?own.progress[observed-1].mean:0)],...own.progress.slice(observed).map((p,i)=>[x(observed+i+1),y(p.hi??p.mean)]),...own.progress.slice(observed).map((p,i)=>[x(observed+i+1),y(p.lo??p.mean)]).reverse()].map(p=>p.join(',')).join(' ')}"/>`:'';
    const lines=series.filter(c=>c.tag!==ownTag).map(c=>`<g opacity=".8">${poly(points(c),c.color,1.8)}<title>${esc(c.name||c.tag)}</title></g>`).join('');
    const ownPoints=own?points(own):[];
    const ownLine=own?poly(ownPoints.slice(0,observed+1),'var(--series-1)',3.5)+poly(ownPoints.slice(observed),'var(--series-1)',3.5,'7 5')+ownPoints.slice(1).map(([px,py],i)=>`<circle cx="${px}" cy="${py}" r="4" fill="var(--series-1)" stroke="var(--surface)" stroke-width="1.5"><title>R${i+1} · ${num(own.progress[i].mean,1)} ★ · ${i<observed?uiText("Ergebnis"):uiText("Prognose")}</title></circle>`).join(''):'';
    const grid=Array.from({length:max/step+1},(_,i)=>i*step).map(v=>`<line x1="${left}" y1="${y(v)}" x2="${w-right}" y2="${y(v)}" stroke="var(--chart-grid)"/><text x="${left-12}" y="${y(v)+4}" text-anchor="end" fill="var(--muted)" font-size="12">${num(v)}</text>`).join('');
    const badge=c=>clans.find(x=>x.tag===c.tag)?.badgeUrls?.small;
    return `<div class="cwl-progression"><div class="cwl-progression-frame"><svg viewBox="0 0 ${w} ${h}" role="img" aria-label="${uiText("Kumulierte Ligasterne nach Kriegstag, eigener Clan hervorgehoben")}">
        <text x="${left}" y="15" fill="var(--muted)" font-size="12">${uiText("Ligasterne inkl. Siegbonus")}</text>
        ${observed<n?`<rect x="${x(observed)}" y="${top}" width="${x(n)-x(observed)}" height="${h-top-bottom}" fill="var(--series-1)" opacity=".035"/>`:''}
        ${grid}${Array.from({length:n+1},(_,i)=>`<line x1="${x(i)}" y1="${top}" x2="${x(i)}" y2="${h-bottom}" stroke="var(--chart-grid)" stroke-dasharray="2 5"/><text x="${x(i)}" y="${h-25}" text-anchor="middle" fill="var(--muted)" font-size="12">${i?'R'+i:'Start'}</text>`).join('')}
        ${band}${lines}${ownLine}
        ${observed>0&&observed<n?`<line x1="${x(observed)}" y1="${top}" x2="${x(observed)}" y2="${h-bottom}" stroke="var(--muted)" stroke-dasharray="4 4"/>`:''}
    </svg></div><div class="cwl-progression-key"><span><i class="cwl-key-line"></i> Eigener Clan · Ergebnis</span><span><i class="cwl-key-line dashed"></i> Eigener Clan · Prognose</span><span><i class="cwl-key-band"></i> ${uiText("80-%-Prognoseintervall")}</span></div>
    <div class="cwl-progression-legend">${series.map(c=>`<div class="cwl-progression-clan ${c.tag===ownTag?'is-own':''}"><i style="background:${c.color}"></i>${badge(c)?`<img src="${esc(assetUrl(badge(c)))}" alt="">`:''}<span title="${esc(c.name||c.tag)}">${esc(c.name||c.tag)}</span><b>${num(c.progress.at(-1)?.mean,1)} ★</b></div>`).join('')}</div></div>`;
}
export function rankDistributionHtml(probabilities=[],known=false){
    if(!probabilities.length)return '';
    const peak=Math.max(...probabilities);
    return `<div class="cwl-rank-distribution"><div class="cwl-rank-heading"><h3 class="card-title">${uiText("Wahrscheinlichkeit je Platzierung")}</h3><span class="note">0–100 %</span></div><div class="cwl-rank-axis" aria-hidden="true"><span></span><div><span>0%</span><span>25%</span><span>50%</span><span>75%</span><span>100%</span></div><span></span></div>${probabilities.map((p,i)=>`<div class="cwl-rank-row ${p===peak&&peak>0?'is-most-likely':''}"><span>${uiText("Platz")} ${i+1}</span><span class="cwl-rank-track"><span style="width:${Math.max(0,Math.min(100,p*100))}%"></span></span><b>${esc(pct(p,known))}</b></div>`).join('')}<p class="note">${uiText("Anteil der Simulationen pro Abschlussplatz · hervorgehoben: wahrscheinlichste Platzierung.")}</p></div>`;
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
    return `<section class="card cwl-forecast-section"><div class="card-head"><div><h2 class="card-title">${uiText("Saisonprognose")}</h2><p class="card-sub">${esc(meta)}</p></div><span class="badge ${known?'win':'prep'}">${known?uiText("Abgeschlossen"):uiText("Prognose")}</span></div>
        ${!sim.complete?`<p class="note">${tr('Full league projection requires complete planned lineups and available opponent data. Known rounds can still be viewed.')}</p>`:''}
        ${own?`<div class="kpis cwl-projection-kpis">${kpi(tr('Expected final rank'),num(own.rank.mean,1),tr('80% range')+': '+own.rank.lo+'–'+own.rank.hi)}${kpi(tr('Probability of first place'),pct(own.pFirst,known))}${kpi(tr('Expected league stars'),num(own.stars.mean,1),tr('80% range')+': '+own.stars.lo+'–'+own.stars.hi)}</div>${rankDistributionHtml(own.rankProbabilities,known)}`: ''}</section>
        ${own?`<section class="card cwl-forecast-section"><div class="card-head"><div><h2 class="card-title">${uiText("Prognostizierte Abschlusstabelle")}</h2><p class="card-sub">${uiText("Erwartungswerte und 80-%-Prognoseintervalle · inklusive Siegbonus")}</p></div></div><div class="table-wrap"><table class="table"><thead><tr><th>${tr('Clan')}</th><th class="num">${tr('Expected final rank')}</th><th class="num">${tr('League stars incl. win bonus')}</th><th class="num">${tr('First place')}</th><th class="num">${tr('Top 3')}</th></tr></thead><tbody>${sim.standings.map(c=>`<tr class="${c.tag===ownTag?'highlight':''}"><td>${clanCell(c)}</td><td class="num"><b>${num(c.rank.mean,1)}</b><span class="li-sub">${c.rank.lo}–${c.rank.hi}</span></td><td class="num"><b>${num(c.stars.mean,1)}</b><span class="li-sub">${c.stars.lo}–${c.stars.hi}</span></td><td class="num">${chanceCell(c.pFirst)}</td><td class="num">${chanceCell(c.pTop3)}</td></tr>`).join('')}</tbody></table></div></section>
        <section class="card cwl-forecast-section"><div class="card-head"><div><h2 class="card-title">${tr('Projected league progression')}</h2><p class="card-sub">${tr('Cumulative expected stars including the win bonus after each round.')}</p></div></div>${progressionPlot(sim.standings,ownTag,sim.rounds,clans)}<details class="disclosure"><summary>${uiText("Rundenwerte im Detail")}</summary><div class="table-wrap"><table class="table"><thead><tr><th>${tr('Clan')}</th>${own.progress.map((_,i)=>`<th class="num">R${i+1}</th>`).join('')}</tr></thead><tbody>${sim.standings.map(c=>`<tr class="${c.tag===ownTag?'highlight':''}"><td>${clanCell(c)}</td>${c.progress.map(p=>`<td class="num">${num(p.mean,1)}</td>`).join('')}</tr>`).join('')}</tbody></table></div></details></section>`:''}
        <p class="note">${tr('Known results remain fixed; open wars use recorded matchup evidence, live attack usage and inferred clan form. Future lineups and schedules are estimates, not guaranteed results.')}</p>`;
}
