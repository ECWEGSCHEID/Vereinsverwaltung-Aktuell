# Vereinsverwaltung EC Wegscheid – Regeln für Änderungen

- Die Bedienungsanleitung gehört zum Programm. Bei jeder Änderung, die Benutzer sehen oder anders bedienen, im selben Pull Request auch Text und Bilder der Anleitung anpassen. Ablauf: `tools/anleitung/LIESMICH.md`. Die Prüfung bei GitHub schlägt sonst fehl. Ist wirklich nichts zu ändern, `Anleitung: unverändert` in die Commit-Nachricht schreiben
- Neue Version immer mit `python3 tools/version-erhoehen.py` setzen.
- Vor dem Pull Request `python3 tools/pruefung.py` ausführen.
- Das Repository ist öffentlich: keine Kennwörter, geheimen Links oder persönlichen Daten eintragen. In der Anleitung nur erfundene Namen verwenden.
