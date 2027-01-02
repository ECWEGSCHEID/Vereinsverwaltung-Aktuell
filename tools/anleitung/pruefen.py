#!/usr/bin/env python3
"""Bedienungsanleitung prüfen (läuft auch in tools/pruefung.py mit).

  python3 tools/anleitung/pruefen.py                      Texte, Bilder und Nummern vergleichen
  python3 tools/anleitung/pruefen.py --geaendert main     welche Abschnitte betrifft die Änderung gegenüber main?
  python3 tools/anleitung/pruefen.py --pflicht main       Fehler, wenn sichtbare Bereiche geändert wurden, die Anleitung aber nicht
"""
import json, os, re, subprocess, sys
HIER = os.path.dirname(os.path.abspath(__file__)); R = os.path.abspath(os.path.join(HIER, '..', '..'))
rd = lambda *p: open(os.path.join(R, *p), encoding='utf-8').read()

# Bereich im Verwaltungsmenü -> Abschnitt der Anleitung. Neue Menüpunkte hier und in inhalt.js ergänzen.
MENUE = {'sh': 'startseite-verwalten', 'tp': 'terminplaner', 'ea': 'ergebnisse-eingeben', 't': 'einladungen-verwalten', 'o': 'einladungen-verwalten', 'tv': 'turnierverwaltung', 'ic': 'interne-cups',
         'homepage': 'homepage', 'ergebnisse': 'ergebnisse-verwalten', 'n': 'nachrichten-verwalten', 'p': 'fotos-verwalten', 'sp': 'fotos-verwalten', 'zr': 'fotos-verwalten', 'mv': 'mitgliederverwaltung',
         'm': 'mannschaften-verwalten', 'docs': 'dokumente-verwalten', 'vs': 'versammlungen', 'tw': 'turnierwirtschaftlichkeit', 'fi': 'finanzverwaltung', 'reservadmin': 'reservierungssystem-admin',
         'players': 'spielerliste', 'u': 'benutzer', 'checklists': 'todo-system', 'sysconfig': 'todo-system', 'anleitung': None, 'werbung': 'werbung-verwalten'}
# Programmdatei (Anfang des Namens) -> Abschnitte, die nach einer Änderung zu prüfen sind
DATEIEN = {'reservierung': ['reservierung', 'app-reservierung', 'reservierungssystem-admin'], 'smartphone-mitglieder': ['app-anmelden', 'app-menue', 'app-ueberblick', 'app-einladungen', 'app-halle', 'app-tabellen'],
           'js/ecw-mein-ueberblick': ['app-ueberblick'], 'js/ecw-meine-ergebnisse': ['app-ueberblick'], 'mobile-zugang': ['mobil', 'mobil-turniere', 'mobil-technik', 'mobil-nachricht', 'mobil-cups'], 'schussbewertung': ['mobil-technik'], 'licht-freigabe': ['freigaben'], 'js/ecw-qr': ['freigaben', 'verwaltung'],
           'ecw-lichtsteuerung': ['licht'], 'ecw-werbung': ['nuetzliches', 'werbung-verwalten'], 'begruessung': ['nuetzliches'], 'ecw-nuetzliches': ['nuetzliches', 'links'], 'ecw-aktivitaet-halle': ['aktivitaet-halle', 'nuetzliches'],
           'turnierverwaltung': ['turnierverwaltung', 'mobil-turniere'], 'js/turnier': ['turnierverwaltung'], 'live-startlisten': ['eigene-turniere'], 'turnierauswertung': ['cups', 'interne-cups'], 'js/auswertung': ['cups', 'interne-cups'], 'js/cup': ['cups'],
           'solo-pyramide': ['solo-pyramide', 'app-solo'], 'js/solo-pyramide': ['solo-pyramide', 'app-solo'], 'montags-solo': ['cups'], 'js/ecw-montags': ['cups', 'interne-cups'], 'doppel-ko': ['spielmoeglichkeiten'], 'wechsel-spielsystem': ['spielmoeglichkeiten'],
           'mitgliederverwaltung': ['mitgliederverwaltung', 'mitgliederliste'], 'js/mitglieder': ['mitgliederverwaltung', 'mitgliederliste'], 'js/ecw-sponsor': ['mitgliederverwaltung'], 'js/dokumente': ['dokumente', 'dokumente-verwalten'],
           'ecw-versammlungen': ['versammlungen'], 'ecw-vs-': ['versammlungen'], 'turnierwirtschaftlichkeit': ['turnierwirtschaftlichkeit'], 'finanzverwaltung': ['finanzverwaltung'], 'js/ecw-ergebnis-assistent': ['ergebnisse-eingeben'], 'js/ecw-spielerpunkte': ['ergebnisse-eingeben'],
           'js/ecw-whatsapp': ['ergebnisse-eingeben'], 'ecw-ergebnisse': ['ergebnisse', 'ergebnisse-verwalten'], 'systemeinstellungen': ['todo-system'], 'ecw-checklists': ['todo-system'], 'js/ecw-mobile-todo': ['mobil-todo'], 'ecw-smartphone-einstellungen': ['smartphonezugaenge', 'app-menue'],
           'js/ecw-auto-startseite': ['startseite', 'startseite-verwalten'], 'js/ecw-sicherung': ['benutzer'], 'js/ecw-homepage': ['homepage'], 'homepage-baukasten': ['homepage'], 'index.html': ['startseite', 'verwaltung'], 'ecw-hauptprogramm': ['startseite', 'termine', 'terminplaner', 'verwaltung und alle Bereiche, deren Funktionen geändert wurden']}

def abschnitte():
    """id -> [(bild, Anzahl Nummern)]"""
    t = rd('anleitung', 'inhalt.js'); teile = re.split(r"\nS\('", t)[1:]; aus = {}
    for x in teile:
        bilder = []
        for m in re.finditer(r"B\('([a-z-]+)',", x):
            i = x.index('[', m.end()); tiefe = 0; n = 0; k = i; zk = False
            while True:
                c = x[k]
                if c == "'" : zk = not zk
                elif not zk:
                    if c == '[':
                        tiefe += 1; n += tiefe == 2
                    elif c == ']':
                        tiefe -= 1
                        if not tiefe: break
                k += 1
            n += len(re.findall(r'(?<![A-Za-z])(ZURUECK|EBENE)(?![A-Za-z])', re.sub(r"'[^']*'", '', x[i:k]))); bilder.append((m.group(1), n))
        aus[x[:x.index("'")]] = bilder
    return aus

def pruefen():
    f = []; a = abschnitte(); zahl = json.loads(rd('tools', 'anleitung', 'nummern.json')); da = {n[:-5] for n in os.listdir(os.path.join(R, 'anleitung', 'bilder')) if n.endswith('.webp')}; benutzt = {'titel-startseite', 'titel-handy'}
    if not os.path.exists(os.path.join(R, 'anleitung', 'masse.js')) or rd('anleitung', 'masse.js') != masse(): f.append('anleitung/masse.js passt nicht zu den Bildern: python3 tools/anleitung/pruefen.py --masse')
    for i, b in a.items():
        for name, n in b:
            benutzt.add(name)
            if name not in da: f.append(f'Anleitung {i}: Bild {name}.webp fehlt')
            elif zahl.get(name) != n: f.append(f'Anleitung {i}: Bild {name} hat {zahl.get(name)} Nummern, die Tabelle {n} Zeilen')
    f += [f'Anleitung: Bild {n}.webp wird nicht verwendet' for n in sorted(da - benutzt)]
    for s in sorted(set(re.findall(r"adminSection\('([a-z]+)'\)", rd('index.html')))):
        if s not in MENUE: f.append(f'Anleitung: Menüpunkt „{s}“ ist noch nicht beschrieben (inhalt.js und MENUE in tools/anleitung/pruefen.py ergänzen)')
        elif MENUE[s] and MENUE[s] not in a: f.append(f'Anleitung: Abschnitt {MENUE[s]} fehlt')
    return f

def git(*a): return subprocess.run(['git', '-C', R, *a], capture_output=True, text=True, check=True).stdout

def nur_version(basis, datei):
    """True, wenn sich in der Datei nur die Versionsnummer geändert hat (macht tools/version-erhoehen.py überall)."""
    alt, neu = [], []
    for z in git('diff', '-U0', basis, '--', datei).split('\n'):
        if z.startswith(('---', '+++')): continue
        if z[:1] in '-+' and z: (alt if z[0] == '-' else neu).append(re.sub(r'\d+\.\d+\.\d+(\.\d{6})?', 'V', z[1:]))
    return alt == neu

def betroffen(basis):
    aus = {}
    for x in git('diff', '--name-only', basis).split('\n'):
        ids = [i for p, l in DATEIEN.items() if x.startswith(p) for i in l]
        if ids and not nur_version(basis, x):
            for i in ids: aus.setdefault(i, []).append(x)
    return aus

def masse():
    """Größe aller Bilder (aus dem WebP-Kopf), damit die Anleitung beim Scrollen nicht springt."""
    ordner = os.path.join(R, 'anleitung', 'bilder'); aus = {}
    for n in sorted(os.listdir(ordner)):
        if not n.endswith('.webp'): continue
        with open(os.path.join(ordner, n), 'rb') as f: k = f.read(30)
        aus[n[:-5]] = [int.from_bytes(k[24:27], 'little') + 1, int.from_bytes(k[27:30], 'little') + 1] if k[12:16] == b'VP8X' else [int.from_bytes(k[26:28], 'little') & 0x3fff, int.from_bytes(k[28:30], 'little') & 0x3fff]
    return '/* Größe der Bilder, automatisch erzeugt von tools/anleitung/bilder.py */\nwindow.ECW_ANLEITUNG_MASSE=' + json.dumps(aus, separators=(',', ':')) + ';\n'

def masse_schreiben():
    with open(os.path.join(R, 'anleitung', 'masse.js'), 'w', encoding='utf-8') as f: f.write(masse())

def pflicht(basis):
    """Für Pull Requests: Die Anleitung muss mitgeändert werden. Ausnahme: „Anleitung: unverändert“ in einer Commit-Nachricht."""
    aus = betroffen(basis)
    if not aus: print('Bedienungsanleitung: nicht betroffen.'); return 0
    if git('diff', '--name-only', basis, '--', 'anleitung/').strip(): print('Bedienungsanleitung: wurde mitgeändert.'); return 0
    if 'anleitung: unverändert' in git('log', '--format=%B', f'{basis}..HEAD').lower(): print('Bedienungsanleitung: laut Commit-Nachricht keine Änderung nötig.'); return 0
    print('FEHLER: Sichtbare Bereiche wurden geändert, die Bedienungsanleitung aber nicht. Bitte diese Abschnitte prüfen:')
    for i, x in sorted(aus.items()): print(f'  {i}  ({", ".join(x[:3])})')
    print('Ablauf: tools/anleitung/LIESMICH.md. Ist nichts zu ändern, „Anleitung: unverändert“ in die Commit-Nachricht schreiben.'); return 1

def geaendert(basis):
    aus = betroffen(basis)
    print('Diese Abschnitte der Bedienungsanleitung prüfen:' if aus else 'Keine Abschnitte betroffen.')
    for i, x in sorted(aus.items()): print(f'  {i}  ({", ".join(x[:3])})')

if __name__ == '__main__':
    if sys.argv[1:] == ['--masse']: masse_schreiben()
    elif len(sys.argv) > 2 and sys.argv[1] == '--geaendert': geaendert(sys.argv[2])
    elif len(sys.argv) > 2 and sys.argv[1] == '--pflicht': sys.exit(pflicht(sys.argv[2]))
    else:
        e = pruefen(); print('\n'.join(e) or 'Bedienungsanleitung: alles stimmig.'); sys.exit(bool(e))
