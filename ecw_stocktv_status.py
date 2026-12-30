#!/usr/bin/env python3
"""Read-only StockTV reachability monitor. Never sends a switching command.

V3.1.310: Zusätzlich zum Ping (= Schalter an, Raspberry läuft) fragt es bei jedem StockTV-Raspberry
http://<IP>:8091/status ab (ecw_werbung_anzeige.py): Zeit seit der letzten Taste, Laufzeit und – wenn
der Fernseher es über HDMI-CEC meldet – Fernseher an/Standby. Daraus wird „inBetrieb“ bestimmt:
Fernseher an, oder Taste bzw. Einschalten vor höchstens 30 Minuten. Fernseher im Standby = nicht in Betrieb.
"""
import argparse
import json
import urllib.request
from concurrent.futures import ThreadPoolExecutor
import subprocess
import sys
import time

DEVICES = {
    '1': '192.168.178.168',
    '2': '192.168.178.196',
    '3': '192.168.178.158',
    '4': '192.168.178.71',
}

# Whiteboard (Samsung WM65B): IP-Adresse eintragen, z. B. '192.168.178.50'.
# Leer = keine Prüfung, der Whiteboard-Status kommt dann nur über das Programm-Lebenszeichen.
WHITEBOARD_IP = ''
if WHITEBOARD_IP:
    DEVICES['whiteboard'] = WHITEBOARD_IP


def ping(address):
    for attempt in range(2):
        try:
            result = subprocess.run(['ping', '-n', '-c', '1', '-W', '1', address],
                                    stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
                                    timeout=4, check=False)
        except (OSError, subprocess.TimeoutExpired):
            return None
        if result.returncode == 0:
            return True
        if result.returncode != 1:
            return None
        if attempt == 0:
            time.sleep(1)
    return False


def collect():
    with ThreadPoolExecutor(max_workers=len(DEVICES)) as pool:
        return dict(zip(DEVICES, pool.map(ping, DEVICES.values())))


BETRIEB_PORT = 8091
BETRIEB_OHNE_EINGABE_S = 30 * 60   # so lange nach der letzten Taste bzw. dem Einschalten gilt die Bahn als in Betrieb


def betrieb_lesen(address):
    try:
        with urllib.request.urlopen(f'http://{address}:{BETRIEB_PORT}/status', timeout=4) as r:
            d = json.loads(r.read().decode())
    except Exception:
        return None                    # alter Stand am Raspberry oder nicht erreichbar
    e, l, tv = d.get('eingabeVorS'), d.get('laufzeitS'), d.get('fernseher')
    if tv == 'standby':
        an = False
    elif tv == 'an':
        an = True
    else:
        an = any(isinstance(x, (int, float)) and 0 <= x <= BETRIEB_OHNE_EINGABE_S for x in (e, l))
    return {'inBetrieb': an, 'eingabeVorS': e if isinstance(e, int) else None,
            'laufzeitS': l if isinstance(l, int) else None, 'fernseher': tv if tv in ('an', 'standby') else None}


def betrieb_sammeln(states):
    ziele = {n: DEVICES[n] for n in ('1', '2', '3', '4') if states.get(n) is True}
    if not ziele:
        return {}
    with ThreadPoolExecutor(max_workers=len(ziele)) as pool:
        return dict(zip(ziele, pool.map(betrieb_lesen, ziele.values())))


def wert(v):
    if v is None:
        return {'nullValue': None}
    if isinstance(v, bool):
        return {'booleanValue': v}
    if isinstance(v, int):
        return {'integerValue': str(v)}
    if isinstance(v, dict):
        return {'mapValue': {'fields': {k: wert(x) for k, x in v.items()}}}
    return {'stringValue': str(v)}


def publish_betrieb(betrieb):
    # Eigener Schreibvorgang: Sind die Firebase-Regeln noch alt, bleibt die An/Aus-Meldung trotzdem erhalten.
    from ecw_druckserver import auth_token, rest, fb
    token = auth_token()
    name = f'projects/{fb.PROJECT}/databases/(default)/documents/technik/stockTvStatus'
    rest('POST', ':commit', token, {'writes': [{
        'update': {'name': name, 'fields': {'betrieb': wert({n: betrieb.get(n) for n in ('1', '2', '3', '4')})}},
        'updateMask': {'fieldPaths': ['betrieb']},
        'updateTransforms': [{'fieldPath': 'updatedAt', 'setToServerValue': 'REQUEST_TIME'}]}]})


def publish(states):
    # Reuse the existing authenticated Firestore connection; do not alter the
    # printing or temperature service. Only patch the two status fields.
    from ecw_druckserver import auth_token, rest, fb
    token = auth_token()
    name = f'projects/{fb.PROJECT}/databases/(default)/documents/technik/stockTvStatus'
    fields = {key: {'booleanValue': value} if value is not None else {'nullValue': None}
              for key, value in states.items()}
    rest('POST', ':commit', token, {'writes': [{
        'update': {'name': name, 'fields': {'anzeigen': {'mapValue': {'fields': fields}}}},
        'updateMask': {'fieldPaths': ['anzeigen']},
        'updateTransforms': [{'fieldPath': 'updatedAt', 'setToServerValue': 'REQUEST_TIME'}]
    }]})


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    mode = ap.add_mutually_exclusive_group(required=True)
    mode.add_argument('--dry-run', action='store_true')
    mode.add_argument('--publish', action='store_true')
    args = ap.parse_args()
    states = collect()
    betrieb = betrieb_sammeln(states)
    for n, value in states.items():
        label = 'Whiteboard' if n == 'whiteboard' else f'StockTV {n}'
        zeile = f'{label} ({DEVICES[n]}): ' + ('EIN' if value is True else 'AUS' if value is False else 'UNBEKANNT')
        if n in betrieb:
            b = betrieb[n]
            zeile += (' · keine Betriebsmeldung (ecw_werbung_anzeige.py alt?)' if b is None else
                      f" · {'IN BETRIEB' if b['inBetrieb'] else 'nicht in Betrieb'}"
                      f" · letzte Taste {'–' if b['eingabeVorS'] is None else str(b['eingabeVorS'] // 60) + ' Min.'}"
                      f" · läuft {'–' if b['laufzeitS'] is None else str(b['laufzeitS'] // 60) + ' Min.'}"
                      f" · Fernseher {b['fernseher'] or 'unbekannt'}")
        print(zeile)
    if args.publish:
        publish(states)
        print('StockTV-Status in Firebase aktualisiert')
        try:
            publish_betrieb(betrieb)
        except Exception as exc:
            print('Betriebsmeldung nicht gespeichert (Firebase-Regeln veröffentlicht?):', exc, file=sys.stderr)
    else:
        print('Test: keine Firebase-Änderung')


if __name__ == '__main__':
    try:
        main()
    except Exception as exc:
        print('StockTV-Überwachung fehlgeschlagen:', exc, file=sys.stderr)
        raise SystemExit(1)
