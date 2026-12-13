# 6.3.1 – UI-Komponentenbestand und Konsolidierungsplan
Stand: 12.12.2026. Basis: Testbranch feature/cwl-planner nach 6.2, Commit 3ba137ef37aae50e4ae8b7e152454552f6d051a9 (DE/EN-Browserläufe erfolgreich).
Status: Quellcode-Bestandsaufnahme. Keine Änderung an Laufzeitcode, Gestaltung, Datenquellen oder Rechten. Visuelle Referenzfreigabe pro Familie beim nachfolgenden Arbeitsschritt; vorhandene Browserabdeckung ist keine vollständige visuelle Abnahme.

## 1. Vollständiger Seiten- und Rollenprüfumfang

Die Routen stammen aus public/js/main.js, war-nav.js, member-nav.js, event-nav.js und den jeweiligen Renderern. P = Hauptadmin, A = Member-Admin, M = Mitglied, G = Gast. Die Tabelle bezeichnet zu prüfende Rollen; eine gesperrte Route muss in einer unberechtigten Rolle ebenfalls korrekt reagieren, sie wird dadurch nicht zugänglich. Unangemeldet: Anmeldung und öffentliche Rechtstexte, keine Clanansicht.

| Bereich und Ansichten | Quellmodule (public/js/views) | Rollen/Varianten |
|---|---|---|
| Shell, Header, mobile Navigation, Sprache/Theme, Zurück, Fehler | main.js, mobile-nav.js, navigation-state.js, theme.js, index.html, ui.js (außerhalb views) | P/A/M/G, abgemeldet |
| Dashboard: persönliche Aufgaben, CW/CWL, Runden, Rathaus-/Ligaverteilung, Clanaktivität, Kampfleistung, Vergleich, Benchmark, Handlungsbedarf, Ergebnisse | overview, dashboardCwlRounds, memberLiveDashboard, overviewManagement, overviewComparison, overviewPerformance, clanBenchmark, townHallSummary, operational, warParts | P/A/M/G, eigene Aufgabe nur gebundener Spieler, Admin-Funktionen nur P/A |
| Mitglieder: Kaderübersicht, Ansicht/Sortierung/Statusfilter, Leistungsmatrix, Bewertung, Kaderentwicklung, Spenden | members, memberAnalytics, memberClanDevelopment, reports, activityMonitor, member-nav | P/A/M/G; Matrix/Bewertung/Spenden adminbeschränkt |
| Regelwerk und Einstellungen: Clanregeln, Score-Gewichtung, Aufnahmekriterien | activity, memberValue, recruitmentPolicy, member-nav, managementDetails | P/A; unberechtigte Direktaufrufe prüfen |
| Spielerprofil (eigener, anderer, ausgetretener Spieler): Übersicht, Kampf, Aktivität, Ausbau, Historie, Bewertung; Notizen/Verwarnungen, Dorf-Import, Rollenverwaltung | player, playerDashboard, playerSummary, playerArchive, villageHistory, managementDetails, rushRisk | P/A/M/G; Aktivität eigenes Profil oder Admin, Bewertung/Notizen Admin; Import P oder eigener Account; fremde Adminrechte nur P |
| Mein Konto: Identität, Sitzungen, eigenes Dorf, Login-Historie, Datenimporte | account, villageHistory, clanBenchmarkImport, clashspotImport | P/A/M/G; Dorf P/A/M, Login-Historie P/A, Referenzimporte und alle Sitzungen beenden nur P |
| Anmeldeseite: Mitglieder-Login/Tag/Token/Dorf-JSON, Admin-/Gastpasswort, Demo, Validierung, Fehlermeldung | account, index.html, main.js | nicht angemeldet; erfolgreiche und fehlerhafte Loginpfade |
| CW: aktueller Krieg (kein Krieg, Vorbereitung, Kampf, beendet), Planer, Historie, Detail und Gegnerprofil | wars, war, warParts, warPlanCard, cwMatchupList, warMatchupRow, matchupMetrics, liveOpponent, clan, war-nav | P/A/M/G; Bearbeitung P/A |
| CW-Analyse: Einstieg, Kampfleistung, Angriffsnutzung, Kriegsstatistik, Prognosebilanz, Regelprüfung | reports, war-nav | P/A/M/G; Prognose/Regelprüfung P/A |
| CWL: Tabellen & Runden, Spielerdetails, persönliche Aufstellung, Kaderplanung, Kriegsplanung, Saisonprognose, Spielerwertung inkl. Bonus, Saisonhistorie | cwl, cwlPlanner, cwlSimulation, cwlLineups, cwlMatchupList, memberCwl, cwlRoundSummary, cwlPlanOutput, cwlHistory, cwlScorecard, cwlBonus, warParts, war-nav | P/A/M/G; Planung/Bonus P/A; keine Anmeldung/manuell/API, Planung/Vorbereitung/Kampf/beendet/nicht erfasst; 15/30 |
| Überfälle: aktuelles Wochenende, Angriffe & Verteidigung, Historie, Spielerstatistik | raids, reports, event-nav, operational | P/A/M/G; aktiv/beendet/fehlend, aktuelle und ausgetretene Teilnehmer |
| Clanspiele: aktuelles Event, Historie, Spielerstatistik, Erfassung und Belohnungen | games, event-nav, operational, reports | P/A/M/G; geplant/aktiv/beendet, erfasste/nicht erfasste Teilnehmer |
| Gegner-/Clanprofil, Vergleich, Rush-/Defensivrisiko | clan, liveOpponent, townHallSummary, rushRisk | P/A/M/G mit bestehenden Daten-/Rollenlimits |
| Öffentliche Datenschutzerklärung/Nutzungsbedingungen | privacy.html, terms.html | alle, auch abgemeldet; gleiche Typografie/Fokus/Theme soweit sinnvoll |

Legacy-Routen (reports, activity, blacklist, members/history) sind Weiterleitungen bzw. alternative Einstiege, keine neuen UI-Familien. Deep links, Rückpfad, Scrollposition, Auswahl und Sortierung erhalten; keine neue Berechtigung durch UI-Vereinheitlichung.

## 2. Komponentenmatrix und Soll-Referenz

Die Referenz bezeichnet das bestehende geeignete Muster als Ausgangspunkt, nicht eine Freigabe jedes aktuellen Details. Nur gleichartige Funktionen zusammenlegen; z.B. Tabellen bleiben Tabellen, Matchups behalten eine gespiegelte Darstellung, Navigation mit Links und lokales Umschalten mit Buttons behalten ihre richtigen semantischen Rollen.

| Schritt / Familie | Ist: Hauptimplementierung und Varianten | Soll: gemeinsamer Renderer/Vertrag | Integration / Besonderheiten |
|---|---|---|---|
| 6.3.2 Navigation | mobile-nav.js; ui.seg/bindToggle; war-nav, member-nav (2), event-nav, player.js#playerProfileNav; drei CWL-Rundennav-Renderer: dashboardCwlRounds, cwl, cwlPlanner | Gemeinsamer Nav-Renderer für Links/Buttons; eigener RoundSelector mit R-Nummer, Wappen, Status, optional Freigabestatus, stabile Geometrie; bestehendes zentriertes CW/CWL-Submenü und Dashboard-Rundenkarte als Referenz | Dashboard, CWL Tabellen & Runden (auch Member), Kader-/Kriegsplanung; Profil, Regeln, CW, Raids, CG; nav state, aria-current/pressed/selected, Tastatur, sichtbare Fokusmarke. Freigabestatus ist eine Zusatzzeile, nicht Ersatz für Kriegsstatus. |
| 6.3.3 Auswahl/Filter | ui.select/bindSelect, seg, chips, mountMultiSelect; native .select/.input in cwlPlanner, warPlanCard, reports, activity, memberValue, overviewPerformance, townHallSummary; Auswahl-Dialoge in cwlPlanner | Standard-Feld, Select, MultiSelect und Search/ChoiceDialog mit einheitlichen Labels, Icon-/Status-Slots, Dropdown-Padding, Fokus und Overflow; kein Zwang, native Auswahl durch Dialog zu ersetzen | alle Filter/Spieler-/Saison-/Gegnerauswahlen, Profil, Importe, CW/CWL; ehemalige Spieler unten/farbig; bestehende Kriterien/Sortierung/gespeicherte Auswahl unverändert |
| 6.3.4 KPI-/Statistikmodule | ui.kpi, eigene KPI-Markups in cwl, dashboard, player, playerSummary u.a.; overviewComparison.comparisonTile, roundSummaryHtml, clanBenchmark | kpi/KpiGrid, einheitliche Labels/Wert/Einheit/Subtext/Trend; Vergleichs-KPI und kompakter KPI als explizite Varianten; bestehendes CWL-/Dashboard-KPI-Muster | alle Module, Profil, Veranstaltungen, Bewertung, Benchmark, Konto; — für unbekannt, 0 nur bei realer Beobachtung, Werte/Abdeckung nicht verstecken |
| 6.3.5 Kriegskarten/Aufstellungen/Matchups | warParts.warHero/futureCwlHero, dashboardWarDetailsHtml, warPlanCard, cwlMatchupList, cwMatchupList, warMatchupRow, matchupMetrics, cwlLineups, cwlRoundSummary, memberCwl | bestehende warHero/warMatchupRow/compactMatchupHtml als Basen, gemeinsamer Slot-Vertrag, gemeinsame Chancen-Metrik, eine Vergleichs-/Aufstellungsdarstellung; nur zusätzliche Planner-Controls | CW/CWL Dashboard, aktuelle Kriege, Historie, Runde, Planer, Member-Aufgaben, Gegnerdialog; Live/Forecast/Prewar/Ende korrekt trennen, reale Slots/TH, 2 CW Angriffe, keine doppelten Ziele, veröffentlicht vs. Entwurf |
| 6.3.6 Spieler-/Kader-/Clankarten | members.card/sportingCard, operationalPlayer, raidIdentity/raidMemberCard, games.playerTile, cwlLineups.lineupPlayerHtml, warMatchupRow.warPlayerCell, player.js, clan.js, townHallSummary, liveOpponent | gemeinsame Spieler-Identitätszeile (TH-Icon, Name, Zusatz, Status, Link), Clan-Identität (Wappen/Name), standardisierte Liste/Kachel/Identity-Header als Größenvarianten | Mitglieder, Profile, Aufgaben, CW/CWL, Raids/CG, Historie, Gegner, Account; keine privaten Status bei M/G, historische TH und ausgetretene Teilnehmer behalten |
| 6.3.7 Tabellen & Listen | ui.mountTable/tableData/mountPagedList; rohe Tabellen in cwlBonus, cwlSimulation, cwlHistory, warParts, villageHistory, clashspotImport, reports, wars; reports.mountWarReportCards | shared Table mit optional fixer Reihenfolge, Sortierung, Sticky-Spalten, Regionslabel, Pagination, leeren Zellen und Scrollhinweis; eindeutige List-/Ranking-Variante für kartenbasierte Berichte | alle Tabellen inkl. Planerkader, Standings, Bonus, Saisonarchiv, Forecast-Matrix, Profilarchive, Dorf-/Importhistorie, Raid-Ligen, Analyseexports; Matrix/Komplexheader ggf. optionaler Slot, nicht flachvereinfachen |
| 6.3.8 Diagramme | charts.chart/lineConfig (Chart.js Theme, lifecycle); SVG/HTML-Charts in wars, cwlSimulation/history, playerSummary, memberAnalytics, reports, overview; Benchmark/League bars und Legends | gemeinsame ChartFrame, Achsen/Ticks, Datenlücken, Legende, Tooltip, Zeitreihe/Verteilungs-/Balkenchart als getrennte Typen; league-display Icons, Chart.js lifecycle erhalten | alle Historien, Profile, CW/CWL-Prognose, Raid-Trophäen/Liga, CG, Benchmark, Spenden, Score, Dashboard; echte Skalen/Zeiträume/Einheiten, keine falsche Null oder dekorative Ersatzdiagramme |
| 6.3.9 Buttons, Badges, Icons, Farben | .btn/.btn-primary/.btn-danger, Icons in util, league-display, warParts.phaseBadge/resultBadge, raids.raidMembershipBadge, games.playerStatus, Mitglieder-/Planner-/Warnstatus mit lokalen Klassen | gemeinsame Button-Varianten (Text/Icon/Aktion/Destruktiv), StatusBadge semantische Palette, Badge/Icon-Größentokens; TH statt RH; league-display und thImg als Assetquelle | alle Seiten inkl. Konto/Login; Haken/X für Kenntnisnahme/Entscheidung, nicht nur Farbe, tooltip/aria-label, disabled/loading/focus; Statuswerte nicht verändern |
| 6.3.10 Benachrichtigungen/Aufgaben | memberLiveDashboard.taskHtml/memberTasksHtml/dashboardTargetsHtml, operational.taskCard, overviewManagement (Admin), managementDetails | gemeinsames Notification-/TaskLayout mit Titel, Begründung, Ereignis/Frist, Matchup optional und standardisierten Aktionen; fachlich getrennte Member/Admin-Modelle | Dashboard, persönliche War-/Event-Aufgaben, Admin-Handlungsbedarf; Deduplizierung/Kenntnisnahme/Warnlogik und Links beibehalten, keine vertraulichen Daten |
| 6.3.11 Formulare/Dialoge/Login | account, player, villageHistory, clanBenchmarkImport, clashspotImport, activity, memberValue, games, cwlPlanner, warPlanCard, liveOpponent; .field/.input, native confirm/prompt, native dialog und eigene Notiz-/Absence-Formulare | shared Field/FormActions/Dialog/ValidationMessage; einheitliche LoginCard als authentifizierungsbezogene Variante; Zugangsdaten und Bestätigungen nicht in allgemeinen Daten-Renderern | Anmeldeseite, alle Kontoformen, Profile/Notizen/Rechte/Importe, Regelwerk, Planer, CG; Fokus/ESC, Eingabefehler, disabled/submitting, sichere Destruktiv-Bestätigung; keine Auth- oder Datenänderung |
| 6.3.12 Abstände/Raster/Typografie | app.css: Basis, Shared UI rhythm (1743), Profilregeln (1588/1653/2614), Dashboard- und CWL-Overrides (2678/2878/3190/3364 u.a.) | ein Token-Satz für Gap/Padding/Radius/Type/Control-height, gemeinsame PageHead/CardHead/Card/Grid/Disclosure; kompakte Varianten explizit, Abweichungen nur für Inhalt | alle Seiten und Zustände, mobile Breakpoints, gleichartige Karten und Trennlinien bündig, kein Überlauf oder unnötiger Leerraum |
| 6.3.13 Zustände | ui.empty/noDataMessage, chart-load-notice in charts, direkte p.note/card.empty, loading Texte/fehlende Daten in view Modulen | EmptyState/LoadingState/ErrorState/UnavailableState mit optional Retry; Semantik, Layoutslot, einheitliches wording DE/EN | alle Views einschließlich geschützte/unbekannte Daten, fehlende Gegner/Prognosen, Fehler der API, Login/Import; keinen echten Nullwert zu fehlend umdeuten |
| 6.3.14 CSS-/Markup-Konsolidierung | app.css 3.489 Zeilen; zahlreiche überlagerte Seiten- und Zustandsspezifische Regeln (z.B. .seg, .cwl-round-tabs, .overview-round-tabs) | redundante Styles und Renderer erst nach vollständiger Migration + Referenzprüfung entfernen, Komponenten/Token dokumentieren | alle Familien; spezifische fachliche Varianten behalten, CSS-Reihenfolge/Breakpoints/Print/Theme prüfen, keine blind gelöschten Klassen |
| 6.3.15 Abnahme | scripts/ui-regression.mjs mit zwei Sprachen und vier Größen; vorherige erfolgreiche Tests sind ausgewählte Routen, keine vollständige Rollen-/Zustandsabdeckung | vollständige Seiten-/Rollenmatrix plus Interaktionen, Bild-/DOM-Vergleich, Rechte- und Datenintegritätstests | 1440/768/390/320 und DE/EN, alle Rollen + signed-out, ausgewählte historische/aktive/fehlende Daten und alle relevanten Dialog-/Filterzustände; Testbranch vor Freigabe |

## 3. Konkrete Befunde

1. CWL-Rundenauswahl: dashboardCwlRounds.js:52–57 und cwl.js:153 erzeugen nahezu identisches Markup aus unterschiedlichen Datenquellen; cwlPlanner.js:301 erzeugt eigene Tabs mit zusätzlich Freigabestatus. Dashboard hat eigenes CSS (.overview-round-tabs, #dashboardCwlRounds, .dashboard-season-compact), Planer eigenes Button-Raster. Unbestätigte/abgeschlossene Runden können unterschiedlich beschriftet sein. Gemeinsam rendern, fachlich korrekte Metadaten aus resolveCwlRound/Planer-Resolver beziehen, ohne Entwürfe an Member/Gast zu leaken.
2. Navigationszustände sind nicht dasselbe wie Darstellung. navigation-state.js, viewState, backHref und bestehende Route-Callbacks sind Grundlage, nicht ersetzen. Mehrfach implementiertes Subnav-Markup darf durch gemeinsamen Renderer ersetzt werden, nicht durch Änderung der URLs bzw. Auswahllogik.
3. mountTable hat sortierbare Header, Pagination, Spaltenbreiten, scrollbare Region und Nullwerte; rohe Tabellen umgehen Teile davon. Einige sind feste Rangfolge oder mehrdimensionale Prognosematrizen; daher nicht zwangsweise jede Tabelle sortierbar machen. Alle bekommen gemeinsame Shell und Zell-/Headergestaltung.
4. KPIs sind bereits weit verbreitet zentral, aber lokale Layouts und eigene KPI-Elemente definieren Überschriften, Wertgrößen und Zusatzzeilen separat. Shared KPI als Basismodul ausbauen, fachliche Vergleichsmodule nicht als generische Zahl reduzieren.
5. War-Hero und Matchup-Komponenten existieren bereits zentral; nicht neu erfinden. Unterschiede der Diagramme und Aufstellungen zuerst auf vorhandene Komponenten zurückführen; Quellen für Spielaufstellung, Prognose, veröffentlichte Zuweisung und Historie getrennt halten.
6. Login/Konto teilen .field/.input/.btn, aber eigenes Layout, separate Fehler-/Statusmarkups und Importkomponenten. Profile haben lokales Tab-Markup und mehrere eigene Card-/KPI-Layouts. Diese Oberflächen sind ausdrücklich im Umfang, einschließlich Gastkonto und nicht angemeldet.
7. Chart.js hat bereits zentrale Theme-/Tooltip-/Lifecycle-Defaults. HTML/SVG-Grafiken, manuelle Legenden und Charts benötigen gemeinsame Rahmen/Labels/Legenden, nicht zwangsläufig denselben Plot-Algorithmus.
8. Die CSS-Regeln der letzten Redesigns überschreiben oft frühere Regeln. CSS-Konsolidierung erst nach Montage jeder Familie und Tests; gemeinsame Selektoren, keine bloße Verlagerung der Sonderregeln.

## 4. Arbeits- und Abnahmeregeln

- Struktur/Abstände werden einmal zentral definiert. Lokales Markup nur für fachlich notwendige Zusatzslots. Keine Änderungen an Berechnungen oder Datenmodell im Rahmen der Designsystem-Migration.
- Je Familie: Referenz bestimmen, alle Fundstellen migrieren, alte Renderer/CSS nach Nutzungssuche entfernen, Unit/DOM/Browser-Regression und visuelle Prüfung, erst danach nächste Familie. Geänderte Dateien und Ausnahmen dokumentieren.
- DE/EN kurz und verständlich, TH und Score; keine unerwarteten Zeilenumbrüche, keine Layoutsprünge beim Zustandswechsel; mobile Labels lesbar, kontrollierter Scroll nur wo fachlich erforderlich.
- Gleiche visuelle Inhalte nutzen eine Komponente; nicht alle Inhalte gleich machen. Status, Rollen, bestätigte vs. vorläufige Daten, eigene vs. fremde Ziele, Teilnahme-/Datenabdeckung bleiben sichtbar und korrekt.
- Navigation: aktive Route, zurück, Browser Vor/Zurück, Scroll/Filter/Tab/Sortierung, erneutes Rendern, direktes Öffnen und Rollenwechsel testen.
- Zusatzabdeckung gegenüber 6.2: signed-out tatsächlich rendern, Loginfehler/Erfolgszustände ohne echte Zugangsdaten, Konto aller Rollen, Profiluntertabs für eigene/fremde/ausgetretene Spieler, sämtliche Adminregeln/Importe, CW-Analyse-Unterseiten, CW/CWL-Planerdialoge, CWL-Historie/Scorecard/Forecast, Raids- und CG-Unterseiten für alle Rollen. Permissions serverseitig testen.
- Prüfbarkeit: reproduzierbare Testdaten, mindestens vier Breiten, beide Sprachen; alle Phasen und leeren/fehlenden Fehlerzustände, relevante Interaktionen. Vor Livegang explizite Freigabe. Bestehende visuelle Hierarchie ist Referenz.

## 5. Quellinventar (statische Fundstellen)

Die folgende Auswertung zählt Textmuster im Quellcode (nicht gerenderte Komponenten oder eindeutige DOM-Instanzen). Unterschiede zwischen Template-Quellcode und Laufzeit sind ausdrücklich zu beachten. Die Bestandsaufnahme umfasst alle 52 JS-Dateien in public/js/views, zusätzlich die oben genannten zentralen Module und CSS. Legende: Nav = seg/chips/Nav-Helfer, Sel = select-Aufrufe bzw. HTML-Select, KPI = kpi()-Aufrufe bzw. kpi-Markup, Tbl = mountTable/HTML-Table, Chart = chart/lineConfig/canvas, Det = details, Form = form/input/textarea, Btn = button, Badge = badge-Markup. Null bedeutet keine Übereinstimmung, nicht dass die view keine Komponente indirekt verwendet.

| Modul | Nav | Sel | KPI | Tbl | Chart | Det | Form | Btn | Badge |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| account | 0 | 0 | 0 | 0 | 0 | 1 | 6 | 5 | 0 |
| activity | 6 | 2 | 9 | 1 | 0 | 0 | 6 | 3 | 4 |
| activityMonitor | 0 | 1 | 3 | 0 | 4 | 1 | 0 | 2 | 3 |
| clan | 3 | 1 | 0 | 0 | 0 | 1 | 0 | 1 | 1 |
| clanBenchmark | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 2 |
| clanBenchmarkImport | 0 | 0 | 0 | 0 | 0 | 0 | 2 | 1 | 0 |
| clashspotImport | 0 | 0 | 0 | 1 | 0 | 1 | 2 | 1 | 0 |
| cwMatchupList | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 4 | 0 |
| cwl | 5 | 1 | 6 | 1 | 0 | 4 | 0 | 1 | 1 |
| cwlBonus | 0 | 0 | 8 | 1 | 0 | 1 | 2 | 1 | 2 |
| cwlHistory | 0 | 0 | 4 | 1 | 0 | 1 | 0 | 0 | 1 |
| cwlLineups | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 2 |
| cwlMatchupList | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 4 | 0 |
| cwlPlanOutput | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 1 |
| cwlPlanner | 1 | 7 | 12 | 1 | 0 | 4 | 5 | 21 | 12 |
| cwlRoundSummary | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 1 |
| cwlScorecard | 0 | 0 | 0 | 1 | 0 | 1 | 1 | 1 | 2 |
| cwlSimulation | 0 | 0 | 3 | 2 | 0 | 1 | 0 | 0 | 1 |
| dashboardCwlRounds | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 1 | 1 |
| event-nav | 1 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| games | 1 | 2 | 23 | 0 | 3 | 3 | 4 | 1 | 1 |
| liveOpponent | 0 | 0 | 0 | 0 | 0 | 1 | 0 | 2 | 1 |
| managementDetails | 0 | 0 | 0 | 0 | 0 | 1 | 0 | 0 | 2 |
| matchupMetrics | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 1 | 1 |
| member-nav | 2 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| memberAnalytics | 0 | 3 | 11 | 2 | 13 | 3 | 0 | 0 | 2 |
| memberClanDevelopment | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 1 | 0 |
| memberCwl | 0 | 0 | 0 | 0 | 0 | 1 | 0 | 1 | 3 |
| memberLiveDashboard | 0 | 0 | 4 | 0 | 3 | 0 | 0 | 4 | 7 |
| memberValue | 2 | 1 | 4 | 1 | 0 | 2 | 4 | 2 | 4 |
| members | 3 | 4 | 6 | 0 | 0 | 0 | 0 | 3 | 5 |
| operational | 0 | 0 | 2 | 0 | 0 | 2 | 0 | 0 | 0 |
| overview | 0 | 0 | 13 | 0 | 3 | 0 | 0 | 0 | 4 |
| overviewComparison | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 1 |
| overviewManagement | 0 | 0 | 0 | 0 | 3 | 0 | 0 | 6 | 0 |
| overviewPerformance | 0 | 1 | 4 | 0 | 3 | 0 | 0 | 1 | 0 |
| player | 0 | 0 | 9 | 3 | 3 | 4 | 4 | 10 | 7 |
| playerArchive | 0 | 0 | 0 | 6 | 0 | 1 | 0 | 0 | 0 |
| playerDashboard | 0 | 3 | 10 | 0 | 3 | 0 | 0 | 6 | 0 |
| playerSummary | 2 | 0 | 0 | 0 | 0 | 3 | 0 | 1 | 0 |
| raids | 3 | 1 | 12 | 1 | 3 | 3 | 0 | 0 | 5 |
| recruitmentPolicy | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 1 |
| reports | 17 | 5 | 41 | 1 | 14 | 6 | 0 | 1 | 6 |
| rushRisk | 0 | 0 | 9 | 0 | 0 | 0 | 0 | 0 | 1 |
| townHallSummary | 0 | 1 | 0 | 0 | 0 | 0 | 0 | 1 | 1 |
| villageHistory | 0 | 0 | 0 | 1 | 0 | 1 | 2 | 1 | 1 |
| war-nav | 2 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| war | 4 | 1 | 0 | 0 | 0 | 1 | 0 | 1 | 1 |
| warMatchupRow | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| warParts | 0 | 0 | 0 | 1 | 2 | 6 | 0 | 0 | 14 |
| warPlanCard | 0 | 7 | 0 | 0 | 0 | 7 | 5 | 19 | 4 |
| wars | 4 | 1 | 0 | 1 | 0 | 1 | 0 | 0 | 0 |

### Nächster Schritt

6.3.2: zuerst gemeinsame Rundennavigation (Dashboard, Tabellen & Runden, Planer), danach Link-/Button-Untermenüs und gemeinsames Hauptnavigationsmuster. Key-/Routenverträge und planner-only Freigabeinformationen unverändert. Bei jedem Schritt: Integration aller Fundstellen und Abnahme, keine Änderungen an anderen Komponentenfamilien.

### 6.3.2.3 – Hauptnavigation und Header

- Desktop-Rail, Tablet-Navigation und mobiles Mehr-Menü verwenden dieselbe zentrale Zieldefinition (Route, Icon, Label) in `mobile-nav.js`. Links bleiben unverändert.
- Lesbare einzeilige Labels: DE „Überfälle“ / „Clanspiele“, EN „Raids“ / „Clan Games“. Rail 96 px statt 68 px, gleiche Iconstufe (22 px) und Hauptnav-Schrift (11 px) in beiden Sprachen. Aktiver Zustand mit bestehender Akzentfarbe, Hintergrund und Rahmen. Mehr-Menü behält die größeren Zeilenlabels.
- Header-Aktionen bleiben bündig; schmale Ansichten verwenden kompakte Konten-/Aktualisieren-Steuerelemente. Hauptadmin, Member-Admin, Member, Gast werden korrekt lokalisiert; angemeldet/nicht angemeldet bleiben getrennt. Kein zusätzlicher Theme-Schalter (Tool hat ein festes dunkles Theme).
- Navigation und Account-Disclosure werden bei unverändertem Zustand nicht unnötig ersetzt; Sprung zum Inhalt ändert die Hash-Route nicht. Keine Änderungen an den abgenommenen Untermenüs/Rundenwählern.
- Für isolierte Shell-Commits: `UI_SCOPE=shell` prüft nur Header, Hauptnavigation, Event-Ziele, Login-Shell, Rollen, Breakpoints, Mehr-Menü und Zurück/Skip-Link; vollständige Regression bleibt Standard für übrige Commits und manuelle Workflow-Ausführung. Gezielte Unit-Tests statt vollständiger Datenlogik-Regression bei dieser UI-Änderung.

### 6.3.3 – Dropdowns, Filter und Auswahlmarkierungen

- Ein gemeinsames natives Auswahlfeld (.select), 38 px Desktop / 44 px mobile, gleiche Pfeile, Abstände, Rundung und Fokus. Dashboard-Kader und Zeitraum sowie die CWL-Planer-Einstellungen verwenden jetzt dieselbe Darstellung. IDs, Werte, Ereignisse und Filterzustände bleiben bestehen.
- Semantische Markierung in select-options.js: win (grün), draw (grau), warn (gelb), loss (rot), prep (blau). Ein Punkt und eine lesbare Statusbezeichnung in den Optionen; bei Rich-Choices derselbe Punkt im bestehenden Statusbadge. Gold bleibt der Auswahlzustand, nicht die fachliche Bewertung. Unbewertete Optionen bleiben neutral.
- Verwendung in Raid- und CG-Spielerstatistiken, Status-/Empfehlungsfilter, CW-Historie-Mehrfachauswahl sowie CWL-Ziel- und Spielerwechsel. Farbzuweisungen beziehen bestehende Status-/Grade-Metadaten ein, keine neu berechneten Scores. Native System-Picker können Optionsfarben überschreiben; Punkt und Text bleiben verständlich.
- Mehrfachauswahl: Umbruch langer Namen/Status, Scrollen auf Touch, lokalisierte Entfernen-Aktion. CWL-Dialoge bleiben bewusst im Top Layer, damit keine Matchup-Karte durch lange Optionslisten verändert wird.
- Gezielter Prüfumfang UI_SCOPE=filters; vollständige Regression weiterhin Standard bei allen übrigen Commits und manueller Ausführung.

### 6.3.3 Nachprüfung – vollständige Auswahlkomponenten

- Quellinventar aller nativen Selects (auch dynamisch erzeugte Dashboard-, CW-/CWL-Planer-, Profil-, Mitglieder-, Berichts-, Raid- und CG-Controls), Mehrfachauswahl sowie CWL-Ziel-/Spielerwahl. Native Selects behalten Wert, Label, Formular- und Change-Vertrag. Ein zentrales delegiertes Dropdown öffnet für alle dieselbe sichtbare Liste; kein OS-abhängiger Optionsfarbanstrich. Die CW-Historie verwendet denselben Open-List-Renderer und dieselbe Tastaturnavigation für Mehrfachwahl.
- Gemeinsame Zeile mit neutraler Bezeichnung, optionaler Statusbadge mit Farbpunkt, optionalen Zusatzdaten und getrenntem goldfarbenen Auswahlhaken. CWL-Ziel-/Spielerwahl nutzt die gleiche Zeilenstruktur in ihrem bewusst beibehaltenen, viewportbegrenzten Dialog mit Prognosedetails.
- Ergänzte fehlende Statusmarker: Mitgliederbewertung, Raid- und CG-Eventstatus, aktuelle und ehemalige Spieler in CW-Historie, Raid- und CG-Spielerwahl. Gemeinsame Mitgliederstatusprüfung verhindert fälschlich rote Kennzeichnung bei fehlendem oder unvollständigem aktuellem Kader; keine neuen Bewertungs-/Prognosealgorithmen.
- Gemeinsame Popup-Geometrie, Scrollbegrenzung, Platzierung oben/unten, Escape, Tastaturauswahl, Suchsprung und deaktivierte Optionen. Keine lokale Popup-Markup-/CSS-Doppelung für Mehrfachauswahl.
- Gezielte Browserprüfung öffnet die Listen in DE/EN tatsächlich, prüft Markierungen, Auswahlhaken, sichtbare Breite/Höhe, Status- und Auswahlwechsel und die Mehrfachwahl. Live erst nach separater Freigabe.

- Nachprüfung: Die geschlossene Auswahl übernimmt keine Statusfarbe mehr. Alle Selects (auch CG-/Raid-Spielerwahl, Statusfilter und Events) behalten neutralen Hintergrund und Text; die Statusbezeichnung bleibt lesbar. Farbpunkte und Statusbadges erscheinen ausschließlich in der geöffneten gemeinsamen Optionsliste. Browserprüfung kontrolliert auch den Zustand nach einem tatsächlichen Spielerwechsel.

- Nachtrag 6.3.3: Gemeinsamer Spielerkopf in Überfälle → Spielerstatistik → Verlauf und Clanspiele → Spielerstatistik: identischer TH-/Namens-/Statusbereich, Select und Profillink, passende 3-/4-KPI-Anordnung. Gemeinsame TH-Auflösung aus aktuellem Kader und datierter Historie (CW/CWL, Raid, CG, Mitgliedshistorie); aktuelle Mitglieder zuerst, TH absteigend, Ausgetretene zuletzt. Eventleistungsberechnungen und Routen unverändert.

### 6.3.4 – KPI-Kacheln und Statistikmodule

- Ein gemeinsamer Metric-Renderer für Standard-, klickbare und kompakte KPIs: Label, Wert (inklusive HTML-Einheiten/Icons), Vergleich/Trend, Zusatztext. Null/fehlende Werte bleiben getrennt von beobachteten Nullen. Bestehende Aktionen, Filter und Datenquellen bleiben erhalten.
- Mit Dashboard, Profil, Bewertung, CWL-Kadervergleich, Liga-KPIs, Benchmark und Zeitraumvergleich abgeglichen; kompakte Slot- und Headline-Varianten bewusst erhalten. Die bestehenden Event-Spielerköpfe bleiben unverändert und übernehmen die gemeinsame Metric-Typografie.
- Diagramme dürfen nicht horizontal scrollen. CW-Historie, CWL-Ligaentwicklung und Ligaverlauf-Prognose passen in die verfügbare Breite; die Ligaverteilung nutzt bei dichtem oder schmalem Raster vertikal angeordnete horizontale Balken mit allen Ligaeinträgen und Anteilen. Tabellenüberlauf bleibt davon getrennt. Spezifische Achsen-/Tooltip-/Legendenverfeinerung folgt in 6.3.8.

- Belohnungsstufen-Nachtrag: Dashboard und CG-Detail nutzen dieselben normalen KPI-Kacheln; nur die gesamte Rahmenfarbe wechselt bei erreichten Stufen zu Grün. Keine Schatten-, Teilrahmen- oder Hintergrundmarkierung.

- Verbindlicher Gestaltungsstandard: Status-/Akzentkacheln erhalten ausschließlich eine vollständige, gleich breite farbige Rahmenlinie statt Teilrahmen oder Schatten. KPI-Raster füllen jede Reihe, auch bei wechselnder Zahl der Elemente; freie Restplätze sind nur beim Mitgliederkarten-Raster zulässig. Belohnungsstufen im Dashboard bei regulären sechs Stufen auf Desktop einreihig, bei schmalen Viewports vollständig gefüllte Reihen. Weitere Kartenfamilien werden bei 6.3.5–6.3.12 entsprechend geprüft. Strukturelle Trennlinien, Achsen und Diagrammmarkierungen bleiben funktionale Elemente.


### 6.3.5 – Kriegskarten, Aufstellungen und Matchups

- CW/CWL verwenden weiterhin dieselbe Scoreboard-Basis, einschließlich aller Rundenphasen. Die Datenresolver und Freigabe-/Zielregeln bleiben unverändert.
- Gemeinsamer Vergleichsrenderer für Kadervergleich, Angriffsansicht, KPI-Zähler, Filter und Tabellenkopf; fachliche CW-/CWL-Modelle liefern ihre eigenen Zeilen. Historische Ergebnisse zeigen die tatsächliche Zerstörung, Prognosen die Dreisternewahrscheinlichkeit; keine historischen Kaderzeilen als aktuelle Angriffschance einfärben.
- Einheitliche Matchup-Identität, Innenabstände und volle Statusrahmen in Dashboard, aktuellem Krieg, Archiv, CWL-Tabelle sowie beiden Planern. Rechte Seite gespiegelt; Planerzusätze und Auswahl-/Fixierfunktionen unterhalb des Matchups. Persönliche Detailvariante nutzt dieselbe Spieleridentität wie die kompakte Variante.
- CW-Planer verwendet die volle Kartenspalte statt schmaler Zielspalte. Bisher einseitige Zielzusammenfassung verwendet dasselbe Matchup mit Zusatzdaten, ohne Zielregeln zu ändern. Keine unvollständigen Restreihen bei Kaderwarnungen und Matchup-Zusatz-KPIs.

#### CWL-Planer: vorgezogene Nacharbeiten vor 6.3.6 (12.12.2026)

- Wechselbewertung nutzt das konkrete angezeigte Gegnerszenario und denselben Taktikresolver wie die Übernahme; manuelle/fixierte Ziele werden beim Austausch übernommen und übrige Fixierungen bleiben erhalten. Kadergrenzen und Stammspielerschutz bleiben getrennte Kriterien. Bei freier Zielwahl nur klar gekennzeichnete Empfehlung. Zielwahl berücksichtigt die tatsächliche Neuberechnung der unfixierten Ziele. Auswahlprognosen erst beim Öffnen berechnen.
- Fehlende Plätze in künftigen Entwürfen ergänzen, vollständige und feste Aufstellungen unverändert lassen. Fehlende Gegner verhindern keine vorläufige Freigabe eines vollständigen Kaders samt Strategie; Spielabgleich und historische Angriffsregeln bleiben unverändert.
- Rundenstatus: Kader vorl., Plan vorl., Ziele prüfen. Kadervergleich vor den Freigabeaktionen als sichtbarer, einklappbarer Bereich; Daten und TH-Verteilung unverändert. Vollständige Komponentenvereinheitlichung folgt unter 6.3.6, 6.3.9, 6.3.11 und 6.3.12.
- Isolierter Worker-Test der Vorschau: teilweise gespeicherter Saisonentwurf mit leeren R5–7 wird ergänzt, alle drei Runden lassen sich getrennt vorläufig veröffentlichen. Gezielte Browserprüfung im Preview-Workflow (Scope planner-fix).

- Nachprüfung CW/CWL: gemeinsame Zielbewertungsgrenzen und Beschriftungen; CW bewertet den einzelnen offenen Angriff bei unveränderten übrigen Slots und respektiert die Zwei-Angriffs-Regeln. Bewertete Optionen erst beim Öffnen im bestehenden Dropdown generieren. Freigabefunktion für alle möglichen CWL-Vorbereitungstage R1–R7 einschließlich jeweils offener Folgetage und gesperrter abgeschlossener/aktiver unbestätigter Tage geprüft. Eventkarten und Raid-Seitenkopf verwenden die kurzen Navigationsnamen Überfälle / Clanspiele und einheitlichen kurzen Abschlussstatus.

### 6.3.6.1 – Spielerkarten

- Gemeinsamer Spieler-Identitätsrenderer für Einzelkarten: TH-Icon, Name, Metadaten, feste Icon-Fläche und neutraler Platzhalter bei fehlender TH-Evidenz. Kompakte Karten für offene Aufgaben, Überfälle, Clanspiele und ausgetretene Kriegsteilnehmer nutzen dieselbe Struktur mit optionalem Ergebnis und Fußbereich.
- Kaderübersicht, Leistungsmatrix, Bewertung, Spendenrangliste, Gegneranalyse, alternative Angreifer und aktuelle Kriegsspieler nutzen die gemeinsame Identität; fachliche KPIs, Berechtigungen und Links bleiben erhalten. Statusrahmen nur vollständig; keine Teilrahmen.
- Gezielte Regressionstests für Identität, Karteninhalt und Rollensichtbarkeit; Browserprüfung der Einzelkarten auf schmalen und breiten Viewports in DE/EN. Kader-/Clankarten, Tabellen und weitere Komponenten folgen getrennt.

#### 6.3.6.1a–c – Nacharbeit nach visueller Abnahme

- Kaderübersicht: fünf Filter in einem Desktop-Raster. Keine Bewertung bündelt Unklar, Schonfrist und Unbewertet; die Einzelstatus bleiben für Regeln und Spielerprofile unverändert. Korrigierte CSS-Spezifität und responsive vollständige Reihen.
- Leistungsmatrix ist die Vorlage für analytische Spielerkarten. Gleicher Renderer und dieselbe Geometrie für Matrix, Raid und CG: TH/Name, zwei gleichbreite KPI-Slots mit Trennlinien, Evidenz-/Status-Fußbereich. Fehlende Werte bleiben unbekannt, CG-Teilwerte bleiben Mindestwerte; Ausgetretene erhalten vollen roten Rahmen. Ein-Kennzahl-Aufgabenkarten bleiben bewusst kompakte Zeilen.

### 6.3.6.2 – Kaderkarten

- Gemeinsamer TH-Verteilungsrenderer für Dashboard, Kaderentwicklung, CW/CWL-Gegnerkader, CWL-Rundenplaner (gemeldeter Kader und aktuelle/geplante Aufstellung) und Gegnerprofil. TH absteigend, sichtbare Anzahl und Anteil am jeweiligen Kader, echte Icons; fehlende TH-Evidenz separat. KPI- und Freigabelogik unverändert.
- Verteilung nutzt vollständige responsive Reihen mit gemeinsamen Icon-/Wertgrößen; die Planner-Vergleichsblöcke nutzen dasselbe Raster, Datenart/Zeitraum bleiben beschriftet.


#### Nacharbeit – persönliche Aufgaben und CWL-Übersicht

- Persönliche CW/CWL-Aufgaben nutzen kompakte Matchups im responsiven Aufgabenraster. Änderungen veröffentlichter Angriffsziele erscheinen ausschließlich in der zugehörigen Aufgabe (CW je Angriffsslot), ohne Quittierung. Sie fallen mit bestätigtem Angriff oder nicht mehr relevanter Freigabe automatisch weg.
- CWL-Dashboardkopf nutzt die gemeinsamen KPI-Kacheln; offene Kriegsaufgaben in CW und CWL nutzen die analytische Matrix-Spielerkarte mit TH, offen/genutzt und Aufstellungsposition. Bestehende Rollen und Datenquellen bleiben erhalten.

- Nach Rückmeldung: Das persönliche Matchup nutzt jetzt dieselbe `warMatchupRow` und `warMatchupMetric` wie der Planer. Keine separate KPI-Leiste. Die Modellgröße wird als Sternprognose bezeichnet; Gegnerhistorie bleibt erhalten. Einspaltige Aufgaben mit rechtsbündigem Aktionsbutton, gemeinsame Phasenbadges und semantische Farben (Planung Gold, Vorbereitung Blau, Kampftag Rot, Abschluss neutral).

- CW-Aufgaben: je offenem Angriffsslot eine Karte; veröffentlichte Ziele bleiben sichtbar, unverbindliche dynamische Vorschläge können pro Spieler/Browser ausgeblendet werden. Dieselbe Zielauflösung wie in der CW-Aufstellung (auch ohne veröffentlichten Plan); zweiter freier Vorschlag vorläufig, bereits selbst angegriffene oder unzulässige Ziele ausgeschlossen. Neue Ziele erscheinen wieder, Pflichten und Ist-Angriffe werden durch Ausblenden nicht geändert. Mein Matchup zeigt weiterhin sämtliche tatsächlichen und offenen Slots.


#### Ergänzung – Diagrammreferenz und Eventkopf

- Verbindliche Referenz für horizontale Balkendiagramme: Dashboard → Clanbenchmark und Ligaverteilung; gemeinsamer Renderer `benchmarkBarRow`. Beschriftung/echte Icons links, 15 px hoher Balken mit 4 px Radius, bündige Zahlen rechts, 13 px Label/Wert und 24 px Icons (mobil 11 px Label und 18 px Icons). Rangreihenfolge, Nullwerte, Skalierung und Einheiten bleiben fachlich korrekt; keine horizontale Scrollfläche.
- Legendenreferenz: Ligaverteilung mit kompakten, farblich zum Diagramm identischen Quadratmarkern und direkt zugeordnetem Text, mit einheitlichem Abstand; bei identischer Bedeutung kombinieren statt doppelt markieren. Median markiert den ganzen zugehörigen Balken in Benchmark-Gold, nicht durch Unterstreichung. Bei anderen Diagrammtypen nur die passende Legendenanatomie übernehmen; Datenfarben fachlich beibehalten. Bei 6.3.8 auf alle vergleichbaren Diagramme übertragen.
- Überfälle → aktuelles Wochenende ist die Referenz für den Eventkopf: gemeinsames `eventOverviewCard`, Zeitraum und Status im Rahmen, anschließend vier KPI-Kacheln mit identischem Raster, Innenabständen und Trennlinie zum eventspezifischen Detail. Clanspiele integrieren Fortschritt, Belohnungsstufen und Admin-Konfiguration in diesen Rahmen; bestätigte und geschätzte Grenzen bleiben unterscheidbar. Letzte Punkteänderung ist keine behauptete offizielle Endzeit.


#### Ergänzung – einheitliche KPI-Rahmen und Filter
- Analytische Kopfmodule verwenden einen gemeinsamen Rahmen mit Überschrift, zugehörigen KPIs und Inhalt; interne Trennlinien statt zusätzlicher Außenrahmen. Eigenständige Themen (Rangliste, separate Regelhistorie, Notizen, Archiv) bleiben selbstständige Karten. Mitgliederauswahl und Profilfilter rechtsbündig, mobil vollständige flexible Zeilen.
- Mitglieder: Kaderübersicht, Leistungsmatrix, Bewertung (Regelstatus und Handlungsbedarf zusammen), Kaderentwicklung (Kaderbewegung und Qualitätsverlauf), Spendensaison/Trend, Regeln und Score-Gewichtung. Profil: Übersicht, Kampf und Aktivität gruppieren die zusammengehörigen Daten; Ausbau, Historie und Bewertung behalten thematische Karten. Auch Clanspiele-Historie gruppiert KPIs und Punkteentwicklung. Keine Veränderung der Berechnungen oder Freigaberechte.

#### Ergänzung – CW-Kriegsanalyse
- Alle fünf Berichte: einheitliche Filter über gemeinsame Auswahlkomponente, KPI-Rahmen mit zugehöriger Auswertung, separate Detailbereiche nur für eigenständige Inhalte. Einstieg mit vollständigen Reihen und direktem Zugang auch zur Kriegsstatistik.
- Spielerkarten nutzen die gemeinsame TH-Identität und kompakte, durch Trennlinien gegliederte Kennzahlen. Ausgetretene Spieler sind vollständig rot umrandet. Prognose, Modellvergleich und Regelprüfung behalten sämtliche Evidenzdaten und Exporte; doppelte TH-/Wahrscheinlichkeitsangaben erscheinen nur einmal in der sichtbaren Karte.
- Angriffsquote und Sternverlauf behalten Zeitachse statt horizontaler Scrollfläche; Monatsbilanz verwendet die Legendenreferenz der Ligaverteilung. Keine Änderung von Berechnung, Prognosemodell, Regelbewertung oder Rollen.

- Nacharbeit: Analyse verwendet den Matrix-Renderer `playerStatCardHtml` für Spieler- und Planprüfkarten (zwei Hauptwerte, Evidenzfuß, weitere Kennzahlen aufklappbar); gemeinsame analytische Kartenbasis und Clanidentität aus CWL-Kadervergleich für Clanberichte. Einzelangriffe nutzen `warMatchupRow` und tatsächliche Angriffsmetriken; keine fingierten Matchup-Prognosen. Statusfarben stammen aus bestätigtem Mitgliedsstatus und nachweisbaren Verstößen. Filter und Sortierung nutzen die gemeinsame Auswahlliste; Sortierung und Seite werden beim Zurückkehren soweit gültig erhalten.

- Korrektur Einstieg: statt unterschiedlich breiter Sonderkacheln gemeinsames Dashboard-Aktionszeilenlayout, einspaltig mit gleicher Höhe und der regulären Seitenbreite (keine zusätzliche Maximalbreite), kurze Beschriftungen, vorhandene Icons und ein Pfeil. Keine Änderung an Berichtsseiten oder Zugriffsrechten.

#### Ergänzung – gemeinsame Seitenköpfe
- Member, CW, CWL, Überfälle, Clanspiele, Profile sowie CW-Analyse erhalten den gemeinsamen `section-page-header` im regulären Außenmaß. Titel/Identität links, globale Zeit-/Eventauswahl und verfügbare Exporte rechts, bestehender Zurücklink und vollständige Subnavigation im Rahmen. Gleichmäßig verteilte Navigationspunkte mit zentrierten Labels; mobile vollständige Reihen. Zweite Navigation für Regelparameter und Analyseberichte nutzt dieselbe Komponente.
- Inhaltsfilter bleiben direkt im zuständigen Rahmen; Kaderübersicht und Profilfilter wurden entsprechend eingeordnet. Beim Profil-Tabwechsel bleiben die Select-Elemente samt Wert und Listenern erhalten, auch im Ausbau; nicht zutreffende Filter bleiben unsichtbar. Rollen, Exporte, Datenberechnung und Route-State bleiben bestehen.

- Nacharbeit: CW-Analyse öffnet direkt die Kampfleistung; die zugriffsabhängigen Berichtstabs ersetzen die doppelte Menüübersicht. CW-/CWL-Aufstellungsvergleiche im Dashboard verwenden ebenfalls die volle Breite. Seitenköpfe reservieren gemeinsame Titel-, Aktions- und Hauptnavigationszeilen. Kontextnavigation in zweistufigen Bereichen folgt im gleich breiten, eigenen Rahmen, ohne Leerzeilen in anderen Seiten. Profilwechsel behalten die Profilkopfgröße.

#### Nacharbeit – CW-Kriegsanalyse: Datenintegrität (12.12.2026)
Chronologisch bearbeitet:
1. Verstoßanzeige liest die gemeinsame Managementbewertung einschließlich aktueller Regelperiode; tatsächliche Managementereignisse statt Kandidatenzähler. Keine Mutation und keine neue Verwarnungslogik.
2. Vorläufige Verstöße, nachgewiesene Zielverstöße, Nichtangriffe und sanktionierte Planverstöße getrennt. Sanktionen erst bei bestätigtem Ergebnis und vorhandener historischer Plan-Evidenz.
3. Anonyme CWL-Saisonaggregate bleiben im Rohverlauf erhalten, gehen aber nicht als Einzelkriege in Bilanz und Sternquote ein.
4. Erfasste Angriffe, bestätigte Angriffe und bestätigte verfügbare Slots getrennt; fehlende Teilnahme ist kein Nichtangriff.
5. Kampfleistung und Clan-Kampfdaten ergänzen historische eigene Clanauftritte aus dem gemeinsamen Archiv. Kein Einbezug fremder Clanauftritte in die Clanbilanz; KPI der Kampfleistung folgt dem gewählten Kaderfilter.
6. Gemeinsamer UTC-Enddatumsfilter für Kampfleistung, Angriffsquote und Kriegsstatistik einschließlich Archiv. Prognose-/Verstoßliste nach Enddatum sortiert.
7. Hinweise bei fehlgeschlagenem Datenabruf, Teilabdeckung und unbekannten Werten. Monatsdiagramme bilden Lücken ab; Null ist eine belegte Beobachtung.
8. Verteidigung: bester erfasster gegnerischer Angriff je Krieg, lokales und archiviertes Material dedupliziert; Anzahl der Kriege mit Verteidigungsbelegen sichtbar.
9. Prognosebilanz ergänzt paarweisen CW-Planvergleich mit vor Kampfbeginn belegter Planversion. Keine späteren Änderungen, keine eingefrorenen Standardpläne. Rekonstruktion, keine archivierte Live-Prognose. Alte tatsächliche Prognosewerte ohne Snapshot sind nicht wiederherstellbar.
10. Vorhandene KPI-Raster, Statistikkarten, Matchup-Renderer, Dropdowns und Rahmen weiterverwendet; Zusatzwerte und Planvergleich in DE/EN und Export. Keine neue UI-Familie oder Datenbankmigration.

Offen: produktive D1-Datenabdeckung und tatsächlich gespeicherte Prognose-Snapshots, vollständige Rollen-/Geräteabnahme; reguläre Fortsetzung bei 6.3.6.3 (Clankarten), dann 6.3.7–6.3.15.

### 6.3.6.3 – Clankarten
- Gemeinsame Clanidentität und Wappenauflösung aus dem bestehenden Kadervergleich, mit festen Standard-, Kompakt-, Tabellen-, Team-, Runden- und Headergrößen.
- Dashboard, CW/CWL-Kriegskarten, Ligenstand, Saisonprognose, Rundenleiste, persönliche CWL-Ansicht, Kadervergleich, Clanprofil, Kriegshistorie und Überfallgegner auf die gemeinsamen Renderer umgestellt. Fehlende Wappen behalten den vorgesehenen Platz; CWL-Ersatzwappen nur bei identischem Clan-Tag. Keine Änderungen an Prognosen, Freigaben, Rollen oder Datenbank.
- 6.3.7 ff. bleiben offen; separate Abnahme der Darstellung in der Vorschau.

### 6.3.6.4 – gemeinsame Kriegsansichten (Ergänzung)
**Verbindlicher Gestaltungsstandard:** Die gemeinsame CW-/CWL-Kriegskarte hat bei gleicher Bildschirmgröße in Planung, Vorbereitung, Kampftag, Abschluss sowie unabhängig von Kader-/Zielfreigabestatus identische Außenmaße, Raster, Abstände, Trennlinien, Balkenpositionen und Kennzahlen-Slots. Nur Inhalte, Farben und Zustandsbeschriftungen wechseln. Auch fehlende Prognosen und unbekannte Gegner dürfen keinen Layoutsprung verursachen. Keine Freigabeinformation verändert die Geometrie. CWL-Rundenwechsel müssen ohne Verschieben der umgebenden Module funktionieren. Balken und Legenden folgen Clanbenchmark/Ligaverteilung (15 px, 4 px Radius, einheitliche Marker), wobei Ergebnis- und Clanfarben fachlich getrennt bleiben.

Chronologische Arbeitsschritte:
1. **6.3.6.4.1** Redundante Rundendetail-Navigation: zukünftig nur eine gemeinsame Rundenübersicht (auch alte round-N-Links); bei erfassten Kriegen ein Link nach den Aufstellungsinformationen, bis zusätzliche Detailfunktionen integriert sind. Historische Kriegsrouten und Aufgabenlinks bleiben erreichbar.
2. 6.3.6.4.2 Gemeinsames Aufstellungs-/Angriffsmodul einschließlich einzigartiger beidseitiger Angriffsstatistik.
3. 6.3.6.4.3 Gemeinsame Rahmen-, Flächen- und Planerhierarchie für sämtliche CW-/CWL-Ansichten.
   - 6.3.6.4.3.1 Gemeinsames Flächen- und Rahmensystem: Seite rahmenlos, eigenständige Funktionskarten mit Standardrahmen, sekundäre funktionale Gruppierung mit einheitlicher neutraler Fläche bei Bedarf, Einzelinhalte transparent mit Trennlinien. Gleiche Funktion und Hierarchie = gleicher Grauton, Rahmen, Radius, Padding, Gap; semantische Statusfarben getrennt. Bestehende Theme-Tokens nutzen, keine unnötigen Rahmen oder beliebigen Grautöne.
   - 6.3.6.4.3.2 Gemeinsames Planer-Grundlayout für CW Kriegsplan bearbeiten und CWL Kriegstagsplanung, identische Modulreihenfolge und Kartenbreiten. CWL-Rundenauswahl und saisonübergreifende Kaderplanung bleiben eigene Funktionen.
   - 6.3.6.4.3.3 Planungssteuerung und Strategieauswahl: Kriegstag steuern und Strategie und Zielabdeckung gleichartig gestalten, gemeinsame Aktions-/Statuspositionen, Optimierung und Planvergleich. Fachliche Strategien erhalten.
   - 6.3.6.4.3.4 Gemeinsame Spieler-/Gegnerkarten, Zielauswahl, Bewertungsfarben, Fixierung, Dropdowns ohne Overflow; CW zwei Angriffsslots, CWL einen und zulässige Spielerwechsel; erledigte Angriffe schützen.
   - 6.3.6.4.3.5 Einheitliche Speicher-/Freigabeaktionen, Entwurf/Status/Fehlermeldungen, ohne die fachlich unterschiedliche Freigabelogik und Berechtigungen zu ändern.
   - 6.3.6.4.3.6 Anwendung auf aktuellen Krieg, CW-Planer, Historie, Details, alle CW-Analysen, CWL-Tabelle/Runden, Kaderplanung, Kriegstagsplanung, Saisonprognose, Spielerwertung/Bonus, Saisonhistorie, zugehörige Dashboard-Module und Gegner-/Clanvergleiche.
   - 6.3.6.4.3.7 Visuelle Abnahme Desktop/Mobil, Light/Dark, gleiche Rahmen-/Flächenhierarchie, keine zustandsabhängigen Geometriesprünge; Sonderregeln identifizieren.
4. 6.3.6.4.4 Kriegskarte über alle Phasen und Freigaben exakt geometrisch vereinheitlichen, Balken/Legenden am Benchmark ausrichten.
5. 6.3.6.4.5 Prognoseanalyse und -verlauf integrieren.
6. 6.3.6.4.6 Alle Fundstellen auf gemeinsame Module umstellen, überflüssige Wiederholungen entfernen.
7. 6.3.6.4.7 Zustände und Berechtigungen prüfen.
8. 6.3.6.4.8 Datenintegrität und Zielauflösungen absichern.
9. 6.3.6.4.9 Rücknavigation, Rundenauswahl und Filterzustände absichern.
10. 6.3.6.5 Ausklappbare analytische Spieler-/Clankarten und Rasterstabilität (Details unter der Zeile, keine Streckung benachbarter Karten).
11. 6.3.7 Tabellen vereinheitlichen.


**Verbindliche Arbeitsweise:** Jeden Unterpunkt chronologisch einzeln umsetzen, gezielte Tests, Regression, visuelle Abnahme und Dokumentation; erst danach den nächsten beginnen. Keine parallelen UI-Umbauten, keine Änderung der Algorithmen, Daten oder Berechtigungen durch reine Layoutmigration. Produktivfreigabe nur nach ausdrücklicher Bestätigung. 6.3.6.4.1 ist implementiert (31e3b305), Abnahme ausstehend; erst danach 6.3.6.4.2. Unter 6.3.12 das Flächen-/Rahmensystem auch auf die übrige Anwendung übertragen. Drei bereits vor .1 bestehende Regressionstestfehler separat klären; nicht als neue Fehler der Navigation einstufen.

#### Umsetzungsstand 6.3.6.4 (12.12.2026)
- .1–.2: Rundennavigation und gemeinsames Aufstellungs-/Angriffsmodul implementiert; Nutzerabnahme erteilt.
- .3: gemeinsame rahmenlose Planerbasis, neutrale Funktionsflächen, Spielerzeilen, Strategieauswahl, Speicheraktionen; CW-Zweifachslots und CWL-Freigaben bleiben fachlich getrennt.
- .4: gemeinsame feste Kennzahlenslots, Balken und Legenden auch bei fehlender Prognose; keine erfundenen Daten.
- .5: gemeinsame Prognoseanalyse mit explizit rekonstruiertem Verlauf; historische Original-Snapshots werden nicht behauptet.
- .6–.9: gemeinsame Renderer in den Kriegsansichten, Rollenprüfung, validierte tatsächliche Zielauflösung, Ausschluss anonymer Saisonaggregate aus Einzelkriegs-Feed, persistente Runden-/Filterzustände und Berichtsnavigation.
- Automatisierte Prüfung: 641/641 lokale Tests erfolgreich; zweisprachiger Browserlauf 48997796040 erfolgreich (vor den letzten Navigation-/Feed-Nacharbeiten); abschließender Browserlauf auf dem Testbranch separat prüfen. Produktivdaten und Live-Deployment unverändert; manuelle vollständige Sichtprüfung aller Ansichten und Gerätekombinationen nicht als durchgeführt behauptet.
- Weitere Arbeit außerhalb dieses Blocks: 6.3.6.5 und 6.3.7 ff. Nicht Bestandteil dieser Umsetzung.

#### Korrekturprüfung 6.3.6.4 (nach Produktivabnahme)
Die vorangegangene Einstufung als abgeschlossen war verfrüht. Die tatsächliche CW-Einbettung hatte bis zu vier Rahmenebenen; die CWL- und CW-Planerkarten verwendeten verschiedene Bedienmodelle. Die abgeschlossene Kriegskarte war im Browser 4,2 px höher als die übrigen Phasen.
- Nacharbeit auf feature/cwl-planner: gemeinsame Spielerplanungskarte mit einer Identität, 1/2 Angriffsslots, rahmenlosen Slotzeilen, gemeinsamer Lock-Komponente und gleicher bewerteter Ziel-Dropdown-Bedienung (Spielertausch weiterhin nur dort, wo fachlich zulässig).
- Eingebettete CW-Ansicht übernimmt Layoutklassen; keine zusätzlichen Außenrahmen der eingebetteten Funktionsgruppen. Gemeinsame Strategie-/Angriffsziele-Module und gleich positionierte Speicherzeilen.
- Feste Höhen und Slots der Kriegskarte; zusätzliche Browserassertion misst tatsächliche Koordinaten und nicht nur Rundennavigationsbuttons. Prognoseverlauf einmal pro Krieg, rekonstruiert; vollständig beobachtete Kennzahlen nicht doppelt im Aufstellungsmodul.
- Noch zu bestätigen: abschließende Browserprüfungen in DE/EN (auch reale Rahmenwerte, Zielauswahl, Phasenmaße), visuelle Prüfung sämtlicher Zielansichten. Die Vorschau verlangt nach Aktualisierung erneut eine Anmeldung. Keine neue Produktivfreigabe.

Gezielter zusätzlicher Testlauf: Planer-Zielauswahl, Freigabe und tatsächliche Einzelangriffsänderung über das gemeinsame Dropdown.

#### Abschluss der Korrekturprüfung
- 641/641 lokale Tests erfolgreich; vollständige Browserregression DE/EN (49000461288) und gezielte Planerprüfung DE/EN (49000629868) erfolgreich. Geometrie- und Rahmenassertionen auf 4e15384 in DE/EN (49000769807) erfolgreich: 1440, 390 und 320 px; Admin und Member; sechs Runden mit unterschiedlichen Phasen und Freigaben; identische tatsächliche Kartenmaße. Abschließender Screenshotlauf 49001248370 auf f06f6728: test (en): success, test (de): success.
- Deutsche CW/CWL-Spielerkarten bei 1440 und 390 px aus dem Browser-Artefakt tatsächlich gesichtet: identische neutrale Fläche, Kopf- und Zielzeilen, Auswahl und Fixierung; CW zwei Slots, CWL ein Slot mit saisonbezogener Zusatzinformation. Keine zusätzliche Rahmenverschachtelung in den Slots. Die Anwendung deklariert ausschließlich Dark Mode; Light Mode existiert nicht und kann deshalb nicht abgenommen werden.
- Die Umsetzung und automatisierte Regression des Blocks sind abgeschlossen. Vollständige manuelle Live-Sichtprüfung sämtlicher historischer/analytischer Ansichten wurde nicht durchgeführt; die Vorschau ist anmeldegeschützt. Nutzer hat den laufenden CW live geprüft. Keine neue Produktivfreigabe. Nächster Roadmap-Punkt: 6.3.6.5.

#### 6.3.6.4 – zusätzliche Nutzerkorrekturen (offen, vor 6.3.6.5)
- **6.3.6.4.10** Mein Matchup / persönliche Benachrichtigungen: identische Kartenbasis, Statusposition, Aktionen und Zielkennzeichnung in Dashboard, CW/CWL und persönlichen Ansichten. Verbindlich: kein Begriff „Erwartungswert“ in Spielerbenachrichtigungen (auch EN: kein „expected value“); verständliche „Erwartete Sterne“, „Dreisternechance“, „Vorschlag“, „Verbindliches Ziel“; tatsächliche Resultate klar getrennt. Keine fiktionalen Daten.
- **.11** Gemeinsames optimiertes Live-Kriegsmodul für CW und CWL: tatsächlicher oder prognostizierter Stand, Clanidentität, Phase, Timer, Prognose, Angriffsnutzung, Kadervergleich. Gleiche Modulgeometrie bei gleicher Bildschirmbreite und unabhängig von Phase, Freigabe und unbekanntem Gegner; CW zwei Slots, CWL ein Slot; Rundenwahl und saisonbezogene Informationen außerhalb des gemeinsamen Kerns.
- **.12** Kampfleistung als bilaterale Vergleichsbalken mit einheitlichen Theme-Tokens (15 px, 4 px Radius), Clanfarben getrennt von Bewertungsfarben, eigene/gegnerische Werte direkt am Balken; Sterne auf Skala 0–3, Prozentwerte auf 0–100; bestätigte Angriffe sind Datenabdeckung, nicht Angriffsnutzung. Teilabdeckung und unbekannte Daten sichtbar, keine künstliche Null. Keine doppelte Darstellung gleicher Kennzahlen.
- **.13** Aufstellungen/Kriegsdetails und fehlendes Modul „Offene Kriegsaufgaben“ in CW ergänzen bzw. vereinheitlichen. Gemeinsame Aufgabenkomponente für CW und CWL, im Dashboard und jeweiligen Kriegsseiten; bestätigte offene Slots, Spielerzahl, Frist, Zielstatus und Planerlink. Admin- und Memberansicht fachlich getrennt; außerhalb des aktiven Kampftags keine offenen Angriffe erfinden. Prüfen, warum bestehender taskCard-Aufruf in wars.js nicht überall sichtbar ist (warTasks/Phase/Routing/Role); tatsächliche Ursache belegen.
- **.14** Einheitliches Clanchat-Modul CW und CWL, kontrollierte Textfeldhöhe, resize:none, interner Scroll bei langen Nachrichten; kopieren und bearbeiten, keine automatische externe Übermittlung.
- **.15** Taktische Nachrichten auf Basis bestehender CW-/CWL-Zielauflösung und Optimierung (Regeln, Bindung, fixierte Ziele, reale Angriffe, zusätzlicher Sterngewinn, verbleibende Zeit, Freigaben, bedingte Zweitangriffe); Englisch als vorgeschlagener Standard für internationalen Clan, keine nicht freigegebene Änderung als Anweisung ausgeben.
- **.16** Datenkonsistenz zwischen Planer, Benachrichtigung, Aufgaben und Nachricht; gleiche Zielquelle und Statussemantik; tatsächliche Ergebnisse vor Prognosen; fehlende Daten, freie Zielwahl, verlassene Spieler und veraltete Freigabe korrekt behandeln.
- **.17** Vollständige Fundstellenmigration und Regression, keine Altversion: warParts.js (warHero/futureCwlHero/dashboardWarDetailsHtml/overviewWarComparison), warMatchupRow.js (warComparisonHtml/warBilateralAttackStatisticsHtml), cwMatchupList.js, cwlMatchupList.js, matchupMetrics.js, memberLiveDashboard.js, memberCwl.js, overview.js, dashboardCwlRounds.js, wars.js (Aktueller Krieg/Plan bearbeiten/Historie), war.js (Details, historische CW/CWL), cwl.js (Tabelle/Runden und persönliche Übersicht), cwlPlanner.js, cwlPlanOutput.js, warPlanCard.js, operational.js (Daten und Darstellung), zusätzlich sämtliche indirekten Aufrufer, Prognose-Refresh, ältere Routen und Berichte durch repo-weite Suche erfassen. Keine alte Renderfunktion, CSS-Sondervariante oder redundante Karte verbleiben lassen; gemeinsame Komponenten zentral ändern. Browserprüfung DE/EN, Admin/Member, 1440/390/320 px, Planung/Vorbereitung/Kampftag/Abschluss und Freigabezustände; Screenshotvergleich jeder Fundstelle, echte DOM-Geometrie, klickbare Aktionen, keine Überläufe, keine unerwünschten Layoutsprünge. Erst dann Abschluss und weiter mit 6.3.6.5. Keine Produktivfreigabe ohne ausdrückliche Anweisung.

#### Weitere verbindliche Kriterien / fachlicher Vorschlag (12.12.2026)
- .10/.16/.17: Bestehende Benachrichtigungsregeln, Phasen- und Zielstatusbadges, semantische Farben, Zieländerungshinweise, Aktionspositionen und Wegklicklogik müssen erhalten bleiben. CW-Slots einzeln; nur unverbindliche dynamische Zielvorschläge wegklickbar (Schlüssel Krieg/Slot/Ziel), nie Pflichtziele oder die zugrunde liegende offene Aufgabe; neues oder geändertes Ziel wieder anzeigen. Keine Einführung einer pauschalen CWL-Wegklickfunktion ohne fachliche Prüfung. Regression mit persistentem Dismissal, Reload, Zielwechsel, erledigtem Angriff und Rollen.
- **6.3.6.4.18 (offen)**: Regelbewertung ungenutzter CW-Zweitangriffe. Befund: activity-model.js wertet verfügbare minus genutzte Slots plus Planstrafe aus; warPlan.js nennt jeden ungenutzten Zweitangriff Pflichtangriff und zählt ihn als Managementereignis. Vorhandene Prognosebeteiligungs-Logik zur Schonung vollständig geräumter CW ist nicht gleich der Managementbewertung. Eine zentrale, evidenzbasierte Klassifikation vorsehen: erster Angriff bleibt Pflicht; CWL unverändert; ungenutzter verbindlicher CW-Zweitangriff nach nachweislich gültiger Regel (inkl. tatsächlichem Bindungs-/Freigabestatus, keine rückwirkende Pflicht) bleibt regelrelevant. Freier/optionaler Zweitangriff bei bestätigtem 100%-Clear (alle Basen drei Sterne) ist entschuldigt, auch bei 100%-Unentschieden. Bei nicht vollständig geräumtem Feld und Niederlage regelrelevant als nicht genutzte Chance, keinesfalls als bewiesene individuelle Ursache des Verlusts. Vorschlag für übrige Fälle: Sieg trotz unvollständigem Clear ohne automatischen Verstoß bei unverbindlichem Zweitangriff, Unentschieden ohne Clear wie Niederlage (offene Verbesserungschance), sofern belastbare Daten vorliegen. Unbekannter Endstand/unklare historische Bindung: keine automatische Sanktion ohne Evidenz. Physische Angriffsstatistik und Regelbewertung getrennt; keine Doppelzählung pro Krieg, Schonfrist und vorhandene Managementschwellen beachten. Gemeinsame Bewertung in Management, Analysen, Planprüfung, Aufgaben, Benachrichtigungen und Chat; bei vollem Clear optionale offene Slots nicht mehr als dringende Aufgabe darstellen. Historische Vorschriften/Verwarnungen nicht stillschweigend umschreiben. Testmatrix für alle Kombinationen und Archivlücken. Fachlicher Vorschlag noch nicht implementiert.

- **6.3.6.4.19 (offen)**: Admins können automatisch ermittelte Regelverstöße im Mitgliedermanagement einzeln aufheben (aus aktiver Wertung entfernen) und wiederherstellen, unabhängig von War-/Raid-/Clanspiel-/Spieler-Rohdaten. Persistenter, serverseitig autorisierter Override anhand stabiler Ereignisidentität (Spieler, Regel, Ereignis-ID), optionaler Grund, Zeitpunkt und Akteur; Auditverlauf erhalten, kein Wiederauftauchen durch Refresh/Rebuild, keine pauschale Unterdrückung späterer Ereignisse. Aktive Regelzähler, Status, Empfehlungen und darauf basierende automatische Sanktionen konsistent neu bewerten; manuell erteilte Verwarnungen getrennt behandeln, keine stillschweigende Löschung. Statistik, Angriffsnutzung, tatsächliche Resultate, Prognose-Evidenz und Rohdatenexport unverändert; Regelberichte kennzeichnen aufgehobene Ereignisse separat. Prüfen, ob bestehende Management-Overrides wiederverwendbar sind. Tests für Rollen, Persistenz, erneute Berechnung, Wiederherstellung, Deduplikation und unveränderte Statistiken. Noch nicht implementiert.

#### Zwischenstand Umsetzung .10–.19 (Entwicklungsbranch)
- .10 Gemeinsame neutrale Oberfläche für persönliche Kriegskarten und Benachrichtigungen; vorhandene Badges, Wegklickschlüssel und Zieländerungshinweise erhalten. Sichtprüfung offen.
- .11–.12 Gemeinsame bilaterale Balken im Hero/Kampfleistungsrenderer, getrennte Datenabdeckung, feste gleichartige Gridtracks (15 px Balken), alte überlappende Gridtracks korrigiert. Browserprüfung noch nicht bestätigt.
- .13 Ursache des fehlenden CW-Aufgabenmoduls: wars.js delegiert die aktuelle Ansicht früh an war.js; neuer Aufruf in tatsächlicher Detailroute sowie Dashboard CW/CWL. Optionale Slots nach vollständigem Clear ausgeblendet, tatsächlich genutzte Slots getrennt.
- .14–.16 Bounded Chat-Feld (144 px, resize:none), CW Live-Text nutzt dieselbe Zielauflösung wie CW-Planer; CWL verwendet bestätigte Freigabe. Zusätzliche Prüfung von Vorbereitung, freier CWL-Zielwahl, dynamischen Vorschlägen, Zielkonflikten und indirekten Fundstellen offen.
- .17 Regressionssuite erweitert bzw. Messung bei asynchronem Rundentausch atomar gemacht. Vorherige Läufe lieferten zeitweise Null-Geometrie für neu gerenderte Elemente (nicht als bestandener Test werten); erneuter Lauf erforderlich, vollständige visuelle Migration bleibt offen.
- .18 Gemeinsame Klassifikation optionaler Zweitangriffe bei bestätigtem Clear/Sieg bzw. Verlust/Unentschieden; unbewiesene Bindung oder Ergebnis als unklar, erster Angriff weiterhin verpflichtend. Tatsächliche Statistiken getrennt. Zusätzliche Tests für Regelmatrix und Ausnahmelogik. Nachweis der korrekten Darstellung in allen Reports und Live-Ansichten verbleibt.
- .19 Neuer separater auditierbarer D1-Speicher, Admin-POST zum Aufheben/Wiederherstellen, zentrale Liste im Mitgliedermanagement, Regelberechnung, Snapshot und Aktivitätsübersicht nutzen Overrides. CW/CWL, Clan Games, Raids sowie belegte aggregierte Regelmessungen unterstützt. Einzelereignisse stabil; aggregierte Messung kann bei neuen Belegen erneut bewertet werden. Kontextzugänge, UI-Filter, optionaler Grund im Formular, vollständige Browserprüfung und Langzeit-/Wiederherstellungsregression noch zu vervollständigen. Keine Änderung der Rohdaten oder manuell erteilten Verwarnungen.
- Lokaler kombinierter Regressionstest: 644/644 bestanden (vor letzten geringfügigen CSS-/Bindungsänderungen). Kein Live-Deployment. Block nicht als vollständig abgeschlossen markieren, bis alle offenen Prüfungen und Fundstellen abgeschlossen sind.


### Mitgliederbewertung – Regelverstoßverwaltung pro Spieler (2026-12-12)
- Separate klanweite Ereignisliste entfernt; Kategorieübersicht bleibt.
- Gemeinsamer Editor im ausklappbaren Spielereintrag und Spielerprofil → Bewertung. Aufheben/Wiederherstellen nutzt denselben Ereignisschlüssel; keine Änderung der Rohstatistiken.
- Neutrale Oberfläche, bestehende Statusbadges, flache Detailhierarchie und responsive Ereigniszeilen; geöffnete Einträge bleiben bei Aktualisierung erhalten.
- 38 gezielte lokale Tests bestanden; Browser-Regression für eingeklappte/ausgeklappte Einträge und Profil ergänzt. Visuelle Live-Abnahme steht aus.


#### Sequenzielle Nachprüfung .10–.19 (12.12.2026)
- .10: 21 gezielte lokale Tests; isolierte Browserprüfung DE/EN 49006108098 erfolgreich, einschließlich persistenter Vorschlags-Ausblendung, verbindlicher Ziele, tatsächlicher Angriffe und Statusgeometrie.
- .11–.12: 11 Layout-/Angriffsvergleichstests plus zusätzlicher Test für Teilabdeckung; Browserprüfung 49006172250 DE/EN erfolgreich. Deutsche Screenshot-Artefakte der CW- und CWL-Planerkarten bei 390 px tatsächlich geprüft. Keine neue visuelle Identität.
- .13: CWL-Rundenansicht erhält dieselbe aggregierte Aufgabenkarte wie CW, mit unveränderten Admin-Aktionsrechten; gemeinsame Frist ergänzt. Keine Aufgaben außerhalb des Kampftags.
- .14: Veraltete resize:vertical-Deklaration entfernt; festes 144-px-Feld und interner Scroll. 
- .15–.16: Gemeinsamer taktischer Chattext auch für gespeicherte CW-Vorbereitungspläne; freie, bedingte, veröffentlichte und unbekannte Ziele unterschieden, verlassene Spieler ausgeschlossen, CWL-Draft nicht als veröffentlichte Anweisung ausgegeben. 32 gezielte Konsistenztests erfolgreich.
- .17: Fundstellen des gemeinsamen War-Hero-, Vergleichs- und Aufgabenrenderers erneut gesucht; vollständige Browserregression um eingeklappte/ausgeklappte Mitgliederbewertung, Profil und Chatfeld ergänzt. Vorheriger vollständiger Lauf 49005550342 DE/EN erfolgreich; jüngste vollständige Regression ausstehend.
- .18: Test für Live-Clear, ersten Pflichtangriff, CWL, belegte und zeitlich unklare Planbindung ergänzt.
- .19: Optionaler ereignisbezogener Grund in beiden Ansichten, dauerhafte Speicherung und idempotente Aufhebung/Wiederherstellung geprüft; administrative Sanktionen von unveränderten tatsächlichen Planverstoß- und Angriffszahlen getrennt. 
- Produktivfreigabe nicht erfolgt. Finale browserbasierte Sichtprüfung aller Fundstellen und neuester Commits sowie produktive D1-Daten bleiben ausstehend. 

### 6.3.6.5 – Analytische Spieler- und Clankarten (13.12.2026)

Abgeschlossen auf dem Testbranch. Die Regeln gelten für zusätzliche Kennzahlen. Fachliche Aktionen wie „Bezirke ansehen“ und Profilverlinkungen bleiben eigenständig.

- Kein Zusatzwert ergibt keinen Detailbereich. Ein oder zwei Werte stehen direkt auf der Karte. Ab drei relevanten Zusatzwerten kann „Weitere Kennzahlen“ die Details unter der Kartenreihe öffnen. Fehlende Werte und Wiederholungen entfallen, gemessene Nullen zählen.
- CW → Kriegsanalyse. Angriffsquote und Statistiken bleiben ohne Zusatzaktion. „Verfügbar“ bleibt für Sortierung und Export erhalten. Einzelangriffe unter Verstöße zeigen Angriffsnummer, Reihenfolge und bei Bedarf den Krieg direkt. Kampfleistung, Prognosebilanz und Verstöße nutzen die gemeinsame Mengenregel.
- CWL → Kadervergleich & Angriffsquoten. Kader und Aufstellung zeigen genutzte und verfügbare Angriffe sowie Spieler mit Daten direkt. Die TH-Verteilungen bleiben nebeneinander.
- Spielerprofil → Historie → Clanhistorie. Die Karten zeigen Kriege, Angriffe, Sterne und ab zwei Angriffen den Durchschnitt. Einsätze belegen keine Mitgliedschaftsdauer. Auch mehrzeilige Namen lassen die Werte einer Kartenreihe auf gleicher Höhe.
- Übersicht → Clanbenchmark. Ø Zerstörung und Dreisternequote stehen direkt bei der Kampfleistung und beziehen sich auf dieselben gewerteten CWL-Angriffe.
- Mitglieder → Kader. Alle Ansichten führen direkt ins Profil. Die Leistungsmatrix vermeidet doppelte Angriffszahlen. Die Mitgliederbewertung behält Verstöße beim Spieler.
- Clanspiele zeigen Bonus und Maximum in der Eventübersicht und den persönlichen Fortschritt unter dem Balken. Bei unvollständigen Punkten entfällt die Restberechnung. Überfälle zeigen Gold je Angriff direkt. Bei einem Angriff entfällt der doppelte Sternedurchschnitt.
- Einzelne Karten behalten die Spaltenbreite. Ergebnis-Badges haben eine eigene Spalte. Pro Raster öffnet sich ein Detailbereich, der bei Größenwechsel der ausgewählten Zeile folgt. Erneuter Klick, Schließen oder Escape schließen ihn.
- CW/CWL erfasst bis zu fünf fehlende Gegnerprofile nach Kriegserkennung und je fünfminütigem Durchlauf während der Vorbereitung. Nur passende Messwerte der letzten sechs Tage fließen in den Kadervergleich ein. Offene Bearbeitungsansichten aktualisieren nur die ausstehende Vergleichszeile.

659 automatisierte Tests bestanden. Browserprüfungen mit Demodaten über cw-analysis und analysis-details in DE/EN bei 1440, 768, 390 und 320 px. profile-refresh simuliert fehlende, teilweise und vollständige Messungen. Einzelne externe Wappen waren lokal nicht verfügbar. Kein produktiver Spiel-API-Test.

### 6.3.6.6 – Gegnerspielerprofile (13.12.2026)

Umgesetzt im bestehenden Testbranch. Alle Einstiege nutzen liveOpponent.js mit playerIdentityHtml, seg und compactKpi. Die Navigation bleibt beim Scrollen sichtbar.

- Übersicht zeigt im laufenden Krieg die Prognose für den ausgewählten Angreifer und bei Kriegsende zuerst das Ergebnis. Mögliche Angreifer bleiben auf berechtigte Rollen begrenzt. Defensivrisiko und Rush bleiben getrennte Größen.
- Kampfleistung zeigt Angriffe und belegte TH-Vergleiche. Der lokale Kriegsvergleich berücksichtigt abgeschlossene CW/CWL im gegnerischen Clan ohne ausgewählten Krieg. Zusätzliche Daten aus der Clanansicht haben eine eigene Quellenangabe. Keine leeren TH-Balken.
- Ausbau zeigt den Profilstand, die Referenz und die verfügbaren Kategorien. Im Krieg werden Einzelstufen auf Abruf geladen. Die Zuordnung der Begleiter kommt aus der bestehenden Referenz. Die Berechnung bleibt unverändert. Ohne Kriegskontext werden nur verfügbare Ausbaudaten verwendet.
- Rush-Anzeige ab 85 % grün, ab 60 % gelb, darunter rot. Unbekannte Werte bleiben neutral. Der Defensivrisiko-Status folgt weiter der bestehenden Risikobewertung.
- Gastzugriff ohne Live-Anfrage. Der technische CW-Selektor wird in Englisch nicht mehr übersetzt.
- 662 Tests bestanden. UI_SCOPE=opponents prüft die Dialoge in der lokalen Demo auf Deutsch und Englisch, einschließlich 1440, 768, 390 und 320 px für Dashboard, CWL und Clan sowie zusätzlicher Einstiege und Rollen auf Mobilbreite. Kein produktiver API-Test.

Nächster Punkt 6.3.7 – Tabellen und Listen. Modellempfehlung GPT-6.3 Astra · Mittel.
