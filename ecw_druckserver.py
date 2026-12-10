#!/usr/bin/env python3
"""EC Wegscheid Firestore PDF / CUPS bridge.

Safe default: --pdf-test ID only downloads and validates an existing PDF.
--once --dry-run checks waiting queue without writes or printing.
--once --print processes eligible jobs. Use only after validating Firebase rules and client.
"""
import argparse
import base64
import binascii
import json
import os
from pathlib import Path
import re
import subprocess
import sys
import tempfile
import time
import urllib.error
import urllib.parse
import urllib.request

sys.path.insert(0, '/home/administrator')
import ecw_temperatur_sender as fb

BASE = f'https://firestore.googleapis.com/v1/projects/{fb.PROJECT}/databases/(default)/documents'
PATH = Path.home() / '.local' / 'share' / 'ecw-druckserver'
MAX_PDF = 8 * 1024 * 1024
ID_PATTERN = re.compile(r'^[a-z0-9]{8,40}$')
JOB_PATTERN = re.compile(r'^[A-Za-z0-9]{20}$')


def auth_token():
    credentials_file = fb.CREDENTIALS
    if not credentials_file.is_file() or credentials_file.stat().st_mode & 0o077:
        raise RuntimeError('Firebase-Token-Datei fehlt oder hat unsichere Dateirechte')
    credentials = json.loads(credentials_file.read_text(encoding='utf-8'))
    if credentials.get('uid') != fb.EXPECTED_UID:
        raise RuntimeError('Firebase-UID stimmt nicht')
    refresh = fb.request_json('https://securetoken.googleapis.com/v1/token?key=' + fb.API_KEY,
                              {'grant_type': 'refresh_token', 'refresh_token': credentials['refresh_token']}, form=True)
    if refresh.get('user_id') != fb.EXPECTED_UID or not refresh.get('id_token'):
        raise RuntimeError('Firebase-Token ungültig')
    if refresh.get('refresh_token') and refresh['refresh_token'] != credentials['refresh_token']:
        fb.safe_save({'uid': fb.EXPECTED_UID, 'refresh_token': refresh['refresh_token']})
    return refresh['id_token']


def rest(method, path, token, payload=None):
    data = None if payload is None else json.dumps(payload).encode('utf-8')
    url = BASE + (path if path.startswith(':') else '/' + path)
    req = urllib.request.Request(url, data=data, method=method, headers={
        'Authorization': 'Bearer ' + token, 'Content-Type': 'application/json'})
    with urllib.request.urlopen(req, timeout=30) as response:
        return json.load(response)


def field(v):
    if 'stringValue' in v: return v['stringValue']
    if 'integerValue' in v: return int(v['integerValue'])
    if 'doubleValue' in v: return float(v['doubleValue'])
    if 'booleanValue' in v: return v['booleanValue']
    if 'arrayValue' in v: return [field(x) for x in v['arrayValue'].get('values', [])]
    if 'mapValue' in v: return {k: field(x) for k,x in v['mapValue'].get('fields', {}).items()}
    return None


def doc(path, token):
    return rest('GET', urllib.parse.quote(path, safe='/'), token)


def metadata(token):
    d = doc('appSettings/druckdokumente', token)
    return {k: field(v) for k,v in d.get('fields', {}).items()}


def get_pdf(token, pdf_id):
    if not ID_PATTERN.fullmatch(pdf_id): raise ValueError('Ungültige PDF-ID')
    files = metadata(token).get('files', [])
    f = next((item for item in files if item.get('id') == pdf_id), None)
    if f is None: raise ValueError('PDF nicht in freigegebener Dateiliste')
    parts, size = f.get('parts'), f.get('size')
    if type(parts) is not int or not 1 <= parts <= 50: raise ValueError('Ungültige Blockanzahl')
    if type(size) is not int or not 10 <= size <= MAX_PDF: raise ValueError('Ungültige PDF-Größe')
    data = []
    for i in range(parts):
        part = doc(f'appSettings/druckpdf_{pdf_id}_{i}', token)
        block = field(part.get('fields', {}).get('data', {}))
        if not isinstance(block, str) or len(block) > 360000:
            raise ValueError(f'PDF-Block {i} fehlt oder ist ungültig')
        data.append(block)
    try:
        pdf = base64.b64decode(''.join(data), validate=True)
    except (ValueError, binascii.Error) as e:
        raise ValueError('PDF-Base64 beschädigt') from e
    if len(pdf) != size or not pdf.startswith(b'%PDF-') or b'%%EOF' not in pdf[-2048:]:
        raise ValueError('PDF ungültig oder unvollständig')
    return pdf, f


def write_pdf(pdf, filename):
    target_dir = PATH / 'downloads'
    target_dir.mkdir(parents=True, exist_ok=True, mode=0o700)
    os.chmod(target_dir, 0o700)
    fd, name = tempfile.mkstemp(prefix='pdf-', suffix='.pdf', dir=target_dir)
    try:
        with os.fdopen(fd, 'wb') as out:
            out.write(pdf)
        os.chmod(name, 0o600)
        return name
    except Exception:
        os.unlink(name)
        raise


def query_waiting(token):
    # The existing Firestore list rule permits only a query limited to 10 with status==wartend.
    structured = {'structuredQuery': {
        'from': [{'collectionId': 'druckauftraege'}],
        'where': {'fieldFilter': {'field': {'fieldPath': 'status'}, 'op': 'EQUAL', 'value': {'stringValue': 'wartend'}}},
        'limit': 10}}
    r = rest('POST', ':runQuery', token, structured)
    # runQuery returns a JSON array (not a JSON object).
    return [x['document'] for x in r if 'document' in x]


def commit_status(token, d, status, detail):
    name = d['name']
    old = {k: field(v) for k,v in d.get('fields', {}).items()}
    if len(detail) > 250: detail = detail[:250]
    if status == 'in_bearbeitung':
        if old.get('status') != 'wartend': raise ValueError('Auftrag nicht wartend')
    elif status in ('an_cups', 'fehler', 'unklar'):
        if old.get('status') != 'in_bearbeitung': raise ValueError('Auftrag nicht in Bearbeitung')
    else: raise ValueError('Status nicht erlaubt')
    path = name.replace(f'projects/{fb.PROJECT}/databases/(default)/documents/', '', 1)
    updated = {'status': {'stringValue': status}, 'detail': {'stringValue': detail}}
    return rest('POST', ':commit', token, {'writes': [{
        'update': {'name': name, 'fields': updated},
        'updateMask': {'fieldPaths': ['status', 'detail']},
        'currentDocument': {'updateTime': d['updateTime']}
    }]})


# Der HP 178nw akzeptiert JPEG/URF, aber kein direktes PDF.
MAX_PAGES = 50
JPEG_DPI = 200


def render_pdf_pages(filename, directory):
    info = subprocess.run(
        ['pdfinfo', filename], check=True, capture_output=True, text=True,
        timeout=30, env={**os.environ, 'LC_ALL': 'C'})
    m = re.search(r'^Pages:\s+(\d+)\s*$', info.stdout, re.MULTILINE)
    if not m or not 1 <= int(m.group(1)) <= MAX_PAGES:
        raise ValueError(f'PDF muss 1 bis {MAX_PAGES} Seiten enthalten')
    count = int(m.group(1))
    prefix = str(Path(directory) / 'page')
    subprocess.run(
        ['pdftoppm', '-f', '1', '-l', str(count), '-r', str(JPEG_DPI),
         '-jpeg', '-jpegopt', 'quality=92', filename, prefix],
        check=True, capture_output=True, text=True, timeout=180)
    pages = sorted(Path(directory).glob('page-*.jpg'),
                   key=lambda path: int(path.stem.rsplit('-', 1)[1]))
    if len(pages) != count:
        raise RuntimeError('Nicht alle PDF-Seiten konnten gerendert werden')
    for page in pages:
        with page.open('rb') as image:
            if image.read(2) != b'\xff\xd8':
                raise RuntimeError(f'JPEG-Konvertierung ungültig: {page.name}')
    return pages


# ---- Status für „Mobilzugang › Technik“ (technik/druckStatus) ----
# Offene Aufträge kommen aus der Warteschlange, der Verlauf wird hier lokal mitgeschrieben
# (die Firestore-Regeln erlauben dem Druckserver nur wartende Aufträge aufzulisten).
STATUS_FILE = PATH / 'druckstatus.json'
STATUS_NEU_MELDEN = 240   # spätestens alle 4 Minuten melden (Anzeige gilt 10 Minuten als aktuell)


def status_laden():
    try:
        z = json.loads(STATUS_FILE.read_text(encoding='utf-8'))
        return z if isinstance(z, dict) else {}
    except (OSError, ValueError):
        return {}


def status_speichern(z):
    PATH.mkdir(parents=True, exist_ok=True, mode=0o700)
    tmp = STATUS_FILE.with_suffix('.tmp')
    tmp.write_text(json.dumps(z, ensure_ascii=False), encoding='utf-8')
    os.replace(tmp, STATUS_FILE)


def _fs(v):
    if isinstance(v, bool): return {'booleanValue': v}
    if isinstance(v, int): return {'integerValue': str(v)}
    if isinstance(v, list): return {'arrayValue': {'values': [_fs(x) for x in v]}}
    if isinstance(v, dict): return {'mapValue': {'fields': {k: _fs(x) for k, x in v.items()}}}
    return {'stringValue': str(v)}


def titel_zu(token, jobs):
    try:
        files = {f.get('id'): f.get('title') or f.get('name') for f in metadata(token).get('files', []) if isinstance(f, dict)}
    except Exception:
        files = {}
    aus = []
    for d in jobs:
        f = {k: field(v) for k, v in d.get('fields', {}).items()}
        aus.append({'titel': str(files.get(f.get('pdfId')) or 'Druckauftrag')[:80], 'status': 'wartend',
                    'zeit': d.get('createTime', '')})
    return aus


def druckstatus_melden(token, offene, zustand):
    inhalt = {'offeneAuftraege': offene[:20], 'letzteAuftraege': zustand.get('verlauf', [])[:20]}
    sig = json.dumps(inhalt, sort_keys=True, ensure_ascii=False)
    if sig == zustand.get('sig') and time.time() - float(zustand.get('gemeldet') or 0) < STATUS_NEU_MELDEN:
        return
    name = f'projects/{fb.PROJECT}/databases/(default)/documents/technik/druckStatus'
    rest('POST', ':commit', token, {'writes': [{
        'update': {'name': name, 'fields': {k: _fs(v) for k, v in inhalt.items()}},
        'updateTransforms': [{'fieldPath': 'updatedAt', 'setToServerValue': 'REQUEST_TIME'}]}]})
    zustand.update(sig=sig, gemeldet=time.time())


def process_one(token, d, printer):
    name = d['name'].rsplit('/',1)[-1]
    if not JOB_PATTERN.fullmatch(name): raise ValueError('Ungültige Auftrags-ID')
    f = {k: field(v) for k,v in d.get('fields', {}).items()}
    pdfid = f.get('pdfId')
    if not isinstance(pdfid, str) or not ID_PATTERN.fullmatch(pdfid):
        raise ValueError('Ungültige PDF-ID im Druckauftrag')
    pdf, metadata_obj = get_pdf(token, pdfid)
    print(f'PDF geprüft: {metadata_obj.get("title", pdfid)} ({len(pdf)} Bytes)')
    commit_status(token, d, 'in_bearbeitung', 'PDF validiert, Übergabe an CUPS wird vorbereitet')
    filename = None
    submitted = False
    try:
        filename = write_pdf(pdf, name)
        with tempfile.TemporaryDirectory(prefix='jpeg-', dir=Path(filename).parent) as folder:
            pages = render_pdf_pages(filename, folder)
            print(f'PDF in {len(pages)} JPEG-Seite(n) umgewandelt ({JPEG_DPI} dpi)')
            receipts = []
            for number, page in enumerate(pages, 1):
                # Eine Kopie pro Seite; nur JPEG, niemals die PDF direkt senden.
                cmd = ['lp'] + (['-d', printer] if printer else []) + [
                    '-n', '1', '-o', 'media=A4', '-o', 'fit-to-page',
                    '-t', f'ECW-{name}-{number}', str(page)]
                submitted = True
                result = subprocess.run(cmd, check=True, capture_output=True, text=True, timeout=45)
                receipts.append(result.stdout.strip())
                print('CUPS:', receipts[-1])
        current = doc('druckauftraege/' + name, token)
        commit_status(token, current, 'an_cups',
                      f'{len(receipts)} JPEG-Seite(n) an CUPS übergeben: ' + '; '.join(receipts))
    except Exception as exc:
        print('Druck/Status-Problem:', str(exc))
        # Best-effort only; never requeue automatically. Unknown state is deliberately manual.
        try:
            # Need fresh Firestore update time for precondition.
            current = doc('druckauftraege/' + name, token)
            if field(current.get('fields', {}).get('status', {})) == 'in_bearbeitung':
                commit_status(token, current, 'unklar' if submitted else 'fehler',
                              'Manuelle Prüfung nötig; kein automatischer Wiederholungsdruck' if submitted
                              else ('PDF-Konvertierung fehlgeschlagen: ' + str(exc))[:250])
        except Exception as e:
            print('WARNUNG: Statusmeldung nicht möglich:', e)
        raise
    finally:
        if filename and os.path.isfile(filename): os.unlink(filename)


def main():
    p = argparse.ArgumentParser(description=__doc__)
    sel = p.add_mutually_exclusive_group(required=True)
    sel.add_argument('--pdf-test', metavar='PDF_ID')
    sel.add_argument('--once', action='store_true')
    p.add_argument('--dry-run', action='store_true', help='Nur Aufträge anzeigen, keine Änderungen')
    p.add_argument('--print', dest='printing', action='store_true', help='Aufträge tatsächlich drucken')
    p.add_argument('--printer', default='', help='CUPS-Druckername; leer = Standarddrucker')
    args = p.parse_args()
    if args.once and args.printing == args.dry_run: p.error('Für --once genau --dry-run oder --print setzen')
    if args.pdf_test and (args.printing or args.dry_run): p.error('--pdf-test ohne Druckoptionen verwenden')
    token = auth_token()
    if args.pdf_test:
        pdf, info = get_pdf(token, args.pdf_test)
        name = write_pdf(pdf, info.get('title', ''))
        print('ERFOLG: PDF vollständig aus Firebase geladen und geprüft')
        print('Datei:', name)
        print('Titel:', info.get('title', '(ohne Titel)'))
        print('Größe:', len(pdf), 'Bytes')
        print('Es wurde nicht gedruckt und kein Firebase-Auftrag geändert.')
        return
    jobs = query_waiting(token)
    print('Wartende Druckaufträge:', len(jobs))
    if args.dry_run:
        for d in jobs: print('Auftrag:', d['name'].rsplit('/',1)[-1])
        print('DRY RUN: Kein Druck und keine Änderung.')
        return
    zustand = status_laden()
    offene = titel_zu(token, jobs)
    for d, info in zip(jobs, offene):
        try:
            process_one(token, d, args.printer)
            ergebnis = 'an Drucker übergeben'
        except Exception as e:
            print('AUFTRAGSFEHLER:', e)
            ergebnis = 'Fehler'
        eintrag = {'titel': info['titel'], 'status': ergebnis, 'zeit': time.strftime('%Y-%m-%dT%H:%M:%SZ', time.gmtime())}
        zustand['verlauf'] = [eintrag] + list(zustand.get('verlauf', []))[:19]
    try:
        verbleibend = titel_zu(token, query_waiting(token)) if jobs else []
        druckstatus_melden(token, verbleibend, zustand)
    except Exception as e:
        print('Druckstatus nicht gemeldet:', e)
    status_speichern(zustand)


if __name__ == '__main__':
    try: main()
    except urllib.error.HTTPError as e:
        print('FIREBASE-FEHLER HTTP',e.code)
        try: print(json.load(e).get('error',{}).get('message', ''))
        except Exception: pass
        raise SystemExit(1)
    except (ValueError, RuntimeError, OSError, urllib.error.URLError) as e:
        print('FEHLER:', e)
        raise SystemExit(1)
