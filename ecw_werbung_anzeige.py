#!/usr/bin/env python3
"""EC Wegscheid – Werbung auf StockTV (läuft auf jedem der 4 StockTV-Raspberrys).

StockTV selbst wird NICHT verändert. Dieses Programm fragt regelmäßig das
Firestore-Dokument werbung/status ab (öffentlich lesbar, keine Zugangsdaten nötig).
Ist „Werbung einblenden“ eingeschaltet und diese Bahn ausgewählt, öffnet es ein
zweites Chromium-Fenster im Vollbild ÜBER StockTV mit der Werbeseite
(ecw-werbung-anzeige.html). Wird die Werbung ausgeschaltet, wird dieses Fenster
geschlossen und StockTV ist wieder zu sehen.

Sicherheitsnetz: Ist Firebase länger als AUSFALL_S nicht erreichbar, wird die
Werbung geschlossen (StockTV hat Vorrang).

Aufruf:
  python3 ecw_werbung_anzeige.py --test            # nur Status anzeigen, nichts öffnen
  python3 ecw_werbung_anzeige.py                   # Dauerbetrieb (Autostart)
  python3 ecw_werbung_anzeige.py --bahn 2          # Bahn fest vorgeben
Ohne --bahn wird die Bahn aus dem Gerätenamen gelesen (stocktv1 … stocktv4).
"""
import argparse
import json
import os
import re
import shutil
import signal
import socket
import subprocess
import sys
import time
import urllib.request

PROJECT = 'ec-wegscheid-verwaltung-neu'
STATUS_URL = (f'https://firestore.googleapis.com/v1/projects/{PROJECT}'
              '/databases/(default)/documents/werbung/status')
ANZEIGE_URL = 'https://ecwegscheid.github.io/Vereinsverwaltung-Aktuell/ecw-werbung-anzeige.html'
# V3.1.251: Werbeseite bevorzugt vom Hallen-Server (http im Hallennetz), damit Videos von dort laufen.
# Ist er nicht erreichbar, wird wie bisher die Seite von GitHub geöffnet.
LOKAL_ANZEIGE_URL = 'http://192.168.178.125:8090/ecw-werbung-anzeige.html'   # feste IP des ECWDRUCKSERVER
ABFRAGE_S = 15          # wie oft Firebase gefragt wird (Sekunden)
AUSFALL_S = 120         # ohne Verbindung so lange -> Werbung schließen
PROFIL = os.path.expanduser('~/.cache/ecw-werbung-chromium')


def log(*a):
    print(time.strftime('%H:%M:%S'), *a, flush=True)


def bahn_aus_name():
    m = re.search(r'stocktv[-_ ]?([1-4])', socket.gethostname(), re.I)
    return int(m.group(1)) if m else 0


def status_lesen():
    """Liefert (aktiv, bahnen) oder wirft eine Ausnahme."""
    req = urllib.request.Request(STATUS_URL, headers={'Accept': 'application/json'})
    try:
        with urllib.request.urlopen(req, timeout=8) as r:
            doc = json.load(r)
    except urllib.error.HTTPError as e:
        if e.code == 404:          # noch nie eingeschaltet
            return False, []
        raise
    f = doc.get('fields', {})
    aktiv = f.get('aktiv', {}).get('booleanValue', False) is True
    werte = f.get('bahnen', {}).get('arrayValue', {}).get('values', [])
    bahnen = []
    for v in werte:
        try:
            bahnen.append(int(v.get('integerValue', v.get('doubleValue', 0))))
        except (TypeError, ValueError):
            pass
    return aktiv, bahnen


def chromium():
    for name in ('chromium-browser', 'chromium'):
        p = shutil.which(name)
        if p:
            return p
    raise SystemExit('Chromium wurde nicht gefunden (chromium-browser / chromium).')


def anzeige_url():
    try:
        with urllib.request.urlopen(LOKAL_ANZEIGE_URL, timeout=4) as r:
            if r.status == 200 and b'firebase' in r.read(4096):
                return LOKAL_ANZEIGE_URL
    except Exception:
        pass
    return ANZEIGE_URL


class Werbefenster:
    def __init__(self, bahn):
        self.bahn = bahn
        self.proc = None

    def offen(self):
        return self.proc is not None and self.proc.poll() is None

    def oeffnen(self):
        if self.offen():
            return
        os.makedirs(PROFIL, exist_ok=True)
        url = f'{anzeige_url()}?bahn={self.bahn}&t={int(time.time())}'
        cmd = [chromium(), '--kiosk', '--start-fullscreen', f'--app={url}',
               f'--user-data-dir={PROFIL}',            # eigenes Profil: StockTV bleibt unberührt
               '--noerrdialogs', '--disable-infobars', '--no-first-run',
               '--disable-session-crashed-bubble', '--disable-features=Translate',
               '--autoplay-policy=no-user-gesture-required', '--password-store=basic',
               '--check-for-update-interval=31536000']
        log('Werbung EIN – öffne', url)
        self.proc = subprocess.Popen(cmd, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
                                     start_new_session=True)

    def schliessen(self):
        if self.proc is None:
            return
        log('Werbung AUS – schließe Fenster')
        try:
            os.killpg(self.proc.pid, signal.SIGTERM)
            self.proc.wait(timeout=8)
        except (ProcessLookupError, subprocess.TimeoutExpired):
            try:
                os.killpg(self.proc.pid, signal.SIGKILL)
            except ProcessLookupError:
                pass
        self.proc = None


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('--bahn', type=int, choices=[1, 2, 3, 4])
    ap.add_argument('--test', action='store_true', help='nur Status anzeigen, kein Fenster öffnen')
    args = ap.parse_args()
    bahn = args.bahn or bahn_aus_name()
    if not bahn:
        raise SystemExit('Bahn unbekannt: --bahn 1..4 angeben (Gerätename enthält kein stocktv1..4).')

    if args.test:
        aktiv, bahnen = status_lesen()
        soll = aktiv and bahn in bahnen
        print(f'Bahn {bahn}: Werbung ist {"EIN" if aktiv else "AUS"}, Bahnen {bahnen or "-"} '
              f'-> hier {"Werbung anzeigen" if soll else "StockTV anzeigen"}')
        print('Test: kein Fenster geöffnet')
        return

    fenster = Werbefenster(bahn)
    signal.signal(signal.SIGTERM, lambda *_: (fenster.schliessen(), sys.exit(0)))
    log(f'Werbe-Dienst gestartet für Bahn {bahn}')
    time.sleep(20)                     # StockTV zuerst starten lassen
    letzter_kontakt = time.monotonic()
    while True:
        try:
            aktiv, bahnen = status_lesen()
            letzter_kontakt = time.monotonic()
            soll = aktiv and bahn in bahnen
        except Exception as exc:     # Netzwerk weg o. Ä.
            log('Firebase nicht erreichbar:', exc)
            soll = fenster.offen() and time.monotonic() - letzter_kontakt < AUSFALL_S
        if soll and not fenster.offen():
            fenster.oeffnen()
        elif not soll and fenster.offen():
            fenster.schliessen()
        time.sleep(ABFRAGE_S)


if __name__ == '__main__':
    main()
