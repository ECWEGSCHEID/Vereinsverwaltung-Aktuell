# Bedienungsanleitung pflegen

Die Anleitung steht im Verwaltungsmenü unter „Bedienungsanleitung“ (`anleitung.html`).

| Datei | Inhalt |
|---|---|
| `anleitung/inhalt.js` | alle Texte |
| `anleitung/bilder/` | alle Bildschirmfotos, automatisch erzeugt |
| `anleitung/masse.js` | Größe der Bilder, automatisch erzeugt (damit die Seite beim Scrollen nicht springt) |
| `tools/anleitung/motive.py` | welche Ansicht fotografiert wird und wo die gelben Nummern sitzen |
| `tools/anleitung/beispieldaten.py` | erfundene Namen, Termine und Messwerte für die Bilder |

## Bei jeder Änderung an der Vereinsverwaltung

1. Betroffene Abschnitte anzeigen: `python3 tools/anleitung/pruefen.py --geaendert origin/main`
2. Text in `anleitung/inhalt.js` anpassen. Beim Abschnitt gegebenenfalls die Tabelle der Nummern mitändern.
3. Betroffene Bilder neu erzeugen, zum Beispiel: `python3 tools/anleitung/bilder.py termin`
4. Bilder ansehen. Es dürfen keine echten Namen zu sehen sein. Das Skript meldet bekannte Namen als „ECHTER NAME“.
5. Kontrolle: `python3 tools/pruefung.py`

Ein neuer Menüpunkt in der Verwaltung braucht einen Abschnitt in `inhalt.js` und einen Eintrag bei `MENUE` in `pruefen.py`. Sonst schlägt die automatische Prüfung fehl.

## Links

- Ein bestimmter Abschnitt: `anleitung.html#terminplaner`
- Nur Kapitel 2 (Smartphoneanbindung) als Heft für die Mitglieder: `anleitung.html?kapitel=2`

Kapitel: 1 Startseite, 2 Smartphoneanbindung, 3 Smartphoneverwaltung, 4 Vereinsverwaltung. Den Druck setzt die Seite selbst auf A4-Blätter (Funktion `setzen` in `anleitung.html`).

## Version und Beträge

- Die Anleitung zeigt immer die Version der Vereinsverwaltung an (`ecw-site-base.js`). In den Bildern werden Versionsnummern automatisch entfernt, damit nichts veraltet.
- Auf Finanzseiten werden Zahlen automatisch entfernt. Neue Bilder mit Beträgen bei `GELD` in `bilder.py` eintragen.

## Browser-Tests
`python3 tools/tests/browsertests.py` bedient das Programm automatisch mit denselben Beispieldaten: Sicherung und Wiederherstellung, Serienbrief, Spendenbestätigung, Auslosung, Excel, Internetausfall und Start ohne Internet. Die Tests laufen bei jedem Pull Request von selbst. Nach einer neuen oder gelöschten Datei ohne Versionswechsel `python3 tools/offline-liste.py` ausführen.
