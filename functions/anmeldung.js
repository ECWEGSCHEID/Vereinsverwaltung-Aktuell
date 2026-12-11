'use strict';
// V3.1.208: Verwaltungsmenü am Whiteboard per QR-Code und Handy öffnen (ecwQrAnmeldung).
//
// Ablauf:
//  1. aktion 'start'   – das Whiteboard bekommt eine Anfrage-ID (steht im QR-Code) und ein Geheimnis
//                        (bleibt im Whiteboard, nur dessen SHA-256 wird gespeichert).
//  2. Handy            – ein angemeldeter Benutzer bestätigt mit Fingerabdruck und setzt in
//                        anmeldeFreigaben/<id> status 'freigegeben' (Firestore-Regeln).
//  3. aktion 'abholen' – das Whiteboard legt ID + Geheimnis vor und erhält ein Anmelde-Token für
//                        genau diesen Benutzer. Die Anfrage wird dabei verbraucht.
//                        War das Whiteboard mit einem Konto angemeldet (Informationssystem), gibt es
//                        zusätzlich einen Rückkehr-Schlüssel (12 Stunden gültig).
//  4. aktion 'zurueck' – Rückkehr-Schlüssel gegen ein Anmelde-Token für das Whiteboard-Konto tauschen.
// Wer am Whiteboard nur den QR-Code fotografiert, kann damit nichts anfangen: ohne das Geheimnis
// gibt es kein Token.
const {onCall, HttpsError} = require('firebase-functions/v2/https');
const {getFirestore, Timestamp} = require('firebase-admin/firestore');
const {getAuth} = require('firebase-admin/auth');
const {randomBytes, createHash, timingSafeEqual} = require('node:crypto');

const ANFRAGE_GUELTIG_MS = 10 * 60 * 1000;   // QR-Code / Anfrage
const ABHOLEN_MS = 3 * 60 * 1000;            // Zeit zwischen Freigabe am Handy und Abholen
const RUECKKEHR_MS = 12 * 60 * 60 * 1000;
const ZEICHEN = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
const ID = /^[A-Za-z0-9]{20}$/, GEHEIM = /^[a-f0-9]{64}$/;

const neueId = () => Array.from(randomBytes(20), b => ZEICHEN[b % 62]).join('');
const sha = s => createHash('sha256').update(String(s)).digest('hex');
function gleich(a, b) {
  const x = Buffer.from(String(a)), y = Buffer.from(String(b));
  return x.length === y.length && timingSafeEqual(x, y);
}
const ms = t => (t && typeof t.toMillis === 'function') ? t.toMillis() : NaN;

// Darf dieser Benutzer das Verwaltungsmenü per Handy öffnen? Administrator, ausdrücklich freigegeben
// (qrVerwaltung) oder – solange nicht ausdrücklich gesperrt – mindestens ein Bearbeitungsrecht.
// Das Recht „licht“ (nur Lichtsteuerung freigeben) zählt nicht. Kein reines Whiteboard-Konto.
// Gleiche Regel wie ecwQrVerwaltungErlaubt (Benutzerverwaltung) und licht-freigabe.html.
const KEINE_RECHTE = ['whiteboard', 'licht', 'qrVerwaltung', 'admin'];
function verwaltungsrecht(p) {
  if (!p || p.whiteboard === true) return false;
  if (p.admin === true || p.qrVerwaltung === true) return true;
  return p.qrVerwaltung !== false
    && Object.entries(p).some(([k, v]) => v === true && !/View$/.test(k) && !KEINE_RECHTE.includes(k));
}

async function handle(request, deps = {}) {
  const db = deps.db || getFirestore(), auth = deps.auth || getAuth(), jetzt = (deps.now || Date.now)();
  const data = request.data || {}, aufrufer = request.auth?.uid || '';
  const aktion = data.aktion;

  if (aktion === 'start') {
    const id = neueId(), geheim = randomBytes(32).toString('hex');
    await db.doc('anmeldeFreigaben/' + id).set({
      status: 'wartet', erstellt: Timestamp.fromMillis(jetzt), geheimHash: sha(geheim), whiteboardUid: aufrufer,
    });
    // Alte, nicht abgeholte Anfragen aufräumen (höchstens 20 pro Aufruf).
    try {
      const alt = await db.collection('anmeldeFreigaben').where('erstellt', '<', Timestamp.fromMillis(jetzt - 60 * 60 * 1000)).limit(20).get();
      await Promise.all(alt.docs.map(d => d.ref.delete()));
    } catch (_) { /* Aufräumen ist nicht entscheidend */ }
    return {id, geheim, gueltigMs: ANFRAGE_GUELTIG_MS};
  }

  if (aktion === 'abholen') {
    if (!ID.test(data.id || '') || !GEHEIM.test(data.geheim || '')) throw new HttpsError('invalid-argument', 'Ungültige Anfrage.');
    const ref = db.doc('anmeldeFreigaben/' + data.id);
    const uid = await db.runTransaction(async tx => {
      const snap = await tx.get(ref);
      const d = snap.exists ? snap.data() : null;
      if (!d || !gleich(d.geheimHash, sha(data.geheim))) throw new HttpsError('not-found', 'QR-Code abgelaufen – bitte neu starten.');
      if ((d.whiteboardUid || '') !== aufrufer) throw new HttpsError('permission-denied', 'Diese Anfrage gehört zu einem anderen Gerät.');
      if (d.status !== 'freigegeben') throw new HttpsError('failed-precondition', 'Noch nicht am Handy freigegeben.');
      if (!(jetzt - ms(d.erstellt) <= ANFRAGE_GUELTIG_MS) || !(Math.abs(jetzt - ms(d.freigegebenAm)) <= ABHOLEN_MS)) {
        throw new HttpsError('deadline-exceeded', 'Freigabe abgelaufen – bitte neu starten.');
      }
      tx.update(ref, {status: 'verwendet'});
      return d.freigegebenVon;
    });
    const profil = (await db.doc('users/' + uid).get()).data();
    if (!verwaltungsrecht(profil)) throw new HttpsError('permission-denied', 'Dieses Konto darf das Verwaltungsmenü nicht öffnen.');
    const token = await auth.createCustomToken(uid);
    let rueckkehr = null;
    if (aufrufer) {
      const rid = neueId(), rg = randomBytes(32).toString('hex');
      await db.doc('anmeldeRueckkehr/' + rid).set({uid: aufrufer, geheimHash: sha(rg), ablauf: Timestamp.fromMillis(jetzt + RUECKKEHR_MS)});
      rueckkehr = {id: rid, geheim: rg};
    }
    return {token, rueckkehr, name: String(profil?.name || '')};
  }

  // V3.1.209: vor einer Kennwort-Anmeldung am selben Gerät einen Rückkehr-Schlüssel für das aktuelle Konto ausgeben.
  if (aktion === 'merken') {
    if (!aufrufer) throw new HttpsError('unauthenticated', 'Nicht angemeldet.');
    const rid = neueId(), rg = randomBytes(32).toString('hex');
    await db.doc('anmeldeRueckkehr/' + rid).set({uid: aufrufer, geheimHash: sha(rg), ablauf: Timestamp.fromMillis(jetzt + RUECKKEHR_MS)});
    return {rueckkehr: {id: rid, geheim: rg}};
  }

  if (aktion === 'zurueck') {
    if (!ID.test(data.id || '') || !GEHEIM.test(data.geheim || '')) throw new HttpsError('invalid-argument', 'Ungültiger Rückkehr-Schlüssel.');
    const ref = db.doc('anmeldeRueckkehr/' + data.id);
    const uid = await db.runTransaction(async tx => {
      const snap = await tx.get(ref);
      const d = snap.exists ? snap.data() : null;
      if (!d || !gleich(d.geheimHash, sha(data.geheim))) throw new HttpsError('not-found', 'Rückkehr-Schlüssel unbekannt.');
      tx.delete(ref);
      if (!(ms(d.ablauf) > jetzt)) throw new HttpsError('deadline-exceeded', 'Rückkehr-Schlüssel abgelaufen.');
      return d.uid;
    });
    return {token: await auth.createCustomToken(uid)};
  }

  throw new HttpsError('invalid-argument', 'Unbekannte Aktion.');
}

exports.ecwQrAnmeldung = onCall({region: 'europe-west3', maxInstances: 2}, request => handle(request));
exports._test = {handle, verwaltungsrecht, sha};
