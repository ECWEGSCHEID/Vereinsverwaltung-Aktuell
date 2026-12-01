#!/usr/bin/env python3
"""EC Wegscheid · Homematic IP (Access Point) für „Aktivität Halle“.

Liest Anbau, Küche, Toiletten und – falls vorhanden – Theke (Heizungsgruppen) und den Gerätezustand und
schreibt sie nach Firebase (technik/homematicStatus). Mit --befehle werden
freigegebene Befehle aus heizungBefehle ausgeführt (Soll-Temperatur, Boost).

  --dry-run            nur lesen und anzeigen, keine Firebase-Änderung
  --publish            Status nach Firebase schreiben
  --publish --befehle  zusätzlich offene Befehle ausführen

Homematic-Zugang: config.ini aus hmip_generate_auth_token in
~/.homematicip-rest-api/config.ini (chmod 600). Nie ins Repository legen.
Schnittstelle: Bibliothek „homematicip“ (inoffiziell, Cloud des Access Points).
"""
import argparse
import sys
import time

sys.path.insert(0, '/home/administrator')

# Raumname in der Homematic-App -> Schlüssel in Firebase
RAEUME = {'Anbau': 'anbau', 'Küche': 'kueche', 'Toiletten': 'toiletten', 'Theke': 'theke'}
# Räume, die fehlen dürfen, ohne als Fehler gemeldet zu werden
OPTIONAL = {'theke'}
SOLL_MIN, SOLL_MAX = 5.0, 22.0
BEFEHL_MAX_ALTER = 600  # Sekunden; ältere Befehle werden verworfen
MAX_BEFEHLE = 10


def lade_home():
    import homematicip
    from homematicip.home import Home
    config = homematicip.find_and_load_config_file()
    if config is None:
        raise RuntimeError('Homematic config.ini nicht gefunden (hmip_generate_auth_token ausführen)')
    home = Home()
    home.init(config.access_point, config.auth_token)
    home.get_current_state()
    return home


def heizgruppen(home):
    gruppen = {}
    for g in getattr(home, 'groups', []) or []:
        if getattr(g, 'groupType', '') != 'HEATING':
            continue
        key = RAEUME.get(str(getattr(g, 'label', '')).strip())
        if key:
            gruppen[key] = g
    return gruppen


def zahl(v):
    return float(v) if isinstance(v, (int, float)) and not isinstance(v, bool) else None


def raum_status(g):
    ventil = zahl(getattr(g, 'valvePosition', None))
    return {
        'name': str(getattr(g, 'label', '')),
        'ist': zahl(getattr(g, 'actualTemperature', None)),
        'soll': zahl(getattr(g, 'setPointTemperature', None)),
        'luftfeuchte': zahl(getattr(g, 'humidity', None)),
        'ventil': round(ventil * 100) if ventil is not None else None,
        'fensterOffen': str(getattr(g, 'windowState', '') or '') in ('OPEN', 'TILTED'),
        'boost': bool(getattr(g, 'boostMode', False)),
        'modus': str(getattr(g, 'controlMode', '') or ''),
        'erreichbar': not bool(getattr(g, 'unreach', False)),
    }


def geraete_status(home):
    devices = list(getattr(home, 'devices', []) or [])
    label = lambda d: str(getattr(d, 'label', '') or getattr(d, 'id', ''))[:60]
    return {
        'gesamt': len(devices),
        'nichtErreichbar': sorted(label(d) for d in devices if getattr(d, 'unreach', False))[:30],
        'batterieLeer': sorted(label(d) for d in devices if getattr(d, 'lowBat', False))[:30],
    }


def kontakte(home):
    # Türkontakte (Küche, Theke): alle Geräte mit Öffnungszustand (windowState)
    out = []
    for d in getattr(home, 'devices', []) or []:
        zustand = getattr(d, 'windowState', None)
        if zustand is None:
            continue
        out.append({'name': str(getattr(d, 'label', '') or getattr(d, 'id', ''))[:60],
                    'offen': str(zustand) in ('OPEN', 'TILTED'),
                    'gekippt': str(zustand) == 'TILTED',
                    'erreichbar': not bool(getattr(d, 'unreach', False))})
    return sorted(out, key=lambda k: k['name'])[:20]


def sammeln():
    home = lade_home()
    gruppen = heizgruppen(home)
    fehlend = [n for n, k in RAEUME.items() if k not in gruppen and k not in OPTIONAL]
    return home, gruppen, {
        'raeume': {k: raum_status(g) for k, g in gruppen.items()},
        'geraete': geraete_status(home),
        'kontakte': kontakte(home),
        'fehlendeRaeume': fehlend,
    }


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
    name = f'projects/{fb.PROJECT}/databases/(default)/documents/technik/homematicStatus'
    fields = {k: fs_wert(v) for k, v in daten.items()}
    rest('POST', ':commit', token, {'writes': [{
        'update': {'name': name, 'fields': fields},
        'updateTransforms': [{'fieldPath': 'updatedAt', 'setToServerValue': 'REQUEST_TIME'}]
    }]})


def offene_befehle(token):
    from ecw_druckserver import rest
    q = {'structuredQuery': {
        'from': [{'collectionId': 'heizungBefehle'}],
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


def befehl_ausfuehren(gruppen, f, erstellt):
    if time.time() - erstellt > BEFEHL_MAX_ALTER:
        return 'verworfen', 'Befehl zu alt (über 10 Minuten)'
    g = gruppen.get(f.get('raum'))
    if g is None:
        return 'fehler', 'Raum unbekannt'
    if f.get('art') == 'soll':
        wert = f.get('wert')
        if not isinstance(wert, (int, float)) or isinstance(wert, bool):
            return 'fehler', 'Soll-Temperatur fehlt'
        wert = round(float(wert) * 2) / 2
        if not SOLL_MIN <= wert <= SOLL_MAX:
            return 'fehler', f'Soll-Temperatur nur {SOLL_MIN:g}–{SOLL_MAX:g} °C'
        g.set_point_temperature(wert)
        return 'ausgefuehrt', f'Soll-Temperatur {wert:g} °C gesetzt'
    if f.get('art') == 'boost':
        an = f.get('wert') is True
        g.set_boost(an)
        return 'ausgefuehrt', 'Boost ' + ('eingeschaltet' if an else 'ausgeschaltet')
    return 'fehler', 'Befehl unbekannt'


def befehle_verarbeiten(token, gruppen):
    from ecw_druckserver import field
    ausgefuehrt = 0
    for d in offene_befehle(token):
        f = {k: field(v) for k, v in d.get('fields', {}).items()}
        try:
            status, detail = befehl_ausfuehren(gruppen, f, zeit_sekunden(d['createTime']))
        except Exception as exc:  # Homematic-Fehler pro Befehl melden, nicht abbrechen
            status, detail = 'fehler', 'Homematic: ' + str(exc)
        befehl_status(token, d, status, detail)
        print(f"Befehl {f.get('raum')} {f.get('art')} {f.get('wert')}: {status} – {detail}")
        ausgefuehrt += status == 'ausgefuehrt'
    return ausgefuehrt


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    mode = ap.add_mutually_exclusive_group(required=True)
    mode.add_argument('--dry-run', action='store_true')
    mode.add_argument('--publish', action='store_true')
    ap.add_argument('--befehle', action='store_true', help='offene Heizungsbefehle ausführen (nur mit --publish)')
    args = ap.parse_args()
    home, gruppen, daten = sammeln()
    for k, r in daten['raeume'].items():
        print(f"{r['name']}: Ist {r['ist']} °C · Soll {r['soll']} °C · Feuchte {r['luftfeuchte']} % · "
              f"Ventil {r['ventil']} % · Tür/Fenster {'offen' if r['fensterOffen'] else 'zu'} · Boost {'an' if r['boost'] else 'aus'}")
    if daten['fehlendeRaeume']:
        print('Nicht gefunden (Raumname in der App prüfen):', ', '.join(daten['fehlendeRaeume']))
    for k in daten['kontakte']:
        print(f"Kontakt {k['name']}: {'gekippt' if k['gekippt'] else 'offen' if k['offen'] else 'zu'}"
              + ('' if k['erreichbar'] else ' (nicht erreichbar)'))
    gd = daten['geraete']
    print(f"Geräte: {gd['gesamt']} · nicht erreichbar: {', '.join(gd['nichtErreichbar']) or 'keine'}"
          f" · Batterie leer: {', '.join(gd['batterieLeer']) or 'keine'}")
    if not args.publish:
        print('Test: keine Firebase-Änderung, keine Befehle')
        return
    from ecw_druckserver import auth_token
    token = auth_token()
    if args.befehle and befehle_verarbeiten(token, gruppen):
        time.sleep(3)  # neuen Zustand nach Befehl gleich mit veröffentlichen
        home, gruppen, daten = sammeln()
    veroeffentlichen(token, daten)
    print('Homematic-Status in Firebase aktualisiert')


if __name__ == '__main__':
    try:
        main()
    except Exception as exc:
        print('Homematic fehlgeschlagen:', exc, file=sys.stderr)
        raise SystemExit(1)
