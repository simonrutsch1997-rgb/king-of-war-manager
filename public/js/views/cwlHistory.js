import {uiText} from '../i18n.js';
import {confirmedCwlHistory,confirmedCwlSeason} from '../cwl-confirmed-history.js';
import {cwlStandings} from '../stats.js';
import {esc,fmtSeason,fmtDay,parseCoc,warPhase,warResult,num,leagueName} from '../util.js';
import {leagueDisplay,leagueIconUrl} from '../league-display.js';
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
const outcome=e=>e.change===1?[uiText("Aufstieg"),'win']:e.change===-1?[uiText("Abstieg"),'loss']:e.change===0?[uiText("Liga gehalten"),'']:e.state==='ended'?[uiText("Beendet"),'']:e.confirmedOnly?[uiText("Liga bestätigt"),'']:[uiText("Laufend"),'live'];
const levelName=n=>n===21?'Legend League':tiers[Math.floor(n/3)]+' League '+['III','II','I'][n%3];
const monthIndex=s=>Number(s.slice(0,4))*12+Number(s.slice(5,7))-1;
const pct=n=>n==null?'—':num(n,1)+' %';
export function seasonMetrics(e){
    const wars=e.ended,valid=wars.length>0&&wars.every(w=>Number.isFinite(w.teamSize)&&w.teamSize>0&&Number.isFinite(w.clan?.stars));
    const slots=valid?wars.reduce((s,w)=>s+w.teamSize,0):0;
    const sizes=new Set(e.wars.map(w=>w.teamSize).filter(n=>Number.isFinite(n)&&n>0));
    return {size:sizes.size===1?[...sizes][0]:null,wins:wars.filter(w=>warResult(w)==='win').length,
        winRate:wars.length?100*wars.filter(w=>warResult(w)==='win').length/wars.length:null,
        starRate:slots?100*wars.reduce((s,w)=>s+w.clan.stars,0)/(3*slots):null,
        attackRate:slots&&wars.every(w=>Number.isFinite(w.clan?.attacks))?100*wars.reduce((s,w)=>s+w.clan.attacks,0)/slots:null,
        rank:e.final?e.rank:null};
}
export function leagueHistoryPlot(entries){
    const chron=entries.slice().reverse(),known=chron.filter(e=>leagueLevel(e.from)!=null||leagueLevel(e.to)!=null);
    if(!known.length)return '';
    const levels=known.flatMap(e=>[leagueLevel(e.from),leagueLevel(e.to)]).filter(n=>n!=null);
    const lo=Math.min(...levels),hi=Math.max(...levels),first=monthIndex(chron[0].season),last=monthIndex(chron.at(-1).season)+1;
    const span=Math.max(1,last-first),width=Math.min(900,Math.max(620,140+span*100)),height=Math.max(230,70+(hi-lo)*44),left=150,right=30,top=24,bottom=height-42;
    const x=m=>left+(m-first)*(width-left-right)/span,y=n=>hi===lo?(top+bottom)/2:top+(hi-n)*(bottom-top)/(hi-lo);
    const ticks=Array.from({length:hi-lo+1},(_,i)=>lo+i).map(n=>{const name=levelName(n),icon=leagueIconUrl({name},'cwl');return `<line x1="${left}" y1="${y(n)}" x2="${width-right}" y2="${y(n)}" stroke="var(--chart-grid)"/>${icon?`<image href="${esc(icon)}" x="8" y="${y(n)-12}" width="24" height="24"/>`:''}<text x="40" y="${y(n)+4}" fill="var(--muted)" font-size="12">${esc(leagueName(name))}</text>`;}).join('');
    const marker=(px,py,label,hollow=false)=>`<circle cx="${px}" cy="${py}" r="5" fill="${hollow?'var(--surface)':'var(--accent)'}" stroke="var(--accent)" stroke-width="2"><title>${esc(label)}</title></circle>`;
    const segments=known.map((e,i)=>{const m=monthIndex(e.season),a=leagueLevel(e.from),b=leagueLevel(e.to),start=x(m),end=x(m+1),mid=(start+end)/2;return `${a!=null&&b!=null?`<path d="M${start} ${y(a)} H${end} V${y(b)}" fill="none" stroke="var(--accent)" stroke-width="3" stroke-linejoin="round"/>`:a!=null?`<path d="M${start} ${y(a)} H${mid}" fill="none" stroke="var(--accent)" stroke-width="2" stroke-dasharray="5 5"/>`:''}${a!=null&&!(i>0&&monthIndex(known[i-1].season)+1===m&&leagueLevel(known[i-1].to)===a)?marker(start,y(a),fmtSeason(e.season)+' · Ausgangsliga '+leagueName(e.from.name),true):''}${b!=null?marker(end,y(b),fmtSeason(e.season)+' · Ergebnisliga '+leagueName(e.to.name)):''}`;}).join('');
    const labels=chron.filter((e,i)=>i===0||i===chron.length-1||i%Math.ceil(chron.length/7)===0).map(e=>`<text x="${x(monthIndex(e.season)+.5)}" y="${height-12}" text-anchor="middle" fill="var(--muted)" font-size="12">${esc(fmtSeason(e.season))}</text>`).join('');
    return `<div class="cwl-history-chart-scroll"><svg viewBox="0 0 ${width} ${height}" role="img" aria-label="${uiText("Bestätigte Ligaentwicklung nach Saison")}">${ticks}${segments}${labels}</svg></div><div class="cwl-history-chart-key"><span>${uiText("● Bestätigte Ergebnisliga")}</span><span>○ Ausgangsliga</span><span>${uiText("– – Noch kein Saisonergebnis")}</span></div>`;
}
function performanceLine(data,key){
    const rank=key==='rank',w=420,h=180,left=42,right=14,top=18,bottom=142;
    const max=rank?Math.max(2,...data.map(d=>d[key]??0)):100;
    const x=i=>left+i*(w-left-right)/Math.max(1,data.length-1),y=v=>rank?top+(v-1)*(bottom-top)/(max-1):bottom-v*(bottom-top)/100;
    const ticks=rank?Array.from({length:max},(_,i)=>i+1):[0,25,50,75,100];
    const grid=ticks.map(v=>`<line x1="${left}" y1="${y(v)}" x2="${w-right}" y2="${y(v)}" stroke="var(--chart-grid)"/><text x="${left-7}" y="${y(v)+4}" text-anchor="end" fill="var(--muted)" font-size="10">${v}${rank?'':'%'}</text>`).join('');
    const lines=data.map((d,i)=>i&&d[key]!=null&&data[i-1][key]!=null?`<line x1="${x(i-1)}" y1="${y(data[i-1][key])}" x2="${x(i)}" y2="${y(d[key])}" stroke="var(--accent)" stroke-width="2.5"/>`:'').join('');
    const points=data.map((d,i)=>`<text x="${x(i)}" y="160" fill="var(--muted)" font-size="10" text-anchor="middle">${esc(d.season.slice(0,7))}</text>${d[key]!=null?`<circle cx="${x(i)}" cy="${y(d[key])}" r="4" fill="var(--accent)"><title>${esc(fmtSeason(d.season))}: ${rank?d[key]+'.':pct(d[key])}</title></circle>`:''}`).join('');
    return `<svg viewBox="0 0 ${w} ${h}" width="100%" role="img" aria-label="${rank?uiText("Endplatzierung"):uiText("Sterneausbeute")} nach Saison">${grid}${lines}${points}</svg>`;
}
function performanceHtml(entries){
    const data=entries.slice().reverse().map(e=>{const m=seasonMetrics(e),full=e.ended.length===e.total;return {season:e.season,...m,...(!full?{winRate:null,starRate:null,attackRate:null}:{} )};});
    const specs=[['winRate',uiText("Siegquote")],['starRate',uiText("Sterneausbeute")],['attackRate',uiText("Angriffsquote")],['rank',uiText("Endplatzierung")]];
    const charts=specs.filter(([k])=>data.filter(d=>d[k]!=null).length>=2).map(([k,label])=>`<div class="cwl-history-performance-item"><h3 class="card-title">${label}</h3>${['rank','starRate'].includes(k)?performanceLine(data,k):data.map(d=>`<div class="cwl-history-performance-row"><span>${esc(fmtSeason(d.season))}</span><div class="cwl-history-track"><i style="width:${Math.max(0,Math.min(100,d[k]??0))}%"></i></div><b>${pct(d[k])}</b></div>`).join('')}</div>`);
    return charts.length?`<section class="card cwl-forecast-section"><div class="card-head"><div><h2 class="card-title">${uiText("Leistungsentwicklung")}</h2><p class="card-sub">${uiText("Nur vollständig erfasste Kriegstage je Saison · Sterne ohne Siegbonus, relativ zur CWL-Größe")}</p></div></div><div class="cwl-history-performance">${charts.join('')}</div></section>`:'';
}
export function seasonHistoryHtml(seasons,clan,logged=[]){
    const entries=historyEntries(seasons,clan.tag),chron=entries.slice().reverse(),first=chron.find(e=>leagueLevel(e.from)!=null),latest=entries.find(e=>leagueLevel(e.to)!=null);
    const delta=first&&latest?leagueLevel(latest.to)-leagueLevel(first.from):null;
    let streak=0;for(const e of entries){if(e.change==null&&e.state!=='ended'&&!e.confirmedOnly)continue;if(e.change!==1)break;streak++;}
    const wars=entries.flatMap(e=>e.ended),wins=wars.filter(w=>warResult(w)==='win').length;
    const plot=leagueHistoryPlot(entries);
    const rows=entries.map(e=>{const [label,cls]=outcome(e),m=seasonMetrics(e);
        return `<tr><td>${e.confirmedOnly?esc(fmtSeason(e.season)):`<a href="#/cwl/${esc(e.season)}"><b>${esc(fmtSeason(e.season))}</b></a>`}<span class="li-sub">${e.confirmedOnly?uiText("Nur Liga bestätigt"):e.final?uiText("Vollständig"):e.state==='ended'?uiText("Teilweise archiviert"):uiText("Laufend")} · ${e.confirmedOnly?uiText("keine Kriegsdaten"):e.ended.length+'/'+e.total+(" "+uiText("Runden"))}</span></td><td>${leagueDisplay(e.from,'cwl',24)}</td><td>${leagueDisplay(e.to,'cwl',24)}</td><td><span class="badge ${cls}">${label}</span></td><td class="num">${m.size?m.size+'v'+m.size:'—'}</td><td class="num">${e.rank?e.rank+' / '+e.groupSize:'—'}${e.rank&&!e.final?("<span class=\"li-sub\">"+uiText("Erfasster Platz")+"</span>"):''}</td><td class="num">${e.ended.length&&e.row?e.row.win+' – '+e.row.draw+' – '+e.row.loss:'—'}</td><td class="num">${e.row?num(e.row.stars):'—'}</td><td class="num">${pct(m.attackRate)}</td></tr>`;}).join('');
    return `<div class="stack cwl-history-dashboard"><section class="card cwl-forecast-section"><div class="card-head"><div><h2 class="card-title">${uiText("Saisonbilanz")}</h2><p class="card-sub">${entries.length} ${uiText("erfasste Saisons · bestätigte Ergebnisse")}</p></div></div><div class="cwl-history-kpis">${kpi(uiText("Zuletzt erreichte Liga"),latest?leagueDisplay(latest.to,'cwl',36):'—',latest?fmtSeason(latest.season):uiText("Keine bestätigte Ergebnisliga"))}${kpi(uiText("Ligafortschritt"),delta==null?'—':(delta>0?'+':'')+delta+(" "+uiText("Stufen")),first?(uiText("Seit")+" ")+fmtSeason(first.season):'',delta>0?'up':delta<0?'down':'')}${kpi(uiText("Aufstiege in Folge"),entries.some(e=>e.change!=null)?streak:'—',uiText("Bestätigte Saisonergebnisse"))}${kpi(uiText("CWL-Siegquote"),wars.length?pct(100*wins/wars.length):'—',wins+(" "+uiText("Siege aus")+" ")+wars.length+(" "+uiText("erfassten Kriegen")))}</div></section>
    ${plot?`<section class="card cwl-forecast-section"><div class="card-head"><div><h2 class="card-title">${uiText("Ligaentwicklung")}</h2><p class="card-sub">${uiText("Historischer Ligaverlauf · keine Prognose")}</p></div></div>${plot}</section>`:''}
    ${performanceHtml(entries)}
    <section class="card cwl-forecast-section"><div class="card-head"><div><h2 class="card-title">${uiText("Saisonarchiv")}</h2><p class="card-sub">${uiText("Neueste Saison zuerst · Siege – Unentschieden – Niederlagen · Ligasterne inkl. Siegbonus")}</p></div></div><div class="table-wrap"><table class="table cwl-history-table"><thead><tr><th>${uiText("Saison")}</th><th>${uiText("Ausgangsliga")}</th><th>${uiText("Ergebnisliga")}</th><th>${uiText("Ergebnis")}</th><th class="num">Format</th><th class="num">${uiText("Platz")}</th><th class="num">S – U – N</th><th class="num">${uiText("Ligasterne")}</th><th class="num">${uiText("Angriffsquote")}</th></tr></thead><tbody>${rows||("<tr><td colspan=\"9\">"+uiText("Keine CWL-Saison erfasst.")+"</td></tr>")}</tbody></table></div></section>
    ${logged.length?`<details class="card disclosure"><summary>${uiText("Archivierte CWL-Kriege (")}${logged.length})</summary><div><p class="note">${uiText("Einzelne Kriegsprotokolle ohne vollständige Saisonzuordnung.")}</p><div class="list">${logged.map(e=>`<div class="cwl-history-log"><div class="li-main"><p class="li-title">${fmtDay(parseCoc(e.endTime))}</p><p class="note">${uiText("Historische Liga nicht erfasst")}</p></div><b>${esc(e.clanStars??'—')} – ${esc(e.oppStars??'—')}</b></div>`).join('')}</div></div></details>`:''}</div>`;
}
