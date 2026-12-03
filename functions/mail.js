'use strict';
// E-Mail-Versand über die Vereins-Postfächer bei world4you (SMTP, smtp.world4you.com:587 STARTTLS).
//  - ecwMailVersand:   Rechnungen / Spendenbestätigungen von info@ec-wegscheid.de
//  - ecwTurnierMail:   Turniereinladungen von turniereinladungen@ec-wegscheid.de (je Empfänger eine eigene Mail)
// Nur für Administratoren. Kennwörter als Secrets (nie im Code / Repository).
const {onCall, HttpsError} = require('firebase-functions/v2/https');
const {defineSecret} = require('firebase-functions/params');
const {getFirestore} = require('firebase-admin/firestore');

const SMTP_PASSWORT = defineSecret('SMTP_PASSWORT');
const SMTP_PASSWORT_TURNIER = defineSecret('SMTP_PASSWORT_TURNIER');
const KOPIE = 'm.stadler@ec-wegscheid.de';
const email = /^[^\s@<>,;]+@[^\s@<>,;]+\.[a-z]{2,}$/i;

function content(data) {
  const subject = String(data?.subject || '').trim();
  const text = String(data?.text || '');
  const fileName = String(data?.fileName || '').trim();
  const pdf = String(data?.pdfBase64 || '');
  if (!subject || subject.length > 200) throw new HttpsError('invalid-argument', 'Betreff fehlt oder ist zu lang.');
  if (text.length > 10000) throw new HttpsError('invalid-argument', 'Text ist zu lang.');
  if (!/^[\w.\-äöüÄÖÜß]+\.pdf$/.test(fileName)) throw new HttpsError('invalid-argument', 'Ungültiger Dateiname.');
  if (!pdf || pdf.length > 7_000_000 || !/^[A-Za-z0-9+/=]+$/.test(pdf)) throw new HttpsError('invalid-argument', 'PDF fehlt oder ist zu groß.');
  return {subject, text, fileName, pdf, receipt: data?.readReceipt !== false, copy: data?.copy !== false};
}

async function admin(request) {
  const uid = request.auth?.uid;
  if (!uid) throw new HttpsError('unauthenticated', 'Bitte anmelden.');
  const profile = await getFirestore().doc('users/' + uid).get();
  if (profile.data()?.admin !== true) throw new HttpsError('permission-denied', 'Nur Administratoren dürfen E-Mails versenden.');
  return uid;
}

function transport(user, pass) {
  const nodemailer = require('nodemailer');
  return nodemailer.createTransport({host: 'smtp.world4you.com', port: 587, secure: false, requireTLS: true, auth: {user, pass}, pool: true, maxConnections: 1});
}

function message(from, name, to, m, bcc) {
  return {
    from: {name, address: from}, to, bcc: bcc || undefined, replyTo: from, subject: m.subject, text: m.text,
    attachments: [{filename: m.fileName, content: Buffer.from(m.pdf, 'base64'), contentType: 'application/pdf'}],
    headers: m.receipt ? {'Disposition-Notification-To': from, 'Return-Receipt-To': from} : {}
  };
}

const fail = e => (e instanceof HttpsError ? e : new HttpsError('unavailable', 'Versand fehlgeschlagen: ' + (e?.response || e?.message || 'unbekannter Fehler')));

exports.ecwMailVersand = onCall({region: 'europe-west3', maxInstances: 1, secrets: [SMTP_PASSWORT]}, async request => {
  const uid = await admin(request);
  const ABSENDER = 'info@ec-wegscheid.de';
  if (request.data?.action === 'status') return {ok: true, absender: ABSENDER, kopie: KOPIE, passwort: !!SMTP_PASSWORT.value()};
  const to = String(request.data?.to || '').trim();
  if (!email.test(to)) throw new HttpsError('invalid-argument', 'Ungültige Empfängeradresse.');
  const m = content(request.data);
  if (!SMTP_PASSWORT.value()) throw new HttpsError('failed-precondition', 'Das Kennwort für info@ec-wegscheid.de ist noch nicht hinterlegt.');
  try {
    const info = await transport(ABSENDER, SMTP_PASSWORT.value()).sendMail(message(ABSENDER, 'EC Wegscheid', to, m, m.copy && KOPIE));
    await getFirestore().collection('mailProtokoll').add({an: to, betreff: m.subject, datei: m.fileName, absender: ABSENDER, von: uid, zeit: new Date().toISOString(), id: info.messageId || ''});
    return {ok: true, id: info.messageId || ''};
  } catch (e) { console.error('Mailversand', e?.code, e?.response); throw fail(e); }
});

// Turniereinladungen: höchstens 25 Empfänger je Aufruf (die Seite schickt größere Listen in Teilen),
// jede Adresse erhält eine eigene Nachricht – keine Empfänger sehen andere Vereine.
exports.ecwTurnierMail = onCall({region: 'europe-west3', maxInstances: 1, timeoutSeconds: 300, secrets: [SMTP_PASSWORT_TURNIER]}, async request => {
  const uid = await admin(request);
  const ABSENDER = 'turniereinladungen@ec-wegscheid.de';
  if (request.data?.action === 'status') return {ok: true, absender: ABSENDER, kopie: KOPIE, passwort: !!SMTP_PASSWORT_TURNIER.value()};
  const list = [...new Set((Array.isArray(request.data?.to) ? request.data.to : []).map(x => String(x || '').trim().toLowerCase()))];
  if (!list.length || list.length > 25 || list.some(x => !email.test(x))) throw new HttpsError('invalid-argument', 'Empfängerliste ungültig (1 bis 25 gültige Adressen).');
  const m = content(request.data);
  if (!SMTP_PASSWORT_TURNIER.value()) throw new HttpsError('failed-precondition', 'Das Kennwort für turniereinladungen@ec-wegscheid.de ist noch nicht hinterlegt.');
  const t = transport(ABSENDER, SMTP_PASSWORT_TURNIER.value());
  const results = [];
  for (const [i, to] of list.entries()) {
    try {
      const info = await t.sendMail(message(ABSENDER, 'EC Wegscheid – Turniereinladung', to, m, m.copy && i === 0 && KOPIE));
      results.push({to, ok: true, id: info.messageId || ''});
    } catch (e) {
      console.error('Turniermail', to, e?.code, e?.response);
      results.push({to, ok: false, fehler: String(e?.response || e?.message || 'Fehler').slice(0, 200)});
      if (e?.code === 'EAUTH' || e?.code === 'ECONNECTION') break;
    }
    await new Promise(r => setTimeout(r, 400));
  }
  t.close();
  await getFirestore().collection('mailProtokoll').add({art: 'turniereinladung', turnier: String(request.data?.turnier || '').slice(0, 120), betreff: m.subject, datei: m.fileName, absender: ABSENDER, von: uid, zeit: new Date().toISOString(), ergebnisse: results});
  if (!results.some(r => r.ok)) throw new HttpsError('unavailable', 'Versand fehlgeschlagen: ' + (results[0]?.fehler || 'unbekannter Fehler'));
  return {ok: true, results};
});
