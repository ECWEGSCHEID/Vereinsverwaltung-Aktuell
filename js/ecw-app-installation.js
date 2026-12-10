/* V3.1.165: Service Worker anmelden, damit die Seite als App installiert werden kann (kein Zwischenspeicher).
   V3.1.203: Knopf "Als App installieren" für Seiten ohne eigenen Installationsknopf (z. B. Verwaltung am PC). */
(function () {
  if (window.self !== window.top) return;
  if ('serviceWorker' in navigator) {
    window.addEventListener('load', function () {
      navigator.serviceWorker.register(new URL('sw.js', document.baseURI).href, {scope: new URL('./', document.baseURI).href})
        .catch(function (error) { console.warn('App-Installation: Service Worker nicht verfügbar', error); });
    });
  }

  var KEY = 'ecw_app_install_aus_' + location.pathname.split('/').pop() + '_' + (window.ECW_ZIEL || '');
  var deferred = null, btn = null;
  function standalone() {
    try { return matchMedia('(display-mode: standalone)').matches || matchMedia('(display-mode: window-controls-overlay)').matches || navigator.standalone === true; } catch (e) { return false; }
  }
  function eigenerKnopf() { return !!document.getElementById('install-now'); }
  function abgelehnt() { try { return localStorage.getItem(KEY) === '1'; } catch (e) { return false; } }
  function entfernen() { if (btn && btn.parentNode) btn.parentNode.removeChild(btn); btn = null; }
  function zeigen() {
    if (btn || !deferred || standalone() || eigenerKnopf() || abgelehnt() || !document.body) return;
    if (!document.querySelector('link[rel="manifest"]')) return;
    btn = document.createElement('div');
    btn.id = 'ecw-app-install';
    btn.setAttribute('style', 'position:fixed;left:14px;bottom:14px;z-index:99999;display:flex;align-items:center;gap:6px;' +
      'background:#0b3d91;color:#fff;border-radius:22px;padding:6px 8px 6px 14px;box-shadow:0 4px 14px rgba(0,0,0,.3);' +
      'font:600 14px system-ui,Segoe UI,Arial,sans-serif');
    btn.innerHTML = '<button type="button" data-a="inst" style="all:unset;cursor:pointer">\uD83D\uDCF2 Als App installieren</button>' +
      '<button type="button" data-a="aus" title="Nicht mehr anzeigen" aria-label="Nicht mehr anzeigen" ' +
      'style="all:unset;cursor:pointer;width:24px;height:24px;line-height:24px;text-align:center;border-radius:50%;background:rgba(255,255,255,.18)">\u2715</button>';
    btn.addEventListener('click', async function (e) {
      var a = e.target && e.target.getAttribute && e.target.getAttribute('data-a');
      if (a === 'aus') { try { localStorage.setItem(KEY, '1'); } catch (x) {} entfernen(); return; }
      if (a !== 'inst' || !deferred) return;
      var p = deferred; deferred = null;
      p.prompt();
      try { await p.userChoice; } catch (x) {}
      entfernen();
    });
    document.body.appendChild(btn);
  }
  window.addEventListener('beforeinstallprompt', function (e) {
    if (eigenerKnopf()) return;
    e.preventDefault();
    deferred = e;
    if (document.body) zeigen(); else document.addEventListener('DOMContentLoaded', zeigen);
  });
  window.addEventListener('appinstalled', function () { deferred = null; entfernen(); });
})();
