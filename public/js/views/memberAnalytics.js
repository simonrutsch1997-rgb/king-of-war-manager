import {leagueAssets} from '../league-assets.js';
import {store,members,fetchMembersOn,fetchDonations} from '../store.js';
import {esc,num,thImg,fmtDate,fmtDay,roleNames,leagueName} from '../util.js';
import {leagueDisplay} from '../league-display.js';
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
export function renderRosterAnalytics(body,s){
    const list=store.dataAvailability.clan===false?[]:members(), daily=store.dataAvailability.history===false?[]:store.history?.clanDaily||[], events=store.dataAvailability.history===false?[]:store.history?.events||[], joined=store.dataAvailability.history===false?{}:store.history?.joinedAt||{};
    const stale=store.dataAvailability.clan===false||store.dataAvailability.history===false||!store.status?.lastSuccess||Date.now()-Date.parse(store.status.lastSuccess)>24*3600000;
    const th=group(list,m=>valid(m.townHallLevel)&&m.townHallLevel>0?m.townHallLevel:null).sort((a,b)=>(b[0]??0)-(a[0]??0)), roles=group(list,m=>m.role||'unknown').sort((a,b)=>b[1]-a[1]);
    const leagueFor=m=>m.leagueTier||m.league, leagueKey=m=>leagueFor(m)?.id??leagueFor(m)?.name??'unknown';
    const leagueMap=new Map(list.map(m=>[leagueKey(m),leagueFor(m)])),leagues=group(list,leagueKey).sort((a,b)=>leagueRank(leagueMap.get(b[0]))-leagueRank(leagueMap.get(a[0])));
    const levels=list.map(m=>m.townHallLevel).filter(n=>valid(n)&&n>0), newest=list.filter(m=>joined[m.tag]?.beforeTracking===false&&daysBetween(joined[m.tag].date,new Date().toISOString().slice(0,10))>=0&&daysBetween(joined[m.tag].date,new Date().toISOString().slice(0,10))<7).length;
    s.rosterPeriod??='90';
    const tenure=list.map(m=>({...m,th:m.townHallLevel,since:joined[m.tag]?.date,before:joined[m.tag]?.beforeTracking}));
    const evCols=[{key:'date',label:'Erfasst',value:r=>r.date,render:r=>fmtDate(r.date)},{key:'name',label:'Spieler',value:r=>r.name,render:r=>player({...r,th:r.townHall})},{key:'type',label:'Änderung',value:r=>r.type==='join'?'Beitritt':'Austritt',render:r=>`<span class="badge ${r.type==='join'?'win':'loss'}">${r.type==='join'?'Beitritt':'Austritt'}</span>`},{key:'th',label:'RH',value:r=>r.townHall,num:true}];
    const tnCols=[{key:'name',label:'Spieler',value:r=>r.name,render:player},{key:'role',label:'Rolle',value:r=>roleNames[r.role]||r.role},{key:'since',label:'Dabei seit',value:r=>r.since,render:r=>r.since?(r.before?'Spätestens seit ':'')+fmtDate(r.since):'—'},{key:'days',label:'Tage',num:true,value:r=>r.since?daysBetween(r.since,new Date().toISOString().slice(0,10)):null,render:r=>r.since?(r.before?'≥ ':'')+daysBetween(r.since,new Date().toISOString().slice(0,10)):'—'}];
    body.innerHTML=`<div class="kpis matrix-kpis">${kpi('Kader',list.length?list.length+' / 50':'—')}${kpi('Ø Rathaus',fmt(levels.length?levels.reduce((a,b)=>a+b,0)/levels.length:null,1))}${kpi('Neue Spieler', daily.length?newest:'—','Letzte 7 Tage')}${kpi('Freie Plätze',list.length?50-list.length:'—')}</div>
    ${stale?'<p class="note">Datenquellen eingeschränkt oder letzter Abruf nicht aktuell.</p>':''}
    <div class="grid-2"><section class="card"><h2 class="card-title">Rathausstruktur</h2><p class="card-sub">Anteil am aktuellen Kader</p>${bars(th.map(([lv,n])=>[lv?`<span class="member-distribution-label"><img class="th-sm" src="${thImg(lv)}" alt="">RH ${lv}</span>`:'Unbekannt',n]),list.length)}</section><section class="card"><h2 class="card-title">Ligen</h2><p class="card-sub">Aktuelle Spielerligen</p>${bars(leagues.map(([key,n])=>[key==='unknown'?'Nicht bekannt':leagueDisplay(leagueMap.get(key)),n]),list.length)}<h3 class="card-title">Rollen</h3>${bars(roles.map(([role,n])=>[esc(roleNames[role]||role),n]),list.length)}</section></div>
    <section class="card"><div class="card-head"><div><h2 class="card-title">Kaderverlauf</h2><p class="card-sub">Erfasste Tagesstände · fehlende Tage bleiben leer</p></div>${select('rosterPeriod','Zeitraum',[{value:'30',label:'30 Tage'},{value:'90',label:'90 Tage'},{value:'180',label:'180 Tage'},{value:'all',label:'Gesamt'}],s.rosterPeriod,{hideLabel:true})}</div><div class="kpis matrix-kpis" id="rosterPeriodKpis"></div><div id="rosterPlots"></div></section>
    <section class="card"><h2 class="card-title">Kaderwechsel</h2><p class="card-sub">Beobachtete Änderungen zwischen Tagesständen, keine exakten Beitrittszeiten</p><div id="rosterEvents"></div></section><details class="card"><summary class="card-title">Mitgliedsdauer</summary><p class="card-sub">Initiale Mitglieder: Mindestdauer seit Trackingbeginn</p><div id="rosterTenure"></div></details>`;
    let data,evTable;
    function draw(){data=rosterHistoryData(daily,events,s.rosterPeriod);const plots=body.querySelector('#rosterPlots');plots.querySelectorAll('canvas').forEach(clearChart);
        body.querySelector('#rosterPeriodKpis').innerHTML=kpi('Beitritte',data.days.length?data.events.filter(e=>e.type==='join').length:'—')+kpi('Austritte',data.days.length?data.events.filter(e=>e.type==='leave').length:'—')+kpi('Netto',data.delta==null?'—':(data.delta>0?'+':'')+data.delta)+kpi('Erfasste Tage',data.days.length?data.counts.filter(Number.isFinite).length+'/'+data.days.length:'—');
        plots.innerHTML=data.days.length?'<div class="chart-box"><canvas id="rosterCount"></canvas></div><h3 class="card-title">Beitritte und Austritte je Woche</h3><div class="chart-box sm"><canvas id="rosterChurn"></canvas></div>':'<p class="note">Noch keine Historie vorhanden.</p>';
        if(data.days.length){const config=lineConfig(data.days,data.counts,{label:'Mitglieder',color:cssVar('--accent-solid'),yMin:0,yMax:50});config.data.datasets[0].spanGaps=false;chart(plots.querySelector('#rosterCount'),config);chart(plots.querySelector('#rosterChurn'),{type:'bar',data:{labels:data.weeks.map(w=>fmtDay(w.week)),datasets:[{label:'Beitritte',data:data.weeks.map(w=>w.join),backgroundColor:cssVar('--chart-good')},{label:'Austritte',data:data.weeks.map(w=>w.leave),backgroundColor:cssVar('--chart-bad')}]},options:{plugins:{legend:{display:true}},scales:{y:{beginAtZero:true,ticks:{precision:0}}}}});}
        if(evTable)evTable.setRows([...data.events].reverse());else evTable=mountTable(body.querySelector('#rosterEvents'),{columns:evCols,rows:[...data.events].reverse(),caption:'Kaderwechsel',noun:'changes'});
    }
    bindSelect(body,'rosterPeriod',v=>{s.rosterPeriod=v;draw();});draw();
    mountTable(body.querySelector('#rosterTenure'),{columns:tnCols,rows:tenure,sort:{key:'days',dir:'desc'},caption:'Mitgliedsdauer',noun:'members'});
    const sheets=()=>[{name:'Kader',header:['Spieler','Tag','RH','Rolle','Liga','XP','Trophäen'],body:list.map(m=>[m.name,m.tag,m.townHallLevel,roleNames[m.role],leagueFor(m)?.name??'',m.expLevel,m.trophies])},{name:'Rathäuser',header:['RH','Anzahl'],body:th},{name:'Verlauf',header:['Datum','Mitglieder'],body:data.days.map((d,i)=>[d,data.counts[i]])},{name:'Kaderwechsel',...tableData(evCols,data.events)},{name:'Mitgliedsdauer',...tableData(tnCols,tenure)}];
    return {xlsx:()=>exportExcel('Kaderentwicklung',sheets()),pdf:()=>exportPdf('Kaderentwicklung','Aktueller Kader und Verlauf',sheets().map(x=>({...x,title:x.name})),{charts:[...body.querySelectorAll('canvas')]})};
}
export function renderDonationAnalytics(body,s){
    const dates=store.dataAvailability.memberDates===false?[]:store.memberDates||[];
    if(!dates.includes(s.date))s.date=dates[0];
    let rows=[],table,request=0,history=null,ready=false;
    const columns=[{key:'name',label:'Spieler',sticky:true,value:r=>r.name,render:player},{key:'don',label:'Gespendet',num:true,value:r=>valid(r.donations)?r.donations:null,render:r=>fmt(r.donations)},{key:'rec',label:'Erhalten',num:true,value:r=>valid(r.donationsReceived)?r.donationsReceived:null,render:r=>fmt(r.donationsReceived)},{key:'net',label:'Netto',num:true,value:r=>valid(r.donations)&&valid(r.donationsReceived)?r.donations-r.donationsReceived:null},{key:'ratio',label:'Verhältnis',num:true,value:r=>valid(r.donations)&&r.donationsReceived>0?r.donations/r.donationsReceived:null,render:r=>valid(r.donations)&&valid(r.donationsReceived)?r.donationsReceived?num(r.donations/r.donationsReceived,2):r.donations?'∞':'—':'—'}];
    body.innerHTML=`<div class="card-head"><div><h2 class="card-title">Saisonspenden</h2><p class="card-sub">Spielinterne Zähler zum gewählten Tagesstand</p></div>${select('donationDate','Stichtag',dates.map(d=>({value:d,label:fmtDate(d)})),s.date,{hideLabel:true})}</div><div class="kpis matrix-kpis" id="donationKpis"></div><section class="card"><h2 class="card-title">Spendenrangliste</h2><p class="card-sub" id="donationCoverage"></p><div id="donationTable"></div></section><section class="card"><h2 class="card-title">Spendenverlauf</h2><p class="card-sub">Tägliche Änderungen · nur aufeinanderfolgende Messungen · Saisonreset berücksichtigt</p><div id="donationTrend"></div></section>`;
    async function draw(){
        const seq=++request,day=s.date;ready=false;rows=[];if(table)table.setRows([]);
        const box=body.querySelector('#donationTrend');box.querySelectorAll('canvas').forEach(clearChart);box.innerHTML='';body.querySelector('#donationKpis').innerHTML='<p class="note">Laden…</p>';body.querySelector('#donationCoverage').textContent='';
        if(!day){body.querySelector('#donationKpis').textContent='Keine Tagesstände verfügbar.';return;}
        try{
            const data=await fetchMembersOn(day);if(!body.isConnected||seq!==request)return;
            if(data?.date!==day||!Array.isArray(data?.members))throw Error('Ungültiger Tagesstand');
            rows=data.members;const m=donationSnapshot(rows);const top=[...rows].filter(r=>valid(r.donations)&&r.donations>0).sort((a,b)=>b.donations-a.donations)[0];ready=true;
            body.querySelector('#donationKpis').innerHTML=kpi('Gespendet',fmt(m.given))+kpi('Erhalten',fmt(m.received))+kpi('Spender',fmt(m.donors),m.known?num(m.donors/m.known*100,0)+'% der erfassten Spieler':'Keine Daten')+kpi('Top-Spender',top?esc(top.name):'—',top?fmt(top.donations):'');
            body.querySelector('#donationCoverage').textContent=m.known+' / '+rows.length+' Spieler mit bestätigten Zählern · fehlende Werte sind keine Nullen.';
            if(table)table.setRows(rows);else table=mountTable(body.querySelector('#donationTable'),{columns,rows,sort:{key:'don',dir:'desc'},caption:'Spenden',noun:'members'});
            history=await fetchDonations(addDays(day,-30));if(!body.isConnected||seq!==request)return;
            if(!rows.length){box.textContent='Keine Spieler verfügbar.';return;}
            if(!rows.some(r=>r.tag===s.donationPlayer))s.donationPlayer=rows[0].tag;
            box.innerHTML=select('donationPlayer','Spieler',rows.map(r=>({value:r.tag,label:r.name})),s.donationPlayer)+'<div class="chart-box"><canvas id="donationChart"></canvas></div>';
            const plot=()=>{const days=Array.from({length:30},(_,i)=>addDays(day,i-29)),data=donationDailySeries(history,s.donationPlayer,days),config=lineConfig(days,data.map(d=>d?.donated??null),{label:'Gespendet',color:cssVar('--good'),yMin:0});config.data.datasets.push({...lineConfig(days,data.map(d=>d?.received??null),{label:'Erhalten',color:cssVar('--info')}).data.datasets[0],fill:false});config.data.datasets.forEach(d=>d.spanGaps=false);config.options.plugins.legend={display:true};chart(box.querySelector('canvas'),config);};bindSelect(box,'donationPlayer',v=>{s.donationPlayer=v;plot();});plot();
        }catch{if(body.isConnected&&seq===request){if(!ready)body.querySelector('#donationKpis').textContent='Tagesstand nicht verfügbar.';box.textContent='Spendenverlauf nicht verfügbar.';}}
    }
    bindSelect(body,'donationDate',v=>{s.date=v;draw();});draw();
    const sheet=()=>tableData(columns,table?.getSorted()||rows);
    return {xlsx:()=>ready&&exportExcel('Spenden',[{name:'Spenden',...sheet()}],{subtitle:s.date}),pdf:()=>ready&&exportPdf('Spenden',s.date,[sheet()],{charts:[...body.querySelectorAll('canvas')]})};
}
