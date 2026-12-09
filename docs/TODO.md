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

- [ ] „Mehrwert“ / „Mehrwertscore“ in der gesamten sichtbaren UI in „Score“ umbenennen, einschließlich Überschriften, Sortierung, Gewichtung und Erklärungen. Score auch für den separaten Gastzugang vollständig lesbar machen; interne Datenstruktur nicht unnötig ändern.
- [ ] Im Übersicht-Dashboard unter „Leistungsverlauf“ die CWL-Angriffsquote zusätzlich zur bestehenden CW-Angriffsquote anzeigen. CW und CWL getrennt ausweisen und die bestehende Definition der Angriffsquote verwenden.

Alle Änderungen zuerst im Preview testen; keine Live-Veröffentlichung ohne Freigabe.


## Administratoren: Anmeldestatus und personenbezogene Rollen (offen, 10.12.2026)

- [ ] Zwei Administratorrollen unterscheiden: Hauptadministrator (ausschließlich über den bestehenden separaten Adminzugang authentifiziert) und ernannter Spieler-Administrator (über Dorf-JSON und gültigen eigenen Spieler-API-Token authentifiziert).
- [ ] Den Tool-Anmeldestatus („angemeldet“, „ausstehend“, „Keine Daten“) für Hauptadministrator, ernannte Spieler-Administratoren und den separaten Gastzugang anzeigen. Für reguläre Member vollständig ausblenden und serverseitig sperren. Der Gastzugang ist die ausdrücklich vorgesehene Ausnahme für externe Einsicht.
- [ ] Ausschließlich dem Hauptadministrator nach Anmeldung über den separaten Adminzugang in Spielerprofilen die Rollenverwaltung anzeigen: Administratorstatus einsehen, Spieler zum Administrator ernennen und Administratorrechte entziehen.
- [ ] Bei jeder Anmeldung über Dorf-JSON und Spieler-API-Token die Rollenverwaltung vollständig ausblenden und serverseitig sperren, auch bei ernannten Spieler-Administratoren. Keine Vergabe oder Entziehung von Administratorrechten und kein Zugriff auf die ausschließlich dem Hauptadministrator vorbehaltenen Rollenverwaltungsdaten oder -Endpunkte.
- [ ] Die ernannte Administratorrolle dauerhaft mit dem verifizierten Spieler-Tag verknüpfen. Bei regulärer Anmeldung mit Dorf-JSON und gültigem eigenem Spieler-API-Token automatisch die übrigen Administratorrechte erhalten, jedoch niemals die Rechte zur Rollenverwaltung. Kein separates Admin-Passwort für ernannte Spieler erforderlich.
- [ ] Rollen serverseitig prüfen und speichern. Weder selbst eingereichte JSON noch clientseitige Rollenwerte dürfen Rechte verleihen. Authentifizierungsweg und verifizierte Spieleridentität bei geschützten API-Aufrufen prüfen.
- [ ] Bei Entzug der Administratorrolle die Adminrechte auch in bereits aktiven Sessions wirksam entziehen; regulärer Member-Zugang bleibt bei bestehender Clanmitgliedschaft erhalten.
- [ ] Bei Clanaustritt wie bei allen anderen Spielern den gesamten personenbezogenen Tool-Zugang einschließlich Administratorrechten und aktiven Sessions entziehen. Weitere Spieler-Anmeldungen ohne gültige Clanmitgliedschaft verweigern. Keine Ausnahme für ernannte Administratoren.

- [ ] Separaten Gastzugang als umfassenden Lesezugang für externe Interessenten und gegebenenfalls weitere Entwickler behandeln, nicht als eingeschränkten Clan-Member-Zugang. Alle fachlichen Ansichten, Auswertungen, Scores, Anmeldestatus und administrativen Fachansichten einschließlich ihrer Einstellungen lesbar machen. Keine Änderungen an produktiven Daten, Einstellungen, Aufstellungen oder Berechtigungen erlauben; Schreibzugriffe serverseitig sperren.
- [ ] Rollenverwaltung einschließlich Administratorstatus, Ernennung und Entziehung bleibt ausschließlich dem Hauptadministrator vorbehalten. Keine Offenlegung von Zugangsdaten, API-Tokens, Passwörtern oder Session-Geheimnissen an Gäste.
- [ ] Gastzugang getrennt von personenbezogenen Clan-Logins halten; nicht an Clanmitglieder vergeben und nicht als Ersatz für den bei Clanaustritt entzogenen Spielerzugang verwenden.

### Umsetzung
Rollenänderungen protokollieren und Hauptadministrator vor versehentlicher Aussperrung schützen. Bei Wiederbeitritt klären, ob eine frühere Administratorrolle ausdrücklich neu vergeben werden muss (Sicherheitsvorschlag: keine automatische Wiederherstellung). Tests für Hauptadministrator, ernannte Administratoren, reguläre Member, Gäste, manipulierte Anmeldedaten, direkten API-Zugriff, Ernennung, Rechteentzug und Clanaustritt ergänzen. Zuerst im Preview testen, keine Live-Veröffentlichung ohne Freigabe.
