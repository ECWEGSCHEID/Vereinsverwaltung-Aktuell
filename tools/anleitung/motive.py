"""Motive der Bedienungsanleitung: welche Ansicht, welche gelben Nummern (Reihenfolge wie in anleitung/inhalt.js)."""
from bilder import bild, ZURUECK, KACHEL, KLICK, Z, E

def info(st, *kacheln, js='', warte=2500, h=900):
    pg = st.start('info', h=h); pg.evaluate(ZURUECK); pg.wait_for_timeout(500)
    for k in kacheln: pg.evaluate(KACHEL, k); pg.wait_for_timeout(400)
    if js: pg.evaluate(js)
    pg.wait_for_timeout(warte); return pg
def extern(st, seite, warte=5000, titel='Bahn Reservierung'): return info(st, js="openExternalPage(new URL('%s',location.href).href,'%s')" % (seite, titel), warte=warte)
def nutz(st, name, warte=4500):
    pg = info(st, js='ecwUtility.open()', warte=600)
    pg.evaluate("t=>[...document.querySelectorAll('.utility-hex-tile')].find(e=>e.textContent.replace(/\\s+/g,' ').includes(t)).click()", name); pg.wait_for_timeout(warte); return pg
def verw(st, bereich=None, *klicks, warte=2000, js='', h=900, oben=None):
    pg = st.start('verw', h=h); pg.evaluate("document.querySelectorAll('dialog[open]').forEach(d=>d.close())")
    if bereich: pg.evaluate("s=>{showView('admin');adminSection(s)}", bereich); pg.wait_for_timeout(warte)
    if js: pg.evaluate(js); pg.wait_for_timeout(warte)
    for k in klicks: pg.evaluate(KLICK, k); pg.wait_for_timeout(900)
    return pg
def app(st, punkt=None, warte=4500):
    pg = st.start('app'); pg.evaluate("(()=>{const m=document.getElementById('module'),d=document.getElementById('detail');if(!m.hidden)document.getElementById('module-back').click();else if(!d.hidden)document.getElementById('back').click()})()"); pg.wait_for_timeout(500)
    if punkt: pg.click(f'[data-mobile-feature={punkt}]'); pg.wait_for_timeout(warte)
    return pg
def einfach(name, pg_fn, nr):
    @bild(name)
    def f(st): st.speichern(name, st.foto(pg_fn(st), name, nr))

# ---------------- Kapitel 1 ----------------
@bild('anmelden')
def _(st):
    pg = st.seite('none'); pg.goto('https://ecwegscheid.github.io/Vereinsverwaltung-Aktuell/index.html?ziel=startseite'); pg.wait_for_timeout(4000)
    st.speichern('anmelden', st.foto(pg, 'anmelden', [('css:#firebaseLoginEmail', 0, .5), ('css:#firebaseLoginPassword', 0, .5), ('Anmelden', 0, .5), ('Abbrechen…', 1, .5), ('Kennwort vergessen?', 0, .5)]))
einfach('startseite', lambda s: info(s, warte=1500), [('css:#shGrid .shbtn', .5, .12), ('css:#shGrid .hassub', .5, .12), ('css:.ecw-ribbon-news', .03, .5), ('css:.ecw-temp-cell', .08, -.35), ('css:#ecwRibbonClock', .12, -.35), ('css:#shUserLogin', .1, -.35), ('css:#appVersion', 1.05, .6), ('css:#ecwHomeLogin', 1.05, .6)])
@bild('ruhebildschirm')
def _(st):
    pg = info(st, js="ECWRuhebildschirm._setzen({an:false,minuten:60,sekunden:600});ECWRuhebildschirm.zeigen()", warte=2500)
    st.speichern('ruhebildschirm', st.foto(pg, 'ruhebildschirm', [('css:#ecwRuhe .rb-zeit', .5, -.2), ('css:#ecwRuhe .rb-tit', .97, .5), ('css:#ecwRuhe .rb-punkte i', 0, -1.2)]))
    pg.evaluate("ECWRuhebildschirm.verbergen()")
einfach('untermenue', lambda s: info(s, 'Ergebnisse Cups', warte=800), [('css:#shGrid .shbtn', .5, .12), Z])
einfach('einladungen-monate', lambda s: info(s, js="openTournamentMonthsOverview()", warte=1200), [('css:.month-tile.has-items', .08, .15), ('css:.month-tile:not(.has-items)', .08, .15), Z])
einfach('einladungen-monat', lambda s: info(s, js="openTournamentMonthsOverview();openTournamentMonth('2027-01')", warte=1500), [('css:#tContent img', .1, .06), ('css:#nextMonthBtn', 0, .5), ('css:#tMonthsBtn', 0, .5), E, ('Zurück zum Startmenü', 1, .5)])
einfach('termine', lambda s: info(s, 'Termin Kalender'), [('css:#tpStats', 0, .5), ('css:#tpPeriodFilter', .1, 0), ('css:#tpTypeFilter', .1, 0), ('css:#tpSearch', .1, 0), ('Aktueller Termin', 0, 0), ('Turnierliste aktualisieren', 0, 0), ('Historie', 0, 0), ('Jahresauswertung', 0, 0), ('Besuchte Turniere', 0, 0), ('css:[data-tp-field=reportedBy]', 0, .5), ('css:[data-tp-field=players]', 0, .5)])
def res(s):
    pg = extern(s, 'reservierung.html'); f = [x for x in pg.frames if 'reservierung.html' in x.url][0]
    f.evaluate("(()=>{const e=[...document.querySelectorAll('td,div')].find(x=>x.children.length===0&&x.textContent.trim()==='13:30');e&&e.scrollIntoView({block:'start'})})()"); pg.wait_for_timeout(500); return pg
einfach('reservierung', res, [('Aktualisieren', 0, 0), ('css:input[type=date]', .5, 0), ('Heute', 0, 0), ('Tag', 0, 0), ('Woche', 1, 0), ('Bahn 1', .5, 1), ('✓', .5, .5), ('+', .5, .5), Z])
def resneu(s):
    pg = res(s); f = [x for x in pg.frames if 'reservierung.html' in x.url][0]
    f.evaluate("(()=>{const c=[...document.querySelectorAll('[onclick]')].find(e=>/2026-12-26/.test(e.getAttribute('onclick'))&&/Bahn 1/.test(e.getAttribute('onclick'))&&/18:00/.test(e.getAttribute('onclick')));if(!c)throw Error('kein Feld '+[...document.querySelectorAll('td[onclick],div[onclick]')].slice(0,3).map(e=>e.getAttribute('onclick')).join('|'));c.click()})()"); pg.wait_for_timeout(1200); return pg
einfach('reservierung-neu', resneu, [('css:#whiteboard-booker-name', 0, .5), ('css:#modalTimeFrom', 0, .5), ('css:#modalTimeTo', 0, .5), ('css:#modalTemplateSelect', 0, .5), ('Verbindlich buchen', 0, 0)])
einfach('mannschaft', lambda s: info(s, 'Mannschaften', js="setTimeout(()=>openTeam('m0'),500)"), [('css:#tdPlayers', 0, .1), ('css:#tdPhotos img', 0, 0), E, Z])
einfach('nachrichten', lambda s: info(s, 'Vereins-Events'), [('Neujahrsturnier', 0, .5), Z])
einfach('ergebnisse', lambda s: info(s, js="ecwResults.open(false)"), [('Pokalturniere', .1, -.6), Z])
einfach('cup', lambda s: info(s, 'Ergebnisse Cups', 'Duo Cup', warte=5000), [('Ergebnis eingeben', .1, 0), ('Tabelle', .1, 0), ('Viertelfinale', 0, 0), E])
def cuptab(s):
    pg = info(s, 'Ergebnisse Cups', 'Duo Cup', warte=5000); pg.evaluate(KLICK, 'Tabelle'); pg.wait_for_timeout(1200); return pg
def cupbest(s):
    pg = info(s, 'Ergebnisse Cups', 'Duo Cup', warte=5000)
    for fr in pg.frames:
        try:
            if not fr.evaluate("typeof saveMatchResult==='function'"): continue
        except Exception:
            continue
        fr.evaluate("""()=>{cupBestaetigung({nameA:'Anna Muster / Berta Beispiel',nameB:'Clara Test / Doris Probe',games:[{sA:9,sB:4},{sA:3,sB:7},{sA:6,sB:6},{sA:8,sB:2},{sA:0,sB:0}],pA:5,pB:3,stA:26,stB:19});}""")
        break
    pg.wait_for_timeout(800); return pg
einfach('cup-bestaetigung', cupbest, [('Durchgang 1', -.05, .5), ('Summe', -.05, .5), ('css:#cupBestaetigungDialog h2 + p + div + table + div', 0, .5), ('css:#cupBestaetigungDialog [style*=ffe4a7]', 0, .5), ('Zurück zur Eingabe', .1, .5), ('Ergebnis speichern', .9, .5)])
einfach('cup-tabelle', cuptab, [('Team', -.1, .5), ('Quote', .5, 0), E])
einfach('jahresmeisterschaft', lambda s: info(s, 'Ergebnisse Cups', 'Jahresmeister', warte=6000), [('Rangliste', 0, 0), ('Bestleistungen', 0, 0), ('Regeln', 0, 0), ('Endergebnis', .5, -.4)])
einfach('auslosung', lambda s: info(s, 'Ergebnisse Cups', 'Turnierauslosung', warte=5000), [('Art des Turniers:', 0, .5), ('Freier Turniername (für Auslosung):', 0, .5), ('Spielerliste aus Firebase laden', 0, .5), ('Eintragen', 1, .5)])
einfach('solopyramide', lambda s: info(s, 'Ergebnisse Cups', 'Solo Pyramide Herren', warte=5000), [('Muster Max', -.1, .5), ('vs. Probe Karl', -.1, .5), ('FREI', -.1, .5), ('Historie', 1, .5), ('Info', 1, .5), ('Statistik', 1, .5)])
einfach('montagssolo', lambda s: extern(s, 'montags-solo.html', 4000, 'Montags Solo'), [('Vorrunde 1…', -.1, .5), ('Startliste', 1, .5), ('Finale…', 0, 0)])
einfach('doppelko', lambda s: info(s, 'Neue Spielarten', 'Doppel KO', warte=5000), [('css:select', 0, .5), ('Turnier öffnen', 0, 0), ('+ Neues Turnier', 0, 0), ('Jetzt speichern', 0, 0), ('Abschließen / Archiv', 0, 0), ('Aktuelle Spielerliste', 0, .5)])
einfach('wechsel', lambda s: info(s, 'Neue Spielarten', 'Wechsel', warte=4500), [('DUO WECHSELSYSTEM', -.1, 0), ('TRIO WECHSELSYSTEM', -.1, 0), ('ca. 2 Std. 18 Min.', -.1, .5), ('⛶ Vollbild', 0, 0), ('Eine Ebene zurück', 1, 0)])
einfach('eigene', lambda s: info(s, 'Eigene Turniere', warte=3000), [('css:#tContent img', .08, .06), ('css:.own-live-turnier-btn', .2, .15), ('css:.own-live-status', -.05, .5), Z])
einfach('startliste', lambda s: info(s, js="openWhiteboardLiveStartlist('l0')", warte=4500), [('LIVE', 1.6, .5), ('SV Beispieldorf', -.15, .5), ('Freier Startplatz', -.3, .5), Z, ('css:.ecw-folge-uns', .25, .4)])
einfach('fotos', lambda s: info(s, 'Fotos Verein', js="pCollection='photos'", warte=4000), [('css:#photoContent img', .05, .05), Z])
einfach('mitgliederliste', lambda s: info(s, 'Mitgliederliste', warte=6000), [('Übersicht', 0, 0), ('Mitglieder', 0, 0), ('Mitglieder mit Spielerpässen', 0, 0), ('Geburtstagskalender', 0, 0), ('Bevorstehende Geburtstage', -.03, .5), ('Runde Geburtstage dieses Jahr', -.03, .5)])
einfach('dokumente', lambda s: info(s, js="ecwDocsOpen('formulare')", warte=3000), [('← Alle Bereiche', 0, 0), ('Vorschau', 0, 0), ('Drucken', 0, 0), ('Über Hallendrucker drucken', 0, 0), Z])
einfach('links', lambda s: info(s, js="ecwUtility.open('links')", warte=900), [('css:.utility-hex-tile', .5, .1), ('css:.ecw-partner', 0, 0), ('css:.utility-hex-tile:last-child', .5, .1), Z])
einfach('nuetzliches', lambda s: info(s, js="ecwUtility.open()", warte=900), [(f'css:.utility-hex-tile:nth-of-type({i})', .5, .1) for i in (1, 2, 3, 4, 5, 6, 7)])
einfach('wlan', lambda s: nutz(s, 'W-Lan', 1500), [('css:dialog[open] svg,dialog[open] img,dialog[open] canvas', 0, 0), ('Gast-WLAN', -.1, .5), ('Beispiel1234', -.1, .5), ('Schließen', 0, 0)])
einfach('infohalle', lambda s: nutz(s, 'INFO'), [('● HALLE GEÖFFNET', 0, .5), ('Bahn 1', .1, .5), ('Fenster und Türen:', 0, .5), ('Außen', .3, .5), ('Öffnungstage 2027', .2, .5), ('Heizleistung', .2, .5)])
FREI = "(()=>{for(const p in __fsStore.docs)if(/^(licht|werbung|anmelde)Freigaben\\//.test(p)){Object.assign(__fsStore.docs[p],{status:'freigegeben',name:'Max Mustermann',freigegebenAm:__fs.TS.now()})}__fsStore.subs.forEach(f=>f())})()"
def werb(s):
    pg = nutz(s, 'Werbung', 5000); pg.evaluate(FREI); pg.wait_for_timeout(2500); return pg
einfach('werbung', werb, [('🔒 Sperren', 1, .5), ('Werbung ist EIN…', -.1, .5), ('Bahn 1…', 0, 0), ('Alle Bahnen', 0, 0), ('Keine Bahn', 1, 0), ('Jede Bahn einzeln', -.05, .5), ('Durchlauf über die Bahnen', -.05, .5)])
einfach('begruessung', lambda s: nutz(s, 'Begrüßung'), [('– neue Begrüßung –', 0, .5), ('css:input', 0, .5), ('Begrüßung EIN', 0, 0), ('Begrüßung AUS', 1, 0), ('Als Vorlage speichern', 0, 0), ('Bei Berührung Startseite zeigen', 0, 0), ('css:#pauseMin', 0, .5)])
einfach('ruhe-einst', lambda s: nutz(s, 'Ruhebildschirm', 1500), [('Ruhebildschirm einschalten', 0, .5), ('css:[data-rb-zahl=minuten]', 1.08, .5), ('css:[data-rb-zahl=sekunden]', 1.08, .5), ('css:#ecwRuheEinst .row .card:nth-child(1) b', 0, .5), ('css:#ecwRuheEinst .row .card:nth-child(2) b', 0, .5), ('Ruhebildschirm speichern', 0, 0), ('Vorschau anzeigen', 1, 0)])
einfach('folge-uns', lambda s: nutz(s, 'Folge uns', 1500), [('css:#ecwFolgeUnsDialog img', .325, .25), ('css:#ecwFolgeUnsDialog img', .543, .25), ('css:#ecwFolgeUnsDialog img', .76, .25), Z, E])
def licht(s):
    pg = extern(s, 'ecw-lichtsteuerung.html', 6000, 'Lichtsteuerung'); pg.evaluate(FREI); pg.wait_for_timeout(2500)
    pg.evaluate("(()=>{for(const p in __fsStore.docs){const m=p.match(/^lichtWhiteboardAuftraege\\/(.+)/);if(m)__fsStore.docs['lichtWhiteboardAntworten/'+m[1]]={status:'ausgefuehrt',detail:'',erledigt:__fs.TS.now()}}__fsStore.subs.forEach(f=>f())})()"); pg.wait_for_timeout(2500); return pg
einfach('licht', licht, [('B1-4', -.1, -.1), ('Ganze Halle…', 0, 0), ('Alles aus…', 0, 0), ('Helligkeit', -.1, .5), ('Alle Leuchten', 0, 0), ('Siegerehrung', 0, 0), ('Steuerung sperren', 0, 0)])

# ---------------- Kapitel 2 ----------------
@bild('app-anmelden')
def _(st):
    pg = st.seite('none', 390, 844, True); pg.goto('https://ecwegscheid.github.io/Vereinsverwaltung-Aktuell/smartphone-mitglieder.html'); pg.wait_for_timeout(5000)
    a = st.foto(pg, 'app-anmelden', [('css:#install-hint', .9, .92), ('css:#member-name', 0, .5), ('css:#password', 0, .5), ('css:#form button', .1, .5)])
    pg2 = app(st); st.speichern('app-anmelden', a, st.foto(pg2, 'app-anmelden'))
@bild('app-menue')
def _(st):
    pg = app(st); st.speichern('app-menue', st.foto(pg, 'app-menue', [(f'css:[data-mobile-feature={f}]', .8, .5) for f in 'overview reservation invitations planner hall games tables myresults solo soloFrauen'.split()] + [('css:#exit-member', 0, 1), ('css:#logout', 1, 1)]))
@bild('app-ueberblick')
def _(st):
    pg = app(st, 'overview', 6000); a = st.foto(pg, 'app-ueberblick', [('Termine in privaten Kalender übertragen', .04, .5), ('LAUFENDE WETTBEWERBE…', 1, .5), ('MEINE RESERVIERUNGEN…', 1, .5), ('MEINE TURNIERE…', 1, .5)])
    pg = app(st, 'myresults', 5000); st.speichern('app-ueberblick', a, st.foto(pg, 'app-ueberblick'))
@bild('app-reservierung')
def _(st):
    pg = app(st, 'reservation', 6000); f = [x for x in pg.frames if 'reservierung' in x.url][0]
    a = st.foto(pg, 'app-reservierung', [('css:input[type=date]', .5, 0), ('Tag', 0, 0), ('Woche', 1, 0)])
    pg = app(st, 'games', 5000); st.speichern('app-reservierung', a, st.foto(pg, 'app-reservierung'))
@bild('app-einladungen')
def _(st):
    pg = app(st, 'invitations', 2500); a = st.foto(pg, 'app-einladungen', [('Januar 2027 · 2 Einladungen', .92, .5)])
    pg = app(st, 'planner', 2500); st.speichern('app-einladungen', a, st.foto(pg, 'app-einladungen'))
einfach('app-halle', lambda s: app(s, 'hall', 3500), [('css:.hall-status', .06, .5), ('css:.hall-lanes', 0, .5), ('css:.readings', 0, .5), ('css:#ecwMemberTemperatureDetailsButton', .05, .5), ('css:#hall-open-title', .95, .5), ('css:#back', .06, .5)])
@bild('app-tabellen')
def _(st):
    pg = app(st, 'tables', 3000); a = st.foto(pg, 'app-tabellen', [('Duo Cup', .9, .5), ('Letzte Ergebnisse▾', .8, .5)])
    pg.evaluate("document.querySelector('[data-cup=duo]').click()"); pg.wait_for_timeout(7000); st.speichern('app-tabellen', a, st.foto(pg, 'app-tabellen'))
@bild('app-solo')
def _(st):
    pg = app(st, 'solo', 9000); st.speichern('app-solo', st.foto(pg, 'app-solo', [('vs. Probe Karl', -.1, .5), ('Historie', 1, .5), ('Info', 1, .5), ('Statistik', 1, .5)]))
# ---------------- Kapitel 3 ----------------
@bild('mobil')
def _(st):
    pg = st.start('mobil'); a = st.foto(pg, 'mobil', [(f'css:#{i}', .92, .3) for i in ('tileTv', 'tilePlanner', 'tileTechnik', 'tileSchuss')])
    pg.evaluate("window.scrollTo(0,99999)"); pg.wait_for_timeout(500)
    b = st.foto(pg, 'mobil'); pg.evaluate("window.scrollTo(0,0)"); st.speichern('mobil', a, b)
def mob(st, kachel, name, nr, warte=3500):
    pg = st.start('mobil'); pg.evaluate("[...document.querySelectorAll('[data-home]')].find(e=>e.offsetParent)?.click()"); pg.wait_for_timeout(900); pg.evaluate("i=>document.getElementById(i).click()", kachel); pg.wait_for_timeout(warte); pg.evaluate("document.activeElement?.blur()")
    b = st.foto(pg, name, nr)
    if 'mobile-zugang' not in pg.url: st.offen.pop(('mobil', 1600, 900))
    return b
def paar(name, a, na, b, nb):
    @bild(name)
    def f(st):
        x = mob(st, a, name, na); st.speichern(name, x, mob(st, b, name, [None] * len(na) + nb))
paar('mobil-turniere', 'tileTv', [('css:#app header ~ nav button:nth-of-type(2),#navTurniere', 1, 0), ('Neujahrsturnier', 1, .5), ('css:#mobilStart', 0, 0)], 'tilePlanner', [('Vorhandenen Termin öffnen', 1, .5), ('Datum und Uhrzeit…', .9, .5)])
paar('mobil-technik', 'tileTechnik', [('Messwerte im Detail anzeigen', .03, .5), ('Außen', 1, .5), ('StockTV', 1, .5), ('Druckaufträge', 1, .5)], 'tileSchuss', [('Neues Spiel', 1, .5), ('Spiele', 0, 0), ('Erfassen', 0, 0), ('Auswertung', 0, 0)])
paar('mobil-nachricht', 'tileNews', [('Nachricht *', 1, .4), ('Darstellung', 1, .4), ('Anzeigen ab', 1, .4)], 'tileJm', [('Spieler *', 1, .4), ('Wertungsblatt *', 1, .4), ('Durchgang 1', 1, .4)])
paar('mobil-cups', 'tileCups', [('Frauencup 2026/27', 1, .5)], 'tileLinks', [('Persönlicher Link für ein Mitglied', .94, -.1), ('Allgemeine Links…', 1, .5)])
@bild('mobil-todo')
def _(st):
    n = [('css:#todoReiter button:nth-of-type(1)', .03, .05), ('css:#todoNeu summary', .62, .5), ('css:.todo-wahl button:nth-of-type(3)', .97, .05), ('css:.todo-fertig summary', .35, .5)]
    st.speichern('mobil-todo', mob(st, 'tileTodo', 'mobil-todo', n))
@bild('freigabe')
def _(st):
    pg = info(st, js='switchUserLogin()', warte=2500); a = st.foto(pg, 'freigabe', [('css:#ecwQrBox', 0, 0), ('css:#ecwQrNeu', 0, 0), ('css:#ecwQrAbbr', 1, 0)]); pg.evaluate("document.getElementById('ecwQrAbbr').click()")
    st.speichern('freigabe', a)

# ---------------- Kapitel 4 ----------------
einfach('verwaltung', lambda s: verw(s, 't'), [('Startseite verwalten', -.05, .5), ('👁', 1.05, .5), ('css:.admin-main', .6, .02), ('css:#ecwWideOn', .05, -.12), ('Zur Startseite', .05, 0), ('Abmelden', .05, -.12)])
einfach('startseite-verwalten', lambda s: verw(s, 'sh', h=1100, js="document.getElementById('adminMain').scrollTop=0"), [('css:#adminMain input[type=text]', 0, .5), ('🖼 Hintergrundbild ändern', 0, 0), ('Reihen:', -.2, .5), ('Kachelgröße:', -.1, .5), ('💾 Startseite speichern', 0, 0)])
def shd(s):
    pg = verw(s, 'sh', h=1100); pg.evaluate("document.querySelectorAll('#adminMain details').forEach(d=>d.open=false)"); pg.wait_for_timeout(500); return pg
einfach('startseite-bereiche', shd, [('css:#adminMain details summary', .98, .5)] + [(f'css:#{i} summary', .98, .5) for i in ( 'shdSubLayout', 'shdButtons', 'shdAuto', 'shdRuhe', 'shdUtility', 'shdExternal', 'shdLinks', 'shdExtOpen', 'shdMore')])
def tpneu(s):
    pg = verw(s, 'tp'); pg.evaluate("tpAdminSubSection('plan');tpCancelEdit&&tpCancelEdit()"); pg.fill('#tpName', 'Winterturnier SV Beispieldorf'); pg.evaluate("tpWizNext(1)"); pg.fill('#tpDate', '2027-01-16'); pg.select_option('#tpTime', '09:00'); pg.evaluate("tpWizNext(2)")
    pg.select_option('#tpType', 'Turnier'); pg.wait_for_timeout(300); pg.select_option('#tpContestClass', 'Herren'); pg.wait_for_timeout(500); return pg
einfach('termin-neu', tpneu, [('css:#tpSubBtn-plan', 0, 0), ('css:#tpSubBtn-events', 0, 0), ('css:.tp-save-top', 0, 0), ('css:#tpSubBtn-cal', .05, -.45), ('Veranstaltungsorte…', 0, 0), ('css:[data-tp-step="1"]', .95, .5), ('css:[data-tp-step="3"]', .95, .2)])
GOOGLE = r"""async()=>{const o=window.fetch;window.__fetchAlt=o;window.__tokenAlt=tpGoogleToken;window.tpGoogleToken=async()=>'x';
const g=(id,summary,tag,zeit,location)=>({id,summary,location,updated:'2026-12-20T10:00:00Z',start:{dateTime:tag+'T'+zeit+':00+01:00'},end:{dateTime:tag+'T23:00:00+01:00'}});window.__google=[g('g1','Meisterschaft Kreisliga','2027-01-23','08:00','Musterstadt'),g('g2','Feier im Vereinsheim','2027-01-30','18:00','Vereinsheim')];
window.fetch=async(u,x)=>{const s=String(u);if(!s.includes('googleapis.com/calendar'))return o(u,x);if(x&&x.method==='POST'){const e={...JSON.parse(x.body),id:'n'+window.__google.length,updated:'2026-12-31T10:00:00Z'};window.__google.push(e);return new Response(JSON.stringify(e))}return new Response(JSON.stringify({summary:'Vereinskalender',items:window.__google}))};
for(const [i,n] of ['Vorstandssitzung','Neujahrsturnier','Winterturnier SV Beispieldorf'].entries()){const x=data.tournamentPlanner.find(x=>x.name===n);window.__google.push(g('v'+i,n,x.date,x.time,x.location));await firestoreDb.collection('tournamentPlanner').doc(x.id).set({googleEventId:'v'+i},{merge:true})}
data.settings=data.settings||{};data.settings.tpGoogleClientId='beispiel.apps.googleusercontent.com';tpGoogleFehlende()}"""
@bild('termin-google')
def _(st):
    pg = verw(st, 'tp', js="[...document.querySelectorAll('button')].find(b=>b.textContent.trim()==='Nicht speichern')?.click();setTimeout(()=>{adminSection('tp');tpAdminSubSection('cal')},900)", warte=2500)
    pg.evaluate(GOOGLE); pg.wait_for_selector('#tpGoogleFehltFenster[open]'); pg.wait_for_timeout(500)
    st.speichern('termin-google', st.foto(pg, 'termin-google', [('css:#tpGoogleFehltFenster input', -.6, .5), ('css:#tpGoogleFehltFenster h3:nth-of-type(2)', -.03, .5), ('css:#tpGoogleFehltFenster input[type=radio]', -.6, .5), ('css:#tpGoogleFehltFenster .primary', 0, 0)]))
    pg.evaluate("()=>{document.getElementById('tpGoogleFehltFenster').close();window.fetch=window.__fetchAlt;window.tpGoogleToken=window.__tokenAlt;data.settings.tpGoogleClientId='';tpGoogleHinweis()}")
ABGLEICH = r"""async()=>{const o=window.fetch;window.__fetchAlt=o;window.__tokenAlt=tpGoogleToken;window.tpGoogleToken=async()=>'x';tpGToken='x';tpGTokenExp=Date.now()+9e6;let z=0;
const J=e=>new Response(JSON.stringify(e)),finde=n=>data.tournamentPlanner.find(x=>x.name===n);window.__google={};
for(const [n,mehr] of [['Winterturnier SV Beispieldorf',{location:'Beispieldorf Halle'}],['Meisterschaft Kreisliga',{description:'Gemeldet von: Beispiel Hans'}],['Vereinsfeier',{start:{dateTime:'2027-01-30T19:00:00+01:00'}}]]){const x=finde(n);
window.__google['a'+x.id]={id:'a'+x.id,etag:'t'+(++z),updated:'2026-12-20T10:00:0'+z+'Z',...tpGoogleEvent(x),...mehr};await firestoreDb.collection('tournamentPlanner').doc(x.id).set({googleEventId:'a'+x.id},{merge:true})}
window.fetch=async(u,x)=>{const s=String(u);if(!s.includes('googleapis.com/calendar'))return o(u,x);const e=window.__google[s.split('/').pop()];if(!e)return new Response('{}',{status:404});if(x&&x.method==='PATCH'){if(window.__kaputt===e.id)return new Response('{}',{status:500});Object.assign(e,JSON.parse(x.body),{etag:'t'+(++z),updated:'2026-12-31T10:00:'+z+'Z'})}return J(e)};
data.settings=data.settings||{};data.settings.tpGoogleClientId='beispiel.apps.googleusercontent.com';await tpGooglePullLinkedChanges(true)}"""
@bild('termin-abgleich')
def _(st):
    pg = verw(st, 'tp', js="[...document.querySelectorAll('button')].find(b=>b.textContent.trim()==='Nicht speichern')?.click();setTimeout(()=>{adminSection('tp');tpAdminSubSection('cal')},900)", warte=2500)
    pg.evaluate("async()=>{for(const x of data.tournamentPlanner)await firestoreDb.collection('tournamentPlanner').doc(x.id).set({googleEventId:''},{merge:true})}"); pg.evaluate(ABGLEICH); pg.wait_for_selector('#tpGoogleKonfliktFenster[open]'); pg.wait_for_timeout(500)
    st.speichern('termin-abgleich', st.foto(pg, 'termin-abgleich', [('css:#tpGoogleKonfliktFenster button.primary', 1.05, .5), ('css:#tpGoogleKonfliktFenster section button:nth-of-type(1)', -.12, .5), ('css:#tpGoogleKonfliktFenster section button:nth-of-type(2)', 1.12, .5), ('Später entscheiden', 1.12, .5)]))
    pg.evaluate("()=>{document.getElementById('tpGoogleKonfliktFenster').close();tpGoogleConflicts.clear();window.fetch=window.__fetchAlt;window.tpGoogleToken=window.__tokenAlt;tpGToken=null;data.settings.tpGoogleClientId='';tpGoogleHinweis()}")
einfach('termin-liste', lambda s: verw(s, 'tp', js="[...document.querySelectorAll('button')].find(b=>b.textContent.trim()==='Nicht speichern')?.click();setTimeout(()=>{adminSection('tp');tpAdminSubSection('events')},900)", warte=2500), [('css:#tpSub-events select', 1.12, .5), ('Bearbeiten', -.15, .5), ('Löschen', 1.05, .5)])
einfach('ergebnis-eingeben', lambda s: verw(s, 'ea'), [('– frei eingeben –', 0, .5), ('css:#adminMain input[type=date]', 0, .5), ('Interner Wettbewerb…', 0, .5), ('Ergebnisliste wählen…', 0, 0), ('📷 Fotos hinzufügen', 0, 0), ('📱 Aus WhatsApp (1)', 1, 0)])
def teinl(s):
    pg = verw(s, 't'); pg.evaluate("document.querySelectorAll('#adminMain details').forEach((d,i)=>d.open=i===0)"); pg.wait_for_timeout(1200); return pg
einfach('einladungen-verwalten', teinl, [('css:#tm', 0, .5), ('css:#tfiles', 0, .5), ('Präsentationsseite…', 0, .5), ('💾 Speichern', 0, 0)])
einfach('eigene-verwalten', lambda s: verw(s, 'o'), [('css:#ofiles', 0, .5), ('Speichern', 0, 0), ('css:#adminMain input[type=date]', 0, .5), ('Löschen', 0, 0)])
TVT = ['Turnier anlegen', 'Turnier verwalten', 'Einladungen / Startlisten erstellen', 'Live Startliste', 'Einladungen senden', 'Vereine organisieren', 'Archiv', 'Historie']
einfach('tv-reiter', lambda s: verw(s, 'tv', warte=7000), [(f'css:nav.ecw-six-nav button:nth-of-type({i+1})', .1, .1) for i in range(9)] + [('css:.tv-kachel', .02, .5), ('css:.tv-stand', .5, 0), ('css:.tv-legende', 0, .5)])
def tvm(s):
    pg = verw(s, 'tv', 'Neujahrsturnier', warte=7000); pg.wait_for_timeout(1500); return pg
einfach('tv-meldungen', tvm, [('Turnier bearbeiten', 0, 0), ('Turnierlink kopieren', 0, 0), ('Smartphone-Link / QR-Code', 0, 0), ('StockApp-Datei speichern (.skmr)', 0, 0), ('☁ StockApp-Datei in OneDrive', 0, 0), ('Veröffentlichung auf der Homepage', -.1, .5), ('Mannschaft hinzufügen', -.1, .5)])
einfach('interne-cups', lambda s: verw(s, 'ic', warte=3000), [('➕ Neuen Cup hinzufügen', 0, 0), ('🏆 Duo Cup 2026/27', 0, 0), ('Weitere Bereiche', -.05, .5), ('Auf der Startseite anzeigen…', -.02, .5)])
einfach('homepage-baukasten', lambda s: verw(s, 'homepage', warte=4000), [('css:.bk-seitenwahl', 0, .5), ('css:.bk-liste', 0, .1), ('Baustein hinzufügen', 0, .5), ('css:.bk-buehne', .5, .5), ('css:.bk-um', 0, 0), ('Ausprobieren', .5, 0), ('css:.bk-sp', 0, 0), ('css:.bk-live', 0, 0)])
def hpg(s):
    pg = verw(s, 'homepage', warte=4000); f = next(f for f in pg.frames if 'homepage-baukasten' in f.url); f.click('.bk-seitenwahl'); pg.wait_for_timeout(500); return pg
einfach('homepage-gaestebuch', hpg, [('css:.bk-einst button:nth-of-type(1)', .1, 0), ('css:.bk-einst button:nth-of-type(2)', .1, 0), ('css:.bk-einst button:nth-of-type(3)', .1, 0), ('css:.bk-einst button:nth-of-type(4)', .1, 0)])
def hpb(s):
    pg = hpg(s); f = next(f for f in pg.frames if 'homepage-baukasten' in f.url); f.click('.bk-einst button:nth-of-type(4)'); pg.wait_for_timeout(700); f.click('.bk-bkopf button:nth-of-type(1)'); f.click('.bk-btage button:nth-of-type(10)'); f.evaluate('document.activeElement.blur()'); return pg
einfach('homepage-besucher', hpb, [('css:.bk-bzahl', 0, .5), ('css:.bk-sonder>.bk-quelle', 0, .5), ('css:.bk-bkopf', .2, .5), ('css:.bk-btage button[aria-pressed=true]', 0, 0)])
einfach('ergebnisse-verwalten', lambda s: verw(s, 'ergebnisse'), [('💾 Speichern und veröffentlichen', 0, 0), ('👁 Vorschau', 0, 0), ('🌐 Ordner auf der Homepage öffnen', 0, 0), ('+ Unterordner', 0, 0), ('Pokalturniere', 0, 0), ('↑', 0, .5), ('✕', 1, .5)])
einfach('nachrichten-verwalten', lambda s: verw(s, 'n'), [('css:#adminMain input[type=text]', 0, .5), ('Überschrift oben anzeigen', 1, .5), ('css:#adminMain textarea', 0, .2), ('Feststehend', 0, 0), ('Startdatum', 1, .5), ('💾 Speichern', 0, 0), ('Ausblenden', 0, 0)])
einfach('fotos-verwalten', lambda s: verw(s, 'p', js="setTimeout(()=>adminSection('p'),9000)", warte=11000), [('📷 Fotos hinzufügen', 0, 0), ('Diashow – Karussell', 0, .5), ('css:#adminMain input[type=number]', 1, .5), ('✕', 1, 0), ('Speichern', 0, 0)])
einfach('zeitung-verwalten', lambda s: verw(s, 'zr', warte=4000), [('💾 Speichern', 0, 0), ('📰 Berichte hinzufügen', 0, 0), ('Doppelte suchen', 0, 0), ('⋯', 0, 1)])
AUSGESCHIEDENE_JS = """[['y1','Weggang','Willi','departed','2026-03-31'],['y2','Ruhe','Rosa','deceased','2026-05-04']].forEach(([id,lastName,firstName,exitType,exitDate])=>S.members.some(m=>m.id===id)||S.members.push({id,lastName,firstName,exitType,exitDate,birthDate:'1948-02-02',memberSince:'1980'}));renderM();"""
def mitglieder(s, js=''):
    pg = verw(s, 'mv', 'Admin', 'Mitglieder bearbeiten', warte=6000)
    for f in pg.frames:
        try:
            if f.evaluate("typeof mvListeOpen==='function'&&S.members.length>5"): f.evaluate('()=>{' + AUSGESCHIEDENE_JS + js + '}')
        except Exception: pass
    pg.wait_for_timeout(800); return pg
einfach('mitglieder-liste', lambda s: mitglieder(s, "mvListeOpen();['departed','deceased'].forEach(k=>document.getElementById('ml_'+k).checked=true);mvListeStand()"), [('css:#mvListeModal label.checkline', -.02, .5), ('css:#ml_jahr', -.02, .5), ('css:#mvListeModal [data-ml]:nth-of-type(1)', .5, 1.55), ('css:#mvListeModal [data-ml]:nth-of-type(2)', .5, 1.55), ('css:#mvListeModal [data-ml]:nth-of-type(3)', .5, 1.55)])
einfach('mitglieder', mitglieder, [('+ Mitglied', 0, 0), ('Suche', -.3, .5), ('Mitglied seit von', -.1, .5), ('Liste drucken / exportieren', 0, 0), ('Ausgetretene / Verstorbene (2)', 1, 0), ('Bearbeiten', 0, .5)])
einfach('mitglieder-admin', lambda s: verw(s, 'mv', 'Admin', 'Altersgrenzen & Beitrag', warte=6000), [('Altersgrenzen & Beitrag', 0, 0), ('Import & Export', 0, 0), ('Anzeige', 0, 0), ('Aufnahmeantrag', 0, 0), ('Serienbrief', 0, 0), ('Sponsoren', 0, 0), ('Mitglieder bearbeiten', 0, 0), ('Spielerpässe bearbeiten', 0, 0)])
einfach('sponsoren', lambda s: verw(s, 'mv', 'Admin', 'Sponsoren', warte=6000), [('+ Sponsor anlegen', 0, 0), ('⬆ Sponsorenliste importieren', 0, 0), ('Bearbeiten', 0, 0), ('Rechnung', 0, 0), ('Spendenbestätigung', 0, 0), ('E-Mail', 0, 0)])
einfach('mannschaften', lambda s: verw(s, 'm', warte=3000), [('+ Mannschaft hinzufügen', 0, 0), ('Speichern', 0, 0), ('css:#adminMain .card input[type=text],#adminMain .card input:not([type])', 0, .5), ('↑', 0, 0), ('– keiner –', 0, .5), ('css:#adminMain textarea', 0, .15), ('Spielerfotos…', -.02, .5)])
einfach('spielerliste', lambda s: verw(s, 'players', warte=2500), [('Hinzufügen', 0, 0), ('Nicht zugeordnet', 0, .5), ('Ändern', 0, 0), ('Alias hinzufügen', 0, 0), ('Entfernen', 0, 0), ('Smartphone-Freigaben', 0, 0), ('Deaktivieren', 0, 0)])
einfach('dokumente-verwalten', lambda s: verw(s, 'docs', warte=3000, h=1100), [('+ Unterbutton hinzufügen', 0, 0), ('Entfernen', 0, 0), ('Titel (optional)', -.1, .5), ('PDF hinzufügen und speichern', 0, 0), ('Vorschau', 0, 0)])
def halle(*k, h=900):
    def f(s):
        pg = verw(s, None, js='openECWHallActivity()', warte=5000, h=h)
        for x in k: pg.evaluate(KLICK, x); pg.wait_for_timeout(900)
        return pg
    return f
einfach('halle', halle(h=1300), [('Übersicht', .1, .5), ('Beleuchtung', 0, .5), ('● HALLE GEÖFFNET', 0, .5), ('css:.warnbox', 0, .5), ('Bahn 1', .1, .5), ('css:.klima', 0, .5), ('Strom heute', 0, .5)])
einfach('halle-verbraucher', halle('Verbraucher', h=2100), [('Leistung jetzt', -.1, .5), ('Heizung Details', 0, .5), ('Kühlgeräte Details', 0, .5), ('Lüftung Details', 0, .5), ('Gesamt Strom', 0, .5), ('Licht Details', 0, .5), ('Verlauf je Monat', 0, .5)])
einfach('halle-fenster', halle('Fenster und Türen', h=1100), [('Öffnungen heute', -.1, .5), ('css:.card.scroll th:nth-child(2)', 0, .5), ('css:.card.scroll th:nth-child(3)', 0, .5), ('css:.card.scroll th:nth-child(6)', 0, .5), ('css:.card.scroll th:nth-child(9)', 0, .5), ('css:.card.scroll th:nth-child(10)', 0, .5)])
einfach('halle-geraete', halle('Gerätestatus', h=1800), [('css:.stoer', 0, .5), ('Server und Funk', 0, .5), ('Shelly-Stecker', 0, .5), ('Fenster und Türen', 0, .5), ('Bildschirme', 0, .5)])
einfach('halle-heizung', halle('Infrarotheizungen', h=1200), [('Übersicht', 0, 0), ('Heizleistung jetzt', -.1, .5), ('Kosten Monat', -.1, .5), ('Infrarotheizung Bahn 1…', -.1, .5), ('Schalten', .5, 0)])
einfach('versammlungen', lambda s: verw(s, 'vs', '📋 Vorstandssitzung', warte=7000), [('🏛 Generalversammlung', 0, 0), ('📋 Vorstandssitzung', 0, 0), ('👥 Mannschaftssitzung', 0, 0), ('🛠 Arbeitseinsatz', 0, 0), ('💶 Projektkosten', 0, 0), ('🧾 Abrechnung EC Wegscheid', 0, 0), ('➕ Themensammlung', 0, 0), ('🔒 Protokoll freigeben', 1, 0)])
einfach('wirtschaft', lambda s: verw(s, 'tw', warte=6000), [('+ Jahr', 0, 0), ('+ Turnier', 0, 0), ('Turnierübersicht', 0, 0), ('Helfer', 0, 0), ('Sponsoring', 0, 0), ('Jahresauswertung', 0, 0), ('CSV exportieren', 0, 0)])
einfach('finanzen', lambda s: verw(s, 'fi', 'Übersicht', warte=6000), [('Übersicht', 0, 0), ('Kassabuch', 0, 0), ('Abschläge', 0, 0), ('Bank & Abgleich', 0, 0), ('Mitgliedsbeiträge', 0, 0), ('Jahresbudget', 0, 0), ('Jahresbericht', 0, 0), ('Kassenprüfung', 0, 0), ('Kontostände', -.1, .5)])
einfach('kassabuch', lambda s: verw(s, 'fi', 'Kassabuch', warte=6000, h=1200), [('Beleg per Foto erfassen', -.1, .5), ('Einnahme', 0, 0), ('Ausgabe', 0, 0), ('Umbuchung', 0, 0), ('Datum', -.1, .5), ('Kategorie…', .5, 0)])
einfach('kassenpruefung', lambda s: verw(s, 'fi', 'Kassenprüfung', warte=6000, h=1200), [('Prüfung laden', 0, 0), ('Prüfvermerke speichern', 0, 0), ('Prüfbericht / PDF', 0, 0), ('Prüfer', -.1, .5)])
einfach('reservierung-admin', lambda s: verw(s, 'reservadmin', warte=6000), [('Neu laden', 0, 0), ('Als Informationssystem anmelden', 0, 0), ('📅 Serie anlegen', 0, 0)])
einfach('benutzer', lambda s: verw(s, 'u', warte=3000), [('Benutzerkennwort ändern', 0, 0), ('Datensicherung öffnen', 0, 0), ('+ Neuen Benutzer hinzufügen', 0, 0), ('Speichern', 1, 0), ('Berechtigungen für diesen Benutzer', -.1, .5)])
einfach('sicherung', lambda s: verw(s, 'backup', warte=2000), [('App-Daten als ZIP sichern', 0, 0), ('Mitglieder als JSON sichern', 1, 0), ('Ordner auswählen oder anlegen', 0, 0), ('Lokale Browserdaten wiederherstellen', -.1, .5), ('Aus einer Sicherung wiederherstellen', -.1, .5)])
SICHERUNG_JS = '''(()=>{const z=new Date().toISOString();__fsStore.docs['appSettings/datensicherung']={letzteZip:z,uebersprungen:[],ergebnis:{zeit:z,dokumente:1240,mitglieder:86,pdfs:14,pdfFehlt:0,pdfWeg:0}};
 window.__FN.ecwSicherungsstatus=async()=>({letzte:{zeit:z},anzahl:8,zeitplan:[{rhythmus:'wöchentlich (So 03:00)'}]});ecwSicherungErinnerung.status(true);setTimeout(()=>document.getElementById('sicherungsStatus').scrollIntoView({block:'center'}),800)})()'''
einfach('sicherung-anzeige', lambda s: verw(s, 'backup', js=SICHERUNG_JS, warte=2000), [('css:#sicherungsStatus>div:nth-of-type(1)', -.1, .3), ('css:#sicherungsStatus>div:nth-of-type(2)', 1, .5), ('css:#sicherungsStatus>div:nth-of-type(4)', 1, .5)])
einfach('handyzugaenge', lambda s: verw(s, None, js='ECWSmartphoneNavigation.open()', warte=3000, h=1200), [('Mitglieder', 0, .5), ('Verwaltung', 0, .5), ('Laufende Wettbewerbe…', 0, .3), ('+ Menüpunkt hinzufügen', 0, 0), ('QR-Codes zur Anmeldung', -.02, .5)])
einfach('todo', lambda s: verw(s, 'checklists', warte=2500), [('css:#adminMain input[type=file]', 0, .5), ('Punkt hinzufügen', -.2, .5), ('css:#adminMain section section:nth-child(1) h4', .4, .5), ('css:#adminMain section section:nth-child(2) h4', .4, .5), ('css:#adminMain section section:nth-child(3) h4', .4, .5)])
einfach('system', lambda s: verw(s, 'sysconfig', warte=2500), [('1 · Farbe und Hintergrund', -.1, .5), ('Blau Silber – mit Logo', 0, .5)])

# ---------------- Deckblatt (ohne Nummern) ----------------
@bild('titel-startseite')
def _(st): st.speichern('titel-startseite', st.foto(info(st), 'titel-startseite'))
@bild('titel-handy')
def _(st): st.speichern('titel-handy', st.foto(app(st), 'titel-handy'))

einfach('werbung-verwalten', lambda s: verw(s, 'werbung', warte=4000), [('Bearbeiten', 0, 0), ('▼', 0, 0), ('+ Werbung einfügen', 0, 0), ('+ Video aus OneDrive', 0, 0), ('css:#fussStd', 0, .5)])
einfach('werbung-editor', lambda s: verw(s, 'werbung', '+ Werbung einfügen', warte=4000, h=1300), [('Bild auswählen', 0, 0), ('Weiß', 0, 0), ('Fußleiste', 0, 0), ('css:[data-r=name]', 0, .5), ('Speichern', 1, 0)])
