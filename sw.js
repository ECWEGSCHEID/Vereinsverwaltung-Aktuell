/* EC Wegscheid – Service Worker (seit V3.1.165)
   Zweck: Die Seiten lassen sich als App installieren (Startseite, Verwaltung, Mitglieder, Verwaltung mobil).
   Es wird bewusst NICHTS zwischengespeichert: Seitenaufrufe kommen immer frisch aus dem Internet,
   nur ohne Verbindung erscheint ein kurzer Hinweis. Firebase- und alle anderen Anfragen laufen unverändert. */
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', event => event.waitUntil(self.clients.claim()));
self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET' || request.mode !== 'navigate') return;
  if (new URL(request.url).origin !== self.location.origin) return;
  event.respondWith(fetch(request).catch(() => new Response(
    '<!doctype html><html lang="de"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">' +
    '<title>Keine Verbindung</title><body style="margin:0;min-height:100vh;display:grid;place-items:center;background:#111;color:#fff;font:18px system-ui,sans-serif;text-align:center;padding:20px">' +
    '<div><h1 style="font-size:24px">Keine Internetverbindung</h1><p>Bitte Verbindung prüfen und neu laden.</p>' +
    '<button onclick="location.reload()" style="padding:10px 22px;border:0;border-radius:8px;background:#a51d29;color:#fff;font-size:17px;font-weight:700">Neu laden</button></div></body></html>',
    {status: 503, headers: {'Content-Type': 'text/html; charset=utf-8'}}
  )));
});
