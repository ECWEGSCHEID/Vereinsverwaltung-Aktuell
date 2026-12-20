'use strict';
// V3.1.254: Smartphone-Konto für ein Mitglied der Spielerliste direkt aus der Verwaltung anlegen
// (bisher nur mit tools/ecw_smartphone_konten_spark.py über gcloud).
//
// Gleiche Regeln wie beim Werkzeug:
//  - Kennung (alias) = erste 32 Zeichen von SHA-256("ecw-mobile-v1:" + Name klein, Leerzeichen vereinfacht)
//  - Konto-UID ecw-mobile-<alias>, Anmeldeadresse <alias>@login.ec-wegscheid.de, Zufallskennwort
//    (das Mitglied setzt sein Kennwort danach über den Aktivierungslink)
//  - Eintrag {name, alias} im Anmeldeverzeichnis smartphoneAnmeldung/mitglieder
//
// Aktionen (nur Administratoren):
//  pruefen {name}            → {vorhanden, verwaist: [Namen im Verzeichnis, die nicht mehr in der Spielerliste stehen]}
//  anlegen {name, ersetzt?}  → legt Konto + Verzeichniseintrag an. Mit „ersetzt“ wird ein verwaister
//                              Eintrag (z. B. alte Schreibweise) ersetzt und dessen Konto gesperrt.
const {onCall, HttpsError} = require('firebase-functions/v2/https');
const {getFirestore} = require('firebase-admin/firestore');
const {getAuth} = require('firebase-admin/auth');
const {randomBytes, createHash} = require('node:crypto');

const DOMAIN = 'login.ec-wegscheid.de';
const VERZEICHNIS = 'smartphoneAnmeldung/mitglieder';
const SPIELER = 'appSettings/playerList';

const schluessel = n => String(n || '').trim().replace(/\s+/g, ' ').toLowerCase();
const sauber = n => String(n || '').trim().replace(/\s+/g, ' ');
const aliasFuer = n => createHash('sha256').update('ecw-mobile-v1:' + schluessel(n)).digest('hex').slice(0, 32);

async function istAdmin(db, uid) {
  if (!uid) return false;
  const p = await db.doc('users/' + uid).get();
  return p.exists && p.data().admin === true;
}

function eintraege(doc) {
  const m = doc.exists ? doc.data().members : [];
  return Array.isArray(m) ? m.filter(e => e && typeof e.name === 'string' && /^[a-f0-9]{32}$/.test(e.alias || '')) : [];
}

async function handle(request, deps = {}) {
  const db = deps.db || getFirestore(), auth = deps.auth || getAuth();
  const data = request.data || {};
  if (!(await istAdmin(db, request.auth?.uid))) {
    throw new HttpsError('permission-denied', 'Nur Administratoren dürfen Smartphone-Konten anlegen.');
  }
  const name = sauber(data.name);
  if (!name || name.length > 80) throw new HttpsError('invalid-argument', 'Name fehlt.');

  const [liste, verzeichnis] = await db.getAll(db.doc(SPIELER), db.doc(VERZEICHNIS));
  const spieler = (liste.exists && Array.isArray(liste.data().players) ? liste.data().players : []).map(sauber);
  const spielerSet = new Set(spieler.map(schluessel));
  const mitglieder = eintraege(verzeichnis);
  const verwaist = mitglieder.map(e => e.name).filter(n => !spielerSet.has(schluessel(n)));
  const vorhanden = mitglieder.some(e => schluessel(e.name) === schluessel(name));

  if (data.aktion === 'pruefen') return {vorhanden, verwaist};
  if (data.aktion !== 'anlegen') throw new HttpsError('invalid-argument', 'Unbekannte Aktion.');

  if (spieler.filter(n => n === name).length !== 1) {
    throw new HttpsError('failed-precondition', `„${name}“ steht nicht genau einmal in der Spielerliste.`);
  }
  if (vorhanden) throw new HttpsError('already-exists', `Für „${name}“ gibt es bereits ein Smartphone-Konto.`);
  const ersetzt = data.ersetzt ? sauber(data.ersetzt) : '';
  if (ersetzt && !verwaist.includes(ersetzt)) {
    throw new HttpsError('failed-precondition', `„${ersetzt}“ ist kein verwaister Eintrag im Anmeldeverzeichnis.`);
  }

  const alias = aliasFuer(name), uid = 'ecw-mobile-' + alias, email = alias + '@' + DOMAIN;
  if (mitglieder.some(e => e.alias === alias)) throw new HttpsError('already-exists', 'Die Kennung ist bereits vergeben.');

  // Konto anlegen oder ein vorhandenes, passendes Konto übernehmen
  let konto = null;
  try { konto = await auth.getUser(uid); } catch (e) { if (e.code !== 'auth/user-not-found') throw e; }
  if (konto) {
    if (konto.email !== email) throw new HttpsError('failed-precondition', 'Ein Konto mit dieser Kennung hat eine andere Anmeldeadresse.');
    if (konto.disabled || konto.displayName !== name) await auth.updateUser(uid, {disabled: false, displayName: name});
  } else {
    await auth.createUser({uid, email, displayName: name, password: 'Aa1!' + randomBytes(24).toString('base64url')});
  }

  // Verzeichnis in einer Transaktion ändern (gleichzeitige Änderungen werden nicht überschrieben)
  let altAlias = '';
  await db.runTransaction(async t => {
    const [doc] = await t.getAll(db.doc(VERZEICHNIS));
    const aktuell = doc.exists && Array.isArray(doc.data().members) ? doc.data().members.slice() : [];
    if (aktuell.some(e => e && (schluessel(e.name) === schluessel(name) || e.alias === alias))) {
      throw new HttpsError('already-exists', `Für „${name}“ gibt es bereits ein Smartphone-Konto.`);
    }
    const neu = {name, alias};
    if (ersetzt) {
      const i = aktuell.findIndex(e => e && e.name === ersetzt);
      if (i < 0) throw new HttpsError('aborted', 'Das Anmeldeverzeichnis wurde zwischenzeitlich geändert.');
      altAlias = aktuell[i].alias || '';
      aktuell[i] = neu;
    } else aktuell.push(neu);
    t.set(db.doc(VERZEICHNIS), {members: aktuell}, {merge: true});
  });

  // Konto der alten Schreibweise sperren (nicht löschen)
  if (altAlias && /^[a-f0-9]{32}$/.test(altAlias) && altAlias !== alias) {
    try { await auth.updateUser('ecw-mobile-' + altAlias, {disabled: true}); } catch (e) { /* altes Konto fehlt */ }
  }
  return {ok: true, uid, ersetzt: ersetzt || null};
}

exports.ecwSmartphoneKonto = onCall({region: 'europe-west3', maxInstances: 1}, request => handle(request));
exports._test = {handle, aliasFuer};
