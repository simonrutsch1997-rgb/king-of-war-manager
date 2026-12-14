# Mitgliederbewertung, Planung und Prognosen

## 1. Abhängigkeiten

| Eingang | Berechnung | Nutzung |
|---|---|---|
| Beitritt, Tageskader, Abwesenheit und Eventdaten | Bewertbare Ereignisse | Regeln, Score, Aktivitätsnachweis |
| Bestätigte Kriegsangriffe, Plan vor Kampfbeginn | Pflichtangriffe und tatsächliche Nutzung | Zuverlässigkeit, Planer, Simulation, Aufnahme, Leistungsmatrix |
| Grenzwerte, Ausnahmen und Verstöße | Regelstatus und Managemententscheidung | Kader, Profil, Dashboard, Warnungen, Berichte |
| Gewichte und Bewertungsfenster | Score und Datenabdeckung | Rangliste, Tageswerte, Clanentwicklung |
| Saisonkader, Verfügbarkeit und veröffentlichte Ziele | CWL-Rotation und Zielwahl | Wechsel, Spieltag, Chat und persönliche Nachrichten |

Die sportliche Prognose verwendet Kampfdaten. Score, Verwarnungen und Raid-Punkte sind keine Multiplikatoren für Sterne. Historische Spielstatistiken bleiben auch bei aufgehobenen Verstößen erhalten.

## Prüfschritte und fachliche Entscheidungen

2. Ein gemeinsames Ereignisfenster liefert Raid- und Clanspielnachweise für Regeln und Score.
3. Ein Abruffehler bleibt unbekannt. Ein fehlerhafter älterer Raid entwertet kein bereits bestätigtes Wochenende. Bei fehlendem Startkader oder widersprüchlicher Angriffssumme gibt es keine angenommene Null.
4. Zum Ereignisstart zählen Mitgliedschaft, Schonfrist und eingetragene Abwesenheit. Ein explizit belegter CWL-Einsatz bleibt eine Zusage. Helden-Upgrades werden nicht aus fehlenden Angriffen abgeleitet.
5. Die Statistik zählt alle tatsächlich möglichen Angriffe. Für die Zuverlässigkeit zählt die belegbare Pflicht. Ein vollständiger Sieg ohne verbindlichen Zweitangriff kann damit 1/2 Nutzung und 1/1 Pflichterfüllung ergeben.
6. Ein Krieg mit mehreren Pflichtversäumnissen zählt pro Regel höchstens einmal. Die CWL hat eine eigene Toleranz. Erreichen der erlaubten Anzahl ist noch kein Verstoß.
7. Die aktiven Regeln liefern Zeitraum und positive Zielvorgaben. Sonst gelten die Score-Zielwerte. Verfügbare Faktoren werden auf 100 Prozent umgerechnet. Die Datenabdeckung bleibt separat sichtbar.
8. Das Kampfmodell berücksichtigt belegte Angriffe. In der Zuverlässigkeit schließen unbekannte Pflichten die betreffende Beobachtung aus. Reine Archivdaten ohne Plan belegen keine nachträgliche Zweitangriffspflicht.
9. CW-Planung und offene Aufgaben unterscheiden optionale Angriffe und berücksichtigen im administrativen Plan die hinterlegten Abwesenheiten.
10. CWL-Rotation, Optimierung und Wechsel beachten erlaubte Ausfälle, Aufhebungen und Freigaben bezogen auf die jeweilige Saison. Die Mitgliederbewertung verwendet dagegen ihren rollierenden Zeitraum.
11. In der administrativen Vorschau filtern Sperren und bekannte Abwesenheiten den Ersatzkader. Bestätigte Kriegsdaten und veröffentlichte Aufstellungen behalten Vorrang. Private Verfügbarkeiten werden nicht an Mitglieder verteilt.
12. Der Bonus besitzt eine eigene Auswahlregel. Dort zählen auch einzelne verpasste Einsätze, jedoch keine aufgehobenen oder entschuldigten Fälle im administrativen Kontext.
13. Bei Aufnahme und Inaktivität dienen tatsächliche Spielbelege der Einschätzung. Ein fehlender Raid allein beweist keine Inaktivität.
14. Eine Aufhebung ändert die Verwaltungsentscheidung. Spielstatistik und beobachtete Leistung bleiben bestehen. Eine laufende Verwarnung erfordert für eine erneute Eskalation einen neuen Vorfall.
15. Erinnerungen an laufende Events und Meldungen zu abgeschlossenen Verstößen sind getrennt. Bestehende Bestätigungen bleiben erhalten.
16. Kader, Bewertung und Profil verwenden gemeinsame Bewertungen. Die Leistungsmatrix bleibt eine sportliche Ansicht.
17. Der Anteil aktiver Clanmitglieder ist von der persönlichen Angriffsquote zu unterscheiden. Ein Mitglied mit 4/6 Angriffen hat 66,7 Prozent genutzt.
18. Berichte und Exporte unterscheiden rohe Fehlangriffe und bewertete Ereignisse. Tageswerte verwenden Modellversion 4. Alte Momentaufnahmen werden nicht überschrieben.
19. Die Einstufung wird gemeinsam für Profil, Mitglieder, Dashboard, Filter, Exporte und tägliche Auswertung berechnet. Gelb gilt bei einem Einsatzhinweis, einem einzelnen Verstoß, ausgeschöpfter positiver Toleranz oder einer aktiven Verwarnung. Rot gilt bei mehreren verletzten Regeln, wiederholten gewerteten Ereignissen derselben Regel, Überschreiten der CWL-Toleranz, einem neuen Vorfall nach Verwarnung oder zwei aktiven Verwarnungen. Schonfrist und fehlende Daten bleiben getrennt. Das Archiv unterscheidet die Statusversion 2 vom bisherigen Schema. Die Score-Version bleibt unverändert.
20. Regression mit Node 24 über `node --test tests/*.test.mjs`. Für die isolierte Demo je einen Browserlauf über `UI_SCOPE=summary-frame UI_QUICK=1 node scripts/ui-regression.mjs` sowie die Bereiche `rewards`, `analysis-details`, `cwl-roster`, `planner-fix`, `cwl-offense`, `profile-refresh` und `warcards` ausführen. Echte Mitgliederdaten ausschließlich im privaten Leseworkflow prüfen. Keine personenbezogenen Testdaten im Repository speichern.

### Grenzen

Die Prognose kennt ein Abwesenheitsdatum erst bei bekanntem Rundenstart. Eine Freigabe im Saisonplan ist keine rückwirkende Aufhebung eines Verstoßes. Eine Aufhebung im Management ist keine nachträgliche Änderung einer gespielten Runde. Bei neuem Modell oder geänderter Konfiguration muss sich erst wieder vergleichbare Historie aufbauen.

### Kadervergleich in CW und CWL

Die gemeinsame Kriegskarte vergleicht die beiden konkret angezeigten Aufstellungen, auch in geplanten Runden. Sie verwendet vorhandene Messwerte mit passender Rathausstufe und höchstens sechs Tagen Abstand zum jeweiligen Stichtag. Fehlende Profile werden beim Anzeigen automatisch in Gruppen von bis zu fünf angefragt. Ein Rundenwechsel beendet die restlichen Anfragen der alten Karte. Während der Erfassung bleiben Planer und Auswahl erhalten.

Bei beendeten Kriegen hat ein vollständiger Stand zum Kampfbeginn Vorrang. Bei Lücken wird für beide Seiten geprüft, ob die jeweils neuesten Profile mehr Spieler oder beide Seiten abdecken. Der Wechsel gilt für die komplette Vergleichszeile und wird mit „Aktuelle Profile“ gekennzeichnet. Bei Gleichstand bleibt die historische Ansicht. Eine Teilabdeckung zeigt die Anzahl erfasster Spieler. Ein fehlender Wert zählt niemals als null Prozent.

Der Abruf mit `comparison=1` liefert nur Messwerte, ohne neue Einträge in der Spielerdatenbank oder den historischen Trainingsdaten anzulegen. Anders als bei der planmäßigen Erfassung bleiben Ergebnisse des Nachladens zeitlich begrenzt im Browser. Die Offensivanzeige ändert weder Prognosen noch Platzierungen oder Regelbewertungen.

## CW- und CWL-Teilnahme

Die Bewertung nutzt volle Tage ab Beitritt oder erster Sichtung zuzüglich Schonfrist im eingestellten Zeitraum. Hinterlegte Abwesenheiten pausieren die Zählung. Das Soll je 30 Tage wird proportional abgerundet und durch abgeschlossene CW und tatsächlich belegte CWL-Einsätze begrenzt. Ohne fälliges Soll, bei fehlender Gelegenheit oder unvollständigem Kriegslog entsteht kein Abzug für Kriegsteilnahme. Sobald die Daten reichen und das Soll fällig ist, fließt der erreichte Anteil mit der konfigurierten Gewichtung in den Score ein.

Eine Unterschreitung ergibt einen gelben Hinweis für die nächste Aufstellung. Sie erzeugt keinen Regelverstoß und keinen Verwarnungsvorfall. Die Anmeldung bleibt im Clanchat. Pflichtangriffe, Rohstatistiken, Aufstellungsberechtigung, Prognosen und CWL-Rotation bleiben unabhängig. Statusversion 3 und Scoremodell 5 trennen die neue Bewertung von älteren Vergleichswerten. Bestehende Tagesstände bleiben erhalten.
