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
    const no = s.invoiceNo || ('SP-' + year + '-' + String(s.id).padStart(4, '0'));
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
    T(L, y, 'Bestätigung über Geldzuwendungen/Mitgliedsbeitrag', {bold: true, size: 13});
    page.drawLine({start: {x: L, y: y - 4}, end: {x: L + fb.widthOfTextAtSize('Bestätigung über Geldzuwendungen/Mitgliedsbeitrag', 13), y: y - 4}, thickness: 1.2, color: red});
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
    [['Betrag der Zuwendung – in Ziffern –', euro(amount)], ['– in Buchstaben –', words], ['Tag der Zuwendung', dateDE(s.donationDate || s.invoiceDate || today())]].forEach(([lab, val], i) => {
      const x = L + i * cw; box(x, y - bh, cw, bh);
      T(x + 6, y - 11, lab, {size: 7.5});
      let sz = 12.5; while (sz > 7 && fb.widthOfTextAtSize(clean(val), sz) > cw - 14) sz -= .5;
      T(x + (cw - fb.widthOfTextAtSize(clean(val), sz)) / 2, y - 32, val, {size: sz, bold: true});
    });
    y -= bh + 24;
    T(L, y, 'Es handelt sich um den Verzicht auf Erstattung von Aufwendungen', {size: 8.5});
    T(L + 350, y, 'Ja', {size: 8.5}); check(L + 364, y - 1, s.waiver === true);
    T(L + 395, y, 'Nein', {size: 8.5}); check(L + 417, y - 1, s.waiver !== true);
    y -= 26;
    // nur die zutreffende Voraussetzung
    const useExempt = !!(c.sponsorTaxOffice || c.sponsorTaxNumber) || !(c.sponsor60aOffice || c.sponsor60aTaxNumber);
    check(L, y - 1, true);
    if (useExempt) y = para(L + 14, y, 'Wir sind wegen Förderung ' + (c.sponsorPurpose ? '(' + c.sponsorPurpose + ') ' : '') + 'nach dem Freistellungsbescheid bzw. nach der Anlage zum Körperschaftsteuerbescheid des Finanzamtes ' + (c.sponsorTaxOffice || '..........') + ', StNr. ' + (c.sponsorTaxNumber || '..........') + (c.sponsorExemptionDate ? ', vom ' + dateDE(c.sponsorExemptionDate) : '') + (c.sponsorAssessmentYear ? ' für den letzten Veranlagungszeitraum ' + c.sponsorAssessmentYear : '') + ' nach § 5 Abs. 1 Nr. 9 des Körperschaftsteuergesetzes von der Körperschaftsteuer und nach § 3 Nr. 6 des Gewerbesteuergesetzes von der Gewerbesteuer befreit.', W - 14, {size: 8.5});
    else y = para(L + 14, y, 'Die Einhaltung der satzungsmäßigen Voraussetzungen nach den §§ 51, 59, 60 und 61 AO wurde vom Finanzamt ' + (c.sponsor60aOffice || '..........') + ', StNr. ' + (c.sponsor60aTaxNumber || '..........') + ' mit Bescheid vom ' + (c.sponsor60aDate ? dateDE(c.sponsor60aDate) : '..........') + ' nach § 60a AO gesondert festgestellt. Wir fördern nach unserer Satzung ' + (c.sponsorPurpose || '..........') + '.', W - 14, {size: 8.5});
    y -= 20;
    // Zweck
    const purpose = s.receiptPurpose || c.sponsorPurpose || '';
    const top = y, bh2 = 112;
    box(L, top - bh2, W, bh2);
    T(L + 8, y - 12, 'Es wird bestätigt, dass die Zuwendung nur zur Förderung (Angabe des begünstigten Zwecks / der begünstigten Zwecke)', {size: 7.5});
    let py = y - 34; for (const l of wrap(purpose, fb, 12.5, W - 60)) { T(L + (W - fb.widthOfTextAtSize(l, 12.5)) / 2, py, l, {size: 12.5, bold: true}); py -= 15; }
    T(L + 8, y - 62, 'verwendet wird.', {size: 7.5});
    T(L + 8, y - 80, 'Nur für steuerbegünstigte Einrichtungen, bei denen die Mitgliedsbeiträge steuerlich nicht abziehbar sind:', {size: 7.5, bold: true});
    check(L + 8, y - 93, true);
    para(L + 20, y - 92, 'Es wird bestätigt, dass es sich nicht um einen Mitgliedsbeitrag handelt, dessen Abzug nach § 10b Abs. 1 des Einkommensteuergesetzes ausgeschlossen ist.', W - 28, {size: 7.5});
    y = top - bh2 - 70;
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
    let root = await getFolder();
    if (root && (await root.queryPermission({mode: 'readwrite'})) !== 'granted' && (await root.requestPermission({mode: 'readwrite'})) !== 'granted') root = null;
    if (!root) root = await chooseFolder();
    let dir = root;
    for (const part of sub) dir = await dir.getDirectoryHandle(part, {create: true});
    const fh = await dir.getFileHandle(name, {create: true});
    const w = await fh.createWritable(); await w.write(new Blob([bytes], {type: 'application/pdf'})); await w.close();
    return root.name + '/' + sub.join('/') + '/' + name;
  }

  // ---------------- Vorschau-Dialog ----------------
  const fileSafe = t => clean(t).replace(/[^\wäöüÄÖÜß\-]+/g, '_').replace(/_+/g, '_').replace(/^_|_$/g, '').slice(0, 60) || 'Sponsor';
  function showDoc(title, bytes, fileName, sub) {
    document.getElementById('ecwDocModal')?.remove();
    const url = URL.createObjectURL(new Blob([bytes], {type: 'application/pdf'}));
    const m = document.createElement('div');
    m.id = 'ecwDocModal';
    m.style.cssText = 'position:fixed;inset:0;z-index:9999;background:#000b;display:flex;align-items:center;justify-content:center;padding:2vh 2vw';
    m.innerHTML = '<div style="background:#1d1a1c;color:#fff;border:1px solid #ffffff33;border-radius:12px;width:min(980px,96vw);height:94vh;display:flex;flex-direction:column;overflow:hidden">'
      + '<div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;padding:10px 12px;border-bottom:1px solid #ffffff22"><b style="flex:1;font-size:17px"></b>'
      + '<button class="btn primary" data-save>☁ In OneDrive ablegen</button><button class="btn" data-folder title="Anderen OneDrive-Ordner wählen">📁 Ordner</button>'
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
    m.querySelector('[data-folder]').onclick = async () => { try { const h = await chooseFolder(); st.textContent = 'Ablage-Ordner: ' + h.name; } catch (e) { if (e.name !== 'AbortError') st.textContent = e.message; } };
    m.querySelector('[data-save]').onclick = async () => {
      try { st.textContent = 'Wird gespeichert …'; const p = await saveToFolder(bytes, sub, fileName); st.textContent = '✓ Gespeichert: ' + p; }
      catch (e) { st.textContent = e.name === 'AbortError' ? 'Abgebrochen.' : (e.message || String(e)); }
    };
    getFolder().then(h => { if (h) st.textContent = 'Ablage-Ordner: ' + h.name + ' (Unterordner ' + sub.join(' / ') + ')'; else st.textContent = 'Beim ersten Ablegen den OneDrive-Ordner des Vereins auswählen.'; });
    document.body.appendChild(m);
  }

  async function openInvoice(id) {
    if (typeof ensureAdmin === 'function' && !ensureAdmin()) return;
    const s = (S.sponsors || []).find(x => +x.id === +id); if (!s) return;
    if (s.invoiceRegion === 'eu' && !s.vatId && !confirm('Für eine Rechnung ins Ausland fehlt die USt-IdNr. des Sponsors (unter „Sponsor bearbeiten“). Trotzdem erstellen?')) return;
    try {
      const r = await invoicePdf(s);
      showDoc('Rechnung', r.bytes, 'Rechnung_' + r.no + '_' + fileSafe(s.company) + '.pdf', ['Rechnungen', r.year]);
    } catch (e) { alert('Rechnung konnte nicht erstellt werden: ' + (e.message || e)); }
  }
  async function openReceipt(id) {
    if (typeof ensureAdmin === 'function' && !ensureAdmin()) return;
    const s = (S.sponsors || []).find(x => +x.id === +id); if (!s) return;
    if (typeof sponsorReceiptWarning === 'function' && !sponsorReceiptWarning(s)) return;
    const ok = await receiptAsk(s); if (!ok) return;
    try {
      const r = await receiptPdf(s);
      showDoc('Spendenbestätigung', r.bytes, 'Spendenbestaetigung_' + fileSafe(s.company) + '_' + (s.donationDate || s.invoiceDate || today()) + '.pdf', ['Spendenbestaetigungen', r.year]);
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
        + '<div class="field" style="margin-top:8px"><label>Begünstigter Zweck</label><input data-p list="ecwPurposeAsk"><datalist id="ecwPurposeAsk">' + opts.map(o => '<option value="' + String(o).replace(/"/g, '&quot;') + '">').join('') + '</datalist></div>'
        + '<div style="display:flex;gap:8px;justify-content:flex-end;margin-top:14px"><button class="btn" data-x>Abbrechen</button><button class="btn primary" data-ok>Spendenbestätigung erstellen</button></div></div>';
      m.querySelector('[data-d]').value = today();
      m.querySelector('[data-p]').value = s.receiptPurpose || '';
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
  window.ECWSponsorDokumente = {invoicePdf, receiptPdf, openInvoice, openReceipt, chooseFolder};
  window.printSponsorInvoice = openInvoice;
  window.printSponsorReceipt = openReceipt;
})();
