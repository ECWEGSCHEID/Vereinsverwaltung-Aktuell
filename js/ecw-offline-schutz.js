/* EC Wegscheid – Schutz bei Internetausfall (V3.1.340).
   Firestore hält Eingaben ohne Internet nur im Arbeitsspeicher. Wird das Gerät ausgeschaltet oder die
   Seite neu geladen, wären sie weg. Deshalb:
   1. Hinweis, solange Eingaben noch nicht in der Datenbank angekommen sind, und Rückfrage beim Schließen.
   2. Cup-Ergebnisse, Jahresmeisterschaft, Montags Solo und Solo-Pyramide werden zusätzlich auf dem Gerät
      gemerkt und beim nächsten Start nachgetragen. Hat inzwischen ein anderes Gerät gespeichert, wird gefragt. */
(function () {
  'use strict';
  const proto = window.firebase?.firestore?.DocumentReference?.prototype;
  if (!proto || proto.set.ecwOffline) return;
  const KEY = 'ecw-ausstehend-v1', SITZUNG = Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  const MERKEN = /^(turnierauswertung\/[^/]+|soloPyramide\/(state|frauen))$/;
  // Statusmeldungen und Steuerbefehle zählen nicht als Eingabe
  const UNWICHTIG = /^(technik|sensors|statistik|[^/]*(Befehle|Auftraege|Freigaben|Antworten))\//;
  const WARTEN = 6000;
  const offen = new Map(), basis = new Map();
  let nr = 0, balken = null, gemeldet = false;

  const lesen = () => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) { return {}; } };
  function schreiben(alle) {
    try { if (Object.keys(alle).length) localStorage.setItem(KEY, JSON.stringify(alle)); else localStorage.removeItem(KEY); return true; }
    catch (e) { console.warn('Offline-Merker:', e); return false; }
  }
  // gleiche Daten = gleicher Text, unabhängig von der Reihenfolge der Felder
  const text = v => JSON.stringify(v, (k, x) => x && typeof x === 'object' && !Array.isArray(x)
    ? Object.fromEntries(Object.keys(x).sort().map(i => [i, x[i]])) : x);
  function kurz(v) { const t = text(v) || ''; let h = 5381; for (let i = 0; i < t.length; i++) h = (h * 33 ^ t.charCodeAt(i)) >>> 0; return t.length + ':' + h; }
  // Nur reine Daten merken (keine Server-Zeitstempel oder andere Firebase-Objekte)
  function rein(v) {
    if (v === null || typeof v !== 'object') return typeof v !== 'function';
    if (Array.isArray(v)) return v.every(rein);
    const p = Object.getPrototypeOf(v);
    return (p === null || Object.getPrototypeOf(p) === null) && Object.values(v).every(rein);
  }

  function anzeigen() {
    const alt = [...offen.values()].some(x => x.wichtig && Date.now() - x.seit >= WARTEN);
    if (alt) { zeige('Kein Internet – Eingaben sind auf diesem Gerät gemerkt und werden automatisch übertragen. Programm bitte nicht schließen.', '#7a4b00'); gemeldet = true; }
    else if (gemeldet && ![...offen.values()].some(x => x.wichtig)) {
      gemeldet = false; zeige('✓ Internet ist wieder da – alles übertragen.', '#166534'); setTimeout(() => { if (!gemeldet) weg(); }, 5000);
    }
  }
  function zeige(t, farbe) {
    if (!balken) {
      balken = document.createElement('div'); balken.id = 'ecwOfflineHinweis'; balken.setAttribute('role', 'status');
      balken.style.cssText = 'position:fixed;left:50%;top:8px;transform:translateX(-50%);z-index:2147483000;max-width:92vw;box-sizing:border-box;padding:9px 18px;border-radius:10px;border:1px solid rgba(255,255,255,.5);color:#fff;font:700 16px/1.35 system-ui,sans-serif;text-align:center;box-shadow:0 6px 22px rgba(0,0,0,.5);pointer-events:none';
      document.body.append(balken);
    }
    balken.style.background = farbe; if (balken.textContent !== t) balken.textContent = t;
  }
  function weg() { balken?.remove(); balken = null; }

  function verfolgen(pfad, vorgang, merken) {
    const id = ++nr, eintrag = { pfad, seit: Date.now(), wichtig: !UNWICHTIG.test(pfad) };
    offen.set(id, eintrag);
    const sichern = () => { if (offen.has(id)) merken?.(id); };
    const uhr = setTimeout(sichern, navigator.onLine === false ? 0 : 1500), uhr2 = setTimeout(anzeigen, WARTEN + 50);
    const fertig = () => {
      clearTimeout(uhr); clearTimeout(uhr2); offen.delete(id);
      if (![...offen.values()].some(x => x.pfad === pfad)) basis.delete(pfad);
      const alle = lesen(), k = pfad + '|' + SITZUNG;
      if (alle[k] && alle[k].nr <= id) { delete alle[k]; schreiben(alle); }
      anzeigen();
    };
    vorgang.then(fertig, fertig);
    return vorgang;
  }

  const setAlt = proto.set, updateAlt = proto.update, deleteAlt = proto.delete;
  proto.set = function (daten, opt) {
    const pfad = this.path; let merken = null;
    if (MERKEN.test(pfad)) {
      // Stand vor der Eingabe: damit lässt sich später erkennen, ob ein anderes Gerät etwas geändert hat
      if (!basis.has(pfad)) basis.set(pfad, this.get({ source: 'cache' }).then(s => s.exists ? kurz(s.data()) : 'leer').catch(() => null));
      const vorher = basis.get(pfad);
      merken = async id => {
        if (!rein(daten)) return;
        const b = await vorher; if (!offen.has(id)) return;
        const alle = lesen(), k = pfad + '|' + SITZUNG;
        if (alle[k] && alle[k].nr > id) return;
        alle[k] = { pfad, daten, opt: opt || null, uid: window.firebaseAuth?.currentUser?.uid || '', zeit: Date.now(), basis: b, nr: id };
        schreiben(alle);
      };
    }
    return verfolgen(pfad, opt === undefined ? setAlt.call(this, daten) : setAlt.call(this, daten, opt), merken);
  };
  proto.set.ecwOffline = true;
  proto.update = function () { return verfolgen(this.path, updateAlt.apply(this, arguments)); };
  proto.delete = function () { return verfolgen(this.path, deleteAlt.apply(this, arguments)); };

  window.addEventListener('beforeunload', e => {
    if ([...offen.values()].some(x => x.wichtig && Date.now() - x.seit >= 2000)) { e.preventDefault(); e.returnValue = ''; }
  });

  /* ---------- Nachtragen beim nächsten Start ---------- */
  const NAMEN = { cup: 'Cup-Ergebnisse', jahresmeisterschaft: 'Jahresmeisterschaft', montagsSolo: 'Montags Solo', stockdart: 'StockDart', auslosung: 'Auslosung', state: 'Solo-Pyramide Herren', frauen: 'Solo-Pyramide Damen' };
  const nameVon = pfad => NAMEN[pfad.split('/')[1]] || 'Ergebnisse';
  function frage(x) {
    return new Promise(ok => {
      const d = document.createElement('dialog'), zeit = new Date(x.zeit).toLocaleString('de-DE', { dateStyle: 'short', timeStyle: 'short' });
      d.id = 'ecwOfflineFrage'; d.style.cssText = 'border:0;border-radius:14px;padding:20px 22px;max-width:560px;background:#1b1719;color:#fff;font:17px/1.45 system-ui,sans-serif;box-shadow:0 20px 60px rgba(0,0,0,.6)';
      d.innerHTML = '<h3 style="margin:0 0 8px">Eingaben ohne Internet gefunden</h3><p></p><p>Inzwischen wurde auf einem anderen Gerät etwas gespeichert. Welcher Stand soll gelten?</p><div style="display:grid;gap:8px"></div>';
      d.querySelector('p').textContent = nameVon(x.pfad) + ': Auf diesem Gerät liegen Eingaben vom ' + zeit + ' Uhr, die nicht übertragen werden konnten.';
      for (const [wert, t] of [['ja', 'Eingaben von diesem Gerät übernehmen'], ['nein', 'Stand der Datenbank behalten'], ['spaeter', 'Später entscheiden']]) {
        const b = document.createElement('button'); b.type = 'button'; b.value = wert; b.textContent = t; b.style.cssText = 'padding:12px 16px;border-radius:9px;font-size:17px;width:100%;margin:0';
        b.onclick = () => { d.close(); d.remove(); ok(wert); }; d.querySelector('div').append(b);
      }
      d.oncancel = e => { e.preventDefault(); d.close(); d.remove(); ok('spaeter'); };
      document.body.append(d); d.showModal();
    });
  }
  let laeuft = false;
  async function nachtragen(user) {
    if (!user || laeuft) return; laeuft = true;
    try {
      for (const [k, x] of Object.entries(lesen()).sort((a, b) => a[1].zeit - b[1].zeit)) {
        if (k.endsWith('|' + SITZUNG) || x.uid !== user.uid) continue;
        const ref = window.firestoreDb.doc(x.pfad), fort = () => { const a = lesen(); delete a[k]; schreiben(a); };
        const s = await ref.get({ source: 'server' }), da = s.exists ? s.data() : null;
        const neu = f => f !== 'updatedAt' && f !== 'updatedBy' && f !== 'lastEditor';
        if (da && Object.keys(x.daten).filter(neu).every(f => text(da[f]) === text(x.daten[f]))) { fort(); continue; }
        if ((da ? kurz(da) : 'leer') !== x.basis) {
          const a = await frage(x); if (a === 'spaeter') continue;
          if (a === 'nein') { fort(); continue; }
        }
        await (x.opt ? ref.set(x.daten, x.opt) : ref.set(x.daten)); fort();
        window.showToast?.(nameVon(x.pfad) + ': Eingaben von vor dem Internetausfall wurden nachgetragen.', 7000);
      }
    } catch (e) { console.warn('Nachtragen nicht möglich:', e); } finally { laeuft = false; }
  }
  const starten = () => nachtragen(window.firebaseAuth?.currentUser);
  window.firebaseAuth?.onAuthStateChanged(u => { if (u) setTimeout(starten, 1500); });
  window.addEventListener('online', () => setTimeout(starten, 3000));
  window.ECWOffline = { offen: () => offen.size, gemerkt: lesen, nachtragen: starten, _kurz: kurz };
})();
