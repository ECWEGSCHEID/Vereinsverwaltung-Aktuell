/* EC Wegscheid – Sponsoren: Rechnung und Spendenbestätigung als PDF nach den Vereinsvorlagen
   (Rechnung: Kopfbild Halle + Logo, Positionen 1–7, Deutschland / Ausland mit Reverse Charge;
   Spendenbestätigung: amtliches Muster wie Vorlage „Fitline 2025“).
   Ablage: PDF öffnen/herunterladen oder direkt in den OneDrive-Ordner am Vereins-PC (Chrome/Edge). */
(function () {
  'use strict';
  const A4 = [595.28, 841.89];
  const MM = 72 / 25.4;
  let pdfLibPromise = null;

  function loadPdfLib() {
    if (window.PDFLib) return Promise.resolve(window.PDFLib);
    if (!pdfLibPromise) pdfLibPromise = new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = 'ecw-vs-pdf-lib.min.js';
      s.onload = () => window.PDFLib ? resolve(window.PDFLib) : reject(new Error('PDF-Bibliothek fehlt'));
      s.onerror = () => reject(new Error('PDF-Bibliothek konnte nicht geladen werden'));
      document.head.appendChild(s);
    });
    return pdfLibPromise;
  }
  async function fetchBytes(url) {
    const r = await fetch(url, {cache: 'force-cache'});
    if (!r.ok) throw new Error(url + ' nicht gefunden');
    return new Uint8Array(await r.arrayBuffer());
  }
  const euro = n => (Math.round((Number(n) || 0) * 100) / 100).toLocaleString('de-DE', {minimumFractionDigits: 2, maximumFractionDigits: 2}) + ' €';
  const money = v => { const n = Number(String(v ?? '').replace(',', '.')); return Number.isFinite(n) ? n : 0; };
  const dateDE = iso => { const m = String(iso || '').match(/^(\d{4})-(\d{2})-(\d{2})/); return m ? m[3] + '.' + m[2] + '.' + m[1] : String(iso || ''); };
  const today = () => new Date().toISOString().slice(0, 10);
  // Nur Zeichen, die die Standardschrift (WinAnsi) kennt
  const clean = t => String(t ?? '').replace(/[‘’]/g, "'").replace(/[“”„]/g, '"').replace(/[^\x09\x0a\x0d\x20-\x7e\xa0-\xff€–—…•§]/g, '');

  function settings() { return (window.S && S.settings) || {}; }
  function issuer() {
    const c = settings();
    return {
      name: c.invoiceIssuerName || 'Eis Club Wegscheid e.V.',
      short: 'EC Wegscheid',
      address: c.invoiceIssuerStreet || 'Bahnhofstraße 27',
      board: c.invoiceBoardLine ?? '1. Vorstand Hellauer Manfred, Kramerschlag 4, 94110 Wegscheid',
      zipCity: c.invoiceIssuerZipCity || '94110 Wegscheid',
      vatId: c.invoiceVatId || 'DE358517420',
      vatMode: c.invoiceVatMode || 'regel',          // regel = 19 % / klein = § 19 UStG
      bankName: c.invoiceBankName || 'Sparkasse Wegscheid',
      bic: c.invoiceBic || 'BYLADEM1PAS',
      iban: c.invoiceIban || 'DE96740500000000311548'
    };
  }

  function wrap(text, font, size, width) {
    const out = [];
    for (const para of clean(text).split(/\n/)) {
      let line = '';
      for (const w of para.split(/\s+/)) {
        const t = line ? line + ' ' + w : w;
        if (font.widthOfTextAtSize(t, size) > width && line) { out.push(line); line = w; } else line = t;
      }
      out.push(line);
    }
    return out;
  }

  // ---------------- Rechnung ----------------
  async function invoicePdf(s) {
    const {PDFDocument, StandardFonts, rgb} = await loadPdfLib();
    const doc = await PDFDocument.create();
    const page = doc.addPage(A4);
    const f = await doc.embedFont(StandardFonts.Helvetica), fb = await doc.embedFont(StandardFonts.HelveticaBold);
    const black = rgb(0, 0, 0), grey = rgb(.35, .35, .35);
    const T = (x, y, t, o = {}) => page.drawText(clean(t), {x, y, size: o.size || 11, font: o.bold ? fb : f, color: o.color || black});
    const R = (xr, y, t, o = {}) => { const fo = o.bold ? fb : f, sz = o.size || 11; page.drawText(clean(t), {x: xr - fo.widthOfTextAtSize(clean(t), sz), y, size: sz, font: fo, color: black}); };
    const iss = issuer();
    // Kopf: Halle + Logo
    try {
      const halle = await doc.embedJpg(await fetchBytes('bilder/rechnung-halle.jpg'));
      const w = 330, h = w * halle.height / halle.width;
      page.drawImage(halle, {x: 40, y: 842 - 28 - h, width: w, height: h});
      const logo = await doc.embedPng(await fetchBytes('bilder/rechnung-logo.png'));
      const lw = 105, lh = lw * logo.height / logo.width;
      page.drawImage(logo, {x: 595 - 50 - lw, y: 842 - 28 - h + (h - lh) / 2, width: lw, height: lh});
    } catch (e) { console.warn(e); }
    const d = s.invoiceDate || today(), year = d.slice(0, 4);
    const no = s.invoiceNo || invoiceNumber(s, d);
    const ausland = s.invoiceRegion === 'eu';
    const klein = !ausland && iss.vatMode === 'klein';
    // Absender / Datum
    let y = 680;
    T(60, y, 'Absender', {bold: true}); T(125, y, iss.short, {bold: true});
    R(540, y, 'Rechnungsdatum: ' + dateDE(d), {bold: true});
    T(125, y - 16, iss.address, {bold: true}); R(540, y - 16, 'Rechnungs-Nr.: ' + no);
    T(125, y - 32, iss.zipCity, {bold: true}); R(540, y - 32, 'USt-IdNr.: ' + iss.vatId);
    if (iss.board) T(125, y - 48, iss.board, {size: 9});
    // Titel
    y = 600;
    const title = 'Rechnung', tw = fb.widthOfTextAtSize(title, 18);
    T((595 - tw) / 2, y, title, {bold: true, size: 18});
    page.drawLine({start: {x: (595 - tw) / 2, y: y - 3}, end: {x: (595 + tw) / 2, y: y - 3}, thickness: 1.2, color: black});
    // Empfänger
    y = 550;
    T(60, y, 'An', {bold: true});
    const rec = [s.company, s.contact && s.contact !== s.company ? 'z. Hd. ' + s.contact : '', s.address, [s.zip, s.city].filter(Boolean).join(' '), ausland || (s.country && !/^deutschland$/i.test(s.country)) ? s.country : ''].filter(Boolean);
    rec.forEach((l, i) => T(125, y - i * 16, l, {bold: true}));
    if (ausland) T(125, y - rec.length * 16, 'USt-IdNr.: ' + (s.vatId || '______________'), {bold: true});
    // Positionen
    y = 440;
    T(60, y, 'Pos.', {bold: true, size: 12});
    R(540, y, ausland || klein ? 'Betrag' : 'Summe excl. MwSt', {size: 12});
    page.drawLine({start: {x: 60, y: y - 4}, end: {x: 540, y: y - 4}, thickness: .8, color: black});
    const gross0 = s.amountGross !== '' && s.amountGross != null ? money(s.amountGross) : 0;
    const vatRate = money(s.vatRate);
    // Deutschland mit MwSt.: eingetragener Bruttobetrag ist maßgeblich, Netto wird zurückgerechnet.
    // Ausland / Kleinunternehmer: keine MwSt. – Nettobetrag (sonst der eingetragene Betrag).
    let net;
    if (ausland || klein) net = money(s.amountNet) || gross0;
    else net = gross0 ? Math.round(gross0 / (1 + vatRate / 100) * 100) / 100 : money(s.amountNet);
    const grossDE = gross0 || Math.round(net * (1 + vatRate / 100) * 100) / 100;
    const lines = clean(s.invoiceText || 'Sponsoring EC Wegscheid').split(/\n/).map(x => x.trim()).filter(Boolean).slice(0, 7);
    for (let i = 0; i < 7; i++) {
      const yy = y - 30 - i * 20;
      T(60, yy, String(i + 1));
      if (lines[i]) T(90, yy, wrap(lines[i], f, 11, 330)[0]);
      if (i === 0) R(540, yy, euro(net));
    }
    // Summen
    y = y - 30 - 7 * 20 - 10;
    const sumRow = (label, val, bold) => { T(330, y, label, {bold}); R(540, y, val, {bold}); y -= 18; };
    if (ausland) {
      sumRow('Rechnungsbetrag (netto)', euro(net), true);
      page.drawLine({start: {x: 330, y: y + 13}, end: {x: 540, y: y + 13}, thickness: .6, color: black});
      y -= 6;
      for (const l of wrap('Steuerschuldnerschaft des Leistungsempfängers (Reverse Charge). Die Umsatzsteuer ist vom Leistungsempfänger zu entrichten. Nicht im Inland steuerbare Leistung.', f, 9.5, 480)) { T(60, y, l, {size: 9.5}); y -= 13; }
      T(60, y, 'USt-IdNr. Leistender: ' + iss.vatId + '   ·   USt-IdNr. Leistungsempfänger: ' + (s.vatId || '—'), {size: 9.5}); y -= 13;
    } else if (klein) {
      sumRow('Gesamtbetrag', euro(net), true);
      y -= 4; T(60, y, 'Gemäß § 19 UStG wird keine Umsatzsteuer berechnet (Kleinunternehmer).', {size: 9.5}); y -= 13;
    } else {
      const tax = Math.round((grossDE - net) * 100) / 100;
      sumRow('Rechnungsbetrag', euro(net), true);
      sumRow('+ MwSt. ' + String(vatRate).replace('.', ',') + ' %', euro(tax), true);
      page.drawLine({start: {x: 330, y: y + 13}, end: {x: 540, y: y + 13}, thickness: .6, color: black});
      sumRow('Gesamtbetrag', euro(grossDE), true);
      page.drawLine({start: {x: 330, y: y + 13.5}, end: {x: 540, y: y + 13.5}, thickness: .6, color: black});
      page.drawLine({start: {x: 330, y: y + 11.5}, end: {x: 540, y: y + 11.5}, thickness: .6, color: black});
    }
    // Leistungszeitraum
    T(60, Math.min(y - 8, 175), 'Leistungsdatum / -zeitraum: ' + (s.servicePeriod || year), {size: 9.5, color: grey});
    // Bankverbindung
    T(60, 130, 'Bankverbindung', {size: 11});
    page.drawLine({start: {x: 60, y: 128}, end: {x: 60 + f.widthOfTextAtSize('Bankverbindung', 11), y: 128}, thickness: .6, color: black});
    T(60, 112, iss.bankName); T(240, 112, 'BIC ' + iss.bic); T(360, 112, 'IBAN ' + iss.iban);
    T(60, 40, iss.name + ' · ' + iss.address + ' · ' + iss.zipCity + (iss.board ? ' · ' + iss.board : '') + ' · USt-IdNr. ' + iss.vatId, {size: 7.5, color: grey});
    return {bytes: await doc.save(), no, year};
  }

  // ---------------- Spendenbestätigung (amtliches Muster wie Vorlage) ----------------
  async function receiptPdf(s) {
    const {PDFDocument, StandardFonts, rgb} = await loadPdfLib();
    const doc = await PDFDocument.create();
    const page = doc.addPage(A4);
    const f = await doc.embedFont(StandardFonts.Helvetica), fb = await doc.embedFont(StandardFonts.HelveticaBold);
    const black = rgb(0, 0, 0);
    const c = settings(), iss = issuer();
    const T = (x, y, t, o = {}) => page.drawText(clean(t), {x, y, size: o.size || 9, font: o.bold ? fb : f, color: black});
    const box = (x, y, w, h) => page.drawRectangle({x, y, width: w, height: h, borderColor: black, borderWidth: .8});
    const check = (x, y, on) => { box(x, y, 7, 7); if (on) { page.drawLine({start: {x: x + 1, y: y + 1}, end: {x: x + 6, y: y + 6}, thickness: .8, color: black}); page.drawLine({start: {x: x + 1, y: y + 6}, end: {x: x + 6, y: y + 1}, thickness: .8, color: black}); } };
    const para = (x, y, text, w, o = {}) => { for (const l of wrap(text, o.bold ? fb : f, o.size || 8, w)) { T(x, y, l, o); y -= (o.size || 8) * 1.3; } return y; };
    const L = 45, W = 505, red = rgb(.65, .1, .15);
    let y = 795;
    // Aussteller
    T(L, y + 4, 'Aussteller (Bezeichnung und Anschrift der steuerbegünstigten Einrichtung)', {size: 7.5});
    box(L, y - 52, W, 50);
    [[c.sponsorLegalName || iss.name, true], [iss.address, false], [iss.zipCity, false]].forEach(([l, b], i) => T(L + 14, y - 16 - i * 14, l, {size: 11.5, bold: b}));
    y -= 82;
    const sach = s.donationType === 'sach';
    const head = sach ? 'Bestätigung über Sachzuwendungen' : 'Bestätigung über Geldzuwendungen/Mitgliedsbeitrag';
    T(L, y, head, {bold: true, size: 13});
    page.drawLine({start: {x: L, y: y - 4}, end: {x: L + fb.widthOfTextAtSize(head, 13), y: y - 4}, thickness: 1.2, color: red});
    y = para(L, y - 18, 'im Sinne des § 10b des Einkommensteuergesetzes an eine der in § 5 Abs. 1 Nr. 9 des Körperschaftsteuergesetzes bezeichneten Körperschaften, Personenvereinigungen oder Vermögensmassen', W, {size: 8});
    y -= 14;
    // Zuwendender
    T(L, y, 'Name und Anschrift des Zuwendenden:', {size: 7.5});
    box(L, y - 64, W, 60);
    [s.company, s.contact && s.contact !== s.company ? s.contact : '', s.address, [s.zip, s.city].filter(Boolean).join(' ')].filter(Boolean).slice(0, 4).forEach((l, i) => T(L + 14, y - 18 - i * 14, l, {size: 11.5, bold: i === 0}));
    y -= 84;
    // Betrag – drei gleich breite Felder
    const amount = money(s.amountGross) || money(s.amountNet);
    let words = ''; try { words = window.numberToGermanWords ? numberToGermanWords(amount) : ''; } catch (e) {}
    words = (words.charAt(0).toUpperCase() + words.slice(1)).replace(' Euro und 00 Cent', ' Euro');
    const cw = W / 3, bh = 44;
    [[(sach ? 'Wert' : 'Betrag') + ' der Zuwendung – in Ziffern –', euro(amount)], ['– in Buchstaben –', words], ['Tag der Zuwendung', dateDE(s.donationDate || s.invoiceDate || today())]].forEach(([lab, val], i) => {
      const x = L + i * cw; box(x, y - bh, cw, bh);
      T(x + 6, y - 11, lab, {size: 7.5});
      let sz = 12.5; while (sz > 7 && fb.widthOfTextAtSize(clean(val), sz) > cw - 14) sz -= .5;
      T(x + (cw - fb.widthOfTextAtSize(clean(val), sz)) / 2, y - 32, val, {size: sz, bold: true});
    });
    y -= bh + 24;
    if (sach) {
      T(L, y + 6, 'Genaue Bezeichnung der Sachzuwendung mit Alter, Zustand, Kaufpreis usw.', {size: 7.5});
      box(L, y - 40, W, 42);
      let dy = y - 12; for (const l of wrap(s.donationDescription || '', fb, 10.5, W - 24).slice(0, 3)) { T(L + 10, dy, l, {size: 10.5, bold: true}); dy -= 13; }
      y -= 58;
      const o = s.donationOrigin || 'privat';
      [['betrieb', 'Die Sachzuwendung stammt nach den Angaben des Zuwendenden aus dem Betriebsvermögen. Die Zuwendung wurde nach dem Wert der Entnahme (ggf. mit dem niedrigeren gemeinen Wert) und nach der Umsatzsteuer, die auf die Entnahme entfällt, bewertet.'],
       ['privat', 'Die Sachzuwendung stammt nach den Angaben des Zuwendenden aus dem Privatvermögen.'],
       ['unbekannt', 'Der Zuwendende hat trotz Aufforderung keine Angaben zur Herkunft der Sachzuwendung gemacht.']].forEach(([k, t]) => { check(L, y - 1, o === k); y = para(L + 14, y, t, W - 14, {size: 8}) - 4; });
      check(L, y - 1, s.valuationDocs !== false);
      y = para(L + 14, y, 'Geeignete Unterlagen, die zur Wertermittlung gedient haben, z. B. Rechnung, Gutachten, liegen vor.', W - 14, {size: 8}) - 14;
    } else {
      T(L, y, 'Es handelt sich um den Verzicht auf Erstattung von Aufwendungen', {size: 8.5});
      T(L + 350, y, 'Ja', {size: 8.5}); check(L + 364, y - 1, s.waiver === true);
      T(L + 395, y, 'Nein', {size: 8.5}); check(L + 417, y - 1, s.waiver !== true);
      y -= 26;
    }
    // nur die zutreffende Voraussetzung
    const useExempt = !!(c.sponsorTaxOffice || c.sponsorTaxNumber) || !(c.sponsor60aOffice || c.sponsor60aTaxNumber);
    check(L, y - 1, true);
    if (useExempt) y = para(L + 14, y, 'Wir sind wegen Förderung ' + (c.sponsorPurpose ? '(' + c.sponsorPurpose + ') ' : '') + 'nach dem Freistellungsbescheid bzw. nach der Anlage zum Körperschaftsteuerbescheid des Finanzamtes ' + (c.sponsorTaxOffice || '..........') + ', StNr. ' + (c.sponsorTaxNumber || '..........') + (c.sponsorExemptionDate ? ', vom ' + dateDE(c.sponsorExemptionDate) : '') + (c.sponsorAssessmentYear ? ' für den letzten Veranlagungszeitraum ' + c.sponsorAssessmentYear : '') + ' nach § 5 Abs. 1 Nr. 9 des Körperschaftsteuergesetzes von der Körperschaftsteuer und nach § 3 Nr. 6 des Gewerbesteuergesetzes von der Gewerbesteuer befreit.', W - 14, {size: 8.5});
    else y = para(L + 14, y, 'Die Einhaltung der satzungsmäßigen Voraussetzungen nach den §§ 51, 59, 60 und 61 AO wurde vom Finanzamt ' + (c.sponsor60aOffice || '..........') + ', StNr. ' + (c.sponsor60aTaxNumber || '..........') + ' mit Bescheid vom ' + (c.sponsor60aDate ? dateDE(c.sponsor60aDate) : '..........') + ' nach § 60a AO gesondert festgestellt. Wir fördern nach unserer Satzung ' + (c.sponsorPurpose || '..........') + '.', W - 14, {size: 8.5});
    y -= 20;
    // Zweck
    const purpose = s.receiptPurpose || c.sponsorPurpose || '';
    const top = y, bh2 = sach ? 74 : 112;
    box(L, top - bh2, W, bh2);
    T(L + 8, y - 12, 'Es wird bestätigt, dass die Zuwendung nur zur Förderung (Angabe des begünstigten Zwecks / der begünstigten Zwecke)', {size: 7.5});
    let py = y - 34; for (const l of wrap(purpose, fb, 12.5, W - 60)) { T(L + (W - fb.widthOfTextAtSize(l, 12.5)) / 2, py, l, {size: 12.5, bold: true}); py -= 15; }
    T(L + 8, y - 62, 'verwendet wird.', {size: 7.5});
    if (!sach) {
      T(L + 8, y - 80, 'Nur für steuerbegünstigte Einrichtungen, bei denen die Mitgliedsbeiträge steuerlich nicht abziehbar sind:', {size: 7.5, bold: true});
      check(L + 8, y - 93, true);
      para(L + 20, y - 92, 'Es wird bestätigt, dass es sich nicht um einen Mitgliedsbeitrag handelt, dessen Abzug nach § 10b Abs. 1 des Einkommensteuergesetzes ausgeschlossen ist.', W - 28, {size: 7.5});
    }
    y = top - bh2 - (sach ? 50 : 70);
    T(L + 14, y + 6, 'Wegscheid, am ' + dateDE(s.receiptDate || today()), {size: 11});
    page.drawLine({start: {x: L, y: y}, end: {x: L + W, y: y}, thickness: .6, color: black});
    T(L, y - 11, '(Ort, Datum und Unterschrift des Zuwendungsempfängers)', {size: 7.5});
    y -= 46;
    T(L, y, 'Hinweis:', {size: 7.5, bold: true});
    y = para(L, y - 11, 'Wer vorsätzlich oder grob fahrlässig eine unrichtige Zuwendungsbestätigung erstellt oder veranlasst, dass Zuwendungen nicht zu den in der Zuwendungsbestätigung angegebenen steuerbegünstigten Zwecken verwendet werden, haftet für die entgangene Steuer (§ 10b Abs. 4 EStG, § 9 Abs. 3 KStG, § 9 Nr. 5 GewStG).', W, {size: 7});
    y -= 5;
    para(L, y, 'Diese Bestätigung wird nicht als Nachweis für die steuerliche Berücksichtigung der Zuwendung anerkannt, wenn das Datum des Freistellungsbescheides länger als 5 Jahre bzw. das Datum der Feststellung der Einhaltung der satzungsmäßigen Voraussetzungen nach § 60a Abs. 1 AO länger als 3 Jahre seit Ausstellung des Bescheides zurückliegt (§ 63 Abs. 5 AO).', W, {size: 7});
    return {bytes: await doc.save(), year: (s.donationDate || s.invoiceDate || today()).slice(0, 4)};
  }

  // ---------------- OneDrive-Ordner (File System Access) ----------------
  const DB = 'ecw-dokumente', STORE = 'ordner', KEY = 'onedrive';
  function idb(mode, fn) {
    return new Promise((resolve, reject) => {
      const r = indexedDB.open(DB, 1);
      r.onupgradeneeded = () => r.result.createObjectStore(STORE);
      r.onerror = () => reject(r.error);
      r.onsuccess = () => { const tx = r.result.transaction(STORE, mode), st = tx.objectStore(STORE), q = fn(st); tx.oncomplete = () => resolve(q && q.result); tx.onerror = () => reject(tx.error); };
    });
  }
  const getFolder = () => idb('readonly', st => st.get(KEY)).catch(() => null);
  const setFolder = h => idb('readwrite', st => st.put(h, KEY));
  async function chooseFolder() {
    if (!window.showDirectoryPicker) throw new Error('Dieser Browser kann nicht direkt in einen Ordner speichern. Bitte Chrome oder Edge am Vereins-PC verwenden.');
    const h = await window.showDirectoryPicker({id: 'ecw-onedrive', mode: 'readwrite', startIn: 'documents'});
    await setFolder(h);
    return h;
  }
  async function saveToFolder(bytes, sub, name) {
    // V3.1.222: Whiteboard/Handy/Tablet ohne Ordnerzugriff → über den Hallen-Server (ECWDRUCKSERVER, rclone)
    if (!window.showDirectoryPicker && window.ecwOneDriveServer) {
      const r = await window.ecwOneDriveServer.speichern({name, ordner: sub.join('/'), blob: new Blob([bytes], {type: 'application/pdf'})});
      if (r.status === 'fehler') throw new Error(r.detail || 'Hallen-Server: Fehler');
      return r.status === 'gespeichert' ? (r.detail || 'EC Wegscheid/' + sub.join('/') + '/' + name) : 'EC Wegscheid/' + sub.join('/') + '/' + name + ' (wartet auf den Hallen-Server)';
    }
    let root = await getFolder();
    if (root && (await root.queryPermission({mode: 'readwrite'})) !== 'granted' && (await root.requestPermission({mode: 'readwrite'})) !== 'granted') root = null;
    if (!root) root = await chooseFolder();
    let dir = root;
    for (const part of sub) dir = await dir.getDirectoryHandle(part, {create: true});
    const fh = await dir.getFileHandle(name, {create: true});
    const w = await fh.createWritable(); await w.write(new Blob([bytes], {type: 'application/pdf'})); await w.close();
    return root.name + '/' + sub.join('/') + '/' + name;
  }

  // Auswahlliste der Zwecke (immer alle Einträge sichtbar; ein abweichender gespeicherter Wert bleibt erhalten)
  function purposeOptions(opts, cur) {
    const E = v => String(v ?? '').replace(/[&<>"]/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;'}[c]));
    const list = [...opts]; if (cur && !list.includes(cur)) list.unshift(cur);
    return '<option value="">– bitte wählen –</option>' + list.map(o => '<option value="' + E(o) + '"' + (o === cur ? ' selected' : '') + '>' + E(o) + '</option>').join('');
  }
  window.ecwPurposeOptions = purposeOptions;

  // ---------------- E-Mail-Versand (prüfen, dann senden; Lesebestätigung, Kopie an den Verein) ----------------
  function b64(bytes) { let s = ''; for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000)); return btoa(s); }
  function mailCallable() {
    const fb = (window.parent && window.parent.firebase) || window.firebase;
    if (!fb || !fb.app || !fb.app().functions) throw new Error('Server-Verbindung nicht verfügbar – bitte über die Vereinsverwaltung öffnen.');
    return fb.app().functions('europe-west3').httpsCallable('ecwMailVersand');
  }
  function mailText(title, who) {
    const c = settings(), name = who.contact || who.company || '';
    const gruss = name ? 'Guten Tag ' + name + ',' : 'Guten Tag,';
    const tpl = title === 'Rechnung' ? (c.mailTextInvoice || '{gruss}\n\nvielen Dank für Ihre Unterstützung des EC Wegscheid. Anbei erhalten Sie unsere Rechnung {nummer}.\n\nMit sportlichen Grüßen\nEC Wegscheid')
      : (c.mailTextReceipt || '{gruss}\n\nherzlichen Dank für Ihre Spende an den EC Wegscheid. Anbei erhalten Sie die Zuwendungsbestätigung für Ihre Unterlagen.\n\nMit sportlichen Grüßen\nEC Wegscheid');
    return tpl.replace('{gruss}', gruss).replace('{nummer}', who.docNo || '');
  }
  function mailDialog(title, bytes, fileName, who, status, sub) {
    const H2 = t => String(t ?? '').replace(/[&<>"]/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;'}[c]));
    const m = document.createElement('div');
    m.style.cssText = 'position:fixed;inset:0;z-index:10000;background:#000c;display:flex;align-items:center;justify-content:center';
    m.innerHTML = '<div style="background:#1d1a1c;color:#fff;border:1px solid #ffffff33;border-radius:12px;padding:18px;width:min(640px,95vw)"><h3 style="margin:0 0 10px">E-Mail prüfen und senden</h3>'
      + '<div class="field"><label>An</label><input data-to type="email" value="' + H2(who.email || '') + '"></div>'
      + '<div class="field"><label>Betreff</label><input data-sub value="' + H2((title === 'Rechnung' ? 'Rechnung ' + (who.docNo || '') : (title.includes('Sach') ? 'Bestätigung über Sachzuwendung' : 'Spendenbestätigung')) + ' – EC Wegscheid') + '"></div>'
      + '<div class="field"><label>Text</label><textarea data-txt rows="8"></textarea></div>'
      + '<p class="smallnote">Anhang: 📎 ' + H2(fileName) + '<br>Absender: info@ec-wegscheid.de</p>'
      + '<label class="smallnote" style="display:flex;gap:6px;align-items:center"><input type="checkbox" data-rr checked style="width:auto"> Lesebestätigung anfordern</label>'
      + '<label class="smallnote" style="display:flex;gap:6px;align-items:center"><input type="checkbox" data-cc checked style="width:auto"> Kopie an m.stadler@ec-wegscheid.de</label>'
      + (sub ? '<label class="smallnote" style="display:flex;gap:6px;align-items:center"><input type="checkbox" data-od checked style="width:auto"> Zusätzlich im OneDrive-Ordner ablegen (' + H2(sub.join(' / ')) + ')</label>' : '')
      + '<p data-st class="smallnote" style="min-height:18px"></p>'
      + '<div style="display:flex;gap:8px;justify-content:flex-end"><button class="btn" data-x>Abbrechen</button><button class="btn primary" data-send>✉ Jetzt senden</button></div></div>';
    m.querySelector('[data-txt]').value = mailText(title, who);
    const st = m.querySelector('[data-st]');
    m.querySelector('[data-x]').onclick = () => m.remove();
    m.querySelector('[data-send]').onclick = async () => {
      const to = m.querySelector('[data-to]').value.trim();
      if (!/^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i.test(to)) { st.textContent = 'Bitte eine gültige E-Mail-Adresse eingeben.'; return; }
      if (!confirm(title + ' jetzt an ' + to + ' senden?')) return;
      const btn = m.querySelector('[data-send]'); btn.disabled = true;
      let saved = '';
      if (m.querySelector('[data-od]')?.checked) {
        try { st.textContent = 'Wird im OneDrive-Ordner abgelegt …'; saved = ' · ☁ abgelegt: ' + await saveToFolder(bytes, sub, fileName); }
        catch (e) { saved = ' · OneDrive-Ablage fehlgeschlagen: ' + (e.name === 'AbortError' ? 'abgebrochen' : (e.message || e)); }
      }
      st.textContent = 'Wird gesendet …';
      try {
        await mailCallable()({to, subject: m.querySelector('[data-sub]').value.trim(), text: m.querySelector('[data-txt]').value, fileName, pdfBase64: b64(bytes), readReceipt: m.querySelector('[data-rr]').checked, copy: m.querySelector('[data-cc]').checked});
        m.remove();
        if (status) status.textContent = '✓ E-Mail an ' + to + ' gesendet' + (m.querySelector('[data-cc]').checked ? ' (Kopie an m.stadler@ec-wegscheid.de)' : '') + saved + '.';
        try { const s = (S.sponsors || []).find(x => +x.id === +who.id); if (s) { (s.mailLog = s.mailLog || []).push({date: new Date().toISOString(), to, doc: fileName}); save(); } } catch (e) {}
      } catch (e) { btn.disabled = false; const od = m.querySelector('[data-od]'); if (saved.includes('abgelegt') && od) od.checked = false; st.textContent = 'Nicht gesendet: ' + (e.message || e) + saved; }
    };
    document.body.appendChild(m);
  }

  // ---------------- Vorschau-Dialog ----------------
  const fileSafe = t => clean(t).replace(/[^\wäöüÄÖÜß\-]+/g, '_').replace(/_+/g, '_').replace(/^_|_$/g, '').slice(0, 60) || 'Sponsor';
  function showDoc(title, bytes, fileName, sub, who) {
    document.getElementById('ecwDocModal')?.remove();
    const url = URL.createObjectURL(new Blob([bytes], {type: 'application/pdf'}));
    const m = document.createElement('div');
    m.id = 'ecwDocModal';
    m.style.cssText = 'position:fixed;inset:0;z-index:9999;background:#000b;display:flex;align-items:center;justify-content:center;padding:2vh 2vw';
    m.innerHTML = '<div style="background:#1d1a1c;color:#fff;border:1px solid #ffffff33;border-radius:12px;width:min(980px,96vw);height:94vh;display:flex;flex-direction:column;overflow:hidden">'
      + '<div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;padding:10px 12px;border-bottom:1px solid #ffffff22"><b style="flex:1;font-size:17px"></b>'
      + '<button class="btn primary" data-save>☁ In OneDrive ablegen</button><button class="btn" data-folder title="Anderen OneDrive-Ordner wählen">📁 Ordner</button>'
      + (who ? '<button class="btn" data-mail' + (who.email ? '' : ' disabled title="Keine E-Mail-Adresse hinterlegt"') + '>✉ Senden</button>' : '')
      + '<a class="btn" data-dl>⬇ Herunterladen</a><button class="btn" data-print>🖨 Drucken</button><button class="btn" data-close>Schließen</button></div>'
      + '<p data-status style="margin:0;padding:6px 12px;font-size:13px;min-height:18px"></p>'
      + '<iframe style="flex:1;border:0;background:#525659" title="Vorschau"></iframe></div>';
    m.querySelector('b').textContent = title + ' · ' + fileName;
    const frame = m.querySelector('iframe'); frame.src = url;
    const a = m.querySelector('[data-dl]'); a.href = url; a.download = fileName;
    const st = m.querySelector('[data-status]');
    const close = () => { m.remove(); setTimeout(() => URL.revokeObjectURL(url), 2000); };
    m.querySelector('[data-close]').onclick = close;
    m.addEventListener('click', e => { if (e.target === m) close(); });
    m.querySelector('[data-print]').onclick = () => { try { frame.contentWindow.focus(); frame.contentWindow.print(); } catch (e) { window.open(url, '_blank'); } };
    if (!window.showDirectoryPicker) m.querySelector('[data-folder]').hidden = true;   // ohne Ordnerzugriff: Hallen-Server
    m.querySelector('[data-folder]').onclick = async () => { try { const h = await chooseFolder(); st.textContent = 'Ablage-Ordner: ' + h.name; } catch (e) { if (e.name !== 'AbortError') st.textContent = e.message; } };
    m.querySelector('[data-save]').onclick = async () => {
      try { st.textContent = 'Wird gespeichert …'; const p = await saveToFolder(bytes, sub, fileName); st.textContent = '✓ Gespeichert: ' + p; }
      catch (e) { st.textContent = e.name === 'AbortError' ? 'Abgebrochen.' : (e.message || String(e)); }
    };
    m.querySelector('[data-mail]')?.addEventListener('click', () => mailDialog(title, bytes, fileName, who, st, sub));
    if (!window.showDirectoryPicker) st.textContent = window.ecwOneDriveServer ? 'Ablage in OneDrive über den Hallen-Server: ECWegscheid / ' + sub.join(' / ') : 'Ablage in OneDrive nur am Vereins-PC (Chrome/Edge).';
    else getFolder().then(h => { if (h) st.textContent = 'Ablage-Ordner: ' + h.name + ' (Unterordner ' + sub.join(' / ') + ')'; else st.textContent = 'Beim ersten Ablegen den OneDrive-Ordner des Vereins auswählen.'; });
    document.body.appendChild(m);
  }

  // Rechnungsnummer: Jahr + Monat + im Monat fortlaufende Nummer (jeden Monat ab 01), z. B. 20261201, 20261202, 20270101
  const numOk = (no, year) => new RegExp('^' + year + '\\d{4,}$').test(String(no || ''));
  function invoiceNumber(s, d) {
    const year = d.slice(0, 4), ym = year + d.slice(5, 7);
    if (numOk(s.invoiceNo, year)) return s.invoiceNo;
    let max = 0;
    for (const x of (S.sponsors || [])) {
      const m = String(x.invoiceNo || '').match(/^(\d{6})(\d{2,})$/);
      if (m && m[1] === ym) max = Math.max(max, +m[2]);
    }
    const seq = S.settings.invoiceSeq || {};
    if (seq.month === ym) max = Math.max(max, +seq.n || 0);
    const n = max + 1;
    S.settings.invoiceSeq = {month: ym, n};
    s.invoiceNo = ym + String(n).padStart(2, '0');
    try { save(); } catch (e) {}
    return s.invoiceNo;
  }
  async function openInvoice(id) {
    if (typeof ensureAdmin === 'function' && !ensureAdmin()) return;
    const s = (S.sponsors || []).find(x => +x.id === +id); if (!s) return;
    if (s.invoiceRegion === 'eu' && !s.vatId && !confirm('Für eine Rechnung ins Ausland fehlt die USt-IdNr. des Sponsors (unter „Sponsor bearbeiten“). Trotzdem erstellen?')) return;
    try {
      const d = s.invoiceDate || today();
      if (!numOk(s.invoiceNo, d.slice(0, 4))) {
        const keep = s.invoiceNo && !/^SP-/.test(s.invoiceNo) && !confirm('Die eingetragene Rechnungsnummer „' + s.invoiceNo + '“ passt nicht zum Schema Jahr + Monat + Nummer. Neue Nummer vergeben?');
        if (!keep) { s.invoiceNo = ''; invoiceNumber(s, d); }
      }
      const r = await invoicePdf(s);
      showDoc('Rechnung', r.bytes, 'Rechnung_' + r.no + '_' + fileSafe(s.company) + '.pdf', ['Rechnungen', r.year], {...s, docNo: r.no});
    } catch (e) { alert('Rechnung konnte nicht erstellt werden: ' + (e.message || e)); }
  }
  async function openReceipt(id) {
    if (typeof ensureAdmin === 'function' && !ensureAdmin()) return;
    const s = (S.sponsors || []).find(x => +x.id === +id); if (!s) return;
    if (typeof sponsorReceiptWarning === 'function' && !sponsorReceiptWarning(s)) return;
    const ok = await receiptAsk(s); if (!ok) return;
    try {
      const r = await receiptPdf(s);
      showDoc('Spendenbestätigung', r.bytes, 'Spendenbestaetigung_' + fileSafe(s.company) + '_' + (s.donationDate || s.invoiceDate || today()) + '.pdf', ['Spendenbestaetigungen', r.year], s);
    } catch (e) { alert('Spendenbestätigung konnte nicht erstellt werden: ' + (e.message || e)); }
  }
  // Abfrage vor der Spendenbestätigung: Tag der Zuwendung (heute voreingestellt) und begünstigter Zweck
  function receiptAsk(s) {
    return new Promise(resolve => {
      const opts = typeof sponsorPurposeOptions === 'function' ? sponsorPurposeOptions() : [];
      const m = document.createElement('div');
      m.style.cssText = 'position:fixed;inset:0;z-index:9999;background:#000b;display:flex;align-items:center;justify-content:center';
      m.innerHTML = '<div style="background:#1d1a1c;color:#fff;border:1px solid #ffffff33;border-radius:12px;padding:18px;width:min(520px,94vw)"><h3 style="margin:0 0 12px">Spendenbestätigung – ' + String(s.company || '').replace(/</g, '&lt;') + '</h3>'
        + '<div class="field"><label>Tag der Zuwendung</label><input type="date" data-d></div>'
        + '<div class="field" style="margin-top:8px"><label>Begünstigter Zweck</label><select data-p>' + purposeOptions(opts, s.receiptPurpose) + '</select></div>'
        + '<div style="display:flex;gap:8px;justify-content:flex-end;margin-top:14px"><button class="btn" data-x>Abbrechen</button><button class="btn primary" data-ok>Spendenbestätigung erstellen</button></div></div>';
      m.querySelector('[data-d]').value = today();
            const done = v => { m.remove(); resolve(v); };
      m.querySelector('[data-x]').onclick = () => done(false);
      m.querySelector('[data-ok]').onclick = () => {
        const d = m.querySelector('[data-d]').value, p = m.querySelector('[data-p]').value.trim();
        if (!d) { alert('Bitte den Tag der Zuwendung wählen.'); return; }
        if (!p) { alert('Bitte den begünstigten Zweck auswählen oder eintragen.'); return; }
        s.donationDate = d; s.receiptPurpose = p; s.receiptDate = today();
        try { if (typeof save === 'function') save(); } catch (e) {}
        done(true);
      };
      document.body.appendChild(m);
    });
  }
  // ---------------- Gönner: eigene Liste, Spenden einzeln (Geld- oder Sachspende) ----------------
  const H = t => String(t ?? '').replace(/[&<>"]/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;'}[c]));
  const donationsOf = g => (Array.isArray(g.donations) ? g.donations : (g.donations = []));
  window.goennerNew = function () {
    if (typeof ensureAdmin === 'function' && !ensureAdmin()) return;
    const id = Math.max(0, ...(S.sponsors || []).map(x => +x.id || 0)) + 1;
    S.sponsors.push({id, kind: 'goenner', company: '', contact: '', address: '', zip: '', city: '', country: 'Deutschland', phone: '', email: '', notes: '', active: true, donations: []});
    save(); goennerEdit(id);
  };
  window.goennerRenderRows = function (body, list) {
    const y = String(new Date().getFullYear());
    const head = document.getElementById('sponsorHead');
    if (head) head.innerHTML = '<tr><th>Gönner</th><th>Kontakt</th><th>E-Mail</th><th>Spenden</th><th>Summe ' + y + '</th><th>Aktionen</th></tr>';
    body.innerHTML = list.map(g => {
      const d = donationsOf(g).slice().sort((a, b) => String(b.date).localeCompare(String(a.date)));
      const sum = d.filter(x => String(x.date).startsWith(y)).reduce((n, x) => n + money(x.value), 0);
      return '<tr><td><b>' + H(g.company || '–') + '</b>' + (g.active === false ? '<br><span class="muted">inaktiv</span>' : '') + '<br><span class="smallnote">' + H([g.address, [g.zip, g.city].filter(Boolean).join(' ')].filter(Boolean).join(', ')) + '</span></td>'
        + '<td>' + H(g.contact || '–') + '<br>' + H(g.phone || '') + '</td><td>' + H(g.email || '–') + '</td>'
        + '<td>' + (d.slice(0, 3).map(x => '<div class="smallnote">' + H(dateDE(x.date)) + ' · ' + (x.type === 'sach' ? 'Sachspende' : 'Geldspende') + (x.description ? ': ' + H(x.description) : '') + ' · <b>' + euro(x.value) + '</b></div>').join('') || '–') + (d.length > 3 ? '<div class="smallnote">… und ' + (d.length - 3) + ' weitere</div>' : '') + '</td>'
        + '<td><b>' + euro(sum) + '</b></td>'
        + '<td><div style="display:flex;gap:5px;flex-wrap:wrap"><button class="btn" onclick="goennerEdit(' + g.id + ')">Bearbeiten / Spenden</button><button class="btn danger" onclick="sponsorDelete(' + g.id + ')">Löschen</button></div></td></tr>';
    }).join('') || '<tr><td colspan="6">Noch keine Gönner angelegt.</td></tr>';
  };
  function donationRow(x, i) {
    const opts = typeof sponsorPurposeOptions === 'function' ? sponsorPurposeOptions() : [];
    return '<div class="gn-don" data-i="' + i + '">'
      + '<div class="field"><label>Datum</label><input type="date" data-k="date" value="' + H(x.date || today()) + '"></div>'
      + '<div class="field"><label>Art</label><select data-k="type"><option value="geld"' + (x.type !== 'sach' ? ' selected' : '') + '>Geldspende</option><option value="sach"' + (x.type === 'sach' ? ' selected' : '') + '>Sachspende</option></select></div>'
      + '<div class="field"><label>Beschreibung (bei Sachspende: genaue Bezeichnung, Zustand)</label><input data-k="description" value="' + H(x.description || '') + '"></div>'
      + '<div class="field"><label>Wert (€)</label><input type="number" min="0" step="0.01" data-k="value" value="' + H(x.value ?? '') + '"></div>'
      + '<div class="field"><label>Zweck</label><select data-k="purpose">' + purposeOptions(opts, x.purpose) + '</select></div>'
      + '<button class="btn danger" title="Spende entfernen" onclick="goennerDonationRemove(' + i + ')">✕</button>'
      + '<div style="grid-column:1/-1;display:flex;gap:10px;align-items:center;flex-wrap:wrap;margin:-2px 0 6px"><label class="smallnote" style="display:' + (x.type === 'sach' ? 'flex' : 'none') + ';gap:5px;align-items:center" data-sach>Herkunft <select data-k="origin"><option value="privat"' + ((x.origin || 'privat') === 'privat' ? ' selected' : '') + '>Privatvermögen</option><option value="betrieb"' + (x.origin === 'betrieb' ? ' selected' : '') + '>Betriebsvermögen</option><option value="unbekannt"' + (x.origin === 'unbekannt' ? ' selected' : '') + '>keine Angabe</option></select></label>'
      + '<button class="btn" onclick="goennerReceipt(' + i + ')">📄 Spendenbestätigung</button></div>'
      + '</div>';
  }
  function readModal(g) {
    const m = document.getElementById('goennerModal'); if (!m) return;
    ['company', 'contact', 'address', 'zip', 'city', 'country', 'phone', 'email', 'notes'].forEach(k => { const el = m.querySelector('[data-f="' + k + '"]'); if (el) g[k] = el.value.trim(); });
    g.active = m.querySelector('[data-f="active"]').value === '1';
    g.donations = [...m.querySelectorAll('.gn-don')].map((row, i) => {
      const old = donationsOf(g)[+row.dataset.i] || {};
      const v = k => row.querySelector('[data-k="' + k + '"]')?.value ?? '';
      return {id: old.id || (Date.now().toString(36) + i), date: v('date'), type: v('type'), description: v('description').trim(), value: v('value'), purpose: v('purpose').trim(), origin: v('origin') || 'privat'};
    });
  }
  window.goennerEdit = function (id) {
    if (typeof ensureAdmin === 'function' && !ensureAdmin()) return;
    const g = S.sponsors.find(x => +x.id === +id); if (!g) return;
    window.goennerEditId = +id;
    document.getElementById('goennerModal')?.remove();
    const f = (k, label, type) => '<div class="field"><label>' + label + '</label><input data-f="' + k + '"' + (type ? ' type="' + type + '"' : '') + ' value="' + H(g[k] || (k === 'country' ? 'Deutschland' : '')) + '"></div>';
    const m = document.createElement('div');
    m.className = 'modal'; m.id = 'goennerModal'; m.style.display = 'flex';
    m.innerHTML = '<div class="modalbox" style="max-width:1100px;width:min(1100px,96vw);max-height:92vh;overflow:auto"><div class="modalhead"><h2>Gönner bearbeiten</h2><button class="btn" onclick="goennerClose()">Schließen</button></div>'
      + '<div class="formgrid">' + f('company', 'Name / Firma') + f('contact', 'Ansprechpartner') + f('address', 'Straße / Hausnummer') + f('zip', 'PLZ') + f('city', 'Ort') + f('country', 'Land') + f('phone', 'Telefon') + f('email', 'E-Mail', 'email')
      + '<div class="field"><label>Status</label><select data-f="active"><option value="1"' + (g.active !== false ? ' selected' : '') + '>Aktiv</option><option value="0"' + (g.active === false ? ' selected' : '') + '>Inaktiv</option></select></div></div>'
      + '<h3 style="margin-top:16px">Spenden</h3><div id="gnDonations">' + donationsOf(g).map(donationRow).join('') + '</div>'
      + '<button class="btn" onclick="goennerDonationAdd()">+ Spende hinzufügen</button>'
      + '<div class="field" style="margin-top:12px"><label>Notizen</label><textarea data-f="notes" rows="3">' + H(g.notes || '') + '</textarea></div>'
      + '<div style="display:flex;gap:8px;justify-content:flex-end;margin-top:12px"><button class="btn" onclick="goennerClose()">Abbrechen</button><button class="btn primary" onclick="goennerSave()">Speichern</button></div></div>';
    m.addEventListener('change', e => { if (e.target.matches('[data-k="type"]')) e.target.closest('.gn-don').querySelector('[data-sach]').style.display = e.target.value === 'sach' ? 'flex' : 'none'; });
    document.body.appendChild(m);
  };
  const cur = () => S.sponsors.find(x => +x.id === +window.goennerEditId);
  window.goennerDonationAdd = function () { const g = cur(); if (!g) return; readModal(g); g.donations.push({date: today(), type: 'geld', value: '', description: '', purpose: ''}); goennerEdit(g.id); };
  window.goennerDonationRemove = function (i) { const g = cur(); if (!g) return; readModal(g); if (!confirm('Diese Spende entfernen?')) return; g.donations.splice(i, 1); goennerEdit(g.id); };
  window.goennerSave = function () { const g = cur(); if (!g) return; readModal(g); if (!g.company) { alert('Bitte einen Namen eintragen.'); return; } save(); goennerClose(); renderSponsors(); };
  window.goennerClose = function () { document.getElementById('goennerModal')?.remove(); window.goennerEditId = null; renderSponsors(); };
  window.goennerReceipt = async function (i) {
    const g = cur(); if (!g) return; readModal(g); save();
    const d = g.donations[i]; if (!d) return;
    if (!money(d.value)) { alert('Bitte den Wert der Spende eintragen.'); return; }
    if (!d.purpose) { alert('Bitte den Zweck auswählen oder eintragen.'); return; }
    if (d.type === 'sach' && !d.description) { alert('Bitte die Sachspende genau beschreiben.'); return; }
    const s = {...g, amountGross: d.value, amountNet: '', donationDate: d.date || today(), receiptPurpose: d.purpose, receiptDate: today(), donationType: d.type, donationDescription: d.description, donationOrigin: d.origin, valuationDocs: true};
    try {
      const r = await receiptPdf(s);
      showDoc(d.type === 'sach' ? 'Bestätigung Sachzuwendung' : 'Spendenbestätigung', r.bytes, 'Spendenbestaetigung_' + fileSafe(g.company) + '_' + (d.date || today()) + '.pdf', ['Spendenbestaetigungen', r.year], g);
    } catch (e) { alert('Spendenbestätigung konnte nicht erstellt werden: ' + (e.message || e)); }
  };
  window.ECWSponsorDokumente = {invoicePdf, receiptPdf, openInvoice, openReceipt, chooseFolder};
  window.printSponsorInvoice = openInvoice;
  window.printSponsorReceipt = openReceipt;
})();
