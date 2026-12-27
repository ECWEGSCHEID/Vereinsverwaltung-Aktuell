#!/usr/bin/env python3
"""EC Wegscheid · WhatsApp-Meldungen aus der Halle (ECWDRUCKSERVER -> Vereinshandy).

Läuft jede Minute über ecw-meldungen.timer und ruft bei Bedarf den MacroDroid-Webhook
des Vereinshandys auf. Das Handy schickt den Text dann in die Hallentechnik-Gruppe.

  1. Kühlgerät ohne Strom: Zieht ein Gerät 2 Stunden lang keinen Strom oder ist sein
     Shelly-Stecker so lange nicht erreichbar, kommt EINE Meldung. Kommt der Strom vorher
     wieder, kommt keine. Nach einer Meldung folgt eine Entwarnung.
  2. Monatsbericht: am 1. jedes Monats ab 8 Uhr die Energiekosten des Vormonats mit
     kWh, Betriebsstunden und Euro für Hallenheizung, Kühlgeräte, Lüftung und Beleuchtung.
     Stunden sind Gerätestunden (2 Heizungen je 1 Stunde = 2 Stunden), bei den
     Kühlgeräten Kompressorlaufzeit, beim Licht Stunden je Bahn aus der Öffnungsstatistik.
     Das Licht hat noch keinen Stromzähler: Stunden und „Kosten folgen“.

Liest nur die Dateien von ecw_shelly.py und ecw_oeffnung.py (beide müssen laufen) und den Strompreis aus Firebase.
Schaltet nichts und schreibt nichts nach Firebase.

  --einrichten   Webhook-Adresse eingeben (wird nur am Pi gespeichert, ~/.ecw-meldungen.json)
  --test         Testnachricht verschicken
  --bericht      Monatsbericht nur anzeigen; Vormonat oder z. B. --monat 2026-12
  --test-bericht Zwischenstand des laufenden Monats als TEST in die Gruppe schicken
  --dry-run      Stand anzeigen, nichts verschicken, nichts speichern
  --senden       Normalbetrieb (Timer)

Die Webhook-Adresse ist wie ein Passwort: nie in GitHub oder in einen Chat stellen.
"""
import argparse
import os
import re
import sys
import time
import urllib.error
import urllib.parse
import urllib.request

sys.path.insert(0, '/home/administrator')
import ecw_shelly as sh

KONFIG = os.path.expanduser('~/.ecw-meldungen.json')
ZUSTAND = os.path.expanduser('~/.ecw_meldungen_zustand.json')
OEFFNUNG = os.path.expanduser('~/.ecw_oeffnung_zustand.json')
WEBHOOK_MUSTER = re.compile(r'^https://trigger\.macrodroid\.com/[A-Za-z0-9-]+/[A-Za-z0-9_-]+$')

OHNE_STROM_MIN = 120       # ab so vielen Minuten ohne Strom melden
STROM_FRISCH_S = 180       # letzter gemessener Strom jünger als das -> Gerät hat Strom
MAX_SCHRITT_S = 180        # war der Pi aus, höchstens so viel Zeit anrechnen
SHELLY_ALT_S = 600         # Zählerdatei älter -> ecw-shelly steht, dann nicht urteilen
BERICHT_AB_STUNDE = 8
BERICHT_BIS_TAG = 7        # war der Pi am 1. aus, wird bis zum 7. nachgeholt
STROMPREIS_STANDARD = 36.0 # wie in „Aktivität Halle“
MONATE = ['Jänner', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August',
          'September', 'Oktober', 'November', 'Dezember']


def dezimal(wert, stellen=2):
    return f'{wert:,.{stellen}f}'.replace(',', '#').replace('.', ',').replace('#', '.')


def verschicken(konfig, text):
    """Webhook aufrufen. OK heißt: angenommen, nicht: von WhatsApp zugestellt."""
    url = str(konfig.get('webhook') or '')
    if not WEBHOOK_MUSTER.match(url):
        raise RuntimeError('Webhook fehlt – zuerst  python3 ecw_meldungen.py --einrichten')
    # Das Makro fügt den Text über die Zwischenablage in den Gruppenchat ein: einmal kodieren genügt.
    try:
        with urllib.request.urlopen(url + '?meldung=' + urllib.parse.quote(text, safe=''), timeout=20) as antwort:
            antwort.read(500)
    except (urllib.error.URLError, OSError) as exc:  # Adresse nie ins Protokoll schreiben
        raise ConnectionError(f'Webhook nicht erreichbar ({type(exc).__name__})') from None


# ---------- Kühlgeräte ----------
def kuehlgeraete_pruefen(konfig, geraete, z, jetzt):
    """Zählt die Zeit ohne Strom selbst mit. Gibt neue Meldungstexte zurück."""
    schritt = min(max(0.0, jetzt - float(z.get('letzterLauf') or jetzt)), MAX_SCHRITT_S)
    alle = z.setdefault('kuehl', {})
    ausfall, wieder = [], []
    for key, e in konfig.items():
        if e.get('typ') != 'verbraucher' or e.get('art') == 'lueftung':  # Lüftung darf aus sein
            continue
        g, k = geraete.get(key) or {}, alle.setdefault(key, {'ohneS': 0.0, 'gemeldet': False})
        letzter = g.get('letzterStrom')
        if isinstance(letzter, (int, float)) and jetzt - letzter <= STROM_FRISCH_S:
            if k['gemeldet']:
                wieder.append(e['name'])
            k.update(ohneS=0.0, gemeldet=False)
            continue
        k['ohneS'] = float(k.get('ohneS') or 0) + schritt
        if k['ohneS'] >= OHNE_STROM_MIN * 60 and not k['gemeldet']:
            grund = 'zieht keinen Strom' if g.get('letzteMessung') else 'Stecker nicht erreichbar (kein Strom oder kein WLAN)'
            ausfall.append(f"- {e['name']}: {grund}")
            k['gemeldet'] = True
    for key in [k for k in alle if k not in konfig or konfig[k].get('art') == 'lueftung']:
        del alle[key]
    texte = []
    if ausfall:
        texte.append(f'⚠ Kühlgerät seit {OHNE_STROM_MIN // 60} Stunden ohne Strom:\n' + '\n'.join(ausfall) + '\nBitte in der Halle nachsehen.')
    if wieder:
        texte.append('✅ Wieder Strom: ' + ', '.join(wieder))
    return texte


# ---------- Monatsbericht ----------
def vormonat(jetzt):
    t = time.localtime(jetzt)
    return f'{t.tm_year - 1}-12' if t.tm_mon == 1 else f'{t.tm_year}-{t.tm_mon - 1:02d}'


def strompreis():
    """Cent je kWh aus Firebase; Grundeinstellung nur, wenn wirklich keiner gespeichert ist."""
    from ecw_druckserver import auth_token, doc, field
    try:
        felder = doc('technik/strompreis', auth_token()).get('fields', {})
    except urllib.error.HTTPError as exc:
        if exc.code == 404:
            return STROMPREIS_STANDARD
        raise
    wert = field(felder.get('centProKwh', {}))
    return float(wert) if isinstance(wert, (int, float)) and wert > 0 else STROMPREIS_STANDARD


def stunden_merken(konfig, geraete, z, jetzt, schritt):
    """Betriebsstunden je Monat festhalten (ecw_shelly setzt seine am Monatsersten zurück)."""
    monat = time.strftime('%Y-%m', time.localtime(jetzt))
    alle = z.setdefault('stunden', {})
    m = alle.setdefault(monat, {'heizungS': 0.0, 'verbraucherS': 0.0})
    m['heizungS'] = max(m['heizungS'], sum(
        float(g.get('betriebMonatS') or 0) for k, g in geraete.items()
        if k in konfig and konfig[k].get('typ') != 'verbraucher' and g.get('monat') == monat))
    for k, g in geraete.items():
        e = konfig.get(k, {})
        if e.get('typ') == 'verbraucher' and g.get('letzteMessung') and g.get('stromSeit'):
            feld = 'lueftungS' if e.get('art') == 'lueftung' else 'verbraucherS'
            m[feld] = float(m.get(feld) or 0) + schritt
    for alt in sorted(alle)[:-24]:
        del alle[alt]


def bahnstunden(monat, art):
    """Stunden aller Bahnen aus der Öffnungsstatistik (art: l = Licht, h = Heizung) oder None."""
    jahr, mon = monat.split('-')
    tage = (sh.json_laden(OEFFNUNG, {}).get('jahre') or {}).get(jahr) or {}
    werte = [sum(d.get(art) or []) for tag, d in tage.items() if tag.startswith(mon + '-')]
    return sum(werte) / 60 if werte else None


def bericht(konfig, geraete, monat, cent, stunden, test=False):
    summe = {'heizung': 0.0, 'verbraucher': 0.0, 'lueftung': 0.0}
    for key, e in konfig.items():
        wh = ((geraete.get(key) or {}).get('verlauf') or {}).get(monat) or 0
        summe['heizung' if e.get('typ') != 'verbraucher' else 'lueftung' if e.get('art') == 'lueftung' else 'verbraucher'] += float(wh) / 1000
    st = stunden.get(monat) or {}
    heiz_h = st['heizungS'] / 3600 if st.get('heizungS') else bahnstunden(monat, 'h')
    kuehl_h = st['verbraucherS'] / 3600 if st.get('verbraucherS') else None
    licht_h = bahnstunden(monat, 'l')
    licht_kwh = None  # hier den Stromzähler der Beleuchtung einsetzen, sobald er eingebaut ist
    posten = [('🔥 Hallenheizung', summe['heizung'], heiz_h), ('❄ Kühlgeräte', summe['verbraucher'], kuehl_h),
              ('💡 Beleuchtung Halle', licht_kwh, licht_h)]
    if any(e.get('art') == 'lueftung' for e in konfig.values()):
        luft_s = st.get('lueftungS')
        posten.insert(2, ('🌀 Lüftung', summe['lueftung'], luft_s / 3600 if luft_s else None))
    jahr, mon = monat.split('-')
    zeilen = [f"📊 {'TEST – Zwischenstand ' if test else ''}Energiekosten Halle {MONATE[int(mon) - 1]} {jahr}"]
    for name, k, h in posten:
        std = f'{dezimal(h, 1)} Std.' if h is not None else 'Stunden nicht erfasst'
        zeilen += ['', name, f'{dezimal(k, 1)} kWh · {std} · {dezimal(k * cent / 100)} €' if k is not None
                   else f'{std} · Kosten folgen']
    gesamt = sum(k for _, k, _ in posten if k is not None)
    zeilen += ['', f"Gesamt{'' if licht_kwh is not None else ' ohne Beleuchtung'}: {dezimal(gesamt, 1)} kWh · {dezimal(gesamt * cent / 100)} €",
               f'Strompreis: {dezimal(cent, 1)} ct/kWh']
    return '\n'.join(zeilen)


def bericht_jetzt(monat, test=False):
    return bericht(sh.konfig_laden(), sh.json_laden(sh.ZUSTAND, {}).get('geraete') or {}, monat, strompreis(),
                   sh.json_laden(ZUSTAND, {}).get('stunden') or {}, test)


def bericht_faellig(z, jetzt):
    t = time.localtime(jetzt)
    return (t.tm_mday <= BERICHT_BIS_TAG and (t.tm_mday > 1 or t.tm_hour >= BERICHT_AB_STUNDE)
            and z.get('letzterBericht') != vormonat(jetzt))


# ---------- Ablauf ----------
def lauf(senden, jetzt=None):
    jetzt = jetzt or time.time()
    konfig = sh.konfig_laden()
    geraete = sh.json_laden(sh.ZUSTAND, {}).get('geraete') or {}
    z = sh.json_laden(ZUSTAND, {})
    warten = z.setdefault('warten', [])
    try:
        frisch = jetzt - os.path.getmtime(sh.ZUSTAND) <= SHELLY_ALT_S
    except OSError:
        frisch = False
    if konfig and frisch:
        schritt = min(max(0.0, jetzt - float(z.get('letzterLauf') or jetzt)), MAX_SCHRITT_S)
        stunden_merken(konfig, geraete, z, jetzt, schritt)
        warten += kuehlgeraete_pruefen(konfig, geraete, z, jetzt)
    else:
        print('Keine aktuellen Shelly-Daten – läuft ecw-shelly.timer? Kühlgeräte nicht geprüft')
    z['letzterLauf'] = jetzt
    if konfig and geraete and bericht_faellig(z, jetzt):
        try:
            warten.append(bericht(konfig, geraete, vormonat(jetzt), strompreis(), z.get('stunden') or {}))
            z['letzterBericht'] = vormonat(jetzt)
        except Exception as exc:  # Strompreis nicht lesbar: in einer Minute erneut
            print('Monatsbericht verschoben:', type(exc).__name__)
    for key, k in (z.get('kuehl') or {}).items():
        print(f"{konfig.get(key, {}).get('name', key)}: " + (f"ohne Strom seit {round(k['ohneS'] / 60)} Min." if k['ohneS'] else 'hat Strom')
              + (' · gemeldet' if k['gemeldet'] else ''))
    if not senden:
        print('Test, nichts verschickt. Anstehend:', '\n---\n'.join(warten) or 'nichts')
        return
    sh.json_speichern(ZUSTAND, z)  # vor dem Senden sichern, damit keine Meldung verloren geht
    if warten:  # höchstens eine je Minute: das Makro am Handy braucht etwa 30 Sekunden
        verschicken(sh.json_laden(KONFIG, {}), warten[0])
        warten.pop(0)
        sh.json_speichern(ZUSTAND, z)
        print('Meldung an das Vereinshandy übergeben')


def einrichten():
    url = input('Webhook-Adresse aus MacroDroid (ohne ?meldung=…): ').strip().split('?')[0]
    if not WEBHOOK_MUSTER.match(url):
        raise RuntimeError('Das ist keine Adresse der Form https://trigger.macrodroid.com/…/alarm')
    k = sh.json_laden(KONFIG, {})
    k['webhook'] = url
    sh.json_speichern(KONFIG, k)
    print('Gespeichert. Jetzt testen mit:  python3 ecw_meldungen.py --test')


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    mode = ap.add_mutually_exclusive_group(required=True)
    for m in ('einrichten', 'test', 'bericht', 'test-bericht', 'dry-run', 'senden'):
        mode.add_argument('--' + m, action='store_true')
    ap.add_argument('--monat', help='nur mit --bericht, z. B. 2026-12')
    a = ap.parse_args()
    if a.monat and not re.match(r'^\d{4}-(0[1-9]|1[0-2])$', a.monat):
        ap.error('--monat bitte als JJJJ-MM, z. B. 2026-12')
    if a.einrichten:
        einrichten()
    elif a.test:
        verschicken(sh.json_laden(KONFIG, {}), 'Test vom Druckserver\nUmlaute: ä ö ü ß, Betrag: 12,50 €')
        print('Übergeben. Kommt die Nachricht mit Umlauten und € in der Gruppe an?')
    elif a.bericht:
        print(bericht_jetzt(a.monat or vormonat(time.time())))
    elif a.test_bericht:
        text = bericht_jetzt(a.monat or time.strftime('%Y-%m'), test=True)
        print(text)
        verschicken(sh.json_laden(KONFIG, {}), text)
        print('\nAn das Vereinshandy übergeben')
    else:
        lauf(a.senden)


if __name__ == '__main__':
    try:
        main()
    except Exception as exc:
        print('Meldungen fehlgeschlagen:', exc, file=sys.stderr)
        raise SystemExit(1)
