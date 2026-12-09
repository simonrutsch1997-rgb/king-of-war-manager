import {t as tr} from '../i18n.js';
import {esc,fmtDate,num,starsHtml} from '../util.js';
import {mountTable,kpi} from '../ui.js';
import {clanHref,categoryLabels,scoreText} from '../scouting.js';

const displayDate=value=>fmtDate(value.length===10?value:new Date(value));
const dateCol={key:'date',label:tr('Date'),value:r=>r.date,render:r=>displayDate(r.date)};
const clanLink=(tag,name)=>tag?`<a class="player-link" href="${clanHref(tag)}">${esc(name||tag)}</a>`:'—';
const th=n=>Number.isFinite(n)?'TH'+n:'—';
const avg=(rows,key)=>rows.length?num(rows.reduce((sum,r)=>sum+r[key],0)/rows.length,2):'—';
function note(source){
    if(source?.unavailable)return tr('Archive unavailable. Please try again later.');
    return [source?.stale||source?.failed?tr('Archive only partially refreshed.'):null,source?.truncated?tr('Archive retrieval limit reached; older records may be missing.'):null].filter(Boolean).join(' ');
}
export async function renderPlayerArchive(root,tag,alive=()=>true,onData=()=>{}){
    const res=await fetch('api/scouting/player-history/'+encodeURIComponent(tag),{cache:'no-store'}).then(r=>r.ok?r.json():Promise.reject()).catch(()=>null);
    if(!alive())return;
    onData(res);
    if(!res){root.innerHTML='<p class="note">'+tr('Archive unavailable. Please try again later.')+'</p>';return;}
    const {snapshots,attacks,clans,changes,demo,appearances=[],defenses=[],cwl={items:[]}}=res;
    const history=attacks.items, names=new Map(clans.map(c=>[c.tag,c.name]));
    const oldest=history.at(-1)?.date;
    const recorded=appearances.filter(w=>w.used!==null&&w.available!==null);
    const missed=recorded.reduce((n,w)=>n+Math.max(0,w.available-w.used),0);
    const buckets=['higher','same','lower'].map(key=>{
        const rows=history.filter(a=>a.th&&a.target&&(key==='higher'?a.target>a.th:key==='same'?a.target===a.th:a.target<a.th));
        return {key,n:rows.length,avg:avg(rows,'stars'),dest:avg(rows,'destruction'),triple:rows.length?num(100*rows.filter(a=>a.stars===3).length/rows.length,1)+'%':'—'};
    });
    root.innerHTML=`
        <section class="card"><div class="card-head"><div><h2 class="card-title">${tr('Historical offense development')}</h2><p class="card-sub">${tr('Daily observed scores; reference version is preserved. No retrospective estimates.')}</p></div></div><div id="archiveSnapshots"></div></section>
        <section class="card"><div class="card-head"><div><h2 class="card-title">${tr('Public CW/CWL attack archive')}</h2><p class="card-sub">${tr('Source: own war records and ClashKing (Creator Code: ClashKing). Dates are war end dates, not exact attack times. Coverage depends on available archived wars.')}</p></div></div>
        <p class="note">${demo?tr('Demo: no external calls.'):esc(note(attacks))+(attacks.reason?' · '+esc(tr(attacks.reason)):'')+' · '+tr('External attacks: {0}',attacks.externalCount??0)}</p>
        <div class="kpis">${kpi(tr('Attacks'),attacks.unavailable&&!history.length?'—':num(history.length),oldest?tr('Observed since {0}',displayDate(oldest)):'')}${kpi(tr('Avg stars'),avg(history,'stars'))}${kpi(tr('Avg destruction'),history.length?avg(history,'destruction')+'%':'—')}${kpi(tr('Three-star rate'),history.length?num(100*history.filter(a=>a.stars===3).length/history.length,1)+'%':'—')}</div>
        <div class="kpis">${kpi(tr('Recorded war appearances'),num(appearances.length))}${kpi(tr('Missed attacks in recorded wars'),recorded.length?num(missed):'—')}${kpi(tr('Defenses'),num(defenses.length))}${kpi(tr('Avg destruction on defense'),defenses.length?avg(defenses,'destruction')+'%':'—')}</div>
        <h3 class="card-title">${tr('Historical TH matchups')}</h3><div id="archiveMatchups"></div>
        <div id="archiveAttacks"></div></section>
        <section class="card"><div class="card-head"><div><h2 class="card-title">${tr('Recorded war appearances')}</h2><p class="card-sub">${tr('Completed observed wars, including appearances without attacks. Missing data is not a missed attack.')}</p></div></div><div id="archiveWars"></div></section>
        <section class="card"><div class="card-head"><div><h2 class="card-title">${tr('Recorded defenses')}</h2></div></div><div id="archiveDefenses"></div></section>
        <section class="card"><div class="card-head"><div><h2 class="card-title">${tr('Historical CWL seasons')}</h2><p class="card-sub">${tr('ClashKing season archive; recorded coverage may be incomplete.')}</p></div></div><p class="note">${esc(note(cwl))}</p><div id="archiveCwl"></div></section>
        <section class="card"><div class="card-head"><div><h2 class="card-title">${tr('Clans in recorded wars')}</h2><p class="card-sub">${tr('Clans with recorded war appearances or attacks. First and last observed war do not prove join or leave dates.')}</p></div></div><div id="archiveClans"></div></section>
        <section class="card"><div class="card-head"><div><h2 class="card-title">${tr('Recorded offense upgrades')}</h2><p class="card-sub">${tr('Publicly recorded upgrades grouped by date and category. Historical upgrade data may be incomplete.')}</p></div></div><p class="note">${demo?tr('Demo: no external calls.'):esc(note(changes))}</p><div id="archiveChanges"></div></section>`;
    const el=id=>root.querySelector('#'+id);
    mountTable(el('archiveSnapshots'),{rows:snapshots,columns:[dateCol,{key:'th',label:'TH',value:r=>r.th},{key:'score',label:'Rush',value:r=>r.score,render:r=>scoreText(r.score)},...Object.entries(categoryLabels).map(([key,label])=>({key,label:tr(label),num:true,value:r=>r.categories?.[key]?.score,render:r=>scoreText(r.categories?.[key]?.score)})),{key:'build',label:tr('Reference'),value:r=>r.build}],limit:10,sort:{key:'date',dir:'desc'}});
    mountTable(el('archiveMatchups'),{rows:buckets,columns:[{key:'kind',label:tr('Target'),value:r=>tr(r.key==='higher'?'Higher TH':r.key==='same'?'Same TH':'Lower TH')},{key:'n',label:tr('Attacks'),num:true,value:r=>r.n},{key:'avg',label:tr('Avg stars'),value:r=>r.avg},{key:'dest',label:tr('Avg destruction'),value:r=>r.n?r.dest+'%':'—'},{key:'triple',label:tr('Three-star rate'),value:r=>r.triple}]});
    mountTable(el('archiveAttacks'),{rows:history,columns:[dateCol,{key:'kind',label:tr('Wars'),value:r=>r.kind},{key:'clan',label:tr('Clan'),value:r=>names.get(r.clan)||r.clan,render:r=>clanLink(r.clan,names.get(r.clan))},{key:'enemy',label:tr('Opponent'),value:r=>names.get(r.enemy)||r.enemy,render:r=>clanLink(r.enemy,names.get(r.enemy))},{key:'th',label:tr('Attacker TH'),num:true,value:r=>r.th,render:r=>th(r.th)},{key:'target',label:tr('Target'),value:r=>r.target,render:r=>esc(r.name||r.defender||'—')+' · '+th(r.target)},{key:'stars',label:tr('Stars'),num:true,value:r=>r.stars,render:r=>starsHtml(r.stars)},{key:'dest',label:tr('Destruction'),num:true,value:r=>r.destruction,render:r=>num(r.destruction,0)+'%'},{key:'duration',label:tr('Duration'),num:true,value:r=>r.duration,render:r=>r.duration==null?'—':r.duration+' s'}],limit:15,sort:{key:'date',dir:'desc'},noun:'attacks'});
    mountTable(el('archiveWars'),{rows:appearances,columns:[dateCol,{key:'kind',label:tr('Wars'),value:r=>r.kind},{key:'clan',label:tr('Clan'),value:r=>r.clanName,render:r=>clanLink(r.clan,r.clanName)},{key:'enemy',label:tr('Opponent'),value:r=>r.enemyName,render:r=>clanLink(r.enemy,r.enemyName)},{key:'th',label:'TH',num:true,value:r=>r.th},{key:'used',label:tr('Attacks'),value:r=>r.used,render:r=>r.used==null?'—':r.used+' / '+r.available},{key:'stars',label:tr('Stars'),num:true,value:r=>r.attacks.reduce((n,a)=>n+a.stars,0)}],limit:15,sort:{key:'date',dir:'desc'}});
    mountTable(el('archiveDefenses'),{rows:defenses,columns:[dateCol,{key:'kind',label:tr('Wars'),value:r=>r.kind},{key:'attacker',label:tr('Player'),value:r=>r.attacker},{key:'th',label:tr('Attacker TH'),num:true,value:r=>r.th,render:r=>th(r.th)},{key:'target',label:tr('Target'),num:true,value:r=>r.target,render:r=>th(r.target)},{key:'stars',label:tr('Stars'),num:true,value:r=>r.stars,render:r=>starsHtml(r.stars)},{key:'dest',label:tr('Destruction'),num:true,value:r=>r.destruction,render:r=>num(r.destruction,0)+'%'}],limit:15,sort:{key:'date',dir:'desc'}});
    mountTable(el('archiveCwl'),{rows:cwl.items||[],columns:[dateCol,{key:'clan',label:tr('Clan'),value:r=>r.name,render:r=>clanLink(r.clan,r.name)},{key:'th',label:'TH',num:true,value:r=>r.th},{key:'n',label:tr('Attacks'),num:true,value:r=>r.attacks},{key:'stars',label:tr('Stars'),num:true,value:r=>r.stars},{key:'missed',label:tr('Missed attacks'),num:true,value:r=>r.missed}],sort:{key:'date',dir:'desc'}});
    mountTable(el('archiveClans'),{rows:clans,columns:[{key:'clan',label:tr('Clan'),value:r=>r.name,render:r=>clanLink(r.tag,r.name)},{key:'first',label:tr('First recorded war'),value:r=>r.first,render:r=>displayDate(r.first)},{key:'last',label:tr('Last recorded war'),value:r=>r.last,render:r=>displayDate(r.last)},{key:'n',label:tr('Attacks'),num:true,value:r=>r.n},{key:'avg',label:tr('Avg stars'),num:true,value:r=>r.stars/r.n,render:r=>num(r.stars/r.n,2)}],sort:{key:'last',dir:'desc'}});
    const grouped=new Map();
    for(const c of changes.items){
        const date=c.date.slice(0,10),key=date+'|'+c.category;
        const row=grouped.get(key)||{date,category:c.category,n:0,levels:0};
        row.n++;if(c.previous!=null)row.levels+=c.current-c.previous;grouped.set(key,row);
    }
    mountTable(el('archiveChanges'),{rows:[...grouped.values()],columns:[dateCol,{key:'category',label:tr('Category'),value:r=>tr(categoryLabels[r.category]||'Town Hall')},{key:'n',label:tr('Recorded upgrades'),num:true,value:r=>r.n},{key:'levels',label:tr('Confirmed level increases'),num:true,value:r=>r.levels}],sort:{key:'date',dir:'desc'}});
}
