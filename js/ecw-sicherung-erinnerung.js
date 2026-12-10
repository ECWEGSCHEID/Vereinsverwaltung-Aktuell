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
    text.textContent += 'Gespeichert wird in OneDrive\\ECWegscheid\\Datensicherung, die 2 neuesten bleiben erhalten. ' + dauerText(dauerSek);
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

  window.ecwSicherungErinnerung = { pruefen, erledigt: schliessen };
  setTimeout(pruefen, 4000);
  setInterval(pruefen, 15000);
})();
