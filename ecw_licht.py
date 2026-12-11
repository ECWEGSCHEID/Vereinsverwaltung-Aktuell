#!/usr/bin/env python3
"""EC Wegscheid · Licht Halle (Casambi über Bluetooth) – ENTWURF, beim Einrichten testen.

Läuft dauerhaft auf dem Raspberry Pi in der Halle (Dienst ecw-licht.service):
  * verbindet sich per Bluetooth mit dem Casambi-Netzwerk (Bibliothek casambi-bt)
  * schreibt technik/lichtStatus (jede Minute und nach jeder Änderung)
  * verarbeitet lichtBefehle aus ecw-lichtsteuerung.html (pruefen, schalten, effekt, effekt_stopp)
  * erkennt Bedienung am Wandschalter (Zustand ändert sich ohne eigenen Befehl) → modus "wandschalter"

Aufruf:
  python3 ecw_licht.py --scan        Casambi-Netzwerke in Reichweite anzeigen
  python3 ecw_licht.py --list        verbinden und alle Leuchten mit Zustand anzeigen (ändert nichts)
  python3 ecw_licht.py --status      Nur Bahnlichtstatus an Firebase senden (fortlaufend)
  python3 ecw_licht.py --schalt-test  Admin-Ein/Aus für Bahn 1–4 und Lichtstatus
  python3 ecw_licht.py --whiteboard  PIN-Steuerung und Admin-Bahnschaltung
  python3 ecw_licht.py --run         Dienstbetrieb (Firebase lesen/schreiben, Leuchten schalten)

Zugangsdaten NIE ins Repository. Datei ~/.ecw-licht.json (chmod 600):
  {"casambi_adresse": "AA:BB:CC:DD:EE:FF",      # aus --scan
   "casambi_passwort": "…",                      # Netzwerk-Passwort aus der Casambi-App
   "code_hash": "<sha256 von 'ecw-licht|<6-stelliger Code>'>"}
Code-Hash erzeugen:  python3 -c "import hashlib,getpass;print(hashlib.sha256(('ecw-licht|'+getpass.getpass('Code: ')).encode()).hexdigest())"
Firebase-Anmeldung: wie ECWDRUCKSERVER (ecw_druckserver.py + ecw_temperatur_sender.py im selben Ordner).
"""
import argparse
import asyncio
import json
import hmac
import re
import sys
import time
from datetime import datetime, timezone
from pathlib import Path

KONFIG = Path.home() / '.ecw-licht.json'
BAHNEN, LEUCHTEN = 4, 4
NAMEN = [f'Bahn {b} Leuchte {l}' for b in range(1, BAHNEN + 1) for l in range(1, LEUCHTEN + 1)]
STATUS_ALLE = 60          # s – Status spätestens jede Minute
BEFEHLE_ALLE = 2          # s – Befehle abholen
BEFEHL_MAX_ALTER = 120    # s – ältere Befehle verwerfen
MIN_SCHRITT = 0.5         # s – schneller nicht über Bluetooth
FEHLVERSUCHE, SPERRE = 5, 15 * 60
EFFEKTE = ('einlauf', 'siegerehrung', 'spotlight', 'welle', 'atmen', 'wechsel', 'feierabend')


def konfig(*, schalten=True):
    if not KONFIG.is_file() or KONFIG.stat().st_mode & 0o077:
        sys.exit(f'{KONFIG} fehlt oder ist nicht geschützt (chmod 600)')
    k = json.loads(KONFIG.read_text(encoding='utf-8'))
    felder = ['casambi_adresse', 'casambi_passwort']
    if schalten:
        felder.append('code_hash')
    for f in felder:
        if not k.get(f):
            sys.exit(f'{KONFIG}: Feld {f} fehlt')
    return k


# ---------------- Effekte (gleiche Abläufe wie EFFEKTE in ecw-lichtsteuerung.html) ----------------
def _b(n): return int(n.split()[1])
def _l(n): return int(n.split()[3])
def _mitte(w, t): return int(round((w['tief'] + (w['hoch'] - w['tief']) * t) / 5) * 5)
def _bild(keys, f): return {k: f(k) for k in keys}


# Richtung wie in ecw-lichtsteuerung.html: Leuchte 1 vorne, 4 hinten; Bahn 1 links, Bahn 4 rechts.
RICHTUNGEN = {'einlauf': ('aussen-innen', 'links-rechts', 'rechts-links', 'vorne-hinten', 'hinten-vorne'),
              'siegerehrung': ('hinten-vorne', 'vorne-hinten', 'links-rechts', 'rechts-links'),
              'welle': ('vorne-hinten', 'hinten-vorne', 'links-rechts', 'rechts-links')}
STD_RICHTUNG = {'einlauf': 'aussen-innen', 'siegerehrung': 'hinten-vorne', 'welle': 'vorne-hinten'}


def _gruppen(keys, richtung):
    achse = _b if richtung in ('links-rechts', 'rechts-links') else _l
    werte = sorted({achse(k) for k in keys}, reverse=richtung in ('hinten-vorne', 'rechts-links'))
    return achse, werte


def effekt_pass(eid, keys, w):
    rows = sorted({_l(k) for k in keys})
    lanes = sorted({_b(k) for k in keys})
    richtung = w.get('richtung') or STD_RICHTUNG.get(eid)
    if eid == 'einlauf' and richtung != 'aussen-innen':
        achse, werte = _gruppen(keys, richtung)
        fr, hell = [_bild(keys, lambda k: w['tief'])], set()
        for v in werte:
            hell.add(v)
            h = set(hell)
            fr.append(_bild(keys, lambda k, h=h: w['hoch'] if achse(k) in h else w['tief']))
        return fr
    if eid == 'einlauf':
        mid = (lanes[0] + lanes[-1]) / 2
        stufen = sorted({abs(b - mid) for b in lanes}, reverse=True)
        fr, hell = [_bild(keys, lambda k: w['tief'])], set()
        for d in stufen:
            hell |= {b for b in lanes if abs(b - mid) == d}
            h = set(hell)
            fr.append(_bild(keys, lambda k, h=h: w['hoch'] if _b(k) in h else w['tief']))
        return fr
    if eid == 'siegerehrung':
        achse, werte = _gruppen(keys, richtung)
        return [_bild(keys, lambda k, v=v: w['hoch'] if achse(k) == v else w['tief']) for v in werte]
    if eid == 'spotlight':
        sel = set(keys)
        return [_bild(NAMEN, lambda k: w['hoch'] if k in sel else w['tief'])]
    if eid == 'welle':
        achse, werte = _gruppen(keys, richtung)

        def lv(k, v):
            d = abs(achse(k) - v)
            return w['hoch'] if d == 0 else _mitte(w, .5) if d == 1 else w['tief']
        return [_bild(keys, lambda k, v=v: lv(k, v)) for v in werte]
    if eid == 'atmen':
        return [_bild(keys, lambda k, t=t: _mitte(w, t)) for t in (0, .3, .6, .85, 1)]
    if eid == 'wechsel':
        a = lambda k: _b(k) in (1, 4)
        if not any(a(k) for k in keys) or all(a(k) for k in keys):
            a = lambda k: _l(k) % 2 == 1
        return [_bild(keys, lambda k: w['hoch'] if a(k) else w['tief']),
                _bild(keys, lambda k: w['tief'] if a(k) else w['hoch'])]
    if eid == 'feierabend':
        return [_bild(keys, lambda k: w['tief']), _bild(keys, lambda k: 100)]
    raise ValueError(eid)


def effekt_ende(eid, keys, w):
    if eid in ('einlauf', 'siegerehrung', 'feierabend'):
        return _bild(keys, lambda k: w['hoch'])
    return None   # Licht von vorher wiederherstellen


# ---------------- Casambi ----------------
class Licht:
    def __init__(self, k):
        self.k, self.casa, self.units = k, None, {}
        self.erwartet = {}          # name -> (an, helligkeit) nach eigenem Befehl
        self.modus = 'wandschalter'
        self.geaendert = asyncio.Event()

    async def verbinden(self):
        from CasambiBt import Casambi, discover
        geraete = await discover()
        dev = next((d for d in geraete if d.address.upper() == self.k['casambi_adresse'].upper()), None)
        if dev is None:
            raise RuntimeError('Casambi-Netzwerk nicht in Reichweite: ' + self.k['casambi_adresse'])
        self.casa = Casambi()
        await self.casa.connect(dev, self.k['casambi_passwort'])
        self.units = {u.name: u for u in self.casa.units}
        fehlt = [n for n in NAMEN if n not in self.units]
        if fehlt:
            print('WARNUNG – in Casambi nicht gefunden:', ', '.join(fehlt))
        self.casa.registerUnitChangedHandler(self._geaendert)

    def _geaendert(self, unit):
        z = self.zustand(unit.name)
        soll = self.erwartet.get(unit.name)
        if soll is not None and (z['an'] != soll[0] or (z['an'] and abs(z['helligkeit'] - soll[1]) > 3)):
            self.modus = 'wandschalter'      # nicht von uns → Wandschalter / App
            self.erwartet.clear()
            if hasattr(self, 'on_fremd'):
                self.on_fremd()
        self.geaendert.set()

    def zustand(self, name):
        u = self.units.get(name)
        if u is None or not getattr(u, 'online', True):
            return {'an': False, 'helligkeit': 0, 'erreichbar': False}
        dim = getattr(getattr(u, 'state', None), 'dimmer', None)
        pct = round((dim or 0) * 100 / 255)
        return {'an': bool(getattr(u, 'is_on', pct > 0)), 'helligkeit': pct, 'erreichbar': True}

    async def setzen(self, werte):
        """werte: name -> Helligkeit in % (0 = aus)."""
        for name, pct in werte.items():
            u = self.units.get(name)
            if u is None:
                continue
            self.erwartet[name] = (pct > 0, pct)
            await self.casa.setLevel(u, round(max(0, min(100, pct)) * 255 / 100))
        self.modus = 'whiteboard'

    async def trennen(self):
        if self.casa:
            await self.casa.disconnect()


# ---------------- Firebase (über die Druckserver-Anmeldung) ----------------
def fs():
    import ecw_druckserver as ds
    return ds


def fs_wert(wert):
    if isinstance(wert, dict):
        return {'mapValue': {'fields': {k: fs_wert(v) for k, v in wert.items()}}}
    if isinstance(wert, bool):
        return {'booleanValue': wert}
    if isinstance(wert, int):
        return {'integerValue': str(wert)}
    if isinstance(wert, str):
        return {'stringValue': wert}
    if wert is None:
        return {'nullValue': None}
    raise TypeError(type(wert))


def status_schreiben(token, licht, effekt):
    ds = fs()
    leuchten = {n: licht.zustand(n) for n in NAMEN}
    gruppen = {}
    for b in range(1, BAHNEN + 1):
        namen = [n for n in NAMEN if _b(n) == b]
        gruppen[f'licht{b}'] = {'an': sum(leuchten[n]['an'] for n in namen), 'gesamt': len(namen)}
    daten = {'leuchten': leuchten, 'gruppen': gruppen, 'modus': licht.modus, 'effekt': effekt}
    name = f'projects/{ds.fb.PROJECT}/databases/(default)/documents/technik/lichtStatus'
    ds.rest('POST', ':commit', token, {'writes': [{
        'update': {'name': name, 'fields': {k: fs_wert(v) for k, v in daten.items()}},
        'updateTransforms': [{'fieldPath': 'updatedAt', 'setToServerValue': 'REQUEST_TIME'}]}]})


PILOT_COLLECTION = 'lichtPilotBefehle'
PILOT_ALTER = 30


def status_lesewerte(licht):
    leuchten, gruppen = {}, {}
    for name in NAMEN:
        unit = licht.units.get(name)
        dim = getattr(getattr(unit, 'state', None), 'dimmer', None)
        erreichbar = type(dim) is int and 0 <= dim <= 255 and getattr(unit, 'online', True) is not False
        leuchten[name] = {
            'an': dim > 0 if erreichbar else None,
            'helligkeit': round(dim * 100 / 255) if erreichbar else None,
            'erreichbar': erreichbar,
        }
    for bahn in range(1, BAHNEN + 1):
        werte = [leuchten[n] for n in NAMEN if _b(n) == bahn]
        # Die Hallenansicht zeigt „unbekannt“, wenn gesamt null ist.
        gruppen[f'licht{bahn}'] = {
            'an': sum(wert['an'] is True for wert in werte),
            'gesamt': len(werte) if all(wert['erreichbar'] for wert in werte) else 0,
        }
    return {'leuchten': leuchten, 'gruppen': gruppen}


def status_lesen_senden(daten):
    ds = fs()
    name = f'projects/{ds.fb.PROJECT}/databases/(default)/documents/technik/lichtStatus'
    ds.rest('POST', ':commit', ds.auth_token(), {'writes': [{
        'update': {'name': name, 'fields': {k: fs_wert(v) for k, v in daten.items()}},
        'updateMask': {'fieldPaths': list(daten)},
        'updateTransforms': [{'fieldPath': 'updatedAt', 'setToServerValue': 'REQUEST_TIME'}],
    }]})


def pilot_offen(token, sammlung=PILOT_COLLECTION):
    ds = fs()
    antwort = ds.rest('POST', ':runQuery', token, {'structuredQuery': {
        'from': [{'collectionId': sammlung}],
        'where': {'fieldFilter': {
            'field': {'fieldPath': 'status'}, 'op': 'EQUAL', 'value': {'stringValue': 'offen'}
        }},
        'limit': 20,
    }})
    return sorted((zeile['document'] for zeile in antwort if 'document' in zeile),
                  key=lambda doc: doc['createTime'])


def pilot_status(token, doc, status, detail=''):
    ds = fs()
    ergebnis = status != 'in_arbeit'
    felder = {'status': fs_wert(status)}
    if ergebnis:
        felder['detail'] = fs_wert(detail)
    schreiben = {
        'update': {'name': doc['name'], 'fields': felder},
        'updateMask': {'fieldPaths': list(felder)},
        'currentDocument': {'updateTime': doc['updateTime']},
        'updateTransforms': [{
            'fieldPath': 'erledigt' if ergebnis else 'begonnen',
            'setToServerValue': 'REQUEST_TIME',
        }],
    }
    antwort = ds.rest('POST', ':commit', token, {'writes': [schreiben]})
    return {**doc, 'updateTime': antwort['writeResults'][0]['updateTime']}


def pilot_auftrag(doc):
    felder = doc.get('fields', {})
    bahn = felder.get('bahn', {}).get('integerValue')
    an = felder.get('an', {}).get('booleanValue')
    alter = (datetime.now(timezone.utc) - datetime.fromisoformat(doc['createTime'])).total_seconds()
    if bahn not in ('1', '2', '3', '4') or type(an) is not bool or not -5 <= alter <= PILOT_ALTER:
        return None
    return int(bahn), an


async def pilot_schalten(licht, bahn, an):
    namen = [n for n in NAMEN if _b(n) == bahn]
    vorher = status_lesewerte(licht)['leuchten']
    if not licht.casa.connected or any(not vorher[n]['erreichbar'] for n in namen):
        return 'fehler', f'Bahn {bahn}: mindestens eine Leuchte nicht erreichbar.'
    try:
        for name in namen:
            if vorher[name]['an'] == an:
                continue
            unit = licht.units[name]
            befehl = licht.casa.turnOn(unit) if an else licht.casa.setLevel(unit, 0)
            await asyncio.wait_for(befehl, timeout=4)
    except Exception:
        return 'fehler', f'Bahn {bahn}: Schaltvorgang unterbrochen. Lichtstatus prüfen.'

    for _ in range(9):
        daten = status_lesewerte(licht)['leuchten']
        if licht.casa.connected and all(daten[n]['an'] is an for n in namen):
            return 'ausgefuehrt', f'Bahn {bahn}: alle vier Leuchten {"ein" if an else "aus"}.'
        await asyncio.sleep(1)
    return 'fehler', f'Bahn {bahn}: Zustand der vier Leuchten nicht vollständig bestätigt.'


async def pilot_verarbeiten(licht, token, vor_schalten=None):
    for doc in await asyncio.to_thread(pilot_offen, token):
        if pilot_auftrag(doc) is None:
            await asyncio.to_thread(pilot_status, token, doc, 'verworfen', 'Auftrag abgelaufen oder ungültig.')
            continue
        claim = await asyncio.to_thread(pilot_status, token, doc, 'in_arbeit')
        auftrag = pilot_auftrag(claim)
        if auftrag is None:
            status, detail = 'verworfen', 'Auftrag abgelaufen.'
        else:
            if vor_schalten is not None:
                await vor_schalten()
            status, detail = await pilot_schalten(licht, *auftrag)
        await asyncio.to_thread(pilot_status, token, claim, status, detail)
        # Zwischen zwei Aufträgen den aktuellen Lampenstatus veröffentlichen.
        break


async def status_lauf(k, *, pilot=False, whiteboard=False):
    pin = WhiteboardCode(k['code_hash']) if whiteboard else None
    while True:
        licht = Licht(k)
        bedienung = WhiteboardLicht(licht, pin) if whiteboard else None
        try:
            await licht.verbinden()
            # Die erste Bluetooth-Zustandsmeldung kann verzögert eintreffen.
            await asyncio.sleep(5)
            letzte_daten, zuletzt = None, 0
            token, token_bis, naechste_abfrage = None, 0, 0
            pilot_bereit = whiteboard_bereit = False
            naechstes_whiteboard = 0
            while licht.casa.connected:
                if pilot and time.monotonic() >= naechste_abfrage:
                    naechste_abfrage = time.monotonic() + 6
                    try:
                        if time.monotonic() >= token_bis:
                            token = await asyncio.to_thread(fs().auth_token)
                            token_bis = time.monotonic() + 40 * 60
                        await pilot_verarbeiten(licht, token, bedienung.abbrechen if bedienung else None)
                        pilot_bereit = True
                    except Exception as exc:
                        pilot_bereit = False
                        token_bis = 0
                        naechste_abfrage = time.monotonic() + 15
                        print(f'Schalt-Test nicht erreichbar: {type(exc).__name__}.', flush=True)
                if bedienung and time.monotonic() >= naechstes_whiteboard:
                    naechstes_whiteboard = time.monotonic() + 6
                    try:
                        if time.monotonic() >= token_bis:
                            token = await asyncio.to_thread(fs().auth_token)
                            token_bis = time.monotonic() + 40 * 60
                        await bedienung.verarbeiten(token)
                        whiteboard_bereit = True
                    except Exception as exc:
                        whiteboard_bereit = False
                        naechstes_whiteboard = time.monotonic() + 15
                        print(f'Whiteboard-Steuerung: {type(exc).__name__}.', flush=True)
                daten = status_lesewerte(licht)
                daten['schaltTest'] = pilot_bereit
                daten['whiteboardSteuerung'] = whiteboard_bereit
                if bedienung:
                    daten.update(modus=licht.modus, effekt=bedienung.effekt)
                jetzt = time.monotonic()
                if daten != letzte_daten or jetzt - zuletzt >= STATUS_ALLE:
                    await asyncio.to_thread(status_lesen_senden, daten)
                    letzte_daten, zuletzt = daten, jetzt
                    print('Casambi-Lichtstatus gesendet.', flush=True)
                await asyncio.sleep(BEFEHLE_ALLE)
        except Exception as exc:
            print(f'Casambi-Statuslauf: {type(exc).__name__}. Neuer Versuch in 15 Sekunden.', flush=True)
        finally:
            try:
                if bedienung:
                    await bedienung.abbrechen()
                await licht.trennen()
            except Exception:
                print('Casambi-Verbindung konnte nicht sauber getrennt werden.', flush=True)
        await asyncio.sleep(15)



WHITEBOARD_AUFTRAEGE = 'lichtWhiteboardAuftraege'
WHITEBOARD_ANTWORTEN = 'lichtWhiteboardAntworten'
WHITEBOARD_FREIGABEN = 'lichtFreigaben'
FREIGABE_MAX = 4 * 3600   # Sekunden: so lange gilt eine Handy-Freigabe höchstens


def freigabe_ok(token, freigabe_id, uid):
    """Handy-Freigabe per QR-Code prüfen (lichtFreigaben/<id>): freigegeben, für dieses
    Whiteboard-Konto und nicht älter als FREIGABE_MAX. Die Firestore-Regeln erlauben das
    Freigeben nur Administratoren und Benutzern mit dem Recht „licht“."""
    if not isinstance(freigabe_id, str) or not re.fullmatch(r'[A-Za-z0-9]{20}', freigabe_id):
        return False
    try:
        doc = fs().rest('GET', f'{WHITEBOARD_FREIGABEN}/{freigabe_id}', token)
    except Exception:
        return False
    f = doc.get('fields', {})
    if f.get('status', {}).get('stringValue') != 'freigegeben':
        return False
    if f.get('whiteboardUid', {}).get('stringValue') != uid or not uid:
        return False
    am = f.get('freigegebenAm', {}).get('timestampValue')
    try:
        am = re.sub(r'(\.\d{6})\d+', r'\1', am).replace('Z', '+00:00')
        alter = (datetime.now(timezone.utc) - datetime.fromisoformat(am)).total_seconds()
    except Exception:
        return False
    return -60 <= alter <= FREIGABE_MAX


class WhiteboardCode:
    def __init__(self, code_hash):
        self.schluessel = code_hash.encode('ascii')
        self.fehler = []
        self.gesperrt_bis = 0

    def pruefen(self, id, beweis):
        jetzt = time.monotonic()
        if jetzt < self.gesperrt_bis:
            return False
        soll = hmac.new(self.schluessel, id.encode('ascii'), 'sha256').hexdigest()
        if isinstance(beweis, str) and re.fullmatch(r'[0-9a-f]{64}', beweis) and hmac.compare_digest(soll, beweis):
            self.fehler.clear()
            return True
        self.fehler = [t for t in self.fehler if jetzt - t < SPERRE] + [jetzt]
        if len(self.fehler) >= FEHLVERSUCHE:
            self.gesperrt_bis = jetzt + SPERRE
            self.fehler.clear()
        return False


def whiteboard_auftrag(doc):
    alter = (datetime.now(timezone.utc) - datetime.fromisoformat(doc['createTime'])).total_seconds()
    if not -5 <= alter <= PILOT_ALTER:
        return None
    f = {k: fs().field(v) for k, v in doc['fields'].items()}
    aktion = f.get('aktion')
    if aktion in ('pruefen', 'effekt_stopp'):
        return f
    namen = f.get('leuchten')
    if (not isinstance(namen, list) or not 1 <= len(namen) <= len(NAMEN)
            or not all(isinstance(n, str) and n in NAMEN for n in namen)
            or len(set(namen)) != len(namen)):
        return None
    if aktion == 'schalten':
        h = f.get('helligkeit')
        return f if type(f.get('an')) is bool and type(h) is int and 10 <= h <= 100 else None
    if aktion == 'effekt' and f.get('effekt') in EFFEKTE:
        hoch, tief, dauer, wdh = (f.get(k) for k in ('hoch', 'tief', 'dauer', 'wdh'))
        if (type(hoch) is int and type(tief) is int and 10 <= tief <= hoch <= 100
                and type(dauer) in (int, float) and 1 <= dauer <= 30
                and f.get('ablauf') in ('vorne', 'pingpong')
                and type(wdh) is int and 0 <= wdh <= 10
                and f.get('richtung') in (None,) + RICHTUNGEN.get(f.get('effekt'), ())):
            return f
    return None


def whiteboard_claim(token, doc):
    r = fs().rest('POST', ':commit', token, {'writes': [{
        'update': {'name': doc['name'], 'fields': {'status': fs_wert('in_arbeit')}},
        'updateMask': {'fieldPaths': ['status', 'codeBeweis']},
        'currentDocument': {'updateTime': doc['updateTime']},
    }]})
    return {**doc, 'updateTime': r['writeResults'][0]['updateTime']}


def whiteboard_antwort(token, doc, status, detail):
    pfad, _, id = doc['name'].rsplit('/', 2)
    ziel = f'{pfad}/{WHITEBOARD_ANTWORTEN}/{id}'
    fs().rest('POST', ':commit', token, {'writes': [
        {'update': {'name': ziel, 'fields': {
            'status': fs_wert(status), 'detail': fs_wert(detail[:160]),
        }}, 'currentDocument': {'exists': False},
         'updateTransforms': [{'fieldPath': 'erledigt', 'setToServerValue': 'REQUEST_TIME'}]},
        {'delete': doc['name'], 'currentDocument': {'updateTime': doc['updateTime']}},
    ]})


class WhiteboardLicht:
    def __init__(self, licht, pin):
        self.licht, self.pin = licht, pin
        self.effekt = self.task = None
        self.vorher = {}
        self.licht.on_fremd = self.extern_abbrechen

    def extern_abbrechen(self):
        if self.task and not self.task.done():
            self.task.cancel()

    async def abbrechen(self, wiederherstellen=False):
        task, vorher = self.task, self.vorher
        if task and not task.done():
            task.cancel()
            await asyncio.gather(task, return_exceptions=True)
        self.effekt = self.task = None
        self.vorher = {}
        if wiederherstellen and vorher:
            await self.setzen(vorher)

    async def setzen(self, werte):
        await asyncio.wait_for(self.licht.setzen(werte), timeout=12)

    async def effekt_lauf(self, id, namen, werte, vorher):
        bilder = effekt_pass(id, namen, werte)
        if werte['ablauf'] == 'pingpong':
            bilder = bilder + bilder[-2:0:-1]
        schritt = max(MIN_SCHRITT, werte['dauer'] / len(bilder))
        try:
            runde = 0
            frist = time.monotonic() + 180
            while time.monotonic() < frist:
                for bild in bilder:
                    if time.monotonic() >= frist:
                        break
                    await self.setzen(bild)
                    await asyncio.sleep(schritt)
                runde += 1
                if id == 'spotlight':
                    await asyncio.sleep(max(0, frist - time.monotonic()))
                    break
                if werte['wdh'] and runde >= werte['wdh']:
                    break
            ende = effekt_ende(id, namen, werte)
            await self.setzen(ende if ende is not None else vorher)
        except Exception as exc:
            print(f'Whiteboard-Effekt unterbrochen: {type(exc).__name__}.', flush=True)
        finally:
            self.effekt = None
            self.vorher = {}

    async def ausfuehren(self, f):
        aktion = f['aktion']
        if aktion == 'pruefen':
            return 'ausgefuehrt', 'Code richtig.'
        if aktion == 'effekt_stopp':
            await self.abbrechen(wiederherstellen=True)
            return 'ausgefuehrt', 'Effekt gestoppt.'
        namen = f['leuchten']
        status = status_lesewerte(self.licht)['leuchten']
        betroffene = NAMEN if aktion == 'effekt' and f.get('effekt') == 'spotlight' else namen
        if not self.licht.casa.connected or any(not status[n]['erreichbar'] for n in betroffene):
            return 'fehler', 'Mindestens eine ausgewählte Leuchte ist nicht erreichbar.'
        await self.abbrechen(wiederherstellen=aktion == 'effekt')
        if aktion == 'effekt':
            id = f['effekt']
            status = status_lesewerte(self.licht)['leuchten']
            self.vorher = {n: status[n]['helligkeit'] for n in betroffene}
            if any(wert is None for wert in self.vorher.values()):
                self.vorher = {}
                return 'fehler', 'Ausgangshelligkeit konnte nicht gelesen werden.'
            self.effekt = id
            self.task = asyncio.create_task(self.effekt_lauf(id, namen, f, self.vorher))
            return 'ausgefuehrt', 'Effekt gestartet.'
        soll = f['helligkeit'] if f['an'] else 0
        await self.setzen({n: soll for n in namen})
        for _ in range(9):
            ist = status_lesewerte(self.licht)['leuchten']
            if self.licht.casa.connected and all(
                ist[n]['an'] is f['an'] and abs(ist[n]['helligkeit'] - soll) <= 3 for n in namen
            ):
                return 'ausgefuehrt', f'{len(namen)} Leuchte(n) bestätigt.'
            await asyncio.sleep(1)
        return 'fehler', 'Zielzustand nicht vollständig bestätigt. Lichtstatus prüfen.'

    async def verarbeiten(self, token):
        for doc in await asyncio.to_thread(pilot_offen, token, WHITEBOARD_AUFTRAEGE):
            id = doc['name'].rsplit('/', 1)[-1]
            f = whiteboard_auftrag(doc)
            claim = await asyncio.to_thread(whiteboard_claim, token, doc)
            if f is None or whiteboard_auftrag(doc) is None:
                status, detail = 'verworfen', 'Auftrag abgelaufen oder ungültig.'
            elif f.get('freigabe') is not None:
                if not await asyncio.to_thread(freigabe_ok, token, f.get('freigabe'), f.get('uid')):
                    status, detail = 'abgelehnt', 'Freigabe ungültig oder abgelaufen – bitte neu per QR-Code freigeben.'
                else:
                    try:
                        status, detail = await self.ausfuehren(f)
                    except Exception:
                        status, detail = 'fehler', 'Lichtbefehl unterbrochen. Lichtstatus prüfen.'
            elif not self.pin.pruefen(id, f.get('codeBeweis')):
                status, detail = 'abgelehnt', 'Code falsch oder vorübergehend gesperrt.'
            else:
                try:
                    status, detail = await self.ausfuehren(f)
                except Exception:
                    status, detail = 'fehler', 'Lichtbefehl unterbrochen. Lichtstatus prüfen.'
            await asyncio.to_thread(whiteboard_antwort, token, claim, status, detail)
            break


def offene_befehle(token):
    ds = fs()
    q = {'structuredQuery': {'from': [{'collectionId': 'lichtBefehle'}],
         'where': {'fieldFilter': {'field': {'fieldPath': 'status'}, 'op': 'EQUAL', 'value': {'stringValue': 'offen'}}},
         'limit': 20}}
    return [x['document'] for x in ds.rest('POST', ':runQuery', token, q) if 'document' in x]


def befehl_status(token, d, status, detail):
    ds = fs()
    ds.rest('POST', ':commit', token, {'writes': [{
        'update': {'name': d['name'], 'fields': {'status': {'stringValue': status},
                                                   'detail': {'stringValue': detail[:200]},
                                                   'codeHash': {'stringValue': ''}}},
        'updateMask': {'fieldPaths': ['status', 'detail', 'codeHash']},
        'updateTransforms': [{'fieldPath': 'erledigt', 'setToServerValue': 'REQUEST_TIME'}],
        'currentDocument': {'updateTime': d['updateTime']}}]})


# ---------------- Dienst ----------------
class Dienst:
    def __init__(self, k, licht):
        self.k, self.licht = k, licht
        self.fehl, self.gesperrt_bis = [], 0
        self.effekt, self.effekt_task, self.vorher = None, None, None
        self.token, self.token_zeit = None, 0
        licht.on_fremd = self.effekt_abbrechen

    def tok(self):
        if time.time() - self.token_zeit > 45 * 60:
            self.token, self.token_zeit = fs().auth_token(), time.time()
        return self.token

    def code_ok(self, h):
        if time.time() < self.gesperrt_bis:
            return False
        if h and h == self.k['code_hash']:
            self.fehl = []
            return True
        self.fehl = [t for t in self.fehl if time.time() - t < SPERRE] + [time.time()]
        if len(self.fehl) >= FEHLVERSUCHE:
            self.gesperrt_bis, self.fehl = time.time() + SPERRE, []
        return False

    def effekt_abbrechen(self):
        if self.effekt_task:
            self.effekt_task.cancel()
        self.effekt_task, self.effekt = None, None

    async def effekt_lauf(self, eid, keys, w):
        fr = effekt_pass(eid, keys, w)
        if w['ablauf'] == 'pingpong' and len(fr) > 2:
            fr = fr + fr[1:-1][::-1]
        schritt = max(MIN_SCHRITT, w['dauer'] / len(fr))
        runde = 0
        try:
            while True:
                for b in fr:
                    await self.licht.setzen(b)
                    await asyncio.sleep(schritt)
                runde += 1
                if eid == 'spotlight':
                    await asyncio.Event().wait()          # stehen lassen bis Stopp
                if w['wdh'] and runde >= w['wdh']:
                    break
            ende = effekt_ende(eid, keys, w)
            await self.licht.setzen(ende if ende is not None else self.vorher)
        finally:
            self.effekt, self.effekt_task = None, None
            self.licht.geaendert.set()

    async def ausfuehren(self, f, alter):
        if alter > BEFEHL_MAX_ALTER:
            return 'verworfen', 'Befehl zu alt'
        if not self.code_ok(f.get('codeHash', '')):
            return 'abgelehnt', 'Code falsch oder gesperrt'
        a = f.get('aktion')
        if a == 'pruefen':
            return 'ausgefuehrt', 'Code richtig'
        namen = [n for n in (f.get('leuchten') or []) if n in NAMEN]
        if a == 'schalten':
            if not namen:
                return 'fehler', 'Keine bekannten Leuchten'
            self.effekt_abbrechen()
            pct = int(f.get('helligkeit') or 80) if f.get('an') else 0
            await self.licht.setzen({n: pct for n in namen})
            return 'ausgefuehrt', f'{len(namen)} Leuchte(n) ' + (f'auf {pct} %' if pct else 'aus')
        if a == 'effekt':
            eid = f.get('effekt')
            if eid not in EFFEKTE or not namen:
                return 'fehler', 'Effekt unbekannt'
            w = {'hoch': int(f.get('hoch', 100)), 'tief': int(f.get('tief', 20)),
                 'dauer': float(f.get('dauer', 4)), 'ablauf': f.get('ablauf', 'vorne'), 'wdh': int(f.get('wdh', 0))}
            if not self.effekt:
                self.vorher = {n: (z['helligkeit'] if z['an'] else 0)
                               for n, z in ((n, self.licht.zustand(n)) for n in NAMEN)}
            self.effekt_abbrechen()
            self.effekt = eid
            self.effekt_task = asyncio.create_task(self.effekt_lauf(eid, namen, w))
            return 'ausgefuehrt', 'Effekt gestartet'
        if a == 'effekt_stopp':
            lief = self.effekt
            self.effekt_abbrechen()
            if lief and self.vorher:
                await self.licht.setzen(self.vorher)
            return 'ausgefuehrt', 'Effekt gestoppt'
        return 'fehler', 'Befehl unbekannt'

    async def lauf(self):
        from ecw_homematic import zeit_sekunden
        letzter_status = 0
        while True:
            try:
                for d in offene_befehle(self.tok()):
                    f = {k: fs().field(v) for k, v in d.get('fields', {}).items()}
                    try:
                        st, det = await self.ausfuehren(f, time.time() - zeit_sekunden(d['createTime']))
                    except Exception as exc:
                        st, det = 'fehler', 'Casambi: ' + str(exc)
                    befehl_status(self.tok(), d, st, det)
                    print(f"Befehl {f.get('aktion')}: {st} – {det}", flush=True)
                if self.licht.geaendert.is_set() or time.time() - letzter_status > STATUS_ALLE:
                    self.licht.geaendert.clear()
                    status_schreiben(self.tok(), self.licht, self.effekt)
                    letzter_status = time.time()
            except Exception as exc:          # Netzwerk-/Firebase-Fehler: weiterlaufen
                print('Fehler:', exc, flush=True)
                self.token_zeit = 0
            await asyncio.sleep(BEFEHLE_ALLE)


async def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    m = ap.add_mutually_exclusive_group(required=True)
    m.add_argument('--scan', action='store_true')
    m.add_argument('--list', action='store_true')
    m.add_argument('--status', action='store_true')
    m.add_argument('--schalt-test', action='store_true')
    m.add_argument('--whiteboard', action='store_true')
    m.add_argument('--run', action='store_true')
    args = ap.parse_args()
    if args.scan:
        from CasambiBt import discover
        for d in await discover():
            print(d.address, getattr(d, 'name', ''))
        return
    k = konfig(schalten=not (args.status or args.schalt_test))
    if args.whiteboard and not re.fullmatch(r'[0-9a-f]{64}', k['code_hash']):
        ap.error('Der gespeicherte Licht-Code-Hash ist ungültig.')
    if args.status or args.schalt_test or args.whiteboard:
        await status_lauf(k, pilot=args.schalt_test or args.whiteboard, whiteboard=args.whiteboard)
        return
    licht = Licht(k)
    await licht.verbinden()
    try:
        if args.list:
            for n in NAMEN:
                print(n, licht.zustand(n))
            andere = [n for n in licht.units if n not in NAMEN]
            if andere:
                print('Weitere Casambi-Geräte:', ', '.join(andere))
            return
        await Dienst(k, licht).lauf()
    finally:
        await licht.trennen()


if __name__ == '__main__':
    try:
        asyncio.run(main())
    except KeyboardInterrupt:
        pass
