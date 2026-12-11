# King of War Manager

Ein selbst gehostetes Clash-of-Clans-Dashboard für Clanleitung und Mitglieder. Es verbindet laufende Kriege, Kriegsliga, Spielerentwicklung und Clanmanagement in einer gemeinsamen KPI-Oberfläche für Desktop und Mobilgeräte.

![Administrationsdashboard mit fiktiven Daten](demo-images/current/dashboard-admin.jpg)

> [!NOTE]
> Alle aktuellen Screenshots in dieser README stammen aus der gerenderten Testoberfläche mit synthetischen Daten. Clan, Spieler, Tags und Gegner sind fiktiv. Die Testversion verwendet einen separaten Datenbereich und fragt keine Live-Clandaten ab.

## Funktionsumfang

| Bereich | Funktionen |
| --- | --- |
| Dashboard | Live-Kriege, CWL-Runden, Ergebnisse, Prognosen, Clan-KPIs, Rathaus- und Ligaverteilung, Handlungsbedarf und persönliche Aufgaben |
| Clankriege (CW) | Aufstellung, Angriffsplanung, Live-Matchups und Ergebnisprognosen, Kriegsdetails und Historie, Regelprüfung |
| Kriegsliga (CWL) | Vorläufige Kaderplanung, Optimierung einzelner Runden, Bestätigung von Angriffszielen, Gegneranalyse, Saisonprognose und Saisonhistorie |
| CWL-Leistung | Einsatzhäufigkeit, Angriffsleistung, Zuverlässigkeit und administrative Bonusübersicht anhand der Liga und Siege; keine automatische Bonusvergabe |
| Mitglieder | Kaderübersicht, Leistungsmatrix, Mitgliederbewertung, Kaderentwicklung, Spenden, Aktivität und Regelwerk |
| Spielerprofile | Historische Kampfleistung, Ligaentwicklung, Ausbau, Rush- und Defensivrisiko, admininterne Notizen sowie Dorf-JSON-Import |
| Clanbenchmark | Vergleich der Kaderstärke mit verfügbaren Ligareferenzen |
| Clanspiele und Raids | Beteiligung, Leistungsentwicklung und Belohnungsfortschritt anhand verfügbarer Daten |

### Dashboard für Mitglieder

Mitglieder erhalten ihre persönlichen Aufgaben und – sofern aufgestellt – erwartete oder bestätigte Gegner in CW und CWL. Die Ansicht zeigt die relevanten Matchup-Kennzahlen und den aktuellen Kriegsstand.

![Mitgliederdashboard](demo-images/current/dashboard-member.jpg)

### Kriegsliga und Planung

Die Runden lassen sich einzeln betrachten. Solange die API die tatsächliche Gegneraufstellung noch nicht liefert, verwendet die Planung prognostizierte Kader und kennzeichnet die Unsicherheit. Bestätigte API-Aufstellungen haben Vorrang. Ein nicht bestätigtes Ziel wird nicht als nachgewiesener falscher Angriff gewertet; ausgefallene Angriffe werden getrennt nach konfiguriertem Regelwerk bewertet.

![Kriegsliga-Übersicht](demo-images/current/cwl-overview.jpg)

![CWL-Kaderplanung](demo-images/current/cwl-planner.jpg)

### Mitgliederverwaltung und Leistungsanalyse

Die Mitgliedskarten kennzeichnen neue Spieler, Aktivität, Auffälligkeiten und Regelverstöße. Historische Angriffe, Rathausabstände und verfügbare Ausbaudaten fließen in Leistungs- und Risikobewertungen ein. Fehlende Beobachtungen sind keine automatisch schlechten Leistungen.

![Mitgliederübersicht](demo-images/current/members.jpg)

![Mitgliederbewertung](demo-images/current/assessment.jpg)

![Leistungsmatrix](demo-images/current/matrix.jpg)

### Spielerprofile

Profile bündeln Entwicklung, Kriegsleistung und Ausbau. Administratoren können Notizen mit Autor und Zeitstempel erfassen. Dorf-JSON ergänzt die von der API verfügbaren Ausbaudaten.

![Spielerprofil](demo-images/current/profile.jpg)

### Clanspiele, Raids und mobile Ansicht

| Clanspiele | Raid-Wochenenden |
| --- | --- |
| ![Clanspiele](demo-images/current/games.jpg) | ![Raid-Wochenenden](demo-images/current/raids.jpg) |

<img src="demo-images/current/mobile.jpg" alt="Mobiles Dashboard" width="320">

## Rollen und Zugriff

| Rolle | Zugriff |
| --- | --- |
| Hauptadministrator | Clanmanagement, Planung, Regelwerk, interne Bewertungen und Notizen; Dorf-JSON für Spieler verwalten |
| Mitglied mit Adminrechten | Administrative Ansicht und persönliche Aufgaben; eigenes Dorf-JSON importieren |
| Mitglied | Freigegebene Clanübersichten, eigene Aufgaben und Matchups, eigene Dorf-JSON-Daten |
| Gast | Lesender Zugriff auf freigegebene Übersichten, keine Verwaltungsfunktionen |

Mitglieder melden sich über die Verifizierung ihres Spielerkontos an. Der Hauptadministrator vergibt zusätzliche Adminrechte. Interne Informationen und Schreiboperationen werden serverseitig nach Berechtigung behandelt.

## Daten und Prognosen

- **Clash-of-Clans-API:** Clan, Mitglieder, Spielerprofile, aktuelle Kriege, Kriegsliga, Kriegslog und Raid-Daten.
- **Cloudflare D1:** gespeicherte historische Momentaufnahmen, Planungen, Regelparameter, Auswertungen und ergänzende Daten.
- **Historische Ergänzungen:** verfügbare externe Archiv- und Ligareferenzdaten können die gespeicherten Beobachtungen ergänzen.
- **Prognosen:** historische Angriffe, Ausbaustand, Rathausabstand, Gegnerstärke und beobachtete Verteidigungen; laufende Ergebnisse verbessern die Schätzung. Vorhersagen sind keine garantierten Resultate.
- **Clanspiele:** Fortschritt wird anhand beobachtbarer Daten rekonstruiert; historische Lücken und nicht bekannte Eventgrenzen werden nicht als bestätigte Daten behandelt.

Der Worker sammelt regelmäßig Daten. Der Cron-Trigger läuft alle fünf Minuten; die vollständige Sammlung erfolgt stündlich, mit zusätzlichen Aktualisierungen für relevante laufende Kriege. Eine neu eingerichtete Instanz besitzt nur die Historie, die tatsächlich abgerufen oder nachträglich importiert werden kann.

## Eigene Instanz einrichten

Voraussetzungen: GitHub, Cloudflare, Node.js (für die Entwicklung und Tests Node 24) sowie ein [Clash-of-Clans-API-Schlüssel](https://developer.clashofclans.com).

1. Repository forken oder klonen.
2. In `wrangler.toml` den Worker-Namen und `CLAN_TAG` unter `[vars]` auf den eigenen Clan setzen.
3. Eine eigene D1-Datenbank verwenden. Falls eine Vorschau benötigt wird, dafür eine separate D1-Datenbank konfigurieren und die enthaltene Preview-Datenbank-ID ersetzen. Die Vorschaukonfiguration kann andernfalls entfernt werden. Den projektspezifischen öffentlichen Diagnoseschlüssel entfernen oder durch einen eigenen ersetzen.
4. API-Zugriff einrichten. Die Standardkonfiguration verwendet den [RoyaleAPI-Proxy](https://docs.royaleapi.com/proxy.html); der API-Key benötigt die dort genannte erlaubte IP (in der vorliegenden Konfiguration `45.79.218.79`).
5. Abhängigkeiten installieren und Secrets setzen:

```bash
npm ci
npx wrangler secret put COC_API_TOKEN
npx wrangler secret put SITE_PASSWORD
# Optional: separates Gastpasswort
npx wrangler secret put GUEST_PASSWORD
npm run deploy
```

Die Passwörter müssen mindestens 12 Zeichen lang sein; das Gastpasswort muss vom Adminpasswort abweichen. Alternativ kann Cloudflare Workers mit dem eigenen GitHub-Repository verbunden werden. Secrets gehören ausschließlich in die Cloudflare-Secret-Verwaltung, niemals ins Repository.

> [!WARNING]
> Nur vertrauenswürdige Instanzen zur Spielerverifizierung verwenden. Das Projekt speichert den zur Verifizierung verwendeten Spielertoken nicht; eine manipulierte Kopie könnte dies jedoch tun. API-Schlüssel, Passwörter und private Dorf-JSON-Daten nicht veröffentlichen.

## Lokal mit Demodaten testen

```bash
npm ci
npm run demo
```

Das Skript stellt fiktive Daten bereit. Die Oberfläche ist anschließend unter der von Wrangler ausgegebenen lokalen Adresse erreichbar. Für reine Entwicklung kann `npm run dev` verwendet werden.

Die gehostete anonyme Vorschau aktiviert `PREVIEW_DEMO=1`, `PREVIEW_ANONYMOUS=1` und `PREVIEW_SNAPSHOT=0`. Sie nutzt eine synthetische, getrennte Datenstruktur innerhalb ihrer eigenen D1-Datenbank. Frühere Snapshot-Tabellen werden dabei nicht gelesen oder verändert.

## Entwicklung und Qualitätssicherung

```bash
node --test tests/*.test.mjs
npm install --no-save --package-lock=false playwright@1.62.1
npx playwright install --with-deps chromium
node scripts/ui-regression.mjs
```

Die Browserregression prüft die Oberfläche für Hauptadmin, Mitglied, Mitglied mit Adminrechten und Gast auf mehreren Bildschirmgrößen. Screenshots werden in `ui-artifacts/` erzeugt.

| Verzeichnis | Inhalt |
| --- | --- |
| `public/` | Responsive HTML-, CSS- und JavaScript-Oberfläche |
| `worker/` | API-Routen, Authentifizierung, Datenbank, Sammlung und Planungslogik |
| `tests/` | Automatisierte Fachlogik- und Regressionstests |
| `scripts/` | Demo- und Browserregression |
| `demo-images/current/` | Aktuelle, anonymisierte Screenshots |
| `wrangler.toml` | Worker-, Datenbank- und Preview-Konfiguration |

## Ursprung

Weiterentwicklung des [CoC Clan Stats Dashboard](https://github.com/cstreit03/clash-of-clans-stats), mit erweiterter Clanverwaltung, CW-/CWL-Planung und deutschsprachiger KPI-Oberfläche. Kein offizielles Supercell-Produkt.
