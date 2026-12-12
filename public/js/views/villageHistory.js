import {uiText} from '../i18n.js';
import {apiPost} from '../store.js';
import {t as tr} from '../i18n.js';
import {esc,fmtDate} from '../util.js';
import {scoreText,offenseScoreColor,offenseColors} from '../scouting.js';

const labels={defenses:'Defenses',buildings:'Buildings',walls:'Walls',traps:'Traps'};
const valueHtml=value=>`<b style="color:${offenseScoreColor(value)}">${scoreText(value)}</b>`;
export function villageHistoryHtml({snapshots=[]}={}){
    if(!snapshots.length)return `<p class="note">${tr('No village exports yet.')}</p>`;
    const current=snapshots[0],profile=current.progress;
    const score=profile?.score;
    const dates=snapshots.map(s=>`<tr><td>${fmtDate(new Date(s.exportedAt))}</td><td>TH ${esc(s.th??'—')}</td><td class="num">${valueHtml(s.progress?.score)}</td>${Object.keys(labels).map(key=>`<td class="num">${valueHtml(s.progress?.categories?.[key]?.score)}</td>`).join('')}</tr>`).join('');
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

export function mountVillageImport(root,{tag=null,onSaved=()=>{},alive=()=>true}={}){
    root.innerHTML=`<details class="village-import-editor"><summary class="btn">Dorf-JSON importieren</summary><form class="stack"><p class="note">${uiText("Im Spiel: Einstellungen → Weitere Einstellungen → Daten exportieren → Kopieren. Export höchstens 24 Stunden alt.")}${tag?'':(" "+uiText("Der Spieler wird anhand des Tags im Export erkannt."))}</p><label class="field"><span>${uiText("Dorf-JSON")}</span><textarea class="input village-json-input" maxlength="240000" required placeholder="${uiText("Dorf-JSON einfügen")}"></textarea></label><div><button class="btn btn-primary" type="submit">${uiText("Importieren")}</button></div><p class="note" role="status"></p></form></details>`;
    const form=root.querySelector('form'),input=form.querySelector('textarea'),button=form.querySelector('button'),status=form.querySelector('[role=status]');
    form.addEventListener('submit',async e=>{
        e.preventDefault();if(button.disabled)return;
        let village;try{village=JSON.parse(input.value);}catch{status.textContent=uiText("Ungültiges JSON.");return;}
        const target=tag||village?.tag;
        if(typeof target!=='string'||!target.startsWith('#')){status.textContent=uiText("Spieler-Tag fehlt.");return;}
        button.disabled=true;status.textContent=uiText("Import läuft…");
        const res=await apiPost('api/village-history/'+encodeURIComponent(target),{village});
        if(!alive())return;
        button.disabled=false;
        if(res.ok){input.value='';status.textContent=uiText("Dorf gespeichert.");onSaved(res.data,target);}
        else status.textContent=tr(res.data.error||uiText("Import fehlgeschlagen."));
    });
}
