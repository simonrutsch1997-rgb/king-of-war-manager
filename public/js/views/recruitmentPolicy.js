import {uiText} from '../i18n.js';
import {recruitmentPolicy} from '../recruitment-policy.js';
import {leagueDisplay} from '../league-display.js';
import {leagueAssets} from '../league-assets.js';
import {esc,num,leagueName,thImg} from '../util.js';
const tier=id=>id==null?'—':leagueDisplay({id,name:id===105000016?uiText("Hexe 16"):leagueAssets.get(id)?.name});
const rh=n=>n==null?'—':'<span class="recruit-rh"><img src="'+thImg(n)+'" alt="">TH '+n+'</span>';
const percent=n=>n==null?'—':num(n*100,0)+'%';
const meter=(n)=>n==null?'':'<div class="overview-meter"><i style="width:'+(n==null?0:Math.min(100,n*100))+'%"></i></div>';
export function recruitmentPolicyHtml(clan,roster,daily,reference=null){
    const p=recruitmentPolicy(clan,roster,daily,reference),raise=p.ready&&p.nextTH!=null;
    const recommendation=raise?p.nextTH:p.min;
    const status=!p.complete?uiText("Daten fehlen"):raise?uiText("TH anheben"):p.ready?uiText("Selektiv rekrutieren"):p.floor!=null&&(p.currentTier==null||p.currentTier<p.floor)?uiText("Liga prüfen"):uiText("Grenzen halten");
    const leagueAction=p.currentTier!=null&&p.targetTier!=null&&p.targetTier<=p.currentTier?uiText("Beibehalten"):p.floor!=null&&(p.currentTier==null||p.currentTier<p.floor)?uiText("Mindestliga prüfen"):p.ready?uiText("Mindestliga prüfen"):uiText("Recruiting-Ziel");
    const goal=(label,actual,target,coverage,action,coverageLabel=uiText("Kaderabdeckung"))=>`<div class="recruit-compare-row"><div class="recruit-goal-heading"><strong>${label}</strong><span class="note">${action}</span></div><div><span class="note">${uiText("Aktuell")}</span><strong>${actual}</strong></div><div><span class="note">${uiText("Empfohlen")}</span><strong>${target}</strong></div><div><span class="note">${coverageLabel}</span><strong>${percent(coverage)}</strong>${meter(coverage)}</div></div>`;
    return `<section class="card recruitment-policy dashboard-recruitment"><div class="card-head"><div><h2 class="card-title">${uiText("Rekrutierung")}</h2><p class="card-sub">${uiText("Aufnahmegrenzen · Empfehlung für neue Mitglieder")}</p></div><span class="badge ${raise?'warn':'draw'}">${status}</span></div>
    <div class="recruit-headline"><div><span class="note">${uiText("Freie Plätze")}</span><strong>${Math.max(0,50-p.n)}</strong><span class="note">${p.n} / 50 ${uiText("belegt")}</span>${meter(p.n/50)}</div><div><span class="note">${uiText("Ø TH")}</span><strong>${num(p.average,1)}</strong><span class="note">${uiText("Kader")}</span></div><div><span class="note">${uiText("Wachstum")}</span><strong class="${p.growth>0?'up':p.growth<0?'down':''}">${p.growth==null?'—':(p.growth>0?'+':'')+p.growth}</strong><span class="note">${uiText("Vergleich ≥ 14 Tage")}</span></div></div>
    <div class="recruit-compare">${goal('Min. TH',rh(p.min),rh(recommendation),p.thCoverage,raise?uiText("Anheben"):uiText("Halten"),(uiText("Abdeckung TH")+" ")+(p.nextTH??p.min??'—'))}${goal(uiText("Mindestliga"),tier(p.currentTier),tier(p.targetTier),p.tierCoverage,leagueAction)}</div>
    <div class="recruit-guidance"><strong>${raise?uiText("Empfohlene Maßnahme"): uiText("Einordnung")}</strong><p>${!p.complete?uiText("Mindestens 10 Mitglieder mit vollständigen TH-Daten erforderlich."):raise?uiText("Die nächste TH-Stufe wird von mindestens 50 % des Kaders erreicht. Beitritte nach 14 Tagen prüfen."):p.ready?uiText("Keine weitere TH-Stufe erfüllt derzeit die gewählte Kadergrenze."):uiText("TH-Grenze ab 40 Mitgliedern und stabiler Entwicklung oder ab 45 Mitgliedern verschärfen.")}</p><p class="note">Rangdaten: ${p.tierCount} / ${p.n} · ${p.floor!=null?(uiText("Strategische Mindestliga: Hexe 16.")+" "):''}${p.nextLeagueTH!=null?'CWL-Orientierung: '+esc(leagueName(p.nextLeague))+(" "+uiText("· Ø TH")+" ")+num(p.nextLeagueTH,1)+'.':''}</p><p class="note">${uiText("Orientierung an der stärkeren Hälfte des Kaders. Rangliga ist kein Nachweis für Angriffsqualität. Keine automatische Änderung im Spiel; bestehende Mitglieder sind nicht betroffen.")}</p></div></section>`;
}
export function recruitmentDashboardHtml(clan,roster,daily,reference=null){
    return recruitmentPolicyHtml(clan,roster,daily,reference);
}
