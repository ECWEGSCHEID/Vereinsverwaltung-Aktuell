/* EC Wegscheid – Whiteboard startet auch ohne Internet (V3.1.341).
   Nur auf Geräten mit dem Konto „Informationssystem“ (Whiteboard):
   1. Das Programm wird vollständig auf dem Gerät abgelegt (sw.js, Liste offline-dateien.json).
   2. Was das Whiteboard aus der Datenbank anzeigt, wird als Kopie in IndexedDB gemerkt.
   Mit Internet ändert sich nichts: Programm und Daten kommen immer frisch aus dem Netz, die Kopie wird nur
   geschrieben. Startet das Gerät ohne Internet, liefert sw.js das abgelegte Programm (ECW_OFFLINE_START=true)
   und die Kopie wird in den Zwischenspeicher von Firestore geladen. Eingaben schützt ecw-offline-schutz.js. */
(function () {
  'use strict';
  const fs = window.firebase?.firestore, db = window.firestoreDb;
  if (window.self !== window.top || !fs?.Query?.prototype || !db || !window.indexedDB) return;
  const KEY = 'ecw-offline-geraet', STAND = 'ecw-offline-stand', OFFLINE = window.ECW_OFFLINE_START === true;
  // Steuerbefehle und Messwerte veralten sofort und werden nicht gemerkt
  const NICHT = /^(technik|technikVerlauf|sensors|statistik|[^/]*(Befehle|Auftraege|Freigaben|Antworten))\//;
  // Ergebnisse immer mitführen, auch wenn sie am Whiteboard länger nicht geöffnet wurden
  const IMMER = ['turnierauswertung/cup', 'turnierauswertung/jahresmeisterschaft', 'turnierauswertung/montagsSolo', 'turnierauswertung/stockdart', 'turnierauswertung/auslosung',
    'soloPyramide/state', 'soloPyramide/frauen', 'smartphoneBetrieb/wettbewerbe', 'smartphoneBetrieb/soloPyramide', 'smartphoneBetrieb/soloPyramideFrauen'];
  const MAX = 60e6, BASIS = 'projects/' + firebase.app().options.projectId + '/databases/(default)/documents/';
  const merke = (k, v) => { try { if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch (e) {} };
  const hole = k => { try { return localStorage.getItem(k); } catch (e) { return null; } };

  let idb = null;
  const auf = () => idb || (idb = new Promise((ok, nein) => {
    const r = indexedDB.open('ecw-offline-kopie', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('docs'); r.onsuccess = () => ok(r.result); r.onerror = () => { idb = null; nein(r.error); };
  }));
  async function speicher(modus, f) {
    const d = await auf();
    return new Promise((ok, nein) => { const t = d.transaction('docs', modus), e = f(t.objectStore('docs')); t.oncomplete = () => ok(e?.result); t.onerror = t.onabort = () => nein(t.error); });
  }

  // Firestore-Werte in die Schreibweise des Firestore-Protokolls übersetzen (und damit wieder ladbar machen)
  function wert(v) {
    if (v === null || v === undefined) return { nullValue: null };
    if (typeof v === 'boolean') return { booleanValue: v };
    if (typeof v === 'number') return Number.isSafeInteger(v) && !Object.is(v, -0) ? { integerValue: String(v) } : { doubleValue: Number.isFinite(v) ? v : String(v) };
    if (typeof v === 'string') return { stringValue: v };
    if (v instanceof fs.Timestamp) return { timestampValue: { seconds: String(v.seconds), nanos: v.nanoseconds } };
    if (v instanceof fs.GeoPoint) return { geoPointValue: { latitude: v.latitude, longitude: v.longitude } };
    if (v instanceof fs.DocumentReference) return { referenceValue: BASIS + v.path };
    if (v instanceof fs.Blob) return { bytesValue: v.toBase64() };
    if (Array.isArray(v)) return { arrayValue: { values: v.map(wert) } };
    return { mapValue: { fields: felder(v) } };
  }
  const felder = o => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, wert(v)]));

  /* ---------- Kopie schreiben (nur mit Internet, nur am Whiteboard) ---------- */
  const neu = new Map(), eigene = new Set(), stand = new Map(); let uhr = 0;
  const whiteboard = () => { try { return !!window.firebaseAuth?.currentUser && isWhiteboardUser(); } catch (e) { return false; } };
  function aufnehmen(d) {
    if (NICHT.test(d.ref.path)) return;
    if (d.metadata.hasPendingWrites) { eigene.add(d.ref.path); return planen(); }   // erst merken, wenn die Datenbank bestätigt hat
    if (d.metadata.fromCache) return;
    neu.set(d.ref.path, d.exists ? d : null); planen();
  }
  function planen() { if (!uhr) uhr = setTimeout(schreiben, 15000); }
  async function schreiben() {
    uhr = 0;
    if (!whiteboard()) { if (window.firebaseAuth?.currentUser) neu.clear(); return; }
    for (const p of [...eigene]) {
      const d = await db.doc(p).get({ source: 'cache' }).catch(() => null);
      if (!d || !d.metadata.hasPendingWrites) { eigene.delete(p); if (d) neu.set(p, d.exists ? d : null); }
    }
    const teil = [...neu].slice(0, 200); teil.forEach(([p]) => neu.delete(p));
    try {
      const fertig = teil.map(([p, d]) => [p, d && JSON.stringify(felder(d.data()))]).filter(([p, t]) => stand.get(p) !== (t && t.length + t.slice(-400)));
      if (fertig.length) await speicher('readwrite', s => { for (const [p, t] of fertig) t ? s.put(t, p) : s.delete(p); });
      fertig.forEach(([p, t]) => stand.set(p, t && t.length + t.slice(-400)));
      merke(KEY, '1'); merke(STAND, String(Date.now()));
    } catch (e) { console.warn('Kopie für den Start ohne Internet:', e); }
    if (neu.size || eigene.size) planen();
  }
  async function abgleich(sammlung, da) {   // gelöschte Einträge einer vollständig gelesenen Sammlung entfernen
    const vor = sammlung + '/', alt = await speicher('readonly', s => s.getAllKeys(IDBKeyRange.bound(vor, vor + '\uffff')));
    for (const p of alt) if (!p.slice(vor.length).includes('/') && !da.has(p)) neu.set(p, null);
    planen();
  }
  function beobachten(snap, query) {
    try {
      if (!snap.docChanges) return aufnehmen(snap);
      if (snap.metadata.fromCache && !snap.metadata.hasPendingWrites) return;
      const voll = query instanceof fs.CollectionReference;
      for (const c of snap.docChanges()) { if (c.type !== 'removed') aufnehmen(c.doc); else if (voll) { neu.set(c.doc.ref.path, null); planen(); } }
      if (voll && !snap.metadata.fromCache && !query.ecwAbgeglichen) { query.ecwAbgeglichen = true; if (hole(KEY)) abgleich(query.path, new Set(snap.docs.map(d => d.ref.path))).catch(() => {}); }
    } catch (e) { console.warn('Kopie:', e); }
  }
  function einhaengen(proto) {
    const lauschen = proto.onSnapshot, lesen = proto.get;
    proto.onSnapshot = function (...a) {
      const q = this, i = a.findIndex(x => typeof x === 'function');
      if (i >= 0) { const f = a[i]; a[i] = s => { f(s); beobachten(s, q); }; }
      else { const o = a.find(x => x && typeof x.next === 'function'); if (o) a[a.indexOf(o)] = { next: s => { o.next(s); beobachten(s, q); }, error: e => o.error?.(e), complete: () => o.complete?.() }; }
      return lauschen.apply(this, a);
    };
    proto.get = function (...a) { return lesen.apply(this, a).then(s => { beobachten(s, this); return s; }); };
  }
  if (!OFFLINE) { einhaengen(fs.Query.prototype); einhaengen(fs.DocumentReference.prototype); }

  /* ---------- Programm ablegen ---------- */
  let begleiter = false;
  function mitfuehren() {
    if (begleiter) return; begleiter = true;
    for (const p of IMMER) db.doc(p).onSnapshot(() => {}, () => {});
  }
  function ablegen() {
    if (OFFLINE) return;
    if (whiteboard()) mitfuehren();
    if (whiteboard() && navigator.serviceWorker) navigator.serviceWorker.ready.then(r => r.active?.postMessage({ art: 'ecw-offline-ablegen', version: window.ECW_APP_VERSION })).catch(() => {});
  }
  setTimeout(ablegen, 60000); setInterval(ablegen, 6 * 3600e3);

  /* ---------- Start ohne Internet ---------- */
  async function laden() {
    const namen = await speicher('readonly', s => s.getAllKeys()), werte = await speicher('readonly', s => s.getAll());
    const enc = new TextEncoder(), zeit = '1970-01-01T00:00:01.000000Z', teile = []; let bytes = 0, zahl = 0;
    const dazu = o => { const b = enc.encode(JSON.stringify(o)), k = enc.encode(String(b.length)); teile.push(k, b); bytes += k.length + b.length; };
    for (let i = 0; i < namen.length && bytes < MAX; i++) {
      const name = BASIS + namen[i];
      dazu({ documentMetadata: { name, readTime: zeit, exists: true, queries: [] } });
      dazu({ document: { name, createTime: zeit, updateTime: zeit, fields: JSON.parse(werte[i]) } }); zahl++;
    }
    if (!zahl) return 0;
    const kopf = enc.encode(JSON.stringify({ metadata: { id: 'ecw-offline-' + (hole(STAND) || '0'), createTime: zeit, version: 1, totalDocuments: zahl, totalBytes: String(bytes) } })), kl = enc.encode(String(kopf.length));
    const alles = new Uint8Array(kl.length + kopf.length + bytes); let p = 0;
    for (const t of [kl, kopf, ...teile]) { alles.set(t, p); p += t.length; }
    await db.loadBundle(alles.buffer);
    return zahl;
  }
  let hinweis = null;
  function zeigen() {
    const t = Number(hole(STAND)), zeit = t ? new Date(t).toLocaleString('de-DE', { weekday: 'short', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : '';
    hinweis = document.createElement('div'); hinweis.id = 'ecwOfflineStart'; hinweis.setAttribute('role', 'status');
    hinweis.style.cssText = 'position:fixed;left:8px;top:66px;z-index:2147482999;max-width:210px;box-sizing:border-box;padding:6px 10px;border-radius:8px;border:1px solid rgba(255,255,255,.5);background:#7a4b00;color:#fff;font:600 13px/1.35 system-ui,sans-serif;pointer-events:none';
    hinweis.textContent = 'Ohne Internet gestartet' + (zeit ? ' – Stand vom ' + zeit + ' Uhr' : ''); document.body.append(hinweis);
  }
  if (OFFLINE) {
    // Lesezugriffe warten, bis die Kopie geladen ist
    const bereit = laden().then(n => { window.ECWOfflineStart.dokumente = n; return n; }, e => { console.warn('Kopie nicht ladbar:', e); return 0; });
    let geladen = false; bereit.then(() => { geladen = true; });
    for (const proto of [fs.Query.prototype, fs.DocumentReference.prototype]) {
      const lauschen = proto.onSnapshot, lesen = proto.get;
      proto.get = function (...a) { return geladen ? lesen.apply(this, a) : bereit.then(() => lesen.apply(this, a)); };   // danach sofort: ecw-offline-schutz.js braucht den Stand vor der Eingabe
      proto.onSnapshot = function (...a) { let ende = false, ab = () => {}; bereit.then(() => { if (!ende) ab = lauschen.apply(this, a); }); return () => { ende = true; ab(); }; };
    }
    if (document.body) zeigen(); else addEventListener('DOMContentLoaded', zeigen);
    // Sobald die Datenbank wieder antwortet, ist die Anzeige aktuell und der Hinweis verschwindet
    const warte = async () => {
      const ok = await fetch('version.json?t=' + Date.now(), { cache: 'no-store' }).then(r => r.ok, () => false);
      if (!ok) return setTimeout(warte, 20000);
      try { await db.doc('users/' + window.firebaseAuth.currentUser.uid).get({ source: 'server' }); hinweis?.remove(); } catch (e) { setTimeout(warte, 20000); }
    };
    setTimeout(warte, 20000);
  }
  window.ECWOfflineStart = { dokumente: 0, offline: OFFLINE, _schreiben: schreiben, _ablegen: ablegen, _auf: auf };
})();
