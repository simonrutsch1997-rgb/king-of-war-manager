# Rollenbasierter UX-Fahrplan (2026-12-10)

Die Hauptnavigation bleibt Dashboard, Mitglieder, CW, CWL, Clanstadt, Clanspiele.
Eine Kennzahl hat eine fachliche Quelle; verdichtete Kennzahlen verlinken auf die
zuständige Detailansicht. Keine einzigartigen Daten, Exporte oder Rechte entfernen.

## Analytische Karten (6.3.6.5)

Ohne aussagekräftige Zusatzwerte entfällt der Detailbereich. Ein oder zwei Werte stehen direkt
auf der Karte. „Weitere Kennzahlen“ ist erst ab drei eigenständigen, relevanten Zusatzwerten
sinnvoll. Platzhalter und Wiederholungen zählen nicht. Gemessene Nullwerte bleiben sichtbar.
Werte, die bereits über den Ansichtswechsel erreichbar sind, rechtfertigen keinen weiteren Klick.
Gemeinsame Grenzen stehen in der Eventübersicht. Für Vergleiche wichtige Werte bleiben direkt
sichtbar. Ohne Detailaktion entfällt auch deren Platzreserve im gesamten Raster.

## Gegnerspielerprofile (6.3.6.6)

Alle Einstiege verwenden denselben Dialog mit Übersicht, Kampfleistung und Ausbau.
Die Identität und Navigation bleiben sichtbar. Prognose, Ergebnis und aktueller Profilstand
sind getrennt. Beim Rush-Score ist höher besser (grün ab 85 %, gelb ab 60 %, sonst rot).
Defensivrisiko ist eine eigene Einschätzung mit umgekehrter Richtung.

## Admin
- [x] 7 Reporting in Fachbereiche integrieren (siehe reporting-consolidation.md).
- [ ] 8 Management-Cockpit (kompakter Header, bedingte Kriegskarten, Teilnahmehinweise und aufklappbarer Kontext umgesetzt; Statistik-UI neu gestaltet, Vergleich dauerhaft geöffnet; visuelle Preview-Abnahme offen): Handlungsbedarf vor laufenden Events, Entwicklung,
  Ergebnissen und Kontext. Direkte Links, Datenstand und Teilnahmeprobleme.
- [ ] 9 Mitgliederbewertung als Standard (Karten als Einstieg, Statusfilter, Ansichtsmodi und Detailtabelle umgesetzt; visuelle Abnahme offen): Status, Score, Zuverlässigkeit,
  Kampfleistung, Trend; Karten sind Standard; Filter und Details.
- [ ] 10 Entwicklung: 30/90/180 Tage und gleich lange Vorperiode für CW/CWL, Raids, CG und Kaderdaten umgesetzt; Rush aus tagesgleichen Offensiv-Snapshots; historische Management-Score-Erhebung aus täglichem Admin-Archiv (360 Tage, Datenabdeckung und Einstellungsrevision) umgesetzt; visuelle Abnahme offen.
  Kader, Ein-/Austritte, RH, Liga, Rush und Score. Historische
  Snapshots nur bei realer Datenbasis; Datenabdeckung und Lücken kennzeichnen.
- [x] 11 Doppelungen konsolidieren (Score, Matchups, Feed, Rankings, Spenden,
  Kaderzusammensetzung); eindeutige Zeiträume und Links. Gemeinsame Score-Ranglistenquelle, eine gewichtete Profilbewertung, ein Spendenchart, Matchup-Detailverlinkung und Kader-/Score-Direktlinks umgesetzt; Feed enthält bereits nur Kaderereignisse und RH-Aufstiege. Ranking-Prüfung: Management-Score, CWL-Spielerwertung und Saisonspenden bleiben fachlich getrennt; die Änderungen wurden vom Nutzer akzeptiert.
- [ ] 12 Einheitliche UI: Titel, Tabs, KPI, Status, Icons, Filter, Tabellen,
  mobile Darstellung, Nullwerte und fehlende Daten. Gemeinsam genutzte Komponenten überarbeitet: Header, Tabs, KPIs, Filter, Status-Badges, Tabellen-Scrollhinweise und Zahlenformatierung; visuelle Prüfung der Fachbereiche offen.
- [ ] 13 Spielerprofil: Managementbewertung, Kampf, Teilnahme, Entwicklung,
  Accountqualität, weitere Daten; einzigartige Charts erhalten.
- [ ] 14 Kader-Matrix: Kampfleistung getrennt von Zuverlässigkeit, gemeinsame CWL-Prognosebasis umgesetzt; visuelle Abnahme offen.
- [ ] 15 Operative Tools: aktuelle CW-Angriffsplanung und CWL-Spieltag zuerst,
  Soll/Ist und Prognose trennen, Raids/CG Teilnahme vor Archiv. Laufende CW/CWL mit offenen Angriffen und direkten Planlinks, CWL-Spieltag vor Simulation/Kader, aktive Raids/CG mit Aufgabenübersicht und getrennten fehlenden Beobachtungen umgesetzt. Visuelle Abnahme offen.
- [ ] 16 Rollen-, Navigations-, Datenkonsistenz- und responsive Tests.

## Profil- und Matrix-Überarbeitung
- Profil: Übersicht, Kampf, Aktivität (eigener Account oder Admin), Entwicklung,
  Historie und Management (nur Admin). Bestehende Rohdaten und Exporte erhalten.
- Matrix: vier gleich große kategorische Orientierungsfelder (2 Sterne / 90 %), direkte Feldauswahl statt
  vollständiger Namensliste; unzureichende Daten separat. Gemeinsames CWL-Modell.
- Visuelle Abnahme und Prüfung der Live-Daten noch offen.

## Member (keine Managementrolle)
- [ ] M1 Persönliches Dashboard (funktional umgesetzt; visuelle Abnahme mit verifiziertem Member-Konto offen): eigener Account, aktuelle eigene Aufgaben,
  Fristen, eigene offene Angriffe, zugewiesene Ziele und Eventfortschritt.
  Ohne zugeordneten Account neutrale Clanübersicht, keine falsche Zuordnung.
- [ ] M2 Clanübersicht (öffentliches 30/90/180-Tage-Periodenvergleich ohne Managementdaten umgesetzt; visuelle Abnahme offen): laufende Events, Ergebnisse, öffentliche Clanentwicklung,
  kompakte Kaderübersicht; keine Admin-Warnlisten oder Empfehlungen.
- [ ] M3 Mitglieder (neutrale Sportkarten, Matrix und Bewertungsregeln nur Admin, visuelle Abnahme offen): sportliches Verzeichnis mit RH, Liga, Rolle und öffentlich
  freigegebener Kampfleistung; kein Managementranking, keine Regelverstöße,
  Inaktivitätsbewertung, Admin-Score oder Login-Information anderer.
- [ ] M4 Mein Konto / Spielerprofil (eigene Statistik im Profil; Aufgaben ausschließlich im Dashboard; Konto für Einstellungen und Sitzungen; Managementprognose nur Admin; visuelle Abnahme offen): eigene Leistung, Teilnahme, Entwicklung,
  Accountqualität und persönliche Aufgaben; private Bewertungsdaten anderer
  nicht anzeigen. Bestehende Authentifizierungsgrenzen beibehalten.
- [ ] M5 CW/CWL (gespeicherte CW-Ziele lesbar, CWL-Freigabe getrennt vom Entwurf, bestätigte Aufstellung vorrangig; visuelle Abnahme offen): lesbare freigegebene Aufstellungen und eigene Zuweisungen,
  aktuelle Ergebnisse, Gegneranalyse soweit freigegeben; keine administrative
  Planbearbeitung oder Freigabe.
- [ ] M6 Raids/CG: eigener Fortschritt, offene Aufgaben und Clanfortschritt,
  Ergebnisse und Historie; keine administrative Nichtteilnehmerliste.
- [ ] M7 Einheitliche UI für beide Rollen, Rollenwechsel und direkte URLs/API
  testen; Admin-Endpunkte bleiben serverseitig geschützt, nicht nur versteckt.

## Reihenfolge
Zuerst 8/M2 (Rollenpriorisierung), anschließend 9/M3, 10, 11/13/M4,
12, 14, 15/M1/M5/M6 und 16/M7. Preview vor Produktionsfreigabe.

## CW/CWL-Anmeldung (Opt-in)
- [ ] M8 / Admin: Anmeldung für CW oder CWL per Klick auf den Member-Dashboards veröffentlichen, getrennt nach Event, mit Frist und Status.
- [ ] Mitglieder können Teilnahme bestätigen oder ablehnen; nicht beantwortet bleibt ein eigener Status.
- [ ] Admin sieht Rückmeldungen und kann sie bei der CW/CWL-Aufstellung berücksichtigen; CWL-Kaderberechtigung bleibt anhand der tatsächlichen Spielanmeldung geprüft. Manuelle Übersteuerung und bestehende bestätigte Aufstellungen bleiben erhalten.
- [ ] M9 Mobile Push (PWA): Beim Veröffentlichen einer CW/CWL-Anmeldung durch den Admin erhalten angemeldete Mitglieder mit freiwillig aktivierten Web-Push-Benachrichtigungen eine Mitteilung, auch bei geschlossener App. Antippen öffnet direkt die betreffende Anmeldung. Installierbare Home-Bildschirm-Web-App mit Manifest und Service Worker; iOS/iPadOS ab 16.4 bei Home-Bildschirm-Installation, Android in unterstützten Browsern. Berechtigung erst nach Nutzeraktion anfragen, Abmeldung und Widerruf respektieren, keine Pushs an Gäste oder ausgeschiedene Mitglieder, keine doppelten Benachrichtigungen. Ohne Push weiterhin Anzeige im Member-Dashboard. Geräte- und Rollentests vor Freigabe.
- [ ] M10 Native iPhone-Begleitapp mit Admin-Widget (WidgetKit), nach M8/M9: geschützter, kompakter Überblick über offene CW/CWL-Angriffe und Fristen, Opt-in-Rückmeldungen, Mitglieder mit Handlungsbedarf und Eintrittsempfehlungen sowie aktuelle Admin-Meldungen. Kleine/mittlere Home-Bildschirm-Widgets; Antippen öffnet den passenden Dashboard-Bereich. Ausschließlich verifizierte Admin-Zugänge, widerrufbare Authentifizierung, keine vertraulichen Daten bei Sperre/Abmeldung, Aktualisierungszeit anzeigen und iOS-Refresh-Limits berücksichtigen. Keine vollständige native Nachbildung des Dashboards; Push-Mitteilungen bleiben eine separate Ergänzung. iPhone-Gerätetests und Verteilungsweg vor Freigabe klären.

## Priorisierter Anschlussblock (nach vollständiger CW-Abnahme)
- [ ] CW zuerst abschließen: zwei Angriffsplätze, eindeutige automatische Erstziele, dynamische Zweitziele, Regelkonfiguration und Managementbewertung; Desktop-/Mobilabnahme.
- [ ] Hoch: Member-Detailtabelle hinsichtlich Informationshierarchie, Kennzahlen, Redundanzen und mobiler Lesbarkeit überarbeiten.
- [ ] Hoch: Memberprofile und Managementbewertung hinsichtlich Nutzbarkeit, konsistenter UI und vollständiger Kennzahlen prüfen.
- [ ] Hoch: Memberstruktur/Kaderübersicht überarbeiten, ohne wichtige Daten zu entfernen.
- [ ] Hoch: Dashboard-Anordnung nach Aufgaben und Prioritäten getrennt für Admin, Member und Gast prüfen.
- [ ] Hoch: Einheitliche UI/UX und Responsiveness abschließend prüfen.

## Anschluss: einheitliche Event-UX (Reihenfolge vom 11.12.2026)
- [ ] CW-Kriegsanalyse: Übersicht und fünf Berichte im taktischen Kartenstil; Funktions- und Mobilabnahme.
- [ ] CWL: sämtliche Tabs sowie Planer, Saisonhistorie und Spielerauswertung im selben UI-Stil prüfen und überarbeiten.
- [ ] Überfälle: sämtliche Tabs und Auswertungen auf dieselbe UI, Priorisierung und Responsiveness umstellen.
- [ ] Clanspiele: sämtliche Tabs und Auswertungen auf dieselbe UI, Priorisierung und Responsiveness umstellen.
- [ ] Gemeinsame visuelle Abnahme für Admin und Member vor Produktionsfreigabe.
