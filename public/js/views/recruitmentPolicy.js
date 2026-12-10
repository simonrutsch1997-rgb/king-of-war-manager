import {recruitmentPolicy} from '../recruitment-policy.js';
import {leagueDisplay} from '../league-display.js';
import {leagueAssets} from '../league-assets.js';
import {esc,num,leagueName} from '../util.js';
const tier=id=>id==null?'—':leagueDisplay({id,name:id===105000016?'Hexe 16':leagueAssets.get(id)?.name});
export function recruitmentPolicyHtml(clan,roster,daily,reference=null){
    const p=recruitmentPolicy(clan,roster,daily,reference);
    const raise=p.ready&&p.nextTH!=null;
    const status=!p.complete?'Datenbasis unvollständig':raise?'Rathausgrenze anheben':p.ready?'Selektiv rekrutieren':p.floor!=null?'Wachstumsziel verfolgen':'Voraussetzungen vorerst halten';
    const leagueAction=p.currentTier!=null&&p.targetTier!=null&&p.targetTier<=p.currentTier?'Aktuelle Ligagrenze beibehalten':p.floor!=null&&(p.currentTier==null||p.currentTier<p.floor)?'Mindestens Hexe 16 jetzt ansetzen':p.ready?'Als Mindestliga prüfen':'Als Recruiting-Ziel vormerken';
    return `<section class="card recruitment-policy"><div class="card-head"><div><h2 class="card-title">Recruiting · Eintrittsvoraussetzungen</h2><p class="card-sub">Empfehlung für neue Mitglieder auf Basis des aktuellen Kaders</p></div><span class="badge ${raise?'warn':''}">${status}</span></div>
    <div class="recruitment-policy-grid">
    <div class="kpi"><p class="kpi-label">Rathaus · aktuell → Empfehlung</p><p class="kpi-value">${p.min==null?'—':'RH '+p.min} → ${p.min==null?'—':'RH '+(raise?p.nextTH:p.min)}</p><p class="kpi-sub">Kader Ø RH ${num(p.average,1)} · ${p.thCoverage==null?'—':num(p.thCoverage*100,0)+' % erfüllen die betrachtete Grenze'}</p></div>
    <div class="kpi"><p class="kpi-label">Spielerliga · Recruiting-Ziel</p><p class="kpi-value">${tier(p.targetTier)}</p><p class="kpi-sub">${p.targetTier==null?'Nicht genügend vergleichbare Rangligen':leagueAction+(p.tierCoverage==null?' · Kadervergleich nicht verfügbar':' · '+num(p.tierCoverage*100,0)+' % des Kaders erreichen das Ziel')}</p><p class="note">Aktuelle Ligagrenze: ${p.currentTier==null?'nicht übermittelt':tier(p.currentTier)}</p></div>
    <div class="kpi"><p class="kpi-label">Zeitpunkt</p><p class="kpi-value">${p.ready?'Jetzt prüfen':p.floor!=null&&(p.currentTier==null||p.currentTier<p.floor)?'Mindestliga prüfen / RH halten':'Abwarten'}</p><p class="kpi-sub">${p.n}/50 Mitglieder · ${p.growth==null?'kein Vergleich über mindestens 14 Tage':(p.growth>0?'+':'')+p.growth+' Mitglieder seit Vergleichssnapshot'}</p></div></div>
    <p class="note">${!p.complete?'Mindestens 10 Mitglieder mit vollständigen Rathausdaten erforderlich.':raise?'Die nächste Rathausstufe wird bereits von mindestens 50 % des Kaders erreicht. Erhöhe schrittweise und prüfe die Beitritte nach 14 Tagen.':p.ready?'Keine weitere Rathausstufe erfüllt derzeit die gewählte Kadergrenze.':'Rathausgrenze erst ab 40 Mitgliedern und stabiler Entwicklung oder ab 45 Mitgliedern verschärfen. Die strategische Mindestliga gilt unabhängig davon.'} ${p.nextLeagueTH!=null?'CWL-Orientierung: '+esc(leagueName(p.nextLeague))+' · Referenz Ø RH '+num(p.nextLeagueTH,1)+'.':''}</p>
    <p class="note">Wachstumsstrategie: Orientierung an der stärkeren Hälfte des Kaders; eine festgelegte strategische Mindestliga wird nicht unterschritten. Rangliga ist kein Nachweis für Angriffsqualität. Die Empfehlung ändert keine Spieleinstellungen und gilt nicht für bestehende Mitglieder.</p></section>`;
}
