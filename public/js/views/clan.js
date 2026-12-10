import {leagueDisplay} from '../league-display.js';
import { t as tr } from '../i18n.js';
import { store } from '../store.js';
import { esc, assetUrl, thImg, icons, num, warResult } from '../util.js';
import { chart, lineConfig } from '../charts.js';
import { kpi, seg, bindToggle } from '../ui.js';
import { fetchClanProfile, loadOffense, rushBadge, RUSH_GREEN_MIN, offenseDetails, trackedPerformance, currentScouting } from '../scouting.js';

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
    let alive=true, profiles={}, status='loading', scope='clan', selected=null, generation=0;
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
    const external=new Map();
    const eligible=!!war?.id&&tag!==store.clan?.tag&&war.ours!==false;
    const statsFor=m=>external.get(m)?.stats??perf.get(m);
    const historyLabel=m=>{const e=external.get(m);return e?.stats?(e.stale||e.unavailable?'Archiv · teilweise verfügbar':'Archiv · 90 Tage'):e?.unavailable?'Archiv nicht verfügbar':eligible&&!e&&warRoster.some(x=>x.tag===m)?'Kriegshistorie wird geladen…':'Keine Kriegshistorie';};
    const current=currentScouting(war,tag);
    const [ownSide,enemySide]=war?[side,side===war.clan?war.opponent:war.clan]:[null,null];
    if(warRoster.length) scope='war'; else if(cwlRoster.length)scope='cwl';
    const rowsNow=()=>scope==='war'?warRoster:scope==='cwl'?cwlRoster:liveRoster;
    const back=context==='overview'?'#/':war?'#/wars/'+encodeURIComponent(war.id):season?'#/cwl/'+encodeURIComponent(season.season):'#/wars';
    root.innerHTML=`<a class="back-link" href="${back}">${icons.back}${context==='overview'?tr('Overview'):war?tr('War details'):season?'CWL':'CW'}</a>
        <div class="page-head"><div class="row"><img id="scoutBadge" class="th-img" alt=""><div><h1 class="page-title" id="scoutName">${esc(clan.name)}</h1><p class="page-sub" id="scoutSubtitle">${esc(tag)}</p></div></div></div>
        <div class="stack">
            <div id="scoutKpis" class="kpis"></div>
            <div id="scoutWar"></div>
            <section class="card"><div class="card-head"><div><h2 class="card-title">${tr('Roster')}</h2><p class="card-sub">${tr('Live offense levels; historical war lineups are shown separately.')}</p><p class="card-sub">${eligible?'Spielerleistung: letzte 90 Tage (CW und CWL, clanübergreifend); lokale Daten als Rückfall.':season?tr('Player statistics: selected CWL season {0}',esc(season.season)):tr('Player statistics: all recorded CW and CWL')}</p></div></div>
                ${seg('scoutScope',tr('Roster'),[{value:'clan',label:tr('Clan members')},...(warRoster.length?[{value:'war',label:tr('War lineup')}]:[]),...(cwlRoster.length?[{value:'cwl',label:tr(registered?.members?.length?'CWL registered roster':'Observed CWL roster')}]:[])],scope,{submenu:true})}
                <div id="scoutDistribution" class="scout-ths"></div><p id="scoutProgress" class="note" aria-live="polite"></p><div id="scoutDetails"></div><div id="scoutTable" class="scout-roster-cards"></div>
                <p class="note">${'Bestätigte Angriffe auch aus unvollständigen Kriegsdaten. Teilnahme und verpasste Angriffe nur bei vollständiger Angriffserfassung.'}</p>
            </section>
            <section class="card"><div class="card-head"><div><h2 class="card-title">${tr('Recent CW results')}</h2><p class="card-sub" id="scoutLogNote"></p></div></div><div id="scoutResults"></div></section>
        </div>`;
    const el=id=>root.querySelector('#'+id);
    function draw(){
        const rows=rowsNow(), recent=clan.recent;
        const known=[...current.values()];
        el('scoutWar').innerHTML=war?`<section class="card"><h2 class="card-title">Kriegsaufklärung · ${war.kind==='cwl'?'CWL':'CW'}</h2><p class="card-sub">Ausgewählter Krieg · Gegner gegen eigenen Clan</p><div class="kpis">${kpi('Sterne',ownSide?.stars??'—', 'Eigener Clan: '+(enemySide?.stars??'—'))}${kpi('Zerstörung',Number.isFinite(ownSide?.destructionPercentage)?num(ownSide.destructionPercentage,1)+'%':'—')}${kpi(war.state==='warEnded'?'Verpasste Angriffe':'Offene Angriffe',known.length&&known.every(x=>x.remaining!==null)?known.reduce((n,x)=>n+x.remaining,0):'—')}${kpi('Ø Rathaus',avgTh(warRoster),'Eigener Clan: '+avgTh((enemySide?.members||[]).map(normalize)))}</div></section>`:'';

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
        const tableRows=rows.map(m=>({...m,stats:statsFor(m.tag)})).sort((a,b)=>scope==='war'?(a.mapPosition??999)-(b.mapPosition??999):b.townHallLevel-a.townHallLevel);
        el('scoutTable').innerHTML=tableRows.map(r=>{
            const s=r.stats, c=scope==='war'?current.get(r.tag):null;
            return `<button type="button" class="scout-roster-card" data-player="${esc(r.tag)}" aria-pressed="${selected===r.tag}">
                <div class="scout-card-top"><img class="th-img" src="${thImg(r.townHallLevel)}" alt=""><div><strong>${scope==='war'&&r.mapPosition?'#'+r.mapPosition+' · ':''}${esc(r.name)}</strong><small>TH${r.townHallLevel} · ${s?s.wars+' Kriege'+(external.get(r.tag)?.stats?' · '+historyLabel(r.tag):' · lokal'):historyLabel(r.tag)}</small></div>${rushBadge(profiles[r.tag])}</div>
                <div class="scout-card-metrics"><span><small>Ø Sterne</small><b>${s?.used?num(s.stars/s.used,2):'—'}</b></span><span><small>3-Sterne</small><b>${percent(s?.used?s.triples/s.used:null)}</b></span><span><small>Teilnahme</small><b>${s?.available?percent(s.knownUsed/s.available):'—'}</b></span></div>
                ${c?`<div class="scout-card-live"><span>${c.used} Angriffe genutzt</span><span>${c.remaining===null?'Daten unvollständig':c.remaining+' '+(war.state==='warEnded'?'verpasst':'offen')}</span></div>`:''}
            </button>`;
        }).join('')||'<p class="note">Keine Aufstellung verfügbar.</p>';
        if(selected){
            const m=rows.find(m=>m.tag===selected);
            if(!m){selected=null;el('scoutDetails').innerHTML='';}
            else {
                const s=statsFor(m.tag);
                el('scoutDetails').innerHTML=`<section class="scout-player-detail"><div class="card-head"><h3 class="card-title">${esc(m.name)} · TH${profiles[m.tag]?.th??m.townHallLevel}</h3><button class="btn" type="button" id="scoutClose">${tr('Close')}</button></div>
                    ${profiles[m.tag]?.th&&profiles[m.tag].th!==m.townHallLevel?'<p class="note">'+tr('Current TH differs from the recorded lineup.')+'</p>':''}
                    ${s?`<div class="row-wrap">${Object.entries(s.matchups).map(([k,v])=>`<span class="badge">${tr(k==='higher'?'Higher TH':k==='same'?'Same TH':'Lower TH')}: ${v.n?num(v.stars/v.n,2)+' ★ ('+v.n+')':'—'}</span>`).join('')}</div>`:''}
                    ${scope==='war'&&current.has(m.tag)?`<div class="scout-current-detail"><h4>Angriffe im ausgewählten Krieg</h4>${current.get(m.tag).attacks.map(a=>`<div class="scout-attack"><span>${esc(a.target?.name||a.defenderTag||'—')} · TH${a.target?.townhallLevel??'—'}</span><b>${a.stars} ★ · ${num(a.destructionPercentage,1)}%</b></div>`).join('')||'<p class="note">Keine Angriffe erfasst.</p>'}<p class="note">Beste gegnerische Attacke auf diese Basis: ${current.get(m.tag).defense?current.get(m.tag).defense.stars+' ★ · '+num(current.get(m.tag).defense.destructionPercentage,1)+'%':'—'}</p></div>`:''}
                    ${s?`<div class="kpis">${kpi('Ø Zerstörung',s.used?num(s.destruction/s.used,1)+'%':'—')}${kpi('Angriffe',s.used+(s.available?' · '+s.knownUsed+'/'+s.available+' bestätigt':''))}${kpi('Dreisterne',s.triples)}${kpi('Verpasst',s.available?s.available-s.knownUsed:'—')}</div>`:''}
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
    if(eligible)void (async()=>{
        for(let i=0;i<warRoster.length;i+=2){
            if(!alive)break;
            const batch=warRoster.slice(i,i+2).map(m=>m.tag);
            try{
                const res=await fetch('api/scouting/opponent-performance?'+new URLSearchParams({war:war.id,tags:batch.join(',')}),{cache:'no-store'});
                if(!res.ok)throw Error('Archive '+res.status);
                const results=await res.json();
                if(!alive)break;
                const evidence=[];
                for(const tag of batch){
                    const result=results[tag]||{unavailable:true};
                    external.set(tag,result);
                    if(Array.isArray(result.evidence))evidence.push(...result.evidence.filter(w=>w.tag===tag));
                }
                if(evidence.length){
                    const key=w=>[w.tag,w.date,w.clan,w.enemy,w.kind].join('|');
                    store.archiveWars=[...new Map([...(store.archiveWars||[]),...evidence].map(w=>[key(w),w])).values()];
                }
            }catch{for(const tag of batch)external.set(tag,{unavailable:true});}
            if(alive)draw();
        }
    })();
    fetchClanProfile(tag).then(p=>{if(!alive)return;clan=p;liveRoster=(p.memberList||[]).map(normalize);status='ok';draw();if(scope==='clan')fetchRows();}).catch(()=>{if(alive){status='error';draw();}});
    return ()=>{alive=false;};
}
