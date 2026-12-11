import {recruitmentPolicy} from '../recruitment-policy.js';
import {leagueDisplay} from '../league-display.js';
import {leagueAssets} from '../league-assets.js';
import {esc,num,leagueName} from '../util.js';
const tier=id=>id==null?'—':leagueDisplay({id,name:id===105000016?'Hexe 16':leagueAssets.get(id)?.name});
const rh=n=>n==null?'—':'RH '+n;
const percent=n=>n==null?'—':num(n*100,0)+'%';
const meter=(n)=>n==null?'':'<div class="overview-meter"><i style="width:'+(n==null?0:Math.min(100,n*100))+'%"></i></div>';
export function recruitmentPolicyHtml(clan,roster,daily,reference=null){
    const p=recruitmentPolicy(clan,roster,daily,reference),raise=p.ready&&p.nextTH!=null;
    const recommendation=raise?p.nextTH:p.min;
    const status=!p.complete?'Daten fehlen':raise?'RH anheben':p.ready?'Selektiv rekrutieren':p.floor!=null&&(p.currentTier==null||p.currentTier<p.floor)?'Liga prüfen':'Grenzen halten';
    const leagueAction=p.currentTier!=null&&p.targetTier!=null&&p.targetTier<=p.currentTier?'Beibehalten':p.floor!=null&&(p.currentTier==null||p.currentTier<p.floor)?'Mindestliga prüfen':p.ready?'Mindestliga prüfen':'Recruiting-Ziel';
    const goal=(label,actual,target,coverage,action,coverageLabel='Kaderabdeckung')=>`<div class="recruit-goal"><div class="card-head"><h3 class="card-title">${label}</h3><span class="badge draw">${action}</span></div><div class="recruit-goal-values"><div><span class="note">Aktuell</span><strong>${actual}</strong></div><span class="muted" aria-hidden="true">→</span><div><span class="note">Ziel</span><strong>${target}</strong></div></div><div class="recruit-coverage"><span>${coverageLabel}</span><strong>${percent(coverage)}</strong></div>${meter(coverage)}</div>`;
    return `<section class="card recruitment-policy dashboard-recruitment"><div class="card-head"><div><h2 class="card-title">Rekrutierung</h2><p class="card-sub">Aufnahmegrenzen · Empfehlung für neue Mitglieder</p></div><span class="badge ${raise?'warn':'draw'}">${status}</span></div>
    <div class="recruit-headline"><div><span class="note">Freie Plätze</span><strong>${Math.max(0,50-p.n)}</strong><span class="note">${p.n} / 50 belegt</span>${meter(p.n/50)}</div><div><span class="note">Ø Rathaus</span><strong>${num(p.average,1)}</strong><span class="note">Kader</span></div><div><span class="note">Wachstum</span><strong class="${p.growth>0?'up':p.growth<0?'down':''}">${p.growth==null?'—':(p.growth>0?'+':'')+p.growth}</strong><span class="note">Vergleich ≥ 14 Tage</span></div></div>
    <div class="recruit-goals">${goal('Rathaus',rh(p.min),rh(recommendation),p.thCoverage,raise?'Anheben':'Halten','Abdeckung '+rh(p.nextTH??p.min))}${goal('Spielerliga',tier(p.currentTier),tier(p.targetTier),p.tierCoverage,leagueAction)}</div>
    <div class="recruit-guidance"><strong>${raise?'Nächster Schritt': 'Einordnung'}</strong><p>${!p.complete?'Mindestens 10 Mitglieder mit vollständigen Rathausdaten erforderlich.':raise?'Die nächste Rathausstufe wird von mindestens 50 % des Kaders erreicht. Beitritte nach 14 Tagen prüfen.':p.ready?'Keine weitere Rathausstufe erfüllt derzeit die gewählte Kadergrenze.':'Rathausgrenze ab 40 Mitgliedern und stabiler Entwicklung oder ab 45 Mitgliedern verschärfen.'}</p><p class="note">Rangdaten: ${p.tierCount} / ${p.n} · ${p.floor!=null?'Strategische Mindestliga: Hexe 16. ':''}${p.nextLeagueTH!=null?'CWL-Orientierung: '+esc(leagueName(p.nextLeague))+' · Ø RH '+num(p.nextLeagueTH,1)+'.':''}</p><p class="note">Orientierung an der stärkeren Hälfte des Kaders. Rangliga ist kein Nachweis für Angriffsqualität. Keine automatische Änderung im Spiel; bestehende Mitglieder sind nicht betroffen.</p></div></section>`;
}
export function recruitmentDashboardHtml(clan,roster,daily,reference=null){
    return recruitmentPolicyHtml(clan,roster,daily,reference);
}
