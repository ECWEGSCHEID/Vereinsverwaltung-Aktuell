#!/usr/bin/env python3
"""EC Wegscheid · Bluetooth-Wächter für den ECWDRUCKSERVER (Raspberry Pi 3B).

Der Pi 3B hat nur einen Bluetooth-Chip. Hält der Licht-Dienst (Casambi) eine Dauer-
verbindung, kann der Chip hängen bleiben („Frame reassembly failed“) – dann empfängt
der ThermoBeacon-Dienst keine Temperaturen mehr (so geschehen am 11.12.2026 ab 18:39).

Dieser Wächter prüft alle 5 Minuten /var/lib/ecw-thermobeacon/messwerte.json.
Hat KEIN Sensor seit 15 Minuten einen Wert geliefert, startet er Bluetooth,
den ThermoBeacon-Dienst und den Casambi-Lichtstatus neu – höchstens alle 30 Minuten.
Fällt nur ein einzelner Sensor aus (z. B. Batterie leer), passiert nichts.

  --pruefen   nur anzeigen, nichts neu starten
  --waechter  prüfen und bei Bedarf neu starten (läuft als root über ecw-bt-waechter.timer)

Die dauerhafte Lösung ist ein eigener USB-Bluetooth-Stick für Casambi.
"""
import argparse
import json
import subprocess
import sys
import time
from datetime import datetime, timezone
from pathlib import Path

MESSWERTE = Path('/var/lib/ecw-thermobeacon/messwerte.json')
ZUSTAND = Path('/var/lib/ecw-thermobeacon/bt-waechter.json')
GRENZE_S = 15 * 60        # so lange darf kein Sensor gemeldet haben
ABSTAND_S = 30 * 60       # Mindestabstand zwischen zwei Neustarts
DIENSTE = ['bluetooth', 'ecw-thermobeacon', 'ecw-lichtstatus']


def juengste_messung():
    try:
        daten = json.loads(MESSWERTE.read_text(encoding='utf-8'))
    except (OSError, ValueError):
        return None, 'Messwerte-Datei nicht lesbar'
    zeiten = []
    for name, eintrag in (daten or {}).items():
        try:
            zeiten.append(datetime.fromisoformat(eintrag['empfangen_utc'].replace('Z', '+00:00')).timestamp())
        except (TypeError, KeyError, ValueError):
            pass
    if not zeiten:
        return None, 'noch kein Sensor empfangen'
    return max(zeiten), ''


def zustand():
    try:
        return json.loads(ZUSTAND.read_text(encoding='utf-8'))
    except (OSError, ValueError):
        return {}


def neu_starten():
    subprocess.run(['systemctl', 'stop', 'ecw-lichtstatus'], check=False)
    subprocess.run(['systemctl', 'restart', 'bluetooth'], check=False)
    time.sleep(5)
    subprocess.run(['systemctl', 'restart', 'ecw-thermobeacon'], check=False)
    time.sleep(60)  # Sensoren zuerst empfangen lassen, dann Casambi wieder verbinden
    subprocess.run(['systemctl', 'start', 'ecw-lichtstatus'], check=False)


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    modus = ap.add_mutually_exclusive_group(required=True)
    modus.add_argument('--pruefen', action='store_true')
    modus.add_argument('--waechter', action='store_true')
    args = ap.parse_args()
    jetzt = time.time()
    letzte, hinweis = juengste_messung()
    alter = None if letzte is None else jetzt - letzte
    z = zustand()
    if alter is not None and alter <= GRENZE_S:
        print(f'OK: letzter Sensorwert vor {alter:.0f} Sekunden')
        return
    text = hinweis or f'seit {alter / 60:.0f} Minuten kein Sensorwert'
    seit_neustart = jetzt - float(z.get('letzterNeustart') or 0)
    # Nach dem Start braucht der ThermoBeacon-Dienst etwas Zeit: Datei ohne Werte erst nach der Grenze werten.
    if letzte is None and seit_neustart < GRENZE_S:
        print('Warte:', text)
        return
    if args.pruefen:
        print('WÜRDE NEU STARTEN:', text)
        return
    if seit_neustart < ABSTAND_S:
        print(f'{text} – letzter Neustart erst vor {seit_neustart / 60:.0f} Minuten, warte')
        return
    print(f'{text} – starte Bluetooth, ThermoBeacon und Lichtstatus neu')
    neu_starten()
    z.update(letzterNeustart=jetzt, anzahl=int(z.get('anzahl') or 0) + 1,
             zuletzt=datetime.now(timezone.utc).isoformat(timespec='seconds'))
    ZUSTAND.write_text(json.dumps(z), encoding='utf-8')
    neu, _ = juengste_messung()
    print('Nach Neustart:', 'Sensoren empfangen' if neu and time.time() - neu < 120 else 'noch keine Werte')


if __name__ == '__main__':
    try:
        main()
    except Exception as exc:
        print('Bluetooth-Wächter fehlgeschlagen:', exc, file=sys.stderr)
        raise SystemExit(1)
