import {t as tr,locale} from '../i18n.js';
import {esc,num,icons} from '../util.js';
const endpoint='/api/admin/clashspot-import',MAX=2_000_000;
const date=value=>Number.isFinite(Date.parse(value))?new Date(value).toLocaleString(locale,{dateStyle:'medium',timeStyle:'short'}):'—';
const uploadIcon='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 16V3m-5 5 5-5 5 5M4 16v4a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-4"/></svg>';
export function fileIssue(file){
    if(!file)return 'Choose an HTML file';
    if(file.size>MAX)return 'File too large';
    if(file.size===0||!/\.html?$/i.test(file.name))return 'Choose a non-empty HTML file.';
    return null;
}
export function importStatusHtml(data){
    const c=data.current;
    if(!c)return '<div class="account-import-empty"><strong>'+tr('No HTML import yet')+'</strong><p class="note">'+tr('Import a file to enable league comparisons in player profiles.')+'</p></div>';
    return '<div class="account-import-state"><span class="account-status-dot '+(c.stale?'is-stale':'is-ready')+'"></span><strong>'+tr(c.stale?'Update recommended':'Reference available')+'</strong><span class="note">'+esc(date(c.importedAt))+'</span></div>'+
        '<dl class="account-import-metrics"><div><dt>'+tr('Players with a league')+'</dt><dd>'+num(c.total)+'</dd></div><div><dt>'+tr('Leagues')+'</dt><dd>'+num(c.tiers)+'</dd></div></dl>'+
        '<p class="note">'+esc(tr('Import date, not the source collection date.'))+'</p>'+
        (c.stale?'<p class="account-import-warning">'+tr('League reference older than 7 days; import a new file.')+'</p>':'');
}
export function importHistoryHtml(history=[]){
    if(!history.length)return '';
    return '<details class="account-import-history"><summary>'+tr('Import history')+' <span class="note">('+num(history.length)+')</span></summary><div class="account-history-scroll"><table><thead><tr><th scope="col">'+tr('Import date')+'</th><th scope="col">'+tr('Players with a league')+'</th></tr></thead><tbody>'+history.map(h=>'<tr><td>'+esc(date(h.fetched_at))+'</td><td>'+num(h.total)+'</td></tr>').join('')+'</tbody></table></div></details>';
}
export function renderClashSpotImport(root){
    root.innerHTML='<div class="account-section-head"><span class="account-section-icon">'+icons.reports+'</span><div><h2 class="card-title" id="clashspotTitle">'+tr('League reference · ClashSpot')+'</h2><p class="card-sub">'+tr('Shared reference for all player profiles')+'</p></div></div>'+
        '<div data-status class="account-reference-status" aria-live="polite"><p class="note">'+tr('Loading…')+'</p></div>'+
        '<div class="account-import-workflow"><h3>'+tr('Update reference')+'</h3><ol class="account-import-steps"><li><a href="https://clashspot.net/en/stats/players/home-village" target="_blank" rel="noopener noreferrer">'+tr('Open ClashSpot')+' ↗</a></li><li>'+tr('Open page source with Ctrl+U and save with Ctrl+S.')+'</li><li>'+tr('Select the saved HTML file below.')+'</li></ol>'+
        '<form class="account-import-form"><label class="account-file-picker"><input type="file" accept=".html,.htm,text/html" aria-describedby="clashspotFileHint" required><span class="account-file-icon">'+uploadIcon+'</span><span class="account-file-copy"><strong data-file-name>'+tr('Choose an HTML file')+'</strong><span class="note" id="clashspotFileHint">HTML / HTM · max. 2 MB</span></span><span class="btn account-file-button" aria-hidden="true">'+tr('Browse')+'</span></label><div class="account-import-actions"><p class="note">'+tr('Only aggregate statistics are stored.')+'</p><button class="btn btn-primary" type="submit" disabled>'+uploadIcon+tr('Import league reference')+'</button></div></form><p class="account-import-message note" role="status" aria-live="polite"></p></div><div data-history></div>';
    const form=root.querySelector('form'),file=form.querySelector('input'),button=form.querySelector('button'),message=root.querySelector('[role=status]'),summary=root.querySelector('[data-status]'),history=root.querySelector('[data-history]'),fileName=root.querySelector('[data-file-name]'),hint=root.querySelector('#clashspotFileHint');
    let busy=false,version=0;
    const feedback=(key,tone='')=>{message.textContent=key?tr(key):'';message.dataset.tone=tone;};
    const updateFile=()=>{
        const f=file.files[0],issue=fileIssue(f);
        fileName.textContent=f?.name||tr('Choose an HTML file');
        hint.textContent=f?num(f.size/1024,1)+' KB · HTML / HTM · max. 2 MB':'HTML / HTM · max. 2 MB';
        button.disabled=busy||!!issue;
        file.disabled=busy;
        file.setAttribute('aria-invalid',String(!!f&&!!issue));
        return issue;
    };
    const show=data=>{
        summary.innerHTML=importStatusHtml(data);
        const wasOpen=history.querySelector('details')?.open;
        history.innerHTML=importHistoryHtml(data.history);
        if(wasOpen&&history.querySelector('details'))history.querySelector('details').open=true;
    };
    const initial=version;
    fetch(endpoint,{cache:'no-store'}).then(async r=>{if(!r.ok)throw Error();const data=await r.json();if(version===initial)show(data);}).catch(()=>{if(version===initial)summary.innerHTML='<p class="note">'+tr('Data unavailable')+'</p>';});
    file.addEventListener('change',()=>{const issue=updateFile();feedback(file.files[0]&&issue?issue:'',issue&&file.files[0]?'error':'');});
    form.addEventListener('submit',async e=>{
        e.preventDefault();const f=file.files[0],issue=fileIssue(f);
        if(busy)return;
        if(issue){feedback(issue,'error');return;}
        busy=true;updateFile();feedback('Importing…');
        form.setAttribute('aria-busy','true');
        try{
            const r=await fetch(endpoint,{method:'POST',headers:{'Content-Type':'text/plain; charset=utf-8','X-Requested-With':'fetch'},body:f,cache:'no-store'});
            const data=await r.json();
            if(!r.ok){feedback(data.error||'Import failed','error');return;}
            version++;show(data);file.value='';feedback('League reference imported.','success');
        }catch{feedback('Import failed','error');}
        finally{busy=false;form.removeAttribute('aria-busy');updateFile();}
    });
}
