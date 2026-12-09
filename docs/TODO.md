# King of War Manager – Aufgaben

## Mehrwert: Kampfstärke optimieren (offen, 09.12.2026)

- [ ] CWL-Angriffe mindestens gleichwertig mit normalen CW-Angriffen bewerten (derzeit Faktor 0,35 im regulären Bewertungskontext).
- [ ] Zerstörungsgrad zusätzlich zu Sternen berücksichtigen (2 Sterne bei 99 % höher bewerten als 2 Sterne bei 55 %, Sterne weiterhin priorisieren).
- [ ] Defensive Stärke aus dem erfassten Dorfausbau berücksichtigen; fehlende Dorf-JSON-Daten neutral behandeln und als vorläufig kennzeichnen.
- [ ] Gewichtung von theoretischem Ausgangswert, Clanvergleich und persönlicher Angriffshistorie überprüfen. Persönliche Leistungen bei ausreichender Datenbasis stärker gewichten; kleine Stichproben abfedern.

### Umsetzung
Gemeinsamen Gegnerpool und Rathausabstände beibehalten; übrige Mehrwert-Kriterien nicht unbeabsichtigt ändern. Relevante Stellen: `public/js/member-value.js`, `public/js/matchup-history.js`, ggf. `worker/village-score.js`. UI-Erklärung aktualisieren und Regressionstests ergänzen. Zuerst im Preview testen, Live-Veröffentlichung erst nach Freigabe.
