import {t as tr} from '../i18n.js';
import {esc,fmtDate,num,starsHtml} from '../util.js';
import {historySummary} from '../player-history-summary.js';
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
    const {formats,matchups}=historySummary(history,appearances);
    const raw=(id,title,sub='')=>`<details class="card"><summary class="card-title">${tr(title)}</summary>${sub?`<p class="note">${tr(sub)}</p>`:''}<div id="${id}"></div></details>`;
    root.innerHTML=`
        <section class="card"><div class="card-head"><div><h2 class="card-title">${tr('Historical war performance')}</h2><p class="card-sub">${tr('All recorded clans · completed CW and CWL · all time')}</p></div></div>
        <p class="note">${demo?tr('Demo: no external calls.'):esc(note(attacks))+(attacks.reason?' · '+esc(tr(attacks.reason)):'')+' · '+tr('External attacks: {0}',attacks.externalCount??0)}</p>
        <div id="archiveFormats"></div>
        <h3 class="card-title">${tr('Historical TH matchups')}</h3><div id="archiveMatchups"></div>
        <p class="note">${tr('Attack rate and missed attacks use only recorded wars with known attack limits. TH difference is target minus attacker. Source: own war records and ClashKing (Creator Code: ClashKing).')}</p></section>
        <section class="card"><div class="card-head"><div><h2 class="card-title">${tr('Clans in recorded wars')}</h2><p class="card-sub">${tr('Clans with recorded war appearances or attacks. First and last observed war do not prove join or leave dates.')}</p></div></div><div id="archiveClans"></div></section>
        <section class="card"><div class="card-head"><div><h2 class="card-title">${tr('Historical CWL seasons')}</h2><p class="card-sub">${tr('ClashKing season archive; recorded coverage may be incomplete.')}</p></div></div><p class="note">${esc(note(cwl))}</p><div id="archiveCwl"></div></section>
        ${raw('archiveAttacks','Public CW/CWL attack archive','Dates are war end dates, not exact attack times.')}
        ${raw('archiveWars','Recorded war appearances','Completed observed wars, including appearances without attacks. Missing data is not a missed attack.')}
        ${raw('archiveDefenses','Recorded defenses')}
        ${raw('archiveSnapshots','Historical offense development','Daily observed scores; reference version is preserved. No retrospective estimates.')}
        ${raw('archiveChanges','Recorded offense upgrades','Publicly recorded upgrades grouped by date and category. Historical upgrade data may be incomplete.')}
        <p class="note">${demo?tr('Demo: no external calls.'):esc(note(changes))}</p>`;
    const el=id=>root.querySelector('#'+id);
    mountTable(el('archiveSnapshots'),{rows:snapshots,columns:[dateCol,{key:'th',label:'TH',value:r=>r.th},{key:'score',label:'Rush',value:r=>r.score,render:r=>scoreText(r.score)},...Object.entries(categoryLabels).map(([key,label])=>({key,label:tr(label),num:true,value:r=>r.categories?.[key]?.score,render:r=>scoreText(r.categories?.[key]?.score)})),{key:'build',label:tr('Reference'),value:r=>r.build}],limit:10,sort:{key:'date',dir:'desc'}});
    const metric=(v,unit='',digits=1)=>v==null?'—':num(v,digits)+unit;
    const base=[{key:'kind',label:tr('Wars'),value:r=>r.kind}];
    const performance=[{key:'n',label:tr('Attacks'),num:true,value:r=>r.n},{key:'stars',label:tr('Avg stars'),num:true,value:r=>r.stars,render:r=>metric(r.stars,'',2)},{key:'dest',label:tr('Avg destruction'),num:true,value:r=>r.destruction,render:r=>metric(r.destruction,'%')},{key:'triple',label:tr('Three-star rate'),num:true,value:r=>r.triple,render:r=>metric(r.triple,'%')}];
    mountTable(el('archiveFormats'),{rows:formats,columns:[...base,{key:'wars',label:tr('Recorded war appearances'),num:true,value:r=>r.wars},{key:'known',label:tr('Wars with known limits'),num:true,value:r=>r.known},{key:'rate',label:tr('Attack rate'),num:true,value:r=>r.rate,render:r=>metric(r.rate,'%')},{key:'missed',label:tr('Missed attacks'),num:true,value:r=>r.missed,render:r=>metric(r.missed,'',0)},...performance]});
    mountTable(el('archiveMatchups'),{rows:matchups,columns:[...base,{key:'gap',label:tr('TH diff'),num:true,value:r=>r.gap,render:r=>r.gap>0?'+'+r.gap:String(r.gap)},...performance],limit:15});
    mountTable(el('archiveAttacks'),{rows:history,columns:[dateCol,{key:'kind',label:tr('Wars'),value:r=>r.kind},{key:'clan',label:tr('Clan'),value:r=>names.get(r.clan)||r.clan,render:r=>clanLink(r.clan,names.get(r.clan))},{key:'enemy',label:tr('Opponent'),value:r=>names.get(r.enemy)||r.enemy,render:r=>clanLink(r.enemy,names.get(r.enemy))},{key:'th',label:tr('Attacker TH'),num:true,value:r=>r.th,render:r=>th(r.th)},{key:'target',label:tr('Target'),value:r=>r.target,render:r=>esc(r.name||r.defender||'—')+' · '+th(r.target)},{key:'stars',label:tr('Stars'),num:true,value:r=>r.stars,render:r=>starsHtml(r.stars)},{key:'dest',label:tr('Destruction'),num:true,value:r=>r.destruction,render:r=>num(r.destruction,0)+'%'},{key:'duration',label:tr('Duration'),num:true,value:r=>r.duration,render:r=>r.duration==null?'—':r.duration+' s'}],limit:15,sort:{key:'date',dir:'desc'},noun:'attacks'});
    mountTable(el('archiveWars'),{rows:appearances,columns:[dateCol,{key:'kind',label:tr('Wars'),value:r=>r.kind},{key:'clan',label:tr('Clan'),value:r=>r.clanName,render:r=>clanLink(r.clan,r.clanName)},{key:'enemy',label:tr('Opponent'),value:r=>r.enemyName,render:r=>clanLink(r.enemy,r.enemyName)},{key:'th',label:'TH',num:true,value:r=>r.th},{key:'used',label:tr('Attacks'),value:r=>r.used,render:r=>r.used==null?'—':r.used+' / '+r.available},{key:'stars',label:tr('Stars'),num:true,value:r=>r.attacks.reduce((n,a)=>n+a.stars,0)}],limit:15,sort:{key:'date',dir:'desc'}});
    mountTable(el('archiveDefenses'),{rows:defenses,columns:[dateCol,{key:'kind',label:tr('Wars'),value:r=>r.kind},{key:'attacker',label:tr('Player'),value:r=>r.attacker},{key:'th',label:tr('Attacker TH'),num:true,value:r=>r.th,render:r=>th(r.th)},{key:'target',label:tr('Target'),num:true,value:r=>r.target,render:r=>th(r.target)},{key:'stars',label:tr('Stars'),num:true,value:r=>r.stars,render:r=>starsHtml(r.stars)},{key:'dest',label:tr('Destruction'),num:true,value:r=>r.destruction,render:r=>num(r.destruction,0)+'%'}],limit:15,sort:{key:'date',dir:'desc'}});
    mountTable(el('archiveCwl'),{rows:cwl.items||[],columns:[dateCol,{key:'clan',label:tr('Clan'),value:r=>r.name,render:r=>clanLink(r.clan,r.name)},{key:'th',label:'TH',num:true,value:r=>r.th},{key:'n',label:tr('Attacks'),num:true,value:r=>r.attacks},{key:'stars',label:tr('Stars'),num:true,value:r=>r.stars},{key:'missed',label:tr('Missed attacks'),num:true,value:r=>r.missed}],sort:{key:'date',dir:'desc'}});
    mountTable(el('archiveClans'),{rows:clans,columns:[{key:'clan',label:tr('Clan'),value:r=>r.name,render:r=>clanLink(r.tag,r.name)},{key:'first',label:tr('First recorded war'),value:r=>r.first,render:r=>displayDate(r.first)},{key:'last',label:tr('Last recorded war'),value:r=>r.last,render:r=>displayDate(r.last)},{key:'n',label:tr('Attacks'),num:true,value:r=>r.n},{key:'avg',label:tr('Avg stars'),num:true,value:r=>r.stars/r.n,render:r=>r.n?num(r.stars/r.n,2):'—'}],sort:{key:'last',dir:'desc'}});
    const grouped=new Map();
    for(const c of changes.items){
        const date=c.date.slice(0,10),key=date+'|'+c.category;
        const row=grouped.get(key)||{date,category:c.category,n:0,levels:0};
        row.n++;if(c.previous!=null)row.levels+=c.current-c.previous;grouped.set(key,row);
    }
    mountTable(el('archiveChanges'),{rows:[...grouped.values()],columns:[dateCol,{key:'category',label:tr('Category'),value:r=>tr(categoryLabels[r.category]||'Town Hall')},{key:'n',label:tr('Recorded upgrades'),num:true,value:r=>r.n},{key:'levels',label:tr('Confirmed level increases'),num:true,value:r=>r.levels}],sort:{key:'date',dir:'desc'}});
}
