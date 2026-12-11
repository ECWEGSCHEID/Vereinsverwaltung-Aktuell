#!/usr/bin/env python3
"""EC Wegscheid – Dateien aus der Vereinsverwaltung in OneDrive speichern (ECWDRUCKSERVER).

Whiteboard und Handys können nicht direkt in OneDrive speichern. Sie legen deshalb einen Auftrag in
Firebase an (onedriveAuftraege/<id>: name, ordner, inhalt, status='offen'). Dieses Programm holt offene
Aufträge ab, speichert sie mit rclone unter  <REMOTE>:<HAUPTORDNER>/<ordner>/<name>  und meldet
'gespeichert' bzw. 'fehler' zurück. Der Dateiinhalt wird danach aus Firebase entfernt.
Zusätzlich meldet es technik/onedriveStatus (bereit = OneDrive erreichbar).

Voraussetzung (einmalig, siehe ANLEITUNG_ONEDRIVE_HALLENSERVER.txt):
  sudo apt install rclone      →   rclone config  (Remote „onedrive“, Typ OneDrive, Anmeldung mit dem Vereinskonto)
Firebase-Zugang wie ecw_druckserver.py (gleiche Token-Datei, gleiche UID).

Aufruf:
  python3 ecw_onedrive_sync.py --test       # rclone + Firebase prüfen, offene Aufträge nur anzeigen
  python3 ecw_onedrive_sync.py --once       # einmal abarbeiten (für den Timer)
"""
import argparse
import os
import re
import subprocess
import sys
import tempfile

from ecw_druckserver import auth_token, rest, field, fb

REMOTE = 'onedrive'                 # Name des rclone-Remotes
HAUPTORDNER = 'ECWegscheid'         # Hauptordner in OneDrive
ORDNER = {'02.Auslosungen', 'StockTV'}
ID = re.compile(r'^[A-Za-z0-9]{20}$')
PREFIX = f'projects/{fb.PROJECT}/databases/(default)/documents/'


def sauber(name):
    n = re.sub(r'["*:<>?\\|/#%\x00-\x1f]', '_', str(name or '')).strip().rstrip('. ')
    return re.sub(r'\s+', ' ', n)[:150] or 'Datei'


def rclone(*args, timeout=120):
    return subprocess.run(['rclone', *args], capture_output=True, text=True, timeout=timeout)


def onedrive_bereit():
    try:
        r = rclone('lsd', f'{REMOTE}:', '--max-depth', '1', timeout=40)
        return r.returncode == 0
    except (OSError, subprocess.TimeoutExpired):
        return False


def status_melden(token, bereit):
    rest('POST', ':commit', token, {'writes': [{
        'update': {'name': PREFIX + 'technik/onedriveStatus',
                   'fields': {'bereit': {'booleanValue': bereit}, 'ziel': {'stringValue': f'{HAUPTORDNER}'}}},
        'updateMask': {'fieldPaths': ['bereit', 'ziel']},
        'updateTransforms': [{'fieldPath': 'updatedAt', 'setToServerValue': 'REQUEST_TIME'}]
    }]})


def offene(token):
    q = {'structuredQuery': {
        'from': [{'collectionId': 'onedriveAuftraege'}],
        'where': {'fieldFilter': {'field': {'fieldPath': 'status'}, 'op': 'EQUAL', 'value': {'stringValue': 'offen'}}},
        'limit': 10}}
    return [x['document'] for x in rest('POST', ':runQuery', token, q) if 'document' in x]


def abschliessen(token, d, status, detail):
    rest('POST', ':commit', token, {'writes': [{
        'update': {'name': d['name'], 'fields': {
            'status': {'stringValue': status}, 'detail': {'stringValue': detail[:250]}, 'inhalt': {'stringValue': ''}}},
        'updateMask': {'fieldPaths': ['status', 'detail', 'inhalt']},
        'updateTransforms': [{'fieldPath': 'erledigt', 'setToServerValue': 'REQUEST_TIME'}],
        'currentDocument': {'updateTime': d['updateTime']}
    }]})


def verarbeiten(token, d):
    jid = d['name'].rsplit('/', 1)[-1]
    f = {k: field(v) for k, v in d.get('fields', {}).items()}
    if not ID.match(jid) or f.get('ordner') not in ORDNER or not isinstance(f.get('inhalt'), str) or not f['inhalt']:
        abschliessen(token, d, 'fehler', 'Ungültiger Auftrag')
        return
    ziel = f'{HAUPTORDNER}/{f["ordner"]}/{sauber(f.get("name"))}'
    with tempfile.NamedTemporaryFile('w', encoding='utf-8', suffix='.tmp', delete=False) as tmp:
        tmp.write(f['inhalt'])
        pfad = tmp.name
    try:
        r = rclone('copyto', pfad, f'{REMOTE}:{ziel}')
        if r.returncode == 0:
            abschliessen(token, d, 'gespeichert', ziel)
            print('gespeichert:', ziel)
        else:
            fehler = (r.stderr or r.stdout or 'rclone-Fehler').strip().splitlines()[-1]
            abschliessen(token, d, 'fehler', 'OneDrive: ' + fehler)
            print('Fehler:', ziel, fehler, file=sys.stderr)
    finally:
        os.unlink(pfad)


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    m = ap.add_mutually_exclusive_group(required=True)
    m.add_argument('--test', action='store_true')
    m.add_argument('--once', action='store_true')
    a = ap.parse_args()
    bereit = onedrive_bereit()
    print('OneDrive (rclone):', 'erreichbar' if bereit else 'NICHT erreichbar – rclone config prüfen')
    token = auth_token()
    jobs = offene(token)
    print('Offene Aufträge:', len(jobs))
    if a.test:
        for d in jobs:
            f = {k: field(v) for k, v in d.get('fields', {}).items()}
            print(' -', f.get('ordner'), '/', f.get('name'), f'({len(f.get("inhalt") or "")} Zeichen)')
        print('Test: nichts gespeichert, kein Status gemeldet')
        return
    status_melden(token, bereit)
    if not bereit:
        return                       # Aufträge bleiben offen und werden beim nächsten Lauf gespeichert
    for d in jobs:
        try:
            verarbeiten(token, d)
        except Exception as exc:     # ein Auftrag darf die anderen nicht blockieren
            print('Auftrag fehlgeschlagen:', exc, file=sys.stderr)


if __name__ == '__main__':
    try:
        main()
    except Exception as exc:
        print('OneDrive-Übertragung fehlgeschlagen:', exc, file=sys.stderr)
        raise SystemExit(1)
