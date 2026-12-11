import {confirmedCwlHistory,confirmedCwlSeason} from '../cwl-confirmed-history.js';
import {cwlStandings} from '../stats.js';
import {esc,fmtSeason,fmtDay,parseCoc,warPhase,warResult,num} from '../util.js';
import {leagueDisplay} from '../league-display.js';
import {kpi} from '../ui.js';

const tiers=['Bronze','Silver','Gold','Crystal','Master','Champion','Titan'];
export function leagueLevel(league){
    if(league?.name==='Legend League')return 21;
    const m=/^(Bronze|Silver|Gold|Crystal|Master|Champion|Titan) League (III|II|I)$/.exec(league?.name||'');
    return m?tiers.indexOf(m[1])*3+['III','II','I'].indexOf(m[2]):null;
}
export function historyEntries(seasons,tag){
    const history=confirmedCwlHistory(tag);
    return [...seasons,...history.filter(h=>!seasons.some(s=>String(s.season).slice(0,7)===h.season)).map(h=>({season:h.season,confirmedOnly:true,group:h}))].sort((a,b)=>b.season.localeCompare(a.season)).map(s=>{
        const c=confirmedCwlSeason(tag,s.season),from=c?.warLeague||s.group.warLeague,to=s.group.previewReplay?null:c?.resultLeague||s.group.resultLeague;
        const a=leagueLevel(from),b=leagueLevel(to),change=a!=null&&b!=null?Math.sign(b-a):null;
        const wars=(s.wars||[]).filter(w=>w.ours),ended=wars.filter(w=>warPhase(w)==='ended'),total=s.group.rounds?.length||7;
        const table=s.confirmedOnly?[]:cwlStandings(s),rank=table.findIndex(r=>r.tag===tag)+1,row=table[rank-1];
        const final=s.state==='ended'&&ended.length===total&&s.wars.filter(w=>warPhase(w)==='ended').length===table.length*total/2;
        const hasResults=wars.some(w=>['inWar','ended'].includes(warPhase(w)));
        return {...s,from,to,change,wars,ended,total,rank:hasResults&&rank?rank:null,row:hasResults?row:null,groupSize:table.length,final};
    });
}
const outcome=e=>e.change===1?['Aufstieg','win']:e.change===-1?['Abstieg','loss']:e.change===0?['Liga gehalten','']:e.state==='ended'?['Beendet','']:e.confirmedOnly?['Liga bestätigt','']:['Laufend','live'];
const transition=e=>`<div class="cwl-league-transition">${leagueDisplay(e.from,'cwl',32)}${e.to?`<span aria-hidden="true">→</span>${leagueDisplay(e.to,'cwl',32)}`:''}</div>`;
const roundStrip=e=>`<div class="cwl-history-rounds">${Array.from({length:e.total},(_,i)=>{
    const w=e.wars.find(w=>w.round===i+1),done=w&&warPhase(w)==='ended',r=done?warResult(w):null;
    const label=r==='win'?'Sieg':r==='loss'?'Niederlage':r==='draw'?'Unentschieden':w?'Noch nicht abgeschlossen':'Keine Rundendaten';
    return `<div class="cwl-history-round ${r||''}" title="${label}"><span>R${i+1}</span><b>${done?`${w.clan.stars} : ${w.opponent.stars}`:'—'}</b><small>${r==='win'?'S':r==='loss'?'N':r==='draw'?'U':'—'}</small></div>`;
}).join('')}</div>`;
export function seasonHistoryHtml(seasons,clan,logged=[]){
    const entries=historyEntries(seasons,clan.tag),promotions=entries.filter(e=>e.change===1).length,relegations=entries.filter(e=>e.change===-1).length;
    const wars=entries.flatMap(e=>e.ended),wins=wars.filter(w=>warResult(w)==='win').length;
    const completed=entries.filter(e=>e.final),best=completed.length?Math.min(...completed.map(e=>e.rank??Infinity)):null;
    const known=entries.filter(e=>e.from?.name||e.to?.name).slice().reverse();
    const card=e=>{
        const [label,cls]=outcome(e),tag=e.confirmedOnly?'section':'a',href=e.confirmedOnly?'':` href="#/cwl/${esc(e.season)}"`;
        const attacks=e.ended.reduce((s,w)=>s+(w.clan?.attacks??0),0),slots=e.ended.reduce((s,w)=>s+(w.teamSize||0),0),attackKnown=e.ended.length&&e.ended.every(w=>Number.isFinite(w.clan?.attacks)&&Number.isFinite(w.teamSize));
        return `<${tag} class="card cwl-history-card"${href}><div class="cwl-history-head"><div><h3 class="card-title">${fmtSeason(e.season)}</h3><span class="note">${e.confirmedOnly?'Historische Ligabestätigung':e.final?'Vollständige Saison':e.state==='ended'?'Teilweise archiviert':'Aktuelle Saison'}</span></div><span class="badge ${cls}">${label}</span></div>${transition(e)}
        <div class="cwl-history-metrics"><div><span class="note">${e.final?'Endplatzierung':'Erfasster Platz'}</span><b>${e.rank?e.rank+' / '+e.groupSize:'—'}</b></div><div><span class="note">Ligasterne inkl. Siegbonus</span><b>${e.row?num(e.row.stars):'—'}</b></div><div><span class="note">Siege – Unentsch. – Niederl.</span><b>${e.ended.length&&e.row?e.row.win+' – '+e.row.draw+' – '+e.row.loss:'—'}</b></div></div>
        ${e.confirmedOnly?'<p class="note">Ligaverlauf bestätigt · keine detaillierten Kriegsdaten verfügbar.</p>':`<div><div class="cwl-history-coverage"><span>Abgeschlossene Kriegstage</span><b>${e.ended.length}/${e.total}</b></div><div class="cwl-history-track"><i style="width:${100*Math.min(1,e.ended.length/e.total)}%"></i></div></div>${roundStrip(e)}<div class="cwl-history-foot"><span class="note">Angriffsquote: ${attackKnown&&slots?num(100*attacks/slots,1)+' %':'—'}</span><span class="note">Saison öffnen →</span></div>`}</${tag}>`;
    };
    return `<div class="stack cwl-history-dashboard"><section class="card cwl-forecast-section"><div class="card-head"><div><h2 class="card-title">Saisonbilanz</h2><p class="card-sub">Historische CWL-Leistung · nur belegte Ergebnisse</p></div></div><div class="cwl-history-kpis">${kpi('Erfasste Saisons',entries.length,completed.length+' vollständig ausgewertet')}${kpi('Aufstiege',promotions,relegations+' Abstiege')}${kpi('Siegquote',wars.length?num(100*wins/wars.length,1)+' %':'—',wins+' Siege aus '+wars.length+' erfassten Kriegen')}${kpi('Beste Endplatzierung',Number.isFinite(best)?best+'.':'—','Nur vollständige Abschlusstabellen')}</div></section>
    ${known.length?`<section class="card cwl-forecast-section"><div class="card-head"><div><h2 class="card-title">Ligaentwicklung</h2><p class="card-sub">Liga zu Saisonbeginn und bestätigtes Ergebnis nach Saisonende</p></div></div><div class="cwl-history-timeline">${known.map(e=>{const [label,cls]=outcome(e);return `<div class="cwl-history-step"><span class="note">${fmtSeason(e.season)}</span>${transition(e)}<span class="badge ${cls}">${label}</span></div>`;}).join('')}</div></section>`:''}
    <section class="cwl-history-section"><div class="card-head"><div><h2 class="card-title">Saisonübersicht</h2><p class="card-sub">Neueste Saison zuerst · S = Sieg, U = Unentschieden, N = Niederlage</p></div></div><div class="cwl-history-grid">${entries.map(card).join('')||'<section class="card"><p class="empty">Keine CWL-Saison erfasst.</p></section>'}</div></section>
    ${logged.length?`<details class="card disclosure"><summary>Archivierte CWL-Kriege (${logged.length})</summary><div><p class="note">Einzelne Kriegsprotokolle ohne vollständige Saisonzuordnung.</p><div class="list">${logged.map(e=>`<div class="cwl-history-log"><div class="li-main"><p class="li-title">${fmtDay(parseCoc(e.endTime))}</p><p class="note">Historische Liga nicht erfasst</p></div><b>${e.clanStars??'—'} – ${e.oppStars??'—'}</b></div>`).join('')}</div></div></details>`:''}</div>`;
}
