# Scuffed Darts – Entwicklungsanweisungen

- Kommuniziere auf Deutsch mit Schweizer Rechtschreibung. Verwende sie auch für neue Texte in der Benutzeroberfläche.
- Prüfe den vorhandenen Code vor Änderungen. Bevorzuge kleine, gezielte Änderungen und erhalte bestehende Funktionen. Halte Engine, Board-Integration, API und Darstellung getrennt.
- Entwickle unter Windows mit PowerShell, Node.js und dem pnpm-Workspace im Root. Verwende keine weiteren Workspace-Konfigurationen, deaktiviere keine Sicherheitsprüfungen und füge Abhängigkeiten nur bei konkretem Bedarf hinzu. Der Build von esbuild ist im Root bereits erlaubt.
- Verwende sauber typisiertes TypeScript. Lass die Engine unabhängig von React, Fastify und Autodarts.
- Übergib der Board-Integration auch unveränderte Polling-Updates. Zähle gleiche Treffer an verschiedenen Positionen separat. Behandle Verbindungsabbrüche getrennt von Dartentnahme und Aufnahmeabschluss.
- Erhalte das dunkle, responsive Sport-Dashboard mit grossen Punkteständen und grünem Akzent. Grundlegende Designänderungen brauchen einen ausdrücklichen Auftrag. Vermeide ablenkende Animationen.
- Führe nach Änderungen passende Tests und TypeScript-Prüfungen aus. Ergänze Regressionstests bei Änderungen der Spiellogik. Weise separat aus, was am physischen Board geprüft wurde und was noch offen ist.
- Binde jeden Spiel- und Trainingsmodus an die gemeinsame Dartkorrektur und den Caller an. Unterstütze das Nachtragen ab dem ersten Dart und prüfe die Ansagen für Zugwechsel, Ziele und Ergebnisse nach den Regeln des Modus.
- Dokumentiere relevante Architekturentscheidungen und aktualisiere die Roadmap bei Änderungen.
- Fordere keine Administratorrechte an und ändere Dateien ausserhalb des Projektverzeichnisses nur mit Zustimmung. Verwende keine destruktiven Git-Befehle. Speichere keine Zugangsdaten oder Tokens im Projekt.
- Der Nutzer hat für dieses Repository freigegeben, geprüfte Änderungen des aktuellen Prompts mit passender Commit-Nachricht zu committen und auf `origin` zu pushen. Prüfe vor dem Commit den Staging-Diff und vor dem Push die ausstehenden Commits. Erfasse nur die Änderungen des aktuellen Auftrags und pushe keine weiteren lokalen Commits ohne Freigabe.
- Endet der Prompt mit `#NOPUSH`, bleiben seine Änderungen lokal im Arbeitsverzeichnis. Dafür weder stagen noch committen oder pushen. Übernimm sie auch bei späteren Aufträgen nur mit ausdrücklicher Freigabe. Falls sich Änderungen nicht sicher trennen lassen, halte den Git-Schritt an und nenne den Konflikt.
- MP3-Aufnahmen bleiben lokal. Prüfe vor einem Push, dass im Repository keine MP3-Dateien erfasst sind, und füge ignorierte Aufnahmen nicht erzwungen hinzu.
