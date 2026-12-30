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

Pause bei Tastendruck (V3.1.291, in der Werbe-Steuerung ein-/ausschaltbar):
Wird am Ziffernblock (oder einer anderen Tastatur) eine Taste gedrückt, schließt
das Werbefenster sofort und StockTV ist bedienbar. Der erste Tastendruck geht an
das Werbefenster und zählt daher nicht in StockTV. Erst wenn die eingestellte Zeit
(Standard 3 Minuten) keine Taste mehr gedrückt wurde, kommt die Werbung wieder.
Solange meldet der Raspberry werbung_anzeigen/bahnN mit pause: true – im Durchlauf
wird die Bahn dann übersprungen. Die Tasten werden nur mitgelesen (nicht abgefangen);
dafür muss der Benutzer in der Gruppe „input“ sein: sudo usermod -aG input $USER

Betriebsmeldung (V3.1.310): Der Raspberry läuft, solange der Schalter an ist – auch wenn der
Fernseher schon von selbst ausgegangen ist. Damit man sieht, ob wirklich gespielt wird, antwortet
dieses Programm im Hallennetz auf http://<IP>:8091/status mit der Zeit seit der letzten Taste,
der Laufzeit seit dem Einschalten und – falls der Fernseher es über HDMI-CEC meldet – ob der
Fernseher an oder im Standby ist. Der ECWDRUCKSERVER fragt das jede Minute ab. Es wird nur
gelesen, nichts geschaltet.

Aufruf:
  python3 ecw_werbung_anzeige.py --status          # Betriebsmeldung einmal anzeigen
  python3 ecw_werbung_anzeige.py --test            # nur Status anzeigen, nichts öffnen
  python3 ecw_werbung_anzeige.py                   # Dauerbetrieb (Autostart)
  python3 ecw_werbung_anzeige.py --bahn 2          # Bahn fest vorgeben
  python3 ecw_werbung_anzeige.py --tasten          # Tastatur-Test: zeigt jeden Tastendruck
Ohne --bahn wird die Bahn aus dem Gerätenamen gelesen (stocktv1 … stocktv4).
"""
import argparse
import json
import os
import re
import shutil
import signal
import select
import socket
import struct
import threading
import subprocess
import sys
import time
import urllib.request
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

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
DOC_BASIS = f'projects/{PROJECT}/databases/(default)/documents'
COMMIT_URL = f'https://firestore.googleapis.com/v1/{DOC_BASIS}:commit'
EVENT_FMT = 'llHHi'                       # struct input_event (Zeit, Typ, Code, Wert)
EVENT_LEN = struct.calcsize(EVENT_FMT)
EV_KEY = 1
STATUS_PORT = 8091                        # Betriebsmeldung für den ECWDRUCKSERVER (nur Hallennetz)
CEC_GERAET = '/dev/cec0'
LETZTE_TASTE = {'zeit': None}             # time.time() der letzten Taste (seit Programmstart)


def log(*a):
    print(time.strftime('%H:%M:%S'), *a, flush=True)


def bahn_aus_name():
    m = re.search(r'stocktv[-_ ]?([1-4])', socket.gethostname(), re.I)
    return int(m.group(1)) if m else 0


def status_lesen():
    """Liefert (aktiv, bahnen, tastePause, pauseMin) oder wirft eine Ausnahme."""
    req = urllib.request.Request(STATUS_URL, headers={'Accept': 'application/json'})
    try:
        with urllib.request.urlopen(req, timeout=8) as r:
            doc = json.load(r)
    except urllib.error.HTTPError as e:
        if e.code == 404:          # noch nie eingeschaltet
            return False, [], False, 3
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
    taste = f.get('tastePause', {}).get('booleanValue', False) is True
    try:
        pmin = int(f.get('pauseMin', {}).get('integerValue', 3))
    except (TypeError, ValueError):
        pmin = 3
    return aktiv, bahnen, taste, min(30, max(1, pmin))


def pause_melden(bahn, pause):
    """Schreibt werbung_anzeigen/bahnN mit pause und Serverzeit (ohne Anmeldung erlaubt)."""
    body = {'writes': [{
        'update': {'name': f'{DOC_BASIS}/werbung_anzeigen/bahn{bahn}',
                   'fields': {'bahn': {'integerValue': str(bahn)},
                              'pause': {'booleanValue': bool(pause)}}},
        'updateTransforms': [{'fieldPath': 'zuletzt', 'setToServerValue': 'REQUEST_TIME'}]}]}
    req = urllib.request.Request(COMMIT_URL, data=json.dumps(body).encode(), method='POST',
                                 headers={'Content-Type': 'application/json'})
    try:
        with urllib.request.urlopen(req, timeout=8):
            pass
    except Exception as exc:
        log('Pause melden fehlgeschlagen:', exc)


def tastaturen():
    """Alle Eingabegeräte mit Tastatur-Handler (eventN aus /proc/bus/input/devices)."""
    geraete = []
    try:
        bloecke = open('/proc/bus/input/devices', encoding='utf-8', errors='replace').read().split('\n\n')
    except OSError:
        return geraete
    for b in bloecke:
        name = re.search(r'N: Name="([^"]*)"', b)
        h = re.search(r'H: Handlers=([^\n]*)', b)
        if not h or 'kbd' not in h.group(1).split():
            continue
        ev = re.search(r'\b(event\d+)\b', h.group(1))
        if ev:
            geraete.append(('/dev/input/' + ev.group(1), name.group(1) if name else '?'))
    return geraete


def laufzeit_s():
    try:
        with open('/proc/uptime') as f:
            return int(float(f.read().split()[0]))
    except (OSError, ValueError):
        return None


_cec = {'zeit': 0.0, 'wert': None, 'bereit': False}


def fernseher():
    """'an' / 'standby' / None (unbekannt) über HDMI-CEC; nur Abfrage, schaltet nichts. Ergebnis 60 s gemerkt."""
    if time.monotonic() - _cec['zeit'] < 60:
        return _cec['wert']
    _cec['zeit'] = time.monotonic()
    wert = None
    if shutil.which('cec-ctl') and os.path.exists(CEC_GERAET):
        try:
            if not _cec['bereit']:   # eigene CEC-Adresse einmal festlegen (weckt den Fernseher nicht)
                subprocess.run(['cec-ctl', '-d', CEC_GERAET, '--playback'], capture_output=True, timeout=5)
                _cec['bereit'] = True
            r = subprocess.run(['cec-ctl', '-d', CEC_GERAET, '--to', '0', '--give-device-power-status'],
                               capture_output=True, text=True, timeout=5)
            t = (r.stdout or '').lower()
            m = re.search(r'pwr-state:\s*([a-z-]+)', t)
            if m:
                wert = 'an' if m.group(1) in ('on', 'to-on') else 'standby' if m.group(1) in ('standby', 'to-standby') else None
        except (OSError, subprocess.SubprocessError):
            wert = None
    _cec['wert'] = wert
    return wert


def betrieb(bahn):
    t = LETZTE_TASTE['zeit']
    return {'bahn': bahn, 'eingabeVorS': None if t is None else max(0, int(time.time() - t)),
            'laufzeitS': laufzeit_s(), 'fernseher': _cec['wert']}


def status_server(bahn):
    class Antwort(BaseHTTPRequestHandler):
        def do_GET(self):
            if self.path.split('?')[0] != '/status':
                self.send_error(404)
                return
            daten = json.dumps(betrieb(bahn)).encode()
            self.send_response(200)
            self.send_header('Content-Type', 'application/json')
            self.send_header('Content-Length', str(len(daten)))
            self.end_headers()
            self.wfile.write(daten)

        def log_message(self, *_):
            pass
    try:
        srv = ThreadingHTTPServer(('0.0.0.0', STATUS_PORT), Antwort)
    except OSError as exc:
        log('Betriebsmeldung nicht möglich (Port', STATUS_PORT, '):', exc)
        return
    threading.Thread(target=srv.serve_forever, daemon=True).start()

    def cec_schleife():
        while True:
            fernseher()
            time.sleep(60)
    threading.Thread(target=cec_schleife, daemon=True).start()
    log('Betriebsmeldung auf Port', STATUS_PORT)


class Tastenwaechter(threading.Thread):
    """Liest Tastendrücke mit (ohne sie StockTV wegzunehmen) und meldet sie per Rückruf."""
    def __init__(self, bei_taste):
        super().__init__(daemon=True)
        self.bei_taste = bei_taste
        self.offen = {}

    def _geraete_pruefen(self):
        for pfad, name in tastaturen():
            if pfad in self.offen:
                continue
            try:
                self.offen[pfad] = open(pfad, 'rb', buffering=0)
                log('Tastatur erkannt:', name, pfad)
            except PermissionError:
                log('Keine Berechtigung für', pfad, '– Benutzer in Gruppe „input“ aufnehmen:',
                    'sudo usermod -aG input $USER (danach neu starten)')
                self.offen[pfad] = None
            except OSError:
                pass

    def run(self):
        naechste_suche = 0
        while True:
            if time.monotonic() >= naechste_suche:      # Ziffernblock später eingesteckt?
                self._geraete_pruefen()
                naechste_suche = time.monotonic() + 30
            dateien = [f for f in self.offen.values() if f]
            if not dateien:
                time.sleep(5)
                continue
            try:
                bereit, _, _ = select.select(dateien, [], [], 5)
            except (OSError, ValueError):
                bereit = []
            for f in bereit:
                try:
                    daten = f.read(EVENT_LEN * 64)
                except OSError:                          # Gerät abgezogen
                    for k, v in list(self.offen.items()):
                        if v is f:
                            del self.offen[k]
                    continue
                for i in range(0, len(daten) - EVENT_LEN + 1, EVENT_LEN):
                    _, _, typ, code, wert = struct.unpack(EVENT_FMT, daten[i:i + EVENT_LEN])
                    if typ == EV_KEY and wert in (1, 2):    # gedrückt / gehalten
                        LETZTE_TASTE['zeit'] = time.time()
                        self.bei_taste(code)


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


def profil_aufraeumen():
    """V3.1.295: Reste eines beendeten Werbefensters entfernen. Laufen noch Chromium-Prozesse mit dem
    Werbe-Profil oder liegt die Profilsperre noch da, übergibt ein neu gestartetes Chromium nur an die
    alte Sitzung – das Fenster bleibt dann weiß und das Video startet nicht (Werbung nach Tasten-Pause)."""
    muster = f'--user-data-dir={PROFIL}'
    for sig in ('TERM', 'KILL'):
        if subprocess.run(['pgrep', '-f', muster], capture_output=True).returncode != 0:
            break
        subprocess.run(['pkill', f'-{sig}', '-f', muster], capture_output=True)
        for _ in range(20):
            if subprocess.run(['pgrep', '-f', muster], capture_output=True).returncode != 0:
                break
            time.sleep(0.25)
    for name in ('SingletonLock', 'SingletonSocket', 'SingletonCookie'):
        try:
            os.remove(os.path.join(PROFIL, name))
        except OSError:
            pass
    # Nach dem Beenden gilt die Sitzung als abgestürzt: als sauber beendet markieren (kein Wiederherstellen)
    pfad = os.path.join(PROFIL, 'Default', 'Preferences')
    try:
        with open(pfad, encoding='utf-8') as f:
            pref = json.load(f)
        pref.setdefault('profile', {}).update(exit_type='Normal', exited_cleanly=True)
        with open(pfad, 'w', encoding='utf-8') as f:
            json.dump(pref, f)
    except (OSError, ValueError):
        pass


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
        profil_aufraeumen()
        url = f'{anzeige_url()}?bahn={self.bahn}&t={int(time.time())}'
        cmd = [chromium(), '--kiosk', '--start-fullscreen', f'--app={url}',
               f'--user-data-dir={PROFIL}',            # eigenes Profil: StockTV bleibt unberührt
               '--noerrdialogs', '--disable-infobars', '--no-first-run',
               '--disable-session-crashed-bubble', '--disable-features=Translate',
               '--autoplay-policy=no-user-gesture-required', '--password-store=basic',
               '--check-for-update-interval=31536000',
               '--disable-accelerated-video-decode']   # Pi 3: Videochip wird nach einem Video nicht freigegeben → weiß/schwarz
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
        profil_aufraeumen()


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('--bahn', type=int, choices=[1, 2, 3, 4])
    ap.add_argument('--test', action='store_true', help='nur Status anzeigen, kein Fenster öffnen')
    ap.add_argument('--tasten', action='store_true', help='Tastatur-Test: zeigt jeden Tastendruck')
    ap.add_argument('--status', action='store_true', help='Betriebsmeldung einmal anzeigen')
    args = ap.parse_args()
    if args.tasten:
        print('Gefundene Tastaturen:', tastaturen() or 'keine')
        print('Tasten drücken (Strg+C beendet) …')
        Tastenwaechter(lambda c: print(time.strftime('%H:%M:%S'), 'Taste, Code', c, flush=True)).run()
        return
    bahn = args.bahn or bahn_aus_name()
    if not bahn:
        raise SystemExit('Bahn unbekannt: --bahn 1..4 angeben (Gerätename enthält kein stocktv1..4).')

    if args.status:
        fernseher()
        b = betrieb(bahn)
        print(f"Bahn {bahn}: läuft seit {b['laufzeitS']} s · Fernseher (CEC): {b['fernseher'] or 'unbekannt'}"
              f" · cec-ctl {'vorhanden' if shutil.which('cec-ctl') else 'fehlt'} · {CEC_GERAET} {'vorhanden' if os.path.exists(CEC_GERAET) else 'fehlt'}")
        return
    if args.test:
        aktiv, bahnen, taste, pmin = status_lesen()
        soll = aktiv and bahn in bahnen
        print(f'Bahn {bahn}: Werbung ist {"EIN" if aktiv else "AUS"}, Bahnen {bahnen or "-"} '
              f'-> hier {"Werbung anzeigen" if soll else "StockTV anzeigen"}')
        print(f'Pause bei Tastendruck: {"EIN, " + str(pmin) + " Minuten" if taste else "AUS"}; '
              f'Tastaturen: {tastaturen() or "keine gefunden"}')
        print('Test: kein Fenster geöffnet')
        return

    fenster = Werbefenster(bahn)
    signal.signal(signal.SIGTERM, lambda *_: (fenster.schliessen(), sys.exit(0)))
    log(f'Werbe-Dienst gestartet für Bahn {bahn}')

    zustand = {'taste': False, 'pmin': 3, 'letzte': 0.0}
    wecken = threading.Event()

    def bei_taste(_code):
        zustand['letzte'] = time.monotonic()
        if zustand['taste'] and fenster.offen():
            wecken.set()                    # sofort schließen, nicht erst bei der nächsten Abfrage

    Tastenwaechter(bei_taste).start()
    status_server(bahn)
    time.sleep(20)                     # StockTV zuerst starten lassen
    letzter_kontakt = time.monotonic()
    werbung_an = False
    gemeldet = None                    # zuletzt gemeldete Pause (Monotonic-Zeit) oder None
    naechste_abfrage = 0.0
    while True:
        jetzt = time.monotonic()
        if jetzt >= naechste_abfrage:
            try:
                aktiv, bahnen, zustand['taste'], zustand['pmin'] = status_lesen()
                letzter_kontakt = jetzt
                werbung_an = aktiv and bahn in bahnen
            except Exception as exc:     # Netzwerk weg o. Ä.
                log('Firebase nicht erreichbar:', exc)
                werbung_an = werbung_an and jetzt - letzter_kontakt < AUSFALL_S
            naechste_abfrage = jetzt + ABFRAGE_S
        pausiert = (werbung_an and zustand['taste']
                    and jetzt - zustand['letzte'] < zustand['pmin'] * 60)
        soll = werbung_an and not pausiert
        if soll and not fenster.offen():
            fenster.oeffnen()          # die Werbeseite meldet sich selbst (pause entfällt)
            gemeldet = None
        elif not soll and fenster.offen():
            if pausiert:
                log(f'Taste gedrückt – Werbung pausiert ({zustand["pmin"]} min ohne Eingabe)')
            fenster.schliessen()
        if pausiert and (gemeldet is None or jetzt - gemeldet > 60):
            pause_melden(bahn, True)   # Durchlauf überspringt diese Bahn, Steuerung zeigt „pausiert“
            gemeldet = jetzt
        if not pausiert:
            gemeldet = None
        bis_pause_ende = zustand['pmin'] * 60 - (jetzt - zustand['letzte']) if pausiert else ABFRAGE_S
        wecken.wait(max(0.5, min(naechste_abfrage - time.monotonic(), bis_pause_ende, ABFRAGE_S)))
        wecken.clear()


if __name__ == '__main__':
    main()
