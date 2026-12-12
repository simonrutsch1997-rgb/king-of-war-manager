# Cloudflare D1 – Analysezugang

Das öffentliche Repository enthält den Workflow [D1 analysis access check](../.github/workflows/d1-analysis.yml). Der Workflow läuft bei Änderungen an seiner Datei auf `main` und kann unter **Actions → D1 analysis access check → Run workflow** manuell gestartet werden. Der manuelle Start erfordert Schreibzugriff auf das Repository.

## Konfiguration und Berechtigungen

- GitHub Actions stellt `CLOUDFLARE_D1_TOKEN` ausschließlich dem Prüfschritt über ein Secret bereit. Der Cloudflare-Token soll **Account → D1 → Read** für das Produktionskonto besitzen. Eine erfolgreiche Abfrage belegt Lesefähigkeit. Die vollständigen Richtlinien des Tokens werden in Cloudflare geprüft.
- `CLOUDFLARE_ACCOUNT_ID` und `CLOUDFLARE_D1_DATABASE_ID` können als Repository-Variablen gesetzt werden. Ohne Account-ID versucht der Workflow die Ermittlung eines eindeutig sichtbaren Kontos. Ohne Datenbank-ID sucht er darin nach dem exakten Produktionsnamen `coc-stats`. Fehlende oder mehrdeutige Zuordnungen beenden den Lauf.
- Der Job erhält keine GitHub-Token-Berechtigungen. Der Workflow nutzt fest kodierte GET-Aufrufe für Metadaten und einen festen SELECT mit LIMIT 0 auf `wars`. Die D1-API führt SELECT über HTTP POST auf dem Query-Endpunkt aus.
- Actions-Protokolle dieses Repositorys sind öffentlich. Der Workflow meldet nur den technischen Status, legt keine Artefakte an und gibt weder API-Antworten noch Datenbankzeilen oder Zugangsdaten aus.

## Verwendung in späteren Chats

1. Prüfe den letzten Lauf unter **Actions → D1 analysis access check**. Erfolg bestätigt die Verbindung zur Datenbank und die erwarteten Spalten der Kriegstabelle.
2. Für eine tatsächliche Auswertung verwende einen freigegebenen privaten Ausgabekanal. Geeignet ist ein separates privates Analyse-Repository mit eigenem D1-Read-Secret und eingeschränktem Zugriff auf die Workflow-Ergebnisse. Das Produktionsrepository bleibt öffentlich.
3. Für den aktuellen CW nutze den jüngsten regulären eigenen Krieg, dessen Kampftag zum Auswertungszeitpunkt läuft. Nenne den Zeitstempel des Snapshots. Prüfe vollständige Aufstellung und Angriffsanzahl. Ein aufgestelltes Mitglied mit null belegten Angriffen hat einen Erst- und einen Zweitangriff offen. Bei einem belegten Angriff bleibt nur der Zweitangriff offen. Bei unvollständigen Daten bleibt der Status unbekannt.
4. Schätze die Nutzung anhand von Restzeit, Spielerhistorie, verbleibendem Stern- oder Zerstörungspotenzial und Aufholmöglichkeiten des Gegners. Der Zweitangriff eines Spielers mit null Angriffen setzt dessen Erstangriff voraus. Weise offene Angriffe, erwartete Nutzung und Regelbewertung getrennt aus.

## Verifizierter Stand

Am 12.12.2026 um 20:02 Uhr (Europe/Berlin) hat der Workflow nach Einrichtung der Repository-Variable `CLOUDFLARE_ACCOUNT_ID` den festen SELECT gegen `coc-stats` erfolgreich ausgeführt. [Prüflauf und Job](https://github.com/simonrutsch1997-rgb/king-of-war-manager/actions/runs/49012968089/job/150758235590).

## Privater CW-Bericht

Die [Workflow-Vorlage](templates/d1-war-report.yml) gehört als `.github/workflows/d1-war-report.yml` in `simonrutsch1997-rgb/king-of-war-analysis`. Der Job setzt ein privates Repository und den Branch `main` voraus. Hinterlege dort `CLOUDFLARE_D1_TOKEN` als Repository Secret und `CLOUDFLARE_ACCOUNT_ID` als Repository-Variable. Der Bericht steht im privaten Job-Protokoll. Begrenze den Lesezugriff auf das Analyse-Repository und die Aufbewahrungsdauer für Actions-Protokolle entsprechend dem Bedarf.
