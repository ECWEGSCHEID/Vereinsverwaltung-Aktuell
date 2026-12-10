'use strict';
// Sicherungsstatus für das Verwaltungsmenü (ecwSicherungsstatus). Nur für Administratoren.
// Hauptquelle: die wöchentliche Export-Sicherung (Cloud-Run-Job ecw-weekly-backup, Sonntag 03:00)
// im Bucket ecw-firebase-backup-558472054725, Ordner „Automatisch/JJJJ-MM-TT_hh-mm-ss_xxxx/“ (Zeit in UTC).
// Zusätzlich, falls eingerichtet: geplante Firestore-Sicherungen (Notfallwiederherstellung) –
// dafür braucht das Dienstkonto „Cloud Datastore Backups Viewer“; fehlt sie, wird das nur übersprungen.
const {onCall, HttpsError} = require('firebase-functions/v2/https');
const {getFirestore} = require('firebase-admin/firestore');
const {applicationDefault} = require('firebase-admin/app');

const PROJECT = process.env.GCLOUD_PROJECT || process.env.GOOGLE_CLOUD_PROJECT || 'ec-wegscheid-verwaltung-neu';
const API = 'https://firestore.googleapis.com/v1/projects/' + PROJECT;
const BUCKET = 'ecw-firebase-backup-558472054725', EXPORT_PREFIX = 'Automatisch/';
const GCS = 'https://storage.googleapis.com/storage/v1/b/' + BUCKET + '/o?delimiter=%2F&prefix=' + encodeURIComponent(EXPORT_PREFIX);

async function nurAdmin(request) {
  const uid = request.auth?.uid;
  if (!uid) throw new HttpsError('unauthenticated', 'Bitte in der Vereinsverwaltung anmelden.');
  const db = getFirestore();
  const [snap] = await db.getAll(db.doc('users/' + uid));
  if (snap.data()?.admin !== true) throw new HttpsError('permission-denied', 'Nur für Administratoren.');
}

async function holen(pfad, token, fetchFn) {
  const res = await fetchFn(/^https:/.test(pfad) ? pfad : API + pfad, {headers: {Authorization: 'Bearer ' + token}});
  if (res.status === 403) {
    throw new HttpsError('permission-denied',
      /storage\.googleapis/.test(pfad)
        ? 'Das Dienstkonto der Server-Funktion darf den Sicherungs-Speicher ' + BUCKET + ' nicht lesen.'
        : 'Das Dienstkonto der Server-Funktion darf die Firestore-Sicherungen nicht lesen.');
  }
  if (!res.ok) throw new HttpsError('unavailable', 'Google Cloud antwortet mit Fehler ' + res.status + '.');
  return res.json();
}

// Export-Ordner „Automatisch/2026-12-06_02-00-28_a87fc29e/“ → ISO-Zeit (UTC)
function exportZeiten(prefixes) {
  return (prefixes || []).map(p => String(p).slice(EXPORT_PREFIX.length).match(/^(\d{4}-\d{2}-\d{2})_(\d{2})-(\d{2})-(\d{2})_/))
    .filter(Boolean).map(m => m[1] + 'T' + m[2] + ':' + m[3] + ':' + m[4] + 'Z').sort().reverse();
}

// Reine Auswertung (auch für die Tests): neueste fertige Firestore-Sicherung und Zeitplan.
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
  const ergebnis = {zeitplan: [], anzahl: 0, letzte: null, inArbeit: false};
  // 1. Wöchentlicher Export (eigene Sicherung) – Hauptquelle
  const ex = exportZeiten((await holen(GCS, token, fetchFn)).prefixes);
  if (ex.length) {
    ergebnis.zeitplan.push({rhythmus: 'wöchentlich (So 03:00)', tag: 'SUNDAY', aufbewahrung: ''});
    ergebnis.anzahl = ex.length;
    ergebnis.letzte = {zeit: ex[0], ablauf: ''};
  }
  // 2. Geplante Firestore-Sicherungen, falls vorhanden (ohne Berechtigung nur übersprungen)
  try {
    const [b, s] = await Promise.all([
      holen('/locations/-/backups', token, fetchFn),
      holen('/databases/(default)/backupSchedules', token, fetchFn),
    ]);
    const fs = auswerten(b.backups, s.backupSchedules);
    ergebnis.zeitplan.push(...fs.zeitplan);
    ergebnis.anzahl += fs.anzahl;
    ergebnis.inArbeit = fs.inArbeit;
    if (fs.letzte && (!ergebnis.letzte || fs.letzte.zeit > ergebnis.letzte.zeit)) ergebnis.letzte = fs.letzte;
  } catch (e) { /* Firestore-Sicherungen optional */ }
  return ergebnis;
}

exports.ecwSicherungsstatus = onCall({region: 'europe-west3', maxInstances: 1}, request => status(request));
exports._test = {auswerten, status, exportZeiten};
