# Roadmap – Scuffed Darts

## Stand vom 2. Dezember 2026

- Der Windows-Starter `Start-Scuffed-Darts.cmd` öffnet die beiden Entwicklungsserver in separaten Konsolen und lässt Vite das GUI im Standardbrowser öffnen.

- Das lokale pnpm-Monorepo enthält React/Vite, Fastify/tsx und die eigenständige X01-Engine. Ein gemeinsames Package unter `packages/shared` ist noch nicht vorhanden. Der Matchzustand lebt im RAM.
- Das Hauptmenü öffnet X01, Spielerprofile und Statistiken. Training ist als geplanter Modus sichtbar.
- Lokale Profile lassen sich über die Kachel **Spieler** erstellen und im X01-Setup Spielerplätzen zuweisen. SQLite speichert Resultate abgeschlossener Matches pro Profil. Die Statistikansicht zeigt daraus Matches, Siege, Averages und Checkout-Quote. Ein Undo des Matchabschlusses entfernt das gespeicherte Resultat bis zum erneuten Abschluss.
- Das Browser-Dashboard zeigt Verbindungsstatus, grosse Restpunktestände, den grün hervorgehobenen aktiven Spieler, die laufende Aufnahme sowie Legs, Sets und Statistiken. Das Setup und der Start eines weiteren Spiels sind vorhanden. Ein eigener Abbruch mit sauberer Rücksetzung der Board-Synchronisierung steht aus.
- Das Dashboard zeigt Checkout-Empfehlungen für die laufende Aufnahme, sobald die Engine passende Wege liefert. Eigene Startpunkte, Undo und manuelle Trefferkorrektur bleiben über die API bedienbar. Die Statistiken werden beim Aufnahmeabschluss fortgeschrieben.
- Ein Matchwechsel setzt die Board-Zuordnung zurück. Nach dem Start eines Matchs oder einer unterbrochenen Board-Verbindung wartet die Integration auf einen bestätigten leeren Board-Zustand. Fünf Server-Integrationstests prüfen Matchwechsel, gleiche Treffer, Wiederverbindung, frühen Bust oder Checkout sowie die Checkout-Daten für das Dashboard.
- Die Testsuite der Engine umfasst 18 Unit-Tests. Sie prüft unter anderem Spielerwechsel, Bust, In-/Out-Regeln, Bull als Double Out, Undo, Trefferkorrektur, Statistiken, Legs und Sets sowie Checkout-Wege. Die Tests und die projektseitigen TypeScript-Prüfungen von Engine und Web waren bei der Übergabe erfolgreich.
- Die ergänzende TypeScript-Prüfung des Servers war mit den im README dokumentierten Compiler-Optionen erfolgreich. Der lokale Start mit vorhandenen Abhängigkeiten wurde geprüft. Frontend, Health-Endpunkt über den Vite-Proxy und Autodarts-Zustandsabfrage antworteten erfolgreich. Der Board Manager meldete `stopped`.
- Laut Projektübergabe wurden der lokale Betrieb, die Treffererkennung samt Punkteabzug und der Spielerwechsel nach Dartentnahme am Board erprobt. Bei diesem Auftrag fanden keine physischen Tests statt. Offen sind alle Setup-Kombinationen sowie Bull, Miss, Bouncer und manuelle Korrekturen im Zusammenspiel mit dem Board.

## Bekannte Probleme

- **Verbindungsabbruch:** Die bereits erfassten Treffer bleiben erhalten. Der bestätigte Reset schliesst ihre Aufnahme ab. Treffer, die der Server bis zu diesem Reset nicht sicher zuordnen kann, werden ausgelassen. Die Wiederverbindung und das Verhalten bei frühem Bust oder Checkout sind automatisiert geprüft und brauchen noch eine Prüfung am physischen Board.
- **Korrektur und Undo:** Der Positionszähler erkennt neu angehängte Würfe. Änderungen an bereits verarbeiteten Einträgen werden nicht übernommen. Undo und manuelle API-Korrekturen werden nicht mit dem Board-Zähler abgeglichen. Korrekturen, die den Verlauf späterer Aufnahmen ändern, brauchen zusätzliche Prüfung.
- **Live-Übertragung und Validierung:** Der Browser-WebSocket verbindet sich nach Abbruch nicht automatisch neu. Er liefert auch unveränderte Board-Updates. Der Browser pollt den Matchzustand separat über HTTP. Für REST-Eingaben und die Autodarts-Antwort fehlt vollständige Laufzeitvalidierung.

## Kurzfristig

1. Matchwechsel mit belegtem Board, Dartentnahme und Wiederverbindung am physischen Board prüfen.
2. Eigene Startpunkte im Setup anbieten, Undo und manuelle Trefferkorrektur mit der Board-Synchronisierung abstimmen und einen sauberen Spielabbruch mit Neustart ermöglichen.
3. Bust, Checkout, Bull, Miss und Bouncer samt Korrekturen am realen Board prüfen. REST-Anfragen und Board-Daten anhand der abgesicherten Datenformate validieren.
4. WebSocket-Reconnect und Live-Übertragung des Matchzustands ergänzen. Unveränderte Nachrichten für Browser-Clients reduzieren und die fortlaufende Zustellung von Polling-Updates an die Game Integration erhalten.

## Mittelfristig

- Matchhistorie und erweiterte Auswertungen für lokale Spielerprofile.
- Weitere Spielmodi wie Cricket und Training. Tailwind CSS und shadcn/ui bleiben mögliche spätere Erweiterungen.

## Langfristig

- Benutzerkonten mit sicherer Authentifizierung und Autorisierung.
- Online-Multiplayer, Lobbys und mehrere gleichzeitige Matches.
- Server-Deployment.

Die konkrete Priorisierung weiterer Features erfolgt gemeinsam.
