import {leagueAssets} from '../league-assets.js';
import {store,members,fetchMembersOn,fetchDonations,fetchRosterTrends} from '../store.js';
import {esc,num,thImg,fmtDate,fmtDay,roleNames,leagueName} from '../util.js';
import {townHallSummaryHtml} from './townHallSummary.js';
import {leagueIconHtml} from '../league-display.js';
import {addDays,daysBetween,weekStart,donationGain} from '../stats.js';
import {kpi,select,bindSelect,mountTable,tableData} from '../ui.js';
import {chart,clearChart,lineConfig,cssVar} from '../charts.js';
import {exportExcel,exportPdf} from '../export.js';
const fmt=(n,d=0)=>Number.isFinite(n)?num(n,d):'—';
const valid=n=>Number.isFinite(n)&&n>=0;
const player=r=>`<div class="cell-player"><img src="${thImg(r.th||r.townHallLevel)}" alt=""><a class="player-link" href="#/members/${encodeURIComponent(r.tag.slice(1))}">${esc(r.name)}</a></div>`;
const group=(rows,key)=>[...rows.reduce((m,r)=>{const k=key(r);m.set(k,(m.get(k)||0)+1);return m;},new Map())];
const bars=(items,total)=>`<div class="member-distribution">${items.map(([label,n])=>`<div class="member-distribution-row"><span>${label}</span><div class="atk-bar"><span style="width:${total?100*n/total:0}%;background:var(--accent-solid)"></span></div><b>${n}</b><small class="note">${total?num(100*n/total,0)+'%':'—'}</small></div>`).join('')||'<p class="note">Keine Daten</p>'}</div>`;
export function leagueRank(league){
    if(Number.isInteger(league?.id)&&league.id>=105000000)return league.id-105000000;
    const name=league?.name?.trim().toLowerCase();
    for(const [id,l] of leagueAssets)if(l.name.toLowerCase()===name)return id-105000000;
    return Number.isInteger(league?.id)&&league.id>=29000000?league.id-29000000:-1;
}
export function rosterHistoryData(daily,events,days=90){
    const byDate=new Map(daily.filter(d=>valid(d.member_count)).map(d=>[d.date,d.member_count]));
    const all=[...byDate.keys()].sort(),end=all.at(-1);
    if(!end)return {days:[],counts:[],events:[],weeks:[],delta:null};
    const start=days==='all'?all[0]:[all[0],addDays(end,-Number(days)+1)].sort().at(-1);
    const dates=Array.from({length:daysBetween(start,end)+1},(_,i)=>addDays(start,i));
    const selected=events.filter(e=>e.date>=start&&e.date<=end&&['join','leave'].includes(e.type));
    const weeks=group(dates,d=>weekStart(d)).map(([week])=>{
        const observations=dates.filter(d=>weekStart(d)===week&&byDate.has(d));
        return {week,join:observations.length?selected.filter(e=>weekStart(e.date)===week&&e.type==='join').length:null,leave:observations.length?selected.filter(e=>weekStart(e.date)===week&&e.type==='leave').length:null};
    });
    const first=dates.find(d=>byDate.has(d));
    return {days:dates,counts:dates.map(d=>byDate.get(d)??null),events:selected,weeks,delta:first?byDate.get(end)-byDate.get(first):null};
}
export function donationSnapshot(rows){
    const known=rows.filter(r=>valid(r.donations)&&valid(r.donationsReceived));
    return {known:known.length,given:known.length?known.reduce((n,r)=>n+r.donations,0):null,received:known.length?known.reduce((n,r)=>n+r.donationsReceived,0):null,donors:known.length?known.filter(r=>r.donations>0).length:null};
}
export function donationDailySeries(history,tag,days){
    const byDate=new Map((history?.players?.[tag]||[]).map(r=>[r[0],r]));
    return days.map(d=>{const a=byDate.get(addDays(d,-1)),b=byDate.get(d);return a&&b&&[a[1],a[2],b[1],b[2]].every(valid)?donationGain([a,b]):null;});
}
const signed=(n,d=0)=>Number.isFinite(n)?(n>0?'+':'')+num(n,d):'—';
const mean=a=>a.length?a.reduce((n,x)=>n+x,0)/a.length:null;
const change=(a,b,d=1)=>Number.isFinite(a)&&Number.isFinite(b)?signed(a-b,d):'—';
export function retentionRate(baseline,latest,events=[]){
    if(!baseline?.length||!latest)return null;
    const tags=new Set(latest.map(r=>r.tag)),departed=new Set(events.filter(e=>e.type==='leave').map(e=>e.tag));
    const retained=baseline.filter(r=>tags.has(r.tag)&&!departed.has(r.tag)).length;
    return {retained,total:baseline.length,rate:retained/baseline.length};
}
export function donationPeriod(history,days){
    const totals=new Map(), players=Object.entries(history?.players||{}).map(([tag,records])=>[tag,new Map(records.map(r=>[r[0],r]))]), daily=days.map(day=>{
        let given=0,received=0,count=0,possible=0;
        for(const [tag,byDate] of players){
            const a=byDate.get(addDays(day,-1)),b=byDate.get(day);
            if(!a&&!b)continue;
            possible++;
            if(!a||!b||![a[1],a[2],b[1],b[2]].every(valid))continue;
            const gain=donationGain([a,b]);given+=gain.donated;received+=gain.received;count++;
            const t=totals.get(tag)||{given:0,received:0,days:0};t.given+=gain.donated;t.received+=gain.received;t.days++;totals.set(tag,t);
        }
        return {day,given:count?given:null,received:count?received:null,count,possible};
    });
    const recorded=daily.filter(d=>d.count>0);
    const given=recorded.length?recorded.reduce((n,d)=>n+d.given,0):null,received=recorded.length?recorded.reduce((n,d)=>n+d.received,0):null;
    const ranked=[...totals.values()].sort((a,b)=>b.given-a.given),top5=given>0?ranked.slice(0,5).reduce((n,r)=>n+r.given,0)/given:null,top20=given>0?ranked.slice(0,20).reduce((n,r)=>n+r.given,0)/given:null;
    return {daily,totals,given,received,top5,top20,donors:ranked.filter(r=>r.given>0).length,observed:recorded.length,complete:daily.length>0&&daily.every(d=>d.count>0&&d.count===d.possible)};
}
export function renderRosterAnalytics(body,s){
    const list=store.dataAvailability.clan===false?[]:members(), daily=store.dataAvailability.history===false?[]:store.history?.clanDaily||[], events=store.dataAvailability.history===false?[]:store.history?.events||[], joined=store.dataAvailability.history===false?{}:store.history?.joinedAt||{};
    const stale=store.dataAvailability.clan===false||store.dataAvailability.history===false||!store.status?.lastSuccess||Date.now()-Date.parse(store.status.lastSuccess)>24*3600000;
    const th=group(list,m=>valid(m.townHallLevel)&&m.townHallLevel>0?m.townHallLevel:null).sort((a,b)=>(b[0]??0)-(a[0]??0)), roles=group(list,m=>m.role||'unknown').sort((a,b)=>b[1]-a[1]);
    const leagueFor=m=>m.leagueTier||m.league, leagueKey=m=>leagueFor(m)?.id??leagueFor(m)?.name??'unknown';
    const leagueMap=new Map(list.map(m=>[leagueKey(m),leagueFor(m)])),leagues=group(list,leagueKey).sort((a,b)=>leagueRank(leagueMap.get(b[0]))-leagueRank(leagueMap.get(a[0])));
    const levels=list.map(m=>m.townHallLevel).filter(n=>valid(n)&&n>0);
    s.rosterPeriod??='30';
    const tenure=list.map(m=>({...m,th:m.townHallLevel,since:joined[m.tag]?.date,before:joined[m.tag]?.beforeTracking}));
    const evCols=[{key:'date',label:'Erfasst',value:r=>r.date,render:r=>fmtDate(r.date)},{key:'name',label:'Spieler',value:r=>r.name,render:r=>player({...r,th:r.townHall})},{key:'type',label:'Änderung',value:r=>r.type==='join'?'Beitritt':'Austritt',render:r=>`<span class="badge ${r.type==='join'?'win':'loss'}">${r.type==='join'?'Beitritt':'Austritt'}</span>`},{key:'th',label:'RH',value:r=>r.townHall,num:true}];
    const tnCols=[{key:'name',label:'Spieler',value:r=>r.name,render:player},{key:'role',label:'Rolle',value:r=>roleNames[r.role]||r.role},{key:'since',label:'Dabei seit',value:r=>r.since,render:r=>r.since?(r.before?'Spätestens seit ':'')+fmtDate(r.since):'—'},{key:'days',label:'Tage',num:true,value:r=>r.since?daysBetween(r.since,new Date().toISOString().slice(0,10)):null,render:r=>r.since?(r.before?'≥ ':'')+daysBetween(r.since,new Date().toISOString().slice(0,10)):'—'}];
    const liga=mean(list.map(m=>Number.isInteger(leagueFor(m)?.id)&&leagueFor(m).id>=105000001&&leagueFor(m).id<=105000036?leagueFor(m).id-105000000:null).filter(Number.isFinite));
    body.innerHTML=`<div class="card-head"><div><h2 class="card-title">Entwicklung im Zeitraum</h2><p class="card-sub">Aktueller Kader gegenüber dem ersten erfassten Tagesstand</p></div>${select('rosterPeriod','Zeitraum',[{value:'30',label:'30 Tage'},{value:'90',label:'90 Tage'},{value:'180',label:'180 Tage'},{value:'all',label:'Gesamt'}],s.rosterPeriod,{hideLabel:true})}</div><div class="kpis matrix-kpis" id="rosterTopKpis"></div>
    ${stale?'<p class="note">Datenquellen eingeschränkt oder letzter Abruf nicht aktuell.</p>':''}
    <section class="card"><h2 class="card-title">Kaderbewegung</h2><div class="kpis" id="rosterPeriodKpis"></div><div id="rosterPlots"></div></section>
    <section class="card"><h2 class="card-title">Qualitätsentwicklung</h2><p class="card-sub">Ø Rathaus und Ø Ranglistenstufe · nur bekannte Werte</p><div id="rosterQuality"><p class="note">Laden…</p></div></section>
    ${townHallSummaryHtml({clan:store.clan,href:'#/members',options:[],roster:list,dashboard:true})}
    <section class="card dashboard-roster"><h2 class="card-title">Ligen</h2><p class="card-sub">Nach Rang absteigend</p><div class="th-summary-levels member-league-levels">${leagues.map(([key,n])=>`<div class="th-summary-level">${leagueIconHtml(leagueMap.get(key),'player',42)}<span class="th-summary-label">${key==='unknown'?'Nicht bekannt':esc(leagueName(leagueMap.get(key)?.name||leagueAssets.get(key)?.name))}</span><strong>${n}<span>×</span></strong><div class="overview-meter"><i style="width:${100*n/Math.max(1,list.length)}%"></i></div></div>`).join('')||'<p class="note">Keine Daten</p>'}</div></section>
    <details class="card"><summary class="card-title">Rollen</summary>${bars(roles.map(([role,n])=>[esc(roleNames[role]||role),n]),list.length)}</details><details class="card"><summary class="card-title">Kaderwechsel</summary><p class="card-sub">Beobachtete Änderungen zwischen Tagesständen</p><div id="rosterEvents"></div></details><details class="card"><summary class="card-title">Mitgliedsdauer</summary><p class="card-sub">Initiale Mitglieder: Mindestdauer seit Trackingbeginn</p><div id="rosterTenure"></div></details>`;
    let data,evTable,trendRows=[],request=0;
    const trendPromise=fetchRosterTrends().catch(()=>[]);
    function draw(){const seq=++request;data=rosterHistoryData(daily,events,s.rosterPeriod);const plots=body.querySelector('#rosterPlots');plots.querySelectorAll('canvas').forEach(clearChart);
        body.querySelector('#rosterPeriodKpis').innerHTML=kpi('Beitritte',data.days.length?data.events.filter(e=>e.type==='join').length:'—')+kpi('Austritte',data.days.length?data.events.filter(e=>e.type==='leave').length:'—')+kpi('Netto',data.delta==null?'—':(data.delta>0?'+':'')+data.delta);
        plots.innerHTML=data.days.length?'<div class="chart-box"><canvas id="rosterCount"></canvas></div><h3 class="card-title">Beitritte und Austritte je Woche</h3><div class="chart-box sm"><canvas id="rosterChurn"></canvas></div>':'<p class="note">Noch keine Historie vorhanden.</p>';
        if(data.days.length){const config=lineConfig(data.days,data.counts,{label:'Mitglieder',color:cssVar('--accent-solid'),yMin:0,yMax:50});config.data.datasets[0].spanGaps=false;chart(plots.querySelector('#rosterCount'),config);chart(plots.querySelector('#rosterChurn'),{type:'bar',data:{labels:data.weeks.map(w=>fmtDay(w.week)),datasets:[{label:'Beitritte',data:data.weeks.map(w=>w.join),backgroundColor:cssVar('--chart-good')},{label:'Austritte',data:data.weeks.map(w=>w.leave),backgroundColor:cssVar('--chart-bad')}]},options:{plugins:{legend:{display:true}},scales:{y:{beginAtZero:true,ticks:{precision:0}}}}});}
        const top=body.querySelector('#rosterTopKpis'),quality=body.querySelector('#rosterQuality');
        const tiles=(base=null,retention=null)=>kpi('Auslastung',list.length?list.length+' / 50':'—',data.delta==null?'':signed(data.delta)+' Mitglieder')+kpi('Ø Rathaus',fmt(mean(levels),1),base?'Δ '+change(mean(levels),base.avgTh)+' seit '+fmtDay(base.date):'')+kpi('Ø Ligastufe',fmt(liga,1),base?'Δ '+change(liga,base.avgLeague)+' seit '+fmtDay(base.date):'Nur Rangliste')+kpi('Mitgliederbindung',retention?num(retention.rate*100,0)+'%':'—',retention?retention.retained+' von '+retention.total+' geblieben (beobachtet)':'Vergleich zum Beginn');
        top.innerHTML=tiles();quality.querySelectorAll('canvas').forEach(clearChart);quality.innerHTML='<p class="note">Laden…</p>';
        (async()=>{try{trendRows=await trendPromise;if(!body.isConnected||seq!==request)return;const byDate=new Map(trendRows.map(r=>[r.date,r])),start=data.days.find(d=>byDate.has(d)),base=start?byDate.get(start):null;
            const series=data.days.map(d=>byDate.get(d));quality.innerHTML=series.some(Boolean)?'<div class="grid-2"><div><h3 class="card-title">Ø Rathaus</h3><div class="chart-box sm"><canvas id="qualityTh"></canvas></div></div><div><h3 class="card-title">Ø Ligastufe</h3><div class="chart-box sm"><canvas id="qualityLeague"></canvas></div></div></div>':'<p class="note">Keine historischen Qualitätsdaten.</p>';
            if(series.some(Boolean))for(const [id,key,label] of [['qualityTh','avgTh','Ø Rathaus'],['qualityLeague','avgLeague','Ø Ligastufe']]){const conf=lineConfig(data.days,series.map(r=>r?.[key]??null),{label,color:cssVar('--accent-solid')});conf.data.datasets[0].spanGaps=false;chart(quality.querySelector('#'+id),conf);}
            top.innerHTML=tiles(base);if(start&&start!==data.days.at(-1)&&list.length&&store.dataAvailability.history!==false){const snapshot=await fetchMembersOn(start);if(body.isConnected&&seq===request&&snapshot?.date===start)top.innerHTML=tiles(base,retentionRate(snapshot.members,list,data.events.filter(e=>e.date>start)));}
        }catch{if(body.isConnected&&seq===request)quality.innerHTML='<p class="note">Historischer Vergleich nicht verfügbar.</p>';}})();
        if(evTable)evTable.setRows([...data.events].reverse());else evTable=mountTable(body.querySelector('#rosterEvents'),{columns:evCols,rows:[...data.events].reverse(),caption:'Kaderwechsel',noun:'changes'});
    }
    bindSelect(body,'rosterPeriod',v=>{s.rosterPeriod=v;draw();});draw();
    mountTable(body.querySelector('#rosterTenure'),{columns:tnCols,rows:tenure,sort:{key:'days',dir:'desc'},caption:'Mitgliedsdauer',noun:'members'});
    const sheets=()=>[{name:'Kader',header:['Spieler','Tag','RH','Rolle','Liga','XP','Trophäen'],body:list.map(m=>[m.name,m.tag,m.townHallLevel,roleNames[m.role],leagueFor(m)?.name??'',m.expLevel,m.trophies])},{name:'Rathäuser',header:['RH','Anzahl'],body:th},{name:'Verlauf',header:['Datum','Mitglieder'],body:data.days.map((d,i)=>[d,data.counts[i]])},{name:'Qualität',header:['Datum','Ø Rathaus','Ø Ligastufe','Bekannte RH','Rangliste'],body:trendRows.filter(r=>data.days.includes(r.date)).map(r=>[r.date,r.avgTh,r.avgLeague,r.knownTh,r.ranked])},{name:'Kaderwechsel',...tableData(evCols,data.events)},{name:'Mitgliedsdauer',...tableData(tnCols,tenure)}];
    return {xlsx:()=>exportExcel('Kaderentwicklung',sheets()),pdf:()=>exportPdf('Kaderentwicklung','Aktueller Kader und Verlauf',sheets().map(x=>({...x,title:x.name})),{charts:[...body.querySelectorAll('canvas')]})};
}
export function renderDonationAnalytics(body,s){
    const dates=store.dataAvailability.memberDates===false?[]:store.memberDates||[];
    if(!dates.includes(s.date))s.date=dates[0];
    s.donationPeriod??='30';
    let rows=[],table,request=0,ready=false,periodData=null;
    const columns=[{key:'name',label:'Spieler',sticky:true,value:r=>r.name,render:player},{key:'don',label:'Gespendet',num:true,value:r=>r.given,render:r=>fmt(r.given)},{key:'rec',label:'Erhalten',num:true,value:r=>r.received,render:r=>fmt(r.received)},{key:'share',label:'Anteil',num:true,value:r=>r.share,render:r=>Number.isFinite(r.share)?num(r.share*100,1)+'%':'—'},{key:'days',label:'Messtage',num:true,value:r=>r.days}];
    body.innerHTML=`<div class="card-head"><div><h2 class="card-title">Spendenanalyse</h2><p class="card-sub">Beobachtete Spenden im Zeitraum</p></div><div class="controls">${select('donationPeriod','Zeitraum',[{value:'30',label:'30 Tage'},{value:'60',label:'60 Tage'},{value:'90',label:'90 Tage'}],s.donationPeriod,{hideLabel:true})}${select('donationDate','Stichtag',dates.map(d=>({value:d,label:fmtDate(d)})),s.date,{hideLabel:true})}</div></div><div class="kpis matrix-kpis" id="donationKpis"></div><section class="card"><h2 class="card-title">Spendenentwicklung</h2><p class="card-sub" id="donationCoverage"></p><div id="donationTrend"></div></section><section class="card"><h2 class="card-title">Spendenverteilung</h2><p class="card-sub">Anteil am beobachteten Spendenaufkommen</p><div id="donationConcentration"></div></section><section class="card"><h2 class="card-title">Spendenrangliste</h2><p class="card-sub">Aktuelle und ehemalige Mitglieder mit erfassten Zähleränderungen</p><div id="donationTable"></div></section>`;
    async function draw(){
        const seq=++request,day=s.date,n=Number(s.donationPeriod);ready=false;rows=[];if(table)table.setRows([]);
        const box=body.querySelector('#donationTrend'),concentration=body.querySelector('#donationConcentration');box.querySelectorAll('canvas').forEach(clearChart);box.innerHTML='';concentration.innerHTML='';body.querySelector('#donationKpis').innerHTML='<p class="note">Laden…</p>';body.querySelector('#donationCoverage').textContent='';
        if(!day){body.querySelector('#donationKpis').textContent='Keine Tagesstände verfügbar.';return;}
        try{
            const [snapshot,history]=await Promise.all([fetchMembersOn(day),fetchDonations(addDays(day,-2*n))]);if(!body.isConnected||seq!==request)return;
            if(snapshot?.date!==day||!Array.isArray(snapshot.members))throw Error('Ungültiger Tagesstand');
            const days=Array.from({length:n},(_,i)=>addDays(day,i-n+1)),prev=days.map(d=>addDays(d,-n));
            const current=donationPeriod(history,days),prior=donationPeriod(history,prev);periodData=current;
            const comparable=current.complete&&prior.complete,delta=(a,b)=>comparable&&b>0?signed((a-b)/b*100,1)+'% zum Vorzeitraum':'Kein vollständiger Vergleich';
            const names=new Map([...members(),...snapshot.members].map(m=>[m.tag,m]));for(const e of store.history?.events||[])if(!names.has(e.tag))names.set(e.tag,{name:e.name,townHallLevel:e.townHall});
            rows=[...current.totals].map(([tag,t])=>({tag,name:names.get(tag)?.name||tag,townHallLevel:names.get(tag)?.townHallLevel,...t,share:current.given>0?t.given/current.given:null}));
            body.querySelector('#donationKpis').innerHTML=kpi('Gespendet',fmt(current.given),delta(current.given,prior.given))+kpi('Erhalten',fmt(current.received),delta(current.received,prior.received))+kpi('Beteiligung',rows.length?num(current.donors/rows.length*100,0)+'%':'—',current.donors+' von '+rows.length+' gemessenen Spielern')+kpi('Top-5-Anteil',current.top5==null?'—':num(current.top5*100,0)+'%','Anteil am Spendenaufkommen');
            body.querySelector('#donationCoverage').textContent=current.observed+' / '+n+' Tage mit Messungen · nur aufeinanderfolgende Tagesstände; Teilwerte sind Untergrenzen, kein vollständiger Clanumsatz.';
            if(table)table.setRows(rows);else table=mountTable(body.querySelector('#donationTable'),{columns,rows,sort:{key:'don',dir:'desc'},caption:'Spenden',noun:'members'});
            if(current.top5!=null){const portions=[['Top 5',current.top5,'--accent-solid'],['Platz 6–20',current.top20-current.top5,'--info'],['Übrige',1-current.top20,'--muted']];concentration.innerHTML=`<div class="donation-share-bar">${portions.map(([label,share,color])=>`<i style="width:${100*Math.max(0,share)}%;background:var(${color})" title="${label}: ${num(share*100,1)}%"></i>`).join('')}</div><div class="donation-share-legend">${portions.map(([label,share,color])=>`<div><span class="dot" style="background:var(${color})"></span><span>${label}</span><b>${num(share*100,1)}%</b></div>`).join('')}</div>`;}else concentration.innerHTML='<p class="note">Keine messbaren Spenden.</p>';
            box.innerHTML='<div class="chart-box"><canvas id="donationChart"></canvas></div>';
            const config=lineConfig(days,current.daily.map(d=>d.given),{label:'Gespendet',color:cssVar('--good'),yMin:0});config.data.datasets.push({...lineConfig(days,current.daily.map(d=>d.received),{label:'Erhalten',color:cssVar('--info')}).data.datasets[0],fill:false});config.data.datasets.forEach(d=>d.spanGaps=false);config.options.plugins.legend={display:true};chart(box.querySelector('canvas'),config);ready=true;
        }catch{if(body.isConnected&&seq===request){body.querySelector('#donationKpis').textContent='Spendenanalyse nicht verfügbar.';box.textContent='Spendenverlauf nicht verfügbar.';}}
    }
    bindSelect(body,'donationDate',v=>{s.date=v;draw();});bindSelect(body,'donationPeriod',v=>{s.donationPeriod=v;draw();});draw();
    const sheet=()=>tableData(columns,table?.getSorted()||rows);
    const sheets=()=>[{name:'Spenden',...sheet()},{name:'Verlauf',header:['Datum','Gespendet','Erhalten','Gemessene Spieler'],body:periodData.daily.map(d=>[d.day,d.given,d.received,d.count])}];
    return {xlsx:()=>ready&&exportExcel('Spenden',sheets(),{subtitle:s.date}),pdf:()=>ready&&exportPdf('Spenden',s.date,sheets().map(x=>({...x,title:x.name})),{charts:[...body.querySelectorAll('canvas')]})};
}
