#!/usr/bin/env python3
"""EC Wegscheid · Öffnungstage-Statistik der Halle (ECWDRUCKSERVER).

Prüft jede Minute, ob die Halle geöffnet ist, und zählt Minuten je Tag:
  Halle geöffnet = mindestens ein Bahnlicht an ODER ein StockTV an ODER eine
                   Infrarotheizung heizt (ab 100 W).
StockTV zählt mit, weil im Sommer tagsüber weder Licht noch Heizung laufen;
die StockTVs schalten sich nach 2,5 Stunden selbst ab.

Quellen (werden von den anderen Diensten am Pi alle 1–5 Minuten nach Firebase gemeldet):
  technik/lichtStatus  (ecw-lichtstatus, Casambi)
  technik/stockTvStatus (ecw-stocktv-status, Ping der StockTV-Raspberrys)
  technik/shellyStatus (ecw-shelly, Infrarotheizungen)
Eine Quelle, die nicht aktuell ist (Dienst steht), zählt als „aus“.

Ergebnis je Jahr in Firebase: statistik/oeffnung-JJJJ
  tage: {'MM-TT': {m: Minuten offen, von: 'HH:MM', bis: 'HH:MM',
                   l: [Minuten Licht Bahn 1..4], t: [StockTV 1..4], h: [Heizung 1..4],
                   w: Minuten Whiteboard an (zählt nicht zur Öffnung)}}
  offeneTage (Tage mit mindestens 15 Minuten), stunden, updatedAt
Lokal: ~/.ecw_oeffnung_zustand.json (wird bei jedem Lauf fortgeschrieben).

  --dry-run   Quellen lesen und anzeigen, nichts speichern
  --publish   zählen und nach Firebase schreiben (läuft über ecw-oeffnung.timer)
"""
import argparse
import json
import os
import sys
import time
from datetime import datetime

sys.path.insert(0, '/home/administrator')

ZUSTAND = os.path.expanduser('~/.ecw_oeffnung_zustand.json')
FRISCH_S = {'licht': 330, 'tv': 180, 'heizung': 420, 'whiteboard': 330}
HEIZT_AB_W = 100
MAX_SCHRITT_S = 180          # fehlt ein Lauf, höchstens so viel Zeit anrechnen
OFFEN_AB_MIN = 15            # ab so vielen Minuten zählt ein Tag als Öffnungstag
MELDEN_OFFEN_S = 300         # während geöffnet: höchstens alle 5 Minuten nach Firebase
MELDEN_RUHE_S = 1800         # geschlossen: höchstens alle 30 Minuten


def json_laden(pfad, standard):
    try:
        with open(pfad, encoding='utf-8') as f:
            d = json.load(f)
        return d if isinstance(d, type(standard)) else standard
    except (OSError, ValueError):
        return standard


def json_speichern(pfad, daten):
    tmp = pfad + '.tmp'
    with open(tmp, 'w', encoding='utf-8') as f:
        json.dump(daten, f, ensure_ascii=False)
    os.chmod(tmp, 0o600)
    os.replace(tmp, pfad)


def alter_s(felder):
    ts = (felder.get('updatedAt') or {}).get('timestampValue')
    if not ts:
        return None
    return time.time() - datetime.fromisoformat(ts.replace('Z', '+00:00')).timestamp()


def lesen(token):
    """Liefert {'licht': [b1..b4], 'tv': [...], 'heizung': [...]} mit True/False, plus Hinweise."""
    from ecw_druckserver import doc, field
    ergebnis, hinweise = {}, []
    for quelle, pfad in (('licht', 'technik/lichtStatus'), ('tv', 'technik/stockTvStatus'),
                         ('heizung', 'technik/shellyStatus')):
        bahnen = [False] * 4
        try:
            felder = doc(pfad, token).get('fields', {})
        except Exception as exc:  # Quelle fehlt: zählt als aus
            hinweise.append(f'{quelle}: nicht lesbar ({type(exc).__name__})')
            ergebnis[quelle] = bahnen
            continue
        alter = alter_s(felder)
        if alter is None or alter > FRISCH_S[quelle] or alter < -60:
            hinweise.append(f'{quelle}: nicht aktuell' + (f' ({alter:.0f} s)' if alter is not None else ''))
            ergebnis[quelle] = bahnen
            continue
        if quelle == 'licht':
            gruppen = field(felder.get('gruppen', {'nullValue': None})) or {}
            for n in range(1, 5):
                g = gruppen.get(f'licht{n}') or {}
                bahnen[n - 1] = isinstance(g.get('an'), (int, float)) and g['an'] > 0
        elif quelle == 'tv':
            anz = field(felder.get('anzeigen', {'nullValue': None})) or {}
            # V3.1.310: Der Raspberry läuft, solange der Schalter an ist. Gibt es eine Betriebsmeldung,
            # zählt die Bahn nur, wenn wirklich gespielt wird (Fernseher an oder Taste vor ≤ 30 Min.).
            betrieb = field(felder.get('betrieb', {'nullValue': None})) or {}
            for n in range(1, 5):
                b = betrieb.get(str(n))
                bahnen[n - 1] = anz.get(str(n)) is True and (not isinstance(b, dict) or b.get('inBetrieb') is True)
        else:
            geraete = field(felder.get('geraete', {'nullValue': None})) or {}
            for g in geraete.values():
                b = g.get('bahn') if isinstance(g, dict) else None
                if isinstance(b, int) and 1 <= b <= 4 and g.get('online') and (g.get('leistung') or 0) >= HEIZT_AB_W:
                    bahnen[b - 1] = True
        ergebnis[quelle] = bahnen
    # V3.1.298: Laufzeit des Whiteboards (zählt nicht zur Öffnung der Halle): Netzwerk-Ping oder Lebenszeichen des Programms
    ergebnis['whiteboard'] = False
    try:
        felder = doc('technik/stockTvStatus', token).get('fields', {})
        a = alter_s(felder)
        anz = field(felder.get('anzeigen', {'nullValue': None})) or {}
        if a is not None and -60 <= a <= FRISCH_S['tv'] and anz.get('whiteboard') is True:
            ergebnis['whiteboard'] = True
        if not ergebnis['whiteboard']:
            f = doc('technik/whiteboardStatus', token).get('fields', {})
            ts = (f.get('zuletztAktiv') or {}).get('timestampValue')
            if ts and -60 <= time.time() - datetime.fromisoformat(ts.replace('Z', '+00:00')).timestamp() <= FRISCH_S['whiteboard']:
                ergebnis['whiteboard'] = True
    except Exception as exc:
        hinweise.append(f'whiteboard: nicht lesbar ({type(exc).__name__})')
    return ergebnis, hinweise


def leerer_tag():
    return {'m': 0.0, 'von': '', 'bis': '', 'l': [0.0] * 4, 't': [0.0] * 4, 'h': [0.0] * 4}


def zaehlen(zustand, quellen, jetzt):
    """Minuten seit dem letzten Lauf dem heutigen Tag gutschreiben. Gibt True zurück, wenn offen."""
    letzter = zustand.get('letzterLauf')
    schritt = 60.0 if not isinstance(letzter, (int, float)) else min(max(0.0, jetzt - letzter), MAX_SCHRITT_S)
    zustand['letzterLauf'] = jetzt
    t = time.localtime(jetzt)
    jahr, tag, uhr = time.strftime('%Y', t), time.strftime('%m-%d', t), time.strftime('%H:%M', t)
    tage = zustand.setdefault('jahre', {}).setdefault(jahr, {})
    d = tage.setdefault(tag, leerer_tag())
    minuten = schritt / 60.0
    offen = any(any(quellen[q]) for q in ('licht', 'tv', 'heizung'))
    if offen:
        d['m'] += minuten
        d['von'] = d['von'] or uhr
        d['bis'] = uhr
    for q, k in (('licht', 'l'), ('tv', 't'), ('heizung', 'h')):
        for i, an in enumerate(quellen[q]):
            if an:
                d[k][i] += minuten
    if quellen.get('whiteboard'):
        d['w'] = float(d.get('w') or 0) + minuten
    # nur aktuelles und Vorjahr lokal behalten (Firebase hat alle Jahre)
    for alt in sorted(zustand['jahre'])[:-2]:
        del zustand['jahre'][alt]
    return offen, jahr


def jahresdokument(jahr, tage):
    rund = lambda xs: [int(round(x)) for x in xs]
    out = {tag: {'m': int(round(d['m'])), 'von': d['von'], 'bis': d['bis'],
                 'l': rund(d['l']), 't': rund(d['t']), 'h': rund(d['h']), 'w': int(round(d.get('w') or 0))}
           for tag, d in sorted(tage.items())}
    offene = sum(1 for d in out.values() if d['m'] >= OFFEN_AB_MIN)
    stunden = round(sum(d['m'] for d in out.values()) / 60, 1)
    return {'jahr': int(jahr), 'tage': out, 'offeneTage': offene, 'stunden': stunden, 'offenAbMinuten': OFFEN_AB_MIN}


def fs_wert(v):
    if v is None: return {'nullValue': None}
    if isinstance(v, bool): return {'booleanValue': v}
    if isinstance(v, int): return {'integerValue': str(v)}
    if isinstance(v, float): return {'doubleValue': v}
    if isinstance(v, str): return {'stringValue': v}
    if isinstance(v, list): return {'arrayValue': {'values': [fs_wert(x) for x in v]}}
    if isinstance(v, dict): return {'mapValue': {'fields': {k: fs_wert(x) for k, x in v.items()}}}
    raise TypeError(type(v))


def veroeffentlichen(token, jahr, daten):
    from ecw_druckserver import rest, fb
    name = f'projects/{fb.PROJECT}/databases/(default)/documents/statistik/oeffnung-{jahr}'
    rest('POST', ':commit', token, {'writes': [{
        'update': {'name': name, 'fields': {k: fs_wert(v) for k, v in daten.items()}},
        'updateTransforms': [{'fieldPath': 'updatedAt', 'setToServerValue': 'REQUEST_TIME'}]
    }]})


def anzeigen(quellen, hinweise):
    zeichen = lambda xs: ' '.join(f'{i + 1}:{"an" if x else "aus"}' for i, x in enumerate(xs))
    print('Licht   ', zeichen(quellen['licht']))
    print('StockTV ', zeichen(quellen['tv']))
    print('Heizung ', zeichen(quellen['heizung']))
    print('Whiteboard', 'an' if quellen.get('whiteboard') else 'aus', '(zählt nicht zur Öffnung)')
    offen = any(any(quellen[q]) for q in ('licht', 'tv', 'heizung'))
    print('Halle:', 'GEÖFFNET' if offen else 'geschlossen')
    for h in hinweise:
        print('Hinweis:', h)


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    modus = ap.add_mutually_exclusive_group(required=True)
    modus.add_argument('--dry-run', action='store_true')
    modus.add_argument('--publish', action='store_true')
    args = ap.parse_args()
    from ecw_druckserver import auth_token
    token = auth_token()
    quellen, hinweise = lesen(token)
    anzeigen(quellen, hinweise)
    if args.dry_run:
        print('Test: nichts gespeichert')
        return
    jetzt = time.time()
    zustand = json_laden(ZUSTAND, {})
    tag_vorher = zustand.get('letzterTag')
    offen, jahr = zaehlen(zustand, quellen, jetzt)
    heute = time.strftime('%Y-%m-%d', time.localtime(jetzt))
    faellig = MELDEN_OFFEN_S if offen else MELDEN_RUHE_S
    neuer_tag = tag_vorher != heute
    if neuer_tag and tag_vorher and tag_vorher[:4] != jahr:
        # Jahreswechsel: das alte Jahr noch einmal vollständig melden
        alt = tag_vorher[:4]
        if alt in zustand['jahre']:
            veroeffentlichen(token, alt, jahresdokument(alt, zustand['jahre'][alt]))
    if neuer_tag or offen != zustand.get('warOffen') or jetzt - float(zustand.get('letzteMeldung') or 0) >= faellig:
        daten = jahresdokument(jahr, zustand['jahre'][jahr])
        veroeffentlichen(token, jahr, daten)
        zustand['letzteMeldung'] = jetzt
        print(f"Statistik {jahr} gemeldet: {daten['offeneTage']} Öffnungstage, {daten['stunden']} Stunden")
    zustand.update(letzterTag=heute, warOffen=offen)
    json_speichern(ZUSTAND, zustand)
    d = zustand['jahre'][jahr][heute[5:]]
    print(f"Heute: {d['m']:.0f} Minuten geöffnet" + (f" ({d['von']}–{d['bis']})" if d['von'] else ''))


if __name__ == '__main__':
    try:
        main()
    except Exception as exc:
        print('Öffnungsstatistik fehlgeschlagen:', exc, file=sys.stderr)
        raise SystemExit(1)
