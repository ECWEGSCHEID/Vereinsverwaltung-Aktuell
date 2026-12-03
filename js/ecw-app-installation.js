/* V3.1.165: Service Worker anmelden, damit die Seite als App installiert werden kann (kein Zwischenspeicher). */
(function () {
  if (!('serviceWorker' in navigator) || window.self !== window.top) return;
  window.addEventListener('load', function () {
    navigator.serviceWorker.register(new URL('sw.js', document.baseURI).href, {scope: new URL('./', document.baseURI).href})
      .catch(function (error) { console.warn('App-Installation: Service Worker nicht verfügbar', error); });
  });
})();
