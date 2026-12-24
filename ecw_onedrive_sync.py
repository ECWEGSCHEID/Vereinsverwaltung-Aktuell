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

WhatsApp-Eingang (V3.1.282): Bilder, die Mitglieder ans Vereinshandy schicken, legt die OneDrive-App des Handys
in WHATSAPP_ORDNER ab. Neue Bilder (höchstens 14 Tage alt) kopiert dieses Programm alle 2 Minuten nach Firebase
(whatsappEingang/<id> + blocks/<n>), wo Administratoren sie unter „Ergebnisse eingeben“ übernehmen.
In OneDrive wird dabei nichts verändert oder gelöscht.

Voraussetzung (einmalig, siehe ANLEITUNG_ONEDRIVE_HALLENSERVER.txt):
  sudo apt install rclone      →   rclone config  (Remote „onedrive“, Typ OneDrive, Anmeldung mit dem Vereinskonto)
Firebase-Zugang wie ecw_druckserver.py (gleiche Token-Datei, gleiche UID).

Aufruf:
  python3 ecw_onedrive_sync.py --test       # rclone + Firebase prüfen, offene Aufträge nur anzeigen
  python3 ecw_onedrive_sync.py --once       # einmal abarbeiten (für den Timer)
"""
import argparse
import base64
import hashlib
import json
import os
import re
import subprocess
import sys
import socket
import tempfile
import time
import urllib.error
import urllib.parse
import urllib.request
from datetime import datetime

from ecw_druckserver import auth_token, rest, field, fb

REMOTE = 'onedrive'                 # Name des rclone-Remotes
HAUPTORDNER = 'EC Wegscheid'        # Hauptordner in OneDrive (bestehender Vereinsordner)
# Erlaubte Hauptordner unter HAUPTORDNER (gleiche Liste in js/ecw-onedrive-server.js und den Firebase-Regeln)
ORDNER = {'02.Auslosungen', 'StockTV', 'Montags Solo', 'Turniere', 'Ergebnisse', 'Rechnungen', 'Spendenbestaetigungen', 'Belege'}
WERBE_ORDNER = 'EC Wegscheid/Diverses/Sponsoren'   # einziger Ordner, den die Werbe-Steuerung sieht (ab OneDrive-Stamm)
WHATSAPP_ORDNER = ('Bilder/WhatsApp Business Images', 'Pictures/WhatsApp Business Images')  # ab OneDrive-Stamm, erster Treffer gilt
WHATSAPP_ZUSTAND = os.path.expanduser('~/.ecw_whatsapp_zustand.json')
WHATSAPP_ALLE_S = 120
WHATSAPP_MAX_TAGE = 14
WHATSAPP_MAX_BYTES = 5 * 1024 * 1024
WHATSAPP_JE_LAUF = 5
WHATSAPP_BLOCK = 900000             # Base64-Zeichen je Firebase-Dokument
BILD = {'.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp'}
VIDEO = re.compile(r'\.(mp4|m4v|webm|mov)$', re.I)
# V3.1.251: Werbevideos im Hallennetz bereitstellen (OneDrive-Freigabelinks lassen sich bei privaten Konten
# nicht mehr direkt abspielen). Der Pi kopiert das Video in den Ordner des lokalen Webservers (ecw-web.service,
# Port 8090); die StockTV-Raspberrys laden die Werbeseite und die Videos von hier.
WEB_DIR = '/home/administrator/ecw-web'
VIDEO_DIR = os.path.join(WEB_DIR, 'werbung')
# Feste IPv4-Adresse des Druckservers (in der Fritzbox fest vergeben). Die StockTVs lösen „.local“ nicht auf,
# und „ecwdruckserver“ nur über IPv6 – der Webserver auf Port 8090 hört aber nur auf IPv4.
LOKAL_HOST = '192.168.178.125'
LOKAL_URL = f'http://{LOKAL_HOST}:8090/werbung/'
SEITE_QUELLE = 'https://raw.githubusercontent.com/ECWEGSCHEID/Vereinsverwaltung-Aktuell/main/ecw-werbung-anzeige.html'
SEITE_BASIS = 'https://ecwegscheid.github.io/Vereinsverwaltung-Aktuell/'
SEITE_ALLE_S = 600      # Werbeseite höchstens alle 10 Minuten von GitHub aktualisieren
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


def lokaler_name(pfad):
    """Eindeutiger, sicherer Dateiname für das lokale Video (Unterordner im Namen, damit nichts kollidiert)."""
    rel = pfad[len(WERBE_ORDNER):].strip('/') if pfad.startswith(WERBE_ORDNER) else pfad
    name = re.sub(r'[^A-Za-z0-9._-]+', '_', rel.replace('/', '__')).strip('._')
    return name[:150] or 'video.mp4'


def link(rel):
    """Video aus dem Werbe-Ordner auf den Pi kopieren und die Adresse im Hallennetz zurückgeben."""
    pfad = werbe_pfad(rel)
    if not VIDEO.search(pfad):
        raise ValueError('Nur Videos (MP4, WebM, MOV) können übernommen werden')
    os.makedirs(VIDEO_DIR, exist_ok=True)
    name = lokaler_name(pfad)
    ziel = os.path.join(VIDEO_DIR, name)
    r = rclone('copyto', f'{REMOTE}:{pfad}', ziel, timeout=600)
    if r.returncode != 0 or not os.path.isfile(ziel) or os.path.getsize(ziel) == 0:
        raise RuntimeError('Video konnte nicht vom OneDrive geladen werden: ' + (r.stderr or '').strip()[-200:])
    os.chmod(ziel, 0o644)
    return {'link': '', 'src': LOKAL_URL + urllib.parse.quote(name), 'lokal': True}


def werbeseite_aktualisieren():
    """Werbeseite für die StockTV-Raspberrys lokal bereitstellen (http, damit die lokalen Videos laufen).
    Bilder, Skripte usw. kommen über <base> weiterhin von GitHub."""
    ziel = os.path.join(WEB_DIR, 'ecw-werbung-anzeige.html')
    try:
        if os.path.isfile(ziel) and time.time() - os.path.getmtime(ziel) < SEITE_ALLE_S:
            return
        with urllib.request.urlopen(SEITE_QUELLE + '?t=' + str(int(time.time())), timeout=20) as r:
            html = r.read().decode('utf-8')
        if '<head>' not in html or 'firebase' not in html:
            raise ValueError('unerwarteter Inhalt')
        html = html.replace('<head>', f'<head>\n<base href="{SEITE_BASIS}">', 1)
        os.makedirs(WEB_DIR, exist_ok=True)
        tmp = ziel + '.neu'
        with open(tmp, 'w', encoding='utf-8') as f:
            f.write(html)
        os.chmod(tmp, 0o644)
        os.replace(tmp, ziel)
    except Exception as exc:
        print('Werbeseite nicht aktualisiert:', exc, file=sys.stderr)
        if os.path.isfile(ziel):
            os.utime(ziel)   # nicht bei jedem Lauf erneut versuchen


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


# ---------- WhatsApp-Eingang ----------
def whatsapp_liste():
    for ordner in WHATSAPP_ORDNER:
        r = rclone('lsjson', f'{REMOTE}:{ordner}', '--files-only', '--max-depth', '1', timeout=60)
        if r.returncode == 0:
            return ordner, json.loads(r.stdout or '[]')
        if 'not found' not in (r.stderr or '').lower():
            raise RuntimeError((r.stderr or 'rclone-Fehler').strip()[-200:])
    raise RuntimeError(f'Ordner „{WHATSAPP_ORDNER[0]}“ nicht gefunden')


def whatsapp_id(x):
    return 'wa' + hashlib.sha256(f"{x['Name']}|{x.get('Size')}".encode('utf-8')).hexdigest()[:18]


def whatsapp_neue(eintraege, erledigt, jetzt):
    neu = []
    for x in eintraege:
        endung = os.path.splitext(x.get('Name', ''))[1].lower()
        zeit = datetime.fromisoformat(re.sub(r'\.\d+', '', x['ModTime']).replace('Z', '+00:00')).timestamp()
        if endung in BILD and 0 < int(x.get('Size') or 0) <= WHATSAPP_MAX_BYTES \
                and jetzt - zeit <= WHATSAPP_MAX_TAGE * 86400 and whatsapp_id(x) not in erledigt:
            neu.append((zeit, x))
    return sorted(neu, key=lambda e: e[0])


def whatsapp_hochladen(token, ordner, zeit, x):
    wid = whatsapp_id(x)
    with tempfile.TemporaryDirectory() as tmp:
        ziel = os.path.join(tmp, 'bild')
        r = rclone('copyto', f"{REMOTE}:{ordner}/{x['Name']}", ziel, timeout=180)
        if r.returncode != 0:
            raise RuntimeError((r.stderr or 'rclone-Fehler').strip()[-200:])
        with open(ziel, 'rb') as f:
            inhalt = base64.b64encode(f.read()).decode('ascii')
    teile = [inhalt[i:i + WHATSAPP_BLOCK] for i in range(0, len(inhalt), WHATSAPP_BLOCK)]
    basis = PREFIX + 'whatsappEingang/' + wid
    felder = {'name': {'stringValue': x['Name'][:150]},
              'mime': {'stringValue': BILD[os.path.splitext(x['Name'])[1].lower()]},
              'groesse': {'integerValue': str(int(x['Size']))}, 'teile': {'integerValue': str(len(teile))},
              'aufgenommen': {'stringValue': time.strftime('%Y-%m-%dT%H:%M:%S', time.localtime(zeit))}}
    # alles in einem Schritt: nie ein Bild mit fehlenden Teilen
    writes = [{'update': {'name': f'{basis}/blocks/{i}', 'fields': {'data': {'stringValue': t}}},
               'currentDocument': {'exists': False}} for i, t in enumerate(teile)]
    writes.append({'update': {'name': basis, 'fields': felder}, 'currentDocument': {'exists': False},
                   'updateTransforms': [{'fieldPath': 'eingang', 'setToServerValue': 'REQUEST_TIME'}]})
    try:
        rest('POST', ':commit', token, {'writes': writes})
    except urllib.error.HTTPError as exc:
        if exc.code != 409:              # 409: schon vorhanden
            raise


def whatsapp_eingang(token, jetzt=None):
    jetzt = jetzt or time.time()
    try:
        with open(WHATSAPP_ZUSTAND, encoding='utf-8') as f:
            z = json.load(f)
    except (OSError, ValueError):
        z = {}
    if jetzt - z.get('lauf', 0) < WHATSAPP_ALLE_S:
        return
    erledigt = z.setdefault('erledigt', {})
    z['lauf'] = jetzt

    def sichern():
        with open(WHATSAPP_ZUSTAND + '.tmp', 'w', encoding='utf-8') as f:
            json.dump(z, f)
        os.replace(WHATSAPP_ZUSTAND + '.tmp', WHATSAPP_ZUSTAND)

    sichern()                            # auch bei Fehlern erst in 2 Minuten erneut
    ordner, eintraege = whatsapp_liste()
    for zeit, x in whatsapp_neue(eintraege, erledigt, jetzt)[:WHATSAPP_JE_LAUF]:
        whatsapp_hochladen(token, ordner, zeit, x)
        erledigt[whatsapp_id(x)] = zeit
        sichern()
        print('WhatsApp-Eingang:', x['Name'])
    grenze = jetzt - (WHATSAPP_MAX_TAGE + 7) * 86400
    z['erledigt'] = {k: v for k, v in erledigt.items() if v >= grenze}
    sichern()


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
        try:
            o, e = whatsapp_liste()
            print(f'WhatsApp-Ordner „{o}“:', len(whatsapp_neue(e, {}, time.time())), 'Bilder aus den letzten', WHATSAPP_MAX_TAGE, 'Tagen')
        except Exception as exc:
            print('WhatsApp-Ordner nicht lesbar:', exc)
        print('Lokale Werbe-Adresse:', LOKAL_URL, '| Videos auf dem Pi:',
              len(os.listdir(VIDEO_DIR)) if os.path.isdir(VIDEO_DIR) else 0)
        print('Test: nichts gespeichert, kein Status gemeldet')
        return
    status_melden(token, bereit)
    werbeseite_aktualisieren()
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
            print('Anfrage beantwortet:', d['name'].rsplit('/', 1)[-1])
        except Exception as exc:
            print('Anfrage fehlgeschlagen:', exc, file=sys.stderr)
    try:
        whatsapp_eingang(token)
    except Exception as exc:         # darf die übrigen Aufgaben nie stören
        print('WhatsApp-Eingang fehlgeschlagen:', exc, file=sys.stderr)


if __name__ == '__main__':
    try:
        main()
    except Exception as exc:
        print('OneDrive-Übertragung fehlgeschlagen:', exc, file=sys.stderr)
        raise SystemExit(1)
