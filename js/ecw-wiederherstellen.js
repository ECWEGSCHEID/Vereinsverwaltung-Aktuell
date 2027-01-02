/* EC Wegscheid – Daten aus der ZIP-Datensicherung zurückholen (V3.1.340, nur Administrator).
   Verwaltung › Datensicherung › „Aus einer Sicherung wiederherstellen“.
   Zeigt je Bereich, was in der Sicherung steht und was davon heute fehlt oder anders ist.
   Es wird nie etwas gelöscht. Vor dem Zurückschreiben wird der heutige Stand der betroffenen
   Einträge als Datei heruntergeladen, damit auch dieser Schritt rückgängig gemacht werden kann. */
(function () {
  'use strict';
  const PDF = 'Turnier-PDFs';
  const NAMEN = { users: 'Benutzer und Rechte', tournamentPlanner: 'Termine', tournamentInvitations: 'Turniereinladungen', ownTournamentInvitations: 'Eigene Turniere (Einladungen)',
    pressReports: 'Zeitungsberichte', news: 'Nachrichten', photos: 'Fotos Verein', sponsorPhotos: 'Sponsoren-Bilder', teams: 'Mannschaften', turniere: 'Turnierverwaltung: Turniere',
    vereine: 'Turnierverwaltung: Vereine', meldungen: 'Turnierverwaltung: Meldungen', einstellungen: 'Einstellungen Turnierverwaltung', ecw: 'Mitglieder', linkPreferences: 'Links',
    appSettings: 'Startseite und Einstellungen', soloPyramide: 'Solo-Pyramide', liveStartlisten: 'Live-Startlisten', turnierauswertung: 'Cups, Jahresmeisterschaft, Montags Solo',
    doppelKoTurniere: 'Doppel KO', wechselSpielsystem: 'Duo/Trio Wechselsystem', schussbewertung: 'Schussbewertung', turnierWirtschaftlichkeit: 'Turnierwirtschaftlichkeit',
    turnierWirtschaftlichkeitSicherungen: 'Turnierwirtschaftlichkeit: Sicherungen', finanzen: 'Finanzen', finanzpruefung: 'Kassenprüfung', versammlungen: 'Versammlungen',
    versammlungenChunks: 'Versammlungen: Inhalte', versammlungenMobile: 'Versammlungen mobil', meisterschaftsFotos: 'Meisterschaftsfotos', smartphoneFreigaben: 'Smartphone-Freigaben',
    smartphoneBetrieb: 'Smartphone: laufende Wettbewerbe', adminChecklists: 'To-do-Listen', spielerFotos: 'Spielerfotos', begruessung: 'Begrüßung', ergebnisdateien: 'Ergebnis-Dateien (PDF/Bilder)',
    statistik: 'Öffnungsstatistik Halle', werbung: 'Werbung: Status', werbung_medien: 'Werbung: Bilder und Videos', werbung_quellen: 'Werbung: Vorlagen', werbung_anzeigen: 'Werbung: Bahnen',
    appData: 'Vereinsheim-Anlässe', reservierungBuchungstage: 'Bahnreservierungen', reservierungZugaenge: 'Bahnreservierung: Buchungsrechte', reservierungMigration: 'Bahnreservierungen: Altbestand',
    smartphoneAnmeldung: 'Smartphone: Anmeldeverzeichnis', [PDF]: 'Turnierverwaltung: Original-PDFs' };
  window.ecwBereichName = b => NAMEN[b] || b;
  // Diese Bereiche gehören zusammen und werden gemeinsam zurückgeholt
  const MIT = { versammlungen: 'versammlungenChunks' };
  let pdfs = new Map(), sicherung = null, vergleich = null, laeuft = false;
  const el = id => document.getElementById(id);
  const esc = t => String(t ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const melde = t => { const s = el('ecwRueckStatus'); if (s) s.textContent = t; };
  const bereichVon = pfad => pfad.split('/')[0];

  // Werte aus der Sicherung wieder in Firebase-Werte umwandeln (Gegenstück zu backupEncode)
  function dekodieren(v) {
    const F = firebase.firestore;
    if (v === null || typeof v !== 'object') return v;
    if (Array.isArray(v)) return v.map(dekodieren);
    if (v.__ecwType === 'timestamp') return new F.Timestamp(v.seconds, v.nanoseconds);
    if (v.__ecwType === 'geopoint') return new F.GeoPoint(v.latitude, v.longitude);
    if (v.__ecwType === 'reference') return firestoreDb.doc(v.path);
    if (v.__ecwType === 'bytes') return F.Blob.fromBase64String(v.base64);
    return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, dekodieren(x)]));
  }
  const text = v => JSON.stringify(v, (k, x) => x && typeof x === 'object' && !Array.isArray(x)
    ? Object.fromEntries(Object.keys(x).sort().map(i => [i, x[i]])) : x);

  // Die eigene Sicherungs-ZIP ist unkomprimiert; die JSON-Datei daraus kann auch einzeln gewählt werden
  async function dateiLesen(datei) {
    if (!/\.zip$/i.test(datei.name)) return JSON.parse(await datei.text());
    const b = new Uint8Array(await datei.arrayBuffer()), d = new DataView(b.buffer);
    let ende = b.length - 22; while (ende >= 0 && d.getUint32(ende, true) !== 0x06054b50) ende--;
    if (ende < 0) throw Error('Keine gültige ZIP-Datei.');
    let p = d.getUint32(ende + 16, true), json = null;
    for (let i = d.getUint16(ende + 10, true); i > 0; i--) {
      const art = d.getUint16(p + 10, true), groesse = d.getUint32(p + 20, true), n = d.getUint16(p + 28, true), start = d.getUint32(p + 42, true);
      const name = new TextDecoder().decode(b.subarray(p + 46, p + 46 + n));
      const von = start + 30 + d.getUint16(start + 26, true) + d.getUint16(start + 28, true);
      if (art === 0 && name.startsWith(PDF + '/')) pdfs.set(name.slice(PDF.length + 1), b.subarray(von, von + groesse));
      if (/(^|\/)Firestore_Sicherung_.*\.json$/.test(name)) {
        let teil = new Blob([b.subarray(von, von + groesse)]);
        if (art === 8) teil = teil.stream().pipeThrough(new DecompressionStream('deflate-raw'));
        else if (art !== 0) throw Error('Diese ZIP-Art wird nicht unterstützt.');
        json = JSON.parse(await new Response(teil).text());
      }
      p += 46 + n + d.getUint16(p + 30, true) + d.getUint16(p + 32, true);
    }
    if (json) return json;
    throw Error('In der ZIP-Datei fehlt „Firestore_Sicherung_….json“.');
  }

  async function laden(datei) {
    sicherung = vergleich = null; pdfs = new Map(); el('ecwRueckListe').innerHTML = '';
    if (!datei) return;
    melde('Sicherung wird gelesen …');
    try {
      const x = await dateiLesen(datei);
      if (x?.format !== 'ecw-firestore-v1' || !Array.isArray(x.documents)) throw Error('Das ist keine App-Datensicherung der Vereinsverwaltung.');
      if (x.projectId !== firebaseConfig.projectId) throw Error('Diese Sicherung gehört zu einer anderen Datenbank.');
      sicherung = x; auswahl();
      melde('Sicherung vom ' + new Date(x.completedAt || x.startedAt).toLocaleString('de-DE', { dateStyle: 'short', timeStyle: 'short' }) + ' Uhr. Bereich auswählen und vergleichen. Dabei wird noch nichts geändert.');
    } catch (e) { melde('Nicht möglich: ' + e.message); }
  }
  const eintraege = b => b === PDF ? [...pdfs.keys()].map(p => ({ path: PDF + '/' + p, pdf: p, data: {} })) : sicherung.documents.filter(d => bereichVon(d.path) === b || MIT[b] && bereichVon(d.path) === MIT[b]);
  function auswahl() {
    const zahl = {}; for (const d of sicherung.documents) { const b = bereichVon(d.path); zahl[b] = (zahl[b] || 0) + 1; }
    if (pdfs.size) zahl[PDF] = pdfs.size;
    const versteckt = new Set(Object.values(MIT));
    const liste = Object.keys(zahl).filter(b => !versteckt.has(b)).map(b => [b, NAMEN[b] || b]).sort((a, b) => a[1].localeCompare(b[1], 'de'));
    el('ecwRueckListe').innerHTML = '<label>Bereich<select id="ecwRueckBereich" data-no-dirty>' + liste.map(([b, n]) => '<option value="' + esc(b) + '">' + esc(n) + ' (' + zahl[b] + ')</option>').join('')
      + '</select></label><button type="button" id="ecwRueckVergleich">Mit heutigem Stand vergleichen</button><div id="ecwRueckErgebnis"></div>';
    el('ecwRueckVergleich').onclick = vergleichen;
    el('ecwRueckBereich').onchange = () => { vergleich = null; el('ecwRueckErgebnis').innerHTML = ''; };
  }
  function titel(d) {
    const x = d.data || {}, t = x.name || x.title || x.titel || x.headline || x.email || x.vereinsname || '';
    return (typeof t === 'string' && t ? t + ' · ' : '') + d.path.split('/').slice(1).join('/');
  }
  // höchstens 20 gleichzeitig lesen bzw. schreiben
  async function jeStapel(liste, fn, was) {
    for (let i = 0; i < liste.length; i += 20) { await Promise.all(liste.slice(i, i + 20).map(fn)); melde(was + ' ' + Math.min(i + 20, liste.length) + ' von ' + liste.length + ' …'); }
  }
  async function vergleichen() {
    if (laeuft || !sicherung) return; laeuft = true;
    const b = el('ecwRueckBereich').value, r = { bereich: b, fehlt: [], anders: [], gleich: 0, fehler: 0, heute: new Map() };
    try {
      // Reservierungen usw. darf nur der Server lesen
      const vomServer = APP_BACKUP_SERVER.includes(b) ? new Map((await backupServerLesen(b)).map(d => [d.path, d.data])) : null;
      const speicher = b === PDF ? await backupStorage() : null;
      await jeStapel(eintraege(b), async d => {
        try {
          if (d.pdf) { try { await speicher.ref(d.pdf).getMetadata(); r.gleich++; } catch (e) { if (e.code !== 'storage/object-not-found') throw e; r.fehlt.push(d); } return; }
          if (vomServer) { const h = vomServer.get(d.path); if (!h) return r.fehlt.push(d); r.heute.set(d.path, h); if (text(h) === text(d.data)) r.gleich++; else r.anders.push(d); return; }
          const s = await firestoreDb.doc(d.path).get({ source: 'server' });
          if (!s.exists) return r.fehlt.push(d);
          const heute = backupEncode(s.data()); r.heute.set(d.path, heute);
          if (text(heute) === text(d.data)) r.gleich++; else r.anders.push(d);
        } catch (e) { r.fehler++; r.grund = e.code || e.message; }
      }, 'Vergleiche');
      vergleich = r; zeigen();
      melde('Vergleich fertig. Es wurde noch nichts geändert.');
    } catch (e) { melde('Vergleich nicht möglich: ' + e.message); } finally { laeuft = false; }
  }
  function zeigen() {
    const r = vergleich, zeile = (d, an, art) => '<label style="display:flex;gap:8px;align-items:center;margin:3px 0;font-weight:400"><input type="checkbox" style="width:20px;height:20px;flex:none" data-rueck="' + esc(d.path) + '"' + (an ? ' checked' : '') + '><span>' + esc(titel(d)) + ' <b>' + art + '</b></span></label>';
    const nur = r.fehlt.length + r.anders.length;
    el('ecwRueckErgebnis').innerHTML = '<p><b>' + esc(NAMEN[r.bereich] || r.bereich) + ':</b> ' + r.fehlt.length + ' fehlen heute, ' + r.anders.length + ' sind heute anders, ' + r.gleich + ' sind gleich.'
      + (r.fehler ? ' ' + r.fehler + ' konnten nicht gelesen werden (' + esc(r.grund) + ').' : '') + '</p>'
      + (nur ? '<p class="small">Fehlende Einträge sind schon angehakt. Bei geänderten ersetzt ein Haken den heutigen Stand durch den Stand der Sicherung.</p><div data-no-dirty style="max-height:320px;overflow:auto;border:1px solid #8888;border-radius:8px;padding:8px;margin:8px 0">'
        + r.fehlt.map(d => zeile(d, true, 'fehlt heute')).join('') + r.anders.map(d => zeile(d, false, 'heute anders')).join('') + '</div><button type="button" class="primary" id="ecwRueckStart">Angehakte Einträge zurückholen</button>' : '');
    if (nur) el('ecwRueckStart').onclick = zurueckholen;
  }
  // Über den Server zurückschreiben: viele Firebase-Regeln verlangen eine frische Serverzeit und würden alte Daten abweisen.
  // false = Server-Funktion nicht erreichbar, dann direkt schreiben (soweit die Regeln es erlauben).
  async function ueberServer(liste, fehler) {
    if (!liste.length) return true;
    const ruf = firebase.app().functions('europe-west3').httpsCallable('ecwSicherungDaten', { timeout: 120000 });
    const pakete = [[]]; let groesse = 0;
    for (const d of liste) {
      const n = JSON.stringify(d.data).length;
      if (pakete.at(-1).length && (groesse + n > 4e6 || pakete.at(-1).length >= 50)) { pakete.push([]); groesse = 0; }
      pakete.at(-1).push({ path: d.path, data: d.data }); groesse += n;
    }
    let fertig = 0;
    for (const p of pakete) {
      try {
        const x = (await ruf({ action: 'restore', documents: p })).data.ergebnisse;
        x.filter(e => !e.ok).forEach(e => fehler.push(e.path + ' (' + e.grund + ')'));
      } catch (e) {
        if (!fertig && /not-found|internal|unavailable/.test(e.code || '') && !APP_BACKUP_SERVER.includes(bereichVon(p[0].path))) return false;
        p.forEach(d => fehler.push(d.path + ' (' + (e.message || e.code) + ')'));
      }
      fertig += p.length; melde('Hole zurück ' + fertig + ' von ' + liste.length + ' …');
    }
    return true;
  }
  async function zurueckholen() {
    if (laeuft || !vergleich || appPermissions.admin !== true) return;
    const r = vergleich, wahl = new Set([...document.querySelectorAll('[data-rueck]:checked')].map(x => x.dataset.rueck));
    const liste = [...r.fehlt, ...r.anders].filter(d => wahl.has(d.path)), ersetzt = r.anders.filter(d => wahl.has(d.path));
    if (!liste.length) return melde('Bitte mindestens einen Eintrag anhaken.');
    if (!confirm((NAMEN[r.bereich] || r.bereich) + ': ' + liste.length + ' Einträge aus der Sicherung zurückholen?' + (ersetzt.length ? '\n\n' + ersetzt.length + ' davon ersetzen den heutigen Stand. Dieser wird vorher als Datei heruntergeladen.' : '') + '\n\nGelöscht wird nichts.')) return;
    laeuft = true; el('ecwRueckStart').disabled = true;
    try {
      if (ersetzt.length) backupDownload(new Blob([JSON.stringify({ format: 'ecw-firestore-v1', appVersion: APP_VERSION, projectId: firebaseConfig.projectId, startedAt: new Date().toISOString(), completedAt: new Date().toISOString(), documents: ersetzt.map(d => ({ path: d.path, data: r.heute.get(d.path) })) }, null, 2)], { type: 'application/json' }), 'Stand_vor_Wiederherstellung_' + r.bereich + '_' + backupDateLabel() + '.json');
      const fehler = [];
      // Inhalte (Blöcke) zuerst, das Hauptdokument zuletzt
      const zuletzt = d => bereichVon(d.path) === r.bereich && MIT[r.bereich];
      const speicher = r.bereich === PDF ? await backupStorage() : null;
      for (const teil of [liste.filter(d => !zuletzt(d)), liste.filter(zuletzt)]) if (speicher || !await ueberServer(teil, fehler)) await jeStapel(teil, async d => {
        try { if (speicher) await speicher.ref(d.pdf).put(new Blob([pdfs.get(d.pdf)], { type: 'application/pdf' }), { contentType: 'application/pdf' }); else await firestoreDb.doc(d.path).set(dekodieren(d.data)); } catch (e) { fehler.push(titel(d) + ' (' + (e.code === 'permission-denied' ? 'von den Firebase-Regeln nicht erlaubt' : e.code || e.message) + ')'); }
      }, 'Hole zurück');
      el('ecwRueckErgebnis').innerHTML = ''; vergleich = null;
      melde((liste.length - fehler.length) + ' Einträge zurückgeholt.' + (fehler.length ? ' Nicht möglich: ' + fehler.slice(0, 5).join(', ') + (fehler.length > 5 ? ' und ' + (fehler.length - 5) + ' weitere.' : '.') : ' Bitte die Vereinsverwaltung neu laden.'));
    } catch (e) { melde('Abgebrochen: ' + e.message); } finally { laeuft = false; }
  }

  function html() {
    return '<details class="card" id="ecwRueck" style="margin-top:12px"><summary>Aus einer Sicherung wiederherstellen</summary><p>Holt verlorene oder falsch geänderte Daten aus der ZIP-Sicherung zurück, zum Beispiel Mitglieder, Turniere, Ergebnisse oder Finanzen. Zuerst wird nur verglichen. Gelöscht wird dabei nie etwas.</p>'
      + '<label>Sicherung auswählen (ZIP)<input type="file" id="ecwRueckDatei" accept=".zip,.json"></label><p id="ecwRueckStatus" role="status"></p><div id="ecwRueckListe" data-no-dirty></div></details>';
  }
  document.addEventListener('change', e => { if (e.target.id === 'ecwRueckDatei') laden(e.target.files[0]); });
  window.ECWWiederherstellen = { html };
})();
