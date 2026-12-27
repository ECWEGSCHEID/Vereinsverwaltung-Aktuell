/* EC Wegscheid – Begrüßungstext am Bildschirm des Informationssystems (seit V3.1.239)
   Ist in begruessung/state „aktiv“ gesetzt, zeigt jedes als Informationssystem bzw. Whiteboard
   angemeldete Gerät die Begrüßung (begruessung.html?live=1) im Vollbild.
   V3.1.284: „Bei Berührung Startseite zeigen“ (aktuell.pause = {an, minuten}): Antippen blendet die
   Begrüßung auf diesem Gerät aus, nach der eingestellten Zeit ohne Bedienung kommt sie wieder.
   Ohne diese Einstellung wie bisher: antippen → „Begrüßung beenden?“.
   Kleines Menü „Begrüßung“ unten links auf der Startseite zum direkten Ein-/Ausschalten. */
(function(){
  'use strict';
  let abo = null, overlay = null, stand = null, pausiert = false, letzteAktion = Date.now(), menu = null;
  const EVENTS = ['pointerdown', 'keydown', 'wheel', 'touchstart'];

  function anzeigeGeraet() {
    try { return !!window.firebaseAuthUser && (isWhiteboardKioskAccount() || isWhiteboardUser()); } catch (e) { return false; }
  }
  function pause() {
    const p = stand?.aktuell?.pause || {};
    const min = Math.max(1, Math.min(60, Math.round(Number(p.minuten) || 3)));
    return {an: p.an === true, minuten: min};
  }

  /* Bedienung erkennen – auch in eingebetteten Seiten derselben Herkunft */
  const beobachtet = new WeakSet();
  function aktion() { letzteAktion = Date.now(); }
  function beobachten(win) {
    try { if (!win || beobachtet.has(win)) return; beobachtet.add(win); EVENTS.forEach(ev => win.addEventListener(ev, aktion, {capture: true, passive: true})); } catch (e) {}
  }
  function framesBeobachten(doc) {
    try { doc.querySelectorAll('iframe').forEach(f => { try { beobachten(f.contentWindow); framesBeobachten(f.contentDocument); } catch (e) {} }); } catch (e) {}
  }
  beobachten(window);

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
    const tippen = e => {
      if (pause().an) {
        // Begrüßung auf diesem Gerät ausblenden – die Startseite ist normal bedienbar
        e.preventDefault(); e.stopPropagation();
        pausiert = true; aktion(); verbergen();
        try { if (typeof showView === 'function') showView('startseite'); } catch (_) {}
        menuAktualisieren();
        return;
      }
      frage.hidden = false; clearTimeout(zu); zu = setTimeout(() => { frage.hidden = true; }, 15000);
    };
    // „click“ statt „pointerdown“: so löst das Antippen nicht zusätzlich die Kachel darunter aus
    overlay.querySelector('[data-tipp]').addEventListener('click', tippen);
    overlay.querySelector('[data-weiter]').addEventListener('click', () => { frage.hidden = true; });
    overlay.querySelector('[data-beenden]').addEventListener('click', () => speichern({aktiv: false}));
    document.body.appendChild(overlay);
  }
  function verbergen() { if (overlay) { overlay.remove(); overlay = null; } }

  /* Schreiben in begruessung/state (gesamtes Dokument, wie es die Firebase-Regeln verlangen) */
  async function speichern(aenderung) {
    const m = overlay?.querySelector('[data-meldung]') || menu?.querySelector('[data-meldung]');
    try {
      const ref = window.firestoreDb.collection('begruessung').doc('state');
      const s = await ref.get();
      const d = s.data() || {};
      const aktuell = d.aktuell ? JSON.parse(JSON.stringify(d.aktuell)) : null;
      if (aenderung.pause) {
        if (!aktuell) throw new Error('Zuerst in Nützliches › Begrüßungstext einen Text eingeben.');
        aktuell.pause = aenderung.pause;
      }
      if (aenderung.aktiv === true && !aktuell) throw new Error('Zuerst in Nützliches › Begrüßungstext einen Text eingeben.');
      const neu = {aktiv: aenderung.aktiv ?? (d.aktiv === true), aktuell, vorlagen: Array.isArray(d.vorlagen) ? d.vorlagen : [],
        geaendertVon: window.firebaseAuthUser.uid, geaendert: window.firebase.firestore.FieldValue.serverTimestamp()};
      await ref.set(neu);
      if (m) m.textContent = '';
      if (aenderung.aktiv === false) verbergen();
      return true;
    } catch (e) { if (m) m.textContent = 'Speichern fehlgeschlagen: ' + (e.code || e.message); return false; }
  }

  /* Kleines Menü unten links auf der Startseite */
  function menuBauen() {
    if (menu) return menu;
    menu = document.createElement('div');
    menu.id = 'ecwBegruessungMenu';
    menu.innerHTML = '<button type="button" data-auf title="Begrüßung">👋 Begrüßung</button>' +
      '<div data-panel hidden>' +
      '<label><input type="checkbox" data-aktiv> Begrüßung anzeigen</label>' +
      '<label><input type="checkbox" data-pause> Bei Berührung Startseite zeigen</label>' +
      '<label data-zeit>Wieder nach <input type="number" min="1" max="60" step="1" data-minuten> Min. ohne Bedienung</label>' +
      '<div data-meldung></div></div>';
    const st = document.createElement('style');
    st.textContent = '#ecwBegruessungMenu{position:fixed;left:12px;bottom:70px;z-index:9000;font:600 16px system-ui,sans-serif;color:#fff}' +
      '#ecwBegruessungMenu>button{font:inherit;padding:8px 12px;border-radius:999px;border:1px solid rgba(255,255,255,.45);background:rgba(0,0,0,.55);color:#fff;cursor:pointer}' +
      '#ecwBegruessungMenu [data-panel]{position:absolute;left:0;bottom:46px;min-width:300px;background:rgba(20,21,25,.96);border:1px solid #666;border-radius:12px;padding:12px 14px;box-shadow:0 6px 24px #000a}' +
      '#ecwBegruessungMenu label{display:flex;gap:8px;align-items:center;margin:6px 0;cursor:pointer}' +
      '#ecwBegruessungMenu input[type=checkbox]{width:22px;height:22px}' +
      '#ecwBegruessungMenu input[type=number]{width:64px;font:inherit;padding:4px 6px;border-radius:6px;border:1px solid #666;background:#1b1c20;color:#fff}' +
      '#ecwBegruessungMenu [data-meldung]{color:#ffb4b4;font-size:14px;max-width:300px}';
    document.head.appendChild(st);
    const panel = menu.querySelector('[data-panel]');
    menu.querySelector('[data-auf]').addEventListener('click', () => { panel.hidden = !panel.hidden; menuAktualisieren(); });
    menu.querySelector('[data-aktiv]').addEventListener('change', e => {
      if (e.target.checked) pausiert = false;
      speichern({aktiv: e.target.checked}).then(ok => { if (!ok) menuAktualisieren(); });
    });
    const pauseSpeichern = () => {
      const an = menu.querySelector('[data-pause]').checked;
      const min = Math.max(1, Math.min(60, Math.round(Number(menu.querySelector('[data-minuten]').value) || 3)));
      speichern({pause: {an, minuten: min}}).then(ok => { if (!ok) menuAktualisieren(); });
    };
    menu.querySelector('[data-pause]').addEventListener('change', pauseSpeichern);
    menu.querySelector('[data-minuten]').addEventListener('change', pauseSpeichern);
    document.addEventListener('pointerdown', e => { if (!panel.hidden && !menu.contains(e.target)) panel.hidden = true; }, true);
    document.body.appendChild(menu);
    return menu;
  }
  function menuAktualisieren() {
    const start = document.getElementById('startseite')?.classList.contains('active');
    // V3.1.291: Knopf nur, wenn die Begrüßung unter Nützliches › Begrüßungstext auf EIN steht
    if (!anzeigeGeraet() || !stand || !stand.aktiv || !start) { if (menu) { menu.hidden = true; menu.querySelector('[data-panel]').hidden = true; } return; }
    const m = menuBauen(); m.hidden = false;
    const p = pause();
    if (document.activeElement !== m.querySelector('[data-minuten]')) m.querySelector('[data-minuten]').value = p.minuten;
    m.querySelector('[data-aktiv]').checked = stand.aktiv === true;
    m.querySelector('[data-pause]').checked = p.an;
    m.querySelector('[data-zeit]').style.opacity = p.an ? '1' : '.5';
    m.querySelector('[data-auf]').textContent = '👋 Begrüßung' + (stand.aktiv ? (pausiert ? ' · pausiert' : ' · an') : '');
  }

  function anwenden() {
    if (!stand?.aktiv) { pausiert = false; verbergen(); menuAktualisieren(); return; }
    if (!pause().an) pausiert = false;
    if (pausiert) verbergen(); else zeigen();
    menuAktualisieren();
  }

  function pruefen() {
    const db = window.firestoreDb;
    framesBeobachten(document);
    if (!db || !anzeigeGeraet()) {
      if (abo) { abo(); abo = null; }
      stand = null; pausiert = false; verbergen(); menuAktualisieren(); return;
    }
    // Pause abgelaufen: Begrüßung wieder zeigen
    if (stand?.aktiv && pausiert && pause().an && Date.now() - letzteAktion >= pause().minuten * 60000) {
      pausiert = false; anwenden();
    }
    menuAktualisieren();
    if (abo) return;
    abo = db.collection('begruessung').doc('state').onSnapshot(s => {
      const d = s.data() || {};
      stand = {aktiv: d.aktiv === true, aktuell: d.aktuell || null};
      anwenden();
    }, () => { if (abo) { abo(); } abo = null; stand = null; verbergen(); menuAktualisieren(); });
  }

  setInterval(pruefen, 5000);
  setTimeout(pruefen, 1500);
  window.ECWBegruessung = {pruefen, beenden: () => speichern({aktiv: false}), aktiv: () => !!stand?.aktiv};
})();
