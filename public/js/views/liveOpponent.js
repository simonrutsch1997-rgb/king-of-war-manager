import {esc,thImg,num} from '../util.js';
import {offenseDetails} from '../scouting.js';

const cache=new Map();
const TTL=5*60*1000;
export function opponentProfileHtml(p){
    const groups=[['Helden',p.heroes],['Truppen, Belagerungsmaschinen und Begleiter',p.troops],['Zauber',p.spells],['Heldenausrüstung',p.heroEquipment]];
    return `<div class="stack"><div class="row"><img class="th-img" src="${thImg(p.townHallLevel)}" alt=""><div><h3 class="card-title">${esc(p.name||p.tag)}</h3><p class="note">${esc(p.tag)} · RH ${esc(p.townHallLevel)} · ${esc(p.clan?.name||'—')} · ${esc(p.league||'Liga unbekannt')}</p></div></div><p class="note">${p.demo?'Simulierte Demodaten':'Live-Profil'} · ${esc(new Date(p.fetchedAt).toLocaleString('de-DE'))}</p><section><h3 class="card-title">Ausbaugrad und Rush-Einschätzung</h3>${offenseDetails(p.offense?{...p.offense,fetchedAt:p.fetchedAt}:null)}</section>${groups.map(([label,rows])=>`<details class="card"><summary class="card-title">${label}</summary><div class="opponent-levels">${rows?.length?rows.map(r=>`<div><span>${esc(r.name)}</span><strong>Lv. ${esc(r.level)} / ${esc(r.maxLevel??'—')}</strong></div>`).join(''):'<p class="note">Keine Daten verfügbar.</p>'}</div></details>`).join('')}<p class="note">Verteidigungsgebäude und Fallen sind über die Spieler-API nicht verfügbar. Die Kriegswertung basiert weiterhin auf dem Kriegsstand und der Angriffshistorie.</p></div>`;
}
export function openLiveOpponent(war,tag,fit){
    const enemy=war.opponent.members.find(m=>m.tag===tag);
    if(!enemy)return;
    const dialog=document.createElement('dialog');
    dialog.className='live-opponent-dialog card';
    const best=enemy.bestOpponentAttack;
    dialog.innerHTML=`<div class="card-head"><h2 class="card-title">Gegnerprofil · #${esc(enemy.mapPosition)}</h2><button class="btn" type="button" data-close>Schließen</button></div><div class="stack"><p class="note">${esc(enemy.name)} · RH ${esc(enemy.townhallLevel)} · ${best?num(best.stars)+'★ / '+num(best.destructionPercentage)+'% beste Verteidigung':'Kein Verteidigungsergebnis erfasst'} ${fit?' · '+esc(fit.label)+' '+esc(fit.odds):''}</p><div data-live-body aria-live="polite">Live-Profil wird geladen …</div></div>`;
    document.body.append(dialog);
    dialog.addEventListener('close',()=>dialog.remove(),{once:true});
    dialog.querySelector('[data-close]').onclick=()=>dialog.close();
    dialog.showModal();
    const body=dialog.querySelector('[data-live-body]');
    const key=war.id+'|'+tag;
    async function load(){
        body.textContent='Live-Profil wird geladen …';
        try{
            let entry=cache.get(key);
            if(!entry||entry.until<=Date.now()){
                const res=await fetch('api/scouting/live-opponent/'+encodeURIComponent(tag)+'?'+new URLSearchParams({war:war.id}),{cache:'no-store'});
                if(!res.ok)throw Error();
                entry={profile:await res.json(),until:Date.now()+TTL};
                cache.set(key,entry);
                setTimeout(()=>{if(cache.get(key)===entry)cache.delete(key);},TTL);
            }
            if(dialog.isConnected)body.innerHTML=opponentProfileHtml(entry.profile);
        }catch{if(dialog.isConnected){body.innerHTML='<p class="note">Live-Profil momentan nicht verfügbar.</p><button class="btn" type="button">Erneut versuchen</button>';body.querySelector('button').onclick=load;}}
    }
    void load();
}
