#!/usr/bin/env python3
"""Automatische Browser-Tests: Drucken, Internetausfall, Sicherung/Wiederherstellung, Excel, Start ohne Internet.

Laufen bei jedem Pull Request (.github/workflows/pruefung.yml). Sie benutzen den Nachbau der
Datenbank und die erfundenen Beispieldaten aus tools/anleitung – keine Verbindung zur echten Datenbank.

Aufruf:   python3 tools/tests/browsertests.py              alle Tests (mehrere gleichzeitig)
          python3 tools/tests/browsertests.py serienbrief  nur Tests, deren Name so beginnt
Benötigt: wie tools/anleitung/bilder.py; ANLEITUNG_NODE_MODULES muss pdfjs-dist 3.11.174 und xlsx 0.18.5 enthalten.
"""
import io, json, os, subprocess, sys, tempfile, time, zipfile
HIER = os.path.dirname(os.path.abspath(__file__)); WURZEL = os.path.dirname(os.path.dirname(HIER))
sys.path.insert(0, os.path.join(WURZEL, 'tools', 'anleitung'))
TESTS = {}
def test(f): TESTS[f.__name__] = f; return f
def soll(was, ist, erwartet=True):
    gut = erwartet(ist) if callable(erwartet) else ist == erwartet
    print(('  ok      ' if gut else '  FEHLER  ') + was + ('' if gut else f': {str(ist)[:300]!r}' + ('' if callable(erwartet) else f' statt {erwartet!r}')), flush=True)
    if not gut: soll.fehler += 1
soll.fehler = 0
def warten(pg, rahmen, js, arg=None, sek=15):
    """Auf einen wahren Ausdruck warten; gibt den letzten Wert zurück."""
    ende = time.time() + sek; v = None
    while time.time() < ende:
        v = rahmen.evaluate(js, arg) if arg is not None else rahmen.evaluate(js)
        if v: return v
        pg.wait_for_timeout(200)
    return v
def rahmen(pg, js, sek=15):
    ende = time.time() + sek
    while time.time() < ende:
        for f in pg.frames:
            try:
                if f.evaluate(js): return f
            except Exception: pass
        pg.wait_for_timeout(200)
    raise Exception('Ansicht nicht gefunden: ' + js)

# ---------------- Hilfen ----------------
DRUCK = "window.__druck=[];window.print=()=>{window.__druck.push(Date.now())};"
# Internetausfall wie bei Firestore: Schreiben wird erst nach der Rückkehr bestätigt, Serverabfragen und Transaktionen schlagen fehl
AUSFALL = r"""(()=>{if(!window.__fs)return;const D=__fs.D.prototype,s=__fsStore,set=D.set,get=D.get;s.warte=s.warte||[];
D.set=function(d,o){const r=set.call(this,d,o);if(!s.aus)return r;return new Promise(ok=>s.warte.push(ok))};
D.get=function(o){if(s.aus&&o&&o.source==='server')return Promise.reject(Object.assign(Error('client is offline'),{code:'unavailable'}));return get.call(this,o)};
const mk=__fs.mkdb;__fs.mkdb=m=>{const d=mk(m),t=d.runTransaction;d.runTransaction=f=>s.aus?new Promise((_,n)=>setTimeout(()=>n(Object.assign(Error('client is offline'),{code:'unavailable'})),200)):t.call(d,f);return d}})()"""
AUS = "()=>{__fsStore.aus=true}"
AN = "()=>{__fsStore.aus=false;__fsStore.warte.splice(0).forEach(f=>f())}"
MERKER = "()=>Object.keys(ECWOffline.gemerkt()).length"
def neu(st, rolle='admin', extra=''):
    import bilder
    pg = st.seite(rolle); pg.add_init_script(DRUCK + AUSFALL + extra)
    pg.on('pageerror', lambda e: soll('kein Programmfehler', str(e)[:250], ''))
    pg.goto(bilder.B + 'index.html?ziel=startseite'); warten(pg, pg, "()=>document.querySelectorAll('#shGrid .shbtn').length>3&&!!window.ECWOffline"); pg.wait_for_timeout(2500)
    return pg
def verwaltung(st, bereich, *klicks):
    import bilder
    pg = neu(st); pg.evaluate("s=>{showView('admin');adminSection(s)}", bereich); pg.wait_for_timeout(4000)
    for k in klicks: pg.evaluate(bilder.KLICK, k); pg.wait_for_timeout(700)
    return pg
def pdf(pg, f):
    """Die Ansicht so drucken, wie der Browser sie drucken würde; gibt Seitentexte zurück."""
    html = f.evaluate("()=>{const d=document.documentElement.cloneNode(true);d.querySelectorAll('script').forEach(s=>s.remove());return '<base href=\"'+document.baseURI+'\">'+d.outerHTML}")
    import bilder
    q = pg.context.new_page(); q.goto(bilder.B + 'version.json'); q.set_content(html); q.wait_for_timeout(500)
    b = q.pdf(prefer_css_page_size=True, format='A4'); q.close(); return pdf_text(b)
def pdf_text(b):
    with tempfile.NamedTemporaryFile(suffix='.pdf') as t:
        t.write(b); t.flush(); return subprocess.run(['pdftotext', '-layout', t.name, '-'], capture_output=True, text=True, check=True).stdout.split('\f')[:-1]
def word(absaetze):
    b = io.BytesIO(); z = zipfile.ZipFile(b, 'w'); W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main'
    z.writestr('[Content_Types].xml', '<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>')
    z.writestr('_rels/.rels', '<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="r1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>')
    z.writestr('word/document.xml', f'<?xml version="1.0" encoding="UTF-8"?><w:document xmlns:w="{W}"><w:body>' + ''.join(f'<w:p><w:r><w:t>{a}</w:t></w:r></w:p>' for a in absaetze) + '<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1134" w:right="1134" w:bottom="1134" w:left="1134"/></w:sectPr></w:body></w:document>')
    z.close(); return b.getvalue()

# ---------------- Sicherung ----------------
@test
def sicherung(st):
    pg = verwaltung(st, 'backup')
    pg.evaluate("""()=>{window.showDirectoryPicker=undefined;const d=__fsStore.docs;d['appSettings/zeit']={a:__fs.TS.fromMillis(5000),l:[{b:1}]};
      d['reservierungBuchungstage/2027-01-02']={bahn:'3',name:'Muster Max'};d['smartphoneAnmeldung/mitglieder']={players:[{name:'Muster Max'}]};d['appData/clubhouseTemplates']={list:[{id:1,name:'Feier'}]};
      const t=Object.keys(d).find(k=>k.startsWith('turniere/'));window.T=t;d[t].archivErgebnisPdf={path:'turnierarchiv/x1/ergebnisliste.pdf'};
      __fsStore.dateien['turnierarchiv/x1/ergebnisliste.pdf']=new Blob(['%PDF-Beispiel'],{type:'application/pdf'});window.VOR=JSON.stringify(d)}""")
    with pg.expect_download(timeout=60000) as d: pg.evaluate("()=>document.getElementById('appBackupButton').click()")
    A = "()=>document.getElementById('sicherungsStatus').innerText"
    warten(pg, pg, "()=>/Umfang/.test(document.getElementById('sicherungsStatus').textContent)")
    soll('Anzeige: vollständig mit PDF', pg.evaluate(A), lambda t: 'Umfang: vollständig' in t and '1 Turnier-PDFs' in t and 'Es fehlt' not in t)
    for name, dok, erwartet in (
        ('Bereich fehlt', "{letzteZip:z,uebersprungen:['finanzen'],ergebnis:{zeit:z,mitglieder:5,pdfs:0,dokumente:9,pdfFehlt:0,pdfWeg:0}}", 'Es fehlt: Finanzen'),
        ('PDF fehlt', "{letzteZip:z,uebersprungen:[],ergebnis:{zeit:z,mitglieder:5,pdfs:0,dokumente:9,pdfFehlt:2,pdfWeg:0}}", 'Es fehlt: 2 Turnier-PDFs (Abruf nicht möglich)'),
        ('ältere Sicherung', "{letzteZip:z,uebersprungen:[],ergebnis:{zeit:'alt',pdfFehlt:3}}", 'ab der nächsten Sicherung')):
        pg.evaluate("()=>{const z=new Date().toISOString();__fsStore.docs['appSettings/datensicherung']=%s;ecwSicherungErinnerung.status(true)}" % dok); pg.wait_for_timeout(600)
        soll('Anzeige: ' + name, pg.evaluate(A), lambda t, e=erwartet: e in t and 'Umfang: vollständig' not in t)
    datei = tempfile.mktemp(suffix='.zip'); d.value.save_as(datei); z = zipfile.ZipFile(datei)
    j = json.loads(z.read(next(n for n in z.namelist() if n.startswith('Firestore_Sicherung')))); pfade = {x['path'] for x in j['documents']}
    vor = json.loads(pg.evaluate('VOR'))
    fehlt = sorted({p.split('/')[0] for p in vor if p not in pfade} - {'nachbau', 'technikVerlauf'})
    # Messwerte und der WhatsApp-Eingang (Zwischenablage) werden bewusst nicht gesichert
    soll('alle Datenbereiche in der Sicherung', [b for b in fehlt if b not in ('technik', 'sensors', 'statistik', 'whatsappEingang')], [])
    soll('Bahnreservierungen gesichert', 'reservierungBuchungstage/2027-01-02' in pfade)
    soll('Vereinsheim-Anlässe gesichert', 'appData/clubhouseTemplates' in pfade)
    soll('Turnier-PDF gesichert', z.read('Turnier-PDFs/turnierarchiv/x1/ergebnisliste.pdf'), b'%PDF-Beispiel')
    pg.evaluate("()=>{const d=__fsStore.docs;delete d[T];delete d['appSettings/zeit'];delete d['reservierungBuchungstage/2027-01-02'];delete __fsStore.dateien['turnierarchiv/x1/ergebnisliste.pdf'];document.getElementById('ecwRueck').open=true}")
    pg.set_input_files('#ecwRueckDatei', datei); warten(pg, pg, "()=>document.querySelectorAll('#ecwRueckBereich option').length>3")
    for b in ('turniere', 'appSettings', 'reservierungBuchungstage', 'Turnier-PDFs'):
        pg.select_option('#ecwRueckBereich', b); pg.click('#ecwRueckVergleich'); pg.wait_for_timeout(700); pg.click('#ecwRueckStart'); pg.wait_for_timeout(900)
        soll('zurückgeholt: ' + b, pg.inner_text('#ecwRueckStatus'), lambda t: 'zurück' in t.lower() and 'nicht' not in t.lower())
    G = "(k)=>{const s=v=>JSON.stringify(v,(k,x)=>x&&typeof x==='object'&&!Array.isArray(x)?Object.fromEntries(Object.entries(x).sort()):x);return s(JSON.parse(VOR)[k])===s(JSON.parse(JSON.stringify(__fsStore.docs[k]||null)))}"
    soll('Turnier wieder gleich', pg.evaluate(G, pg.evaluate('T'))); soll('Reservierung wieder gleich', pg.evaluate(G, 'reservierungBuchungstage/2027-01-02'))
    soll('Zeitangabe richtig', pg.evaluate("__fsStore.docs['appSettings/zeit'].a.toMillis()"), 5000)
    soll('PDF wieder da', pg.evaluate("__fsStore.dateien['turnierarchiv/x1/ergebnisliste.pdf']?.size"), 13)
    os.remove(datei)

# ---------------- Menü der Mitglieder-App ----------------
@test
def mitglieder_menue(st):
    pg = st.start('app'); LISTE = "()=>[...document.querySelectorAll('#menu nav button')].filter(b=>!b.hidden).map(b=>b.textContent.replace('›','').trim())"
    vorher = pg.evaluate(LISTE); soll('feste Punkte da', vorher.count('Turniereinladungen'), 1)
    def setzen(fest):
        pg.evaluate("""fest=>{const u=x=>new URL(x,location.href).href;__fsStore.docs['appSettings/smartphoneNavigation']={members:{invitations:fest},customLinks:{members:[
          {title:'Turniereinladungen',url:u('index.html#turniere'),visible:true},{title:'Einladungen Monate',url:u('index.html#turniere-monatsuebersicht'),visible:true},
          {title:'Halle',url:'https://example.org/halle',visible:true},{title:'Eigener Link',url:'https://example.org/',visible:true}]}};document.dispatchEvent(new Event('visibilitychange'))}""", fest)
        warten(pg, pg, "()=>document.querySelector('[data-smartphone-custom]')"); pg.wait_for_timeout(800); return pg.evaluate(LISTE)
    soll('eingeschaltet: nichts doppelt', setzen(True), vorher + ['Eigener Link'])
    soll('ausgeschaltet: eigener Link bleibt', setzen(False), [x for x in vorher if x != 'Turniereinladungen'] + ['Turniereinladungen', 'Einladungen Monate', 'Eigener Link'])

# ---------------- Drucken ----------------
@test
def todo_handy(st):
    """To-do-Liste in der Verwaltung am Handy: abhaken, eintragen, Änderungen vom PC behalten, nur für Administratoren."""
    pg = st.start('mobil'); LAGER = "()=>JSON.parse(JSON.stringify(__fsStore.docs['adminChecklists/state']))"
    soll('Kachel sichtbar', pg.evaluate("()=>!!document.getElementById('tileTodo').offsetParent")); pg.click('#tileTodo'); warten(pg, pg, "()=>document.querySelector('.todo-karte')")
    soll('offene Punkte', pg.evaluate("()=>[...document.querySelectorAll('#todoPunkte>.todo-karte>b')].map(b=>b.textContent)"), ['Bahn 2: Lampe tauschen', 'Getränke bestellen'])
    pg.evaluate("()=>{const d=__fsStore.docs['adminChecklists/state'];d.topics=[...d.topics,{id:'pc',title:'Vom PC',description:'',status:0}]}")
    pg.click('.todo-karte .todo-wahl button:nth-of-type(3)'); warten(pg, pg, "()=>document.getElementById('todoStatus').textContent.startsWith('Gespeichert')")
    d = pg.evaluate(LAGER); soll('fertig gespeichert, PC-Eintrag bleibt', [(x['id'], x['status']) for x in d['topics']], [('1', 3), ('2', 2), ('3', 3), ('pc', 0)])
    pg.click('#todoReiter button:nth-of-type(2)'); pg.click('#todoNeu summary'); pg.fill('#todoTitel', '<b>Neu</b>'); pg.click('#todoNeuForm button'); warten(pg, pg, "()=>document.querySelectorAll('.todo-karte').length===2")
    soll('neuer Testpunkt', pg.evaluate(LAGER)['tests'][-1], lambda x: x['title'] == '<b>Neu</b>' and x['status'] == 0 and x['id']); soll('Text wird nicht als Code gelesen', pg.evaluate("()=>document.querySelectorAll('.todo-karte b b').length"), 0)
    pg.evaluate("()=>history.back()"); pg.wait_for_timeout(500); soll('Zurück-Taste führt zum Startmenü', pg.evaluate("()=>!!document.getElementById('homeView').offsetParent&&!document.getElementById('todoView').offsetParent"))
    pg.evaluate("()=>{profile={admin:false,tv:true};applyTiles()}"); soll('ohne Administratorrecht keine Kachel', pg.evaluate("()=>!!document.getElementById('tileTodo').offsetParent"), False)

@test
def serienbrief(st):
    pg = verwaltung(st, 'mv'); f = rahmen(pg, "typeof serialOpen==='function'"); f.evaluate('serialOpen()')
    q = pg.context.new_page(); q.set_content('<p>Seite eins PDF</p><p style="break-before:page">Seite zwei PDF</p>'); brief = q.pdf(format='A4'); q.close()
    for name, art, inhalt, seiten in (('b.docx', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', word(['Liebe Mitglieder', 'Brief aus Word']), 2), ('b.pdf', 'application/pdf', brief, 3)):
        f.set_input_files('#serialFile', {'name': name, 'mimeType': art, 'buffer': inhalt})
        warten(pg, f, "()=>document.querySelector('.serialPreviewPage')||document.querySelector('#serialPreviewPages .notice')")
        soll(name + ': Vorschau', f.evaluate("document.querySelectorAll('.serialPreviewPage').length"), seiten - 1)
        f.evaluate("()=>{serialSelectAll(false);document.querySelectorAll('[data-serial-key]')[0].click();document.querySelectorAll('[data-serial-key]')[1].click();window.__druck=[];return serialPrint()}")
        soll(name + ': Drucken geöffnet', bool(warten(pg, f, '()=>window.__druck.length')))
        t = pdf(pg, f); soll(name + ': Seiten', len(t), 2 * seiten); soll(name + ': Anschrift', t[1], lambda x: 'Muster' in x)
        if name == 'b.docx': soll('Text aus Word', t[2], lambda x: 'Brief aus Word' in x)
        f.evaluate("window.dispatchEvent(new Event('afterprint'))"); pg.wait_for_timeout(300)

@test
def mitgliederliste(st):
    """Ausgetretene und Verstorbene: nur auf Wunsch in der Liste, nie in Briefen, Geburtstagen oder Passlisten."""
    pg = verwaltung(st, 'mv', 'Mitglieder bearbeiten'); f = rahmen(pg, "typeof mvListeOpen==='function'&&S.members?.length>5")
    f.evaluate("""()=>{const j=new Date().getFullYear(),p={address:'Musterweg 99',zip:'00000',city:'Musterstadt',phoneMobile:'0000 / 999',email:'weg@beispiel.de',birthDate:(j-70)+'-12-30'};
      S.members.push({...p,id:'x1',lastName:'Weggang',firstName:'Willi',exitType:'departed',exitDate:j+'-01-01'},{...p,id:'x2',lastName:'Gedenk',firstName:'Gustl',exitType:'deceased',exitDate:(j-1)+'-05-05'});
      S.passes.push({id:901,memberId:'x1',lastName:'Weggang',firstName:'Willi',passportNo:'P-901'},{id:902,lastName:'Gedenk',firstName:'Gustl',passportNo:'P-902'});
      window.__w=[];window.open=()=>{const w={document:{write:h=>__w.push(h),close(){}},focus(){},print(){}};return w};renderM();renderMembersPasses();renderSerialMembers();calendar()}""")
    frei = lambda t: 'Weggang' not in t and 'Gedenk' not in t
    for was, feld in (('Mitgliederliste', '#mb'), ('Serienbrief', '#serialMembers'), ('Passliste', '#mpb'), ('Geburtstagskalender', '#cal')):
        soll(was + ' ohne Ausgetretene und Verstorbene', f.evaluate("s=>document.querySelector(s).textContent", feld), lambda t: frei(t) and 'Muster' in t)
    f.evaluate("()=>serialSelectAll(true)"); soll('„Alle auswählen“ nimmt nur aktuelle', f.evaluate("()=>serialSelected.has('x1')||serialSelected.has('x2')"), False)
    f.evaluate("()=>printRound()"); soll('runde Geburtstage ohne Ausgetretene und Verstorbene', f.evaluate("()=>__w.pop()"), frei)
    def druck(*an):
        f.evaluate("an=>{mvListeOpen();for(const k of ['active','departed','deceased'])document.getElementById('ml_'+k).checked=an.includes(k);mvListeStand();mvListeDrucken()}", list(an)); return f.evaluate("()=>__w.pop()||''")
    f.evaluate("()=>mvListeOpen()"); soll('Vorauswahl', f.evaluate("()=>['active','departed','deceased'].map(k=>document.getElementById('ml_'+k).checked)"), [True, False, False])
    soll('Druck aktuelle', druck('active'), lambda t: frei(t) and 'Muster' in t)
    soll('Druck ausgetretene', druck('departed'), lambda t: 'Weggang' in t and 'Gedenk' not in t and 'Max' not in t)
    soll('Druck verstorbene', druck('deceased'), lambda t: 'Gedenk' in t and 'Weggang' not in t)
    alle = druck('active', 'departed', 'deceased')
    soll('alle in eigenen Abschnitten', alle.count('<section>'), 3); soll('keine Kontaktdaten Ausgetretener und Verstorbener', alle, lambda t: 'Musterweg 99' not in t and 'weg@beispiel' not in t and '0000 / 999' not in t)
    soll('leere Auswahl sperrt die Knöpfe', (druck(), f.evaluate("()=>[...document.querySelectorAll('#mvListeModal [data-ml]')].every(b=>b.disabled)")), ('', True))
    f.evaluate("()=>{for(const k of ['active','departed','deceased'])document.getElementById('ml_'+k).checked=true;mvListeStand()}")
    with pg.expect_download(timeout=15000) as d: f.evaluate("()=>mvListeExcel()")
    mappe = zipfile.ZipFile(d.value.path()).read('xl/workbook.xml').decode(); soll('Excel mit drei Blättern', all(f'name="{n}"' in mappe for n in ('Aktuelle', 'Ausgetretene', 'Verstorbene')))
    with pg.expect_download(timeout=15000) as d: f.evaluate("()=>mvListeCsv()")
    csv = open(d.value.path(), encoding='utf-8-sig').read(); soll('CSV mit Status', csv, lambda t: '"Verstorben"' in t and '"Ausgetreten"' in t and '"Aktuell"' in t and 'Musterweg 99' not in t)
    # Wieder eingelesen dürfen sie nicht als aktuelle Mitglieder entstehen
    f.evaluate("()=>{window.confirm=()=>true;window.alert=()=>{};S.members=S.members.filter(m=>m.id!=='x1'&&m.id!=='x2')}")
    f.evaluate("t=>importMemberFile(new File([t],'m.csv'))", csv); pg.wait_for_timeout(800)
    soll('Import behält den Status', f.evaluate("()=>['Weggang','Gedenk'].map(n=>{const m=S.members.find(x=>x.lastName===n);return m?.exitType+' '+/^\\d{4}-/.test(m?.exitDate)})"), ['departed true', 'deceased true'])
    f.evaluate("()=>{S.members.push({id:'x3',lastName:'Gedenk',firstName:'Gustl'});renderM()}"); soll('Hinweis bei doppeltem Eintrag', f.inner_text('#memberDoppelt'), lambda t: 'Gustl Gedenk (verstorben)' in t)

@test
def spendenbestaetigung(st):
    pg = verwaltung(st, 'mv'); f = rahmen(pg, "typeof printSponsorReceipt==='function'&&S.sponsors?.length>0"); f.evaluate("()=>{printSponsorReceipt(S.sponsors[0].id)}")
    warten(pg, f, "()=>document.querySelector('select[data-p]')")
    f.evaluate("()=>{const s=document.querySelector('select[data-p]');s.value=[...s.options].map(o=>o.value).find(x=>x);s.closest('div[style*=fixed]').querySelector('[data-ok]').click()}")
    soll('PDF erstellt', bool(warten(pg, f, "()=>document.querySelector('#ecwDocModal [data-dl]')?.href")))
    b = bytes(f.evaluate("async()=>[...new Uint8Array(await (await fetch(document.querySelector('#ecwDocModal [data-dl]').href)).arrayBuffer())]")); t = pdf_text(b)
    soll('eine Seite', len(t), 1); soll('Firma und Titel', t[0], lambda x: 'Musterfirma' in x and 'Geldzuwendung' in x)

@test
def auslosung(st):
    import bilder
    pg = neu(st, 'wb'); pg.evaluate(bilder.KACHEL, 'Ergebnisse Cups'); pg.wait_for_timeout(600); pg.evaluate(bilder.KACHEL, 'auslosung'); f = rahmen(pg, "typeof handlePrintAction==='function'&&!!document.getElementById('draw-transfer-panel')")
    f.evaluate("""()=>{const s=document.createElement('script');s.textContent="players=Array.from({length:16},(_,i)=>'Spieler '+(i+1));savedDrawResultTeams=[0,1,2,3].map(t=>({name:'Mannschaft '+(t+1),group:'A',members:players.slice(t*4,t*4+4),captain:players[t*4],moar:players[t*4+1]}));handlePrintAction()";document.body.append(s)}""")
    soll('Drucken geöffnet', f.evaluate('window.__druck.length'), 1); t = pdf(pg, f)
    soll('eine Seite', len(t), 1); soll('alle Spieler, keine Bedienfelder', t[0], lambda x: 'Spieler 16' in x and 'Mannschaft 4' in x and 'SKMR' not in x and 'übernehmen' not in x)

# ---------------- Excel ----------------
@test
def excel(st):
    pg = verwaltung(st, 'tv'); f = rahmen(pg, "!!window.ECWTurnierImporte&&!!document.getElementById('vereineImportBtn')"); pg.wait_for_timeout(3000)
    for knopf, name in (('vereineImportBtn', 'Vorlage_Vereinsliste'), ('archivImportBtn', 'Vorlage_Turnierarchiv')):
        f.evaluate("k=>document.getElementById(k).click()", knopf); pg.wait_for_timeout(300)
        with pg.expect_download(timeout=15000) as d: f.evaluate("()=>[...document.querySelectorAll('dialog[data-listen-import] button')].find(b=>b.textContent.includes('Excel')).click()")
        pfad = d.value.path(); soll(name, d.value.suggested_filename, name + '.xlsx'); soll('gültige Excel-Datei', 'xl/workbook.xml' in zipfile.ZipFile(pfad).namelist())
        f.evaluate("()=>document.querySelector('dialog[data-listen-import]').close()")
    f.evaluate("()=>document.getElementById('vereineImportBtn').click()")
    daten = bytes(f.evaluate("()=>{const m=XLSX.utils.book_new();XLSX.utils.book_append_sheet(m,XLSX.utils.aoa_to_sheet([['Verein'],['SV Exempelheim']]),'Liste');return [...new Uint8Array(XLSX.write(m,{bookType:'xlsx',type:'array'}))]}"))
    f.set_input_files('dialog[data-listen-import] input[type=file]', {'name': 'v.xlsx', 'mimeType': 'application/octet-stream', 'buffer': daten}); pg.wait_for_timeout(800)
    soll('Vorschau', f.inner_text('dialog[data-listen-import]'), lambda t: '1 neu' in t and 'SV Exempelheim' in t)
    f.evaluate("()=>[...document.querySelectorAll('dialog[data-listen-import] button')].find(b=>b.textContent.includes('übernehmen')).click()"); pg.wait_for_timeout(1000)
    soll('Verein gespeichert', pg.evaluate("()=>Object.entries(__fsStore.docs).some(([k,v])=>k.startsWith('vereine/')&&JSON.stringify(v).includes('SV Exempelheim'))"))

# ---------------- Internetausfall ----------------
def neustart(pg, st):
    """Gerät aus und wieder an: neue Seite im selben Browser, Datenbank ohne die nicht übertragenen Eingaben."""
    import bilder
    q = pg.context.new_page(); q.add_init_script(DRUCK + AUSFALL); pg.close(run_before_unload=False); q.goto(bilder.B + 'index.html?ziel=startseite'); warten(q, q, "()=>!!window.ECWOffline"); q.wait_for_timeout(5000); return q
@test
def ausfall_cup(st):
    import bilder
    pg = neu(st, 'wb'); pg.evaluate(bilder.KACHEL, 'Ergebnisse Cups'); pg.wait_for_timeout(500); pg.evaluate(bilder.KACHEL, 'Duo Cup'); f = rahmen(pg, "typeof saveData==='function'&&typeof tournaments!=='undefined'"); pg.wait_for_timeout(2500); pg.evaluate(AUS)
    for _ in range(3):
        f.evaluate("()=>{for(const t of Object.values(tournaments))for(const g in t.groups)for(const x of Object.values(t.groups[g].matches||{}))if(!x.completed){Object.assign(x,{completed:true,pointsA:77,pointsB:1,games:[]});saveData();return}}"); pg.wait_for_timeout(300)
    pg.wait_for_timeout(6500); soll('Hinweis am Bildschirm', pg.inner_text('#ecwOfflineHinweis'), lambda t: 'Kein Internet' in t); soll('auf dem Gerät gemerkt', pg.evaluate(MERKER), 1)
    q = neustart(pg, st)
    soll('nach Neustart nachgetragen', q.evaluate("()=>(JSON.stringify(__fsStore.docs['turnierauswertung/cup']).match(/\"pointsA\":77/g)||[]).length"), 3); soll('Merker leer', q.evaluate(MERKER), 0)

@test
def ausfall_montags_solo(st):
    pg = neu(st); pg.evaluate("()=>{showView('admin');ECWMontagsSolo.open()}"); warten(pg, pg, "()=>document.querySelector('[data-ms-free]')"); pg.evaluate(AUS)
    for n in ('Offline Otto', 'Offline Emil'):
        pg.evaluate("n=>{const i=[...document.querySelectorAll('[data-ms-free]')].pop();i.value=n;document.querySelector('[data-ms-add=\"'+i.dataset.msFree+'\"]').click()}", n); pg.wait_for_timeout(500)
    pg.wait_for_timeout(2500); soll('beide Eingaben gemerkt', pg.evaluate("()=>JSON.stringify(ECWOffline.gemerkt())"), lambda t: 'Offline Otto' in t and 'Offline Emil' in t)
    pg.evaluate(AN); pg.wait_for_timeout(1000); soll('übertragen', pg.evaluate("()=>JSON.stringify(__fsStore.docs)"), lambda t: 'Offline Otto' in t and 'Offline Emil' in t); soll('Merker leer', pg.evaluate(MERKER), 0)

@test
def doppel_ko(st):
    """Doppel KO am Whiteboard: in der Datenbank speichern, ändern, archivieren, wieder öffnen und löschen."""
    pg = st.start('info'); pg.evaluate("()=>{window.confirm=()=>true}"); DOK = "()=>Object.entries(__fsStore.docs).filter(([k,d])=>k.startsWith('doppelKoTurniere/')&&d.name==='Speichertest')"
    import bilder
    for k in ('Neue Spielarten', 'Doppel KO'): pg.evaluate(bilder.KACHEL, k); pg.wait_for_timeout(500)
    f = rahmen(pg, "!!document.getElementById('cloudSelect')&&/bereit|geladen/.test(document.getElementById('cloudStatus').textContent)"); f.evaluate("()=>{window.confirm=()=>true;window.alert=()=>{}}")
    STATUS = "()=>{const t=document.getElementById('cloudStatus').textContent;return /gespeichert|✗/.test(t)&&t}"
    f.evaluate("()=>{document.getElementById('cloudNew').click();document.getElementById('example').click();document.getElementById('tournamentName').value='Speichertest';document.getElementById('create').click()}")
    soll('in Firebase gespeichert', warten(pg, f, STATUS), lambda t: t and '✓ Firebase gespeichert' in t)
    d = pg.evaluate(DOK); soll('ein Turnier mit 9 Spielern', [len(x['state']['players']) for _, x in d], [9])
    soll('nur erlaubte Felder', d and sorted(d[0][1]), ['archived', 'date', 'name', 'revision', 'state', 'updatedAt', 'updatedBy'])
    f.evaluate("()=>document.getElementById('cloudArchive').click()"); pg.wait_for_timeout(1200); soll('Änderung gespeichert', pg.evaluate(DOK), lambda x: x and x[0][1]['archived'] is True and x[0][1]['revision'] > d[0][1]['revision'])
    f.evaluate("()=>document.getElementById('cloudDelete').click()"); pg.wait_for_timeout(1000); soll('gelöscht', pg.evaluate(DOK), [])

@test
def ausfall_pyramide(st):
    import bilder
    pg = neu(st); pg.evaluate("()=>openExternalPage(soloPyramideAdminUrl(false),'Solo Pyramide')"); f = rahmen(pg, "typeof save==='function'&&typeof saveAdminSettings==='function'"); pg.wait_for_timeout(2500); pg.evaluate(AUS)
    f.evaluate("()=>openAdminMenu('general')"); pg.wait_for_timeout(300)
    soll('Einstellung geändert', f.evaluate("()=>{const i=[...document.querySelectorAll('input[type=text]')].filter(e=>e.offsetParent)[0];if(!i)return false;i.value='Pyramide Ausfalltest';saveAdminSettings();return true}"))
    pg.wait_for_timeout(6500); soll('Hinweis am Bildschirm', pg.inner_text('#ecwOfflineHinweis'), lambda t: 'Kein Internet' in t); soll('auf dem Gerät gemerkt', pg.evaluate("()=>JSON.stringify(ECWOffline.gemerkt())"), lambda t: 'Ausfalltest' in t)
    q = neustart(pg, st); soll('nach Neustart nachgetragen', q.evaluate("()=>JSON.stringify(__fsStore.docs['soloPyramide/state'])"), lambda t: 'Ausfalltest' in t)

# ---------------- Start ohne Internet ----------------
@test
def start_ohne_internet(st):
    """Mit dem echten Firebase-Programm und dem echten Service Worker; Anmeldung nachgebildet, keine Datenbankverbindung."""
    import base64, http.server, threading, bilder, beispieldaten as daten
    # 1. Was merkt sich das Whiteboard? (Nachbau der Datenbank)
    pg = neu(st, 'wb'); pg.wait_for_timeout(9000); pg.evaluate('()=>ECWOfflineStart._ablegen()'); pg.wait_for_timeout(500); pg.evaluate('()=>ECWOfflineStart._schreiben()'); pg.wait_for_timeout(800)
    LESEN = "async()=>{const d=await ECWOfflineStart._auf(),h=m=>new Promise(ok=>{const r=d.transaction('docs').objectStore('docs')[m]();r.onsuccess=()=>ok(r.result)});const k=await h('getAllKeys'),v=await h('getAll');return k.map((x,i)=>[x,v[i]])}"
    kopie = pg.evaluate(LESEN); namen = [k for k, _ in kopie]
    soll('Anzeigedaten gemerkt', len(namen), lambda n: n > 20); soll('eigene Rechte gemerkt', 'users/wb' in namen); soll('Ergebnisse gemerkt', 'turnierauswertung/cup' in namen and 'soloPyramide/state' in namen)
    soll('keine Mitgliederliste, Finanzen oder Steuerbefehle', [n for n in namen if n.startswith(('ecw/state', 'finanzen', 'technik', 'sensors'))], [])
    a = neu(st, 'admin'); a.wait_for_timeout(3000); a.evaluate('()=>ECWOfflineStart._schreiben()'); a.wait_for_timeout(500); soll('andere Konten merken nichts', len(a.evaluate(LESEN)), 0)

    # 2. Echtes Gerät: eigener kleiner Webserver
    zustand = {'version': None, 'netz': True}
    class H(http.server.SimpleHTTPRequestHandler):
        def __init__(s, *x): super().__init__(*x, directory=WURZEL)
        def log_message(s, *x): pass
        def do_GET(s):
            if not zustand['netz']: s.close_connection = True; s.connection.close(); return
            if zustand['version'] and s.path.split('?')[0] == '/index.html':
                b = open(os.path.join(WURZEL, 'index.html'), 'rb').read().replace(b'<head>', b'<head><!--neu-->', 1); s.send_response(200); s.send_header('Content-Type', 'text/html'); s.send_header('Content-Length', str(len(b))); s.end_headers(); s.wfile.write(b); return
            super().do_GET()
        def finish(s):
            try: super().finish()
            except Exception: pass
    srv = http.server.ThreadingHTTPServer(('127.0.0.1', 0), H); threading.Thread(target=srv.serve_forever, daemon=True).start(); U = f'http://127.0.0.1:{srv.server_port}/index.html?ziel=startseite'
    b64 = lambda o: base64.urlsafe_b64encode(json.dumps(o).encode()).decode().rstrip('='); jetzt = int(time.time())
    token = b64({'alg': 'none'}) + '.' + b64({'sub': 'wb', 'user_id': 'wb', 'iat': jetzt, 'exp': jetzt + 3600, 'firebase': {'sign_in_provider': 'password'}}) + '.x'; mail = daten.U['wb']['email']
    c = st.b.new_context(viewport={'width': 1600, 'height': 900}, locale='de-DE', timezone_id='Europe/Berlin'); KOPF = {'access-control-allow-origin': '*', 'access-control-allow-headers': '*'}
    def weg(r):
        u = r.request.url.split('?')[0]
        if u.startswith('http://127.0.0.1'): return r.continue_() if zustand['netz'] else r.abort()
        if not zustand['netz']: return r.abort()
        if 'identitytoolkit' in u: return r.fulfill(headers=KOPF, json={'users': [{'localId': 'wb', 'email': mail, 'providerUserInfo': []}]} if 'lookup' in u else {'localId': 'wb', 'email': mail, 'idToken': token, 'refreshToken': 'r', 'expiresIn': '3600', 'registered': True})
        if 'gstatic.com/firebasejs' in u:
            f = os.path.join(bilder.NM, 'firebase-' + u.split('/')[-2], u.split('/')[-1])   # ohne Zugang zu gstatic.com: dieselben Dateien aus npm (firebase-10.8.0@npm:firebase@10.8.0 usw.)
            return r.fulfill(path=f, content_type='text/javascript', headers=KOPF) if os.path.isfile(f) else r.continue_()
        return r.abort()
    c.route('**/*', weg); pg = c.new_page(); pg.goto(U); warten(pg, pg, "()=>!!window.firebaseAuth&&!!window.ECWOfflineStart")
    pg.evaluate("m=>firebaseAuth.signInWithEmailAndPassword(m,'x').then(()=>1)", mail)
    pg.evaluate("""async zeilen=>{const d=await ECWOfflineStart._auf();await new Promise(ok=>{const t=d.transaction('docs','readwrite');for(const [k,v] of zeilen)t.objectStore('docs').put(v,k);t.oncomplete=ok});localStorage.setItem('ecw-offline-stand',String(Date.now()));
      const r=await navigator.serviceWorker.ready;r.active.postMessage({art:'ecw-offline-ablegen',version:ECW_APP_VERSION})}""", kopie)
    soll('Programm abgelegt', bool(warten(pg, pg, "async()=>{for(const n of await caches.keys()){const c=await caches.open(n);if(await c.match(new URL('__fertig',document.baseURI).href))return true}return false}", sek=60)))
    zustand['version'] = 2; q = c.new_page(); q.goto(U); soll('mit Internet immer die neueste Seite', '<!--neu-->' in q.content()); soll('kein Offline-Hinweis mit Internet', q.evaluate("()=>!!window.ECW_OFFLINE_START"), False); q.close()

    # 3. Internet weg, Gerät neu starten
    pg.close(run_before_unload=False); zustand['netz'] = False; c.set_offline(True); pg = c.new_page(); pg.on('pageerror', lambda e: soll('kein Programmfehler', str(e)[:250], '')); pg.goto(U)
    soll('Startseite erscheint', bool(warten(pg, pg, "()=>document.querySelectorAll('#shGrid .shbtn').length>3&&document.querySelector('#shGrid').offsetParent!==null", sek=40)))
    soll('Hinweis mit Stand', pg.evaluate("()=>document.getElementById('ecwOfflineStart')?.textContent"), lambda t: 'Ohne Internet gestartet – Stand vom' in str(t))
    soll('als Informationssystem angemeldet', pg.evaluate("()=>firebaseAuth.currentUser?.uid+'/'+isWhiteboardUser()"), 'wb/true')
    soll('Termine aus der Kopie', warten(pg, pg, "()=>ecwPlannerEvents().length"), lambda n: n > 0)
    if os.environ.get('ECW_TEST_BILD'): pg.wait_for_timeout(3000); pg.screenshot(path=os.environ['ECW_TEST_BILD'].replace('.png', '-start.png'))
    pg.evaluate(bilder.KACHEL, 'Ergebnisse Cups'); pg.wait_for_timeout(600); pg.evaluate(bilder.KACHEL, 'Duo Cup'); f = rahmen(pg, "typeof saveData==='function'&&typeof tournaments!=='undefined'&&Object.keys(tournaments).length>0", 30)
    soll('Cup-Ergebnisse aus der Kopie', f.evaluate("()=>JSON.stringify(tournaments).length"), lambda n: n > 500)
    vorher = pg.evaluate("async()=>ECWOffline._kurz((await firestoreDb.doc('turnierauswertung/cup').get({source:'cache'})).data())")
    f.evaluate("()=>{for(const t of Object.values(tournaments))for(const g in t.groups)for(const x of Object.values(t.groups[g].matches||{}))if(!x.completed){Object.assign(x,{completed:true,pointsA:77,pointsB:1,games:[]});saveData();return}}")
    soll('neue Eingabe auf dem Gerät gemerkt', warten(pg, pg, "()=>JSON.stringify(ECWOffline.gemerkt()).includes('77')"))
    if os.environ.get('ECW_TEST_BILD'): pg.screenshot(path=os.environ['ECW_TEST_BILD'])

    soll('Stand vor der Eingabe richtig gemerkt (sonst fälschlich Frage nach anderem Gerät)', pg.evaluate("()=>Object.values(ECWOffline.gemerkt()).find(x=>x.pfad==='turnierauswertung/cup')?.basis"), vorher)

    # 4. Gerät ohne Kopie (Handy, PC): kurzer Hinweis wie bisher
    pg.evaluate("async()=>{for(const n of await caches.keys())await caches.delete(n)}"); pg.close(run_before_unload=False); pg = c.new_page(); pg.goto(U); soll('ohne Kopie: Hinweis', 'Keine Internetverbindung' in pg.content())
    c.close(); srv.shutdown()

# ---------------- Ablauf ----------------
def einzeln(name):
    import bilder
    from playwright.sync_api import sync_playwright
    with sync_playwright() as p:
        st = bilder.Studio(p)
        try: TESTS[name](st)
        except Exception as e: soll('Ablauf', f'{type(e).__name__}: {e}'[:600], '')
        st.b.close()
    return 1 if soll.fehler else 0
def main(wahl):
    namen = [n for n in TESTS if not wahl or any(n.startswith(w) for w in wahl)]; offen = list(namen); laeuft = {}; schlecht = []
    while offen or laeuft:
        while offen and len(laeuft) < max(2, min(4, os.cpu_count() or 2)):
            n = offen.pop(0); aus = tempfile.TemporaryFile('w+'); laeuft[n] = (subprocess.Popen([sys.executable, __file__, '--einzeln', n], stdout=aus, stderr=subprocess.STDOUT), aus, time.time())
        for n, (p, aus, ab) in list(laeuft.items()):
            if p.poll() is None and time.time() - ab > 180: p.kill(); p.wait()
            if p.poll() is not None:
                aus.seek(0); print(f'{n} ({time.time() - ab:.0f} s): ' + ('in Ordnung' if p.returncode == 0 else 'FEHLER') + '\n' + aus.read(), flush=True); del laeuft[n]
                if p.returncode: schlecht.append(n)
        time.sleep(.2)
    print(f'{len(namen) - len(schlecht)} von {len(namen)} Tests in Ordnung' + (': FEHLER bei ' + ', '.join(schlecht) if schlecht else '')); return 1 if schlecht or not namen else 0
if __name__ == '__main__': sys.exit(einzeln(sys.argv[2]) if sys.argv[1:2] == ['--einzeln'] else main(sys.argv[1:]))
