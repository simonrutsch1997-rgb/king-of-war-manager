import {t as tr} from '../i18n.js';
import {esc,num,leagueName,fmtSeason} from '../util.js';
import {store,members,isPrimaryAdmin} from '../store.js';
import {benchmarkComparison,latestCwlLineup,recordedCombat} from '../clan-benchmark.js';
const metric=(label,value,sub='')=>`<div class="benchmark-metric"><span class="note">${esc(label)}</span><strong>${value}</strong>${sub?`<small class="note">${esc(sub)}</small>`:''}</div>`;
export function benchmarkHtml(reference,clan,roster,lineup,scope,wars){
    const league=clan.warLeague?.name,selected=scope==='lineup'?lineup?.clan.members:roster;
    const {mean,actual,closest,top,delta}=benchmarkComparison(reference,league,selected);
    const comparable=scope==='lineup'&&lineup?.season===reference?.season&&reference?.format===lineup.teamSize;
    const combat=recordedCombat(wars,clan.tag,'cwl'),cw=recordedCombat(wars,clan.tag,'cw');
    const scale=Math.max(1,mean||0,...(reference?.leagues||[]).map(r=>r.meanTH));
    return `<div class="benchmark-head"><div><p class="note benchmark-eyebrow">CLASHSPOT · CWL</p><h2 class="card-title">${tr('Global clan comparison')}</h2><p class="card-sub">${reference?esc(fmtSeason(reference.season))+' · '+tr('Imported reference'):tr('Global reference not imported yet')}</p></div><div class="seg" data-benchmark-scope><button type="button" data-value="clan" aria-pressed="${scope==='clan'}">${tr('Whole clan')}</button><button type="button" data-value="lineup" aria-pressed="${scope==='lineup'}" ${lineup?'':'disabled'}>${tr('CWL lineup')}</button></div></div>
    <div class="benchmark-metrics">${metric(tr('War league'),esc(league?leagueName(league):'—'))}${metric(tr('Global league placement'),top==null?'—':esc(tr('Top {0}',num(Math.ceil(top*10)/10,1)+'%')))}${metric(tr('Average Town Hall'),num(mean,1))}${metric(tr('League average TH'),num(actual?.meanTH,1))}</div>
    ${reference?`<div class="benchmark-comparison"><div class="benchmark-bars"><p class="note">${tr('Bars: league average · line: selected roster')}</p>${reference.leagues.map(r=>`<div class="benchmark-row ${r===actual?'is-current':''}"><span>${esc(leagueName(r.name))}</span><div class="benchmark-track"><i style="width:${r.meanTH/scale*100}%"></i>${mean!=null?`<b style="left:${Math.min(100,mean/scale*100)}%"></b>`:''}</div><strong>${num(r.meanTH,1)}</strong></div>`).join('')}</div><div class="benchmark-insight"><span class="note">${tr('Closest league by TH average')}</span><strong>${closest?esc(leagueName(closest.name)):'—'}</strong><span class="note">${delta==null?'—':(delta>0?'+':'')+num(delta,1)+' TH · '+tr('Compared with current league')}</span><p class="note">${tr(comparable?'Roster comparison, not a performance percentile.':'Different cohort or season; descriptive comparison only.')}</p><p class="note">${tr('Global placement requires complete league counts.')}</p></div></div>`:`<p class="note">${tr('Import a verified CWL reference to enable global comparisons.')}${isPrimaryAdmin()?' <a class="player-link" href="#/account">'+tr('Your account')+'</a>':''}</p>`}
    <div class="benchmark-combat"><h3 class="card-title">${tr('Recorded CWL attack performance')}</h3><div class="benchmark-metrics">${metric(tr('Attacks'),num(combat.attacks))}${metric(tr('Avg stars'),num(combat.stars,2))}${metric(tr('Avg destruction'),combat.dest==null?'—':num(combat.dest,1)+'%')}${metric(tr('Three-star rate'),combat.triples==null?'—':num(combat.triples,1)+'%')}</div><h3 class="card-title">${tr('Recorded CW attack performance')}</h3><div class="benchmark-metrics">${metric(tr('Attacks'),num(cw.attacks))}${metric(tr('Avg stars'),num(cw.stars,2))}${metric(tr('Avg destruction'),cw.dest==null?'—':num(cw.dest,1)+'%')}${metric(tr('Three-star rate'),cw.triples==null?'—':num(cw.triples,1)+'%')}</div><p class="note">${tr('Global attack benchmarks require a separate verified reference.')}</p></div>`;
}
export function mountClanBenchmark(root){
    let alive=true,reference=null,scope='clan';
    const lineup=latestCwlLineup(store.wars,store.clan.tag);
    const draw=()=>{if(alive)root.innerHTML=benchmarkHtml(reference,store.clan,members(),lineup,scope,store.wars);};
    draw();
    root.addEventListener('click',e=>{const b=e.target.closest('[data-benchmark-scope] button');if(!b||b.disabled)return;scope=b.dataset.value;draw();});
    fetch('api/clan-benchmark',{cache:'no-store'}).then(r=>r.ok?r.json():null).then(data=>{if(alive){reference=data?.reference||null;draw();}}).catch(()=>{});
    return ()=>{alive=false;};
}
