'use strict';
// KI-Belegerkennung für die Finanzverwaltung (ecwBelegLesen).
// Liest ein Foto oder eine PDF-Rechnung mit Claude aus und schlägt Kategorie und Konto vor.
// Nur für Administratoren und Benutzer mit der Berechtigung „Finanzen“ (users/{uid}.fi), nie für das Whiteboard.
// Der API-Schlüssel liegt ausschließlich als Secret ANTHROPIC_API_KEY in Firebase (nie im Code / Repository).
const {onCall, HttpsError} = require('firebase-functions/v2/https');
const {defineSecret} = require('firebase-functions/params');
const {getFirestore} = require('firebase-admin/firestore');

const ANTHROPIC_API_KEY = defineSecret('ANTHROPIC_API_KEY');
const MODEL = 'claude-sonnet-5-5';
const PLATZHALTER = 'nicht-eingerichtet'; // vom Workflow gesetzt, solange kein echter Schlüssel hinterlegt ist
const MAX_BILD = 4_000_000; // Base64-Zeichen (ca. 3 MB JPEG)
const MAX_PDF = 8_000_000; // Base64-Zeichen (ca. 6 MB PDF)

const text = (v, max) => String(v ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, max);

async function berechtigt(request) {
  const uid = request.auth?.uid;
  if (!uid) throw new HttpsError('unauthenticated', 'Bitte in der Vereinsverwaltung anmelden.');
  const db = getFirestore();
  const [snap] = await db.getAll(db.doc('users/' + uid));
  const p = snap.data() || {};
  if (p.admin === true) return uid;
  if (p.fi === true && p.whiteboard !== true) return uid;
  throw new HttpsError('permission-denied', 'Die Finanzverwaltung ist für dieses Konto nicht freigegeben.');
}

function eingabe(data) {
  const pdf = String(data?.pdf || '');
  const bild = pdf ? '' : String(data?.bild || '');
  const b64 = /^[A-Za-z0-9+/=]+$/;
  if (pdf) {
    // PDF-Rechnungen: Base64 muss mit „%PDF“ beginnen (JVBER)
    if (pdf.length > MAX_PDF || !b64.test(pdf) || !pdf.startsWith('JVBER')) {
      throw new HttpsError('invalid-argument', 'Die PDF-Datei fehlt, ist zu groß (max. ca. 6 MB) oder keine PDF.');
    }
  } else if (!bild || bild.length > MAX_BILD || !b64.test(bild)) {
    throw new HttpsError('invalid-argument', 'Das Belegfoto fehlt oder ist zu groß.');
  }
  const liste = (arr, felder) => (Array.isArray(arr) ? arr : []).slice(0, 80)
    .map(x => Object.fromEntries(felder.map(f => [f, text(x?.[f], 80)])))
    .filter(x => x.id);
  const kategorien = liste(data?.kategorien, ['id', 'art', 'name']).filter(k => k.art === 'E' || k.art === 'A');
  const konten = liste(data?.konten, ['id', 'name']);
  if (!kategorien.length) throw new HttpsError('invalid-argument', 'Keine Kategorien übergeben.');
  const heute = /^\d{4}-\d{2}-\d{2}$/.test(data?.heute || '') ? data.heute : new Date().toISOString().slice(0, 10);
  return {bild, pdf, kategorien, konten, heute};
}

function prompt({kategorien, konten, heute}) {
  return `Du hilfst dem Kassier des Eis-Club Wegscheid e.V. (Stocksportverein in 94110 Wegscheid, Bayern; eigene Stockhalle mit Getränke- und Speisenverkauf; umsatzsteuerpflichtig). Lies den Beleg (Foto oder PDF: Kassenbon, Quittung oder Rechnung) genau aus und ordne ihn dem Kassabuch zu.

Kategorien (id | E=Einnahme / A=Ausgabe | Name):
${kategorien.map(k => `${k.id} | ${k.art} | ${k.name}`).join('\n')}

Konten (id | Name):
${konten.map(k => `${k.id} | ${k.name}`).join('\n')}

Heute ist ${heute}.

Zuordnungshilfen: Getränke für den Ausschank → Getränkeeinkauf. Lebensmittel, Brotzeit, Grillgut → Ausgaben für Speisen Stockhalle. Baumarkt, Material, Handwerker → Reparaturen/Ausgaben. Pokale, Medaillen, Sachpreise → Pokale u. Sachpreise. Porto, Papier, Druckerpatronen → Postwertzeichen/Büroaufwand. Strom, Gas, Wasser, Telefon, Müll, Rundfunk, Versicherung → passende Kategorie. Startgeld-Quittung eines anderen Vereins → Startgelder Meisterschaft u. Turniere. Stellt der Eis-Club selbst eine Rechnung aus (Bandenwerbung, Hallenmiete), ist es eine Einnahme (E). Barzahlung: Konto leer lassen, wenn kein Bargeldkonto existiert.

Antworte ausschließlich mit einem JSON-Objekt ohne weiteren Text:
{"lesbar":true,"datum":"YYYY-MM-DD","betrag":0.00,"art":"A","kat":"id","konto":"id oder leer","aussteller":"Firma/Person","zweck":"kurz, z. B. Getränke für Turnier","ust":19,"ust_betrag":0.00,"belegnr_extern":"","zahlart":"bar|Karte|Überweisung|Lastschrift|unbekannt","positionen":[{"text":"","betrag":0.00}],"sicherheit":"hoch|mittel|niedrig","hinweis":""}
betrag = Gesamtbetrag brutto in Euro. ust = überwiegender Steuersatz (0, 7 oder 19). positionen höchstens 8, die wichtigsten. hinweis nur, wenn etwas zu beachten ist (mehrere Steuersätze, unleserlich, Datum unsicher, evtl. privat, Pfand). Ist die Datei kein Beleg, setze lesbar auf false und erkläre es im hinweis.`;
}

function jsonAus(t) {
  const a = t.indexOf('{'), b = t.lastIndexOf('}');
  if (a < 0 || b < a) throw new HttpsError('internal', 'Die KI hat keine Belegdaten geliefert.');
  try { return JSON.parse(t.slice(a, b + 1)); } catch (e) { throw new HttpsError('internal', 'Die Antwort der KI war nicht lesbar.'); }
}

exports.ecwBelegLesen = onCall({region: 'europe-west3', maxInstances: 2, timeoutSeconds: 90, secrets: [ANTHROPIC_API_KEY]}, async request => {
  await berechtigt(request);
  const e = eingabe(request.data);
  const key = ANTHROPIC_API_KEY.value();
  if (!key || key === PLATZHALTER) throw new HttpsError('failed-precondition', 'Die KI-Belegerkennung ist noch nicht eingerichtet (Secret ANTHROPIC_API_KEY fehlt).');
  const res = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {'content-type': 'application/json', 'x-api-key': key, 'anthropic-version': '2023-06-01'},
    body: JSON.stringify({model: MODEL, max_tokens: 1500, messages: [{role: 'user', content: [
      e.pdf
        ? {type: 'document', source: {type: 'base64', media_type: 'application/pdf', data: e.pdf}}
        : {type: 'image', source: {type: 'base64', media_type: 'image/jpeg', data: e.bild}},
      {type: 'text', text: prompt(e)}
    ]}]})
  });
  if (res.status === 429) throw new HttpsError('resource-exhausted', 'Gerade zu viele Anfragen, bitte in einer Minute erneut versuchen.');
  if (!res.ok) throw new HttpsError('internal', 'KI-Dienst nicht erreichbar (Fehler ' + res.status + ').');
  const j = await res.json();
  return jsonAus((j.content || []).map(c => c.text || '').join(''));
});

// Für Tests
exports._prompt = prompt;
exports._eingabe = eingabe;
