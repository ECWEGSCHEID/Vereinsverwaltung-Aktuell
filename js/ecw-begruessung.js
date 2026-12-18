/* EC Wegscheid – Begrüßungstext am Bildschirm des Informationssystems (seit V3.1.239)
   Ist in begruessung/state „aktiv“ gesetzt, zeigt jedes als Informationssystem bzw. Whiteboard
   angemeldete Gerät die Begrüßung (begruessung.html?live=1) im Vollbild – dauerhaft, bis sie in
   Nützliches › Begrüßungstext oder am Bildschirm (antippen → „Begrüßung beenden“) ausgeschaltet wird. */
(function(){
  'use strict';
  let abo = null, aktiv = false, overlay = null;

  function anzeigeGeraet() {
    try { return !!window.firebaseAuthUser && (isWhiteboardKioskAccount() || isWhiteboardUser()); } catch (e) { return false; }
  }

  function zeigen() {
    if (overlay) return;
    overlay = document.createElement('div');
    overlay.id = 'ecwBegruessung';
    overlay.style.cssText = 'position:fixed;inset:0;z-index:2147483600;background:#000';
    overlay.innerHTML = '<iframe title="Begrüßung" src="begruessung.html?live=1&v=' + encodeURIComponent(typeof APP_RELEASE !== 'undefined' ? APP_RELEASE : '') + '" style="position:absolute;inset:0;width:100%;height:100%;border:0"></iframe>' +
      '<div data-tipp style="position:absolute;inset:0"></div>' +
      '<div data-frage hidden style="position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);background:rgba(20,21,25,.96);border:2px solid #c9ccd3;border-radius:16px;padding:26px 30px;text-align:center;color:#fff;font:600 22px system-ui,sans-serif;box-shadow:0 10px 40px #000c">' +
      '<div style="margin-bottom:18px">Begrüßung beenden?</div>' +
      '<button type="button" data-beenden style="font:700 22px system-ui,sans-serif;padding:14px 22px;margin:0 8px;border-radius:12px;border:0;background:#b51e2d;color:#fff">Begrüßung beenden</button>' +
      '<button type="button" data-weiter style="font:700 22px system-ui,sans-serif;padding:14px 22px;margin:0 8px;border-radius:12px;border:1px solid #888;background:#2a2c33;color:#fff">Weiter anzeigen</button>' +
      '<div data-meldung style="margin-top:12px;font-size:16px;color:#ffb4b4"></div></div>';
    const frage = overlay.querySelector('[data-frage]');
    let zu = null;
    overlay.querySelector('[data-tipp]').addEventListener('click', () => {
      frage.hidden = false; clearTimeout(zu); zu = setTimeout(() => { frage.hidden = true; }, 15000);
    });
    overlay.querySelector('[data-weiter]').addEventListener('click', () => { frage.hidden = true; });
    overlay.querySelector('[data-beenden]').addEventListener('click', beenden);
    document.body.appendChild(overlay);
  }
  function verbergen() { if (overlay) { overlay.remove(); overlay = null; } }

  async function beenden() {
    const m = overlay?.querySelector('[data-meldung]');
    try {
      const ref = window.firestoreDb.collection('begruessung').doc('state');
      const s = await ref.get();
      const d = s.data() || {};
      const neu = {aktiv: false, aktuell: d.aktuell || null, vorlagen: Array.isArray(d.vorlagen) ? d.vorlagen : [], geaendertVon: window.firebaseAuthUser.uid,
        geaendert: window.firebase.firestore.FieldValue.serverTimestamp()};
      await ref.set(neu);
      verbergen();
    } catch (e) { if (m) m.textContent = 'Ausschalten fehlgeschlagen: ' + (e.code || e.message); }
  }

  function pruefen() {
    const db = window.firestoreDb;
    if (!db || !anzeigeGeraet()) {
      if (abo) { abo(); abo = null; }
      aktiv = false; verbergen(); return;
    }
    if (abo) return;
    abo = db.collection('begruessung').doc('state').onSnapshot(s => {
      aktiv = s.data()?.aktiv === true;
      if (aktiv) zeigen(); else verbergen();
    }, () => { if (abo) { abo(); } abo = null; aktiv = false; verbergen(); });
  }

  setInterval(pruefen, 5000);
  setTimeout(pruefen, 1500);
  window.ECWBegruessung = {pruefen, beenden};
})();
