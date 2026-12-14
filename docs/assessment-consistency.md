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
19. Rot kennzeichnet einen bestätigten Regelverstoß, Gelb die erreichte positive Toleranz, Blau die Schonfrist. Ohne relevantes Ereignis gilt „Noch nicht relevant“. Fehlende Nachweise reichen nicht für „Erfüllt“. Empfehlung und Regelstatus sind getrennt.
20. Regression mit Node 24 über `node --test tests/*.test.mjs`. Für die isolierte Demo je einen Browserlauf über `UI_SCOPE=summary-frame UI_QUICK=1 node scripts/ui-regression.mjs` sowie die Bereiche `rewards`, `analysis-details`, `cwl-roster` und `planner-fix` ausführen. Echte Mitgliederdaten ausschließlich im privaten Leseworkflow prüfen. Keine personenbezogenen Testdaten im Repository speichern.

### Grenzen

Die Prognose kennt ein Abwesenheitsdatum erst bei bekanntem Rundenstart. Eine Freigabe im Saisonplan ist keine rückwirkende Aufhebung eines Verstoßes. Eine Aufhebung im Management ist keine nachträgliche Änderung einer gespielten Runde. Bei neuem Modell oder geänderter Konfiguration muss sich erst wieder vergleichbare Historie aufbauen.
