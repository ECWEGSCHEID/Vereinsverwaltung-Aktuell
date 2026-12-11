// Tests für ecwQrAnmeldung (Verwaltungsmenü am Whiteboard per QR-Code) mit nachgebauter Datenbank.
// Aufruf: node functions/test/anmeldung.js
const Module = require('module'), assert = require('assert'), path = require('path');
class HttpsError extends Error { constructor(code, msg) { super(msg); this.code = code; } }
const Timestamp = {fromMillis: m => ({m, toMillis: () => m})};
const mocks = {
  'firebase-functions/v2/https': {HttpsError, onCall: (o, f) => f},
  'firebase-admin/firestore': {getFirestore: () => null, Timestamp},
  'firebase-admin/auth': {getAuth: () => null},
};
const orig = Module._load; Module._load = function (r, ...a) { return mocks[r] ?? orig.call(this, r, ...a); };
const {_test} = require(path.join(__dirname, '..', 'anmeldung.js'));

function nachbau(docs) {
  const ref = p => ({p,
    get: async () => ({exists: p in docs, data: () => docs[p]}),
    set: async d => { docs[p] = d; }, delete: async () => { delete docs[p]; }});
  return {
    doc: ref,
    collection: c => ({where: (f, op, v) => ({limit: () => ({get: async () => ({docs: Object.keys(docs)
      .filter(k => k.startsWith(c + '/') && docs[k][f] && docs[k][f].toMillis() < v.toMillis()).map(k => ({ref: ref(k)}))})})})}),
    runTransaction: async fn => {
      const ops = [];
      const tx = {get: r => r.get(), update: (r, d) => ops.push(() => { docs[r.p] = {...docs[r.p], ...d}; }), delete: r => ops.push(() => { delete docs[r.p]; })};
      const res = await fn(tx); ops.forEach(o => o()); return res;
    },
  };
}
const auth = {createCustomToken: async uid => 'TOKEN:' + uid};

(async () => {
  const docs = {'users/ADMIN': {admin: true, name: 'Max'}, 'users/MEMBER': {admin: false, t: true}, 'users/NUR': {admin: false, tView: true},
    'users/WB': {whiteboard: true}, 'anmeldeFreigaben/ALT': {status: 'wartet', erstellt: Timestamp.fromMillis(0)}};
  const db = nachbau(docs);
  let now = 10_000_000;
  const call = (aufrufer, data) => _test.handle({auth: aufrufer ? {uid: aufrufer} : undefined, data}, {db, auth, now: () => now});

  // Start durch das Whiteboard-Konto, alte Anfrage wird aufgeräumt
  const s = await call('WB', {aktion: 'start'});
  assert.match(s.id, /^[A-Za-z0-9]{20}$/); assert.match(s.geheim, /^[a-f0-9]{64}$/);
  assert.strictEqual(docs['anmeldeFreigaben/' + s.id].status, 'wartet');
  assert.notStrictEqual(docs['anmeldeFreigaben/' + s.id].geheimHash, s.geheim);
  assert.ok(!('anmeldeFreigaben/ALT' in docs));

  // Noch nicht freigegeben
  await assert.rejects(call('WB', {aktion: 'abholen', id: s.id, geheim: s.geheim}), e => e.code === 'failed-precondition');
  // Handy gibt frei (das erledigt im Betrieb die Firestore-Regel)
  Object.assign(docs['anmeldeFreigaben/' + s.id], {status: 'freigegeben', freigegebenVon: 'ADMIN', freigegebenAm: Timestamp.fromMillis(now)});
  // Ohne Geheimnis (nur QR-Code fotografiert) gibt es nichts
  await assert.rejects(call('WB', {aktion: 'abholen', id: s.id, geheim: 'a'.repeat(64)}), e => e.code === 'not-found');
  // Anderes Gerät mit dem Geheimnis, aber anderem Konto
  await assert.rejects(call('FREMD', {aktion: 'abholen', id: s.id, geheim: s.geheim}), e => e.code === 'permission-denied');
  // Richtig abholen
  const a = await call('WB', {aktion: 'abholen', id: s.id, geheim: s.geheim});
  assert.strictEqual(a.token, 'TOKEN:ADMIN'); assert.ok(a.rueckkehr && a.rueckkehr.id); assert.strictEqual(a.name, 'Max');
  assert.strictEqual(docs['anmeldeFreigaben/' + s.id].status, 'verwendet');
  // Zweites Abholen geht nicht
  await assert.rejects(call('WB', {aktion: 'abholen', id: s.id, geheim: s.geheim}), e => e.code === 'failed-precondition');

  // Rückkehr zum Whiteboard-Konto, nur einmal
  const z = await call('ADMIN', {aktion: 'zurueck', id: a.rueckkehr.id, geheim: a.rueckkehr.geheim});
  assert.strictEqual(z.token, 'TOKEN:WB');
  await assert.rejects(call('ADMIN', {aktion: 'zurueck', id: a.rueckkehr.id, geheim: a.rueckkehr.geheim}), e => e.code === 'not-found');

  // V3.1.209: Konto vor Kennwort-Anmeldung merken und zurückkehren
  const m = await call('WB', {aktion: 'merken'});
  assert.ok(m.rueckkehr && m.rueckkehr.id);
  const zm = await call('ADMIN', {aktion: 'zurueck', id: m.rueckkehr.id, geheim: m.rueckkehr.geheim});
  assert.strictEqual(zm.token, 'TOKEN:WB');
  await assert.rejects(call('', {aktion: 'merken'}), e => e.code === 'unauthenticated');

  // Freigabe zu alt
  const s2 = await call('WB', {aktion: 'start'});
  Object.assign(docs['anmeldeFreigaben/' + s2.id], {status: 'freigegeben', freigegebenVon: 'ADMIN', freigegebenAm: Timestamp.fromMillis(now)});
  now += 4 * 60 * 1000;
  await assert.rejects(call('WB', {aktion: 'abholen', id: s2.id, geheim: s2.geheim}), e => e.code === 'deadline-exceeded');

  // Konto ohne Bearbeitungsrecht bekommt kein Token
  const s3 = await call('', {aktion: 'start'});
  Object.assign(docs['anmeldeFreigaben/' + s3.id], {status: 'freigegeben', freigegebenVon: 'NUR', freigegebenAm: Timestamp.fromMillis(now)});
  await assert.rejects(call('', {aktion: 'abholen', id: s3.id, geheim: s3.geheim}), e => e.code === 'permission-denied');

  // Öffentliches Whiteboard (ohne Konto): Token ohne Rückkehr-Schlüssel
  const s4 = await call('', {aktion: 'start'});
  Object.assign(docs['anmeldeFreigaben/' + s4.id], {status: 'freigegeben', freigegebenVon: 'MEMBER', freigegebenAm: Timestamp.fromMillis(now)});
  const a4 = await call('', {aktion: 'abholen', id: s4.id, geheim: s4.geheim});
  assert.strictEqual(a4.token, 'TOKEN:MEMBER'); assert.strictEqual(a4.rueckkehr, null);

  // Rückkehr-Schlüssel abgelaufen
  const s5 = await call('WB', {aktion: 'start'});
  Object.assign(docs['anmeldeFreigaben/' + s5.id], {status: 'freigegeben', freigegebenVon: 'ADMIN', freigegebenAm: Timestamp.fromMillis(now)});
  const a5 = await call('WB', {aktion: 'abholen', id: s5.id, geheim: s5.geheim});
  now += 13 * 60 * 60 * 1000;
  await assert.rejects(call('ADMIN', {aktion: 'zurueck', id: a5.rueckkehr.id, geheim: a5.rueckkehr.geheim}), e => e.code === 'deadline-exceeded');

  assert.strictEqual(_test.verwaltungsrecht({whiteboard: true, admin: false, tp: true}), false);
  assert.strictEqual(_test.verwaltungsrecht({licht: true}), false);                 // nur Licht → kein Verwaltungsmenü
  assert.strictEqual(_test.verwaltungsrecht({t: true, qrVerwaltung: false}), false); // ausdrücklich gesperrt
  assert.strictEqual(_test.verwaltungsrecht({qrVerwaltung: true}), true);
  assert.strictEqual(_test.verwaltungsrecht({t: true}), true);
  await assert.rejects(call('WB', {aktion: 'quatsch'}), e => e.code === 'invalid-argument');
  console.log('QR-Anmeldung: alle Tests bestanden');
})().catch(e => { console.error(e); process.exit(1); });
