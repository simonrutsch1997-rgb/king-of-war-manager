# King of War Manager – Aufgaben

## Mehrwert: Kampfstärke optimieren (implementiert, 09.12.2026)

- [x] CWL-Angriffe mindestens gleichwertig mit normalen CW-Angriffen bewerten (derzeit Faktor 0,35 im regulären Bewertungskontext).
- [x] Zerstörungsgrad zusätzlich zu Sternen berücksichtigen (2 Sterne bei 99 % höher bewerten als 2 Sterne bei 55 %, Sterne weiterhin priorisieren).
- [x] Defensive Stärke aus dem erfassten Dorfausbau berücksichtigen; fehlende Dorf-JSON-Daten neutral behandeln und als vorläufig kennzeichnen.
- [x] Gewichtung von theoretischem Ausgangswert, Clanvergleich und persönlicher Angriffshistorie überprüfen. Persönliche Leistungen bei ausreichender Datenbasis stärker gewichten; kleine Stichproben abfedern.

### Umsetzung
Gemeinsamen Gegnerpool und Rathausabstände beibehalten; übrige Mehrwert-Kriterien nicht unbeabsichtigt ändern. Relevante Stellen: `public/js/member-value.js`, `public/js/matchup-history.js`, ggf. `worker/village-score.js`. UI-Erklärung aktualisieren und Regressionstests ergänzen. Zuerst im Preview testen, Live-Veröffentlichung erst nach Freigabe.


## Score: Datenbasis, Übergangsfristen und Inaktivität (implementiert, 10.12.2026)

- [x] Für Kampfstärke, CW-/CWL-Teilnahme und Angriffszuverlässigkeit bei fehlenden eigenen Trackingdaten verfügbare historische Werte übernehmen.
- [x] Bei 1–4 eigenen gültigen Messwerten die eigenen mit den historischen Werten verrechnen. Ab 5 eigenen gültigen Messwerten ausschließlich die eigenen Trackingwerte für das jeweilige Attribut verwenden. Die genaue Mischgewichtung und Definition eines gültigen Messwerts je Attribut vor Umsetzung festlegen.
- [x] Nach 3 Wochen ohne Teilnahme an einem CW oder einer CWL die drei betreffenden Score-Attribute auf 0 setzen, auch wenn historische Werte vorhanden sind.
- [x] Überfallwochenende: Bei fehlenden Daten den Zustand „Keine Daten“ maximal 2 Wochen bestehen lassen. Falls in dieser Zeit keine neuen Daten hinzukommen, den betreffenden Score-Wert auf 0 setzen.
- [x] Allgemeine Obergrenze: Maximal 1 Monat nach Clanbeitritt darf ein einzelnes Score-Attribut auf „Keine Daten“ stehen. Danach weiterhin fehlende Attribute einzeln auf 0 setzen. Kürzere attributspezifische Fristen haben Vorrang.
- [x] CG: Nach einem Monat ohne Teilnahme den CG-Score auf 0 setzen.

### Umsetzung und offene Detailfragen
Nullsetzungen betreffen die Score-Berechnung, nicht das Löschen historischer Rohdaten. Neue gültige Daten sollen eine erneute Bewertung ermöglichen. Fristbeginn bei fehlender Historie (Beitritt) bzw. bei bestehender Historie (letzte Teilnahme), Umgang mit API-/Trackingausfällen, nicht stattgefundenen Events und nicht für Kriege aufgestellten Spielern sowie Kalender- versus 30-Tage-Monat vor Umsetzung prüfen. Die Fristen und der Übergang bei fünf eigenen Werten sollen pro Attribut nachvollziehbar sein. Fehlende Daten von tatsächlich gemessener Null unterscheiden. UI-Erklärung und Tests für Grenzfälle ergänzen.

## UI und Reporting (implementiert, 10.12.2026)

- [x] „Mehrwert“ / „Mehrwertscore“ in der gesamten sichtbaren UI in „Score“ umbenennen, einschließlich Überschriften, Sortierung, Gewichtung und Erklärungen. Score auch für den separaten Gastzugang vollständig lesbar machen; interne Datenstruktur nicht unnötig ändern.
- [x] Im Übersicht-Dashboard unter „Leistungsverlauf“ die CWL-Angriffsquote zusätzlich zur bestehenden CW-Angriffsquote anzeigen. CW und CWL getrennt ausweisen und die bestehende Definition der Angriffsquote verwenden.

Alle Änderungen zuerst im Preview testen; keine Live-Veröffentlichung ohne Freigabe.


## Administratoren: Anmeldestatus und personenbezogene Rollen (implementiert, 10.12.2026)

- [x] Zwei Administratorrollen unterscheiden: Hauptadministrator (ausschließlich über den bestehenden separaten Adminzugang authentifiziert) und ernannter Spieler-Administrator (über Dorf-JSON und gültigen eigenen Spieler-API-Token authentifiziert).
- [x] Den Tool-Anmeldestatus („angemeldet“, „ausstehend“, „Keine Daten“) für Hauptadministrator, ernannte Spieler-Administratoren und den separaten Gastzugang anzeigen. Für reguläre Member vollständig ausblenden und serverseitig sperren. Der Gastzugang ist die ausdrücklich vorgesehene Ausnahme für externe Einsicht.
- [x] Ausschließlich dem Hauptadministrator nach Anmeldung über den separaten Adminzugang in Spielerprofilen die Rollenverwaltung anzeigen: Administratorstatus einsehen, Spieler zum Administrator ernennen und Administratorrechte entziehen.
- [x] Bei jeder Anmeldung über Dorf-JSON und Spieler-API-Token die Rollenverwaltung vollständig ausblenden und serverseitig sperren, auch bei ernannten Spieler-Administratoren. Keine Vergabe oder Entziehung von Administratorrechten und kein Zugriff auf die ausschließlich dem Hauptadministrator vorbehaltenen Rollenverwaltungsdaten oder -Endpunkte.
- [x] Die ernannte Administratorrolle dauerhaft mit dem verifizierten Spieler-Tag verknüpfen. Bei regulärer Anmeldung mit Dorf-JSON und gültigem eigenem Spieler-API-Token automatisch die übrigen Administratorrechte erhalten, jedoch niemals die Rechte zur Rollenverwaltung. Kein separates Admin-Passwort für ernannte Spieler erforderlich.
- [x] Rollen serverseitig prüfen und speichern. Weder selbst eingereichte JSON noch clientseitige Rollenwerte dürfen Rechte verleihen. Authentifizierungsweg und verifizierte Spieleridentität bei geschützten API-Aufrufen prüfen.
- [x] Bei Entzug der Administratorrolle die Adminrechte auch in bereits aktiven Sessions wirksam entziehen; regulärer Member-Zugang bleibt bei bestehender Clanmitgliedschaft erhalten.
- [x] Bei Clanaustritt wie bei allen anderen Spielern den gesamten personenbezogenen Tool-Zugang einschließlich Administratorrechten und aktiven Sessions entziehen. Weitere Spieler-Anmeldungen ohne gültige Clanmitgliedschaft verweigern. Keine Ausnahme für ernannte Administratoren.

- [x] Separaten Gastzugang als umfassenden Lesezugang für externe Interessenten und gegebenenfalls weitere Entwickler behandeln, nicht als eingeschränkten Clan-Member-Zugang. Fachliche Ansichten, Auswertungen, Scores und Anmeldestatus lesbar machen. Ursprünglich auch administrative Einstellungsansichten vorgesehen; gemäß späterer Vorgabe sind die Einstellungsoberflächen für Clanregeln und Score nur für Tool-Admins sichtbar. Keine Änderungen an produktiven Daten, Einstellungen, Aufstellungen oder Berechtigungen erlauben; Schreibzugriffe serverseitig sperren.
- [x] Rollenverwaltung einschließlich Administratorstatus, Ernennung und Entziehung bleibt ausschließlich dem Hauptadministrator vorbehalten. Keine Offenlegung von Zugangsdaten, API-Tokens, Passwörtern oder Session-Geheimnissen an Gäste.
- [x] Gastzugang getrennt von personenbezogenen Clan-Logins halten; nicht an Clanmitglieder vergeben und nicht als Ersatz für den bei Clanaustritt entzogenen Spielerzugang verwenden.

### Umsetzung
Rollenänderungen protokollieren und Hauptadministrator vor versehentlicher Aussperrung schützen. Bei Wiederbeitritt klären, ob eine frühere Administratorrolle ausdrücklich neu vergeben werden muss (Sicherheitsvorschlag: keine automatische Wiederherstellung). Tests für Hauptadministrator, ernannte Administratoren, reguläre Member, Gäste, manipulierte Anmeldedaten, direkten API-Zugriff, Ernennung, Rechteentzug und Clanaustritt ergänzen. Zuerst im Preview testen, keine Live-Veröffentlichung ohne Freigabe.


## Umsetzungsstand – 10.12.2026

Die fachlichen Punkte sind auf `feature/cwl-planner` implementiert (Commit `e8c0c4f9a922040165a3ec9c68c690d48e20a5ab`). Historischer Stand: Die Checkboxen blieben bis zur Freigabe offen; `main` war zu diesem Zeitpunkt unverändert. Aktueller Stand siehe Live-Freigabe unten.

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
- [x] Nach ausdrücklicher Freigabe auf `main` übernehmen (10.12.2026).

## Profil und Mitgliederübersicht – weitere Anforderungen (10.12.2026)
- [x] Profil unterhalb des statistischen Dashboards vereinfachen: historische Kriegsauswertung (CW/CWL getrennt, Angriffsquote, verpasste Angriffe, tatsächliche TH-Abstände, Sterne, Zerstörung, Triplequote und Stichprobengröße), Accountqualität, Clanhistorie und CWL-Saisons priorisieren; doppelte Anzeigen entfernen, Rohdaten einklappbar erhalten. Bei neuen Mitgliedern historische Daten aller erfassten Clans standardmäßig anzeigen.
- [x] Spielaktivität anhand nachweisbarer API-Veränderungen erfassen; ab sieben Tagen ohne nachweisbare Aktivität bei ausreichender Beobachtung flaggen. Keine Online-Zeit vortäuschen, Ausfälle und fehlende Beobachtung berücksichtigen. Anzeige im Profil und in der Mitgliederübersicht, automatische Aufhebung bei erneuter Aktivität. Regelkonfiguration und Score-Auswirkung separat abstimmen.
- [x] Globalen Ligavergleich nach Rathausstufe implementieren (Median, Verteilung/Anteil niedrigerer Ligen, Stichprobe, Aktualität) und historische Ligaentwicklung integrieren. ClashKing-Integration implementiert und mit synthetischen Antworten getestet; produktive Datenprüfung separat offen.
- [ ] Globalen CW/CWL-Leistungsvergleich als mögliche Ergänzung prüfen; nicht Bestandteil der aktuellen Implementierung.
- [x] Mitgliederbereich: Einstellungsoberflächen für Clanregeln und Score-Gewichtung nur für Tool-Admins; Score-Rangliste und Auswertungen bleiben für alle lesbar. UI umgesetzt, Gast-Einstellungsansicht gemäß neuer Vorgabe ebenfalls ausgeblendet; bestehende lesende API-Daten für clientseitige Berechnungen bleiben verfügbar. Falls Einstellungen vertraulich sein sollen, Berechnung serverseitig verlagern.
- [x] Rollenfilter in Sortier-Dropdown verschieben und „Neue Spieler zuerst“ ergänzen. Neueste bekannte Beitrittsdaten zuerst, unbekannte am Ende; nur aktueller Kader. UI umgesetzt, Browser-Abnahme offen.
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

## Live-Freigabe – 10.12.2026

- [x] Nutzerfreigabe erhalten; gesamten Preview-Stand per Fast-Forward auf `main` übernommen. Commit `ab88207f89cfc7695c36bd0b6d8f8264f8fed8d7`. Vergleich nach Übernahme: identisch (0 voraus / 0 zurück).
- [x] CI des freigegebenen Commits: 167/167 Tests erfolgreich (https://github.com/simonrutsch1997-rgb/king-of-war-manager/actions/runs/48441126919).
- [x] Liga-Assets und Administrator-Inaktivitätswarnungen im Handlungsbedarf implementiert.
- [ ] Cloudflare-Produktionsdeployment bestätigen; GitHub-Status enthält keinen Cloudflare-Nachweis. Bei Bedarf Produktions-Deploy-Hook für main auslösen.
- [ ] Produktive Browser-Abnahme, insbesondere Rollen, Score, Profil und Liga-Assets; tatsächliche ClashKing-Antworten, Datenabdeckung und Cache prüfen.
- [ ] Inaktivitätswarnungen nach mindestens sieben Tagen lückenloser neuer Beobachtung produktiv prüfen. Keine Score-Auswirkung der Warnung ohne gesonderte Freigabe.

Abgehakte fachliche Punkte bedeuten implementiert und automatisiert getestet, nicht vollständig produktiv abgenommen. Ältere Umsetzungsnotizen oben dokumentieren die jeweiligen historischen Zwischenstände.
