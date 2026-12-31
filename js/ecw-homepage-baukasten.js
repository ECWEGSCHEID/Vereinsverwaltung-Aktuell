/* Homepage-Baukasten: wird aus dem Projekt „homepage“ übernommen (dort site-files/homepage-baukasten.js), nur der untere Teil mit der Anmeldung ist eigen. */
/* Homepage-Baukasten des EC Wegscheid.
   Läuft als eigene Seite (homepage-bearbeiten) und später in der Vereinsverwaltung; der Zugang zum Speichern kommt von außen (api).
   Die Homepage im Vorschaufenster liefert Seiten und Bausteine und zeigt jeden Entwurf sofort. */
window.ecwBaukasten = (wurzel, api) => {
  'use strict';
  const h = (tag, p = {}, ...k) => {
    const e = document.createElement(tag);
    for (const [n, w] of Object.entries(p)) { if (w === undefined || w === null || w === false) continue; if (n === 'class') e.className = w; else if (n.startsWith('on')) e.addEventListener(n.slice(2), w); else if (n === 'value' || n === 'checked') e[n] = w; else e.setAttribute(n, w === true ? '' : w); }
    e.append(...k.flat(9).filter(x => x !== null && x !== undefined && x !== false)); return e;
  };
  const bildchen = d => { const s = h('span', {class: 'bk-ic', 'aria-hidden': 'true'}); s.innerHTML = '<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">' + d + '</svg>'; return s; };
  const IC = {
    text: '<path d="M4 6h16M4 11h16M4 16h10"/>', titel: '<path d="M6 5v14M18 5v14M6 12h12"/>', fotos: '<rect x="6" y="5" width="12" height="14"/><path d="M2.5 8v8M21.5 8v8"/>', fototext: '<rect x="3" y="6" width="8" height="12"/><path d="M14 8h7M14 12h7M14 16h4"/>',
    knoepfe: '<rect x="3" y="8" width="18" height="8"/><path d="M8 12h8"/>', kasten: '<rect x="3" y="5" width="18" height="14"/><path d="M12 9v3.5M12 15.6v.1"/>', personen: '<circle cx="9" cy="8.5" r="3"/><path d="M3.5 19c0-3.3 2.4-5.5 5.5-5.5s5.5 2.2 5.5 5.5M16 6.2a3 3 0 0 1 0 5M17.5 14c2 .8 3 2.600 3 5"/>', links: '<path d="M10 14a4 4 0 0 0 6 .4l3-3a4 4 0 0 0-5.700-5.700l-1.200 1.200M14 10a4 4 0 0 0-6-.4l-3 3a4 4 0 0 0 5.700 5.700l1.200-1.200"/>',
    zeitleiste: '<path d="M6 3v18M6 7h.1M6 12h.1M6 17h.1M10 7h10M10 12h10M10 17h7"/>', termine: '<rect x="4" y="5" width="16" height="15"/><path d="M4 10h16M8.500 3v4M15.500 3v4"/>', kalender: '<rect x="4" y="5" width="16" height="15"/><path d="M4 10h16M9.300 10v10M14.700 10v10M4 15h16"/>', turnier: '<path d="M7 4h10v5a5 5 0 0 1-10 0zM7 6H4c0 3 1.500 4.500 3.300 4.500M17 6h3c0 3-1.500 4.500-3.300 4.500M12 14v4M8 20h8"/>',
    unterseiten: '<rect x="4" y="4" width="7" height="7"/><rect x="13" y="4" width="7" height="7"/><rect x="4" y="13" width="7" height="7"/><rect x="13" y="13" width="7" height="7"/>', karte: '<path d="M12 21c4-4.500 6.500-8 6.500-11a6.500 6.500 0 0 0-13 0c0 3 2.500 6.500 6.500 11z"/><circle cx="12" cy="10" r="2.300"/>', formular: '<rect x="3" y="6" width="18" height="13"/><path d="M3 7l9 7 9-7"/>', held: '<rect x="3" y="4" width="18" height="16"/><path d="M6 13h8M6 16.500h5"/>', film: '<rect x="3" y="5" width="18" height="14"/><path d="M10 9l5 3-5 3z"/>',
    weg: '<path d="M5 7h14M10 7V4.500h4V7M7 7l1 13h8l1-13"/>', hoch: '<path d="M12 19V5M6 11l6-6 6 6"/>', runter: '<path d="M12 5v14M6 13l6 6 6-6"/>', griff: '<path d="M9 6h.1M15 6h.1M9 12h.1M15 12h.1M9 18h.1M15 18h.1" stroke-width="3"/>', plus: '<path d="M12 5v14M5 12h14"/>', zurueck: '<path d="M9 7L4 12l5 5M4 12h10a6 6 0 0 1 6 6"/>', vor: '<path d="M15 7l5 5-5 5M20 12H10a6 6 0 0 0-6 6"/>', links2: '<path d="M14 5l-7 7 7 7"/>', rechts2: '<path d="M10 5l7 7-7 7"/>', besucher: '<path d="M4 20h16M6.500 16v-5M12 16V5M17.500 16V9"/>', auge: '<path d="M2.500 12S6 5.500 12 5.500 21.500 12 21.500 12 18 18.500 12 18.500 2.500 12 2.500 12z"/><circle cx="12" cy="12" r="2.800"/>', doppelt: '<rect x="8" y="8" width="12" height="12"/><path d="M16 8V4H4v12h4"/>', zahnrad: '<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>'
  };
  const TITEL = ['titel', 'Überschrift (freiwillig)', 'zeile', 120], TEXT = ['text', 'Text', 'md', 30000];
  // Bausteine: Name, Beschreibung, Bild, Felder, Startwerte
  const B = {
    text: ['Text', 'Absätze, Zwischenüberschriften, Aufzählungen', 'text', [TITEL, TEXT, ['gross', 'Groß und auffällig zeigen', 'ja']], {text: ''}],
    titel: ['Überschrift', 'Eine Zeile zum Gliedern', 'titel', [['titel', 'Überschrift', 'zeile', 120]], {titel: 'Neue Überschrift'}],
    fotos: ['Fotos', 'Karussell, Raster oder untereinander', 'fotos', [TITEL, ['ansicht', 'Darstellung', 'wahl', [['karussell', 'Karussell'], ['raster', 'Raster'], ['einzeln', 'Untereinander']]], ['fotos', 'Fotos', 'fotos', 300]], {ansicht: 'karussell', fotos: []}],
    fototext: ['Foto mit Text', 'Bild und Text nebeneinander', 'fototext', [['foto', 'Foto', 'foto'], ['seite', 'Das Foto steht', 'wahl', [['links', 'links'], ['rechts', 'rechts']]], ['titel', 'Überschrift', 'zeile', 120], TEXT], {seite: 'links', foto: '', titel: '', text: ''}],
    knoepfe: ['Knöpfe', 'Führen zu einer Seite, zur Route oder ins Internet', 'knoepfe', [TITEL, ['eintraege', 'Knöpfe', 'liste', 'Knopf', [['text', 'Beschriftung', 'zeile', 60], ['ziel', 'Wohin führt er?', 'ziel']], {text: 'Mehr erfahren', ziel: 'seite:Kontakt'}]], {eintraege: [{text: 'Mehr erfahren', ziel: 'seite:Kontakt'}]}],
    kasten: ['Hinweiskasten', 'Hebt etwas Wichtiges hervor', 'kasten', [['titel', 'Überschrift', 'zeile', 120], TEXT], {titel: 'Hinweis', text: ''}],
    personen: ['Personen', 'Fotos mit Name, Funktion und Kontakt', 'personen', [TITEL, ['eintraege', 'Personen', 'liste', 'Person', [['foto', 'Foto', 'foto'], ['name', 'Name', 'zeile', 120], ['funktion', 'Funktion', 'zeile', 200], ['adresse', 'Adresse', 'zeile', 200], ['telefon', 'Telefon', 'zeile', 60]], {name: 'Neue Person', funktion: '', adresse: '', telefon: '', foto: ''}]], {eintraege: [{name: 'Neue Person', funktion: '', adresse: '', telefon: '', foto: ''}]}],
    links: ['Linkliste', 'Andere Internetseiten', 'links', [TITEL, ['eintraege', 'Links', 'liste', 'Link', [['titel', 'Name', 'zeile', 180], ['url', 'Internetadresse', 'adresse', 2000]], {titel: 'Neuer Link', url: 'https://'}]], {eintraege: [{titel: 'Neuer Link', url: 'https://'}]}],
    zeitleiste: ['Zeitleiste', 'Jahreszahlen mit Text', 'zeitleiste', [TITEL, ['eintraege', 'Abschnitte', 'liste', 'Abschnitt', [['jahr', 'Jahr', 'zeile', 30], TEXT], {jahr: String(new Date().getFullYear()), text: ''}]], {eintraege: [{jahr: String(new Date().getFullYear()), text: ''}]}],
    termine: ['Nächste Termine', 'Aus Kalender und Vereinsverwaltung', 'termine', [TITEL, ['anzahl', 'Wie viele Termine?', 'zahl', [3, 20]]], {titel: 'Nächste Termine', anzahl: 6}],
    turnier: ['Eigene Turniere', 'Mit Einladung und Startliste', 'turnier', [TITEL, ['anzahl', 'Wie viele Turniere insgesamt?', 'zahl', [1, 20, 5]]], {titel: 'Unser nächstes Turnier', anzahl: 5}],
    kalender: ['Kalender', 'Monatsblatt zum Blättern', 'kalender', [TITEL], {}],
    unterseiten: ['Unterseiten', 'Alben und Seiten unter dieser Seite', 'unterseiten', [TITEL], {}],
    ergebnisse: ['Ergebnisse', 'Alle Bewerbe als Liste', 'turnier', [TITEL], {}],
    tabellen: ['Aktuelle Tabellen', 'Von den laufenden Wettbewerben', 'zeitleiste', [TITEL], {}],
    mannschaften: ['Mannschaften', 'Mit den Spielerfotos', 'personen', [TITEL], {}],
    sponsoren: ['Sponsoren', 'Logos als Karussell', 'fotos', [TITEL], {}],
    turniere: ['Turniere dieser Seite', 'Einladungen und Startlisten', 'turnier', [TITEL], {}],
    karte: ['Route und Karte', 'Navigation zur Halle', 'karte', [TITEL], {}],
    formular: ['Kontaktformular', 'Nachricht an den Verein', 'formular', [TITEL], {}],
    gaestebuch: ['Gästebuch', 'Einträge und Formular', 'text', [TITEL], {}],
    held: ['Großes Foto mit Begrüßung', 'Der erste Eindruck der Startseite', 'held', [['titel', 'Überschrift', 'zeile', 80], ['text', 'Begrüßung', 'absatz', 400], ['fotos', 'Fotos (wechseln sich ab)', 'fotos', 8], ['eintraege', 'Knöpfe', 'liste', 'Knopf', [['text', 'Beschriftung', 'zeile', 60], ['ziel', 'Wohin führt er?', 'ziel']], {text: 'Mehr erfahren', ziel: 'seite:Kontakt'}]], null],
    filmfoto: ['Imagevideo und Mitgliederfoto', 'Video links, Foto rechts', 'film', [['foto', 'Mitgliederfoto', 'foto']], null],
    training: ['Trainingsband', 'Trainingszeiten mit gleitendem Stock', 'termine', [['titel', 'Überschrift', 'zeile', 80], ['zeile1', 'Trainingszeit', 'zeile', 120], ['zeile2', 'Ort und Zusatz', 'zeile', 160]], null],
    anfahrt: ['Anfahrt', 'Band mit „Route starten“', 'karte', [], null],
    sponsorenband: ['Sponsorenband', 'Laufende Logos', 'fotos', [], null]
  };
  const EIGEN = ['text', 'fotos', 'fototext', 'titel', 'knoepfe', 'kasten', 'personen', 'links', 'zeitleiste'], AUTO = ['termine', 'turnier', 'kalender', 'ergebnisse', 'tabellen', 'mannschaften', 'sponsoren', 'unterseiten', 'turniere', 'karte', 'formular', 'gaestebuch'], NURSTART = ['held', 'filmfoto', 'training', 'anfahrt', 'sponsorenband'];
  const QUELLE = {mannschaften: 'Mannschaften und Spielerfotos werden in der Vereinsverwaltung gepflegt.', sponsoren: 'Die Logos werden in der Vereinsverwaltung gepflegt.', sponsorenband: 'Die Logos werden in der Vereinsverwaltung gepflegt.', ergebnisse: 'Ergebnisse kommen automatisch aus „Ergebnisse eintragen“.', tabellen: 'Zeigt automatisch die Tabellen der Wettbewerbe, die in der Vereinsverwaltung als laufend angehakt sind (Smartphonezugänge › Laufende Wettbewerbe).', termine: 'Die Termine kommen automatisch aus Vereinsverwaltung und Kalender.', kalender: 'Die Termine kommen automatisch aus dem Vereinskalender.', turnier: 'Das nächste Turnier erscheint groß, die weiteren darunter zum Anklicken. Alles kommt automatisch aus der Turnierverwaltung.', turniere: 'Einladungen und Startlisten kommen automatisch aus der Turnierverwaltung.', unterseiten: 'Zeigt automatisch alle Seiten und Alben, die unter dieser Seite liegen.', gaestebuch: 'Einträge erscheinen nach der Freigabe.', filmfoto: 'Das Imagevideo selbst bleibt fest eingebaut.', anfahrt: 'Das Ziel der Route ist fest auf die Halle eingestellt.'};
  const VORLAGEN = [['Fotoalbum', 'Überschrift und Karussell', 'fotos', () => [neuerB('fotos')]], ['Bericht', 'Text, großes Foto und weitere Fotos', 'fototext', () => [neuerB('fototext'), neuerB('text'), {...neuerB('fotos'), ansicht: 'raster'}]], ['Ankündigung', 'Hinweis, Text und Knopf', 'kasten', () => [neuerB('kasten'), neuerB('text'), neuerB('knoepfe')]], ['Leere Seite', 'Ich baue sie selbst', 'plus', () => []]];
  const SCHUTZ = ['Startseite', 'Impressum', 'Datenschutz'];
  const kopie = x => JSON.parse(JSON.stringify(x)), kurz = () => Math.random().toString(36).slice(2, 9);
  const neuerB = art => ({k: kurz(), art, ...kopie(B[art][4] || {})});

  // ---------- Zustand ----------
  let stand = {}, gespeichert = '{}', version = 0, frueher = [], seiten = [], seite = 'Startseite', liste = [], wahl = '', ansicht = 'bausteine', zurueck = [], vor = [], letzter = ['', 0], bereit = false, laeuft = 0, modus = 'bearbeiten', hoch = false, eintragOffen = -1, warteAuf = '', online = null, live = null, sonder = null, neueGaeste = 0, ursprung = api.ursprung || '*';
  const alsText = () => JSON.stringify(stand), offen = () => alsText() !== gespeichert;
  // live: true = der gespeicherte Stand ist veröffentlicht, false = nur Entwurf, null = der Webserver kennt noch keine Entwürfe
  const fertig = () => !offen() && live !== false;
  const seitenDaten = () => { stand.seiten ??= {}; return stand.seiten[seite] ??= {}; };
  const merken = (schluessel = '') => { const jetzt = Date.now(); if (schluessel && letzter[0] === schluessel && jetzt - letzter[1] < 1500) { letzter[1] = jetzt; return; } letzter = [schluessel, jetzt]; zurueck.push(JSON.stringify({stand, seite})); if (zurueck.length > 80) zurueck.shift(); vor = []; };
  // Jede Änderung an den Bausteinen der offenen Seite
  const aendern = (tun, schluessel, neuZeichnen = true) => { merken(schluessel); liste = kopie(liste); tun(liste); seitenDaten().bausteine = liste; zeigen(); if (neuZeichnen) links(); kopf(); };
  const aendereStand = tun => { merken(); tun(); zeigen(true); links(); kopf(); };
  const b = () => liste.find(x => x.k === wahl);
  const springe = (von, nach) => { if (!von.length) return; const jetzt = JSON.stringify({stand, seite}), alt = JSON.parse(von.pop()); nach.push(jetzt); stand = alt.stand; letzter = ['', 0]; if (alt.seite !== seite) seite = alt.seite; eintragOffen = -1; liste = stand.seiten?.[seite]?.bausteine || liste; warteAuf = seite; schicke({inhalt: stand, gehe: seite, neu: true, wahl}); links(); kopf(); };

  const schmal = () => matchMedia('(max-width:900px)').matches;
  // ---------- Vorschaufenster ----------
  const rahmen = h('iframe', {class: 'bk-rahmen', title: 'Vorschau der Homepage'});
  const buehne = h('div', {class: 'bk-buehne'}, rahmen);
  let uhr = 0;
  const schicke = m => rahmen.contentWindow?.postMessage({ecwBau: m}, ursprung);
  const zeigen = sofort => { clearTimeout(uhr); uhr = setTimeout(() => schicke({inhalt: stand, wahl, hin: false}), sofort ? 0 : 220); };
  const waehlen = (k, hin = true) => { wahl = k || ''; eintragOffen = -1; ansicht = 'bausteine'; links(); schicke({wahl, hin}); };
  const gehe = id => { seite = id; wahl = ''; ansicht = 'bausteine'; liste = []; warteAuf = id; schicke({gehe: id, wahl: '', neu: true}); links(); kopf(); };
  addEventListener('message', e => {
    if (e.source !== rahmen.contentWindow || !e.data?.ecw) return; const m = e.data.ecw;
    if (api.urspruenge) { if (!api.urspruenge.includes(e.origin)) return; ursprung = e.origin; }
    if (m.was === 'bereit') { bereit = true; seiten = m.seiten; warteAuf = seite; schicke({inhalt: stand, bearbeiten: modus === 'bearbeiten', gehe: seite, neu: true, wahl: ''}); links(); }
    if (m.was === 'seiten') { seiten = m.seiten; if (ansicht === 'seiten') links(); kopf(); }
    if (m.was === 'seite') {
      if (warteAuf && m.id !== warteAuf) return; warteAuf = '';
      if (!m.bausteine) { if (m.id !== seite) { hinweis('Diese Seite entsteht automatisch aus der Vereinsverwaltung.'); } return; }
      if (m.id !== seite) { seite = m.id; wahl = ''; ansicht = 'bausteine'; }
      liste = kopie(m.bausteine); if (wahl && !b()) wahl = ''; links(); kopf();
    }
    if (m.was === 'klick') { waehlen(m.k, false); if (schmal()) zeigeTeil('links'); }
    if (m.was === 'einfuegen') { wahl = m.k; palette(liste.findIndex(x => x.k === m.k) + 1); if (schmal()) zeigeTeil('links'); }
  });
  const passt = () => { const w = buehne.clientWidth, hh = buehne.clientHeight; if (!w || !hh) return; const hk = hoch || schmal(), breit = hk ? 390 : Math.max(w, 1180), f = Math.min(1, (hk ? Math.min(w, 390) : w) / breit); rahmen.style.width = breit + 'px'; rahmen.style.height = hh / f + 'px'; rahmen.style.transform = 'scale(' + f + ')'; rahmen.style.left = Math.max(0, (w - breit * f) / 2) + 'px'; };
  new ResizeObserver(passt).observe(buehne);

  // ---------- Kleine Helfer ----------
  const meldung = h('div', {class: 'bk-meldung', role: 'status', hidden: true}); let meldeUhr = 0;
  const hinweis = (text, knopf, tun) => { clearTimeout(meldeUhr); meldung.replaceChildren(h('span', {}, text), knopf ? h('button', {type: 'button', onclick: () => { meldung.hidden = true; tun(); }}, knopf) : ''); meldung.hidden = false; meldeUhr = setTimeout(() => { meldung.hidden = true; }, knopf ? 8000 : 5000); };
  const knopf = (text, tun, cls = 'bk-k', ic, p = {}) => h('button', {type: 'button', class: cls, onclick: tun, ...p}, ic ? bildchen(IC[ic]) : null, text ? h('span', {}, text) : null);
  const icKnopf = (name, ic, tun, p = {}) => h('button', {type: 'button', class: 'bk-i', 'aria-label': name, title: name, onclick: tun, ...p}, bildchen(IC[ic]));
  const sicher = (text, frage, tun, ic) => { let ernst = false, u; const k = knopf(text, () => { if (ernst) { clearTimeout(u); tun(); return; } ernst = true; k.classList.add('ernst'); k.lastChild.textContent = frage; u = setTimeout(() => { ernst = false; k.classList.remove('ernst'); k.lastChild.textContent = text; }, 4000); }, 'bk-k leise', ic); return k; };
  // Verschieben mit Maus oder Finger am Griff, mit der Tastatur über die Pfeiltasten
  const sortierbar = (behaelter, griffWahl, fertig) => {
    [...behaelter.children].forEach((kind, von) => { const g = griffWahl ? kind.querySelector(griffWahl) : kind; if (!g) return;
      g.addEventListener('pointerdown', e => {
        if (e.button) return; e.preventDefault(); g.focus({preventScroll: true}); const x0 = e.clientX, y0 = e.clientY; let an = false;
        const zug = m => {
          if (!an) { if (Math.hypot(m.clientX - x0, m.clientY - y0) < 6) return; an = true; rahmen.style.pointerEvents = 'none'; kind.classList.add('zieht'); }
          const ziel = [...behaelter.children].find(c => { if (c === kind) return false; const r = c.getBoundingClientRect(); return m.clientX >= r.left && m.clientX <= r.right && m.clientY >= r.top && m.clientY <= r.bottom; });
          if (ziel && ziel.dataset.fest === undefined) { const l = [...behaelter.children]; behaelter.insertBefore(kind, l.indexOf(ziel) > l.indexOf(kind) ? ziel.nextSibling : ziel); }
          const p = panel.getBoundingClientRect(); if (m.clientY < p.top + 50) inhaltE.scrollTop -= 14; if (m.clientY > p.bottom - 50) inhaltE.scrollTop += 14;
        };
        const ende = () => { removeEventListener('pointermove', zug); removeEventListener('pointerup', ende); removeEventListener('pointercancel', ende); rahmen.style.pointerEvents = ''; if (!an) return; kind.classList.remove('zieht'); const nach = [...behaelter.children].indexOf(kind); const schluck = k => { k.stopPropagation(); k.preventDefault(); }; addEventListener('click', schluck, {capture: true, once: true}); setTimeout(() => removeEventListener('click', schluck, {capture: true}), 60); if (nach !== von) fertig(von, nach); };
        addEventListener('pointermove', zug); addEventListener('pointerup', ende); addEventListener('pointercancel', ende);
      });
      g.addEventListener('keydown', e => { const r = {ArrowUp: -1, ArrowLeft: -1, ArrowDown: 1, ArrowRight: 1}[e.key]; if (!r) return; const nach = von + r; if (nach < 0 || nach >= [...behaelter.children].filter(c => c.dataset.fest === undefined).length) return; e.preventDefault(); fertig(von, nach, true); });
    });
  };
  const umsetzen = (l, von, nach) => l.splice(nach, 0, ...l.splice(von, 1));
  // Fotos werden vor dem Hochladen verkleinert (längste Seite 2000 Punkte); Aufnahmeort und Kameradaten fallen dabei weg
  async function verkleinern(datei) {
    let bild; try { bild = await createImageBitmap(datei, {imageOrientation: 'from-image'}); } catch { throw new Error('„' + datei.name + '“ kann hier nicht gelesen werden. Bitte als JPG speichern und noch einmal versuchen.'); }
    const max = api.maxBild || 2000, f = Math.min(1, max / Math.max(bild.width, bild.height)), c = document.createElement('canvas'); c.width = Math.round(bild.width * f); c.height = Math.round(bild.height * f);
    const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.imageSmoothingQuality = 'high'; x.drawImage(bild, 0, 0, c.width, c.height); bild.close?.();
    return new Promise((ok, nein) => c.toBlob(z => z ? ok(z) : nein(new Error('Das Foto konnte nicht verkleinert werden.')), 'image/jpeg', .86));
  }
  async function hochladen(dateien, einzeln) {
    const l = [...dateien].filter(d => d.type.startsWith('image/') || /\.(jpe?g|png|webp|gif|heic|heif)$/i.test(d.name)).slice(0, einzeln ? 1 : 100), fertig = []; if (!l.length) { hinweis('Bitte Bilddateien auswählen.'); return []; }
    laeuft++; kopf(); const fehler = [];
    for (const [i, d] of l.entries()) { hinweis(l.length > 1 ? 'Foto ' + (i + 1) + ' von ' + l.length + ' wird hochgeladen …' : 'Foto wird hochgeladen …'); try { fertig.push(await api.foto(await verkleinern(d))); } catch (e) { fehler.push(e.message); } }
    laeuft--; kopf(); hinweis(fehler.length ? fehler[0] + (fehler.length > 1 ? ' (und ' + (fehler.length - 1) + ' weitere)' : '') : fertig.length > 1 ? fertig.length + ' Fotos hinzugefügt.' : 'Foto hinzugefügt.'); return fertig;
  }
  const dateiwahl = (mehrere, tun) => { const i = h('input', {type: 'file', accept: 'image/*', multiple: mehrere, hidden: true, onchange: async () => { const u = await hochladen(i.files, !mehrere); i.remove(); if (u.length) tun(u); }}); wurzel.append(i); i.click(); };
  const ablage = (e, mehrere, tun) => { e.addEventListener('dragover', x => { if ([...x.dataTransfer.types].includes('Files')) { x.preventDefault(); e.classList.add('drueber'); } }); e.addEventListener('dragleave', () => e.classList.remove('drueber')); e.addEventListener('drop', async x => { e.classList.remove('drueber'); if (!x.dataTransfer.files.length) return; x.preventDefault(); const u = await hochladen(x.dataTransfer.files, !mehrere); if (u.length) tun(u); }); return e; };
  const bildE = url => { const g = h('img', {alt: '', loading: 'lazy', draggable: 'false'}); g.src = api.bild(url); return g; };
  const titelVon = id => seiten.find(s => s.id === id)?.title || stand.neu?.find(s => s.id === id)?.title || id;
  const pfadVon = s => { const w = []; for (let q = s, i = 0; q && i < 8; q = seiten.find(x => x.id === q.parent), i++) w.unshift(q.title); return w.join(' › '); };

  // ---------- Felder ----------
  // o = Objekt lesen, setze(name, wert, schluessel, neuZeichnen)
  function feld([name, was, art, extra, ...mehr], o, setze, ort) {
    const id = 'f' + kurz(), key = ort + name, wert = o[name], hin = (w, neu = false) => setze(name, w, key, neu);
    const etikett = h('label', {for: id}, was);
    if (art === 'zeile' || art === 'adresse') return h('div', {class: 'bk-f'}, etikett, h('input', {id, type: art === 'adresse' ? 'url' : 'text', value: wert || '', maxlength: extra, autocomplete: 'off', oninput: e => hin(e.target.value)}));
    if (art === 'absatz') return h('div', {class: 'bk-f'}, etikett, wachsend(h('textarea', {id, rows: 3, value: wert || '', maxlength: extra, oninput: e => hin(e.target.value)})));
    if (art === 'zahl') return h('div', {class: 'bk-f'}, etikett, h('input', {id, type: 'number', min: extra[0], max: extra[1], value: wert || extra[2] || extra[0], oninput: e => { const n = Math.round(Number(e.target.value)); if (n >= extra[0] && n <= extra[1]) hin(n); }}));
    if (art === 'ja') return h('label', {class: 'bk-ja'}, h('input', {type: 'checkbox', checked: !!wert, onchange: e => hin(e.target.checked)}), h('span', {}, was));
    if (art === 'wahl') return h('fieldset', {class: 'bk-f bk-wahl'}, h('legend', {}, was), h('div', {}, extra.map(([w, t]) => h('label', {}, h('input', {type: 'radio', name: id, checked: (wert || extra[0][0]) === w, onchange: () => hin(w)}), h('span', {}, t)))));
    if (art === 'md') return textfeld(id, was, wert || '', extra, hin);
    if (art === 'foto') {
      const rahmenE = ablage(h('div', {class: 'bk-foto'}, wert ? bildE(wert) : h('span', {}, 'Noch kein Foto'), h('div', {}, knopf(wert ? 'Austauschen' : 'Foto auswählen', () => dateiwahl(false, u => hin(u[0], true)), 'bk-k'), wert ? knopf('Entfernen', () => { hin('', true); }, 'bk-k leise') : null)), false, u => hin(u[0], true));
      return h('div', {class: 'bk-f', role: 'group', 'aria-label': was}, h('span', {class: 'bk-et'}, was), rahmenE);
    }
    if (art === 'ziel') return zielfeld(id, was, wert || '', hin);
    if (art === 'fotos') return fotofeld(was, wert || [], extra, hin, key);
    if (art === 'liste') return listenfeld(name, was, extra, mehr[0], mehr[1], wert || [], hin, ort);
    return h('div');
  }
  const wachsend = t => { const an = () => { t.style.height = 'auto'; t.style.height = Math.min(t.scrollHeight + 4, 520) + 'px'; }; t.addEventListener('input', an); requestAnimationFrame(an); return t; };
  function textfeld(id, was, wert, max, hin) {
    const t = wachsend(h('textarea', {id, class: 'bk-text', rows: 6, value: wert, maxlength: max, placeholder: 'Hier schreiben. Eine leere Zeile beginnt einen neuen Absatz.', oninput: e => hin(e.target.value)}));
    const ersetze = (von, bis, neu, a, z) => { t.focus(); t.setRangeText(neu, von, bis, 'end'); t.setSelectionRange(a, z); t.dispatchEvent(new Event('input')); };
    const zeilen = vorne => { const v = t.value, a = v.lastIndexOf('\n', t.selectionStart - 1) + 1; let z = v.indexOf('\n', t.selectionEnd); if (z < 0) z = v.length; const alt = v.slice(a, z).split('\n'), weg = alt.every(x => x.startsWith(vorne)), neu = alt.map(x => weg ? x.slice(vorne.length) : vorne + x.replace(/^(# |- )/, '')).join('\n'); ersetze(a, z, neu, a, a + neu.length); };
    const fett = () => { const a = t.selectionStart, z = t.selectionEnd, w = t.value.slice(a, z) || 'fett'; if (w.startsWith('**') && w.endsWith('**') && w.length > 4) ersetze(a, z, w.slice(2, -2), a, z - 4); else ersetze(a, z, '**' + w.trim() + '**', a + 2, a + 2 + w.trim().length); };
    const linkBox = h('div', {class: 'bk-linkbox', hidden: true}); let stelle = [0, 0];
    const link = () => { if (!linkBox.hidden) { linkBox.hidden = true; return; } stelle = [t.selectionStart, t.selectionEnd]; let z = 'seite:Kontakt'; linkBox.replaceChildren(zielfeld('l' + id, 'Wohin führt der Link?', z, w => { z = w; }), knopf('Link einfügen', () => { const [a, e] = stelle, w = (t.value.slice(a, e) || titelVon(z.replace('seite:', '')) || 'Link').replace(/[[\]\n]/g, ' ').trim(), n = '[' + w + '](' + z + ')'; linkBox.hidden = true; ersetze(a, e, n, a + 1, a + 1 + w.length); }, 'bk-k')); linkBox.hidden = false; };
    const w = (text, name, tun) => h('button', {type: 'button', title: name, onmousedown: e => e.preventDefault(), onclick: tun}, text);
    return h('div', {class: 'bk-f'}, h('label', {for: id}, was), h('div', {class: 'bk-werk', role: 'toolbar', 'aria-label': 'Text gestalten'}, w(h('b', {}, 'Fett'), 'Markierten Text fett machen', fett), w('Überschrift', 'Zeile als Zwischenüberschrift', () => zeilen('# ')), w('Liste', 'Zeilen als Aufzählung', () => zeilen('- ')), w('Link', 'Link einfügen', link)), linkBox, t);
  }
  function zielfeld(id, was, wert, hin) {
    const netz = /^https?:/i.test(wert), art = wert === 'route' || wert === 'termine' ? wert : netz || wert === 'netz' ? 'netz' : /^tel:/.test(wert) ? 'tel' : /^mailto:/.test(wert) ? 'mail' : wert || 'seite:Kontakt';
    const sichtbare = [...seiten].filter(s => s.id !== 'Startseite' && !s.hidden).sort((a, c) => pfadVon(a).localeCompare(pfadVon(c), 'de'));
    const zusatz = h('div', {class: 'bk-f'});
    const zusatzZeigen = a => { const v = {netz: ['Internetadresse', 'https://', netz ? wert : 'https://'], tel: ['Telefonnummer', 'tel:', wert.startsWith('tel:') ? wert.slice(4) : ''], mail: ['E-Mail-Adresse', 'mailto:', wert.startsWith('mailto:') ? wert.slice(7) : '']}[a]; zusatz.hidden = !v; if (v) zusatz.replaceChildren(h('label', {for: id + 'z'}, v[0]), h('input', {id: id + 'z', type: a === 'netz' ? 'url' : a === 'tel' ? 'tel' : 'email', value: v[2], autocomplete: 'off', oninput: e => hin(a === 'netz' ? e.target.value.trim() : v[1] + e.target.value.trim().replace(a === 'tel' ? /[^+\d]/g : /\s/g, ''))})); };
    const s = h('select', {id, onchange: e => { const a = e.target.value; zusatzZeigen(a); if (!['netz', 'tel', 'mail'].includes(a)) hin(a); else hin({netz: 'https://', tel: 'tel:', mail: 'mailto:'}[a]); }},
      h('optgroup', {label: 'Besonderes'}, h('option', {value: 'route'}, 'Route zur Halle'), seite === 'Startseite' ? h('option', {value: 'termine'}, 'Termine auf der Startseite') : null, h('option', {value: 'netz'}, 'Andere Internetseite …'), h('option', {value: 'tel'}, 'Anrufen …'), h('option', {value: 'mail'}, 'E-Mail schreiben …')),
      h('optgroup', {label: 'Seite dieser Homepage'}, sichtbare.map(x => h('option', {value: 'seite:' + x.id}, pfadVon(x)))));
    s.value = art; if (!s.value) s.value = 'seite:Kontakt'; zusatzZeigen(art); return h('div', {class: 'bk-f'}, h('label', {for: id}, was), s, zusatz);
  }
  function fotofeld(was, fotos, max, hin) {
    const gitter = h('div', {class: 'bk-fotos'}), dazu = u => { const l = [...fotos, ...u.map(url => ({url}))]; if (l.length > max) hinweis('Hier sind höchstens ' + max + ' Fotos möglich.'); hin(l.slice(0, max), true); };
    gitter.append(...fotos.map((f, i) => h('figure', {}, h('div', {class: 'bk-bild', tabindex: 0, role: 'button', 'aria-label': 'Foto ' + (i + 1) + ', mit den Pfeiltasten verschieben'}, bildE(f.url)), h('button', {type: 'button', class: 'bk-x', 'aria-label': 'Foto ' + (i + 1) + ' entfernen', title: 'Entfernen', onclick: () => { hin(fotos.filter((_, j) => j !== i), true); hinweis('Foto entfernt.', 'Rückgängig', () => springe(zurueck, vor)); }}, bildchen(IC.weg)), max > 8 ? h('input', {type: 'text', value: f.title || '', maxlength: 180, placeholder: 'Bildtext', 'aria-label': 'Bildtext zu Foto ' + (i + 1), oninput: e => { const l = kopie(fotos); if (e.target.value) l[i].title = e.target.value; else delete l[i].title; fotos = l; hin(l); }}) : null)));
    sortierbar(gitter, '.bk-bild', (von, nach) => { const l = [...fotos]; umsetzen(l, von, nach); hin(l, true); });
    const plus = ablage(h('div', {class: 'bk-ablage'}, knopf('Fotos hinzufügen', () => dateiwahl(true, dazu), 'bk-k', 'plus'), h('span', {}, 'oder hierher ziehen')), true, dazu);
    return h('div', {class: 'bk-f', role: 'group', 'aria-label': was}, h('span', {class: 'bk-et'}, was + (fotos.length ? ' (' + fotos.length + ')' : '')), plus, fotos.length > 1 ? h('p', {class: 'bk-tipp'}, 'Zum Ordnen ein Foto ziehen.') : null, gitter);
  }
  function listenfeld(name, was, einzahl, felder, neu, eintraege, hin, ort) {
    const l = h('div', {class: 'bk-eintraege'});
    eintraege.forEach((x, i) => {
      const auf = eintragOffen === i, text = x.name || x.titel || x.text || x.jahr || einzahl;
      const kopfE = h('div', {class: 'bk-zeile'}, h('button', {type: 'button', class: 'bk-griff', 'aria-label': text + ' verschieben (ziehen oder Pfeiltasten)'}, bildchen(IC.griff)), x.foto ? bildE(x.foto) : null, h('button', {type: 'button', class: 'bk-name', 'aria-expanded': String(auf), onclick: () => { eintragOffen = auf ? -1 : i; links(); }}, h('b', {}, x.jahr && x.text ? x.jahr : text)), icKnopf(text + ' entfernen', 'weg', () => { eintragOffen = -1; hin(eintraege.filter((_, j) => j !== i), true); hinweis('„' + text + '“ entfernt.', 'Rückgängig', () => springe(zurueck, vor)); }));
      const e = h('div', {class: 'bk-eintrag' + (auf ? ' auf' : '')}, kopfE);
      if (auf) e.append(h('div', {class: 'bk-innen'}, felder.map(f => feld(f, x, (n, w, k, z) => { const neueL = kopie(eintraege); neueL[i][n] = w; eintraege = neueL; if (!z && ['name', 'titel', 'text', 'jahr'].includes(n) && f === felder.find(q => ['name', 'titel', 'text', 'jahr'].includes(q[0]))) kopfE.querySelector('b').textContent = w || einzahl; hin(neueL, z); }, ort + name + i))));
      l.append(e);
    });
    sortierbar(l, '.bk-griff', (von, nach) => { const x = [...eintraege]; umsetzen(x, von, nach); eintragOffen = -1; hin(x, true); });
    return h('div', {class: 'bk-f', role: 'group', 'aria-label': was}, h('span', {class: 'bk-et'}, was), l, knopf(einzahl + ' hinzufügen', () => { eintragOffen = eintraege.length; hin([...eintraege, kopie(neu)], true); }, 'bk-k', 'plus'));
  }

  // ---------- Linke Seite ----------
  const inhaltE = h('div', {class: 'bk-inhalt'}), panel = h('section', {class: 'bk-panel', 'aria-label': 'Baukasten'}, inhaltE);
  const auszug = x => { const s = [x.titel, x.text, x.zeile1, x.eintraege?.map(e => e.name || e.titel || e.jahr || e.text).join(', '), x.fotos && x.fotos.length + (x.fotos.length === 1 ? ' Foto' : ' Fotos')].filter(Boolean).join(' · ').replace(/[#*]+/g, '').replace(/\s+/g, ' ').trim(); return s.slice(0, 90) || B[x.art]?.[1] || ''; };
  let gezeigt = '';
  function links() {
    const schluessel = ansicht + seite + wahl, y = gezeigt === schluessel ? inhaltE.scrollTop : 0; gezeigt = schluessel;
    const auf = ansicht === 'seiten' ? seitenAnsicht() : ansicht === 'palette' ? paletteAnsicht() : ansicht === 'neu' ? neuAnsicht() : ansicht === 'einstellen' ? einstellAnsicht() : ansicht === 'frueher' ? frueherAnsicht() : ansicht === 'schalter' ? schalterAnsicht() : SONDER[ansicht] ? sonderAnsicht() : wahl && b() ? bausteinAnsicht(b()) : listenAnsicht();
    inhaltE.replaceChildren(...[auf].flat(9).filter(Boolean)); inhaltE.scrollTop = y;
  }
  const oben = (text, tun, zurueckText) => h('div', {class: 'bk-oben'}, knopf(zurueckText || 'Zurück', tun, 'bk-zur', 'links2'), h('h2', {}, text));
  function listenAnsicht() {
    if (!bereit) return h('p', {class: 'bk-tipp'}, 'Die Homepage wird geladen …');
    const l = h('div', {class: 'bk-liste'}); l.append(...liste.map(x => h('div', {class: 'bk-stein' + (QUELLE[x.art] && !EIGEN.includes(x.art) ? ' auto' : '')}, h('button', {type: 'button', class: 'bk-griff', 'aria-label': (B[x.art]?.[0] || 'Baustein') + ' verschieben (ziehen oder Pfeiltasten)'}, bildchen(IC.griff)), h('button', {type: 'button', class: 'bk-auf', onclick: () => waehlen(x.k)}, bildchen(IC[B[x.art]?.[2]] || IC.text), h('span', {}, h('b', {}, B[x.art]?.[0] || 'Baustein'), h('small', {}, auszug(x)))))));
    sortierbar(l, '.bk-griff', (von, nach) => aendern(z => umsetzen(z, von, nach)));
    return [h('div', {class: 'bk-seitenkopf'}, h('div', {}, h('h2', {}, titelVon(seite)), h('p', {}, liste.length === 1 ? '1 Baustein' : liste.length + ' Bausteine')), icKnopf('Seite einstellen', 'zahnrad', () => { ansicht = 'einstellen'; links(); })), liste.length ? h('p', {class: 'bk-tipp'}, 'Baustein antippen, hier oder rechts in der Vorschau. Zum Ordnen am Griff ziehen.') : h('p', {class: 'bk-tipp'}, 'Diese Seite ist noch leer. Füge den ersten Baustein ein.'), l, knopf('Baustein hinzufügen', () => palette(liste.length), 'bk-k haupt', 'plus')];
  }
  function bausteinAnsicht(x) {
    const d = B[x.art], i = liste.indexOf(x), setze = (n, w, key, neu) => aendern(l => { const q = l.find(y => y.k === x.k); if (q) q[n] = w; }, key, neu);
    const schieben = r => aendern(l => umsetzen(l, i, i + r));
    return [oben(d?.[0] || 'Baustein', () => waehlen(''), 'Alle Bausteine'), QUELLE[x.art] ? h('p', {class: 'bk-quelle'}, QUELLE[x.art]) : null, (d?.[3] || []).map(f => feld(f, x, setze, x.k)), api.pflege && {gaestebuch: 1, formular: 1, kalender: 1, termine: 1}[x.art] ? knopf({gaestebuch: 'Einträge freigeben oder löschen', formular: 'Empfänger und Nachrichten', kalender: 'Google-Kalender einstellen', termine: 'Google-Kalender einstellen'}[x.art], () => sonderZeigen({gaestebuch: 'gaestebuch', formular: 'kontakt'}[x.art] || 'kalender'), 'bk-k') : null,
      h('div', {class: 'bk-fuss'}, knopf('Nach oben', () => schieben(-1), 'bk-k leise', 'hoch', {disabled: i === 0}), knopf('Nach unten', () => schieben(1), 'bk-k leise', 'runter', {disabled: i === liste.length - 1}), NURSTART.includes(x.art) ? null : knopf('Verdoppeln', () => { const n = {...kopie(x), k: kurz()}; aendern(l => { l.splice(i + 1, 0, n); }, '', false); waehlen(n.k); }, 'bk-k leise', 'doppelt'), knopf('Entfernen', () => { const n = d?.[0]; wahl = ''; aendern(l => { l.splice(i, 1); }); hinweis('„' + n + '“ entfernt.', 'Rückgängig', () => springe(zurueck, vor)); }, 'bk-k leise', 'weg'))];
  }
  let stelle = 0;
  const palette = i => { stelle = i; ansicht = 'palette'; links(); };
  function paletteAnsicht() {
    const fest = NURSTART.filter(a => seite === 'Startseite' && !liste.some(x => x.art === a)), da = a => a === 'unterseiten' ? seiten.some(s => s.parent === seite && !s.hidden) : a === 'turniere' ? seiten.find(s => s.id === seite)?.parent === 'Termine' : seite !== 'Startseite' || !['termine', 'turnier'].includes(a) || !liste.some(x => x.art === a);
    const karte = a => h('button', {type: 'button', class: 'bk-karte', onclick: () => { const n = neuerB(a); aendern(l => { l.splice(stelle, 0, n); }, '', false); waehlen(n.k); }}, bildchen(IC[B[a][2]]), h('b', {}, B[a][0]), h('small', {}, B[a][1]));
    return [oben('Baustein hinzufügen', () => { ansicht = 'bausteine'; links(); }), fest.length ? [h('h3', {}, 'Für die Startseite'), h('div', {class: 'bk-karten'}, fest.map(karte))] : null, h('h3', {}, 'Selbst befüllen'), h('div', {class: 'bk-karten'}, EIGEN.map(karte)), h('h3', {}, 'Füllt sich automatisch'), h('div', {class: 'bk-karten'}, AUTO.filter(da).map(karte))].flat();
  }
  let suchwort = '';
  function seitenAnsicht() {
    const kinder = id => seiten.filter(s => s.parent === id && s.id !== 'Startseite').sort((a, c) => { const j = x => Number((x.title.match(/(?:19|20)\d\d/) || [0])[0]); return j(c) - j(a) || a.order - c.order; });
    const reihe = (s, tief) => h('button', {type: 'button', class: 'bk-s' + (s.id === seite ? ' an' : '') + (s.hidden ? ' weg' : ''), style: '--t:' + tief, onclick: () => gehe(s.id)}, h('span', {}, s.title), stand.seiten?.[s.id] || stand.neu?.some(n => n.id === s.id) ? h('small', {}, s.hidden ? 'ausgeblendet' : 'bearbeitet') : s.hidden ? h('small', {}, 'ausgeblendet') : null);
    const baum = (id, tief) => kinder(id).flatMap(s => [reihe(s, tief), ...baum(s.id, tief + 1)]), l = h('div', {class: 'bk-baum'});
    const fuellen = () => { const w = suchwort.trim().toLowerCase(); l.replaceChildren(...(w ? seiten.filter(s => pfadVon(s).toLowerCase().includes(w)).map(s => reihe({...s, title: pfadVon(s)}, 0)) : [reihe(seiten.find(s => s.id === 'Startseite') || {id: 'Startseite', title: 'Startseite'}, 0), ...baum('', 0)])); }; fuellen();
    return [oben('Alle Seiten', () => { ansicht = 'bausteine'; links(); }), api.pflege ? h('div', {class: 'bk-einst'}, [['gaestebuch', 'Gästebuch', 'text'], ['kontakt', 'Nachrichten', 'formular'], ['kalender', 'Kalender', 'kalender'], ['besucher', 'Besucher', 'besucher']].map(([n, t, ic]) => h('button', {type: 'button', onclick: () => sonderZeigen(n)}, bildchen(IC[ic]), h('span', {}, t), n === 'gaestebuch' && neueGaeste ? h('b', {'aria-label': neueGaeste + ' warten auf Freigabe'}, String(neueGaeste)) : null))) : null, knopf('Neue Seite oder neues Album', () => { ansicht = 'neu'; links(); }, 'bk-k haupt', 'plus'), h('input', {type: 'search', class: 'bk-suche', placeholder: 'Seite suchen', 'aria-label': 'Seite suchen', value: suchwort, oninput: e => { suchwort = e.target.value; fuellen(); }}), l, frueher.length || live === false ? knopf('Frühere Fassungen', () => { ansicht = 'frueher'; links(); }, 'bk-k leise', 'zurueck') : null, api.schalten ? knopf('Neue oder bisherige Homepage zeigen', () => { ansicht = 'schalter'; links(); }, 'bk-k leise', 'auge') : null];
  }
  let neuT = '', neuW = 'Fotos-und-Videos/Vereinsleben', neuV = 0;
  function neuAnsicht() {
    const orte = seiten.filter(s => !s.hidden && (/^(Sportanlage|Hallenbau|Fotos-und-Videos)/.test(s.id) || s.parent === 'Termine' || s.id === 'Termine' || s.id.startsWith('seite-')) && s.id !== 'Termine/Kalender').sort((a, c) => pfadVon(a).localeCompare(pfadVon(c), 'de'));
    const s = h('select', {id: 'bk-ort', onchange: e => { neuW = e.target.value; }}, h('option', {value: ''}, 'Im Menü unter „Verein“'), orte.map(x => h('option', {value: x.id}, pfadVon(x)))); s.value = neuW; if (s.selectedIndex < 0) { s.value = ''; neuW = ''; }
    const name = h('input', {id: 'bk-neu', type: 'text', maxlength: 120, value: neuT, autocomplete: 'off', placeholder: 'z. B. Faschingsschiessen 2027', oninput: e => { neuT = e.target.value; }});
    const anlegen = () => { const t = neuT.trim(); if (!t) { name.focus(); hinweis('Bitte zuerst einen Namen eingeben.'); return; } const id = 'seite-' + kurz() + kurz(), st = VORLAGEN[neuV][3](); merken(); stand.neu = [...(stand.neu || []), {id, parent: neuW, title: t}]; stand.seiten = {...(stand.seiten || {}), [id]: {bausteine: st}}; seiten = [...seiten, {id, parent: neuW, title: t, hidden: false, order: 9999}]; neuT = ''; seite = id; liste = st; wahl = st[0]?.k || ''; ansicht = 'bausteine'; warteAuf = id; schicke({inhalt: stand, gehe: id, wahl, neu: true}); links(); kopf(); };
    return [oben('Neue Seite', () => { ansicht = 'seiten'; links(); }), h('div', {class: 'bk-f'}, h('label', {for: 'bk-neu'}, 'Name'), name), h('div', {class: 'bk-f'}, h('label', {for: 'bk-ort'}, 'Wo soll sie erscheinen?'), s), h('fieldset', {class: 'bk-f'}, h('legend', {}, 'Vorlage'), h('div', {class: 'bk-karten'}, VORLAGEN.map(([n, d, ic], i) => h('label', {class: 'bk-karte'}, h('input', {type: 'radio', name: 'bk-vorlage', checked: i === neuV, onchange: () => { neuV = i; }}), bildchen(IC[ic]), h('b', {}, n), h('small', {}, d))))), knopf('Seite anlegen', anlegen, 'bk-k haupt', 'plus')];
  }
  function einstellAnsicht() {
    const s = seiten.find(x => x.id === seite) || {id: seite, title: titelVon(seite)}, n = stand.neu?.find(x => x.id === seite), d = stand.seiten?.[seite] || {}, fest = SCHUTZ.includes(seite), menueName = !s.parent && !n;
    const setze = (name, w, key, neu) => { merken(key); const q = seitenDaten(); if (w === '' || w === undefined) delete q[name]; else q[name] = w; if (!Object.keys(q).length) delete stand.seiten[seite]; zeigen(); kopf(); if (neu) links(); };
    return [oben('Seite einstellen', () => { ansicht = 'bausteine'; links(); }), menueName ? h('p', {class: 'bk-tipp'}, 'Der Name „' + s.title + '“ steht fest im Menü und lässt sich hier nicht ändern.') : feld(['title', 'Name der Seite', 'zeile', 120], {title: d.title || n?.title || s.title}, (a, w, key) => { if (w.trim()) setze('title', w, key); }, 'e' + seite),
      seite === 'Startseite' ? null : feld(['kopf', 'Foto hinter dem Seitentitel', 'foto'], {kopf: d.kopf || ''}, setze, 'e' + seite),
      fest ? null : h('label', {class: 'bk-ja'}, h('input', {type: 'checkbox', checked: !!s.hidden, onchange: e => { const w = e.target.checked; aendereStand(() => { seitenDaten().hidden = w; }); seiten = seiten.map(x => x.id === seite ? {...x, hidden: w} : x); }}), h('span', {}, 'Seite ausblenden (bleibt gespeichert)')),
      h('div', {class: 'bk-fuss'}, n ? sicher('Seite löschen', 'Wirklich löschen?', () => { const id = seite, oberhalb = n.parent || 'Startseite'; merken(); const weg = new Set([id]); let mehr = true; while (mehr) { mehr = false; stand.neu.forEach(x => { if (weg.has(x.parent) && !weg.has(x.id)) { weg.add(x.id); mehr = true; } }); } stand.neu = stand.neu.filter(x => !weg.has(x.id)); weg.forEach(x => { delete stand.seiten?.[x]; }); seiten = seiten.filter(x => !weg.has(x.id)); seite = oberhalb; wahl = ''; ansicht = 'bausteine'; warteAuf = oberhalb; schicke({inhalt: stand, gehe: oberhalb, neu: true, wahl: ''}); links(); kopf(); hinweis('Seite gelöscht.', 'Rückgängig', () => springe(zurueck, vor)); }, 'weg') : d.bausteine ? sicher('Auf ursprünglichen Stand zurücksetzen', 'Wirklich zurücksetzen?', () => { merken(); delete stand.seiten[seite]; wahl = ''; ansicht = 'bausteine'; warteAuf = seite; schicke({inhalt: stand, neu: true, wahl: ''}); kopf(); }, 'zurueck') : null)];
  }
  const zeit = s => new Date(s).toLocaleString('de-DE', {weekday: 'short', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit'});
  const frueherAnsicht = () => [oben('Frühere Fassungen', () => { ansicht = 'seiten'; links(); }), h('p', {class: 'bk-tipp'}, 'Jedes Speichern hebt den vorigen Stand auf. So holst du ihn zurück.' + (live === null ? '' : ' Besucher sehen ihn erst, wenn du danach veröffentlichst.')), live === false ? h('div', {class: 'bk-alt'}, h('span', {}, 'Stand, den die Besucher sehen'), sicher('Zurückholen', 'Entwurf verwerfen?', async () => { try { uebernehmen(await api.verwerfen(version)); hinweis('Der veröffentlichte Stand ist wieder da.'); } catch (e) { hinweis(e.message); } })) : null, h('div', {class: 'bk-liste'}, frueher.map(f => h('div', {class: 'bk-alt'}, h('span', {}, 'Bis ' + zeit(f.zeit)), sicher('Zurückholen', 'Wirklich?', async () => { try { uebernehmen(await api.frueher(f.id, version)); hinweis('Frühere Fassung ist wieder da.'); } catch (e) { hinweis(e.message); } }))))];

  // Gästebuch, Kontakt und Kalender: wirken sofort, unabhängig von „Speichern“ oben
  const datum = s => { const d = new Date(s); return Number.isNaN(d.getTime()) ? '' : d.toLocaleString('de-DE', {day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit'}) + ' Uhr'; };
  const neuLaden = () => { if (api.adresse) rahmen.src = rahmen.src; }; // Vorschau zeigt danach den neuen Stand
  const sonderZeigen = name => { sonder = null; ansicht = name; if (schmal()) zeigeTeil('links'); links(); };
  const sonderAnsicht = () => { const [titel, bauen] = SONDER[ansicht]; if (sonder?.name !== ansicht) { sonder = {name: ansicht, e: h('div', {class: 'bk-sonder'}, h('p', {class: 'bk-tipp'}, 'Wird geladen …'))}; const e = sonder.e; bauen(e).catch(x => e.replaceChildren(h('p', {class: 'bk-quelle'}, x.message || 'Gerade nicht erreichbar.'), knopf('Noch einmal versuchen', () => sonderZeigen(ansicht)))); } return [oben(titel, () => { sonder = null; ansicht = 'seiten'; links(); }), sonder.e]; };
  async function empfaenger(kanal, was) {
    let s = await api.pflege('formular-mail?bereich=' + kanal); const id = 'm' + kurz(), i = h('input', {id, type: 'email', value: s.recipient, maxlength: 254, autocomplete: 'off', placeholder: 'name@ec-wegscheid.de'}), st = h('p', {class: 'bk-tipp'});
    const stand0 = () => { st.textContent = !s.available ? 'Der E-Mail-Versand ist auf dem Webserver nicht eingerichtet.' : s.recipient ? 'Leer lassen, wenn keine E-Mail verschickt werden soll.' : 'Der E-Mail-Versand ist aus. Mit einer Adresse schaltest du ihn ein.'; }; stand0();
    const k = knopf('Empfänger speichern', async () => { k.disabled = true; try { s = await api.pflege('formular-mail?bereich=' + kanal, {recipient: i.value.trim(), version: s.version}); i.value = s.recipient; stand0(); hinweis('Empfänger gespeichert.'); } catch (e) { hinweis(e.message); } k.disabled = false; }, 'bk-k');
    return h('div', {class: 'bk-f'}, h('label', {for: id}, was), i, st, h('div', {}, k));
  }
  // Löschen mit zwei Rückfragen hintereinander
  const doppelt = (was, artikel, tun) => {
    const frage = (titel, text, ja, weiter) => { const d = h('dialog', {class: 'bk-frage', 'aria-labelledby': 'bk-frage-t'}, h('h2', {id: 'bk-frage-t'}, titel), h('p', {}, text), h('div', {}, knopf('Abbrechen', () => zu(), 'bk-k'), knopf(ja, () => { zu(); weiter(); }, 'bk-k leise', 'weg'))), zu = () => { d.close(); d.remove(); }; d.addEventListener('cancel', e => { e.preventDefault(); zu(); }); wurzel.append(d); d.showModal(); };
    frage(was + ' löschen?', 'Danach kommt noch eine zweite Rückfrage.', 'Löschen', () => frage('Wirklich endgültig löschen?', artikel + ' ist danach weg und lässt sich nicht zurückholen.', 'Ja, endgültig löschen', tun));
  };
  const SONDER = {
    besucher: ['Besucher', async e => {
      const a = await api.pflege('besucher-tage'), tage = a.tage || {}, erster = Object.keys(tage).sort()[0], zahl = n => n.toLocaleString('de-DE'), leute = n => zahl(n) + ' Besucher';
      if (!erster) { e.replaceChildren(h('p', {class: 'bk-quelle'}, 'Es wurde noch kein Besucher gezählt. Der Zähler beginnt mit dem nächsten Besuch der Homepage.')); return; }
      const alsTag = d => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'), vonTag = s => { const [j, m, t] = s.split('-').map(Number); return new Date(j, m - 1, t, 12); };
      const heute = a.datum, tageZurueck = n => { const d = vonTag(heute); d.setDate(d.getDate() - n); return alsTag(d); }, wert = t => t < erster || t > heute ? null : tage[t] || 0;
      const lang = t => vonTag(t).toLocaleDateString('de-DE', {weekday: 'long', day: 'numeric', month: 'long', year: 'numeric'}), feldZ = (name, n) => h('div', {}, h('b', {}, n === null ? '–' : zahl(n)), h('small', {}, name));
      let monat = heute.slice(0, 7), tag = heute; const k = h('div', {class: 'bk-bkal'}), info = h('p', {class: 'bk-quelle', role: 'status'});
      const wechsel = n => { const d = vonTag(monat + '-01'); d.setMonth(d.getMonth() + n); monat = alsTag(d).slice(0, 7); tag = monat === heute.slice(0, 7) ? heute : ''; zeichnen(); };
      const zeigeTag = () => { info.hidden = !tag; if (tag) info.textContent = lang(tag) + ': ' + (wert(tag) === null ? 'nicht gezählt' : leute(wert(tag)) + (tag === heute ? ' bis jetzt' : '')); };
      const zeichnen = () => {
        const start = vonTag(monat + '-01'), anzahl = new Date(start.getFullYear(), start.getMonth() + 1, 0).getDate(), alle = Array.from({length: anzahl}, (_, i) => monat + '-' + String(i + 1).padStart(2, '0')), gezaehlt = alle.filter(t => wert(t) !== null), summe = gezaehlt.reduce((s, t) => s + wert(t), 0), voll = gezaehlt.filter(t => t < heute), best = [...gezaehlt].sort((x, y) => wert(y) - wert(x))[0];
        k.replaceChildren(h('div', {class: 'bk-bkopf'}, icKnopf('Voriger Monat', 'links2', () => wechsel(-1), {disabled: monat <= erster.slice(0, 7)}), h('h3', {'aria-live': 'polite'}, start.toLocaleDateString('de-DE', {month: 'long', year: 'numeric'})), icKnopf('Nächster Monat', 'rechts2', () => wechsel(1), {disabled: monat >= heute.slice(0, 7)})),
          h('div', {class: 'bk-btage'}, ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'].map(t => h('small', {'aria-hidden': 'true'}, t)), Array.from({length: (start.getDay() + 6) % 7}, () => h('span')),
            alle.map((t, i) => { const n = wert(t); return h('button', {type: 'button', class: t === heute ? 'heute' : null, disabled: n === null, 'aria-pressed': String(t === tag), 'aria-label': lang(t) + (n === null ? '' : ', ' + leute(n)), onclick: () => { tag = t; zeichnen(); k.querySelectorAll('.bk-btage button')[i].focus(); }}, h('small', {}, String(i + 1)), h('b', {}, n === null ? '' : zahl(n))); })),
          h('p', {class: 'bk-tipp'}, leute(summe) + ' in diesem Monat' + (voll.length ? ', im Schnitt ' + zahl(Math.round(voll.reduce((s, t) => s + wert(t), 0) / voll.length)) + ' am Tag' : '') + '.' + (gezaehlt.length > 1 && wert(best) ? ' Stärkster Tag: ' + vonTag(best).toLocaleDateString('de-DE', {day: 'numeric', month: 'long'}) + ' mit ' + zahl(wert(best)) + (wert(best) === 1 ? ' Besucher.' : ' Besuchern.') : '')));
        zeigeTag();
      };
      zeichnen(); e.replaceChildren(h('div', {class: 'bk-bzahl'}, feldZ('heute', wert(heute)), feldZ('gestern', wert(tageZurueck(1))), feldZ('7 Tage', Array.from({length: 7}, (_, i) => wert(tageZurueck(i)) || 0).reduce((s, n) => s + n, 0)), feldZ('gesamt', a.gesamt)), info, k,
        h('p', {class: 'bk-tipp'}, 'Tippe auf einen Tag, um ihn auszuwählen. Gezählt wird seit ' + vonTag(erster).toLocaleDateString('de-DE', {day: 'numeric', month: 'long', year: 'numeric'}) + ', jeder Besucher einmal am Tag. Die Gesamtzahl enthält auch die Besucher der früheren Homepage.'), knopf('Neu laden', () => sonderZeigen('besucher'), 'bk-k leise'));
    }],
    gaestebuch: ['Gästebuch', async e => {
      const mail = await empfaenger('gaestebuch', 'E-Mail bei neuen Einträgen an'), l = h('div', {class: 'bk-liste'}), ZUSTAND = {pending: 'Wartet auf Freigabe', approved: 'Auf der Homepage zu sehen', rejected: 'Abgelehnt'}; let ab = 0;
      const holen = async () => {
        const a = await api.pflege('gaestebuch-pflege?offset=' + ab); if (!a.entries.length && ab) { ab = Math.max(0, ab - 100); return holen(); } if (!ab) neueGaeste = a.entries.filter(x => x.status === 'pending').length;
        const tun = (x, status, fertig) => async () => { try { await api.pflege('gaestebuch-pflege', {id: x.id, status}); hinweis(fertig); await holen(); neuLaden(); } catch (f) { hinweis(f.message); } };
        l.replaceChildren(...(a.entries.length ? a.entries.map(x => h('article', {class: 'bk-post' + (x.status === 'pending' ? ' neu' : '')}, h('b', {}, x.name), h('small', {}, [ZUSTAND[x.status], datum(x.date)].filter(Boolean).join(' · ')), h('p', {}, x.text), h('div', {}, x.status === 'pending' ? [knopf('Freigeben', tun(x, 'approved', 'Eintrag ist jetzt auf der Homepage.'), 'bk-k haupt'), knopf('Ablehnen', tun(x, 'rejected', 'Eintrag abgelehnt.'), 'bk-k leise')] : null, knopf('Löschen', () => doppelt('Eintrag von ' + x.name, 'Der Eintrag', tun(x, 'delete', 'Eintrag gelöscht.')), 'bk-k leise', 'weg')))) : [h('p', {class: 'bk-tipp'}, 'Noch keine Einträge.')]),
          ...(ab ? [knopf('Neuere Einträge', () => { ab -= 100; holen(); }, 'bk-k leise')] : []), ...(a.hasMore ? [knopf('Ältere Einträge', () => { ab += 100; holen(); }, 'bk-k leise')] : []));
      };
      await holen(); e.replaceChildren(h('p', {class: 'bk-tipp'}, 'Neue Einträge erscheinen erst, wenn du sie freigibst. Änderungen hier gelten sofort.'), l, mail);
    }],
    kontakt: ['Kontaktnachrichten', async e => {
      const mail = await empfaenger('kontakt', 'E-Mail bei neuen Nachrichten an'), l = h('div', {class: 'bk-liste'});
      const holen = async () => {
        const a = await api.pflege('kontakt-pflege');
        l.replaceChildren(...(a.entries.length ? a.entries.map(x => h('article', {class: 'bk-post'}, h('b', {}, x.name), h('small', {}, datum(x.date)), h('p', {}, x.text), h('small', {}, x.email), h('div', {}, h('a', {class: 'bk-k leise', href: 'mailto:' + x.email}, 'Antworten'), x.phone ? h('a', {class: 'bk-k leise', href: 'tel:' + x.phone.replace(/[^+\d]/g, '')}, x.phone) : null,
          knopf('Löschen', () => doppelt('Nachricht von ' + x.name, 'Die Nachricht', async () => { try { await api.pflege('kontakt-pflege', {id: x.id, status: 'delete'}); hinweis('Nachricht gelöscht.'); await holen(); } catch (f) { hinweis(f.message); } }), 'bk-k leise', 'weg')))) : [h('p', {class: 'bk-tipp'}, 'Noch keine Nachrichten.')]));
      };
      await holen(); e.replaceChildren(mail, h('h3', {}, 'Eingegangene Nachrichten'), l);
    }],
    kalender: ['Google-Kalender', async e => {
      let a = await api.pflege('kalender-pflege'); const i = h('input', {id: 'bk-kal', type: 'email', value: a.settings.calendarId, maxlength: 254, autocomplete: 'off'});
      const k = knopf('Kalender speichern', async () => { k.disabled = true; try { const settings = {...a.settings, calendarId: i.value.trim()}; a = {settings, version: (await api.pflege('kalender-pflege', {version: a.version, settings})).version}; hinweis('Kalender gespeichert.'); neuLaden(); } catch (f) { hinweis(f.message); } k.disabled = false; }, 'bk-k haupt');
      e.replaceChildren(h('p', {class: 'bk-tipp'}, 'Aus diesem Kalender kommen die Termine auf der Startseite und unter Termine.'), h('div', {class: 'bk-f'}, h('label', {for: 'bk-kal'}, 'Kalender-ID (meist die Google-Adresse)'), i, h('p', {class: 'bk-tipp'}, 'Der Kalender muss in Google für alle freigegeben sein. Beim Speichern wird das geprüft.')), k, a.settings.calendarId ? h('a', {class: 'bk-k leise', target: '_blank', rel: 'noopener', href: 'https://calendar.google.com/calendar/u/0/r'}, 'Termine in Google bearbeiten') : null);
    }]
  };
  const schalterAnsicht = () => [oben('Was sehen die Besucher?', () => { ansicht = 'seiten'; links(); }), h('p', {class: 'bk-quelle'}, online ? 'Besucher sehen gerade die neue Homepage.' : 'Besucher sehen gerade die bisherige Homepage.'),
    h('p', {class: 'bk-tipp'}, online ? 'Mit einem Klick ist die bisherige Homepage wieder da. Deine Änderungen im Baukasten bleiben gespeichert.' : 'Mit einem Klick zeigt ec-wegscheid.de die neue Homepage' + (live === null ? '' : ', so wie du sie zuletzt veröffentlicht hast') + '. Die bisherige wird dabei nicht gelöscht, du kannst jederzeit zurückschalten.'),
    live === null && offen() && !online ? h('p', {class: 'bk-tipp'}, 'Du hast noch ungespeicherte Änderungen. Bitte zuerst speichern.') : sicher(online ? 'Bisherige Homepage zurückholen' : 'Neue Homepage einschalten', 'Wirklich umschalten?', async () => { try { online = (await api.schalten(!online)).offen === true; hinweis(online ? 'Die neue Homepage ist jetzt online.' : 'Die bisherige Homepage ist wieder online.'); } catch (e) { hinweis(e.message); } links(); kopf(); }, 'auge')];

  // ---------- Kopfzeile ----------
  const kopfE = h('header', {class: 'bk-kopf'}), streifen = h('p', {class: 'bk-streifen'});
  const zeigeTeil = t => { wurzel.dataset.teil = t; kopf(); if (t === 'rechts') passt(); };
  function kopf() {
    const o = offen(), ruht = live === false && !o;
    streifen.textContent = api.streifen || (live === null ? (online ? 'Die neue Homepage ist online: Was du speicherst, sehen die Besucher sofort.' : 'Die neue Homepage ist noch nicht online: Gespeichertes sehen nur Administratoren.')
      : o ? 'Du hast Änderungen, die noch nicht gespeichert sind.' : ruht ? 'Gespeichert, aber noch nicht veröffentlicht. Besucher sehen noch den alten Stand.' : online ? 'Alles veröffentlicht. Die Besucher sehen genau diesen Stand.' : 'Alles veröffentlicht. Die neue Homepage ist aber noch nicht eingeschaltet.');
    streifen.classList.toggle('ist-online', !!online && (live === null || fertig()));
    api.geaendert?.(!fertig()); const umschalter = (name, werte, jetzt, tun) => h('div', {class: 'bk-um', role: 'group', 'aria-label': name}, werte.map(([w, t]) => h('button', {type: 'button', 'aria-pressed': String(w === jetzt), onclick: () => tun(w)}, t)));
    kopfE.replaceChildren(...[h('button', {type: 'button', class: 'bk-seitenwahl', 'aria-label': 'Seite wechseln, offen: ' + titelVon(seite), onclick: () => { ansicht = ansicht === 'seiten' ? 'bausteine' : 'seiten'; if (schmal()) zeigeTeil('links'); links(); }}, bildchen(IC.unterseiten), h('span', {}, titelVon(seite)), h('small', {}, 'Seite wechseln')),
      h('div', {class: 'bk-paar'}, icKnopf('Rückgängig', 'zurueck', () => springe(zurueck, vor), {disabled: !zurueck.length}), icKnopf('Wiederholen', 'vor', () => springe(vor, zurueck), {disabled: !vor.length})), h('span', {class: 'bk-luft'}),
      h('span', {class: 'bk-nurbreit'}, umschalter('Größe der Vorschau', [['pc', 'PC'], ['handy', 'Handy']], hoch ? 'handy' : 'pc', w => { hoch = w === 'handy'; passt(); kopf(); })),
      h('span', {class: 'bk-nurbreit'}, umschalter('Was ein Klick in der Vorschau tut', [['bearbeiten', 'Bearbeiten'], ['ausprobieren', 'Ausprobieren']], modus, w => { modus = w; wurzel.dataset.modus = w; schicke({bearbeiten: w === 'bearbeiten'}); kopf(); passt(); })),
      h('span', {class: 'bk-nurschmal'}, umschalter('Ansicht', [['links', 'Baukasten'], ['rechts', 'Vorschau']], wurzel.dataset.teil || 'links', zeigeTeil)),
      h('button', {type: 'button', class: 'bk-k bk-sp' + (live === null ? ' haupt' : ''), disabled: !o || laeuft > 0, onclick: speichern}, laeuft && live === null ? 'Moment …' : o ? 'Speichern' : 'Gespeichert'),
      live === null ? null : h('button', {type: 'button', class: 'bk-k haupt bk-sp bk-live', disabled: fertig() || laeuft > 0, onclick: veroeffentlichen}, laeuft ? 'Moment …' : fertig() ? 'Veröffentlicht' : 'Veröffentlichen')].filter(Boolean));
  }
  const uebernehmen = a => { stand = Object.assign({}, a.inhalt); if (stand.seiten) stand.seiten = Object.assign({}, stand.seiten); version = a.version; frueher = a.frueher || []; live = a.veroeffentlicht ?? null; gespeichert = alsText(); zurueck = []; vor = []; letzter = ['', 0]; wahl = ''; warteAuf = seite; schicke({inhalt: stand, gehe: seite, neu: true, wahl: ''}); links(); kopf(); };
  async function speichern() {
    if (!offen()) return true; if (laeuft) return false; laeuft++; kopf(); const text = alsText(); let gut = false;
    try { const a = await api.speichern(JSON.parse(text), version); version = a.version; frueher = a.frueher || frueher; live = a.veroeffentlicht ?? null; gespeichert = text; gut = true; if (live === false) hinweis('Gespeichert. Auf der Homepage noch nicht zu sehen.', 'Veröffentlichen', veroeffentlichen); else hinweis(live === null && online ? 'Gespeichert und auf der Homepage zu sehen.' : 'Gespeichert.'); } catch (e) { hinweis(e.message || 'Speichern hat nicht geklappt.'); } finally { laeuft--; kopf(); }
    return gut;
  }
  async function veroeffentlichen() {
    if (offen() && !await speichern()) return false; if (live !== false) return true; if (laeuft) return false; laeuft++; kopf(); let gut = false;
    try { const a = await api.veroeffentlichen(version); live = a.veroeffentlicht; frueher = a.frueher || frueher; gut = live === true; hinweis(api.veroeffentlichtText || (online ? 'Veröffentlicht. Die Besucher sehen jetzt den neuen Stand.' : 'Veröffentlicht. Sichtbar wird es, sobald die neue Homepage eingeschaltet ist.')); } catch (e) { hinweis(e.message || 'Veröffentlichen hat nicht geklappt.'); } finally { laeuft--; kopf(); if (ansicht === 'frueher') links(); }
    return gut;
  }
  // Frage beim Verlassen; true = der Baukasten darf geschlossen werden
  function verlassen() {
    if (fertig()) return Promise.resolve(true); if (wurzel.querySelector('dialog')) return Promise.resolve(false);
    const o = offen();
    return new Promise(gib => {
      const weg = w => { d.close(); d.remove(); gib(w); }, mach = tun => async () => { d.querySelectorAll('button').forEach(b => { b.disabled = true; }); weg(await tun()); };
      const d = h('dialog', {class: 'bk-frage', 'aria-labelledby': 'bk-frage-t'}, h('h2', {id: 'bk-frage-t'}, o ? 'Änderungen noch nicht gespeichert' : 'Noch nicht veröffentlicht'),
        h('p', {}, o ? (live === null ? 'Wenn du jetzt gehst, gehen deine letzten Änderungen verloren.' : 'Wenn du ohne Speichern gehst, gehen deine letzten Änderungen verloren. Besucher sehen sie erst nach dem Veröffentlichen.') : 'Deine Änderungen sind gespeichert, die Besucher sehen aber noch den alten Stand.'),
        h('div', {}, live === null ? null : knopf(o ? 'Speichern und veröffentlichen' : 'Jetzt veröffentlichen', mach(veroeffentlichen), 'bk-k haupt'), o ? knopf(live === null ? 'Speichern' : 'Nur speichern', mach(speichern), 'bk-k') : knopf('Später veröffentlichen', () => weg(true), 'bk-k'), o ? knopf('Nicht speichern', () => weg(true), 'bk-k leise') : null, knopf('Weiter bearbeiten', () => weg(false), 'bk-k leise')));
      d.addEventListener('cancel', e => { e.preventDefault(); weg(false); }); wurzel.append(d); d.showModal();
    });
  }
  addEventListener('keydown', e => { if (!(e.ctrlKey || e.metaKey)) return; const k = e.key.toLowerCase(); if (k === 's') { e.preventDefault(); speichern(); } const imFeld = /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName || ''); if (!imFeld && k === 'z') { e.preventDefault(); springe(...(e.shiftKey ? [vor, zurueck] : [zurueck, vor])); } if (!imFeld && k === 'y') { e.preventDefault(); springe(vor, zurueck); } });
  addEventListener('beforeunload', e => { if (!fertig() && !api.nurVorschau) e.preventDefault(); });

  wurzel.classList.add('bk'); wurzel.dataset.teil = 'links';
  wurzel.append(...[streifen, kopfE, h('div', {class: 'bk-mitte'}, panel, buehne), meldung].filter(Boolean)); links(); kopf();
  api.laden().then(a => { online = a.offen === true; stand = Object.assign({}, a.inhalt); if (stand.seiten) stand.seiten = Object.assign({}, stand.seiten); version = a.version; frueher = a.frueher || []; live = a.veroeffentlicht ?? null; gespeichert = alsText(); if (api.html) { rahmen.setAttribute('sandbox', 'allow-scripts allow-popups allow-popups-to-escape-sandbox allow-forms'); rahmen.srcdoc = api.html; } else rahmen.src = typeof api.adresse === 'function' ? api.adresse(a) : api.adresse; kopf(); passt(); if (api.pflege) api.pflege('gaestebuch-pflege?offset=0').then(a => { neueGaeste = a.entries.filter(x => x.status === 'pending').length; if (neueGaeste) hinweis(neueGaeste === 1 ? 'Ein neuer Gästebucheintrag wartet auf Freigabe.' : neueGaeste + ' neue Gästebucheinträge warten auf Freigabe.', 'Ansehen', () => sonderZeigen('gaestebuch')); }, () => {}); }).catch(e => { inhaltE.replaceChildren(h('p', {class: 'bk-tipp'}, e.message || 'Der Baukasten konnte nicht geladen werden.')); });
  return {speichern, veroeffentlichen, verlassen, offen};
};

(() => {
  const basis = 'https://www.ec-wegscheid.de', wurzel = document.getElementById('baukasten');
  let konto = null; try { konto = parent !== window ? parent.firebaseAuth : null; } catch {}
  if (!konto) { wurzel.innerHTML = '<p style="font:18px/1.5 Barlow,Arial,sans-serif;padding:40px">Bitte den Baukasten über die Vereinsverwaltung öffnen: Verwaltung › Homepage.</p>'; return; }
  const ruf = async (init, zusatz = '', pfad = 'bearbeiten') => {
    const token = await konto.currentUser?.getIdToken(); if (!token) throw new Error('Du bist in der Vereinsverwaltung nicht angemeldet.');
    let r; try { r = await fetch(basis + '/homepage-api/' + pfad + zusatz, {cache: 'no-store', signal: AbortSignal.timeout(60000), ...init, headers: {...(init.headers || {}), 'X-ECW-Token': token}}); } catch { throw new Error('Der Webserver der Homepage antwortet nicht. Bitte Internetverbindung prüfen. Beim ersten Mal: Wurden die Dateien der neuen Homepage schon hochgeladen?'); }
    const a = await r.json().catch(() => null); if (!r.ok || !a) throw new Error(a?.error || 'Der Webserver antwortet nicht richtig (HTTP ' + r.status + ').'); return a;
  };
  const post = daten => ruf({method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(daten)});
  const baukasten = ecwBaukasten(wurzel, {
    urspruenge: [basis, 'https://ec-wegscheid.de'], ursprung: basis,
    adresse: a => basis + '/homepage-test/neue-startseite?schau=' + encodeURIComponent(a.schau),
    laden: () => ruf({}), speichern: (inhalt, version) => post({inhalt, version}), frueher: (frueher, version) => post({frueher, version}), veroeffentlichen: version => post({veroeffentlichen: true, version}), verwerfen: version => post({verwerfen: true, version}), schalten: offen => post({offen}),
    foto: async b => (await ruf({method: 'POST', headers: {'Content-Type': b.type}, body: b}, '?foto=1')).url,
    bild: u => /^\/(galerie-bild|assets)\//.test(u) ? basis + '/homepage-api/vorschaubild?bild=' + encodeURIComponent(u.slice(1)) + '&b=640' : u.startsWith('/') ? basis + u : u,
    pflege: (pfad, daten) => ruf(daten ? {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(daten)} : {}, '', pfad),
    geaendert: ja => { try { ja ? parent.ecwMarkDirty?.() : parent.ecwClearDirty?.(); } catch {} }
  });
  window.ecwVerlassen = () => baukasten.verlassen(); // Frage beim Wechsel des Bereichs, siehe ecw-ungespeichert.js
})();
