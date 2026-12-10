#!/usr/bin/env python3
"""EC Wegscheid · Homematic IP (Access Point) für „Aktivität Halle“.

Liest Anbau, Küche, Toiletten und Theke (Heizungsgruppen) und den Gerätezustand und
schreibt sie nach Firebase (technik/homematicStatus). Mit --befehle werden
freigegebene Befehle aus heizungBefehle ausgeführt (Soll-Temperatur, Boost).

  --dry-run            nur lesen und anzeigen, keine Firebase-Änderung
  --publish            Status nach Firebase schreiben
  --publish --befehle  zusätzlich offene Befehle ausführen

Schonender Abruf (gegen „Drosselung REST aktiv“ der Homematic-Cloud):
  Der Dienst läuft weiter jede Minute, fragt die Homematic-Cloud aber nur ab,
  wenn ein Heizungsbefehl wartet oder der letzte Status älter als 20 Minuten ist.
  Offene Befehle werden nur in Firebase nachgesehen (kostet keine Homematic-Abfrage).
  Schlägt die Homematic-Abfrage fehl (z. B. Drosselung), pausiert der Dienst
  5 → 10 → 20 → 40 → 60 Minuten und meldet das in „Aktivität Halle“.

Homematic-Zugang: config.ini aus hmip_generate_auth_token in
~/.homematicip-rest-api/config.ini (chmod 600). Nie ins Repository legen.
Schnittstelle: Bibliothek „homematicip“ (inoffiziell, Cloud des Access Points).
"""
import argparse
import json
import os
import sys
import time

sys.path.insert(0, '/home/administrator')

# Raumname in der Homematic-App -> Schlüssel in Firebase
RAEUME = {'Anbau': 'anbau', 'Küche': 'kueche', 'Toiletten': 'toiletten', 'Theke': 'theke'}
# Räume, die fehlen dürfen, ohne als Fehler gemeldet zu werden
OPTIONAL = set()
SOLL_MIN, SOLL_MAX = 5.0, 22.0
BEFEHL_MAX_ALTER = 600  # Sekunden; ältere Befehle werden verworfen
MAX_BEFEHLE = 10
STATUS_INTERVALL = 1200         # Sekunden zwischen zwei Statusabrufen ohne Befehl (20 Min., schont die Cloud)
PAUSE_MIN, PAUSE_MAX = 300, 3600  # Pause nach Fehlern (Sekunden), verdoppelt sich je Fehler
ZUSTAND = os.path.expanduser('~/.ecw_homematic_zustand.json')


def zustand_laden():
    try:
        with open(ZUSTAND, encoding='utf-8') as f:
            z = json.load(f)
        return z if isinstance(z, dict) else {}
    except (OSError, ValueError):
        return {}


def zustand_speichern(z):
    tmp = ZUSTAND + '.tmp'
    with open(tmp, 'w', encoding='utf-8') as f:
        json.dump(z, f)
    os.replace(tmp, ZUSTAND)


def uhrzeit(ts):
    return time.strftime('%H:%M', time.localtime(ts))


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


def hinweis_veroeffentlichen(token, hinweis, pause_bis):
    """Nur Hinweis und Pause ändern, Raumwerte bleiben stehen."""
    from ecw_druckserver import rest, fb
    name = f'projects/{fb.PROJECT}/databases/(default)/documents/technik/homematicStatus'
    rest('POST', ':commit', token, {'writes': [{
        'update': {'name': name, 'fields': {'hinweis': fs_wert(hinweis), 'pauseBis': fs_wert(pause_bis)}},
        'updateMask': {'fieldPaths': ['hinweis', 'pauseBis']}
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


def befehle_verarbeiten(token, gruppen, befehle):
    from ecw_druckserver import field
    ausgefuehrt = 0
    for d in befehle:
        f = {k: field(v) for k, v in d.get('fields', {}).items()}
        try:
            status, detail = befehl_ausfuehren(gruppen, f, zeit_sekunden(d['createTime']))
        except Exception as exc:  # Homematic-Fehler pro Befehl melden, nicht abbrechen
            status, detail = 'fehler', 'Homematic: ' + str(exc)
        befehl_status(token, d, status, detail)
        print(f"Befehl {f.get('raum')} {f.get('art')} {f.get('wert')}: {status} – {detail}")
        ausgefuehrt += status == 'ausgefuehrt'
    return ausgefuehrt


def befehle_ablehnen(token, befehle, detail):
    for d in befehle:
        try:
            befehl_status(token, d, 'fehler', detail)
        except Exception as exc:
            print('Befehl konnte nicht quittiert werden:', exc, file=sys.stderr)


def ausgabe(daten):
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


def lauf_publish(args):
    from ecw_druckserver import auth_token
    jetzt = time.time()
    z = zustand_laden()
    token = auth_token()
    befehle = offene_befehle(token) if args.befehle else []

    pause_bis = float(z.get('pauseBis') or 0)
    if jetzt < pause_bis:
        if befehle:
            befehle_ablehnen(token, befehle, f'Homematic-Cloud pausiert bis {uhrzeit(pause_bis)} Uhr – bitte danach erneut senden')
        print(f'Pause bis {uhrzeit(pause_bis)} Uhr – keine Homematic-Abfrage')
        return

    if not befehle and jetzt - float(z.get('letzterStatus') or 0) < STATUS_INTERVALL:
        print('Kein Befehl, Status noch aktuell – keine Homematic-Abfrage')
        return

    try:
        home, gruppen, daten = sammeln()
        if befehle and befehle_verarbeiten(token, gruppen, befehle):
            time.sleep(3)  # neuen Zustand nach Befehl gleich mit veröffentlichen (ohne neue Anmeldung)
            home.get_current_state()
            gruppen = heizgruppen(home)
            daten['raeume'] = {k: raum_status(g) for k, g in gruppen.items()}
    except Exception as exc:
        fehler = int(z.get('fehler') or 0) + 1
        pause = min(PAUSE_MAX, PAUSE_MIN * 2 ** (fehler - 1))
        z.update(fehler=fehler, pauseBis=jetzt + pause, letzterFehler=str(exc)[:300])
        zustand_speichern(z)
        text = str(exc)
        grund = 'Drosselung durch die Homematic-Cloud' if any(w in text.lower() for w in ('drossel', 'throttl', '429', '418', 'teapot', 'too many')) else 'Homematic-Cloud nicht erreichbar'
        hinweis = f'{grund} – nächster Versuch {uhrzeit(jetzt + pause)} Uhr'
        print(hinweis + ':', text, file=sys.stderr)
        befehle_ablehnen(token, [d for d in befehle], f'{grund} – bitte nach {uhrzeit(jetzt + pause)} Uhr erneut senden')
        try:
            hinweis_veroeffentlichen(token, hinweis, int((jetzt + pause) * 1000))
        except Exception as e2:
            print('Hinweis nicht veröffentlicht:', e2, file=sys.stderr)
        return

    ausgabe(daten)
    daten['hinweis'] = ''
    daten['pauseBis'] = None
    veroeffentlichen(token, daten)
    zustand_speichern({'letzterStatus': jetzt, 'fehler': 0, 'pauseBis': 0})
    print('Homematic-Status in Firebase aktualisiert')


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    mode = ap.add_mutually_exclusive_group(required=True)
    mode.add_argument('--dry-run', action='store_true')
    mode.add_argument('--publish', action='store_true')
    ap.add_argument('--befehle', action='store_true', help='offene Heizungsbefehle ausführen (nur mit --publish)')
    args = ap.parse_args()
    if args.publish:
        lauf_publish(args)
        return
    home, gruppen, daten = sammeln()
    ausgabe(daten)
    print('Test: keine Firebase-Änderung, keine Befehle')


if __name__ == '__main__':
    try:
        main()
    except Exception as exc:
        print('Homematic fehlgeschlagen:', exc, file=sys.stderr)
        raise SystemExit(1)
