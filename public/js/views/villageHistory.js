import {t as tr} from '../i18n.js';
import {esc,fmtDate} from '../util.js';
import {scoreText,offenseScoreColor,offenseColors} from '../scouting.js';

const labels={defenses:'Defenses',buildings:'Buildings',walls:'Walls',traps:'Traps'};
const valueHtml=value=>`<b style="color:${offenseScoreColor(value)}">${scoreText(value)}</b>`;
export function villageHistoryHtml({snapshots=[]}={}){
    if(!snapshots.length)return `<p class="note">${tr('No village exports yet. A snapshot is saved on each member sign-in.')}</p>`;
    const current=snapshots[0],profile=current.progress;
    const score=profile?.score;
    const dates=snapshots.map(s=>`<tr><td>${fmtDate(new Date(s.exportedAt))}</td><td>TH${esc(s.th??'—')}</td><td class="num">${valueHtml(s.progress?.score)}</td>${Object.keys(labels).map(key=>`<td class="num">${valueHtml(s.progress?.categories?.[key]?.score)}</td>`).join('')}</tr>`).join('');
    return `<div class="stack">
        <div class="row-wrap"><span class="badge ${offenseColors[profile?.status]||''}">${tr('Village progress')} ${scoreText(score)}</span>
        <span class="note">${profile?tr('Reference: previous TH {0}',profile.target)+' · ':''}${esc(new Date(current.exportedAt).toLocaleString())}</span></div>
        <div class="offense-categories">${Object.entries(labels).map(([key,label])=>`<div class="offense-category"><div class="offense-category-value"><span>${tr(label)}</span>${valueHtml(profile?.categories?.[key]?.score)}</div></div>`).join('')}</div>
        <p class="note">${tr('Completed levels relative to the previous TH. Merged defenses are taken into account. Equal category weighting. Reference data: Goblins Farm, build {0}.',profile?.build||'—')} ${tr('Self-reported village data; not verified by Supercell.')}</p>
        ${snapshots.length>1?`<h3 class="card-title">${tr('Village progress history')}</h3><div class="table-wrap"><table class="table"><thead><tr><th>${tr('Date')}</th><th>TH</th><th>${tr('Overall')}</th>${Object.values(labels).map(label=>`<th>${tr(label)}</th>`).join('')}</tr></thead><tbody>${dates}</tbody></table></div>`:''}</div>`;
}
export async function renderVillageHistory(root,tag,alive){
    try{
        const res=await fetch('api/village-history/'+encodeURIComponent(tag),{cache:'no-store'});
        if(!res.ok)throw Error('Village history unavailable');
        const data=await res.json();if(alive())root.innerHTML=villageHistoryHtml(data);
    }catch{if(alive())root.innerHTML=`<p class="note">${tr('Village history unavailable.')}</p>`;}
}
