'use strict';
// Sicherungsstatus für das Verwaltungsmenü (ecwSicherungsstatus). Nur für Administratoren.
// Hauptquelle: die wöchentliche Export-Sicherung (Cloud-Run-Job ecw-weekly-backup, Sonntag 03:00)
// im Bucket ecw-firebase-backup-558472054725, Ordner „Automatisch/JJJJ-MM-TT_hh-mm-ss_xxxx/“ (Zeit in UTC).
// Zusätzlich, falls eingerichtet: geplante Firestore-Sicherungen (Notfallwiederherstellung) –
// dafür braucht das Dienstkonto „Cloud Datastore Backups Viewer“; fehlt sie, wird das nur übersprungen.
const {onCall, HttpsError} = require('firebase-functions/v2/https');
const {getFirestore, Timestamp, GeoPoint} = require('firebase-admin/firestore');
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

// ---------------------------------------------------------------------------
// ecwSicherungDaten (V3.1.341) – ergänzt die ZIP-Sicherung der Verwaltung, nur für Administratoren:
//  export  {sammlung, nach?}   → Bereiche, die der Browser nicht lesen darf (Reservierungen …), seitenweise
//  restore {documents:[{path,data}]} → Einträge aus der ZIP-Sicherung zurückschreiben. Läuft über den Server,
//          weil viele Firestore-Regeln eine frische Serverzeit verlangen und alte Daten sonst abweisen.
//          Gelöscht wird nie etwas. Archivierte Finanzjahre werden nur neu angelegt, nie überschrieben.
// Jede Wiederherstellung wird in sicherungProtokoll festgehalten.
// ---------------------------------------------------------------------------
const NUR_SERVER = ['reservierungBuchungstage', 'reservierungZugaenge', 'reservierungMigration', 'smartphoneAnmeldung', 'appData'];
const BEREICHE = new Set([...NUR_SERVER, 'users', 'tournamentPlanner', 'tournamentInvitations', 'ownTournamentInvitations',
  'pressReports', 'news', 'photos', 'sponsorPhotos', 'teams', 'turniere', 'vereine', 'meldungen', 'einstellungen', 'ecw',
  'linkPreferences', 'appSettings', 'soloPyramide', 'liveStartlisten', 'turnierauswertung', 'turnierWirtschaftlichkeit',
  'turnierWirtschaftlichkeitSicherungen', 'finanzen', 'finanzpruefung', 'versammlungen', 'versammlungenChunks',
  'versammlungenMobile', 'schussbewertung', 'wechselSpielsystem', 'meisterschaftsFotos', 'smartphoneFreigaben',
  'smartphoneBetrieb', 'adminChecklists', 'doppelKoTurniere', 'spielerFotos', 'begruessung', 'ergebnisdateien', 'statistik',
  'werbung', 'werbung_medien', 'werbung_quellen', 'werbung_anzeigen']);
const SEITE_BYTES = 5_000_000, SEITE_DOKUMENTE = 300, MAX_RESTORE = 50;

// Gleiche Schreibweise wie backupEncode in der Vereinsverwaltung
function kodieren(v) {
  if (v === null || typeof v !== 'object') return v;
  if (Array.isArray(v)) return v.map(kodieren);
  if (v instanceof Timestamp) return {__ecwType: 'timestamp', seconds: v.seconds, nanoseconds: v.nanoseconds};
  if (v instanceof GeoPoint) return {__ecwType: 'geopoint', latitude: v.latitude, longitude: v.longitude};
  if (Buffer.isBuffer(v)) return {__ecwType: 'bytes', base64: v.toString('base64')};
  if (typeof v.path === 'string' && typeof v.get === 'function') return {__ecwType: 'reference', path: v.path};
  return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, kodieren(x)]));
}
function dekodieren(v, db) {
  if (v === null || typeof v !== 'object') return v;
  if (Array.isArray(v)) return v.map(x => dekodieren(x, db));
  if (v.__ecwType === 'timestamp') return new Timestamp(v.seconds, v.nanoseconds);
  if (v.__ecwType === 'geopoint') return new GeoPoint(v.latitude, v.longitude);
  if (v.__ecwType === 'reference') return db.doc(String(v.path));
  if (v.__ecwType === 'bytes') return Buffer.from(String(v.base64), 'base64');
  return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, dekodieren(x, db)]));
}
function pfadErlaubt(pfad) {
  const t = typeof pfad === 'string' ? pfad.split('/') : [];
  if (!BEREICHE.has(t[0]) || t.some(x => !x || x === '.' || x === '..' || x.length > 300)) return false;
  return t.length === 2 || (t.length === 4 && t[0] === 'ergebnisdateien' && t[2] === 'blocks');
}

async function daten(request, deps = {}) {
  await nurAdmin(request);
  const db = deps.db || getFirestore(), d = request.data || {}, uid = request.auth.uid;

  if (d.action === 'export') {
    if (!NUR_SERVER.includes(d.sammlung)) throw new HttpsError('invalid-argument', 'Dieser Bereich wird nicht über den Server gesichert.');
    const documents = [];
    let bytes = 0, nach = typeof d.nach === 'string' ? d.nach : '';
    for (;;) {
      let q = db.collection(d.sammlung).orderBy('__name__').limit(50);
      if (nach) q = q.startAfter(nach);
      const snap = await q.get();
      for (const doc of snap.docs) {
        const e = {path: d.sammlung + '/' + doc.id, data: kodieren(doc.data())};
        bytes += JSON.stringify(e).length;
        if (documents.length && (bytes > SEITE_BYTES || documents.length >= SEITE_DOKUMENTE)) return {documents, weiter: nach};
        documents.push(e);
        nach = doc.id;
      }
      if (snap.docs.length < 50) return {documents, weiter: ''};
    }
  }

  if (d.action === 'restore') {
    const liste = d.documents;
    if (!Array.isArray(liste) || !liste.length || liste.length > MAX_RESTORE ||
        liste.some(x => !pfadErlaubt(x?.path) || !x.data || typeof x.data !== 'object' || Array.isArray(x.data))) {
      throw new HttpsError('invalid-argument', 'Ungültige Einträge in der Sicherung.');
    }
    // Der angemeldete Administrator darf sich nicht selbst aussperren.
    if (liste.some(x => x.path === 'users/' + uid && x.data.admin !== true)) {
      throw new HttpsError('failed-precondition', 'Das eigene Benutzerprofil hatte damals keine Administratorrechte und wird nicht zurückgeholt.');
    }
    const ergebnisse = await Promise.all(liste.map(async x => {
      try {
        const ref = db.doc(x.path), inhalt = dekodieren(x.data, db);
        if (/^finanzen\/archiv-/.test(x.path)) await ref.create(inhalt); else await ref.set(inhalt);
        return {path: x.path, ok: true};
      } catch (e) {
        const schon = e?.code === 6 || e?.code === 'already-exists';
        return {path: x.path, ok: false, grund: schon ? 'archiviertes Finanzjahr wird nicht überschrieben' : String(e?.message || 'Fehler').slice(0, 200)};
      }
    }));
    await db.collection('sicherungProtokoll').add({von: uid, zeit: new Date().toISOString(),
      zurueckgeholt: ergebnisse.filter(r => r.ok).map(r => r.path), abgelehnt: ergebnisse.filter(r => !r.ok).map(r => r.path)});
    return {ergebnisse};
  }

  throw new HttpsError('invalid-argument', 'Unbekannte Aktion.');
}

exports.ecwSicherungsstatus = onCall({region: 'europe-west3', maxInstances: 1}, request => status(request));
exports.ecwSicherungDaten = onCall({region: 'europe-west3', maxInstances: 2, timeoutSeconds: 120, memory: '512MiB'}, request => daten(request));
exports._test = {auswerten, status, exportZeiten, daten, kodieren, dekodieren, pfadErlaubt, BEREICHE, NUR_SERVER};
