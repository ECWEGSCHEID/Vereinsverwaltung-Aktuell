/* EC Wegscheid – Erinnerung an die ZIP-Datensicherung.
   Die Cloud-Sicherung (Google Cloud, wöchentlich) läuft automatisch. Zusätzlich soll von Zeit zu Zeit
   eine ZIP-Sicherung außerhalb von Google (Vereins-OneDrive) abgelegt werden.
   Meldet sich ein Administrator an und ist die letzte ZIP-Sicherung älter als 30 Tage (oder gibt es
   noch keine), erscheint unten ein Hinweis mit „Jetzt sichern“ und „In 7 Tagen erinnern“.
   Zeitpunkt der letzten ZIP-Sicherung: appSettings/datensicherung.letzteZip (schreibt exportAppBackup). */
(function () {
  'use strict';
  const TAGE_BIS_ERINNERUNG = 30;
  const SPAETER_TAGE = 7;
  const SPAETER_KEY = 'ecw-sicherung-erinnerung-spaeter';
  const TAG = 86400000;
  let geprueft = false, box = null;

  const admin = () => typeof appPermissions !== 'undefined' && appPermissions.admin === true
    && typeof firebaseAuthUser !== 'undefined' && !!firebaseAuthUser
    && !(typeof isWhiteboardUser === 'function' && isWhiteboardUser());
  const db = () => (typeof firestoreDb !== 'undefined' ? firestoreDb : null);

  function spaeterAktiv() {
    try { return Date.now() < Number(localStorage.getItem(SPAETER_KEY) || 0); } catch (e) { return false; }
  }

  function schliessen() { if (box) { box.remove(); box = null; } }

  function dauerText(sek) {
    sek = Math.round(Number(sek) || 0);
    if (!sek) return 'Dauer: etwa 1–2 Minuten.';
    if (sek < 60) return 'Dauer: etwa ' + Math.max(10, Math.ceil(sek / 10) * 10) + ' Sekunden.';
    const min = Math.ceil(sek / 60);
    return 'Dauer: etwa ' + min + ' Minute' + (min === 1 ? '' : 'n') + '.';
  }

  function zeigen(tage, dauerSek) {
    schliessen();
    box = document.createElement('div');
    box.setAttribute('role', 'status');
    box.style.cssText = 'position:fixed;left:50%;bottom:18px;transform:translateX(-50%);z-index:9999;max-width:min(560px,94vw);'
      + 'background:#1d1f24;color:#fff;border:2px solid #a51d29;border-radius:12px;padding:14px 16px;'
      + 'box-shadow:0 10px 30px rgba(0,0,0,.45);font:15px/1.4 system-ui,sans-serif';
    const text = document.createElement('div');
    text.textContent = tage === null
      ? 'Es gibt noch keine ZIP-Datensicherung (zusätzlich zur automatischen Cloud-Sicherung). '
      : 'Die letzte ZIP-Datensicherung ist ' + tage + ' Tage her. ';
    text.textContent += 'Gespeichert wird im gewählten Sicherungsordner, die 2 neuesten bleiben erhalten. ' + dauerText(dauerSek);
    const reihe = document.createElement('div');
    reihe.style.cssText = 'display:flex;gap:8px;flex-wrap:wrap;margin-top:10px';
    const knopf = (label, rot, fn) => {
      const b = document.createElement('button');
      b.type = 'button'; b.textContent = label;
      b.style.cssText = 'border:0;border-radius:8px;padding:8px 14px;font-weight:700;cursor:pointer;'
        + (rot ? 'background:#a51d29;color:#fff' : 'background:#3a3d44;color:#fff');
      b.onclick = fn; reihe.append(b); return b;
    };
    knopf('Jetzt sichern', true, () => {
      schliessen();
      try {
        if (typeof showView === 'function') showView('admin');
        if (typeof adminSection === 'function') adminSection('backup');
        if (typeof exportAppBackup === 'function') exportAppBackup();
      } catch (e) { console.warn('Datensicherung öffnen:', e); }
    });
    knopf('In ' + SPAETER_TAGE + ' Tagen erinnern', false, () => {
      try { localStorage.setItem(SPAETER_KEY, String(Date.now() + SPAETER_TAGE * TAG)); } catch (e) {}
      schliessen();
    });
    box.append(text, reihe);
    document.body.append(box);
  }

  async function pruefen() {
    if (geprueft || !admin() || !db()) return;
    geprueft = true;
    if (spaeterAktiv()) return;
    try {
      const snap = await db().collection('appSettings').doc('datensicherung').get();
      const d = snap.exists ? snap.data() : {};
      const letzte = Date.parse(d.letzteZip || '');
      if (!Number.isFinite(letzte)) { zeigen(null, d.dauerSek); return; }
      const tage = Math.floor((Date.now() - letzte) / TAG);
      if (tage >= TAGE_BIS_ERINNERUNG) zeigen(tage, d.dauerSek);
    } catch (e) {
      console.warn('Sicherungserinnerung:', e);
    }
  }

  /* ---------- Anzeige im Verwaltungsmenü: letzte ZIP- und Cloud-Sicherung ---------- */
  const CLOUD_CACHE = 'ecw-cloud-sicherung-status', CLOUD_CACHE_MS = 30 * 60000;
  const datum = t => new Date(t).toLocaleDateString('de-DE', {timeZone: 'Europe/Berlin', day: '2-digit', month: '2-digit', year: 'numeric'});
  const vorTagen = t => { const d = Math.floor((Date.now() - (typeof t === 'number' ? t : Date.parse(t))) / TAG); return d <= 0 ? 'heute' : d === 1 ? 'gestern' : 'vor ' + d + ' Tagen'; };
  const zeile = (label, text, warn) => '<div style="margin-top:3px">' + label + ': <b style="color:' + (warn ? '#ff8a80' : '#9be7a6') + '">' + text + '</b></div>';
  const esc = t => String(t ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));

  /* Ist alles in der ZIP-Sicherung? Ergebnis der letzten Sicherung aus appSettings/datensicherung. */
  function umfangZeilen(d) {
    const fehlt = (Array.isArray(d.uebersprungen) ? d.uebersprungen : []).map(b => window.ecwBereichName?.(b) || b);
    const e = d.ergebnis && d.ergebnis.zeit === d.letzteZip ? d.ergebnis : null;   // sonst mit einer älteren Version gesichert
    const pdf = Number(e?.pdfFehlt) || 0, weg = Number(e?.pdfWeg) || 0;
    if (pdf) fehlt.push(pdf + ' Turnier-PDF' + (pdf === 1 ? '' : 's') + (weg === pdf ? ' (Datei nicht mehr vorhanden)' : weg ? ' (davon ' + weg + ' nicht mehr vorhanden)' : ' (Abruf nicht möglich)'));
    const zahlen = e ? '<div style="opacity:.8">' + Number(e.mitglieder) + ' Mitglieder · ' + Number(e.pdfs) + ' Turnier-PDFs · ' + Number(e.dokumente) + ' Einträge</div>' : '';
    if (fehlt.length) return zeile('Umfang', 'unvollständig', true) + '<div style="color:#ff8a80">Es fehlt: ' + esc(fehlt.join(', ')) + '</div>' + zahlen;
    if (!e) return '<div style="opacity:.8">Umfang: wird ab der nächsten Sicherung angezeigt</div>';
    return zeile('Umfang', 'vollständig') + zahlen;
  }

  async function cloudStatus() {
    try { const c = JSON.parse(sessionStorage.getItem(CLOUD_CACHE) || 'null'); if (c && Date.now() - c.t < CLOUD_CACHE_MS) return c.r; } catch (e) {}
    const fb = window.firebase;
    if (!fb?.app?.()?.functions) throw Error('Server-Verbindung nicht verfügbar');
    const r = (await fb.app().functions('europe-west3').httpsCallable('ecwSicherungsstatus')({})).data;
    try { sessionStorage.setItem(CLOUD_CACHE, JSON.stringify({t: Date.now(), r})); } catch (e) {}
    return r;
  }

  let statusLaeuft = false, statusGezeigt = false;
  async function statusAnzeigen(neu) {
    const el = document.getElementById('sicherungsStatus');
    if (!el || !admin() || !db() || statusLaeuft || (statusGezeigt && !neu)) return;
    statusLaeuft = true;
    let html = '<b>Datensicherung</b>';
    try {
      const snap = await db().collection('appSettings').doc('datensicherung').get();
      const d = snap.exists ? snap.data() : {};
      const t = Date.parse(d.letzteZip || '');
      html += Number.isFinite(t)
        ? zeile('ZIP', datum(t) + ' (' + vorTagen(t) + ')', Date.now() - t > TAGE_BIS_ERINNERUNG * TAG)
        : zeile('ZIP', 'noch keine', true);
      if (Number.isFinite(t)) html += umfangZeilen(d);
    } catch (e) { html += zeile('ZIP', 'nicht abrufbar', true); }
    try {
      if (neu) try { sessionStorage.removeItem(CLOUD_CACHE); } catch (e) {}
      const c = await cloudStatus();
      const plan = (c.zeitplan || []).map(z => z.rhythmus).join(', ') || 'kein Zeitplan';
      html += c.letzte
        ? zeile('Cloud', datum(c.letzte.zeit) + ' (' + vorTagen(c.letzte.zeit) + ') · ' + plan + ' · ' + c.anzahl + ' vorhanden', Date.now() - Date.parse(c.letzte.zeit) > 9 * TAG)
        : zeile('Cloud', 'noch keine · ' + plan + (c.inArbeit ? ' · läuft gerade' : ''), !(c.zeitplan || []).length);
    } catch (e) {
      const fehlt = /internal|not-found/i.test(String(e?.code || '') + ' ' + String(e?.message || ''));
      html += zeile('Cloud', 'Status nicht abrufbar', true) + '<div class="small" style="opacity:.8">' + esc(fehlt ? 'Server-Funktion ecwSicherungsstatus ist noch nicht bereitgestellt.' : (e?.message || e)) + '</div>';
    }
    el.innerHTML = html;
    statusGezeigt = true; statusLaeuft = false;
  }

  window.ecwSicherungErinnerung = { pruefen, erledigt: () => { schliessen(); statusAnzeigen(true); }, status: statusAnzeigen };
  setTimeout(() => statusAnzeigen(), 5000);
  setInterval(() => statusAnzeigen(), 15000);
  setTimeout(pruefen, 4000);
  setInterval(pruefen, 15000);
})();
