/* EC Wegscheid – Automatisch zurück zur Startseite (seit V3.1.238)
   Im Informationssystem springt die Anzeige nach einer einstellbaren Zeit ohne Bedienung
   aus jedem Menü zurück auf die Startseite. Die Zeit wird je Kachel bzw. Untermenü in der
   Verwaltung eingestellt (Automatisch zur Startseite), gespeichert in appSettings/autoStartseite:
   {standard: Minuten|'aus', eintraege: {schluessel: Minuten|'aus'}, geaendert}
   Ohne eigene Einstellung gilt: Eintrag → übergeordnetes Untermenü → Standard.
   Ab Werk „Aus“: Sponsoren, Fotos/Diashow und Neue Spielmöglichkeiten. */
(function(){
  'use strict';
  const DOC = ['appSettings', 'autoStartseite'];
  const ZEITEN = [1, 2, 3, 5, 10, 15, 20, 30, 45, 60];
  const WARNUNG_S = 10;
  let cfg = {standard: 5, eintraege: {}}, geladen = false, abo = null;
  let letzteAktivitaet = Date.now(), letzterSchluessel = null, warnEl = null;

  const norm = t => String(t || '').replace(/-\s*\n\s*/g, '-').replace(/\s+/g, ' ').trim();
  const sh = () => window.SH || (typeof SH !== 'undefined' ? SH : null);
  const offen = () => (typeof shOpen !== 'undefined' ? shOpen : -1);
  const gruppe = () => { const s = sh(), i = offen(); return s && i >= 0 ? s.buttons[i] : null; };
  const spielGruppe = g => /neue\s+spielm/i.test(norm(g?.t));
  const schluessel = (g, b) => 'g:' + norm(g?.t) + (b ? '/' + norm(b.t) : '');

  /* Ab Werk ausgeschaltet: Sponsoren, Fotos/Diashow, Neue Spielmöglichkeiten */
  function werksAus(key) {
    return /sponsor|diashow|^v:photos$/i.test(key) || /\/fotos?$/i.test(key) || /neue\s+spielm/i.test(key);
  }
  function wert(key) {
    const e = cfg.eintraege || {};
    if (key in e) return e[key];
    const teil = key.indexOf('/');
    if (teil > 0) {               // Eintrag im Untermenü → eigene Werkseinstellung, sonst Einstellung des Untermenüs
      const g = key.slice(0, teil);
      if (werksAus(key)) return 'aus';   // z. B. laufende Spiele in „Neue Spielmöglichkeiten“
      if (g in e) return e[g];
      if (werksAus(g)) return 'aus';
    } else if (werksAus(key)) return 'aus';
    return cfg.standard ?? 5;
  }

  /* Welche Kachel bzw. welches Menü ist gerade offen? */
  function aktuellerSchluessel() {
    const v = document.querySelector('section.view.active')?.id || '';
    if (!v || ['admin', 'login', 'userPassword'].includes(v)) return null;
    if (window.__adminPreviewMode || window.__ecwAdminHomeReturn) return null;   // Vorschau aus der Verwaltung
    if (v === 'startseite') {
      const dialogOffen = !!document.querySelector('dialog[open]');
      if (dialogOffen) return letzterSchluessel;
      const g = gruppe();
      return g ? schluessel(g) : null;        // Startmenü selbst: nichts zu tun
    }
    return letzterSchluessel || 'v:' + v;
  }

  /* Kacheln merken: welcher Eintrag wurde zuletzt geöffnet */
  function kachelnMarkieren() {
    if (typeof window.shMakeBtn !== 'function' || window.shMakeBtn.__ecwAuto) return;
    const orig = window.shMakeBtn;
    const neu = function(b, idx) {
      const el = orig.apply(this, arguments);
      try {
        const g = gruppe(), key = g ? schluessel(g, b) : schluessel(b);
        el.dataset.autoKey = key;
        el.addEventListener('click', () => { letzterSchluessel = key; aktiv(); }, true);
      } catch (e) {}
      return el;
    };
    neu.__ecwAuto = true;
    window.shMakeBtn = neu;
  }

  function aktiv() {
    letzteAktivitaet = Date.now();
    if (warnEl) { warnEl.remove(); warnEl = null; }
  }
  const EVENTS = ['pointerdown', 'keydown', 'wheel', 'touchstart'];
  function beobachten(win) {
    try {
      if (!win || win.__ecwAutoBeobachtet) return;
      win.__ecwAutoBeobachtet = true;
      EVENTS.forEach(ev => win.addEventListener(ev, aktiv, {capture: true, passive: true}));
      // eingebettete Seiten derselben Herkunft (z. B. Wechsel Spielsystem, Lichtsteuerung) mitbeobachten
      win.addEventListener('load', () => framesBeobachten(win.document), true);
    } catch (e) {}
  }
  function framesBeobachten(doc) {
    try { doc.querySelectorAll('iframe').forEach(f => { try { beobachten(f.contentWindow); framesBeobachten(f.contentDocument); } catch (e) {} }); } catch (e) {}
  }
  // Tippen in eine fremde eingebettete Seite (z. B. Stock TV) zählt ebenfalls als Bedienung
  window.addEventListener('blur', aktiv);

  function zurStartseite() {
    try { document.querySelectorAll('dialog[open]').forEach(d => d.close()); } catch (e) {}
    try { const z = document.getElementById('erZoom'); if (z) z.remove(); } catch (e) {}
    try { if (document.getElementById('externalPage')?.classList.contains('active')) { const f = document.getElementById('externalFrame'); if (f) f.src = 'about:blank'; } } catch (e) {}
    try { if (typeof shOpen !== 'undefined') shOpen = -1; } catch (e) {}
    try { showView('startseite'); } catch (e) {}
    try { shRender(); } catch (e) {}
    letzterSchluessel = null;
    aktiv();
  }

  function warnung(rest) {
    if (!warnEl) {
      warnEl = document.createElement('button');
      warnEl.type = 'button';
      warnEl.style.cssText = 'position:fixed;left:50%;top:18px;transform:translateX(-50%);z-index:2147483646;background:#1f2228;color:#fff;border:2px solid #b51e2d;border-radius:12px;padding:12px 20px;font:700 18px system-ui,sans-serif;box-shadow:0 6px 24px #000a;cursor:pointer';
      warnEl.addEventListener('click', aktiv);
      document.body.appendChild(warnEl);
    }
    warnEl.textContent = 'Zurück zur Startseite in ' + rest + ' s – zum Bleiben antippen';
  }

  function pruefen() {
    kachelnMarkieren();
    framesBeobachten(document);
    const key = aktuellerSchluessel();
    if (!key) { if (warnEl) aktiv(); return; }
    const w = wert(key);
    if (w === 'aus' || !(Number(w) > 0)) { if (warnEl) aktiv(); return; }
    const rest = Math.ceil((letzteAktivitaet + Number(w) * 60000 - Date.now()) / 1000);
    if (rest <= 0) zurStartseite();
    else if (rest <= WARNUNG_S) warnung(rest);
    else if (warnEl) { warnEl.remove(); warnEl = null; }
  }

  /* Einstellungen laden (Lesen braucht eine Anmeldung mit Profil, z. B. Konto Informationssystem) */
  function laden() {
    const db = window.firestoreDb;
    if (!db || !window.firebaseAuthUser) { setTimeout(laden, 3000); return; }
    if (abo) return;
    abo = db.collection(DOC[0]).doc(DOC[1]).onSnapshot(s => {
      const d = s.exists ? s.data() : {};
      cfg = {standard: d.standard ?? 5, eintraege: d.eintraege || {}};
      geladen = true;
    }, () => { abo = null; setTimeout(laden, 60000); });
  }

  /* ---------- Verwaltung: Automatisch zur Startseite ---------- */
  const esc = x => String(x ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
  function auswahl(key, wertJetzt, mitErben, erbtText) {
    const opt = (v, t) => '<option value="' + v + '"' + (String(wertJetzt) === String(v) ? ' selected' : '') + '>' + t + '</option>';
    return '<select data-auto-key="' + esc(key) + '" style="min-width:150px">' +
      (mitErben ? opt('', erbtText) : '') + opt('aus', 'Aus') + ZEITEN.map(z => opt(z, z + ' Min.')).join('') + '</select>';
  }
  function beschreibung(v) { return v === 'aus' ? 'Aus' : v + ' Min.'; }
  let adminBox = null;
  function admin(ziel) {
    const am = ziel || document.getElementById('adminMain');
    adminBox = am;
    if (!am) return;
    const s = sh(), e = cfg.eintraege || {};
    const zeilen = (s?.buttons || []).map(b => {
      const k = schluessel(b), subs = b.sub || [];
      const kopf = '<tr' + (subs.length ? ' style="border-top:1px solid #444"' : '') + '><td><b>' + esc(norm(b.t)) + '</b>' + (subs.length ? ' <span class="muted">– Untermenü-Seite selbst</span>' : '') + '</td><td>' +
        auswahl(k, k in e ? e[k] : '', true, 'Standard (' + beschreibung(werksAus(k) ? 'aus' : cfg.standard ?? 5) + ')') + '</td></tr>';
      return kopf + subs.map(u => {
        const ku = schluessel(b, u);
        const werk = werksAus(ku), geerbt = werk ? 'aus' : k in e ? e[k] : (werksAus(k) ? 'aus' : cfg.standard ?? 5);
        return '<tr><td style="padding-left:26px">› ' + esc(norm(u.t)) + '</td><td>' + auswahl(ku, ku in e ? e[ku] : '', true, (werk ? 'Standard' : 'wie Untermenü') + ' (' + beschreibung(geerbt) + ')') + '</td></tr>';
      }).join('');
    }).join('');
    am.innerHTML = (ziel ? '' : '<h2>Automatisch zur Startseite</h2>') +
      '<p class="muted">Wird das Informationssystem eine bestimmte Zeit nicht bedient, springt es aus dem jeweiligen Menü zurück zur Startseite. 10 Sekunden vorher erscheint oben ein Hinweis – Antippen hält die Seite offen. Für ein Untermenü gilt die Zeile „Untermenü-Seite selbst“, jeder Eintrag darin kann eine eigene Zeit oder „Aus“ bekommen; ohne eigene Einstellung übernimmt er die Zeit des Untermenüs. Sponsoren, Fotos/Diashow und Neue Spielmöglichkeiten sind ab Werk auf „Aus“.</p>' +
      '<div class="card" style="padding:12px;margin:10px 0"><label><b>Standard:</b> ' + auswahl('__standard', cfg.standard ?? 5, false) + '</label></div>' +
      '<div class="card" style="padding:6px 12px;overflow:auto"><table style="width:100%;border-collapse:collapse"><thead><tr><th style="text-align:left">Kachel / Untermenü</th><th style="text-align:left">Zeit ohne Bedienung</th></tr></thead><tbody>' + zeilen + '</tbody></table></div>' +
      '<div class="row" style="gap:8px;margin-top:12px"><button type="button" class="primary" id="autoSpeichern">Zeiten speichern</button><span id="autoStatus" class="muted"></span></div>';
    am.querySelector('#autoSpeichern').onclick = speichern;
  }
  async function speichern() {
    const am = adminBox || document.getElementById('adminMain'), st = am.querySelector('#autoStatus');
    const eintraege = {};
    let standard = 5;
    am.querySelectorAll('select[data-auto-key]').forEach(sel => {
      const k = sel.dataset.autoKey, v = sel.value;
      if (k === '__standard') { standard = v === 'aus' ? 'aus' : Number(v); return; }
      if (v === '') return;
      eintraege[k] = v === 'aus' ? 'aus' : Number(v);
    });
    st.textContent = 'Speichern …';
    try {
      await window.firestoreDb.collection(DOC[0]).doc(DOC[1]).set({standard, eintraege, geaendert: new Date().toISOString()});
      cfg = {standard, eintraege};
      st.textContent = 'Gespeichert.';
    } catch (e) { st.textContent = 'Speichern fehlgeschlagen: ' + (e.code || e.message); }
  }

  window.ECWAutoStartseite = {admin, zurStartseite, wert, aktuellerSchluessel, _setzen: c => { cfg = c; }};
  beobachten(window);
  kachelnMarkieren();
  try { if (document.getElementById('shGrid')) shRender(); } catch (e) {}
  laden();
  setInterval(pruefen, 1000);
})();
