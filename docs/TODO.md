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


## Umsetzungsstand – 10.12.2026

Die fachlichen Punkte sind auf `feature/cwl-planner` implementiert (Commit `e8c0c4f9a922040165a3ec9c68c690d48e20a5ab`). Die Checkboxen bleiben bis zur erfolgreichen Preview-Abnahme offen. `main` wurde nicht geändert.

Festgelegte Implementierungsdetails:
- Fünf eigene gültige Beobachtungen ersetzen historische Daten; bei 1–4 Beobachtungen steigt der Anteil eigener Daten linear in 20-%-Schritten. Kampfstärke zählt relevante Angriffe, Zuverlässigkeit abgeschlossene Kriegseinsätze und Teilnahme beobachtete Kriegsgelegenheiten. Historische Teilnahme wird gegen den konfigurierten Zielwert des letzten historischen Zeitfensters geschätzt, da das Archiv keine vollständigen früheren Kader enthält.
- Kampfstärke: 85 % offensive Erwartung und 15 % Defensivausbau (Verteidigungen, Mauern, Fallen); fehlende Dorf-JSON neutral und vorläufig. Zerstörung bis zu 0,25 Sternäquivalente innerhalb der jeweiligen Sternstufe; drei Sterne bleiben der Maximalwert. Prognosemodell für unbeobachtete Matchups bleibt erhalten; CW/CWL im Score gleich gewichtet.
- 14/21/30 Tage als feste Fristen. Bei Kriegsinaktivität muss mindestens ein abgeschlossener Krieg in der Frist beobachtet worden sein; nicht verfügbare Datenquellen werden nicht als Inaktivität gewertet. Nullsetzungen löschen keine Rohdaten.
- Hauptadmin allein verwaltet Rollen. Ernannte Admins erhalten Managementrechte beim Spielerlogin; Rollenentzug wird bei der nächsten API-Abfrage wirksam. Clanaustritt wird beim nächsten autoritativen Kaderabgleich erkannt und entzieht alle Spieler-Sitzungen und die Rolle; bei Wiederbeitritt keine automatische Wiederernennung. Gastzugang liest alle Fachansichten, darf nicht schreiben oder Rollen einsehen. Gemäß zuletzt abgestimmter Matrix ist Score auch für normale Member lesbar, Anmeldestatus nicht.
- Automatischer Regressionstest-Workflow für den Preview-Branch ergänzt; keine Deployment-Aktion im Workflow.

### Noch abzunehmen
- [x] Letzten CI-Lauf prüfen: 150/150 Tests erfolgreich, GitHub Actions Run 48434144243.
- [ ] Cloudflare-Preview-Build auslösen bzw. aktuellen ausgelieferten Stand prüfen.
- [ ] Score-Ansichten, CWL-Verlauf und vier Rollen im Browser mit Demo-Daten prüfen.
- [ ] Erst nach ausdrücklicher Freigabe auf `main` übernehmen.

## Profil und Mitgliederübersicht – weitere Anforderungen (10.12.2026)
- [ ] Profil unterhalb des statistischen Dashboards vereinfachen: historische Kriegsauswertung (CW/CWL getrennt, Angriffsquote, verpasste Angriffe, tatsächliche TH-Abstände, Sterne, Zerstörung, Triplequote und Stichprobengröße), Accountqualität, Clanhistorie und CWL-Saisons priorisieren; doppelte Anzeigen entfernen, Rohdaten einklappbar erhalten. Bei neuen Mitgliedern historische Daten aller erfassten Clans standardmäßig anzeigen.
- [ ] Spielaktivität anhand nachweisbarer API-Veränderungen erfassen; ab sieben Tagen ohne nachweisbare Aktivität bei ausreichender Beobachtung flaggen. Keine Online-Zeit vortäuschen, Ausfälle und fehlende Beobachtung berücksichtigen. Anzeige im Profil und in der Mitgliederübersicht, automatische Aufhebung bei erneuter Aktivität. Regelkonfiguration und Score-Auswirkung separat abstimmen.
- [ ] Globalen Ligavergleich nach Rathausstufe prüfen und bei geeigneter Datenquelle umsetzen (Median, Verteilung/Perzentil, Stichprobe, Aktualität). Historische Ligaentwicklung und globaler CW/CWL-Vergleich als mögliche Ergänzungen prüfen; externe Datenzugänglichkeit vor Umsetzung verifizieren.
- [ ] Mitgliederbereich: Einstellungsoberflächen für Clanregeln und Score-Gewichtung nur für Tool-Admins; Score-Rangliste und Auswertungen bleiben für alle lesbar. UI umgesetzt, Gast-Einstellungsansicht gemäß neuer Vorgabe ebenfalls ausgeblendet; bestehende lesende API-Daten für clientseitige Berechnungen bleiben verfügbar. Falls Einstellungen vertraulich sein sollen, Berechnung serverseitig verlagern.
- [ ] Rollenfilter in Sortier-Dropdown verschieben und „Neue Spieler zuerst“ ergänzen. Neueste bekannte Beitrittsdaten zuerst, unbekannte am Ende; nur aktueller Kader. UI umgesetzt, Browser-Abnahme offen.
Stand der beiden letzten Punkte: Preview-Commit `ba23da0023b4c95d542461d89392b19a923237a3`; CI erfolgreich (Run 48436900293), kein Live-Deployment.

### Umsetzung Profil, Aktivität und Ligavergleich – 10.12.2026
- Profil: `03749b5bc3d9223a6720f651c0a75d65843f6e6b`. Historische CW/CWL-Kennzahlen und tatsächliche TH-Abstände (inkl. Triplequote und Stichprobe) getrennt; alle erfassten Clans im Archiv, für neu beigetretene Member standardmäßig auch im Dashboard. Historische Clans und CWL-Saisons priorisiert; lokale Rohdaten und Archivtabellen einklappbar. Ligaentwicklung aus vorhandenen modernen Ranked-Tier-Snapshots, ohne Rückschätzung bei Datenlücken.
- Aktivität: `d00d3ab7e62632c1b01dee570babd4edddfdd1e4`, erweitert durch `ffb33a158e2d6118a33d6f171b4ae478b79840c5`. Eigene tägliche Kadersnapshots und bestehende Spielerabfragen für Clan Games kombiniert; zusätzliche D1-Tabelle für beobachtete Zähleränderungen, keine zusätzlichen Supercell-API-Calls. Positive Änderungen u. a. Angriffssiege, Spenden, XP, Rathaus, Kriegssterne und ausgewählte Farming-/Clan-Erfolge; passive erhaltene Spenden, Verteidigungssiege und reine Trophäenänderungen zählen nicht. Kriegs-/Raid-/CG-Nachweise berücksichtigen konservative Zeitobergrenzen, nicht exakte Angriffstermine. Flag nur bei mindestens sieben Tagen lückenloser Kader- und Detailbeobachtung (max. 12 Stunden zwischen Spielerabfragen, letzte Kaderbeobachtung höchstens 26 Stunden alt), verfügbaren Eventdaten und ohne positives Signal. Neue Detailbeobachtung startet ab Deployment; keine rückwirkend erfundenen Daten. Warnung in Member-Karten, Status im Profil. Keine Änderung an Score oder Clanregeln.
- Globaler Ligavergleich: Recherche abgeschlossen, Implementierung der globalen Perzentile blockiert. ClashSpot veröffentlicht TH/Liga-Kreuzverteilungen für getrackte aktive Spieler (https://clashspot.net/en/stats/players/home-village); ein stabiler maschinenlesbarer Zugriff konnte nicht verifiziert werden. ClashKing dokumentiert separate League-/TH-Counts und Ranglisten (https://api.clashk.ing/swagger/index.html); separate Randverteilungen oder Top-Ranglisten sind keine vollständige TH-spezifische Liga-Verteilung. Keine erfundenen Perzentile oder Medianwerte. Lokale Ligaentwicklung umgesetzt. ClashKing dokumentiert zusätzlich Ranked-/Legend-Historie und CW/CWL-Hit-Rates; externe Vergleichsdaten bleiben bis zur Prüfung der tatsächlichen Response, Stichprobe und Zeitfenster offen.
- Preview-Abnahme bleibt für alle Punkte offen; insbesondere Datenlücken, neue Mitglieder, Inaktivitätsflag, einklappbare Tabellen, Rollen und Score-Ansichten. Neue Detailbeobachtungen benötigen mindestens sieben Tage; statische Preview-Demo liefert ohne zusätzliche synthetische Fixtures ggf. nur unbekannte Aktivität.
- CI für Profil und erste Aktivitätsversion: Run 48437481719, 156/156 Tests erfolgreich. Letzter erweiterter Lauf 48437639873: 157/157 Tests erfolgreich.

### Profil-Redesign und ClashKing-Ligavergleich – 10.12.2026
- Preview-Stand `00bc86bc1f9088cafb941f9efcd6ced40aa4df97`. Profil-KPIs sichtbar, bisherige Dashboard-Diagramme standardmäßig eingeklappt, Rohdaten/Archive gesammelt. Historische CW/CWL-Angriffsquoten und verpasste Angriffe als Balken, Vergleich von Sternen/Zerstörung/Triples, RH-Abstand mit Format- und Kennzahlumschalter, Ligaeinschätzung mit Verteilung/Median/Mittelwert/Anteil niedrigerer Ligen und Verlauf, Accountqualität mit Halbkreisen und Kategorien, Clanhistorie als Zeitstrahl. Zweispaltig auf Desktop, einspaltig auf Mobilgeräten.
- ClashKing: öffentlicher Endpunkt `/v2/stats/league/tournaments/:seasonId/tiers/:leagueTierId` enthält `townHallDistribution`; Referenzturnier aus Ranked-Hit-Rates (mindestens sieben Tage zurück), 35 Ranked-Tiers separat laden und auf Saison, ID, TH-Verteilung und Anzahl prüfen. Nur bei vollständigen Tierdaten Perzentil/Median/Mittelwert ausgeben, Legend nicht in Ranked-Verteilung mischen; Anteil strikt niedrigerer Ligen, nicht individueller Weltrang. Vergleich bezieht sich auf erfasste Ranked-Spieler eines Referenzturniers, nicht alle Accounts. D1-Cache gemeinsam für alle Spieler, 12h TTL, fehlgeschlagene Abfragen kürzer; veraltete vollständige Daten ausdrücklich kennzeichnen. Produktive API-Antwort konnte außerhalb des Workers nicht verifiziert werden.
- Spielerhistorie über `/v2/player/:tag/ranked/history` und `/v2/player/:tag/join-leave`, gecacht. Zeitstrahl zeigt nur bestätigte Intervalle; Lücken unbekannt. Preview nutzt ausdrücklich synthetische Beispiele ohne externe Aufrufe; keine Änderung an produktiven Daten, Score-Berechnung oder Berechtigungen.
- Tests: erster Redesign-Lauf 48439389972: 161/161; Folge-Lauf 48439516255 erfolgreich. Letzter Feinschliff-Lauf 48439621441: 161/161 Tests erfolgreich. Browser-Abnahme und produktive API-Abnahme ausstehend; main unverändert.

### Profil-Abnahme: Diagramme und Aktivität – 10.12.2026
- Auf Wunsch bleiben die bestehenden Dashboard-Diagramme dauerhaft sichtbar; nur Detailauswertungen und Rohdaten sind einklappbar.
- Eigenständige Aktivitätskarte direkt nach den KPIs: letzter erfasster Aktivitätsnachweis, siebenstufiger Balken der lückenlos beobachteten Tage ohne Nachweis, Warnung ab sieben Tagen. Derselbe Bewertungszustand wie im Profilkopf und in der Mitgliederübersicht; keine Online-/Loginzeiten, keine zusätzlichen API-Abfragen. Fehlende oder nicht überlappende Beobachtungsdaten bleiben unbekannt. Für aktuelle Clanmitglieder sichtbar.
- Preview-Commit `10d8e18191851b6ed5fe6320ec12f02d1d8b995b`. CI 163/163 erfolgreich (Run 48440435180); Browser-Abnahme ausstehend; main unverändert.

### Profil-Abnahme: Liga-Assets und Handlungsbedarf – 10.12.2026
- Ligaauswertung verwendet vorhandene offizielle Liganamen und Icon-URLs nach exakter Liga-ID aus aktuellem Kader und historischen Spieler-Snapshots (aktuelle Liga, Median, Diagramme, höchste erfasste Liga). Fehlende Icons werden nicht durch fremde oder erfundene Assets ersetzt. Vergleichsberechnung unverändert.
- Übersicht → Handlungsbedarf: Hauptadministrator und ernannte Administratoren erhalten je aktuell betroffenem Member einen verlinkten Hinweis ab sieben lückenlos erfassten Tagen ohne Aktivitätsnachweis, längste Dauer zuerst. Keine Warnung bei unbekannter Datenlage; keine Änderung von Regeln oder Score. Gast und normale Member sehen diesen zusätzlichen Hinweis nicht.
- Preview-Commit `ab88207f89cfc7695c36bd0b6d8f8264f8fed8d7`; Browser-Abnahme ausstehend. Demo-Kader enthält bislang keine echten Liga-Icon-URLs und keine ausreichenden Aktivitätsnachweise.
