import {leagueDisplay} from '../league-display.js';
import { t as tr } from '../i18n.js';
import { store } from '../store.js';
import { esc, assetUrl, thImg, icons, num, warResult } from '../util.js';
import { chart, lineConfig } from '../charts.js';
import { kpi, seg, bindToggle, mountTable } from '../ui.js';
import { fetchClanProfile, loadOffense, rushBadge, RUSH_GREEN_MIN, offenseDetails, trackedPerformance } from '../scouting.js';

const percent=n=>Number.isFinite(n)?num(n*100,1)+'%':'—';
const normalize=m=>({...m,townHallLevel:m.townHallLevel??m.townhallLevel});
const avgTh=rows=>{
    const known=rows.filter(m=>Number.isFinite(m.townHallLevel));
    return known.length?num(known.reduce((s,m)=>s+m.townHallLevel,0)/known.length,1):'—';
};
const distribution=rows=>{
    const counts={};for(const m of rows)if(m.townHallLevel)counts[m.townHallLevel]=(counts[m.townHallLevel]||0)+1;
    return Object.entries(counts).reverse().map(([th,n])=>`<div class="scout-distribution"><img class="th-sm" src="${thImg(+th)}" alt="TH${th}"><b>TH${th}</b><div class="atk-bar"><span style="width:${100*n/rows.length}%;background:var(--accent-solid)"></span></div><b>${n}</b></div>`).join('')||'<p class="note">'+tr('No data')+'</p>';
};
export function render(root,{tag,context}){
    let alive=true, profiles={}, status='loading', scope='clan', selected=null, generation=0, table;
    const allWars=[...store.wars,...store.cwl.flatMap(s=>s.wars||[])];
    const war=allWars.find(w=>w.id===context&&(w.clan?.tag===tag||w.opponent?.tag===tag));
    const season=store.cwl.find(s=>s.season===(war?.season||context));
    const side=war&&(war.clan?.tag===tag?war.clan:war.opponent);
    const registered=season?.group?.clans?.find(c=>c.tag===tag);
    const fallback=side||registered||allWars.flatMap(w=>[w.clan,w.opponent]).find(c=>c?.tag===tag)||{tag,name:tag};
    let clan={...fallback,memberList:[]}, liveRoster=[], loaded=new Set(), resultKey=null;
    const warRoster=(side?.members||[]).map(normalize);
    const observedCwl=season ? [...new Map((season.wars||[]).slice().sort((a,b)=>(a.round||0)-(b.round||0)).flatMap(w=>{
        const s=w.clan?.tag===tag?w.clan:w.opponent?.tag===tag?w.opponent:null;
        return (s?.members||[]).map(m=>[m.tag,normalize(m)]);
    })).values()] : [];
    const cwlRoster=(registered?.members?.length?registered.members:observedCwl).map(normalize);
    const perf=trackedPerformance(allWars,tag,season?.season||null);
    if(warRoster.length) scope='war'; else if(cwlRoster.length)scope='cwl';
    const rowsNow=()=>scope==='war'?warRoster:scope==='cwl'?cwlRoster:liveRoster;
    const back=context==='overview'?'#/':war?'#/wars/'+encodeURIComponent(war.id):season?'#/cwl/'+encodeURIComponent(season.season):'#/wars';
    root.innerHTML=`<a class="back-link" href="${back}">${icons.back}${context==='overview'?tr('Overview'):war?tr('War details'):season?'CWL':'CW'}</a>
        <div class="page-head"><div class="row"><img id="scoutBadge" class="th-img" alt=""><div><h1 class="page-title" id="scoutName">${esc(clan.name)}</h1><p class="page-sub" id="scoutSubtitle">${esc(tag)}</p></div></div></div>
        <div class="stack">
            <div id="scoutKpis" class="kpis"></div>
            <section class="card"><div class="card-head"><div><h2 class="card-title">${tr('Recent CW results')}</h2><p class="card-sub" id="scoutLogNote"></p></div></div><div id="scoutResults"></div></section>
            <section class="card"><div class="card-head"><div><h2 class="card-title">${tr('Roster')}</h2><p class="card-sub">${tr('Live offense levels; historical war lineups are shown separately.')}</p><p class="card-sub">${season?tr('Player statistics: selected CWL season {0}',esc(season.season)):tr('Player statistics: all recorded CW and CWL')}</p></div></div>
                ${seg('scoutScope',tr('Roster'),[{value:'clan',label:tr('Clan members')},...(warRoster.length?[{value:'war',label:tr('War lineup')}]:[]),...(cwlRoster.length?[{value:'cwl',label:tr(registered?.members?.length?'CWL registered roster':'Observed CWL roster')}]:[])],scope,{submenu:true})}
                <div id="scoutDistribution" class="scout-ths"></div><p id="scoutProgress" class="note" aria-live="polite"></p><div id="scoutTable"></div><div id="scoutDetails"></div>
                <p class="note">${tr('Player stats use only complete recorded wars. A missing history is not a missed attack.')}</p>
            </section>
        </div>`;
    const el=id=>root.querySelector('#'+id);
    const columns=[
        {key:'name',label:tr('Player'),sticky:true,value:r=>r.name,render:r=>`<button class="scout-player" type="button" data-player="${esc(r.tag)}"><img class="th-sm" src="${thImg(r.townHallLevel)}" alt="">${esc(r.name)}</button>`},
        {key:'th',label:'TH',num:true,value:r=>r.townHallLevel},
        {key:'offense',label:tr('Offense'),num:true,value:r=>profiles[r.tag]?.score,render:r=>rushBadge(profiles[r.tag])+(profiles[r.tag]?.th&&profiles[r.tag].th!==r.townHallLevel?'<p class="note">TH'+profiles[r.tag].th+' · '+tr('Current')+'</p>':'')},
        {key:'stars',label:tr('Avg stars'),num:true,value:r=>r.stats?.used?r.stats.stars/r.stats.used:null,render:r=>r.stats?.used?num(r.stats.stars/r.stats.used,2):'—'},
        {key:'triple',label:tr('Three-star rate'),num:true,value:r=>r.stats?.used?r.stats.triples/r.stats.used:null,render:r=>percent(r.stats?.used?r.stats.triples/r.stats.used:null)},
        {key:'dest',label:tr('Avg destruction'),num:true,value:r=>r.stats?.used?r.stats.destruction/r.stats.used:null,render:r=>r.stats?.used?num(r.stats.destruction/r.stats.used,1)+'%':'—'},
        {key:'usage',label:tr('Attack usage'),num:true,value:r=>r.stats?.available?r.stats.used/r.stats.available:null,render:r=>r.stats?.available?percent(r.stats.used/r.stats.available):'—'},
        {key:'n',label:tr('Attacks'),num:true,value:r=>r.stats?.used,render:r=>r.stats?`${r.stats.used}/${r.stats.available}`:'—'}
    ];
    function draw(){
        const rows=rowsNow(), recent=clan.recent;
        el('scoutName').textContent=clan.name||tag;
        el('scoutBadge').src=assetUrl(clan.badgeUrls?.small);
        el('scoutSubtitle').textContent=tag+' · '+tr('Level {0}',clan.clanLevel??'—')+(clan.memberList?.length?' · '+tr('{0} members',clan.memberList.length):'')+(clan.rosterIsSample?' · '+tr('Demo roster'):'');
        const rated=rows.filter(m=>profiles[m.tag]?.score!=null);
        const rushed=rated.filter(m=>profiles[m.tag].score<RUSH_GREEN_MIN).length;
        el('scoutKpis').innerHTML=[
             ...(clan.warLeague?[kpi(tr('War league'),leagueDisplay(clan.warLeague,'cwl',32))]:[]),
            ...(clan.capitalLeague?[kpi(tr('Capital league'),leagueDisplay(clan.capitalLeague,'capital',32))]:[]),
            kpi(tr('Win rate'),percent(recent?.wars?recent.wins/recent.wars:null),recent?tr('{0} wars',recent.wars):tr('No data')),
            kpi(tr('Attack usage'),percent(recent?.attackUsage),recent?.attackUsageWars!=null?tr('{0} wars',recent.attackUsageWars):''),
            kpi(tr('Avg destruction'),percent(recent?.destruction)),
            kpi(tr('Win streak'),Number.isFinite(clan.warWinStreak)?clan.warWinStreak:'—'),
            kpi(tr('Avg Town Hall'),avgTh(rows),tr('{0} members',rows.length)),
            kpi(tr('Rush indicators'),rated.length?`${rushed}/${rated.length}`:'—',tr('{0} of {1} evaluated',rated.length,rows.length))
        ].join('');
        const trackedResults=allWars.filter(w=>w.kind==='regular'&&w.state==='warEnded'&&w.endTime&&(w.clan?.tag===tag||w.opponent?.tag===tag)).sort((a,b)=>b.endTime.localeCompare(a.endTime)).map(w=>{
            const result=warResult(w);
            return result==='draw'?'tie':(result==='win')===(w.clan.tag===tag)?'win':'lose';
        });
        const publicResults=(clan.results||[]).filter(r=>['win','lose','tie'].includes(r));
        const latest=(publicResults.length?publicResults:trackedResults).slice(0,10).reverse();
        const key=latest.join(',');
        el('scoutLogNote').textContent=latest.length?tr('Last {0} available CW',latest.length)+' · '+tr('Oldest to newest'):tr('No public CW log available.');
        if(key!==resultKey){
            resultKey=key;
            el('scoutResults').innerHTML=latest.length?`<div class="chart-box sm"><canvas id="scoutResultChart" aria-label="${tr('Recent CW results')}"></canvas></div>`:`<p class="note">${tr('No data')}</p>`;
            if(latest.length){
                const labels=latest.map((_,i)=>String(i+1));
                const values=latest.map(r=>r==='win'?1:r==='lose'?-1:0);
                const label=v=>v===1?tr('Win'):v===-1?tr('Loss'):tr('Draw');
                const config=lineConfig(labels,values,{label:tr('Result'),yMin:-1,yMax:1,yFormat:label});
                config.data.datasets[0].fill=false;
                config.data.datasets[0].tension=0;
                config.options.scales.y.ticks.stepSize=1;
                config.options.scales.x.ticks.maxTicksLimit=10;
                config.options.plugins.tooltip.callbacks.label=ctx=>label(ctx.raw);
                chart(el('scoutResultChart'),config);
            }
        }
        el('scoutDistribution').innerHTML=distribution(rows);
        el('scoutProgress').textContent=(status==='error'?tr('Live clan profile unavailable. Recorded lineups are still available.')+' ':clan.stale?tr('Outdated')+' · ':'')+(rows.length?tr('{0} of {1} profiles loaded',rows.filter(m=>loaded.has(m.tag)).length,rows.length):status==='loading'?tr('Loading…'):tr('No roster available.'));
        const tableRows=rows.map(m=>({...m,stats:perf.get(m.tag)}));
        if(!table)table=mountTable(el('scoutTable'),{columns,rows:tableRows,sort:{key:'th',dir:'desc'},caption:tr('Roster'),limit:15});
        else table.setRows(tableRows);
        if(selected){
            const m=rows.find(m=>m.tag===selected);
            if(!m){selected=null;el('scoutDetails').innerHTML='';}
            else {
                const s=perf.get(m.tag);
                el('scoutDetails').innerHTML=`<section class="scout-player-detail"><div class="card-head"><h3 class="card-title">${esc(m.name)} · TH${profiles[m.tag]?.th??m.townHallLevel}</h3><button class="btn" type="button" id="scoutClose">${tr('Close')}</button></div>
                    ${profiles[m.tag]?.th&&profiles[m.tag].th!==m.townHallLevel?'<p class="note">'+tr('Current TH differs from the recorded lineup.')+'</p>':''}
                    ${s?`<div class="row-wrap">${Object.entries(s.matchups).map(([k,v])=>`<span class="badge">${tr(k==='higher'?'Higher TH':k==='same'?'Same TH':'Lower TH')}: ${v.n?num(v.stars/v.n,2)+' ★ ('+v.n+')':'—'}</span>`).join('')}</div>`:''}
                    ${offenseDetails(profiles[m.tag])}<p><a class="player-link" href="#/members/${encodeURIComponent(m.tag.slice(1))}">${tr("Full player profile")}</a></p></section>`;
            }
        }
    }
    function fetchRows(){
        const request=++generation;
        const remaining=rowsNow().filter(m=>!loaded.has(m.tag));
        loadOffense(remaining,data=>{Object.assign(profiles,data);Object.keys(data).forEach(t=>loaded.add(t));draw();},()=>alive&&request===generation);
    }
    bindToggle(root,'scoutScope',v=>{scope=v;selected=null;el('scoutDetails').innerHTML='';draw();fetchRows();});
    el('scoutTable').addEventListener('click',e=>{const btn=e.target.closest('[data-player]');if(!btn)return;selected=btn.dataset.player;draw();el('scoutDetails').scrollIntoView({block:'nearest'});});
    el('scoutDetails').addEventListener('click',e=>{if(e.target.closest('#scoutClose')){selected=null;el('scoutDetails').innerHTML='';}});
    draw();fetchRows();
    fetchClanProfile(tag).then(p=>{if(!alive)return;clan=p;liveRoster=(p.memberList||[]).map(normalize);status='ok';draw();if(scope==='clan')fetchRows();}).catch(()=>{if(alive){status='error';draw();}});
    return ()=>{alive=false;};
}
