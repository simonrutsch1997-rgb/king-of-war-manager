import {t as tr} from '../i18n.js';
import {esc,fmtSeason} from '../util.js';
export function mountClanBenchmarkImport(root){
    root.innerHTML=`<h2 class="card-title">${tr('Global clan reference · ClashSpot')}</h2><p class="card-sub">${tr('Import a saved CWL statistics HTML or validated JSON reference.')}</p><p class="note"><a href="https://clashspot.net/en/stats/clan-war-leagues" target="_blank" rel="noopener noreferrer">${tr('Open ClashSpot')} ↗</a></p><form class="stack"><input type="file" accept=".html,.htm,.json" required><button class="btn btn-primary" type="submit">${tr('Import league reference')}</button></form><p class="note" role="status"></p>`;
    const form=root.querySelector('form'),status=root.querySelector('[role=status]'),button=form.querySelector('button');
    const show=data=>status.textContent=data?.reference?tr('Imported reference')+' · '+fmtSeason(data.reference.season):tr('Global reference not imported yet');
    fetch('api/clan-benchmark',{cache:'no-store'}).then(r=>r.json()).then(show).catch(()=>{status.textContent=tr('Data unavailable');});
    form.addEventListener('submit',async e=>{e.preventDefault();const file=form.querySelector('input').files[0];if(!file||file.size>2_000_000){status.textContent=tr('File too large');return;}button.disabled=true;try{const r=await fetch('api/clan-benchmark',{method:'POST',headers:{'Content-Type':'text/plain','X-Requested-With':'fetch'},body:file});const data=await r.json();if(!r.ok)throw Error(data.error||'Import failed');show(data);}catch(e){status.textContent=tr(e.message);}finally{button.disabled=false;}});
}
