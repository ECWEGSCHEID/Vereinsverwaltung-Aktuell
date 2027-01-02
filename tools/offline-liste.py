#!/usr/bin/env python3
"""Liste der Dateien, die das Whiteboard für den Start ohne Internet ablegt (offline-dateien.json).

Wird von tools/version-erhoehen.py bei jeder neuen Version neu geschrieben; tools/pruefung.py kontrolliert sie.
Aufruf:  python3 tools/offline-liste.py
"""
import json
import os
import re

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..'))
ORDNER_WEG = {'.git', '.github', 'tools', 'functions', 'anleitung', 'designvorlagen', 'node_modules'}
ENDUNG = ('.html', '.js', '.mjs', '.css', '.json', '.webmanifest', '.png', '.jpg', '.jpeg', '.webp', '.svg', '.ico', '.woff2')
# nur für Handys/PC, Server oder Entwicklung bzw. nicht verwendete Originale
WEG = re.compile(r'^(version\.json|offline-dateien\.json|sw\.js|firebase\.json|\.|assets/hintergrund-carbon-rot\.png$|bilder/icon-)')
FREMD = re.compile(r"""https://(?:www\.gstatic\.com/firebasejs|cdn\.jsdelivr\.net/npm|cdnjs\.cloudflare\.com/ajax/libs)/[^"'`) \s]+\.js""")


def erstellen(root=ROOT):
    dateien, fremd = [], set()
    for d, ds, fs in os.walk(root):
        ds[:] = sorted(x for x in ds if os.path.relpath(os.path.join(d, x), root) not in ORDNER_WEG)
        for f in sorted(fs):
            p = os.path.join(d, f)
            r = os.path.relpath(p, root).replace(os.sep, '/')
            if WEG.match(r) or not f.lower().endswith(ENDUNG):
                continue
            dateien.append(r)
            if f.endswith(('.html', '.js', '.mjs')):
                fremd |= set(FREMD.findall(open(p, encoding='utf-8', errors='replace').read()))
    version = json.load(open(os.path.join(root, 'version.json'), encoding='utf-8'))['version']
    return {'version': version, 'dateien': dateien, 'fremd': sorted(fremd)}


def schreiben(root=ROOT):
    with open(os.path.join(root, 'offline-dateien.json'), 'w', encoding='utf-8') as f:
        f.write(json.dumps(erstellen(root), ensure_ascii=False, indent=0) + '\n')


if __name__ == '__main__':
    schreiben()
    print('offline-dateien.json geschrieben')
