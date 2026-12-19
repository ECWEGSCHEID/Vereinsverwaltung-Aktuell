#!/usr/bin/env python3
"""EC Wegscheid – Dateien aus der Vereinsverwaltung in OneDrive speichern (ECWDRUCKSERVER).

Whiteboard und Handys können nicht direkt in OneDrive speichern. Sie legen deshalb einen Auftrag in
Firebase an (onedriveAuftraege/<id>: name, ordner, inhalt, status='offen'). Dieses Programm holt offene
Aufträge ab, speichert sie mit rclone unter  <REMOTE>:<HAUPTORDNER>/<ordner>/<name>  und meldet
'gespeichert' bzw. 'fehler' zurück. Der Dateiinhalt wird danach aus Firebase entfernt.
Zusätzlich meldet es technik/onedriveStatus (bereit = OneDrive erreichbar).

Werbung (V3.1.221): onedriveAnfragen/<id> mit art='liste' (Inhalt eines Unterordners des Werbe-Ordners)
oder art='link' (Freigabe-Link „Jeder mit dem Link“ für ein Video + abspielbare Adresse). Sichtbar ist
ausschließlich WERBE_ORDNER und seine Unterordner – sonst nichts aus OneDrive.

Voraussetzung (einmalig, siehe ANLEITUNG_ONEDRIVE_HALLENSERVER.txt):
  sudo apt install rclone      →   rclone config  (Remote „onedrive“, Typ OneDrive, Anmeldung mit dem Vereinskonto)
Firebase-Zugang wie ecw_druckserver.py (gleiche Token-Datei, gleiche UID).

Aufruf:
  python3 ecw_onedrive_sync.py --test       # rclone + Firebase prüfen, offene Aufträge nur anzeigen
  python3 ecw_onedrive_sync.py --once       # einmal abarbeiten (für den Timer)
"""
import argparse
import base64
import json
import os
import re
import subprocess
import sys
import tempfile
import urllib.request

from ecw_druckserver import auth_token, rest, field, fb

REMOTE = 'onedrive'                 # Name des rclone-Remotes
HAUPTORDNER = 'EC Wegscheid'        # Hauptordner in OneDrive (bestehender Vereinsordner)
# Erlaubte Hauptordner unter HAUPTORDNER (gleiche Liste in js/ecw-onedrive-server.js und den Firebase-Regeln)
ORDNER = {'02.Auslosungen', 'StockTV', 'Montags Solo', 'Turniere', 'Ergebnisse', 'Rechnungen', 'Spendenbestaetigungen', 'Belege'}
WERBE_ORDNER = 'Infotafel Testordner/Whiteboard'   # einziger Ordner, den die Werbe-Steuerung sieht (ab OneDrive-Stamm)
VIDEO = re.compile(r'\.(mp4|m4v|webm|mov)$', re.I)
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


def werbe_pfad(rel):
    teile = [t for t in str(rel or '').split('/') if t not in ('', '.', '..')]
    if any(re.search(r'[\\:*?"<>|\x00-\x1f]', t) for t in teile):
        raise ValueError('Ungültiger Pfad')
    return '/'.join([WERBE_ORDNER, *teile])


def liste(rel):
    r = rclone('lsjson', f'{REMOTE}:{werbe_pfad(rel)}', '--max-depth', '1', timeout=60)
    if r.returncode != 0:
        raise RuntimeError('Ordner nicht gefunden' if 'not found' in (r.stderr or '').lower() else 'OneDrive: ' + (r.stderr or '').strip()[-200:])
    eintraege = []
    for x in json.loads(r.stdout or '[]'):
        if x.get('IsDir'):
            eintraege.append({'name': x['Name'], 'ordner': True, 'groesse': 0})
        elif VIDEO.search(x.get('Name', '')):
            eintraege.append({'name': x['Name'], 'ordner': False, 'groesse': int(x.get('Size') or 0)})
    eintraege.sort(key=lambda e: (not e['ordner'], e['name'].lower()))
    return {'pfad': '/'.join(werbe_pfad(rel).split('/')[len(WERBE_ORDNER.split('/')):]), 'eintraege': eintraege[:300]}


def abspielbar(url):
    req = urllib.request.Request(url, headers={'Range': 'bytes=0-2047', 'User-Agent': 'Mozilla/5.0 ECW-Werbung'})
    try:
        with urllib.request.urlopen(req, timeout=30) as r:
            typ = r.headers.get('Content-Type', '')
            return r.status in (200, 206) and (typ.startswith('video/') or typ.startswith('application/octet-stream'))
    except Exception:
        return False


def link(rel):
    pfad = werbe_pfad(rel)
    if not VIDEO.search(pfad):
        raise ValueError('Nur Videos (MP4, WebM, MOV) können verlinkt werden')
    r = rclone('link', f'{REMOTE}:{pfad}', timeout=60)
    teilen = (r.stdout or '').strip().splitlines()[-1] if r.returncode == 0 and r.stdout.strip() else ''
    if not teilen.startswith('https://'):
        raise RuntimeError('OneDrive hat keinen Freigabe-Link erstellt: ' + (r.stderr or '').strip()[-200:])
    kandidaten = ['https://api.onedrive.com/v1.0/shares/u!'
                  + base64.urlsafe_b64encode(teilen.encode()).decode().rstrip('=') + '/root/content',
                  teilen + ('&' if '?' in teilen else '?') + 'download=1']
    for k in kandidaten:
        if abspielbar(k):
            return {'link': teilen, 'src': k}
    raise RuntimeError('OneDrive gibt das Video über den Link nicht direkt zum Abspielen frei')


def anfragen(token):
    q = {'structuredQuery': {
        'from': [{'collectionId': 'onedriveAnfragen'}],
        'where': {'fieldFilter': {'field': {'fieldPath': 'status'}, 'op': 'EQUAL', 'value': {'stringValue': 'offen'}}},
        'limit': 10}}
    return [x['document'] for x in rest('POST', ':runQuery', token, q) if 'document' in x]


def anfrage_beantworten(token, d):
    f = {k: field(v) for k, v in d.get('fields', {}).items()}
    try:
        erg = liste(f.get('pfad')) if f.get('art') == 'liste' else link(f.get('pfad')) if f.get('art') == 'link' else None
        if erg is None:
            raise ValueError('Unbekannte Anfrage')
        status, detail, ergebnis = 'erledigt', '', json.dumps(erg, ensure_ascii=False)
    except Exception as exc:
        status, detail, ergebnis = 'fehler', str(exc)[:250], ''
    rest('POST', ':commit', token, {'writes': [{
        'update': {'name': d['name'], 'fields': {'status': {'stringValue': status},
                                                 'detail': {'stringValue': detail},
                                                 'ergebnis': {'stringValue': ergebnis}}},
        'updateMask': {'fieldPaths': ['status', 'detail', 'ergebnis']},
        'updateTransforms': [{'fieldPath': 'erledigt', 'setToServerValue': 'REQUEST_TIME'}],
        'currentDocument': {'updateTime': d['updateTime']}
    }]})


def ordner_pruefen(o):
    roh = [t.strip() for t in str(o or '').split('/') if t.strip()]
    if any(t in ('.', '..') for t in roh):
        raise ValueError('Ordner nicht erlaubt')
    teile = [sauber(t) for t in roh]
    if not teile or teile[0] not in ORDNER or len(teile) > 5 or any(len(t) > 80 for t in teile):
        raise ValueError('Ordner nicht erlaubt')
    return '/'.join(teile)


def verarbeiten(token, d):
    jid = d['name'].rsplit('/', 1)[-1]
    f = {k: field(v) for k, v in d.get('fields', {}).items()}
    try:
        ordner = ordner_pruefen(f.get('ordner'))
        if not ID.match(jid) or not isinstance(f.get('inhalt'), str) or not f['inhalt']:
            raise ValueError('Ungültiger Auftrag')
        daten = base64.b64decode(f['inhalt'], validate=True) if f.get('kodierung') == 'base64' else f['inhalt'].encode('utf-8')
    except Exception as exc:
        abschliessen(token, d, 'fehler', str(exc) or 'Ungültiger Auftrag')
        return
    ziel = f'{HAUPTORDNER}/{ordner}/{sauber(f.get("name"))}'
    with tempfile.NamedTemporaryFile('wb', suffix='.tmp', delete=False) as tmp:
        tmp.write(daten)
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
        try:
            l = liste('')
            print(f'Werbe-Ordner „{WERBE_ORDNER}“:', len(l['eintraege']), 'Einträge')
        except Exception as exc:
            print(f'Werbe-Ordner „{WERBE_ORDNER}“ nicht lesbar:', exc)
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
    for d in anfragen(token):
        try:
            anfrage_beantworten(token, d)
        except Exception as exc:
            print('Anfrage fehlgeschlagen:', exc, file=sys.stderr)


if __name__ == '__main__':
    try:
        main()
    except Exception as exc:
        print('OneDrive-Übertragung fehlgeschlagen:', exc, file=sys.stderr)
        raise SystemExit(1)
