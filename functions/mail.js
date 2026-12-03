'use strict';
// Versand von Rechnungen / Spendenbestätigungen per E-Mail über das Vereins-Postfach (world4you, SMTP).
// Nur für Administratoren. Kennwort als Secret SMTP_PASSWORT (nie im Code / Repository).
const {onCall, HttpsError} = require('firebase-functions/v2/https');
const {defineSecret} = require('firebase-functions/params');
const {getFirestore} = require('firebase-admin/firestore');

const SMTP_PASSWORT = defineSecret('SMTP_PASSWORT');
const ABSENDER = 'info@ec-wegscheid.de';
const KOPIE = 'm.stadler@ec-wegscheid.de';
const email = /^[^\s@<>,;]+@[^\s@<>,;]+\.[a-z]{2,}$/i;

function check(data) {
  const to = String(data?.to || '').trim();
  const subject = String(data?.subject || '').trim();
  const text = String(data?.text || '');
  const fileName = String(data?.fileName || '').trim();
  const pdf = String(data?.pdfBase64 || '');
  if (!email.test(to)) throw new HttpsError('invalid-argument', 'Ungültige Empfängeradresse.');
  if (!subject || subject.length > 200) throw new HttpsError('invalid-argument', 'Betreff fehlt oder ist zu lang.');
  if (text.length > 10000) throw new HttpsError('invalid-argument', 'Text ist zu lang.');
  if (!/^[\w.\-äöüÄÖÜß]+\.pdf$/.test(fileName)) throw new HttpsError('invalid-argument', 'Ungültiger Dateiname.');
  if (!pdf || pdf.length > 7_000_000 || !/^[A-Za-z0-9+/=]+$/.test(pdf)) throw new HttpsError('invalid-argument', 'PDF fehlt oder ist zu groß.');
  return {to, subject, text, fileName, pdf, receipt: data?.readReceipt !== false, copy: data?.copy !== false};
}

exports.ecwMailVersand = onCall({region: 'europe-west3', maxInstances: 1, secrets: [SMTP_PASSWORT]}, async request => {
  const uid = request.auth?.uid;
  if (!uid) throw new HttpsError('unauthenticated', 'Bitte anmelden.');
  const profile = await getFirestore().doc('users/' + uid).get();
  if (profile.data()?.admin !== true) throw new HttpsError('permission-denied', 'Nur Administratoren dürfen E-Mails versenden.');
  if (request.data?.action === 'status') return {ok: true, absender: ABSENDER, kopie: KOPIE, passwort: !!SMTP_PASSWORT.value()};
  const m = check(request.data);
  if (!SMTP_PASSWORT.value()) throw new HttpsError('failed-precondition', 'Das Kennwort für das Vereins-Postfach ist noch nicht hinterlegt.');
  const nodemailer = require('nodemailer');
  const transport = nodemailer.createTransport({host: 'smtp.world4you.com', port: 587, secure: false, requireTLS: true, auth: {user: ABSENDER, pass: SMTP_PASSWORT.value()}});
  try {
    const info = await transport.sendMail({
      from: {name: 'EC Wegscheid', address: ABSENDER},
      to: m.to,
      bcc: m.copy ? KOPIE : undefined,
      replyTo: ABSENDER,
      subject: m.subject,
      text: m.text,
      attachments: [{filename: m.fileName, content: Buffer.from(m.pdf, 'base64'), contentType: 'application/pdf'}],
      headers: m.receipt ? {'Disposition-Notification-To': ABSENDER, 'Return-Receipt-To': ABSENDER} : {}
    });
    await getFirestore().collection('mailProtokoll').add({an: m.to, betreff: m.subject, datei: m.fileName, von: uid, zeit: new Date().toISOString(), id: info.messageId || ''});
    return {ok: true, id: info.messageId || ''};
  } catch (e) {
    if (e instanceof HttpsError) throw e;
    console.error('Mailversand', e?.code, e?.response);
    throw new HttpsError('unavailable', 'Versand fehlgeschlagen: ' + (e?.response || e?.message || 'unbekannter Fehler'));
  }
});
