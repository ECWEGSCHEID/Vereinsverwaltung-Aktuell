// Tests für ecwSmartphoneKonto mit nachgebauter Datenbank und Anmeldung.
// Aufruf: node functions/test/smartphone-konto.js
const Module = require('module'), assert = require('assert'), path = require('path');
class HttpsError extends Error { constructor(code, msg) { super(msg); this.code = code; } }
const mocks = {
  'firebase-functions/v2/https': {HttpsError, onCall: (o, f) => f},
  'firebase-admin/firestore': {getFirestore: () => null},
  'firebase-admin/auth': {getAuth: () => null},
};
const orig = Module._load; Module._load = function (r, ...a) { return mocks[r] ?? orig.call(this, r, ...a); };
const {_test: {handle, aliasFuer}} = require(path.join(__dirname, '..', 'smartphone-konto.js'));

const docs = {}, konten = {};
const snap = p => ({exists: p in docs, data: () => JSON.parse(JSON.stringify(docs[p]))});
const db = {
  doc: p => ({p, get: async () => snap(p)}),
  getAll: async (...r) => r.map(x => snap(x.p)),
  runTransaction: async fn => { const w = []; await fn({getAll: async (...r) => r.map(x => snap(x.p)), set: (r, d) => w.push([r.p, d])});
    for (const [p, d] of w) docs[p] = {...(docs[p] || {}), ...d}; },
};
const auth = {
  getUser: async uid => { if (!konten[uid]) { const e = Error('x'); e.code = 'auth/user-not-found'; throw e; } return konten[uid]; },
  createUser: async u => { konten[u.uid] = {...u, disabled: false}; },
  updateUser: async (uid, d) => { if (!konten[uid]) { const e = Error('x'); e.code = 'auth/user-not-found'; throw e; } Object.assign(konten[uid], d); },
};
const call = (uid, data) => handle({auth: {uid}, data}, {db, auth});
const fehler = async (p, code) => { try { await p; } catch (e) { assert.strictEqual(e.code, code, e.message); return; } assert.fail('kein Fehler: ' + code); };

(async () => {
  assert.strictEqual(aliasFuer('Exempel  Matthias'), 'eaad9d1dee40c65d24f99ac16e4fd7ca');
  docs['users/ADMIN'] = {admin: true}; docs['users/M'] = {admin: false};
  docs['appSettings/playerList'] = {players: ['Exempel Mathias', 'Neu Anna', 'Alt Bert']};
  const altAlias = aliasFuer('Exempel Matthias');
  docs['smartphoneAnmeldung/mitglieder'] = {members: [{name: 'Exempel Matthias', alias: altAlias}, {name: 'Alt Bert', alias: aliasFuer('Alt Bert')}], andere: 1};
  konten['ecw-mobile-' + altAlias] = {email: altAlias + '@login.ec-wegscheid.de', displayName: 'Exempel Matthias', disabled: false};

  await fehler(call('M', {aktion: 'pruefen', name: 'Neu Anna'}), 'permission-denied');
  await fehler(call(undefined, {aktion: 'pruefen', name: 'Neu Anna'}), 'permission-denied');

  let r = await call('ADMIN', {aktion: 'pruefen', name: 'Exempel Mathias'});
  assert.deepStrictEqual(r, {vorhanden: false, verwaist: ['Exempel Matthias']});
  assert.strictEqual((await call('ADMIN', {aktion: 'pruefen', name: 'Alt Bert'})).vorhanden, true);

  await fehler(call('ADMIN', {aktion: 'anlegen', name: 'Fremd Xaver'}), 'failed-precondition');
  await fehler(call('ADMIN', {aktion: 'anlegen', name: 'Alt Bert'}), 'already-exists');
  await fehler(call('ADMIN', {aktion: 'anlegen', name: 'Neu Anna', ersetzt: 'Alt Bert'}), 'failed-precondition');

  // Neues Mitglied ohne Ersatz
  r = await call('ADMIN', {aktion: 'anlegen', name: 'Neu Anna'});
  const anna = 'ecw-mobile-' + aliasFuer('Neu Anna');
  assert.strictEqual(r.uid, anna);
  assert.strictEqual(konten[anna].email, aliasFuer('Neu Anna') + '@login.ec-wegscheid.de');
  assert.ok(docs['smartphoneAnmeldung/mitglieder'].members.some(e => e.name === 'Neu Anna'));
  assert.strictEqual(docs['smartphoneAnmeldung/mitglieder'].andere, 1);

  // Alte Schreibweise ersetzen: neuer Eintrag an gleicher Stelle, altes Konto gesperrt
  r = await call('ADMIN', {aktion: 'anlegen', name: 'Exempel Mathias', ersetzt: 'Exempel Matthias'});
  const m = docs['smartphoneAnmeldung/mitglieder'].members;
  assert.deepStrictEqual(m[0], {name: 'Exempel Mathias', alias: aliasFuer('Exempel Mathias')});
  assert.ok(!m.some(e => e.name === 'Exempel Matthias'));
  assert.strictEqual(konten['ecw-mobile-' + altAlias].disabled, true);
  assert.strictEqual(konten['ecw-mobile-' + aliasFuer('Exempel Mathias')].displayName, 'Exempel Mathias');
  await fehler(call('ADMIN', {aktion: 'anlegen', name: 'Exempel Mathias'}), 'already-exists');
  console.log('ecwSmartphoneKonto: alle Tests bestanden');
})().catch(e => { console.error(e); process.exit(1); });
