# Scuffed Darts

Scuffed Darts ist eine browserbasierte Darts-Anwendung mit eigener X01-Spiellogik und eigener Spieloberfläche. Der lokale Autodarts Board Manager liefert die kamerabasierten Treffer. Das Projekt startet als lokale Anwendung. Online-Multiplayer ist ein späteres Ziel.

## Lokal starten

Öffne `Start-Scuffed-Darts.cmd` im Projekt-Root per Doppelklick. Der Starter verwendet laufende Scuffed-Darts-Dienste auf den Ports 3000 und 5173 wieder und startet fehlende Dienste in eigenen Konsolenfenstern. Das GUI öffnet sich unter http://localhost:5173 im Standardbrowser. Zum Beenden drückst du in den gestarteten Konsolenfenstern `Ctrl+C`. Falls ein anderer Dienst einen Port belegt, erscheint der Startfehler im jeweiligen Fenster.

Falls die Projektabhängigkeiten noch fehlen, führe zuerst den Installationsbefehl unten aus. Für physische Würfe startest du den Autodarts Board Manager separat.

### Manuell starten

Die Befehle sind für Windows PowerShell gedacht. Verwende Node.js und pnpm. In der Übergabeumgebung sind Node.js 26.14.0 und pnpm 12.25.1 installiert. Das Serverpaket deklariert pnpm 12.25.1. Die Befehle verwenden `pnpm.cmd`, damit sie auch bei gesperrten PowerShell-Skripten laufen.

1. Installiere die Abhängigkeiten im Projekt-Root, falls sie fehlen.

   ```powershell
   pnpm.cmd install --frozen-lockfile
   ```

2. Starte das Backend aus dem Root in einem eigenen Terminal.

   ```powershell
   pnpm.cmd --filter server dev
   ```

3. Starte das Frontend aus dem Root in einem zweiten Terminal.

   ```powershell
   pnpm.cmd --filter web dev
   ```

4. Öffne http://localhost:5173. Vite leitet `/api` und `/ws` an das Backend unter `http://127.0.0.1:3000` weiter. Die URL im Vite-Terminal ist massgebend, falls Port 5173 belegt ist.
5. Starte für physische Würfe den lokalen Autodarts Board Manager. Sein Zustand ist unter `http://127.0.0.1:3180/api/state` verfügbar. Starte ein X01-Match und warte auf ein leeres, wurfbereites Board. Das Setup und die REST-API lassen sich auch bei offline angezeigtem Board nutzen.

Mit `Invoke-RestMethod http://127.0.0.1:3000/api/health` prüfst du das Backend. Der Workspace und der zentrale Lockfile liegen im Root. In den drei Paketen liegen zusätzlich eigene Lockfiles. Führe die Installation zentral aus.

## Architektur

| Bereich | Aufgabe |
| --- | --- |
| `apps/web` | React, TypeScript, Vite und CSS. Setup, Restpunktestände, Aufnahme, Statistiken und Verbindungsstatus. Aktualisiert den Spielstand per HTTP nach jeweils rund 250 ms Wartezeit und empfängt Board-Updates über WebSocket. |
| `apps/server` | Fastify mit REST und WebSocket. Adapter lesen Autodarts, die Game Integration ordnet Treffer der Aufnahme zu und der Game Service hält ein laufendes Match im RAM. |
| `packages/game-engine` | Eigenständige TypeScript-Engine für X01 mit Vitest-Tests. Verwaltet Punkte, Aufnahmen, Spielerwechsel, Legs und Sets. Berechnet 3-Dart-Average, First-9-Average, Checkout-Prozent und Checkout-Wege. Unterstützt Undo und Trefferkorrektur. |

Das Browser-Setup bietet 301, 501, 701 und 901, ein bis vier Spieler sowie Single-, Double- und Master-Regeln für In und Out. Legs pro Set und Sets pro Match sind einstellbar. Über Engine und API sind auch eigene Startpunktzahlen möglich.

### Lokale Spieler und Statistiken

Im Hauptmenü öffnet **X01** das Match-Setup oder ein laufendes Match. Unter **Spieler** legst du lokale Profile an. Im X01-Setup wählst du ein Profil am gewünschten Spielerplatz aus oder gibst einen Gastnamen ein. Unter **Statistiken** siehst du die abgeschlossenen Matches pro Profil inklusive Siegen, 3-Dart-Average, First-9-Average und Checkout-Quote. Die Durchschnitte und die Quote basieren auf den summierten Würfen und Versuchen aller gespeicherten Matches.

Der Server legt die Datenbank automatisch als `data/scuffed-darts.sqlite` an und nutzt dafür das in Node.js enthaltene SQLite-Modul. Profile und Statistiken bleiben nach einem Neustart erhalten. Laufende Matches liegen im RAM. Gaststatistiken sind während des Matchs sichtbar und werden keinem Profil zugeordnet.

### Board und Aufnahme

Der Poller fragt den Board Manager mit 200 ms Abstand nach jeder Antwort ab und leitet jedes Ergebnis an die Game Integration weiter. Die Übergabe dokumentiert ein leeres Board mit `status: throw`, `event: manualReset` und leerem `throws`-Array. Das Array wächst pro Aufnahme mit jedem Dart. Nach dem dritten Dart wurde `takeout` beobachtet, während der Entnahme `takeoutInProgress` mit `takeoutStarted`. Das erneute leere Board markiert den Beginn der nächsten Aufnahme.

Die Integration zählt Positionen im Array. Dadurch sind zwei Treffer im selben Segment als zwei Würfe darstellbar. Die Engine erwartet Bull als Segment 25 mit Multiplikator 1 oder 2 und Miss als Segment 0 mit Multiplikator 0. Der Adapter bildet `failed` und `bouncer` auf Miss ab. Die physische Zuordnung dieser Fälle ist noch zu prüfen.

Bei jedem neuen Match und nach einem Board-Verbindungsabbruch wartet die Integration auf einen bestätigten Reset. Nach einem Abbruch bleiben bereits erfasste Treffer in der Aufnahme und werden beim Reset abgeschlossen. Erst anschliessend zählen wieder physische Würfe.

### Lokale API

| Methode und Pfad | Funktion |
| --- | --- |
| `GET /api/health` | Backend-Erreichbarkeit |
| `GET /api/autodarts/state` | Rohzustand des Board Managers, bei Nichterreichbarkeit HTTP 503 |
| `GET /api/players` | Lokale Profile mit Gesamtstatistiken |
| `POST /api/players` | Lokales Profil mit `name` erstellen |
| `POST /api/game/start` | Start oder Ersatz des Matchs. Erwartet `startScore`, `inMode`, `outMode`, `players`, `legsToWinSet` und `setsToWinMatch`. Optional ordnet `localPlayerIds` den Spielerplätzen Profil-IDs oder `null` für Gäste zu. |
| `GET /api/game/state` | Matchzustand, vor dem ersten Start `null`. `?includeCheckouts=true` liefert zusätzlich die Checkout-Wege zum selben Spielstand. |
| `POST /api/game/throw` | Manueller Wurf mit `segment` und `multiplier` |
| `POST /api/game/end-visit` | Aufnahme abschliessen |
| `POST /api/game/undo` | Letzte Engine-Aktion rückgängig machen |
| `POST /api/game/correct` | Treffer über `index` und `dart` korrigieren |
| `GET /api/game/statistics` | Spielerstatistiken |
| `GET /api/game/checkouts` | Checkout-Empfehlungen |
| `/ws` (WebSocket) | Board-Status und erkannte Treffer |

## Prüfungen

```powershell
pnpm.cmd --filter @scuffed-darts/game-engine test
pnpm.cmd --filter server test
pnpm.cmd --filter @scuffed-darts/game-engine typecheck
pnpm.cmd --filter web exec tsc -b --pretty false
pnpm.cmd --filter server exec tsc --noEmit --module esnext --moduleResolution bundler --target es2022 --strict --skipLibCheck src/index.ts tests/game-integration.test.ts tests/player-profiles.test.ts
```

Der Server hat noch kein eigenes `typecheck`-Skript und keine `tsconfig.json`. Der letzte Befehl prüft den Einstiegspunkt, die Integrationstests und ihre Imports mit expliziten Compiler-Optionen.

Den Entwicklungsstand und die offenen Board-Tests findest du in [ROADMAP.md](ROADMAP.md).
