import {leagueDisplay} from '../league-display.js';
import { t as tr } from '../i18n.js';
import { store } from '../store.js';
import { esc, assetUrl, thImg, icons, num, warResult, parseCoc } from '../util.js';
import {openLiveOpponent,rememberOpponentPerformance,cachedOpponentPerformance} from './liveOpponent.js';
import {memberOdds,predictWar} from '../predict.js';
import {targetDifficulty} from './warPlanCard.js';
import {warAttackSlots} from '../combat-statistics.js';
import { kpi, seg, bindToggle, select, bindSelect } from '../ui.js';
import { fetchClanProfile, loadOffense, rushBadge, RUSH_GREEN_MIN, offenseDetails, trackedPerformance, currentScouting } from '../scouting.js';

const percent=n=>Number.isFinite(n)&&n>=0&&n<=1?num(n*100,1)+'%':'—';
export const destructionPercent=n=>Number.isFinite(n)&&n>=0&&n<=100?num(n,1)+'%':'—';
const normalize=m=>({...m,townHallLevel:m.townHallLevel??m.townhallLevel});
const avgTh=rows=>{
    const known=rows.filter(m=>Number.isFinite(m.townHallLevel));
    return known.length?num(known.reduce((s,m)=>s+m.townHallLevel,0)/known.length,1):'—';
};
const distribution=rows=>{
    const counts={};for(const m of rows)if(m.townHallLevel)counts[m.townHallLevel]=(counts[m.townHallLevel]||0)+1;
    return Object.entries(counts).reverse().map(([th,n])=>`<div class="scout-distribution"><img class="th-sm" src="${thImg(+th)}" alt="TH${th}"><b>TH${th}</b><div class="atk-bar"><span style="width:${100*n/rows.length}%;background:var(--accent-solid)"></span></div><b>${n}</b></div>`).join('')||'<p class="note">'+tr('No data')+'</p>';
};
export function render(root,{tag,context,openProfile=openLiveOpponent}){
    let alive=true, profiles={}, status='loading', scope='clan', sort='position', selected=null, generation=0;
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
    const external=new Map(warRoster.flatMap(m=>{const r=cachedOpponentPerformance(m.tag);return r?[[m.tag,r]]:[]}));
    const eligible=!!war?.id&&tag!==store.clan?.tag&&war.ours!==false;
    const statsFor=m=>external.get(m)?.stats??perf.get(m);
    const historyLabel=m=>{const e=external.get(m);return e?.stats?(e.stale||e.unavailable?'Archiv · teilweise verfügbar':'Archiv · 90 Tage'):e?.unavailable?'Archiv nicht verfügbar':eligible&&!e&&warRoster.some(x=>x.tag===m)?'Kriegshistorie wird geladen…':'Keine Kriegshistorie';};
    const current=currentScouting(war,tag);
    let odds=null,forecast=null;try{if(war&&war.ours!==false){odds=memberOdds(war);if(war.startTime&&war.endTime)forecast=predictWar(war,store.wars,{sims:war.teamSize>30?1200:2000});}}catch{}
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
                <div id="scoutDistribution" class="scout-ths"></div><div class="controls">${select('scoutSort','Sortierung',[{value:'position',label:'Kartenposition / Rathaus'},{value:'stars',label:'Ø Sterne'},{value:'triples',label:'Dreisternequote'},{value:'usage',label:'Angriffsquote'},{value:'offense',label:'Offensiver Ausbaugrad'}],sort)}</div><p id="scoutProgress" class="note" aria-live="polite"></p><div id="scoutDetails"></div><div id="scoutTable" class="scout-roster-cards"></div>
                <p class="note">${'Bestätigte Angriffe auch aus unvollständigen Kriegsdaten. Teilnahme und verpasste Angriffe nur bei vollständiger Angriffserfassung.'}</p>
            </section>
            <section class="card"><div class="card-head"><div><h2 class="card-title">${tr('Recent CW results')}</h2><p class="card-sub" id="scoutLogNote"></p></div></div><div id="scoutResults"></div></section>
        </div>`;
    const el=id=>root.querySelector('#'+id);
    function draw(){
        const rows=rowsNow(), recent=clan.recent;
        const known=[...current.values()];
        const comparisonRow=(label,a,b)=>`<tr><th scope="row">${label}</th><td>${a}</td><td>${b}</td></tr>`;
        const compareSide=s=>{const slots=warAttackSlots(war,s,{preparation:war.state==='preparation'});return {remaining:slots.remaining,roster:(s.members||[]).map(normalize)};};
        const compareHistory=s=>{
            const cutoff=Date.now()-90*86400000;
            const filtered=allWars.filter(w=>w.state==='warEnded'&&w.kind===war.kind&&w.id!==war.id&&(!war.season||w.season===war.season)&&+parseCoc(w.endTime)>=cutoff);
            const stats=[...trackedPerformance(filtered,s.tag).values()];
            const used=stats.reduce((n,x)=>n+x.used,0), available=stats.reduce((n,x)=>n+x.available,0);
            return {used,avg:used?stats.reduce((n,x)=>n+x.stars,0)/used:null,p3:used?stats.reduce((n,x)=>n+x.triples,0)/used:null,usage:available?stats.reduce((n,x)=>n+x.knownUsed,0)/available:null};
        };
        el('scoutWar').innerHTML=war?(()=>{
            const us=compareSide(enemySide),them=compareSide(ownSide),a=compareHistory(enemySide),b=compareHistory(ownSide);
            const offense=roster=>{const values=roster.map(m=>[...(store.matchupProfiles||[])].filter(p=>p.tag===m.tag&&p.th===m.townHallLevel&&Number.isFinite(p.score)&&Date.parse(p.at)<=Date.now()).sort((a,b)=>Date.parse(b.at)-Date.parse(a.at))[0]?.score).filter(Number.isFinite);return values.length?num(values.reduce((n,x)=>n+x,0)/values.length,1)+'% · '+values.length+'/'+roster.length:'—';};
            const ownIsClan=enemySide.tag===war.clan.tag;
            return `<section class="card"><h2 class="card-title">Kriegsaufklärung · ${war.kind==='cwl'?'CWL':'CW'}</h2><p class="card-sub">Direkter Vergleich der beiden Kriegskader</p>
            <div class="table-wrap"><table class="table scout-compare"><thead><tr><th>Kennzahl</th><th>${esc(enemySide.name)}</th><th>${esc(ownSide.name)}</th></tr></thead><tbody>
            ${comparisonRow('Kriegsaufstellung',us.roster.length,them.roster.length)}
            ${comparisonRow('Ø Rathaus',avgTh(us.roster),avgTh(them.roster))}
            ${comparisonRow('Ø offensiver Ausbaugrad',offense(us.roster),offense(them.roster))}
            ${forecast?comparisonRow('Erwartete Sterne',num((ownIsClan?forecast.us:forecast.them).mean,1),num((ownIsClan?forecast.them:forecast.us).mean,1)):''}
            ${comparisonRow('Sterne',enemySide.stars??'—',ownSide.stars??'—')}
            ${comparisonRow('Zerstörung',destructionPercent(enemySide.destructionPercentage),destructionPercent(ownSide.destructionPercentage))}
            ${comparisonRow(war.state==='warEnded'?'Verpasste Angriffe':'Offene Angriffe',us.remaining??'—',them.remaining??'—')}
            ${comparisonRow('Historische Angriffe',a.used||'—',b.used||'—')}
            ${comparisonRow('Ø Sterne',a.avg==null?'—':num(a.avg,2),b.avg==null?'—':num(b.avg,2))}
            ${comparisonRow('Dreisternequote',percent(a.p3),percent(b.p3))}
            ${comparisonRow('Historische Angriffsquote',percent(a.usage),percent(b.usage))}
            </tbody></table></div><p class="note">Lokale abgeschlossene ${war.kind==='cwl'?'CWL':'CW'} der letzten 90 Tage${war.season?' · gewählte Saison':''}; unterschiedliche Datenabdeckung bleibt sichtbar.</p>
            <div class="scout-compare-distributions"><div><h3 class="card-title">${esc(enemySide.name)}</h3>${distribution(us.roster)}</div><div><h3 class="card-title">${esc(ownSide.name)}</h3>${distribution(them.roster)}</div></div></section>`;
        })():'';


        el('scoutName').textContent=clan.name||tag;
        el('scoutBadge').src=assetUrl(clan.badgeUrls?.small);
        el('scoutSubtitle').textContent=tag+' · '+tr('Level {0}',clan.clanLevel??'—')+(clan.memberList?.length?' · '+tr('{0} members',clan.memberList.length):'')+(clan.rosterIsSample?' · '+tr('Demo roster'):'');
        const rated=rows.filter(m=>Number.isFinite(profiles[m.tag]?.score)&&profiles[m.tag].th===m.townHallLevel);
        const rushed=rated.filter(m=>profiles[m.tag].score<RUSH_GREEN_MIN).length;
        el('scoutKpis').innerHTML=[
             ...(clan.warLeague?[kpi(tr('War league'),leagueDisplay(clan.warLeague,'cwl',32))]:[]),
            ...(clan.capitalLeague?[kpi(tr('Capital league'),leagueDisplay(clan.capitalLeague,'capital',32))]:[]),
            kpi(tr('Win rate'),percent(recent?.wars?recent.wins/recent.wars:null),recent?tr('{0} wars',recent.wars)+(recent.from&&recent.to?' · '+recent.from.slice(0,8)+'–'+recent.to.slice(0,8):' · öffentliches CW-Log'):tr('No data')),
            kpi(tr('Attack usage'),recent?.attackUsageWars==null?'—':percent(recent?.attackUsage),recent?.attackUsageWars!=null?tr('{0} wars',recent.attackUsageWars):'Abdeckung nicht dokumentiert'),
            kpi(tr('Avg destruction'),destructionPercent(recent?.destruction),recent?.destructionWars!=null?tr('{0} wars',recent.destructionWars):'Öffentliches CW-Log'),
            kpi('Ø offensiver Ausbaugrad',rated.length?num(rated.reduce((n,m)=>n+profiles[m.tag].score,0)/rated.length,1)+'%':'—',tr('{0} of {1} evaluated',rated.length,rows.length)),
            kpi(tr('Avg Town Hall'),avgTh(rows),tr('{0} members',rows.length)),
            kpi('Rush-Verdacht',rated.length?`${rushed}/${rated.length}`:'—',tr('{0} of {1} evaluated',rated.length,rows.length))
        ].join('');
        const trackedResults=allWars.filter(w=>w.kind==='regular'&&w.state==='warEnded'&&w.endTime&&(w.clan?.tag===tag||w.opponent?.tag===tag)).sort((a,b)=>b.endTime.localeCompare(a.endTime)).map(w=>{
            const result=warResult(w);
            return result==='draw'?'tie':(result==='win')===(w.clan.tag===tag)?'win':'lose';
        });
        const publicResults=(clan.results||[]).filter(r=>['win','lose','tie'].includes(r));
        const latest=(publicResults.length?publicResults:trackedResults).slice(0,10).reverse();
        const key=latest.join(',');
        el('scoutLogNote').textContent=latest.length?tr('Last {0} available CW',latest.length)+' · '+tr('Oldest to newest')+(publicResults.length?' · öffentliches CW-Log':' · lokal erfasst'):tr('No public CW log available.');
        if(key!==resultKey){
            resultKey=key;
            el('scoutResults').innerHTML=latest.length?`<div class="scout-result-strip">${latest.map((r,i)=>`<span class="badge ${r==='win'?'win':r==='lose'?'loss':'prep'}" title="Krieg ${i+1}: ${r==='win'?'Sieg':r==='lose'?'Niederlage':'Unentschieden'}">${r==='win'?'S':r==='lose'?'N':'U'}</span>`).join('')}</div><p class="note">S = Sieg · N = Niederlage · U = Unentschieden</p>`:'<p class="note">'+tr('No data')+'</p>';
        }
        el('scoutDistribution').innerHTML=distribution(rows);
        el('scoutProgress').textContent=(status==='error'?tr('Live clan profile unavailable. Recorded lineups are still available.')+' ':clan.stale?tr('Outdated')+' · ':'')+(rows.length?tr('{0} of {1} profiles loaded',rows.filter(m=>loaded.has(m.tag)).length,rows.length):status==='loading'?tr('Loading…'):tr('No roster available.'));
        const sortValue=m=>sort==='stars'?m.stats?.avgStars:sort==='triples'?m.stats?.tripleRate:sort==='usage'?m.stats?.participation:sort==='offense'?profiles[m.tag]?.score:null;
        const tableRows=rows.map(m=>({...m,stats:statsFor(m.tag)})).sort((a,b)=>(sort!=='position'?(sortValue(b)??-1)-(sortValue(a)??-1):0)||(scope==='war'?(a.mapPosition??999)-(b.mapPosition??999):b.townHallLevel-a.townHallLevel));
        el('scoutTable').innerHTML=tableRows.map(r=>{
            const s=r.stats, c=scope==='war'?current.get(r.tag):null;
            return `<button type="button" class="scout-roster-card" data-player="${esc(r.tag)}" aria-pressed="${selected===r.tag}">
                <div class="scout-card-top"><img class="th-img" src="${thImg(r.townHallLevel)}" alt=""><div><strong>${scope==='war'&&r.mapPosition?'#'+r.mapPosition+' · ':''}${esc(r.name)}</strong><small>TH${r.townHallLevel} · ${s?s.wars+' Kriege · '+s.used+' Angriffe'+(external.get(r.tag)?.stats?' · '+historyLabel(r.tag):' · lokal'):historyLabel(r.tag)}</small></div>${rushBadge(profiles[r.tag],r.townHallLevel).replace('>Rush ', '>Ausbau ')}</div>
                <div class="scout-card-metrics"><span><small>Ø Sterne</small><b>${s?.used?num(s.stars/s.used,2):'—'}</b></span><span><small>3-Sterne</small><b>${percent(s?.used?s.triples/s.used:null)}</b></span><span><small>Teilnahme</small><b>${s?.available?percent(s.knownUsed/s.available):'—'}</b></span></div>
                ${c?`<div class="scout-card-live"><span>${c.used} Angriffe genutzt</span><span>${c.remaining===null?'Daten unvollständig':c.remaining+' '+(war.state==='warEnded'?'verpasst':'offen')}</span></div>`:''}
            </button>`;
        }).join('')||'<p class="note">Keine Aufstellung verfügbar.</p>';
    }
    function fetchRows(){
        const request=++generation;
        const remaining=rowsNow().filter(m=>!loaded.has(m.tag));
        loadOffense(remaining,data=>{Object.assign(profiles,data);Object.keys(data).forEach(t=>loaded.add(t));draw();},()=>alive&&request===generation);
    }
    bindToggle(root,'scoutScope',v=>{scope=v;selected=null;el('scoutDetails').innerHTML='';draw();fetchRows();});
    bindSelect(root,'scoutSort',v=>{sort=v;draw();});
    el('scoutTable').addEventListener('click',e=>{
        const btn=e.target.closest('[data-player]');if(!btn)return;
        const m=rowsNow().find(x=>x.tag===btn.dataset.player);if(!m)return;
        const contextWar=scope==='war'&&war?.opponent?.tag===tag?war:null;
        const own=contextWar?.clan?.members?.find(x=>x.mapPosition===m.mapPosition);
        const player={...m,townhallLevel:m.townHallLevel};
        openProfile(contextWar,m.tag,own?targetDifficulty(own,player,odds):null,{player,clanName:clan.name,stats:statsFor(m.tag),source:external.get(m.tag)?.stats?(external.get(m.tag)?.stale||external.get(m.tag)?.unavailable?'Archiv und lokale Angriffe · 90 Tage · teilweise verfügbar':'Archiv und lokale Angriffe · 90 Tage'):season?'Lokal erfasste CWL-Saison':'Lokal erfasste CW/CWL',profile:profiles[m.tag]});
    });
    el('scoutDetails').addEventListener('click',e=>{if(e.target.closest('#scoutClose')){selected=null;el('scoutDetails').innerHTML='';}});
    draw();fetchRows();
    if(eligible)void (async()=>{
        for(let i=0;i<warRoster.length;i+=2){
            if(!alive)break;
            const batch=warRoster.slice(i,i+2).map(m=>m.tag).filter(t=>!external.has(t));if(!batch.length)continue;
            try{
                const res=await fetch('api/scouting/opponent-performance?'+new URLSearchParams({war:war.id,tags:batch.join(',')}),{cache:'no-store'});
                if(!res.ok)throw Error('Archive '+res.status);
                const results=await res.json();
                if(!alive)break;
                const evidence=[];
                for(const tag of batch){
                    const result=results[tag]||{unavailable:true};
                    external.set(tag,result);rememberOpponentPerformance(tag,result);
                    if(Array.isArray(result.evidence))evidence.push(...result.evidence.filter(w=>w.tag===tag));
                }
                if(evidence.length){
                    const key=w=>[w.tag,w.date,w.clan,w.enemy,w.kind].join('|');
                    store.archiveWars=[...new Map([...(store.archiveWars||[]),...evidence].map(w=>[key(w),w])).values()];
                }
            }catch{for(const tag of batch)external.set(tag,{unavailable:true});}
            if(alive)draw();
        }
        if(alive&&war?.startTime&&war?.endTime){try{odds=memberOdds(war);forecast=predictWar(war,store.wars,{sims:war.teamSize>30?1200:2000});draw();}catch{}}
    })();
    fetchClanProfile(tag).then(p=>{if(!alive)return;clan=p;liveRoster=(p.memberList||[]).map(normalize);status='ok';draw();if(scope==='clan')fetchRows();}).catch(()=>{if(alive){status='error';draw();}});
    return ()=>{alive=false;};
}
