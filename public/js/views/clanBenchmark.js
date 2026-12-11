import {cwlLeagueIcon} from '../cwl-league-assets.js';
import {t as tr} from '../i18n.js';
import {esc,num,leagueName,fmtSeason} from '../util.js';
import {store,members} from '../store.js';
import {benchmarkComparison,latestCwlLineup,recordedCombat} from '../clan-benchmark.js';
const crest=(name,size=32)=>{const src=cwlLeagueIcon(name);return src?`<img class="benchmark-league-icon" src="${esc(src)}" width="${size}" height="${size}" alt="" loading="lazy">`:'';};
const leagueLabel=(name,size)=>`<span class="benchmark-league-label">${crest(name,size)}<span>${esc(leagueName(name))}</span></span>`;
const leagueNames=['Bronze','Silver','Gold','Crystal','Master','Champion','Titan'].flatMap(n=>['III','II','I'].map(r=>n+' League '+r)).concat('Legend League');
const canonical=s=>String(s??'').trim().toLowerCase().replace(/\s+league\s+/,' ').replace(/\b3\b/g,'iii').replace(/\b2\b/g,'ii').replace(/\b1\b/g,'i');
const valueText=(value,digits,suffix='')=>Number.isFinite(value)?num(value,digits)+suffix:'—';
const pct=(value,max)=>Math.min(100,Math.max(0,100*value/max));
export function benchmarkGauge({label,own,current,next,max,digits=1,suffix='',coverage='',description=''}){
    const fmt=v=>valueText(v,digits,suffix);
    const marker=(v,kind)=>Number.isFinite(v)?`<i class="benchmark-gauge-marker ${kind}" style="left:${pct(v,max)}%" aria-hidden="true"></i>`:'';
    return `<div class="benchmark-gauge"><div class="benchmark-gauge-head"><span>${esc(label)}</span><strong>${fmt(own)}${coverage?`<small class="note"> · ${esc(coverage)}</small>`:''}</strong></div><div class="benchmark-gauge-track" role="img" aria-label="${esc(label+': Unser Clan '+fmt(own)+', aktuelle Liga '+fmt(current)+', nächste Liga '+fmt(next))}">${Number.isFinite(own)?`<span class="benchmark-gauge-fill" style="width:${pct(own,max)}%"></span>`:''}${marker(current,'current')}${marker(next,'next')}</div><div class="benchmark-gauge-reference"><span>Aktuelle Liga: ${fmt(current)}</span><span>Nächste Liga: ${fmt(next)}</span></div>${description?'<small class="note benchmark-gauge-description">'+esc(description)+'</small>':''}</div>`;
}
export function benchmarkHtml(reference,clan,roster,lineup,scope,wars,archiveWars=[]){
    const league=clan.warLeague?.name,selected=scope==='lineup'?lineup?.clan.members||[]:roster;
    const {mean,actual}=benchmarkComparison(reference,league,selected);
    const order=leagueNames.findIndex(name=>canonical(name)===canonical(league)),nextName=order>=0?leagueNames[order+1]:null;
    const next=reference?.leagues?.find(r=>canonical(r.name)===canonical(nextName));
    const combat=recordedCombat(wars,clan.tag,'cwl',archiveWars);
    const now=Date.now(),profiles=store.matchupProfiles||[];
    const offense=selected.map(m=>profiles.filter(p=>p.tag===m.tag&&p.th===(m.townHallLevel??m.townhallLevel)&&Number.isFinite(p.score)&&Date.parse(p.at)<=now&&now-Date.parse(p.at)<=6*86400000).sort((a,b)=>Date.parse(b.at)-Date.parse(a.at))[0]?.score).filter(Number.isFinite);
    const ownOffense=offense.length?offense.reduce((a,b)=>a+b,0)/offense.length:null;
    const scale=Math.max(19,mean||0,actual?.meanTH||0,next?.meanTH||0);
    return `<div class="benchmark-head benchmark-mockup-head"><div><h2 class="card-title">Clanbenchmark</h2><p class="card-sub">Vergleich mit Clans derselben und der nächsthöheren Kriegsliga</p></div><div class="seg" data-benchmark-scope><button type="button" data-value="clan" aria-pressed="${scope==='clan'}">${tr('Whole clan')}</button><button type="button" data-value="lineup" aria-pressed="${scope==='lineup'}" ${lineup?'':'disabled'}>${tr('CWL lineup')}</button></div></div>
    <div class="benchmark-league-pair"><div><span class="note">Aktuelle Liga</span><strong>${league?leagueLabel(league,24):'—'}</strong></div><div><span class="note">Nächsthöhere Liga</span><strong>${nextName?leagueLabel(nextName,24):order===leagueNames.length-1?'Höchste Liga erreicht':'—'}</strong></div></div>
    <div class="benchmark-gauges">
    ${benchmarkGauge({label:'Ø Rathausstufe',own:mean,current:actual?.meanTH,next:next?.meanTH,max:scale})}
    ${benchmarkGauge({label:'Offensiv-Fortschritt',own:ownOffense,current:actual?.offense,next:next?.offense,max:100,suffix:'%',coverage:offense.length?offense.length+'/'+selected.length+' Spieler':'',description:'Ausbau von Helden, Truppen, Zaubern und Begleitern gegenüber dem Maximum der vorherigen Rathausstufe. Ausrüstung und Verteidigung zählen nicht. Ligareferenz nur bei vorhandenen Vergleichsdaten.'})}
    ${benchmarkGauge({label:'Ø Sterne je CWL-Angriff',own:combat.stars,current:actual?.stars,next:next?.stars,max:3,digits:2,suffix:' ★',description:'Historische Angriffe des gesamten Clans; der Kader-Umschalter verändert nur Rathaus und Offensive.'})}
    </div><div class="benchmark-gauge-legend"><span><i class="own"></i>Eigener Wert</span><span><i class="current"></i>Ø aktuelle Liga</span><span><i class="next"></i>Nächste Liga</span></div>
    <p class="note benchmark-gauge-source">${reference?esc(fmtSeason(reference.season))+(reference.format?' · '+reference.format+' vs '+reference.format:'')+' · Importierte Ligareferenz':'Keine Ligareferenz importiert.'} · Ø Sterne: gespeicherte CWL-Angriffe des Clans, unabhängig vom gewählten Kader. Fehlende Referenzen werden nicht geschätzt.</p>`;
}
export function mountClanBenchmark(root,onReference=()=>{}){
    let alive=true,reference=null,scope='clan';
    const lineup=latestCwlLineup(store.wars,store.clan.tag);
    const draw=()=>{if(alive)root.innerHTML=benchmarkHtml(reference,store.clan,members(),lineup,scope,[...store.wars,...store.cwl.flatMap(s=>s.wars||[])],store.archiveWars);};
    draw();
    root.addEventListener('click',e=>{const b=e.target.closest('[data-benchmark-scope] button');if(!b||b.disabled)return;scope=b.dataset.value;draw();});
    fetch('api/clan-benchmark',{cache:'no-store'}).then(r=>r.ok?r.json():null).then(data=>{if(alive){reference=data?.reference||null;draw();onReference(reference);}}).catch(()=>{});
    return ()=>{alive=false;};
}
