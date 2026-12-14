import {store} from '../store.js';
import {missedCwlRounds} from '../cwl-planner.js';
import {uiText} from '../i18n.js';
import {bonusBudget,bonusDefaults,rankBonuses} from '../cwl-bonus.js';
import {esc,prefs,thImg,num} from '../util.js';
import {cwlStandings} from '../stats.js';
import {kpi} from '../ui.js';
import {leagueDisplay} from '../league-display.js';

export function mountBonusDashboard(root,season,tag,admin){
    const key='cwlBonus:'+tag+':'+season.season.slice(0,7);
    let config={...bonusDefaults,...(admin?prefs.get(key+':rules',{}):{})};
    let summary=[];
    const budget=bonusBudget(season,tag);
    const standings=cwlStandings(season),placement=standings.findIndex(c=>c.tag===tag)+1;
    const render=()=>{
        const misses=missedCwlRounds(season,tag,{...store.warPlans?.availability,limit:0});
        const ranked=rankBonuses(summary.map(p=>({...p,missed:misses[p.tag]?.length||0})),budget.total,config);
        const limit=budget.secured??0;
        const recommended=ranked.filter(p=>p.eligible).slice(0,limit).map(p=>p.tag);
        const attacks=summary.reduce((s,p)=>s+p.attacks,0),stars=summary.reduce((s,p)=>s+p.stars,0),missed=summary.reduce((s,p)=>s+p.missed,0),slots=summary.reduce((s,p)=>s+p.wars,0);
        const unknown=summary.reduce((s,p)=>s+(p.unknown||0),0),pending=slots-attacks-missed-unknown;
        const row=(p,i)=>`<tr class="${recommended.includes(p.tag)?'highlight':''}"><td class="num">${i+1}</td><td><div class="cell-player"><img src="${thImg(p.th)}" alt="TH ${p.th}"><a href="#/members/${encodeURIComponent(p.tag.slice(1))}">${esc(p.name)}</a></div></td><td class="num"><b>${num(p.bonusScore,1)}</b><div class="cwl-bonus-track"><i style="width:${p.bonusScore}%"></i></div></td><td class="num">${p.wars}/${budget.total}</td><td class="num">${p.stars}</td><td class="num">${p.attacks?num(p.stars/p.attacks,2):'—'}</td><td class="num">${p.missed}</td><td>${recommended.includes(p.tag)?("<span class=\"badge win\">"+uiText("Bonus empfohlen")+"</span>"):p.eligible?uiText("Nachrücker"):'<span class="muted">'+(p.missed&&config.excludeMissed?uiText("Nichtangriff"):uiText("Zu wenige Angriffe"))+'</span>'}</td></tr>`;
        root.innerHTML=`<section class="card cwl-forecast-section"><div class="card-head"><div><h2 class="card-title">${uiText("Mitgliederleistung")}</h2><p class="card-sub">${uiText("Tatsächliche Aufstellungen und Angriffsergebnisse ·")} ${budget.ended}/${budget.total} ${uiText("Kriegstage abgeschlossen")}</p></div></div><div class="cwl-bonus-kpis">${kpi(uiText("Eingesetzte Spieler"),summary.length)}${kpi(uiText("Angriffe"),attacks+'/'+slots,pending+(" "+uiText("noch offen"))+(unknown?' · '+unknown+(" "+uiText("unbekannt")):''))}${kpi(uiText("Ø Sterne pro Angriff"),attacks?num(stars/attacks,2):'—',stars+(" "+uiText("Sterne insgesamt")))}${kpi(uiText("Nichtangriffe"),missed,missed?uiText("Abgeschlossene Kriegstage"):uiText("Keine versäumten Angriffe"),missed?'down':'up')}</div></section>
        ${admin?`<section class="card cwl-forecast-section"><div class="card-head"><div><h2 class="card-title">${uiText("Ligabonus")}</h2><p class="card-sub">${budget.league?leagueDisplay(budget.league,'cwl',24):uiText("Saisonliga unbekannt")} · ${budget.size?budget.size+' vs '+budget.size:uiText("CWL-Größe unbekannt")} · ${placement?(uiText("Tabellenplatz")+" ")+placement:uiText("Platzierung unbekannt")}</p></div><span class="badge ${budget.complete?'win':'prep'}">${budget.complete?uiText("Saison beendet"):uiText("Vorläufig")}</span></div><div class="cwl-bonus-kpis">${kpi(budget.complete?uiText("Verfügbare Boni"):uiText("Gesicherte Boni"),budget.secured??'—',budget.base!=null?budget.base+' Grundboni + '+budget.wins+(" "+uiText("Siege")):uiText("Liga- oder Formatdaten fehlen"))}${kpi(uiText("Maximal mögliche Boni"),budget.max??'—',budget.complete?uiText("Endgültig"):uiText("Bei Sieg in allen verbleibenden Kriegen"))}${kpi(uiText("Medaillen je Bonus"),budget.medals??'—')}${kpi(uiText("Empfohlene Empfänger"),recommended.length+'/'+(budget.secured??'—'),uiText("Automatische Leistungswertung"))}</div>
        <p class="note">${uiText("Die Anzahl der Zusatzboni ergibt sich aus der Saisonliga, CWL-Größe und gewonnenen Kriegen. Die Tabellenplatzierung beeinflusst die regulären Ligamedaillen, nicht die Anzahl der Bonuspakete.")}</p>
        ${admin?`<details class="disclosure"><summary>${uiText("Bonusregeln konfigurieren")}</summary><div class="weights">${[['quality',uiText("Angriffsqualität")],['appearances',uiText("Aufstellungen")],['stars',uiText("Gesamtsterne")],['reliability',uiText("Zuverlässigkeit")],['minAttacks',uiText("Mindestangriffe")]].map(([k,l])=>`<label>${l}<input class="input input-num" type="number" min="0" max="${k==='minAttacks'?7:100}" step="1" data-bonus-rule="${k}" value="${esc(config[k])}"></label>`).join('')}<label><input type="checkbox" data-bonus-missed ${config.excludeMissed?'checked':''}> ${uiText("Nichtangriff schließt von Empfehlung aus")}</label></div><p class="note">${uiText("Qualität: 65 % Sterne pro Angriff, 20 % Zerstörung, 15 % Leistung relativ zum TH-Matchup. Gewichte werden auf 100 % normiert. Stammspieler haben keinen Sonderstatus.")}</p><button class="btn" data-bonus-reset>${uiText("Standardregeln")}</button></details>`:''}
        <div class="table-wrap"><table class="table"><thead><tr><th class="num">#</th><th>${uiText("Spieler")}</th><th class="num">${uiText("Bonus-Score")}</th><th class="num">${uiText("Einsätze")}</th><th class="num">${uiText("Sterne")}</th><th class="num">${uiText("Ø Sterne")}</th><th class="num">${uiText("Nichtangriffe")}</th><th>Status</th></tr></thead><tbody>${ranked.map(row).join('')}</tbody></table></div>${!ranked.length?("<p class=\"note\">"+uiText("Noch keine tatsächlichen Aufstellungen vorhanden.")+"</p>"):''}
        <p class="note">${uiText("Bonusregeln gelten lokal für diese Saison. Entschuldigte Angriffe bleiben in der Statistik, zählen aber nicht zum Bonusausschluss. Die Vergabe erfolgt im Spiel.")}</p></section>`:''}`;
        root.querySelectorAll('[data-bonus-rule]').forEach(i=>i.addEventListener('change',()=>{config[i.dataset.bonusRule]=Math.max(0,Math.min(Number(i.max),Math.round(Number(i.value)||0)));saveRules();}));
        root.querySelector('[data-bonus-missed]')?.addEventListener('change',e=>{config.excludeMissed=e.target.checked;saveRules();});
        root.querySelector('[data-bonus-reset]')?.addEventListener('click',()=>{config={...bonusDefaults};saveRules();});
    };
    const saveRules=()=>{prefs.set(key+':rules',config);render();};
    return data=>{summary=data;render();};
}
