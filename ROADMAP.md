# Roadmap – Scuffed Darts

## Stand vom 2. Dezember 2026

- Der Windows-Starter `Start-Scuffed-Darts.cmd` öffnet die Entwicklungsserver in separaten Konsolen und startet den Browser. `Stop-Scuffed-Darts.cmd` erkennt die Prozesse des Projekts auch bei fehlenden PID-Dateien.
- Das PowerShell-Installskript richtet Node.js, pnpm und den Workspace in einem wählbaren Windows-Projektordner ein. Die Start- und Stoppskripte verwenden die lokale Toolchain.

- Das lokale pnpm-Monorepo enthält React/Vite, Fastify/tsx und die eigenständige X01-Engine. Ein gemeinsames Package unter `packages/shared` ist noch nicht vorhanden. Der Matchzustand lebt im RAM.
- Das Hauptmenü zeigt 3-Dart-Average, First-9-Average und Checkout-Quote lokaler Spielerprofile. Die Namen öffnen die X01-Detailansicht. Der Schriftzug Scuffed Darts führt von jeder Ansicht zurück ins Hauptmenü. Über die Einstellungen lässt sich das Farbschema für die gesamte Oberfläche wechseln.
- X01 belegt die volle Breite unter dem Statistikbanner. In der mittleren Reihe steht Training links. Spieler hinzufügen und Statistiken bilden die untere Reihe.
- Das Theme **Scuffed** ergänzt das Hauptmenü mit Dartclub-Fotografien. Der Text der X01-Kachel ist zentriert.
- Der X01-Caller unterstützt eigene Browser-Aufnahmen für Scores, Spielansagen, Leg-Nummern und Namen. Die Clips können auch aus lokalen Audiodateien geladen werden. Für fehlende Ansagen stehen die lokale englische Browser- oder Windows-Stimme und eine Testansage zur Verfügung.
- Caller-Profile speichern ihre Clips getrennt in IndexedDB. Bestehende Clips gehören zum Profil **Standard**. Die Einstellungen zeigen gespeicherte Aufnahmen nach Kategorie und bieten eine Mikrofonwahl mit Live-Pegel.
- Caller-Mikrofonaufnahmen starten nach dem Stopp eine Vorschau. Erst die Bestätigung speichert den Clip. Bei Scores kann man dabei direkt zum nächsten Wert springen.
- Der X01-Caller kündigt zu Beginn eines Zugs mit möglichem Checkout den Spielernamen und die Restpunktzahl an.
- Cricket ist als lokales Duell für zwei Spieler im Hauptmenü verfügbar. Die Spielregeln liegen in der Game Engine, Treffer und Aufnahmewechsel nutzen die bestehende Autodarts-Integration.
- Im Cricket-Setup lassen sich lokale Spielerprofile oder Gäste wählen. Die Cricket-Kachel hat im Scuffed-Theme ein eigenes Bild.
- Alle Spiel- und Trainingsmodi verwenden den gemeinsamen Darteditor und den Caller. Cricket und Around the Cock berechnen bei einer Korrektur den laufenden Zug neu. Der Caller verwendet dasselbe Profil für Spiel-, Ziel- und Ergebnisansagen.
- Auswahlfelder verwenden in allen Themes grössere Klickflächen und klar erkennbare Fokus- und Auswahlzustände. Browser mit Unterstützung für anpassbare Dropdowns zeigen auch die Optionsliste im gewählten Farbschema.
- Das Trainingsmenü öffnet 121 und Around the Cock. 121 unterstützt ein bis fünf Aufnahmen pro Ziel sowie Full- und Light-Checkpoints. Around the Cock zählt die Pfeile in Single und Multi und unterstützt Bull als optionales Schlussziel.
- RandomAh Checkout zieht mögliche Drei-Dart-Checkouts aus kombinierbaren Punktebereichen und erlaubt ein bis fünf Aufnahmen pro Ziel. Geschaffte und verfehlte Finishes werden bis zum manuellen Trainingsende gezählt und im Endstand angezeigt.
- X01- und Trainingsstatistiken haben getrennte Ansichten. Lokale Profile speichern bestätigte 121-Aufnahmen und abgeschlossene Around-the-Cock-Durchgänge getrennt nach Spielvariante.
- Im X01-Setup stehen sechs lokale Bots zur Wahl. Namen und Average-Bereiche sind in `data/bots.json` konfigurierbar. Die Bots nutzen dieselbe X01-Engine. Der Server trennt ihre Würfe von den Autodarts-Treffern.
- Lokale Profile lassen sich über die Kachel **Spieler** erstellen und im X01-Setup Spielerplätzen zuweisen. SQLite speichert Resultate abgeschlossener Matches pro Profil. Die Statistikansicht zeigt daraus Matches, Siege, Averages und Checkout-Quote. Ein Undo des Matchabschlusses entfernt das gespeicherte Resultat bis zum erneuten Abschluss.
- Die Statistikansicht hat eine Detailseite pro Spieler, inklusive 100+-Aufnahmen für neu erfasste Matches. Statistiken lassen sich pro Profil nach zwei Bestätigungen zurücksetzen.
- Das Browser-Dashboard zeigt Verbindungsstatus, grosse Restpunktestände, den grün hervorgehobenen aktiven Spieler, die laufende Aufnahme sowie Legs, Sets und Statistiken. Das Setup und der Start eines weiteren Spiels sind vorhanden. Ein eigener Abbruch mit sauberer Rücksetzung der Board-Synchronisierung steht aus.
- Das Dashboard zeigt Checkout-Empfehlungen direkt in freien Dart-Feldern. Nach einem Match zeigt die Matchübersicht den Sieger und die Spielstatistiken pro Spieler. Eigene Startpunkte, Undo und manuelle Trefferkorrektur bleiben über die API bedienbar.
- Erkannte Darts lassen sich in der laufenden und in der jüngsten abgeschlossenen Spieleraufnahme über eine anklickbare Dartscheibe korrigieren. Die Auswahl wird vor dem Speichern bestätigt. Ein korrigierter früher Bust kann die laufende Aufnahme wieder öffnen, sodass noch anstehende Board-Treffer übernommen werden.
- Der nächste freie Dart kann in X01 und beiden Checkout-Trainings über dieselbe Dartscheibe nachgetragen werden. Vollständige, manuell ergänzte Aufnahmen lassen sich auch bei fehlender Dartentnahme-Erkennung abschliessen.
- Ein Matchwechsel setzt die Board-Zuordnung zurück. Nach dem Start eines Matchs oder einer unterbrochenen Board-Verbindung wartet die Integration auf einen bestätigten leeren Board-Zustand. Fünf Server-Integrationstests prüfen Matchwechsel, gleiche Treffer, Wiederverbindung, frühen Bust oder Checkout sowie die Checkout-Daten für das Dashboard.
- Ein leeres, wurfbereites Board wird auch nach `takeoutFinished` erkannt. Dieser Zustand wurde im lokalen Board Manager beobachtet und im Bot-Wechseltest abgesichert.
- Autodarts-Start und -Reset lassen sich direkt aus der laufenden Aufnahme auslösen. Bereits gewertete Würfe einer offenen Aufnahme bleiben erhalten. Die Board-Anzeige zeigt den Zustand der Erkennung und wartet nach dem Start auf ein leeres Board.
- Jeder neue Spiel- oder Trainingsstart bereitet das Board automatisch mit Start und Reset vor. Autodarts-Stopp pausiert die Erkennung bei laufendem Spiel.
- Die Testsuite der Engine umfasst 18 Unit-Tests. Sie prüft unter anderem Spielerwechsel, Bust, In-/Out-Regeln, Bull als Double Out, Undo, Trefferkorrektur, Statistiken, Legs und Sets sowie Checkout-Wege. Die Tests und die projektseitigen TypeScript-Prüfungen von Engine und Web waren bei der Übergabe erfolgreich.
- Die ergänzende TypeScript-Prüfung des Servers war mit den im README dokumentierten Compiler-Optionen erfolgreich. Der lokale Start mit vorhandenen Abhängigkeiten wurde geprüft. Frontend, Health-Endpunkt über den Vite-Proxy und Autodarts-Zustandsabfrage antworteten erfolgreich. Der Board Manager meldete `stopped`.
- Laut Projektübergabe wurden der lokale Betrieb, die Treffererkennung samt Punkteabzug und der Spielerwechsel nach Dartentnahme am Board erprobt. Bei diesem Auftrag fanden keine physischen Tests statt. Offen sind alle Setup-Kombinationen sowie Bull, Miss, Bouncer und manuelle Korrekturen im Zusammenspiel mit dem Board.

## Bekannte Probleme

- **Verbindungsabbruch:** Die bereits erfassten Treffer bleiben erhalten. Der bestätigte Reset schliesst ihre Aufnahme ab. Treffer, die der Server bis zu diesem Reset nicht sicher zuordnen kann, werden ausgelassen. Die Wiederverbindung und das Verhalten bei frühem Bust oder Checkout sind automatisiert geprüft und brauchen noch eine Prüfung am physischen Board.
- **Korrektur und Undo:** Änderungen, die Autodarts an bereits verarbeiteten Einträgen meldet, werden noch nicht automatisch übernommen. Undo benötigt weiterhin einen Abgleich mit dem Board-Zähler. Die GUI-Korrektur weist Änderungen zurück, wenn spätere Würfe dadurch einem anderen Spieler zugeordnet würden oder sich der Matchverlauf mit den erfassten Würfen nicht mehr rekonstruieren lässt.
- **Live-Übertragung und Validierung:** Der Browser-WebSocket verbindet sich nach Abbruch nicht automatisch neu. Er liefert auch unveränderte Board-Updates. Der Browser pollt den Matchzustand separat über HTTP. Für REST-Eingaben und die Autodarts-Antwort fehlt vollständige Laufzeitvalidierung.

## Kurzfristig

1. Matchwechsel mit belegtem Board, Dartentnahme und Wiederverbindung am physischen Board prüfen.
2. Eigene Startpunkte im Setup anbieten und die Board-Synchronisierung für Undo ergänzen.
3. Bust, Checkout, Bull, Miss und Bouncer samt Korrekturen am realen Board prüfen. REST-Anfragen und Board-Daten anhand der abgesicherten Datenformate validieren.
4. WebSocket-Reconnect und Live-Übertragung des Matchzustands ergänzen. Unveränderte Nachrichten für Browser-Clients reduzieren und die fortlaufende Zustellung von Polling-Updates an die Game Integration erhalten.

## Mittelfristig

- Matchhistorie und erweiterte Auswertungen für lokale Spielerprofile.
- Weitere Spielmodi wie Cricket und zusätzliche Trainingsübungen. Tailwind CSS und shadcn/ui bleiben mögliche spätere Erweiterungen.

## Langfristig

- Benutzerkonten mit sicherer Authentifizierung und Autorisierung.
- Online-Multiplayer, Lobbys und mehrere gleichzeitige Matches.
- Server-Deployment.

Die konkrete Priorisierung weiterer Features erfolgt gemeinsam.

## Oberfläche

- Das Layout nutzt die verfügbare Fensterbreite. Die laufende Aufnahme zeigt in allen Modi nummerierte Treffer auf einer Dartscheibe. Die Markierungen öffnen den gemeinsamen Darteditor. Ihre Position folgt dem erfassten Segment und Ring.
- In der Spielansicht belegt die Dartscheibe auf breiten Bildschirmen ein Drittel, das Scoring zwei Drittel. Der Autodarts-Adapter übernimmt gemessene Trefferpositionen. X01 zeigt die Heatmap im Match und speichert Positionen aus abgeschlossenen Matches für lokale Spielerprofile.
- Bei der Dartkorrektur in der Spielansicht dient dieselbe Dartscheibe zur Auswahl des richtigen Felds. Die Korrektur wird direkt dort bestätigt.
- Double-Out-Checkout-Vorschläge folgen zuerst der hinterlegten Tabelle. Bei weniger verfügbaren Darts greift die Engine auf kürzere gültige Wege zurück.
- X01 bietet optionales Ausbullen vor dem Match. Für Menschen zählt die gemessene Distanz zur Bullmitte, für Bots eine Simulation mit kleinerer Streuung bei höherem Average. Die Ausbullwürfe bleiben ausserhalb der Matchstatistik.
- Beim Ausbullen steht die Scheibe zwischen den Distanzen. Spieler können ihren ersten Dart anhand seiner Position auf der Scheibe korrigieren oder nachtragen.
- Beim Ausbullen nutzt die Scheibe den breiten Mittelbereich und bleibt durch Fensterhöhe und Spaltenbreite begrenzt.
- Die kompakten Board-Symboltasten stehen oben rechts neben dem Status. In X01 sind «Neues Spiel» und «Spiel beenden» als grössere Symboltasten unten erreichbar.
- Die Matchstatistik-Kachel lässt sich flächig öffnen und schliessen. Wurftöne bestätigen neue Darts, der X01-Caller nennt den Matchsieger und 100+-Aufnahmen erscheinen kurz mit einstellbarem Farbverlauf.
- Neues X01-Setup: Ausbullen ist bei mehreren Spielern vorausgewählt. Ein optionales Hauptprofil aus den Einstellungen belegt standardmässig Spielerplatz 1.
- Einstellungsreiter sowie Board-Status und Board-Tasten sind jeweils in einer Zeile angeordnet. Die Hauptmenü-Kacheln füllen den verfügbaren Platz in der Höhe.
- Eine eingefasste Reiterleiste trennt die Einstellungskategorien optisch vom Inhalt und markiert die aktive Kategorie.
- Der Wurfton verwendet einen kurzen, dumpfen Einschlag mit trockenem Anschlag.
- Der dumpfe Wurfton ist auf einen hörbaren Pegel normiert und versucht, eine unterbrochene Browser-Tonausgabe wieder aufzunehmen.
- Der X01-Caller nennt den Gewinner auch bei Leg- und Setgewinn. Der Wurfton setzt auf einen kurzen, präsenten Anschlag mit rasch abklingendem Scheibenklang.
- Die 100+-Einblendung füllt den Scoringbereich mit pulsierender Punktzahl und Zierlinien. Der Wurfton nutzt gefiltertes Rauschen für einen trockenen Einschlag ohne metallischen Nachklang.
- Klicks bei der Dartkorrektur speichern die gewählte Trefferposition. Die Spielscheibe zeigt bei menschlichen Zügen das lokale, kalibrierte Autodarts-Kamerabild, sofern es verfügbar ist.
- X01 gruppiert Match, Spielregeln und Matchformat. Legs und Sets werden per Dropdown gewählt. Double Out hebt die 0 grün hervor, ohne eine frühere 100+-Animation erneut abzuspielen.
- Nach dem X01-Game-Shot bleibt der Spielstand bis zur Dartentnahme sichtbar. Bei einem Matchgewinn durch einen Bot folgt die Übersicht nach rund 2,5 Sekunden.
- Offline-Branch: USB-Kameras lassen sich ohne Autodarts im Browser einzeln testen. Vier Punkte kalibrieren die Perspektive, Klicks zeigen die lokal berechnete Wertung.
- Die Offline-Kalibrierung bleibt lokal pro Kamera gespeichert. Eine neue Auswahl öffnet die Kamera und lädt ihre Kalibrierung automatisch.
- Der Offline-Kameratest sucht in zwei aufgenommenen Bildern nach einem neuen Dart und zeigt mögliche Endpunkte zur Bestätigung.
- Die Offline-Kalibrierung berücksichtigt vier zusätzliche Triple-Referenzpunkte. Bei der Spitzensuche wird das schmalere Ende zuerst angezeigt.
- Der Offline-Kameratest kann lokal markierte Diagnosebeispiele mit Bilddifferenzen, Kandidaten und Kontrollklick exportieren.
- Die Offline-Spitzensuche verfolgt die Dartachse auch in schwächer sichtbaren Bereichen.
- Der Offline-Diagnoseexport speichert auch korrekt bestätigte und abgelehnte Kandidaten sowie Versuche ohne Fund.
- Nach einer gespeicherten Offline-Bewertung dient das letzte Bild automatisch als Vergleich für den nächsten Dart.
- Der Offline-Kameratest vergleicht denselben Wurf aus zwei USB-Kameras und exportiert ihre gemeinsamen Ergebnisse.
- Nahe beieinanderliegende Marker mit demselben Trefferfeld ergeben im Zwei-Kamera-Test einen gemeinsamen Vorschlag. Die manuelle Bewertung und der automatische Vorschlag stehen zusammen im Export. Eine optionale dritte Kamera liefert eine zus?tzliche Perspektive und kann mit jeder der beiden anderen einen Vorschlag st?tzen. Im Standbild lassen sich Kandidaten best?tigen oder echte Spitzen manuell markieren. Der Export speichert daf?r Bildkoordinaten, Projektion und Feld.

Die Offline-Kalibrierung kann je Kamera von vier oder acht gespeicherten Punkten auf 17 erweitert werden. Zus?tzliche Punkte verteilen sich ?ber Bull, Doppel- und Triple-Ring.

Die Kachel Offline-Kalibrierung f?hrt jede USB-Kamera durch 16 Drahtkreuzungen am ?usseren Doppelring und inneren Triple-Ring. Die Kalibrierung l?uft lokal im Browser. Beide Kameratests lesen dieselbe gespeicherte Projektion pro Ger?t. Bestehende Kalibrierungen bleiben bis zur erfolgreichen Neukalibrierung nutzbar.

In beiden Offline-Kameratests lassen sich die Kandidaten f?r eine manuelle Spitzenmarkierung ausblenden und bei Bedarf wieder anzeigen.
