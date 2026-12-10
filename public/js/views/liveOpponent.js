import {esc,thImg,num} from '../util.js';
import {store} from '../store.js';
import {warAttackSlots,validCombatAttack} from '../combat-statistics.js';
import {offenseDetails,trackedPerformance} from '../scouting.js';

const cache=new Map();
const TTL=5*60*1000;
const metric=(label,value)=>`<div class="cw-profile-metric"><span class="note">${label}</span><strong>${value}</strong></div>`;
const percent=n=>Number.isFinite(n)?num(n*100,1)+'%':'—';
const valid=a=>validCombatAttack({stars:a?.stars,destruction:a?.destructionPercentage});
export function opponentWarContextHtml(war,enemy,fit,history=[]){
    const slots=warAttackSlots(war,war.opponent,{preparation:war.state==='preparation'});
    const remaining=slots.players?.find(m=>m.tag===enemy.tag)?.remaining;
    const attacks=(enemy.attacks||[]).filter(valid);
    const best=valid(enemy.bestOpponentAttack)?enemy.bestOpponentAttack:null;
    const historic=trackedPerformance(history.filter(w=>w.id!==war.id),war.opponent.tag).get(enemy.tag);
    const count=historic?.used||0;
    const target=new Map((war.clan.members||[]).map(m=>[m.tag,m]));
    return `<section class="cw-profile-section"><h3 class="card-title">Matchup und Kampfstand</h3>
    ${fit?`<div class="cw-profile-grid">${metric('Schwierigkeit',`<span class="badge ${esc(fit.tone)}">${esc(fit.label)}</span>`)}${metric('Dreisternechance',fit.pct==null?'—':num(fit.pct)+'%')}${metric('Erwartete Sterne',Number.isFinite(fit.mu)?num(fit.mu,2)+' ★':'—')}${metric('Rathausabstand',Number.isFinite(fit.d)?num(-fit.d)+' RH':'—')}</div><p class="note">Prognose für dieses konkrete Angriffsziel, kein beobachtetes Ergebnis.</p>`:''}
    <div class="cw-profile-grid">${metric('Angriffe erfasst',num(attacks.length))}${metric(war.state==='warEnded'?'Verpasste Angriffe':'Verbleibende Angriffe',remaining==null?'—':num(remaining))}${metric('Beste erlittene Sterne',best?num(best.stars)+' / 3':'—')}${metric('Beste erlittene Zerstörung',best?num(best.destructionPercentage,1)+'%':'—')}</div>
    ${attacks.length?`<div class="stack">${attacks.map(a=>`<div class="cw-profile-attack"><span>${esc(target.get(a.defenderTag)?.name||a.defenderTag||'—')} · RH ${target.get(a.defenderTag)?.townhallLevel??'—'}</span><strong>${num(a.stars)} ★ · ${num(a.destructionPercentage,1)}%</strong></div>`).join('')}</div>`:'<p class="note">Keine Angriffe erfasst.</p>'}</section>
    <section class="cw-profile-section"><h3 class="card-title">Historische Kampfleistung</h3><p class="note">Abgeschlossene, lokal erfasste CW/CWL-Auftritte in diesem Clan, ohne den ausgewählten Krieg.</p><div class="cw-profile-grid">${metric('Angriffe',count?num(count):'—')}${metric('Ø Sterne',count?num(historic.avgStars,2):'—')}${metric('Dreisternequote',percent(historic?.tripleRate))}${metric('Ø Zerstörung',count?num(historic.avgDestruction,1)+'%':'—')}</div>${historic?'<div class="cw-profile-grid">'+Object.entries(historic.matchups).map(([k,v])=>metric(k==='higher'?'Höheres RH':k==='same'?'Gleiches RH':'Niedrigeres RH',v.n?num(v.stars/v.n,2)+' ★ · '+num(v.n)+' Angr.':'—')).join('')+'</div>':'<p class="note">Keine belastbare Historie verfügbar.</p>'}</section>`;
}
export function opponentProfileHtml(p){
    const groups=[['Helden',p.heroes],['Truppen, Belagerungsmaschinen und Begleiter',p.troops],['Zauber',p.spells],['Heldenausrüstung',p.heroEquipment]];
    return `<div class="stack"><section class="cw-profile-section"><div class="row"><img class="th-img" src="${thImg(p.townHallLevel)}" alt=""><div class="min-w-0"><h3 class="card-title">${esc(p.name||p.tag)}</h3><p class="note">${esc(p.tag)} · Live-RH ${esc(p.townHallLevel)} · ${esc(p.clan?.name||'—')} · ${esc(p.league||'Liga unbekannt')}</p></div></div><p class="note">${p.demo?'Simulierte Demodaten':p.snapshot?'Gespeicherter Test-Datenstand':'Live-Profil'} · ${esc(p.fetchedAt?new Date(p.fetchedAt).toLocaleString('de-DE'):'Zeitpunkt unbekannt')}</p><h3 class="card-title">Offensiver Ausbaugrad</h3>${offenseDetails(p.offense?{...p.offense,fetchedAt:p.fetchedAt}:null)}<p class="note">Der Ausbaugrad beschreibt die Offensive, nicht die Verteidigungsstärke der Basis.</p></section><section class="cw-profile-section"><h3 class="card-title">Ausrüstungs- und Truppendetails</h3>${groups.map(([label,rows])=>`<details class="card cw-profile-levels"><summary class="card-title">${label} <span class="note">· ${rows?.length??0} Einträge</span></summary><div class="opponent-levels">${rows?.length?rows.map(r=>`<div><span>${esc(r.name)}</span><strong>Lv. ${esc(r.level)} / ${esc(r.maxLevel??'—')}</strong></div>`).join(''):'<p class="note">Keine Daten verfügbar.</p>'}</div></details>`).join('')}</section></div>`;
}
export function openLiveOpponent(war,tag,fit){
    const enemy=war.opponent.members.find(m=>m.tag===tag);
    if(!enemy)return;
    const dialog=document.createElement('dialog');
    dialog.className='live-opponent-dialog card';
    const history=[...(store.wars||[]),...(store.cwl||[]).flatMap(s=>s.wars||[])];
    dialog.innerHTML=`<div class="card-head"><div class="row"><img class="th-img" src="${thImg(enemy.townhallLevel)}" alt=""><div class="min-w-0"><h2 class="card-title">#${esc(enemy.mapPosition)} · ${esc(enemy.name)}</h2><p class="note">Gegnerprofil · Kriegs-RH ${esc(enemy.townhallLevel)} · ${esc(war.opponent.name||'—')}</p></div></div><button class="btn" type="button" data-close>Schließen</button></div><div class="stack">${opponentWarContextHtml(war,enemy,fit,history)}<div data-live-body aria-live="polite">Live-Profil wird geladen …</div></div>`;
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
