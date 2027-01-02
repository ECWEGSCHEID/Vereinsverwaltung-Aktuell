/* EC Wegscheid – Service Worker (seit V3.1.165)
   Zweck: Die Seiten lassen sich als App installieren (Startseite, Verwaltung, Mitglieder, Verwaltung mobil).
   Mit Internet kommt alles immer frisch aus dem Netz; es wird nie eine gespeicherte Datei bevorzugt.
   Seit V3.1.341 legt das Whiteboard (js/ecw-offline-start.js) zusätzlich eine vollständige Kopie des Programms ab.
   Sie wird nur benutzt, wenn das Netz nicht antwortet. Alle anderen Geräte haben keine Kopie und sehen ohne
   Verbindung wie bisher einen kurzen Hinweis. */
const PRAEFIX = 'ecw-offline-', BASIS = new URL('./', self.location.href).href, FERTIG = BASIS + '__fertig', WARTEN = 8000;
// Vom Programm verwendete Bausteine fremder Server mit fester Versionsnummer (stehen auch in offline-dateien.json)
const FREMD = /^https:\/\/(www\.gstatic\.com\/firebasejs|cdn\.jsdelivr\.net\/npm|cdnjs\.cloudflare\.com\/ajax\/libs)\//;
let offlineBis = 0, ablage = null;

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', event => event.waitUntil(self.clients.claim()));

// Gespeichert wird je Datei ohne ?v=…; jede Kopie enthält nur Dateien einer Version.
function schluessel(url) { const u = new URL(url); u.search = u.hash = ''; if (u.href === BASIS) u.pathname += 'index.html'; return u.href; }
async function kopie() {
  for (const n of (await caches.keys()).filter(n => n.startsWith(PRAEFIX)).reverse()) { const c = await caches.open(n); if (await c.match(FERTIG)) return c; }
  return null;
}
async function ausKopie(url) { const c = await kopie(); return c ? c.match(schluessel(url)) : undefined; }
function mitFrist(request) {
  return new Promise((ok, nein) => { const t = setTimeout(() => nein(new Error('Zeit abgelaufen')), WARTEN); fetch(request).then(ok, nein).finally(() => clearTimeout(t)); });
}
const HINWEIS = '<!doctype html><html lang="de"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">' +
  '<title>Keine Verbindung</title><body style="margin:0;min-height:100vh;display:grid;place-items:center;background:#111;color:#fff;font:18px system-ui,sans-serif;text-align:center;padding:20px">' +
  '<div><h1 style="font-size:24px">Keine Internetverbindung</h1><p>Bitte Verbindung prüfen und neu laden.</p>' +
  '<button onclick="location.reload()" style="padding:10px 22px;border:0;border-radius:8px;background:#a51d29;color:#fff;font-size:17px;font-weight:700">Neu laden</button></div></body></html>';
const html = (text, status) => new Response(text, { status, headers: { 'Content-Type': 'text/html; charset=utf-8' } });

async function seite(request) {
  const gespeichert = await ausKopie(request.url).catch(() => undefined);
  try { const r = await (gespeichert ? mitFrist(request) : fetch(request)); if (!gespeichert || r.status < 500) { offlineBis = 0; return r; } } catch (e) {}
  if (!gespeichert) return html(HINWEIS, 503);
  offlineBis = Date.now() + 60000;   // zugehörige Dateien sofort aus der Kopie, ohne jedes Mal auf das Netz zu warten
  return html((await gespeichert.text()).replace(/<head[^>]*>/i, '$&<script>window.ECW_OFFLINE_START=true</script>'), 200);
}
async function datei(request) {
  if (Date.now() < offlineBis) { const r = await ausKopie(request.url).catch(() => undefined); if (r) return r; }
  try { return await fetch(request); }
  catch (e) { const r = await ausKopie(request.url).catch(() => undefined); if (r) return r; throw e; }
}
self.addEventListener('fetch', event => {
  const r = event.request;
  if (r.method !== 'GET' || r.headers.has('range')) return;
  const eigen = r.url.startsWith(BASIS);
  if (r.mode === 'navigate') { if (eigen) event.respondWith(seite(r)); return; }
  // Versionsabfrage, Datenbank und alle anderen Anfragen laufen unverändert
  if (eigen ? !/\/version\.json(\?|$)/.test(r.url) : FREMD.test(r.url)) event.respondWith(datei(r));
});

/* ---------- Kopie anlegen (Auftrag vom Whiteboard) ---------- */
async function ablegen(version) {
  const name = PRAEFIX + version, c = await caches.open(name);
  if (await c.match(FERTIG)) return;
  const stand = await (await fetch(BASIS + 'version.json?t=' + Date.now(), { cache: 'no-store' })).json();
  if (stand.version !== version) return;   // Gerät lädt gleich die neue Version
  const liste = await (await fetch(BASIS + 'offline-dateien.json', { cache: 'no-cache' })).json();
  if (liste.version !== version) return;
  const offen = [...liste.dateien.map(p => BASIS + p), ...liste.fremd];
  const arbeiter = async () => {
    for (let u; (u = offen.shift());) {
      if (await c.match(schluessel(u))) continue;
      try {
        const r = await fetch(u, { cache: 'no-cache', credentials: 'omit' });
        if (!r.ok) throw new Error(r.status + ' ' + u);
        await c.put(schluessel(u), r);
      } catch (e) { if (!/^https:\/\/cdn/.test(u)) throw e; }   // PDF- und Excel-Bausteine sind für den Start nicht nötig
    }
  };
  await Promise.all([1, 2, 3, 4].map(arbeiter));
  await c.put(FERTIG, new Response(version));
  for (const n of await caches.keys()) if (n.startsWith(PRAEFIX) && n !== name) await caches.delete(n);
}
self.addEventListener('message', event => {
  const d = event.data || {};
  if (d.art !== 'ecw-offline-ablegen' || !/^[\d.]+$/.test(d.version || '')) return;
  // Unterbrochen (z. B. Internet weg): beim nächsten Mal geht es mit den fehlenden Dateien weiter
  ablage = ablage || ablegen(d.version).catch(e => console.warn('Kopie für den Start ohne Internet:', e)).finally(() => { ablage = null; });
  event.waitUntil(ablage);
});
