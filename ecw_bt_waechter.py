#!/usr/bin/env python3
"""EC Wegscheid · Bluetooth-Wächter für den ECWDRUCKSERVER (Raspberry Pi 3B).

Der Pi 3B hat nur einen Bluetooth-Chip. Hält der Licht-Dienst (Casambi) eine Dauer-
verbindung, kann der Chip hängen bleiben („Frame reassembly failed“) – dann empfängt
der ThermoBeacon-Dienst keine Temperaturen mehr (so geschehen am 11.12.2026 ab 18:39).

Dieser Wächter prüft alle 5 Minuten /var/lib/ecw-thermobeacon/messwerte.json.
Hat KEIN Sensor seit 15 Minuten einen Wert geliefert, greift er in Stufen ein –
jeweils frühestens 30 Minuten nach dem letzten Eingriff:
  Stufe 1: Bluetooth, ThermoBeacon und Casambi-Lichtstatus neu starten
  Stufe 2: zusätzlich den Bluetooth-Chip zurücksetzen (hciuart)
  Stufe 3: den ganzen Pi neu starten (höchstens alle 6 Stunden, nicht in den
           ersten 20 Minuten nach dem Hochfahren)
Am 16.12.2026 half nur ein Neustart des Pi (Chip hing seit 12.12. trotz Stufe 1).
Fällt nur ein einzelner Sensor aus (z. B. Batterie leer), passiert nichts.

  --pruefen   nur anzeigen, nichts neu starten
  --waechter  prüfen und bei Bedarf neu starten (läuft als root über ecw-bt-waechter.timer)

Die dauerhafte Lösung ist ein eigener USB-Bluetooth-Stick für Casambi.

V3.1.311 – Licht (Casambi) eigens überwacht: Kommen Temperaturen, aber meldet der Lichtdienst
seit 20 Minuten nichts mehr an Firebase (technik/lichtStatus, öffentlich lesbar), startet der Wächter
den Lichtdienst neu (Stufe 1), beim nächsten Mal zusätzlich Bluetooth (Stufe 2) – frühestens alle 30 Minuten.
Am 28.12.2026 blieb der Lichtstatus so 47 Stunden stehen, ohne dass der Wächter eingriff.
"""
import argparse
import json
import subprocess
import sys
import time
import urllib.request
from datetime import datetime, timezone
from pathlib import Path

MESSWERTE = Path('/var/lib/ecw-thermobeacon/messwerte.json')
ZUSTAND = Path('/var/lib/ecw-thermobeacon/bt-waechter.json')
GRENZE_S = 15 * 60        # so lange darf kein Sensor gemeldet haben
ABSTAND_S = 30 * 60       # Mindestabstand zwischen zwei Eingriffen
PI_NEUSTART_ABSTAND_S = 6 * 3600
MIN_LAUFZEIT_S = 20 * 60  # so lange nach dem Hochfahren keinen Pi-Neustart
DIENSTE = ['bluetooth', 'ecw-thermobeacon', 'ecw-lichtstatus']
LICHT_URL = ('https://firestore.googleapis.com/v1/projects/ec-wegscheid-verwaltung-neu/databases/(default)'
             '/documents/technik/lichtStatus?mask.fieldPaths=updatedAt')
LICHT_GRENZE_S = 20 * 60
LICHT_DIENSTE = ['ecw-licht', 'ecw-lichtstatus']   # neu gestartet wird nur, was aktiv/eingeschaltet ist


def licht_alter_s():
    try:
        with urllib.request.urlopen(LICHT_URL, timeout=10) as r:
            ts = json.loads(r.read().decode())['fields']['updatedAt']['timestampValue']
        return time.time() - datetime.fromisoformat(ts.replace('Z', '+00:00')).timestamp()
    except Exception:
        return None   # Internet weg o. Ä.: nichts tun


def licht_dienste():
    aktiv = []
    for d in LICHT_DIENSTE:
        r = subprocess.run(['systemctl', 'is-enabled', d], capture_output=True, text=True, check=False)
        if r.stdout.strip() == 'enabled':
            aktiv.append(d)
    return aktiv


def licht_pruefen(z, jetzt, nur_pruefen):
    alter = licht_alter_s()
    if alter is None:
        print('Licht: Status nicht abrufbar (Internet?)')
        return
    if alter <= LICHT_GRENZE_S:
        print(f'Licht OK: letzter Lichtstatus vor {alter:.0f} Sekunden')
        if z.get('lichtStufe'):
            z['lichtStufe'] = 0
            ZUSTAND.write_text(json.dumps(z), encoding='utf-8')
        return
    stufe = min(int(z.get('lichtStufe') or 0) + 1, 2)
    dienste = licht_dienste()
    text = f'Licht: seit {alter / 60:.0f} Minuten kein Lichtstatus'
    if nur_pruefen:
        print(f'WÜRDE EINGREIFEN (Licht Stufe {stufe}, Dienste {", ".join(dienste) or "keine"}):', text)
        return
    abstand = ABSTAND_S if int(z.get('lichtStufe') or 0) < 2 else 2 * 3600   # nach Stufe 2 nur noch alle 2 Stunden
    if jetzt - float(z.get('letzterLichtNeustart') or 0) < abstand:
        print(text, f'– letzter Licht-Eingriff vor weniger als {abstand // 60} Minuten, warte')
        return
    z.update(letzterLichtNeustart=jetzt, lichtStufe=stufe, lichtAnzahl=int(z.get('lichtAnzahl') or 0) + 1)
    ZUSTAND.write_text(json.dumps(z), encoding='utf-8')
    print(text, f'– Licht Stufe {stufe}:', ('Bluetooth und ' if stufe == 2 else '') + 'Lichtdienst neu starten', dienste)
    for d in dienste:
        subprocess.run(['systemctl', 'stop', d], check=False)
    if stufe == 2:
        subprocess.run(['systemctl', 'restart', 'bluetooth'], check=False)
        time.sleep(5)
        subprocess.run(['systemctl', 'restart', 'ecw-thermobeacon'], check=False)
        time.sleep(30)
    for d in dienste:
        subprocess.run(['systemctl', 'start', d], check=False)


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


def laufzeit_s():
    try:
        return float(Path('/proc/uptime').read_text().split()[0])
    except (OSError, ValueError, IndexError):
        return 0.0


def neu_starten(chip=False):
    subprocess.run(['systemctl', 'stop', 'ecw-lichtstatus'], check=False)
    if chip:  # UART-Bluetooth des Pi 3B zurücksetzen
        subprocess.run(['systemctl', 'restart', 'hciuart'], check=False)
        time.sleep(5)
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
        if z.get('stufe'):
            z['stufe'] = 0
            ZUSTAND.write_text(json.dumps(z), encoding='utf-8')
        licht_pruefen(z, jetzt, args.pruefen)
        return
    text = hinweis or f'seit {alter / 60:.0f} Minuten kein Sensorwert'
    seit_neustart = jetzt - float(z.get('letzterNeustart') or 0)
    # Nach dem Start braucht der ThermoBeacon-Dienst etwas Zeit: Datei ohne Werte erst nach der Grenze werten.
    if letzte is None and seit_neustart < GRENZE_S:
        print('Warte:', text)
        return
    stufe = int(z.get('stufe') or 0) + 1
    pi_ok = jetzt - float(z.get('letzterPiNeustart') or 0) >= PI_NEUSTART_ABSTAND_S and laufzeit_s() >= MIN_LAUFZEIT_S
    if stufe >= 3 and not pi_ok:
        stufe = 2  # Pi-Neustart gerade nicht erlaubt: Chip erneut zurücksetzen
    if args.pruefen:
        print(f'WÜRDE EINGREIFEN (Stufe {min(stufe, 3)}):', text)
        return
    if seit_neustart < ABSTAND_S:
        print(f'{text} – letzter Eingriff erst vor {seit_neustart / 60:.0f} Minuten, warte')
        return
    z.update(letzterNeustart=jetzt, stufe=min(stufe, 3), anzahl=int(z.get('anzahl') or 0) + 1,
             zuletzt=datetime.now(timezone.utc).isoformat(timespec='seconds'))
    if stufe >= 3:
        z['letzterPiNeustart'] = jetzt
        ZUSTAND.write_text(json.dumps(z), encoding='utf-8')
        print(f'{text} – Stufe 3: starte den Pi neu')
        subprocess.run(['systemctl', 'reboot'], check=False)
        return
    print(f'{text} – Stufe {stufe}: ' + ('Bluetooth-Chip zurücksetzen und ' if stufe == 2 else '') +
          'Bluetooth, ThermoBeacon und Lichtstatus neu starten')
    ZUSTAND.write_text(json.dumps(z), encoding='utf-8')
    neu_starten(chip=stufe == 2)
    neu, _ = juengste_messung()
    print('Nach Neustart:', 'Sensoren empfangen' if neu and time.time() - neu < 120 else 'noch keine Werte')


if __name__ == '__main__':
    try:
        main()
    except Exception as exc:
        print('Bluetooth-Wächter fehlgeschlagen:', exc, file=sys.stderr)
        raise SystemExit(1)
