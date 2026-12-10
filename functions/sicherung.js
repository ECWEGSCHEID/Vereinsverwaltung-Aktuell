'use strict';
// Sicherungsstatus für das Verwaltungsmenü (ecwSicherungsstatus).
// Liest die geplanten Firestore-Cloud-Sicherungen (Google Cloud, Notfallwiederherstellung) und gibt
// Zeitplan und letzte Sicherung zurück. Nur für Administratoren der Vereinsverwaltung.
// Das Dienstkonto der Funktion braucht die Rolle „Cloud Datastore Backups Viewer“
// (roles/datastore.backupsViewer), sonst kommt „permission-denied“ mit Hinweis zurück.
const {onCall, HttpsError} = require('firebase-functions/v2/https');
const {getFirestore} = require('firebase-admin/firestore');
const {applicationDefault} = require('firebase-admin/app');

const PROJECT = process.env.GCLOUD_PROJECT || process.env.GOOGLE_CLOUD_PROJECT || 'ec-wegscheid-verwaltung-neu';
const API = 'https://firestore.googleapis.com/v1/projects/' + PROJECT;

async function nurAdmin(request) {
  const uid = request.auth?.uid;
  if (!uid) throw new HttpsError('unauthenticated', 'Bitte in der Vereinsverwaltung anmelden.');
  const db = getFirestore();
  const [snap] = await db.getAll(db.doc('users/' + uid));
  if (snap.data()?.admin !== true) throw new HttpsError('permission-denied', 'Nur für Administratoren.');
}

async function holen(pfad, token, fetchFn) {
  const res = await fetchFn(API + pfad, {headers: {Authorization: 'Bearer ' + token}});
  if (res.status === 403) {
    throw new HttpsError('permission-denied',
      'Das Dienstkonto der Server-Funktion darf die Cloud-Sicherungen nicht lesen (Rolle „Cloud Datastore Backups Viewer“ fehlt).');
  }
  if (!res.ok) throw new HttpsError('unavailable', 'Google Cloud antwortet mit Fehler ' + res.status + '.');
  return res.json();
}

// Reine Auswertung (auch für die Tests): neueste fertige Sicherung und Zeitplan.
function auswerten(backups, schedules) {
  const liste = (backups || []).filter(b => b && b.snapshotTime)
    .sort((a, b) => String(b.snapshotTime).localeCompare(String(a.snapshotTime)));
  const fertig = liste.filter(b => b.state === 'READY');
  const zeitplan = (schedules || []).map(s => ({
    rhythmus: s.dailyRecurrence ? 'täglich' : s.weeklyRecurrence ? 'wöchentlich' : 'unbekannt',
    tag: s.weeklyRecurrence?.day || '',
    aufbewahrung: s.retention || '',
  }));
  return {
    zeitplan,
    anzahl: fertig.length,
    letzte: fertig[0] ? {zeit: fertig[0].snapshotTime, ablauf: fertig[0].expireTime || ''} : null,
    inArbeit: liste.some(b => b.state === 'CREATING'),
  };
}

async function status(request, deps = {}) {
  await nurAdmin(request);
  const fetchFn = deps.fetch || fetch;
  const token = deps.token || (await applicationDefault().getAccessToken()).access_token;
  const [b, s] = await Promise.all([
    holen('/locations/-/backups', token, fetchFn),
    holen('/databases/(default)/backupSchedules', token, fetchFn),
  ]);
  return auswerten(b.backups, s.backupSchedules);
}

exports.ecwSicherungsstatus = onCall({region: 'europe-west3', maxInstances: 1}, request => status(request));
exports._test = {auswerten, status};
