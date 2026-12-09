# King of War Manager – Aufgaben

## Mehrwert: Kampfstärke optimieren (offen, 09.12.2026)

- [ ] CWL-Angriffe mindestens gleichwertig mit normalen CW-Angriffen bewerten (derzeit Faktor 0,35 im regulären Bewertungskontext).
- [ ] Zerstörungsgrad zusätzlich zu Sternen berücksichtigen (2 Sterne bei 99 % höher bewerten als 2 Sterne bei 55 %, Sterne weiterhin priorisieren).
- [ ] Defensive Stärke aus dem erfassten Dorfausbau berücksichtigen; fehlende Dorf-JSON-Daten neutral behandeln und als vorläufig kennzeichnen.
- [ ] Gewichtung von theoretischem Ausgangswert, Clanvergleich und persönlicher Angriffshistorie überprüfen. Persönliche Leistungen bei ausreichender Datenbasis stärker gewichten; kleine Stichproben abfedern.

### Umsetzung
Gemeinsamen Gegnerpool und Rathausabstände beibehalten; übrige Mehrwert-Kriterien nicht unbeabsichtigt ändern. Relevante Stellen: `public/js/member-value.js`, `public/js/matchup-history.js`, ggf. `worker/village-score.js`. UI-Erklärung aktualisieren und Regressionstests ergänzen. Zuerst im Preview testen, Live-Veröffentlichung erst nach Freigabe.


## Score: Datenbasis, Übergangsfristen und Inaktivität (offen, 10.12.2026)

- [ ] Für Kampfstärke, CW-/CWL-Teilnahme und Angriffszuverlässigkeit bei fehlenden eigenen Trackingdaten verfügbare historische Werte übernehmen.
- [ ] Bei 1–4 eigenen gültigen Messwerten die eigenen mit den historischen Werten verrechnen. Ab 5 eigenen gültigen Messwerten ausschließlich die eigenen Trackingwerte für das jeweilige Attribut verwenden. Die genaue Mischgewichtung und Definition eines gültigen Messwerts je Attribut vor Umsetzung festlegen.
- [ ] Nach 3 Wochen ohne Teilnahme an einem CW oder einer CWL die drei betreffenden Score-Attribute auf 0 setzen, auch wenn historische Werte vorhanden sind.
- [ ] Überfallwochenende: Bei fehlenden Daten den Zustand „Keine Daten“ maximal 2 Wochen bestehen lassen. Falls in dieser Zeit keine neuen Daten hinzukommen, den betreffenden Score-Wert auf 0 setzen.
- [ ] Allgemeine Obergrenze: Maximal 1 Monat nach Clanbeitritt darf ein einzelnes Score-Attribut auf „Keine Daten“ stehen. Danach weiterhin fehlende Attribute einzeln auf 0 setzen. Kürzere attributspezifische Fristen haben Vorrang.
- [ ] CG: Nach einem Monat ohne Teilnahme den CG-Score auf 0 setzen.

### Umsetzung und offene Detailfragen
Nullsetzungen betreffen die Score-Berechnung, nicht das Löschen historischer Rohdaten. Neue gültige Daten sollen eine erneute Bewertung ermöglichen. Fristbeginn bei fehlender Historie (Beitritt) bzw. bei bestehender Historie (letzte Teilnahme), Umgang mit API-/Trackingausfällen, nicht stattgefundenen Events und nicht für Kriege aufgestellten Spielern sowie Kalender- versus 30-Tage-Monat vor Umsetzung prüfen. Die Fristen und der Übergang bei fünf eigenen Werten sollen pro Attribut nachvollziehbar sein. Fehlende Daten von tatsächlich gemessener Null unterscheiden. UI-Erklärung und Tests für Grenzfälle ergänzen.

## UI und Reporting (offen, 10.12.2026)

- [ ] „Mehrwert“ / „Mehrwertscore“ in der gesamten sichtbaren UI in „Score“ umbenennen, einschließlich Überschriften, Sortierung, Gewichtung und Erklärungen. Bestehende Gastzugriffsbeschränkung beibehalten; interne Datenstruktur nicht unnötig ändern.
- [ ] Im Übersicht-Dashboard unter „Leistungsverlauf“ die CWL-Angriffsquote zusätzlich zur bestehenden CW-Angriffsquote anzeigen. CW und CWL getrennt ausweisen und die bestehende Definition der Angriffsquote verwenden.

Alle Änderungen zuerst im Preview testen; keine Live-Veröffentlichung ohne Freigabe.


## Administratoren: Anmeldestatus und personenbezogene Rollen (offen, 10.12.2026)

- [ ] Den Tool-Anmeldestatus („angemeldet“, „ausstehend“, „Keine Daten“) ausschließlich Administratoren anzeigen. Für reguläre Member und Gäste vollständig ausblenden; die zugrunde liegenden Statusdaten auch serverseitig nur für Administratoren freigeben.
- [ ] Im Administrator-Modus in jedem Spielerprofil eine Aktion „Zum Administrator ernennen“ bereitstellen, die ausschließlich berechtigte Administratoren ausführen können.
- [ ] Die Administratorrolle dauerhaft mit dem verifizierten Spieler-Tag verknüpfen. Wenn der ernannte Spieler sich regulär mit seiner Dorf-JSON und seinem eigenen gültigen Spieler-API-Token anmeldet, erhält er automatisch dieselben Administratorrechte wie im bestehenden Administrator-Modus, ohne ein separates Admin-Passwort zu benötigen.
- [ ] Rollen serverseitig prüfen und speichern; weder eine selbst eingereichte JSON noch ein clientseitiger Rollenwert darf allein Administratorrechte verleihen. Berechtigungen bei Login und geschützten API-Aufrufen anhand der verifizierten Spieleridentität prüfen.

### Ergänzende Umsetzungsvorschläge
Eine Aktion zum Entziehen der Administratorrechte vorsehen, Rollenänderungen protokollieren und den bestehenden Hauptadministrator vor versehentlicher Aussperrung schützen. Umgang mit bereits aktiven Sessions und Clan-Austritten vor Umsetzung abstimmen. Tests für Admin, reguläre Member, Gäste, manipulierte Anmeldedaten sowie Ernennung und Rechteentzug ergänzen. Zuerst im Preview testen, keine Live-Veröffentlichung ohne Freigabe.
