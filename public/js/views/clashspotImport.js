import {t as tr} from '../i18n.js';
import {esc,num} from '../util.js';
const endpoint='/api/admin/clashspot-import';
export function renderClashSpotImport(root){
    root.innerHTML='<h2 class="card-title">'+tr('League reference · ClashSpot')+'</h2><p class="note">'+tr('Open the statistics page, press Ctrl+U and save the source with Ctrl+S. Import the HTML file here. No automatic external requests.')+'</p><p><a class="btn" href="https://clashspot.net/en/stats/players/home-village" target="_blank" rel="noopener noreferrer">'+tr('Open ClashSpot')+'</a></p><form class="stack"><label class="field"><span>'+tr('HTML file')+'</span><input class="input" type="file" accept=".html,.htm,text/html" required></label><button class="btn btn-primary" type="submit">'+tr('Import league reference')+'</button></form><p class="note" role="status"></p><div data-status></div>';
    const form=root.querySelector('form'),file=form.querySelector('input'),button=form.querySelector('button'),message=root.querySelector('[role=status]'),summary=root.querySelector('[data-status]');
    const show=data=>{
        const c=data.current;
        summary.innerHTML=c?'<p>'+esc(tr('Last HTML import: {0}',new Date(c.importedAt).toLocaleString()))+'</p><p>'+esc(tr('{0} recorded players · {1} leagues',num(c.total),num(c.tiers)))+'</p><p class="note">'+esc(tr('Import date, not the source collection date.'))+'</p>'+(c.stale?'<p class="note">'+tr('League reference older than 7 days; import a new file.')+'</p>':'')+'<details><summary>'+tr('Import history')+'</summary>'+data.history.map(h=>'<p class="note">'+esc(new Date(h.fetched_at).toLocaleString()+' · '+num(h.total))+'</p>').join('')+'</details>':'<p class="note">'+tr('No HTML import yet')+'</p>';
    };
    fetch(endpoint,{cache:'no-store'}).then(async r=>{if(!r.ok)throw Error();show(await r.json());}).catch(()=>{message.textContent=tr('Data unavailable');});
    form.addEventListener('submit',async e=>{
        e.preventDefault();const f=file.files[0];if(!f||button.disabled)return;
        if(f.size>2_000_000){message.textContent=tr('File too large');return;}
        button.disabled=true;message.textContent=tr('Importing…');
        try{
            const r=await fetch(endpoint,{method:'POST',headers:{'Content-Type':'text/plain; charset=utf-8','X-Requested-With':'fetch'},body:f,cache:'no-store'});
            const data=await r.json();if(!r.ok){message.textContent=tr(data.error||'Import failed');return;}
            show(data);file.value='';message.textContent=tr('League reference imported.');
        }catch{message.textContent=tr('Import failed');}finally{button.disabled=false;}
    });
}
