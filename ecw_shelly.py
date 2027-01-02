#!/usr/bin/env python3
"""EC Wegscheid · Shelly-Messsteckdosen (Infrarotheizungen) für „Aktivität Halle“.

Fragt die Shelly Plug M Gen3 direkt im Hallennetz ab (lokale Schnittstelle der
Shellys, keine Shelly-Cloud, kein Cloud-Schlüssel), zählt den Verbrauch für heute,
Monat und Jahr und schreibt alles nach Firebase (technik/shellyStatus).
Mit --befehle werden freigegebene Schaltbefehle aus shellyBefehle ausgeführt.

Seit V3.1.295 liest der Dienst zusätzlich die Bluetooth-Fenster-/Türsensoren
(Shelly BLU Door/Window, auch „Mini ZB“), die in der Shelly-App einem der Plugs
als Bluetooth-Gateway zugeordnet sind. Es muss nichts eingetragen werden: alle
Plugs werden nach angelernten BLU-Sensoren gefragt (Feld „fenster“ in
technik/shellyStatus: zu / gekippt / offen, Kippwinkel, Batterie).
  --fenster            nur die Fenster-/Türsensoren anzeigen (keine Änderung)
  --fenster-anlernen 60:d1:d8:c0:d7:a6 "Fenster Vereinslokal 2" --gateway "Kühlschrank 1"
  --fenster-umbenennen 60:d1:d8:c0:d7:a6 "Terrassentür Vereinslokal"
  --fensterzaehler-installieren   Zähl-Skript (shelly-fensterzaehler.js) auf die Gateway-Plugs spielen
                       Sensor direkt auf einem Plug als Gateway eintragen, falls die
                       Shelly-App das nicht erledigt (MAC: App › Sensor › Geräteinformationen)

  --scan               Shellys im Hallennetz suchen und anzeigen (keine Änderung)
  --einrichten         Shellys suchen und nach ihrem Namen in der Shelly-App
                       („Infrarotheizung Bahn 1“ … „… Bahn 4“) in ~/.ecw-shelly.json
                       eintragen; bereits eingetragene Plugs werden über ihre
                       Geräte-ID wiedergefunden (auch bei neuer IP-Adresse)
  --eintragen kuehlkueche=192.168.178.50 lueftanbau=192.168.178.51
                       weitere Mess-Plugs eintragen oder ihre IP-Adresse ändern
                       (Bezeichnungen siehe WEITERE); sie werden nie geschaltet
  --dry-run            Plugs lesen und anzeigen, keine Firebase-Änderung
  --publish            Status nach Firebase schreiben
  --publish --befehle  zusätzlich offene Schaltbefehle ausführen

Die Heizungen hängen an einem Zeitschalter (max. 90 Minuten). Ist er aus, haben
die Plugs keinen Strom und sind nicht erreichbar – das ist normal und wird in
„Aktivität Halle“ als „Zeitschalter aus“ angezeigt, nicht als Fehler.

Der Verbrauch wird aus dem Energiezähler der Plugs berechnet (Differenz zwischen
zwei Abfragen). Startet ein Plug neu und beginnt sein Zähler wieder bei 0, wird
das erkannt. Zählerstände liegen in ~/.ecw_shelly_zustand.json.

Feste IP-Adressen: In der Fritzbox für jeden Plug „immer dieselbe IP-Adresse
zuweisen“ aktivieren. Ändert sich eine Adresse trotzdem, meldet der Dienst
„IP-Adresse geändert“ – dann einmal  python3 ecw_shelly.py --einrichten  ausführen.
"""
import argparse
from concurrent.futures import ThreadPoolExecutor
import ipaddress
import json
import os
import re
import socket
import sys
import time
import urllib.error
import urllib.parse
import urllib.request

sys.path.insert(0, '/home/administrator')

KONFIG = os.path.expanduser('~/.ecw-shelly.json')
ZUSTAND = os.path.expanduser('~/.ecw_shelly_zustand.json')
PLUG_MAX_W = 3700           # Shelly Plug M Gen3: höchstens 16 A · 230 V – mehr Verbrauch ist ein Zählerfehler
ZAEHLER_NEUSTART_WH = 1000  # kleiner als das und unter halbem Altstand: Zähler wurde wirklich zurückgesetzt

# Standard-Belegung: Schlüssel in Firebase -> Name in der Shelly-App, Bahn in der Übersicht
STANDARD = {
    'ir1': {'name': 'Infrarotheizung Bahn 1', 'bahn': 1},
    'ir2': {'name': 'Infrarotheizung Bahn 2', 'bahn': 2},
    'ir3': {'name': 'Infrarotheizung Bahn 3', 'bahn': 3},
    'ir4': {'name': 'Infrarotheizung Bahn 4', 'bahn': 4},
}
# Weitere Plugs, die nur messen (--eintragen): Schlüssel -> Name, Art
WEITERE = {
    'kuehlkueche': ('Kühlschrank Küche', 'kuehlgeraet'),
    'kuehlvorrat': ('Kühlschrank Vorrat', 'kuehlgeraet'),
    'lueftanbau': ('Lüftung Anbau', 'lueftung'),
    'lueftheke': ('Lüftung Theke', 'lueftung'),
}
SCHLUESSEL = re.compile(r'^[a-z][a-z0-9]{1,19}$')
LAEUFT_AB_W = 100          # ab dieser Leistung gilt die Heizung als „läuft“
KEIN_STROM_UNTER_W = 20    # Plug ein, aber weniger als das -> Heizung an ihrem Schalter aus
MAX_LUECKE_S = 180         # Betriebszeit zwischen zwei Messungen höchstens so lange anrechnen
BEFEHL_MAX_ALTER = 300     # Sekunden; ältere Schaltbefehle werden verworfen
MAX_BEFEHLE = 10
RUHIG_MELDEN_S = 300       # alle Plugs aus/offline und nichts geändert: höchstens alle 5 Minuten melden
VERLAUF_MONATE = 24
HTTP_TIMEOUT = 3
# BTHome-Objekte der BLU-Sensoren (https://bthome.io/format/)
BTHOME_FENSTER = 0x2D      # Fenster/Tür: True = offen
BTHOME_DREHUNG = 0x3F      # Neigung in Grad (Kippstellung)
BTHOME_BATTERIE = 0x01     # Batterie in %
GEKIPPT_AB_GRAD = 3        # offen und mindestens so weit geneigt -> „gekippt“
FENSTER_ALT_S = 26 * 3600  # länger keine Meldung -> „keine Meldung“ (Sensor meldet sonst etwa stündlich)


# ---------- Hilfen ----------
def json_laden(pfad, standard):
    try:
        with open(pfad, encoding='utf-8') as f:
            daten = json.load(f)
        return daten if isinstance(daten, type(standard)) else standard
    except (OSError, ValueError):
        return standard


def json_speichern(pfad, daten):
    tmp = pfad + '.tmp'
    with open(tmp, 'w', encoding='utf-8') as f:
        json.dump(daten, f, ensure_ascii=False, indent=1)
    os.chmod(tmp, 0o600)
    os.replace(tmp, pfad)


def name_norm(text):
    return re.sub(r'\s+', ' ', str(text or '')).strip().lower()


def zahl(v):
    return float(v) if isinstance(v, (int, float)) and not isinstance(v, bool) else None


def perioden(ts):
    t = time.localtime(ts)
    return time.strftime('%Y-%m-%d', t), time.strftime('%Y-%m', t), time.strftime('%Y', t)


# ---------- Shelly (lokale Gen2/Gen3-Schnittstelle) ----------
def rpc(ip, methode, params=None, timeout=HTTP_TIMEOUT, versuche=2):
    url = f'http://{ip}/rpc/{methode}'
    if params:
        url += '?' + urllib.parse.urlencode(params)
    letzter = None
    for versuch in range(versuche):
        try:
            with urllib.request.urlopen(url, timeout=timeout) as antwort:
                return json.load(antwort)
        except (urllib.error.URLError, OSError, ValueError) as exc:
            letzter = exc
            if versuch + 1 < versuche:
                time.sleep(0.5)
    raise ConnectionError(str(letzter))


def geraet_info(ip, timeout=HTTP_TIMEOUT, versuche=2):
    info = rpc(ip, 'Shelly.GetDeviceInfo', timeout=timeout, versuche=versuche)
    if not isinstance(info, dict) or 'id' not in info:
        raise ConnectionError('keine Shelly-Antwort')
    return info


def lesen(eintrag):
    """Einen Plug lesen. Gibt ein Messwert-Dict zurück, online=False wenn nicht erreichbar."""
    ip = eintrag.get('ip')
    if not ip:
        return {'online': False, 'problem': 'keine IP-Adresse eingetragen'}
    try:
        st = rpc(ip, 'Switch.GetStatus', {'id': 0})
    except ConnectionError:
        return {'online': False, 'problem': ''}
    soll_id = eintrag.get('id')
    if soll_id:
        try:
            ist_id = geraet_info(ip, versuche=1).get('id')
            if ist_id and ist_id != soll_id:
                return {'online': False, 'problem': 'IP-Adresse geändert – ecw_shelly.py --einrichten ausführen'}
        except ConnectionError:
            pass  # Status kam, Geräteinfo nicht: kurzer Aussetzer, Messwert trotzdem verwenden
    energie = st.get('aenergy') if isinstance(st.get('aenergy'), dict) else {}
    temp = st.get('temperature') if isinstance(st.get('temperature'), dict) else {}
    return {
        'online': True,
        'an': st.get('output') if isinstance(st.get('output'), bool) else None,
        'leistung': zahl(st.get('apower')),
        'spannung': zahl(st.get('voltage')),
        'strom': zahl(st.get('current')),
        'zaehlerWh': zahl(energie.get('total')),
        'temperatur': zahl(temp.get('tC')),
        'problem': '',
    }


def schalten(eintrag, an):
    rpc(eintrag['ip'], 'Switch.Set', {'id': 0, 'on': 'true' if an else 'false'})
    time.sleep(1.5)
    st = rpc(eintrag['ip'], 'Switch.GetStatus', {'id': 0})
    return st.get('output') is an, zahl(st.get('apower'))


# ---------- Fenster-/Türsensoren (Shelly BLU über einen Plug als Bluetooth-Gateway) ----------
def bthome_komponenten(ip):
    """Alle angelernten BLU-Geräte und -Sensoren eines Gateways.
    V3.1.320: Mit „status“ liefert der Plug weniger Einträge je Seite und blättert nicht zuverlässig weiter
    (Kühlschrank 1: 18 statt 15, drei Fenster fehlten). Darum zuerst nur die Einstellungen seitenweise lesen
    (doppelte Einträge werden übersprungen) und den Zustand danach je Eintrag einzeln abfragen."""
    alle, gesehen, offset, total = [], set(), 0, None
    for _ in range(20):
        antwort = rpc(ip, 'Shelly.GetComponents', {'offset': offset, 'dynamic_only': 'true',
                                                    'include': json.dumps(['config'])}, timeout=15, versuche=2)
        teil = antwort.get('components') or []
        total = int(antwort.get('total') or 0)
        neu = [c for c in teil if c.get('key') and c['key'] not in gesehen]
        for c in neu:
            gesehen.add(c['key'])
            alle.append(c)
        offset += len(teil)
        if not neu or len(gesehen) >= total:
            break
    for c in alle:
        art, _, nr = str(c.get('key') or '').partition(':')
        methode = {'bthomedevice': 'BTHomeDevice.GetStatus', 'bthomesensor': 'BTHomeSensor.GetStatus'}.get(art)
        if not methode or not nr.isdigit():
            continue
        try:
            c['status'] = rpc(ip, methode, {'id': int(nr)}, timeout=5, versuche=2)
        except ConnectionError:
            c['status'] = {}
    return alle


def rpc_post(ip, methode, params, timeout=30):
    """RPC als POST (für Aufrufe mit verschachtelten Einstellungen wie BTHome.AddDevice)."""
    req = urllib.request.Request(f'http://{ip}/rpc', data=json.dumps({'id': 1, 'method': methode, 'params': params}, ensure_ascii=False).encode('utf-8'),  # V3.1.319: Umlaute nicht als \u00fc speichern
                                 headers={'Content-Type': 'application/json'})
    with urllib.request.urlopen(req, timeout=timeout) as antwort:
        r = json.load(antwort)
    if 'error' in r:
        raise RuntimeError(r['error'].get('message') or str(r['error']))
    return r.get('result')


def fenster_anlernen(mac, name, gateway):
    mac = mac.strip().lower()
    if not re.fullmatch(r'([0-9a-f]{2}:){5}[0-9a-f]{2}', mac):
        raise SystemExit('MAC-Adresse bitte so angeben: 60:d1:d8:c0:d7:a6')
    konfig = konfig_laden()
    treffer = [e for k, e in konfig.items() if gateway in (k, e.get('name'))]
    if not treffer or not treffer[0].get('ip'):
        raise SystemExit('Gateway nicht gefunden. Möglich: ' + ', '.join(f"{k} ({e.get('name')})" for k, e in konfig.items()))
    ip = treffer[0]['ip']
    vorhanden = [c for c in bthome_komponenten(ip) if str((c.get('config') or {}).get('addr') or '').lower() == mac]
    if not any(str(c.get('key')).startswith('bthomedevice:') for c in vorhanden):
        try:
            print('Gerät:', rpc_post(ip, 'BTHome.AddDevice', {'config': {'addr': mac, 'name': name}}, timeout=60))
        except OSError:
            # V3.1.320: Der Plug trägt das Gerät oft ein, antwortet aber erst nach über 30 s – nachsehen statt abbrechen
            print('Plug antwortet langsam – prüfe, ob das Gerät eingetragen wurde …')
            time.sleep(5)
            vorhanden = [c for c in bthome_komponenten(ip) if str((c.get('config') or {}).get('addr') or '').lower() == mac]
            if not any(str(c.get('key')).startswith('bthomedevice:') for c in vorhanden):
                raise SystemExit('Gerät wurde nicht eingetragen. Befehl bitte noch einmal ausführen.')
            print('Gerät ist eingetragen')
    else:
        print('Gerät ist auf diesem Plug schon eingetragen')
    da = {(c.get('config') or {}).get('obj_id') for c in vorhanden if str(c.get('key')).startswith('bthomesensor:')}
    for obj, zusatz in ((BTHOME_FENSTER, ''), (BTHOME_DREHUNG, ' Winkel'), (BTHOME_BATTERIE, ' Batterie')):
        if obj not in da:
            try:
                print('Sensor', obj, ':', rpc_post(ip, 'BTHome.AddSensor', {'config': {'addr': mac, 'obj_id': obj, 'idx': 0, 'name': name + zusatz}}, timeout=60))
            except RuntimeError as exc:
                if 'already exists' not in str(exc):
                    raise
                print('Sensor', obj, ': schon vorhanden')
    print('Fertig. Magnet einmal wegnehmen und wieder anlegen, dann  python3 ecw_shelly.py --fenster')


def fenster_umbenennen(mac, name):
    """V3.1.311: Namen eines schon angelernten Sensors auf allen Plugs ändern (z. B. Fenster → Terrassentür)."""
    mac = mac.strip().lower()
    if not re.fullmatch(r'([0-9a-f]{2}:){5}[0-9a-f]{2}', mac):
        raise SystemExit('MAC-Adresse bitte so angeben: 60:d1:d8:c0:d7:a6')
    zusatz = {BTHOME_FENSTER: '', BTHOME_DREHUNG: ' Winkel', BTHOME_BATTERIE: ' Batterie'}
    gefunden = 0
    for key, e in konfig_laden().items():
        if not e.get('ip'):
            continue
        try:
            komp = bthome_komponenten(e['ip'])
        except (ConnectionError, ValueError, AttributeError):
            continue
        for c in komp:
            k, cfg = str(c.get('key') or ''), c.get('config') or {}
            if str(cfg.get('addr') or '').lower() != mac:
                continue
            art, _, nr = k.partition(':')
            if art == 'bthomedevice':
                neu = name
                methode = 'BTHomeDevice.SetConfig'
            elif art == 'bthomesensor':
                neu = name + zusatz.get(cfg.get('obj_id'), '')
                methode = 'BTHomeSensor.SetConfig'
            else:
                continue
            print(e.get('name') or key, k, '→', neu, ':', rpc_post(e['ip'], methode, {'id': int(nr), 'config': {'name': neu}}))
            gefunden += 1
    print('Fertig.' if gefunden else 'Sensor auf keinem erreichbaren Plug gefunden.',
          'Neuer Name erscheint nach der nächsten Abfrage (1 Minute).' if gefunden else '')


def fenster_behalten(fenster, letzte, konfig, gelesen):
    """V3.1.321: Fällt nur ein Teil der Gateways aus, den letzten Stand ihrer Fenster behalten (nach 26 Std. „keine Meldung“).
    Sensoren, die ein lesbarer Plug nicht mehr kennt, verschwinden weiterhin."""
    fehlend = {e.get('name') or k for k, e in konfig.items()} - gelesen
    for k, f in letzte.items():
        if k not in fenster and (f.get('gateway') in fehlend or (not f.get('gateway') and fehlend)):
            fenster[k] = f
    return fenster


def fenster_schluessel(addr):
    return 'f' + re.sub(r'[^0-9a-f]', '', str(addr).lower())[:16]


def fenster_lesen(konfig, messungen, gelesen=None):
    """Fenster-/Türsensoren aller erreichbaren Plugs sammeln. Derselbe Sensor an mehreren Gateways:
    die jüngste Meldung zählt. Gibt {schlüssel: {name, offen, winkel, batterie, zuletzt, gateway}} zurück.
    gelesen (set): nimmt die Namen der Plugs auf, deren Sensoren gelesen werden konnten."""
    geraete, sensoren, zaehler = {}, [], {}
    for key, e in konfig.items():
        if not (messungen.get(key) or {}).get('online') or not e.get('ip'):
            continue
        try:
            komp = bthome_komponenten(e['ip'])
        except (ConnectionError, ValueError, AttributeError):
            continue
        if gelesen is not None and komp:
            gelesen.add(e.get('name') or key)
        if any(str(c.get('key') or '').startswith('bthomesensor:') for c in komp):
            for z in zaehler_lesen(e['ip']):   # V3.1.311: Öffnungszähler des Skripts auf dem Plug
                alt = zaehler.get(z['a'])
                staende = (alt or {}).get('gws') or {}
                staende[e.get('name') or key] = {'n': int(z.get('n') or 0), 'd': float(z.get('d') or 0)}
                z['gws'] = staende   # Zählerstand je Gateway (V3.1.346)
                if not alt or z.get('n', 0) > alt.get('n', 0) or (z.get('n') == alt.get('n') and z.get('zu', 0) > alt.get('zu', 0)):
                    zaehler[z['a']] = z
        for c in komp:
            k, cfg, st = str(c.get('key') or ''), c.get('config') or {}, c.get('status') or {}
            addr = str(cfg.get('addr') or '').lower()
            if not addr:
                continue
            if k.startswith('bthomedevice:'):
                alt = geraete.get(addr)
                zuletzt = zahl(st.get('last_updated_ts')) or 0
                if not alt or zuletzt > alt['zuletzt']:
                    geraete[addr] = {'name': cfg.get('name') or '', 'batterie': zahl(st.get('battery')),
                                     'zuletzt': zuletzt, 'gateway': e.get('name') or key}
            elif k.startswith('bthomesensor:'):
                sensoren.append((addr, cfg.get('obj_id'), st.get('value'), zahl(st.get('last_updated_ts')) or 0))
    werte = {}
    for addr, obj, wert, ts in sensoren:
        w = werte.setdefault(addr, {})
        if obj in w and w[obj][1] >= ts:
            continue
        w[obj] = (wert, ts)
    fenster = {}
    for addr, w in werte.items():
        if BTHOME_FENSTER not in w:
            continue  # kein Fenster-/Türsensor (z. B. Taster oder Bewegungsmelder)
        g = geraete.get(addr, {})
        offen = w[BTHOME_FENSTER][0]
        winkel = zahl(w.get(BTHOME_DREHUNG, (None,))[0])
        batt = g.get('batterie') if g.get('batterie') is not None else zahl(w.get(BTHOME_BATTERIE, (None,))[0])
        zuletzt = max([g.get('zuletzt') or 0] + [ts for _, ts in w.values()])
        fenster[fenster_schluessel(addr)] = {
            'name': g.get('name') or ('Sensor ' + addr[-5:]), 'offen': offen if isinstance(offen, bool) else None,
            'winkel': round(abs(winkel)) if winkel is not None else None,
            'batterie': round(batt) if batt is not None else None,
            'zuletzt': int(zuletzt * 1000) if zuletzt else None, 'gateway': g.get('gateway') or '',
        }
        if addr in zaehler:
            fenster[fenster_schluessel(addr)]['_zaehler'] = zaehler[addr]
    return fenster


# ---------- Öffnungszähler (Shelly-Skript shelly-fensterzaehler.js auf dem Gateway-Plug) ----------
SKRIPT_NAME = 'ecw-fensterzaehler'
SKRIPT_URL = 'https://raw.githubusercontent.com/ECWEGSCHEID/Vereinsverwaltung-Aktuell/main/shelly-fensterzaehler.js'


def zaehler_lesen(ip):
    """KVS-Einträge ecwf_* des Skripts: [{a, n, d, o, auf, zu, l}, …] (leer, wenn das Skript fehlt)."""
    try:
        # V3.1.346: Der Plug liefert die Einträge seitenweise – alle Seiten lesen, sonst fehlen Zähler
        items = []
        for _ in range(20):
            r = rpc(ip, 'KVS.GetMany', dict({'match': 'ecwf_*'}, **({'offset': len(items)} if items else {})), versuche=2)
            teil = r.get('items') or []
            if isinstance(teil, dict):
                teil = [dict(v, key=k) for k, v in teil.items()]
            items += teil
            if not teil or len(items) >= int(r.get('total') or 0):
                break
    except Exception:
        return []
    out = []
    for it in items:
        try:
            z = json.loads(it.get('value') or '')
        except (TypeError, ValueError):
            continue
        if isinstance(z, dict) and z.get('a'):
            z['a'] = str(z['a']).lower()
            out.append(z)
    return out


def oeffnungen_fortschreiben(st, z, jetzt):
    """Heute/Monat/Jahr aus den fortlaufenden Zählern des Skripts. st = Zustand je Sensor (wird verändert)."""
    tag, monat, jahr = perioden(jetzt)
    for feld, wert in (('tag', tag), ('monat', monat), ('jahr', jahr)):
        if st.get(feld) != wert:
            st[feld], st[feld + 'N'], st[feld + 'S'] = wert, 0, 0
            if feld == 'monat':
                st['laengsteS'], st['laengsteAm'] = 0, None
    n, d = int(z.get('n') or 0), float(z.get('d') or 0)
    # V3.1.346: Jeden Plug nur mit seinem eigenen letzten Stand vergleichen. Empfangen mehrere Plugs denselben
    # Sensor und fällt einer kurz aus, entstanden sonst Öffnungen, die es nicht gab.
    basis = st.setdefault('gw', {})
    dn, dd = 0, 0.0
    for gw, w in (z.get('gws') or {'': {'n': n, 'd': d}}).items():
        alt = basis.get(gw)
        if alt is None and 'n' in st and len(basis) == 0 and w['n'] == n:
            alt = {'n': st['n'], 'd': st['d']}       # Umstieg vom bisherigen gemeinsamen Stand
        if alt:                                      # sonst erste Abfrage: nur Startwerte merken
            dn = max(dn, w['n'] - alt['n'] if w['n'] >= alt['n'] else w['n'])   # kleiner: Skript neu aufgespielt
            dd = max(dd, w['d'] - alt['d'] if w['d'] >= alt['d'] else w['d'])
        basis[gw] = dict(w)
    for feld in ('tag', 'monat', 'jahr'):
        st[feld + 'N'] += dn
        st[feld + 'S'] += dd
    zu, auf = int(z.get('zu') or 0), int(z.get('auf') or 0)
    if zu and zu != st.get('zu') and auf and zu >= auf and 'n' in st and zu - auf > (st.get('laengsteS') or 0):
        st['laengsteS'], st['laengsteAm'] = zu - auf, auf * 1000
    st['n'], st['d'], st['zu'] = n, d, zu
    o = int(z.get('o') or 0)
    laufend = max(0, jetzt - o) if o else 0
    return {'heuteN': st['tagN'], 'heuteS': round(st['tagS'] + laufend), 'monatN': st['monatN'],
            'monatS': round(st['monatS'] + laufend), 'jahrN': st['jahrN'], 'jahrS': round(st['jahrS'] + laufend),
            'laengsteS': round(max(st.get('laengsteS') or 0, laufend)),
            'laengsteAm': (o * 1000 if laufend > (st.get('laengsteS') or 0) else st.get('laengsteAm')),
            'letzteAuf': auf * 1000 or None, 'letzteZu': zu * 1000 or None, 'offenSeit': o * 1000 or None,
            'gesamtN': n}


def skript_code():
    pfad = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'shelly-fensterzaehler.js')
    if os.path.exists(pfad):
        with open(pfad, encoding='utf-8') as f:
            return f.read()
    with urllib.request.urlopen(SKRIPT_URL, timeout=20) as r:
        return r.read().decode('utf-8')


def fensterzaehler_installieren():
    """Spielt das Zähl-Skript auf jeden Plug, der Fenster-/Türsensoren empfängt, und startet es."""
    code, fertig = skript_code(), 0
    for key, e in konfig_laden().items():
        if not e.get('ip'):
            continue
        try:
            komp = bthome_komponenten(e['ip'])
        except (ConnectionError, ValueError, AttributeError):
            continue
        if not any(str(c.get('key') or '').startswith('bthomesensor:') and (c.get('config') or {}).get('obj_id') == BTHOME_FENSTER for c in komp):
            continue
        ip, name = e['ip'], e.get('name') or key
        liste = (rpc_post(ip, 'Script.List', {}) or {}).get('scripts') or []
        sid = next((x['id'] for x in liste if x.get('name') == SKRIPT_NAME), None)
        if sid is None:
            sid = rpc_post(ip, 'Script.Create', {'name': SKRIPT_NAME})['id']
        else:
            try:
                rpc_post(ip, 'Script.Stop', {'id': sid})
            except RuntimeError:
                pass
        for i in range(0, len(code), 1000):
            rpc_post(ip, 'Script.PutCode', {'id': sid, 'code': code[i:i + 1000], 'append': i > 0})
        rpc_post(ip, 'Script.SetConfig', {'id': sid, 'config': {'enable': True}})
        rpc_post(ip, 'Script.Start', {'id': sid})
        print(f'{name} ({ip}): Zähl-Skript läuft (Skript {sid})')
        fertig += 1
    print('Fertig.' if fertig else 'Kein Plug mit Fenster-/Türsensor gefunden.',
          'Nach der ersten Öffnung erscheinen die Zahlen in Aktivität Halle › Fenster und Türen.' if fertig else '')


def fenster_zustand(f, jetzt):
    if not f.get('zuletzt') or jetzt - f['zuletzt'] / 1000 > FENSTER_ALT_S or f.get('offen') is None:
        return 'unbekannt'
    if not f['offen']:
        return 'zu'
    return 'gekippt' if (f.get('winkel') or 0) >= GEKIPPT_AB_GRAD else 'offen'


# ---------- Suche im Hallennetz ----------
def eigene_ip():
    s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
    try:
        s.connect(('192.168.178.1', 80))  # es wird nichts gesendet, nur die Route bestimmt
        return s.getsockname()[0]
    finally:
        s.close()


def suchen(netz=None):
    netz = ipaddress.ip_network(netz or (eigene_ip() + '/24'), strict=False)

    def probe(ip):
        try:
            info = geraet_info(str(ip), timeout=3, versuche=2)  # WLAN-Plugs antworten teils langsam
        except ConnectionError:
            return None
        if int(info.get('gen') or 0) < 2:
            return None
        return {'ip': str(ip), 'id': info.get('id'), 'name': info.get('name') or '',
                'modell': info.get('model') or '', 'gen': info.get('gen')}

    with ThreadPoolExecutor(max_workers=64) as pool:
        return [g for g in pool.map(probe, netz.hosts()) if g]


def konfig_laden():
    k = json_laden(KONFIG, {})
    geraete = k.get('geraete') if isinstance(k.get('geraete'), dict) else {}
    sauber = {}
    for key, e in geraete.items():
        if SCHLUESSEL.match(str(key)) and isinstance(e, dict):
            bahn = e.get('bahn')
            typ = 'heizung' if key.startswith('ir') else ('heizung' if e.get('typ') == 'heizung' else 'verbraucher')
            sauber[key] = {'name': str(e.get('name') or key)[:60], 'ip': str(e.get('ip') or ''),
                           'id': str(e.get('id') or ''), 'typ': typ,
                           # Lüftung zählt zu den Verbrauchern, darf aber ausgeschaltet sein (keine Warnung)
                           'art': 'lueftung' if typ == 'verbraucher' and e.get('art') == 'lueftung' else '',
                           'bahn': bahn if typ == 'heizung' and isinstance(bahn, int) and 1 <= bahn <= 4 else None}
    return sauber


def einrichten(netz=None):
    gefunden = suchen(netz)
    alt = konfig_laden()
    neu = {}
    for key, std in STANDARD.items():
        eintrag = dict(alt.get(key) or {'name': std['name'], 'bahn': std['bahn']})
        # zuerst über die Geräte-ID (bleibt gleich), sonst über den Namen im Plug
        treffer = [g for g in gefunden if eintrag.get('id') and g['id'] == eintrag['id']]
        if not treffer:
            treffer = [g for g in gefunden if name_norm(g['name']) in (name_norm(std['name']), name_norm(eintrag.get('name')))]
        if len(treffer) == 1:
            eintrag.update(ip=treffer[0]['ip'], id=treffer[0]['id'])
        neu[key] = eintrag
    for key, e in alt.items():  # weitere, von Hand eingetragene Geräte behalten, IP über ID nachführen
        if key not in neu:
            t = [g for g in gefunden if e.get('id') and g['id'] == e['id']]
            neu[key] = dict(e, ip=t[0]['ip']) if len(t) == 1 else e
    json_speichern(KONFIG, {'geraete': neu})
    print(f'{len(gefunden)} Shelly(s) gefunden:')
    for g in sorted(gefunden, key=lambda g: g['ip']):
        print(f"  {g['ip']:<16} {g['name'] or '(ohne Namen)':<20} {g['modell']} · {g['id']}")
    print('Eingetragen in', KONFIG)
    fehlt = []
    for key, e in neu.items():
        print(f"  {key}: {e['name']:<14} → {e.get('ip') or 'NICHT GEFUNDEN'}" + (f" (Bahn {e['bahn']})" if e.get('bahn') else ''))
        if not e.get('ip'):
            fehlt.append(e['name'])
    if fehlt:
        print('\nNicht gefunden:', ', '.join(fehlt))
        print('Ist der Zeitschalter an? Heißen die Plugs in der Shelly-App genau so?')
        print('Sonst IP-Adresse von Hand in', KONFIG, 'eintragen.')
    return neu


def eintragen(paare):
    k = json_laden(KONFIG, {})
    geraete = k.get('geraete')
    if not isinstance(geraete, dict) or not geraete:
        raise RuntimeError(f'{KONFIG} fehlt oder ist leer – zuerst --einrichten ausführen')
    neu = {key: dict(e) for key, e in geraete.items()}
    for paar in paare:
        key, _, ip = paar.partition('=')
        if key not in WEITERE:
            raise RuntimeError(f'„{key}“ unbekannt – möglich: ' + ', '.join(WEITERE))
        try:
            ip = str(ipaddress.IPv4Address(ip))
        except ValueError:
            raise RuntimeError(f'„{ip}“ ist keine gültige IP-Adresse') from None
        name, art = WEITERE[key]
        try:
            plug = geraet_info(ip)['id']
            regel = rpc(ip, 'Switch.GetConfig', {'id': 0}).get('initial_state')
            an = rpc(ip, 'Switch.GetStatus', {'id': 0}).get('output')
        except ConnectionError:
            raise RuntimeError(f'{name}: unter {ip} antwortet kein Shelly-Stecker') from None
        doppelt = [e.get('name') for kk, e in neu.items() if kk != key and e.get('id') == plug]
        if doppelt:
            raise RuntimeError(f'{name}: Der Stecker {ip} ist schon als „{doppelt[0]}“ eingetragen')
        neu[key] = {'name': name, 'typ': 'verbraucher', 'ip': ip, 'id': plug}
        if art == 'lueftung':
            neu[key]['art'] = art
        print(f'{name}: {ip} · {plug}')
        if regel != 'on':
            print('  ⚠ „Verhalten nach Stromausfall“ steht nicht auf „Ein“ – bitte in der Shelly-App umstellen')
        if an is not True:
            print('  ⚠ Der Stecker ist ausgeschaltet – das Gerät bekommt keinen Strom')
    json_speichern(KONFIG + '.alt', k)
    json_speichern(KONFIG, dict(k, geraete=neu))
    print('Eingetragen in', KONFIG, '· vorherige Fassung in', KONFIG + '.alt')


# ---------- Verbrauch zählen ----------
def verbuchen(z, m, jetzt):
    """Zählerstand eines Plugs fortschreiben. z = Zustand des Plugs (wird verändert)."""
    tag, monat, jahr = perioden(jetzt)
    if z.get('tag') != tag:
        z.update(tag=tag, heuteWh=0.0, betriebHeuteS=0.0)
    if z.get('monat') != monat:
        z.update(monat=monat, monatWh=0.0, betriebMonatS=0.0)
    if z.get('jahr') != jahr:
        z.update(jahr=jahr, jahrWh=0.0)
    verlauf = z.setdefault('verlauf', {})

    if not m.get('online'):
        z['anSeit'] = None
        z['letzteMessung'] = None  # Lücke: keine Betriebszeit über die Offline-Zeit anrechnen
        return
    zaehler = m.get('zaehlerWh')
    if zaehler is not None:
        letzter = z.get('letzterZaehlerWh')
        if not isinstance(letzter, (int, float)):
            delta = 0.0  # erste Messung: nur Startwert merken
        elif zaehler >= letzter:
            delta = zaehler - letzter
        elif zaehler < ZAEHLER_NEUSTART_WH and zaehler < letzter / 2:
            delta = zaehler  # Zähler wirklich auf 0 zurückgesetzt (z. B. Werksreset)
        else:
            delta = 0.0  # Zähler etwas kleiner (z. B. Firmware-Update): kein Verbrauch, nur neuen Stand merken
        # V3.1.298: Plausibilität – mehr als die Höchstleistung des Plugs seit der letzten Zählung ist unmöglich
        seit = jetzt - float(z.get('zaehlerZeit') or (jetzt - 3600))
        # V3.1.311: Zeitspanne auf 30 Min. begrenzt. Ein Plug ohne Strom (Zeitschaltuhr aus) verbraucht nichts;
        # sonst hätte nach langer Pause ein falscher Zählersprung als „möglich“ gegolten (Infrarot Bahn 3, Dezember 2026).
        moeglich = PLUG_MAX_W * min(max(seit, 60), 1800) / 3600 + 5
        if delta > moeglich:
            print(f"⚠ Zählersprung verworfen ({m.get('name') or ''}): {delta:.0f} Wh in {seit / 60:.0f} Min., möglich {moeglich:.0f} Wh",
                  file=sys.stderr)
            delta = 0.0
        delta = max(0.0, delta)
        z['zaehlerZeit'] = jetzt
        for k in ('heuteWh', 'monatWh', 'jahrWh'):
            z[k] = float(z.get(k) or 0) + delta
        verlauf[monat] = float(verlauf.get(monat) or 0) + delta
        z['letzterZaehlerWh'] = zaehler
    for alt in sorted(verlauf)[:-VERLAUF_MONATE]:
        del verlauf[alt]

    laeuft = (m.get('leistung') or 0) >= LAEUFT_AB_W
    letzte = z.get('letzteMessung')
    if laeuft and isinstance(letzte, (int, float)):
        dauer = min(max(0.0, jetzt - letzte), MAX_LUECKE_S)
        z['betriebHeuteS'] = float(z.get('betriebHeuteS') or 0) + dauer
        z['betriebMonatS'] = float(z.get('betriebMonatS') or 0) + dauer
    if laeuft and not z.get('anSeit'):
        z['anSeit'] = jetzt
    elif not laeuft:
        z['anSeit'] = None
    z['letzteMessung'] = jetzt


VERBRAUCHER_STROM_AB_W = 2   # darunter: Gerät zieht gar keinen Strom (aus / Stecker lose)
LUEFTUNG_AB_W = 10           # ab hier läuft die Lüftung (V3.1.295 gemessen: aus 4–8 W, Stufe 1 Anbau 16 W / Theke 12 W, höhere Stufe Theke 67 W)
KOMPRESSOR_AB_W = 25         # ab hier läuft der Kompressor (Anzeige, Elektronik und Licht liegen darunter)


def verbraucher_ueberwachen(z, m, jetzt, art=''):
    """Für Kühlgeräte und Lüftung: wie lange schon ohne Strom bzw. ununterbrochen mit Strom."""
    if not m.get('online'):
        return
    z.setdefault('beobachtetSeit', jetzt)
    w = m.get('leistung') or 0
    if w >= VERBRAUCHER_STROM_AB_W:
        z['letzterStrom'] = jetzt
    if w >= (LUEFTUNG_AB_W if art == 'lueftung' else KOMPRESSOR_AB_W):
        if not z.get('stromSeit'):
            z['stromSeit'] = jetzt
    else:
        z['stromSeit'] = None


def kwh(wh):
    return round(float(wh or 0) / 1000, 3)


def status_bauen(konfig, messungen, zustand, jetzt):
    heiz = {k: e for k, e in konfig.items() if e.get('typ') != 'verbraucher'}
    geraete, summe = {}, {'leistung': 0.0, 'heuteKwh': 0.0, 'monatKwh': 0.0, 'jahrKwh': 0.0,
                          'laufend': 0, 'online': 0, 'gesamt': len(heiz)}
    vsumme = {'leistung': 0.0, 'heuteKwh': 0.0, 'monatKwh': 0.0, 'jahrKwh': 0.0, 'online': 0,
              'gesamt': len(konfig) - len(heiz)}
    verlauf_summe, verlauf_verbraucher = {}, {}
    for key, e in konfig.items():
        m, z = messungen[key], zustand.setdefault(key, {})
        problem = m.get('problem') or ''  # nur echte Probleme (z. B. IP geändert); Heizung aus ist normal
        g = {
            'name': e['name'], 'bahn': e.get('bahn'), 'online': bool(m.get('online')),
            'an': m.get('an') if m.get('online') else None,
            'leistung': round(m['leistung'], 1) if m.get('online') and m.get('leistung') is not None else None,
            'spannung': round(m['spannung'], 1) if m.get('online') and m.get('spannung') is not None else None,
            'temperatur': round(m['temperatur'], 1) if m.get('online') and m.get('temperatur') is not None else None,
            'heuteKwh': kwh(z.get('heuteWh')), 'monatKwh': kwh(z.get('monatWh')), 'jahrKwh': kwh(z.get('jahrWh')),
            'betriebHeuteMin': round(float(z.get('betriebHeuteS') or 0) / 60),
            'betriebMonatMin': round(float(z.get('betriebMonatS') or 0) / 60),
            'anSeit': int(z['anSeit'] * 1000) if z.get('anSeit') else None,
            'problem': problem, 'typ': e.get('typ', 'heizung'), 'art': e.get('art') or '',
        }
        geraete[key] = g
        if g['typ'] == 'verbraucher':
            letzter, seit = z.get('letzterStrom'), z.get('stromSeit')
            basis = letzter if isinstance(letzter, (int, float)) else z.get('beobachtetSeit')
            g['ohneStromMin'] = round((jetzt - basis) / 60) if g['online'] and isinstance(basis, (int, float)) and (g['leistung'] or 0) < VERBRAUCHER_STROM_AB_W else 0
            g['dauerlaufMin'] = round((jetzt - seit) / 60) if g['online'] and isinstance(seit, (int, float)) else 0
            if g['art'] == 'lueftung':
                g['ohneStromMin'] = 0  # ausgeschaltet ist bei der Lüftung normal
            vsumme['online'] += g['online']
            vsumme['leistung'] += g['leistung'] or 0
            for k in ('heuteKwh', 'monatKwh', 'jahrKwh'):
                vsumme[k] += g[k]
            for monat, wh in (z.get('verlauf') or {}).items():
                verlauf_verbraucher[monat] = verlauf_verbraucher.get(monat, 0.0) + wh
            continue
        summe['online'] += g['online']
        summe['laufend'] += (g['leistung'] or 0) >= LAEUFT_AB_W
        summe['leistung'] += g['leistung'] or 0
        for k in ('heuteKwh', 'monatKwh', 'jahrKwh'):
            summe[k] += g[k]
        for monat, wh in (z.get('verlauf') or {}).items():
            verlauf_summe[monat] = verlauf_summe.get(monat, 0.0) + wh
    for k in ('leistung', 'heuteKwh', 'monatKwh', 'jahrKwh'):
        summe[k] = round(summe[k], 3 if k != 'leistung' else 1)
        vsumme[k] = round(vsumme[k], 3 if k != 'leistung' else 1)
    return {
        'verbraucher': vsumme,
        'verlaufVerbraucher': {k: kwh(v) for k, v in sorted(verlauf_verbraucher.items())[-VERLAUF_MONATE:]},
        'geraete': geraete,
        'summe': summe,
        'zeitschalter': 'ein' if summe['online'] else 'aus',
        'monat': perioden(jetzt)[1],
        'tagImMonat': time.localtime(jetzt).tm_mday,
        'verlauf': {k: kwh(v) for k, v in sorted(verlauf_summe.items())[-VERLAUF_MONATE:]},
        'hinweis': '',
    }


def sammeln(zustand, jetzt):
    konfig = konfig_laden()
    if not konfig:
        raise RuntimeError(f'Keine Shellys eingetragen – zuerst  python3 ecw_shelly.py --einrichten  ausführen ({KONFIG})')
    with ThreadPoolExecutor(max_workers=max(1, len(konfig))) as pool:
        messungen = dict(zip(konfig, pool.map(lesen, konfig.values())))
    geraete_zustand = zustand.setdefault('geraete', {})
    for key, m in messungen.items():
        verbuchen(geraete_zustand.setdefault(key, {}), m, jetzt)
        if konfig[key].get('typ') == 'verbraucher':
            verbraucher_ueberwachen(geraete_zustand[key], m, jetzt, konfig[key].get('art'))
    daten = status_bauen(konfig, messungen, geraete_zustand, jetzt)
    try:
        gelesen = set()
        fenster = fenster_lesen(konfig, messungen, gelesen)
        fenster_behalten(fenster, zustand.get('fensterLetzte') or {}, konfig, gelesen)
    except Exception as exc:  # Fenster dürfen die Heizungsmeldung nie verhindern
        print('Fenster-/Türsensoren nicht lesbar:', exc, file=sys.stderr)
        fenster = zustand.get('fensterLetzte') or {}
    if fenster:
        zustand['fensterLetzte'] = fenster
    elif zustand.get('fensterLetzte'):
        fenster = zustand['fensterLetzte']  # Gateway gerade nicht erreichbar: letzten Stand behalten
    stat = zustand.setdefault('fensterStat', {})
    for k, f in fenster.items():
        f['zustand'] = fenster_zustand(f, jetzt)
        z = f.pop('_zaehler', None)
        if z:
            f['statistik'] = oeffnungen_fortschreiben(stat.setdefault(k, {}), z, jetzt)
        elif stat.get(k, {}).get('letzteAnzeige'):
            f['statistik'] = stat[k]['letzteAnzeige']   # Plug kurz nicht erreichbar: letzte Zahlen behalten
        if f.get('statistik'):
            stat.setdefault(k, {})['letzteAnzeige'] = f['statistik']
    daten['fenster'] = {k: {x: v for x, v in f.items() if x != '_zaehler'} for k, f in fenster.items()}
    fenster = daten['fenster']
    daten['fensterOffen'] = sum(1 for f in fenster.values() if f['zustand'] in ('offen', 'gekippt'))
    return konfig, messungen, daten


def ausgabe(daten):
    for key, g in daten['geraete'].items():
        if g.get('typ') == 'verbraucher':
            zust = ('NICHT ERREICHBAR' if not g['online'] else f"{g['leistung']} W · {g['spannung']} V"
                    + (f" · ohne Strom seit {g['ohneStromMin']} Min." if g.get('ohneStromMin') else '')
                    + (f" · läuft seit {g['dauerlaufMin']} Min." if g.get('dauerlaufMin') else ''))
        elif not g['online']:
            zust = 'nicht erreichbar (Zeitschaltuhr abgelaufen?)'
        else:
            zust = ('Plug ein' if g['an'] else 'Plug aus') + f" · {g['leistung']} W · {g['spannung']} V" + \
                   ('' if not g['an'] else ' · heizt' if (g['leistung'] or 0) >= LAEUFT_AB_W else ' · Heizung aus')
        print(f"{g['name']} [{key}]: {zust} · heute {g['heuteKwh']} kWh · Monat {g['monatKwh']} kWh"
              + (f" · ⚠ {g['problem']}" if g['problem'] else ''))
    s = daten['summe']
    print(f"Summe: {s['leistung']} W · {s['laufend']}/{s['gesamt']} laufen · heute {s['heuteKwh']} kWh · "
          f"Monat {s['monatKwh']} kWh · Jahr {s['jahrKwh']} kWh · Zeitschalter {daten['zeitschalter']}")
    for f in (daten.get('fenster') or {}).values():
        print(f"Fenster/Tür {f['name']}: {f['zustand'].upper()}" + (f" ({f['winkel']}°)" if f.get('winkel') else '')
              + (f" · Batterie {f['batterie']} %" if f.get('batterie') is not None else '') + f" · über {f['gateway'] or '?'}")
    v = daten.get('verbraucher') or {}
    if v.get('gesamt'):
        print(f"Zusätzliche Verbraucher: {v['leistung']} W · {v['online']}/{v['gesamt']} erreichbar · heute {v['heuteKwh']} kWh · Monat {v['monatKwh']} kWh")


# ---------- Firebase (über die bestehende Druckserver-Anmeldung) ----------
def fs_wert(v):
    if v is None: return {'nullValue': None}
    if isinstance(v, bool): return {'booleanValue': v}
    if isinstance(v, int): return {'integerValue': str(v)}
    if isinstance(v, float): return {'doubleValue': v}
    if isinstance(v, str): return {'stringValue': v}
    if isinstance(v, list): return {'arrayValue': {'values': [fs_wert(x) for x in v]}}
    if isinstance(v, dict): return {'mapValue': {'fields': {k: fs_wert(x) for k, x in v.items()}}}
    raise TypeError(type(v))


def veroeffentlichen(token, daten):
    from ecw_druckserver import rest, fb
    name = f'projects/{fb.PROJECT}/databases/(default)/documents/technik/shellyStatus'
    rest('POST', ':commit', token, {'writes': [{
        'update': {'name': name, 'fields': {k: fs_wert(v) for k, v in daten.items()}},
        'updateTransforms': [{'fieldPath': 'updatedAt', 'setToServerValue': 'REQUEST_TIME'}]
    }]})


def offene_befehle(token):
    from ecw_druckserver import rest
    q = {'structuredQuery': {
        'from': [{'collectionId': 'shellyBefehle'}],
        'where': {'fieldFilter': {'field': {'fieldPath': 'status'}, 'op': 'EQUAL', 'value': {'stringValue': 'offen'}}},
        'limit': MAX_BEFEHLE}}
    return [x['document'] for x in rest('POST', ':runQuery', token, q) if 'document' in x]


def befehl_status(token, d, status, detail):
    from ecw_druckserver import rest
    rest('POST', ':commit', token, {'writes': [{
        'update': {'name': d['name'], 'fields': {'status': {'stringValue': status}, 'detail': {'stringValue': detail[:200]}}},
        'updateMask': {'fieldPaths': ['status', 'detail']},
        'updateTransforms': [{'fieldPath': 'erledigt', 'setToServerValue': 'REQUEST_TIME'}],
        'currentDocument': {'updateTime': d['updateTime']}
    }]})


def zeit_sekunden(ts):
    from datetime import datetime
    return datetime.fromisoformat(ts.replace('Z', '+00:00')).timestamp()


def befehl_ausfuehren(konfig, f, erstellt, jetzt):
    if jetzt - erstellt > BEFEHL_MAX_ALTER:
        return 'verworfen', 'Befehl zu alt (über 5 Minuten)'
    e = konfig.get(f.get('geraet'))
    if e is None or not e.get('ip'):
        return 'fehler', 'Heizung unbekannt'
    if e.get('typ') == 'verbraucher':
        return 'fehler', f"{e['name']} wird nie geschaltet (nur Messung)"
    if not isinstance(f.get('an'), bool):
        return 'fehler', 'Befehl unvollständig'
    an = f['an']
    try:
        ok, leistung = schalten(e, an)
    except ConnectionError:
        return 'fehler', f"{e['name']} nicht erreichbar – Zeitschaltuhr abgelaufen? Bitte Zeitschaltuhr drücken."
    if not ok:
        return 'fehler', f"{e['name']} hat nicht geschaltet"
    if an and (leistung or 0) < KEIN_STROM_UNTER_W:
        return 'ausgefuehrt', f"{e['name']}: Plug eingeschaltet, Heizung ist an ihrem Schalter aus"
    return 'ausgefuehrt', f"{e['name']} " + ('eingeschaltet' if an else 'ausgeschaltet')


def befehle_verarbeiten(token, konfig, befehle, jetzt):
    from ecw_druckserver import field
    geschaltet = 0
    for d in befehle:
        f = {k: field(v) for k, v in d.get('fields', {}).items()}
        try:
            status, detail = befehl_ausfuehren(konfig, f, zeit_sekunden(d['createTime']), jetzt)
        except Exception as exc:  # pro Befehl melden, nicht abbrechen
            status, detail = 'fehler', 'Shelly: ' + str(exc)
        befehl_status(token, d, status, detail)
        print(f"Befehl {f.get('geraet')} {'ein' if f.get('an') else 'aus'}: {status} – {detail}")
        geschaltet += status == 'ausgefuehrt'
    return geschaltet


def lauf_publish(args):
    from ecw_druckserver import auth_token
    jetzt = time.time()
    zustand = json_laden(ZUSTAND, {})
    konfig, messungen, daten = sammeln(zustand, jetzt)
    token = None
    if args.befehle:
        token = auth_token()
        befehle = offene_befehle(token)
        if befehle and befehle_verarbeiten(token, konfig, befehle, jetzt):
            time.sleep(1)
            jetzt = time.time()
            konfig, messungen, daten = sammeln(zustand, jetzt)  # neuen Zustand gleich mitmelden
    ausgabe(daten)

    # Firebase schonen: Laufen Heizungen oder hat sich etwas geändert, jede Minute melden,
    # sonst höchstens alle 5 Minuten.
    vergleich = json.dumps({**{k: (g['online'], g['an'], g['problem']) for k, g in daten['geraete'].items()},
                            **{k: f['zustand'] for k, f in (daten.get('fenster') or {}).items()}}, sort_keys=True)
    ruhig = daten['summe']['online'] == 0 and vergleich == zustand.get('letzterVergleich')
    if ruhig and jetzt - float(zustand.get('letzteMeldung') or 0) < RUHIG_MELDEN_S:
        json_speichern(ZUSTAND, zustand)
        print('Keine Änderung, alle Plugs offline – nächste Meldung spätestens in 5 Minuten')
        return
    veroeffentlichen(token or auth_token(), daten)
    zustand.update(letzteMeldung=jetzt, letzterVergleich=vergleich)
    json_speichern(ZUSTAND, zustand)
    print('Shelly-Status in Firebase aktualisiert')


def abziehen(angaben):
    """Falsch gezählten Verbrauch herausrechnen, z. B. nach einem Zählersprung: --abziehen kuehl1=11000"""
    zustand = json_laden(ZUSTAND, {})
    json_speichern(ZUSTAND + '.alt', zustand)
    geraete = zustand.get('geraete', {})
    for a in angaben:
        key, _, wert = a.partition('=')
        z = geraete.get(key)
        try:
            wh = float(wert.replace(',', '.'))
        except ValueError:
            wh = -1
        if z is None or wh <= 0:
            print(f'Übersprungen: {a} (Gerät unbekannt oder Wert ungültig; bekannt: {", ".join(sorted(geraete))})')
            continue
        vorher = {k: round(float(z.get(k) or 0)) for k in ('heuteWh', 'monatWh', 'jahrWh')}
        if float(z.get('heuteWh') or 0) >= wh:
            z['heuteWh'] = float(z['heuteWh']) - wh
        for k in ('monatWh', 'jahrWh'):
            z[k] = max(0.0, float(z.get(k) or 0) - wh)
        v = z.get('verlauf') or {}
        if z.get('monat') in v:
            v[z['monat']] = max(0.0, float(v[z['monat']]) - wh)
        nachher = {k: round(float(z.get(k) or 0)) for k in ('heuteWh', 'monatWh', 'jahrWh')}
        print(f'{key}: {wh:.0f} Wh abgezogen · vorher {vorher} · jetzt {nachher}')
    json_speichern(ZUSTAND, zustand)
    print('Gespeichert. Vorherige Fassung in', ZUSTAND + '.alt')


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    mode = ap.add_mutually_exclusive_group(required=True)
    mode.add_argument('--scan', action='store_true')
    mode.add_argument('--einrichten', action='store_true')
    mode.add_argument('--eintragen', nargs='+', metavar='GERÄT=IP')
    mode.add_argument('--dry-run', action='store_true')
    mode.add_argument('--publish', action='store_true')
    mode.add_argument('--fenster', action='store_true', help='nur Fenster-/Türsensoren anzeigen')
    mode.add_argument('--fenster-anlernen', nargs=2, metavar=('MAC', 'NAME'))
    mode.add_argument('--fenster-umbenennen', nargs=2, metavar=('MAC', 'NAME'))
    mode.add_argument('--fensterzaehler-installieren', action='store_true', help='Zähl-Skript auf die Gateway-Plugs spielen')
    mode.add_argument('--abziehen', nargs='+', metavar='GERÄT=WH', help='falsch gezählten Verbrauch abziehen (Monat, Jahr, Verlauf; heute, falls dort enthalten)')
    ap.add_argument('--gateway', default='', help='Plug für --fenster-anlernen (Schlüssel oder Name)')
    ap.add_argument('--befehle', action='store_true', help='offene Schaltbefehle ausführen (nur mit --publish)')
    ap.add_argument('--netz', help='Netz für --scan/--einrichten, z. B. 192.168.178.0/24 (Standard: eigenes Netz)')
    args = ap.parse_args()
    if args.scan:
        gefunden = suchen(args.netz)
        print(f'{len(gefunden)} Shelly(s) gefunden:')
        for g in sorted(gefunden, key=lambda g: g['ip']):
            print(f"  {g['ip']:<16} {g['name'] or '(ohne Namen)':<20} {g['modell']} · {g['id']}")
        return
    if args.einrichten:
        einrichten(args.netz)
        return
    if args.eintragen:
        eintragen(args.eintragen)
        return
    if args.publish:
        lauf_publish(args)
        return
    if args.abziehen:
        abziehen(args.abziehen)
        return
    if args.fensterzaehler_installieren:
        fensterzaehler_installieren()
        return
    if args.fenster_umbenennen:
        fenster_umbenennen(*args.fenster_umbenennen)
        return
    if args.fenster_anlernen:
        fenster_anlernen(args.fenster_anlernen[0], args.fenster_anlernen[1], args.gateway)
        return
    if args.fenster:
        konfig = konfig_laden()
        with ThreadPoolExecutor(max_workers=max(1, len(konfig))) as pool:
            messungen = dict(zip(konfig, pool.map(lesen, konfig.values())))
        fenster, jetzt = fenster_lesen(konfig, messungen), time.time()
        erreichbar = [e.get('name') or k for k, e in konfig.items() if messungen[k].get('online')]
        print('Erreichbare Plugs (mögliche Gateways):', ', '.join(erreichbar) or 'keine')
        if not fenster:
            print('Keine Fenster-/Türsensoren gefunden. In der Shelly-App beim Sensor unter „Gateways“ einen dieser Plugs anhaken.')
        for f in fenster.values():
            alter = round((jetzt - f['zuletzt'] / 1000) / 60) if f.get('zuletzt') else None
            print(f"  {f['name']}: {fenster_zustand(f, jetzt).upper()} · Winkel {f['winkel']}° · Batterie {f['batterie']} % · "
                  f"über {f['gateway']} · letzte Meldung vor {alter} Min.")
        return
    # --dry-run: Zählerstände nicht fortschreiben, nur anzeigen
    zustand = json_laden(ZUSTAND, {})
    _, _, daten = sammeln(zustand, time.time())
    ausgabe(daten)
    print('Test: keine Firebase-Änderung, keine Befehle, Zählerstände nicht gespeichert')


if __name__ == '__main__':
    try:
        main()
    except Exception as exc:
        print('Shelly fehlgeschlagen:', exc, file=sys.stderr)
        raise SystemExit(1)
