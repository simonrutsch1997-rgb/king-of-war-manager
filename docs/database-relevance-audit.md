# Punkt 12: Datenbank-Relevanz (2026-12-10)

Basis: gemeldete Live-Tabellen, aktuelles Worker-Schema, SQL-Aufrufer,
Frontend-Funktionen und anonym aggregierte Prüfung des statistischen Exports.
Keine Live-Daten geändert. Der Export enthält keine Auth- oder Meta-Tabellen;
deren tatsächliche Inhalte und zusätzliche Altspalten sind nicht verifiziert.

## Inventar

| Tabelle | Zweck / Verbraucher | Entscheidung |
|---|---|---|
| wars | Einzelangriffe, Aufstellung, Prognose, Matchup-Training | behalten |
| warlog | historische Ergebnisse, auch ohne Einzelangriffe | behalten |
| cwl_groups | Saison, geloste Runden, Kader, Liga | behalten |
| raids | Raid-Teilnahme und Ergebnisse | behalten |
| clan_daily | tägliche Clan-Kennzahlen und Clanprofil | behalten |
| member_daily | Kader, Mitgliedschaft, Entwicklung, Aktivität, Berechtigungsprüfung | behalten |
| meta | Status, Cache-Versionen, Historiencache, Leases, Planregeln | behalten |
| player_activity_evidence | Aktivitätsnachweise und Beobachtungszeitraum | behalten |
| offense_profiles | aktueller Angriffs-/Rush-Stand, Scouting | behalten |
| offense_history | historische Entwicklung und zeitbezogene Matchup-Auswertung | behalten |
| player_archive | Quellen getrennt nach Spieler; Historie, Ligakontext, Benchmark | behalten |
| scouting_clans | Gegner-Scouting-Cache | behalten |
| member_value_settings | Bewertungsparameter und Revision | behalten |
| clan_rules | Regelbewertung und Revision | behalten |
| activity_monitor_daily | tägliche Aktivitäts-/Managemententwicklung | behalten |
| activity_monitor_notes | Managementnotizen und Abwesenheiten | behalten |
| games_players | laufender Achievement-Basisstand | behalten |
| clan_games_seasons | Saisonerkennung und Zeitgrenzen | behalten |
| clan_games | Teilnahme, Baseline, Punkte je Saison | behalten |
| cwl_plans | geplante Aufstellungen und Freigabe | behalten |
| war_plans | Ziele, Regeln, eingefrorene Kriegspläne | behalten |
| member_first_signin | erster Login | behalten |
| login_events | Admin-Anmeldelog | behalten |
| shared_sessions | gemeinsame Admin-/Gast-Sitzungen | behalten |
| member_sessions | individuelle Sitzungen | behalten |
| player_admins | delegierte Adminrechte | behalten |
| player_admin_audit | Verlauf der Adminrechte | behalten |
| village_snapshots | ausgewertete Dorfstände und Entwicklung | behalten |
| auth_limits | Schutz vor Login-Missbrauch | behalten |
| blacklist | entfernte Sperrliste | Altlast |
| blacklist_alerts | entfernte Warnungen | Altlast |
| discord_links | entfernte Discord-Anbindung | Altlast |
| auth_sessions | ersetzte Sitzungsstruktur | Altlast |
| role_cache | nicht mehr referenziert | Altlast |
| player_checks | nicht mehr referenziert | Altlast |
| _cf_KV | Cloudflare-intern | nicht anfassen |
| sqlite_sequence | SQLite-interne Sequenzen | nicht anfassen |

Die übermittelte Namensliste umfasst 37 Tabellen (die damalige Cloudflare-Anzeige meldete 35): 29 Anwendungstabellen, sechs Altlasten und zwei Systemtabellen.

## Spalten und Sammlungen

* Identitäten, Datums-/Saison-/Rundenfelder, Indizes und Revisionen dienen
  Zuordnung, Abfragen, Update-Konflikten und historischen Reihen.
* Clan- und Mitgliedersnapshots enthalten zugleich SQL-Kennzahlen und JSON.
  Diese strukturelle Redundanz ist Gegenstand von Punkt 13; nicht ohne
  Verbraucher- und Migrationstest entfernen.
* Kriegs- und Raid-Daten enthalten Status, Zeitgrenzen und Nutzdaten.
  Gegner-CWL-Daten werden bereits kompakt gespeichert; eigene Angriffe
  bleiben vollständig. Historischer Warlog ersetzt keine Einzelangriffe.
* Aktivitätsnachweise trennen Erhebungszeit, Beginn kontinuierlicher
  Beobachtung und letztes Signal. Kein künstliches Rückdatieren.
* Angriffsprofile und -historie unterscheiden aktuellen Stand von
  zeitbezogener Messung; der neue Prognosealgorithmus benötigt Letztere.
* Clanspiel-Baseline und letzter Messwert ergeben erst zusammen Punkte.
  Leere Saisontabellen sind kein Grund zur Löschung.
* Dorf-Snapshots speichern Daten und Zusammenfassung, keine HTML-Datei.
  Roh-/Zusammenfassungsredundanz separat prüfen.
* Sitzungsablauf, signierte Hashes, Mitgliedszuordnung, Loginzeitpunkte,
  Auditaktionen und Rate-Limit-Zähler sind Sicherheits-/Betriebsdaten.
* JSON-Unterfelder sind mit dynamischen Zugriffen und API-Verträgen verbunden.
  Keine vollständige Feld-Löschfreigabe ohne Tests dieser Verträge.

## Meta und Hintergrundbetrieb

history_base/history_json: Historiencache; data_version/games_version:
Cache-Invalidierung; last_collect/last_success/last_member_refresh:
Status und Cooldown; collect_lease/bootstrap_lease/games_lease:
Nebenläufigkeit; cwl_trimmed: einmalige Migration; war_plan_defaults:
Kriegsregeln; preview_roster_v1/preview_demo_seeded: Vorschau-Seeding.
last_war_refresh wird geschrieben, aber innerhalb des aktuellen Codes nicht
gelesen. Als Betriebsdiagnose dokumentiert, nicht als fachliche Statistik
bewerten; vor Entfernung externe Diagnose-Nutzung ausschließen.

Bestehende Aufbewahrung: Aktivitätsmonitor 365 Tage; Auth-Sessions, Loginlogs
und Rate-Limits besitzen Ablaufbereinigung. Weitere Retention und doppelte
Speicherung gehören zu Punkt 13.

## Sichere Altlastenbereinigung

1. Read-only Preflight auf Demo und Live getrennt ausführen (Tabellen,
   Spalten, Meta-Schlüsselnamen, Abhängigkeiten). Keine Meta-Werte ausgeben.
2. Zeilenzahlen und D1-Backup/Wiederherstellungspunkt prüfen; alte
   Deployments und externe Verbraucher ausschließen.
3. Nur in der Demo die sechs explizit freigegebenen Tabellen entfernen;
   Worker neu starten, Login, CW/CWL, Mitglieder und Datenabfragen prüfen.
4. Live erst nach erfolgreicher Demo und ausdrücklicher Freigabe.
   Kein automatisches DROP im Worker-Schema oder beim Rollout.
