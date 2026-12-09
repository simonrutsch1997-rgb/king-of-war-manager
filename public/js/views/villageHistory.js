import {t as tr} from '../i18n.js';
import {esc,num,fmtDate} from '../util.js';
const labels={buildings:'Buildings',walls:'Walls',traps:'Traps',troops:'Troops',spells:'Spells',heroes:'Heroes',pets:'Pets',equipment:'Hero equipment',helpers:'Helpers',builderBuildings:'Builder Base buildings',builderTraps:'Builder Base traps',builderTroops:'Builder Base troops',builderHeroes:'Builder Base heroes'};
export function villageHistoryHtml({snapshots=[]}={}){
    if(!snapshots.length)return `<p class="note">${tr('No village exports yet. A snapshot is saved on each member sign-in.')}</p>`;
    const [current,previous]=snapshots;
    const rows=Object.entries(labels).filter(([key])=>current.summary?.[key]).map(([key,label])=>{
        const stat=current.summary[key],before=previous?.summary?.[key],delta=before?stat.levels-before.levels:null;
        const distribution=stat.distribution?Object.entries(stat.distribution).sort(([a],[b])=>Number(b)-Number(a)).map(([level,count])=>`${num(count)} × Lv ${esc(level)}`).join(' · '):'';
        return `<tr><td>${tr(label)}${distribution?`<p class="note">${distribution}</p>`:''}</td><td class="num">${num(stat.count)}</td><td class="num">${num(stat.levels)}</td><td class="num">${delta==null?'—':(delta>0?'+':'')+num(delta)}</td><td class="num">${num(stat.upgrading)}</td></tr>`;
    }).join('');
    const dates=snapshots.map((s,i)=>{
        const b=s.summary?.buildings,w=s.summary?.walls,t=s.summary?.traps;
        return `<tr><td>${fmtDate(new Date(s.exportedAt))} · ${new Date(s.exportedAt).toLocaleTimeString([], {hour:'2-digit',minute:'2-digit'})}</td><td>TH${esc(s.th??'—')}</td><td class="num">${num(b?.levels)}</td><td class="num">${num(w?.levels)}</td><td class="num">${num(t?.levels)}</td></tr>`;
    }).join('');
    return `<div class="stack"><p class="note">${tr('Last village export: {0}',new Date(current.exportedAt).toLocaleString())} · ${tr('Self-reported village data; not verified by Supercell.')}</p>
        <div class="table-wrap"><table class="table"><thead><tr><th>${tr('Category')}</th><th>${tr('Count')}</th><th>${tr('Level total')}</th><th>${tr('Change since last export')}</th><th>${tr('Upgrading at export')}</th></tr></thead><tbody>${rows}</tbody></table></div>
        <p class="note">${tr('Level totals measure progress within a category, not completion percentages. Merged buildings may reduce totals.')}</p>
        <h3 class="card-title">${tr('Village progress history')}</h3><div class="table-wrap"><table class="table"><thead><tr><th>${tr('Date')}</th><th>TH</th><th>${tr('Buildings')}</th><th>${tr('Walls')}</th><th>${tr('Traps')}</th></tr></thead><tbody>${dates}</tbody></table></div></div>`;
}
export async function renderVillageHistory(root,tag,alive){
    try{
        const res=await fetch('api/village-history/'+encodeURIComponent(tag),{cache:'no-store'});
        if(!res.ok)throw Error('Village history unavailable');
        const data=await res.json();if(alive())root.innerHTML=villageHistoryHtml(data);
    }catch{if(alive())root.innerHTML=`<p class="note">${tr('Village history unavailable.')}</p>`;}
}
