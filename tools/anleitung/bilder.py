#!/usr/bin/env python3
"""Bildschirmfotos für die Bedienungsanleitung erzeugen (anleitung/bilder/*.webp).

Die Seiten laufen mit einem Nachbau der Datenbank und erfundenen Beispieldaten
(nachbau*.js, beispieldaten.py). Es gibt keine Verbindung zur echten Datenbank.

Aufruf:   python3 tools/anleitung/bilder.py              alle Bilder
          python3 tools/anleitung/bilder.py termin tv    nur Bilder, deren Name so beginnt
Benötigt: pip install playwright pillow  und  playwright install chromium
Optional: ANLEITUNG_NODE_MODULES=<Ordner node_modules mit pdfjs-dist und xlsx>

Nach einer Programmänderung: betroffene Bilder neu erzeugen und den Text in
anleitung/inhalt.js anpassen. Die gelben Nummern (NUMMERN) gehören in derselben
Reihenfolge zur Tabelle des Bildes in inhalt.js; pruefen.py kontrolliert das.
"""
import io, json, mimetypes, os, re, sys
from PIL import Image
from playwright.sync_api import sync_playwright
HIER = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HIER)
import beispieldaten as daten
R = daten.WURZEL; ZIEL = os.path.join(R, 'anleitung', 'bilder'); ZAHL = os.path.join(HIER, 'nummern.json'); os.makedirs(ZIEL, exist_ok=True)
B = 'https://ecwegscheid.github.io/Vereinsverwaltung-Aktuell/'
NM = os.environ.get('ANLEITUNG_NODE_MODULES', '')
rd = lambda p: open(p, encoding='utf-8').read()

# ---- echte Namen aus dem Programm dürfen in keinem Bild stehen ----
rang = rd(R + '/js/ecw-rangliste-2025-26.js')
ECHT = sorted(set(re.findall(r'"([A-ZÄÖÜ][a-zäöüß]+(?:-[A-Z][a-zäöüß]+)? [A-ZÄÖÜ][a-zäöüß]+)"', rang)) - {'Duo Cup', 'Montags Solo'})
FN = ['Muster', 'Beispiel', 'Probe', 'Tester', 'Vorlage', 'Exempel', 'Schema', 'Demo']
VN = ['Max', 'Hans', 'Karl', 'Franz', 'Josef', 'Peter', 'Paul', 'Otto', 'Emil', 'Kurt', 'Ernst', 'Rudi', 'Willi', 'Georg', 'Toni', 'Fritz']
for i, r in enumerate(ECHT): rang = rang.replace(r, f'{FN[i % 8]} {VN[(i // 8 + i) % 16]}')
SPERR = {r.split()[0] for r in ECHT if len(r.split()[0]) > 4 and r.split()[0] not in ('Bauer', 'Fuchs', 'Maier')}
# weitere Namen nur als Prüfsumme, weil das Repository öffentlich ist
SPERR_SUMME = {'18f597733468', '2f36c34ad842', '29ce85929412', '399602fc2fd7'}

FINDEN = r"""(L)=>{
 const norm=s=>String(s||'').replace(/\u00ad/g,'').replace(/\s+/g,' ').trim(),docs=[];
 const lauf=(w,x,y)=>{let d;try{d=w.document}catch(e){return}docs.push([d,x,y]);d.querySelectorAll('iframe').forEach(f=>{const r=f.getBoundingClientRect();if(r.width&&r.height&&f.offsetParent!==null||r.width>50)try{lauf(f.contentWindow,x+r.left+f.clientLeft,y+r.top+f.clientTop)}catch(e){}})};
 lauf(window,0,0);document.querySelectorAll('.bda').forEach(e=>e.remove());const fehlt=[],W=innerWidth,H=innerHeight,s=W<700?26:36;
 L.forEach((sp,i)=>{if(!sp)return;let [q,dx,dy]=sp,best=null,ersatz=null;
  for(const [d,ox,oy] of docs){const css=q.startsWith('css:');let es;try{es=[...d.querySelectorAll(css?q.slice(4):'button,a,label,summary,th,li,header,h1,h2,h3,h4,select,input,textarea,legend,b,strong,span,div,p,td,dt,small,h5,h6,strong,em')]}catch(e){continue}
   for(const e of es){const r=e.getBoundingClientRect();if(!r.width||!r.height||r.left+ox>W-4||r.top+oy>H-4||r.right+ox<4||r.bottom+oy<4)continue;
    const cs=d.defaultView.getComputedStyle(e);if(cs.visibility==='hidden'||cs.opacity==='0')continue;
    if(!css){const pr=t=>q.endsWith('…')?t.startsWith(q.slice(0,-1)):t===q,t=e.tagName==='SELECT'?norm(e.selectedOptions[0]?.textContent):norm(e.textContent)||norm(e.placeholder);if(!pr(t)&&!(t.length<q.length+12&&e.tagName!=='SELECT'&&pr(norm(e.innerText))))continue;}
    const a=r.width*r.height;const p={a,x:r.left+ox,y:r.top+oy,w:r.width,h:r.height};let frei=css;if(!css){const g=d.elementFromPoint(r.left+Math.min(r.width/2,30),r.top+r.height/2);frei=r.bottom+oy<H-20&&!!g&&(g===e||e.contains(g)||g.contains(e)&&g.textContent.length<e.textContent.length+30)}
    if(!frei){if(!ersatz||a<ersatz.a*.8)ersatz=p;continue}if(css?!best:(!best||a<best.a*.8))best=p;}}
  best=best||ersatz;
  if(!best){fehlt.push(q);return}
  const k=document.createElement('div');k.className='bda';k.textContent=i+1;dx=dx??0;dy=dy??0;const l=best.x+(dx<0?-s*.62:best.w*dx+(dx===0?-s*.36:dx>=1?s*.36:0))-s/2,t=best.y+(dy<0?-s*.55:best.h*dy+(dy===0?-s*.2:0))-s/2;
  k.style.cssText=`position:fixed;z-index:2147483647;left:${Math.max(2,Math.min(W-s-2,l))}px;top:${Math.max(2,Math.min(H-s-2,t))}px;width:${s}px;height:${s}px;border-radius:50%;background:#ffd400;color:#111;border:${s>30?3:2}px solid #fff;box-shadow:0 0 0 2px #111,0 3px 8px #000a;box-sizing:border-box;font:800 ${s*.54}px/1 Arial,sans-serif;display:flex;align-items:center;justify-content:center;pointer-events:none;letter-spacing:0`;
  ([...document.querySelectorAll('dialog[open]')].pop()||document.body).append(k)});
 return fehlt}"""
# Bilder mit Geldbeträgen: 'alles' entfernt jede Zahl im eingebetteten Bereich, 'geld' nur Beträge und Steuersätze
GELD = {'finanzen': 'alles', 'kassabuch': 'alles', 'kassenpruefung': 'alles', 'wirtschaft': 'alles', 'sponsoren': 'geld', 'mitglieder-admin': 'geld'}
# Versionsnummern überall entfernen (die aktuelle zeigt die Anleitung selbst an), Beträge nur bei Bildern aus GELD
VERDECKEN = r"""(art)=>{if(!document.body)return;const kind=window!==top;
 const w=document.createTreeWalker(document.body,4),l=[];while(w.nextNode())if(!/^(SCRIPT|STYLE|OPTION)$/.test(w.currentNode.parentElement?.tagName||''))l.push(w.currentNode);
 const alles=art==='alles'&&kind;
 if(alles)document.querySelectorAll('p,h1,h2,h3').forEach(e=>{if(/€/.test(e.textContent)&&!e.querySelector('input,select,button'))e.textContent=e.tagName==='P'?'':e.textContent.replace(/\s*(von|um)?\s*-?[\d.]+,\d\d\s*€/g,'').replace(/\s*\d{4}\s*$/,'')});
 for(const t of l){let s=t.data.replace(/(V(?:ersion)?\s*)?\b\d+\.\d+\.\d+\.\d{6}\b/g,(m,v)=>v?v.trim():'');if(art)s=s.replace(/-?\d[\d.]*,\d\d\s*€/g,'');
  if(art==='geld')s=s.replace(/\b\d+([.,]\d+)?\s*%/g,'');if(alles)s=s.replace(/\S*\d\S*/g,'').replace(/^\s*[·€%]\s*/,'');if(s!==t.data)t.data=s;}
 if(kind&&art)document.querySelectorAll('input').forEach(e=>{const n=e.closest('label,.field,div')?.textContent||'';if(alles?/\d/.test(e.value+e.placeholder):/€/.test(n)&&n.length<60&&/\d/.test(e.value)){if(e.type==='date')e.type='text';e.value='';e.placeholder=/\d/.test(e.placeholder)?'':e.placeholder}});
 if(alles)document.querySelectorAll('select').forEach(e=>{const o=e.selectedOptions[0];if(o&&/\d/.test(o.textContent))o.textContent=' '});
}"""
# nur Text, der im Bild wirklich zu sehen ist
SICHTBAR = """()=>{if(!document.body||window.frameElement&&!window.frameElement.offsetParent)return '';let h=innerHeight;try{if(window.frameElement)h=Math.min(h,top.innerHeight-window.frameElement.getBoundingClientRect().top)}catch(e){}
 const da=r=>r.width&&r.bottom>0&&r.top<h,o=[],w=document.createTreeWalker(document.body,4);while(w.nextNode()){const t=w.currentNode;if(!t.data.trim()||!t.parentElement?.offsetParent)continue;const g=document.createRange();g.selectNode(t);if(da(g.getBoundingClientRect()))o.push(t.data)}
 document.querySelectorAll('input,select').forEach(e=>{if(e.offsetParent&&da(e.getBoundingClientRect()))o.push(e.tagName==='SELECT'?e.selectedOptions[0]?.textContent:e.value)});return o.join(' ')}"""
TW = "(function(){window.tailwind={};var l=document.createElement('link');l.rel='stylesheet';l.href='" + B + "tools/anleitung/tailwind.css';document.addEventListener('DOMContentLoaded',function(){document.head.appendChild(l)})})();"
FIRMA = __import__('base64').b64decode(daten.firma('Musterfirma').split(',')[1])

class Studio:
    def __init__(s, p): s.b = p.chromium.launch(channel='chromium', args=['--lang=de-DE'], env={**os.environ, 'LANGUAGE': 'de', 'LANG': 'de_DE.UTF-8'}); s.offen = {}; s.fehler = []; s.anzahl = {}
    def seite(s, rolle, w=1600, h=900, handy=False):
        c = s.b.new_context(viewport={'width': w, 'height': h}, device_scale_factor=2 if handy else 1, is_mobile=handy, has_touch=handy, locale='de-DE', timezone_id='Europe/Berlin', service_workers='block')
        c.add_init_script(f"window.__ROLE='{rolle}';window.__SEED={json.dumps(daten.S)};window.__USERS={json.dumps(daten.U)};try{{localStorage.setItem('ecw-meine-ergebnisse-name','Muster Max')}}catch(e){{}}\n" + rd(HIER + '/nachbau.js'))
        def weg(r):
            u = r.request.url.split('?')[0].split('#')[0]
            if u.startswith(B):
                n = u[len(B):] or 'index.html'
                if 'ecw-rangliste-2025-26' in n: return r.fulfill(body=rang, content_type='text/javascript')
                if n.startswith('assets/werbung-start/'): return r.fulfill(body=FIRMA, content_type='image/jpeg')
                f = os.path.join(R, n)
                if os.path.isfile(f): return r.fulfill(path=f, content_type='text/javascript' if f.endswith('.mjs') else mimetypes.guess_type(f)[0] or 'application/octet-stream')
                return r.fulfill(status=404, body='')
            if u == 'https://www.ec-wegscheid.de/homepage-api/bearbeiten':
                cors = {'access-control-allow-origin': '*', 'access-control-allow-headers': '*'}
                return r.fulfill(json={'inhalt': {}, 'version': 0, 'frueher': [], 'offen': True, 'veroeffentlicht': False, 'schau': 'x'}, headers=cors)
            if u.startswith('https://www.ec-wegscheid.de/homepage-api/gaestebuch-pflege'):
                return r.fulfill(json={'entries': [{'id': 'a', 'name': 'Maria Muster', 'text': 'Ein schöner Turniertag bei euch in der Halle!', 'date': '2026-12-20T10:00:00Z', 'status': 'pending'}, {'id': 'b', 'name': 'SV Beispieldorf', 'text': 'Danke für die gute Bewirtung.', 'date': '2026-11-14T18:00:00Z', 'status': 'approved'}], 'hasMore': False}, headers={'access-control-allow-origin': '*', 'access-control-allow-headers': '*'})
            if u == 'https://www.ec-wegscheid.de/homepage-api/besucher-tage':
                h = __import__('datetime').date.today(); tage = {str(h - __import__('datetime').timedelta(n)): 14 + (n * 7) % 23 for n in range(75)}
                return r.fulfill(json={'datum': str(h), 'gesamt': 12345, 'tage': tage}, headers={'access-control-allow-origin': '*', 'access-control-allow-headers': '*'})
            if u == 'https://www.ec-wegscheid.de/homepage-test/neue-startseite': return r.fulfill(body=rd(HIER + '/nachbau-homepage.html'), content_type='text/html; charset=utf-8')
            if 'gstatic.com/firebasejs' in u: return r.fulfill(body=rd(HIER + ('/nachbau-compat.js' if 'compat' in u else '/nachbau-modul.js')), content_type='text/javascript', headers={'access-control-allow-origin': '*'})
            if 'cdn.tailwindcss.com' in u: return r.fulfill(body=TW, content_type='text/javascript')
            x = {'pdf.min.js': 'pdfjs-dist/build/pdf.min.js', 'pdf.worker.min.js': 'pdfjs-dist/build/pdf.worker.min.js', 'xlsx.full.min.js': 'xlsx/dist/xlsx.full.min.js'}.get(u.split('/')[-1])
            if x and NM and os.path.isfile(NM + '/' + x): return r.fulfill(path=NM + '/' + x, content_type='text/javascript')
            return r.continue_() if u.startswith(('data:', 'blob:')) else r.abort()
        c.route('**/*', weg); pg = c.new_page(); pg.on('dialog', lambda d: d.accept()); return pg
    def start(s, art, w=1600, h=900):
        """art: info (Whiteboard), verw (Verwaltung), app (Mitglieder-App), mobil (Verwaltung mobil)"""
        k = (art, w, h)
        if k not in s.offen:
            rolle, seite, handy = {'info': ('wb', 'index.html?ziel=startseite', 0), 'verw': ('admin', 'index.html?ziel=verwaltung', 0), 'app': ('member', 'smartphone-mitglieder.html', 1), 'mobil': ('admin', 'mobile-zugang.html', 1)}[art]
            pg = s.seite(rolle, *((390, 844) if handy else (w, h)), handy=bool(handy)); pg.goto(B + seite); pg.wait_for_timeout(7000 if not handy else 4000); s.offen[k] = pg
            if art == 'verw': pg.evaluate("[...document.querySelectorAll('button')].find(b=>b.textContent.includes('In 7 Tagen'))?.click()")
            if art == 'app': pg.click('#install-close')
        return s.offen[k]
    def foto(s, pg, name, nummern=()):
        pg.evaluate("document.querySelectorAll('#toast').forEach(e=>e.style.display='none')")
        for fr in pg.frames:
            try: fr.evaluate(VERDECKEN, GELD.get(name))
            except Exception: pass
        f = pg.evaluate(FINDEN, [None if n is None else [n] if isinstance(n, str) else list(n) for n in nummern])
        s.anzahl[name] = max(len(nummern), s.anzahl.get(name, 0))
        for q in f: s.fehler.append(f'{name}: „{q}“ nicht gefunden')
        text = ''
        for fr in pg.frames:
            try: text += fr.evaluate(SICHTBAR) or ''
            except Exception: pass
        for w in set(re.findall(r'\w+', text)):
            if __import__('hashlib').sha256(w.encode()).hexdigest()[:12] in SPERR_SUMME: s.fehler.append(f'{name}: ECHTER NAME {w}')
        for n in SPERR:
            if re.search(r'\b' + n + r'\b', text): s.fehler.append(f'{name}: ECHTER NAME {n}')
        roh = pg.screenshot(); pg.evaluate("document.querySelectorAll('.bda').forEach(e=>e.remove())"); return Image.open(io.BytesIO(roh)).convert('RGB')
    def speichern(s, name, *b):
        im = b[0]
        if len(b) > 1:
            l = 60; im = Image.new('RGB', (sum(x.width for x in b) + l * (len(b) - 1), max(x.height for x in b)), 'white'); x0 = 0
            for x in b: im.paste(x, (x0, 0)); x0 += x.width + l
        im.save(f'{ZIEL}/{name}.webp', quality=82, method=5); print(' ', name, im.size)
        z = json.load(open(ZAHL)) if os.path.exists(ZAHL) else {}; z[name] = s.anzahl.get(name, 0)
        open(ZAHL, 'w').write(json.dumps(dict(sorted(z.items())), indent=1) + '\n')

ZURUECK = "try{document.getElementById('externalPage').classList.contains('active')&&closeExternalPage()}catch(e){}document.querySelectorAll('dialog[open]').forEach(d=>d.close());document.body.classList.remove('ecw-utility-open');returnToPowerPoint();shOpen=-1;shRender()"
KACHEL = "(t)=>{const f=[...document.querySelectorAll('#shGrid .shbtn')].find(e=>e.textContent.replace(/\\s+/g,' ').replace('- ','-').includes(t));if(!f)throw Error('Kachel '+t);f.click()}"
KLICK = r"""(t)=>{const n=s=>String(s||'').replace(/\s+/g,' ').trim();const alle=[];const l=w=>{let d;try{d=w.document}catch(e){return}alle.push(...[...d.querySelectorAll('button,a,summary,label,[role=tab]')].filter(e=>e.offsetParent));d.querySelectorAll('iframe').forEach(f=>{try{l(f.contentWindow)}catch(e){}})};l(window);
 const e=alle.find(e=>n(e.textContent)===t)||alle.find(e=>n(e.textContent).startsWith(t))||alle.find(e=>n(e.textContent).includes(t));if(!e)throw Error('Knopf '+t);e.click()}"""
AUFNAHMEN = {}
def bild(name):
    def d(f): AUFNAHMEN[name] = f; return f
    return d
Z, E = ('Zurück zum Startmenü', 0, .5), ('Eine Ebene zurück', 0, .5)
sys.modules.setdefault('bilder', sys.modules[__name__])
from motive import *  # noqa – alle Motive

def main():
    wahl = sys.argv[1:]
    with sync_playwright() as p:
        st = Studio(p)
        for n, f in AUFNAHMEN.items():
            if wahl and not any(n.startswith(w) for w in wahl): continue
            try: f(st)
            except Exception as e: st.fehler.append(f'{n}: {str(e)[:220]}'); st.offen.clear()
        st.b.close()
    if ZIEL == os.path.join(R, 'anleitung', 'bilder'): __import__('pruefen').masse_schreiben()
    print('\n'.join(['', f'{len(st.fehler)} Hinweise'] + st.fehler))
if __name__ == '__main__':
    main()
