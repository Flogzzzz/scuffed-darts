# Scuffed Darts

Scuffed Darts ist eine lokale Darts-App für Windows. Spiele X01 gegen Freunde oder Bots, tritt zu zweit in Cricket an oder trainiere Checkouts und Segmente. Der Autodarts Board Manager liefert die Treffer für physische Würfe.

## Installation und Start

1. Entpacke oder klone dieses Projekt. Öffne PowerShell im Projektordner.
2. Führe bei bestehender Internetverbindung das Installationsskript aus.

   ```powershell
   .\Install-Scuffed-Darts.ps1
   ```

   Für einen anderen Installationsordner gib den Pfad mit `-InstallDirectory` an.

   ```powershell
   .\Install-Scuffed-Darts.ps1 -InstallDirectory 'D:\Scuffed Darts'
   ```

3. Öffne im Installationsordner [Start-Scuffed-Darts.cmd](Start-Scuffed-Darts.cmd) per Doppelklick. Die App öffnet sich unter <http://localhost:5173>.
4. Für physische Würfe muss der separat installierte Autodarts Board Manager laufen. Entferne steckende Darts und warte nach dem Spielstart auf **Board bereit**.

Das Skript lädt Node.js und pnpm in `.toolchain` und installiert die Projektabhängigkeiten aus dem Lockfile. Es braucht keine Adminrechte. Die Änderung am Windows-PATH gilt nur für die Installation und die Startskripte. Bei einer Installation in einen neuen Ordner wird `data/bots.json` übernommen. Die lokale Statistikdatenbank bleibt im ursprünglichen Ordner.

Mit [Stop-Scuffed-Darts.cmd](Stop-Scuffed-Darts.cmd) beendest du Frontend und Backend. **Autodarts-Stopp** in der App steuert separat die Treffererkennung.

## Offline-Kalibrierung

Hole den Branch `offline-scuffed-darts` und installiere die Abh?ngigkeiten einmal mit Internetverbindung. Starte danach die lokal installierte App und ?ffne **Offline-Kalibrierung** im Hauptmen?. F?r die Kalibrierung gen?gt localhost. Gib dem Browser Zugriff auf die USB-Kamera und schliesse den Autodarts Board Manager, falls er die Kamera belegt.

?ffne jede Kamera einzeln. Klicke die 16 angezeigten Drahtkreuzungen am Doppel- und Triple-Ring an. Der Referenzpunkt auf der gezeichneten Scheibe zeigt dir die Stelle. Die App speichert die Kalibrierung nach dem letzten Punkt in diesem Browser. ?ffne danach **Offline-Kameratest**, um sie mit Einzelkamera oder Kameravergleich zu pr?fen.

## Spielmodi

| Modus | Spiel und Einstellungen |
| --- | --- |
| **X01** | 301, 501, 701 oder 901 für ein bis vier Spieler. Pro Platz kannst du ein lokales Profil, einen Gastnamen oder einen Bot wählen. Einstellbar sind Single, Double oder Master für In und Out sowie Legs pro Set und Sets pro Match. |
| **Cricket** | Klassisches Punkte-Cricket für zwei lokale Spieler. 15 bis 20 und Bull werden mit je drei Marken geschlossen. Überschüssige Marken bringen Punkte, solange das Ziel beim Gegner offen ist. Wer alle Ziele geschlossen und mindestens gleich viele Punkte wie der Gegner hat, gewinnt. |
| **121** | Starte bei 121 und checke mit 1 bis 5 Aufnahmen pro Ziel per Double Out aus. Nach Erfolg steigt das Ziel um einen Punkt. Mit **Full-Checkpoint** wird nach jedem Checkout das nächste Ziel gespeichert. **Light-Checkpoint** speichert nur, wenn danach noch eine Aufnahme übrig wäre. Ein Checkout auf der letzten Aufnahme setzt bei Light das Ziel und den Checkpoint auf 121 zurück. **Ohne Checkpoint** geht es bei einem verfehlten Ziel zurück auf 121. |
| **RandomAh Checkout** | Zufällige Ziele mit 1 bis 5 Aufnahmen pro Finish. Die Bereiche sind kombinierbar: **Easy** 2–60, **Medium** 60–100, **TonPlus** 100–140, **HighFinish** 140–170 und **AllFinishes** 2–170. Es werden nur mögliche Drei-Dart-Finishes gezogen. Bis zum manuellen Ende zählt das Training geschaffte und verfehlte Ziele. |
| **Around the Cock** | Triff der Reihe nach 1 bis 20, optional danach Bull. **Single** rückt bei einem Treffer um ein Ziel vor. **Multi** rückt je nach Single, Double oder Triple um ein, zwei oder drei Ziele vor. Für das Ergebnis zählt jeder geworfene Dart. |

In X01 erscheinen mögliche Checkout-Wege als Vorschau in den freien Dartfeldern. Nach einem abgeschlossenen Match erscheint die Matchübersicht, auch mit den Werten von Gästen und Bots.

### Bots anpassen

In [data/bots.json](data/bots.json) kannst du pro Bot `name`, `averageMin` und `averageMax` ändern. Lass die `id` eindeutig und starte danach das Backend neu. Der Bereich beschreibt die Zielpunktzahl pro drei Darts in der Scoring-Phase. Checkout-Versuche und Zufall beeinflussen den tatsächlichen Match-Average.

## Spielerprofile und Statistiken

- Erstelle lokale Profile über **Spieler hinzufügen**. Im Hauptmenü sind pro Profil der 3-Dart-Average, First-9-Average und die Checkout-Quote sichtbar. Ein Klick auf den Namen öffnet die Detailansicht.
- Unter **Statistiken** findest du die gespeicherten X01-Matches und die Trainingswerte getrennt. Die X01-Details zeigen unter anderem Siege, beste Aufnahme und die Zahl der erfassten 100+-Aufnahmen. **X01-Statistiken zurücksetzen** betrifft das ausgewählte Profil und fragt zweimal nach.
- Wähle beim Trainingsstart ein lokales Profil, wenn du das Ergebnis speichern möchtest. Profile und Statistiken liegen in `data/scuffed-darts.sqlite`. Laufende Spiele und 121-Checkpoints gelten für die aktuelle Sitzung.

## Einstellungen

- **Farbschema:** Klassisch, Arena, Hell oder Scuffed. Das Scuffed-Theme verwendet eigene Bilder für die Kacheln im Hauptmenü.
- **Caller:** Aktiviere die Ansagen für Spiele und Training und wähle ein Caller-Profil. Du kannst mehrere Stimmen anlegen. Wenn ein Clip fehlt, kann die englische Browser- oder Windows-Stimme einspringen. Mit **Englische Stimme testen** prüfst du die Ausgabe.
- **Eigene Ansagen:** Sprich Scores von 0 bis 180, Spielansagen, Leg-Nummern und Spielernamen ein oder lade Audiodateien. Unter **Mikrofone anzeigen** wählst du das Eingabegerät. Während der Aufnahme siehst du den Gerätenamen und den Pegel. Nach **Stopp und anhören** startet die Vorschau automatisch. Danach kannst du speichern, neu aufnehmen oder verwerfen. Bei Scores führt **Speichern und weiter** zum nächsten Wert.

Farbschema, Caller-Profile und Audioclips bleiben im verwendeten Browser.

## Board und Dartkorrektur

- **Beim Spielstart** startet die App die Autodarts-Erkennung bei Bedarf und setzt das Board zurück. Warte auf **Board bereit**, bevor du wirfst.
- **Während des Spiels** bedienst du die Erkennung über **Autodarts-Start**, **Autodarts-Reset** und **Autodarts-Stopp**. Stopp hält die Treffererkennung an und lässt den Spielstand bestehen.
- **Dart korrigieren:** Klicke in der Aufnahme auf den erkannten Dart und wähle auf der Scheibe den tatsächlichen Treffer oder **Miss**. Prüfe und bestätige die Auswahl. Über das nächste freie Dartfeld kannst du einen unerkannten Treffer nachtragen, auch beim ersten Dart.
- **Manuell ergänzte Aufnahme:** Falls Autodarts die Dartentnahme nach einer vollständig erfassten Aufnahme verpasst, entferne die Darts und klicke auf **Aufnahme abschliessen**. In X01 kannst du zusätzlich die letzte abgeschlossene Aufnahme eines menschlichen Spielers erneut öffnen.

## Entwicklung

Der pnpm-Workspace trennt das React-Frontend in `apps/web`, den Fastify-Server in `apps/server` und die TypeScript-Spielengine in `packages/game-engine`. Das Frontend leitet `/api` und `/ws` an das Backend auf Port 3000 weiter. Den lokalen Board Manager erreichst du auf Port 3180.

Falls Node.js und pnpm im PATH liegen, kannst du aus dem Projektordner auch manuell starten. Führe die beiden Dev-Befehle in separaten Terminals aus.

```powershell
pnpm.cmd install --frozen-lockfile
pnpm.cmd --filter server dev
pnpm.cmd --filter web dev
```

Backend-Status prüfen und Tests ausführen:

```powershell
Invoke-RestMethod http://127.0.0.1:3000/api/health
pnpm.cmd --filter @scuffed-darts/game-engine test
pnpm.cmd --filter @scuffed-darts/game-engine typecheck
pnpm.cmd --filter server test
pnpm.cmd --filter web exec tsc -b --pretty false
pnpm.cmd --filter server exec tsc --noEmit --module esnext --moduleResolution bundler --target es2022 --strict --skipLibCheck src/index.ts tests/game-integration.test.ts tests/player-profiles.test.ts
```

Die API-Routen findest du unter [apps/server/src/routes](apps/server/src/routes). Aktueller Stand und offene Arbeiten stehen in der [Roadmap](ROADMAP.md).
