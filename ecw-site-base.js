/* Internal navigation follows the current repository path. */
(function(){
window.ECW_SITE_BASE=new URL('.',location.href).href;
window.ecwLocalUrl=function(value){try{const u=new URL(value,location.href);if(u.hostname==='ecwegscheid.github.io'&&u.pathname.startsWith('/Vereinsverwaltung-Aktuell/'))return new URL(u.pathname.slice('/Vereinsverwaltung-Aktuell/'.length)+u.search+u.hash,window.ECW_SITE_BASE).href;if(u.hostname==='ecwegscheid.github.io'&&/^\/Reservierungssystem\/?$/.test(u.pathname))return new URL('reservierung.html'+u.search+u.hash,window.ECW_SITE_BASE).href;return u.href}catch{return value}};
})();

/* Gemeinsamer Versionsstand der aktiven Vereinsverwaltung. version.json führt denselben Stand für den Update-Check. */
window.ECW_APP_VERSION = '3.1.345.020127';
(function () {
  const page = location.pathname.split('/').pop();
  if (/^START_VEREINSVERWALTUNG_|^ecw-versammlungen-v295[56]\.html$/.test(page)) return;

  function showRelease() {
    const label = 'Version ' + window.ECW_APP_VERSION;
    const versionText = /\b(?:Version\s+|V(?=\d))?\d+\.\d+\.\d+(?:\.\d{6})?\b/i;
    document.title = versionText.test(document.title)
      ? document.title.replace(versionText, label)
      : document.title + ' · ' + label;

    const memberVersion = document.getElementById('versionLabel');
    if (memberVersion) {
      memberVersion.textContent = window.ECW_APP_VERSION;
      return;
    }

    const labels = Array.from(document.querySelectorAll(
      '#appVersion, .tournament-version, .tp-header-version, .version-badge, .version, .badge'
    )).filter(node => /^\s*(?:Version\s+|V(?=\d))\d+\.\d+\.\d+/i.test(node.textContent));
    for (const node of labels) node.textContent = node.textContent.replace(versionText, label);
    if (labels.length) return;

    const badge = document.createElement('small');
    badge.className = 'ecw-versionszeile';
    document.head.insertAdjacentHTML('beforeend', '<style>@media print{.ecw-versionszeile{display:none!important}}</style>');
    badge.textContent = label;
    badge.style.cssText = 'position:fixed;left:6px;bottom:4px;z-index:20;padding:2px 5px;border-radius:4px;background:#18181be6;color:#fff;font:11px system-ui,sans-serif;pointer-events:none';
    if (/^reservierung\.html$/.test(page)) {
      const heading = document.querySelector('header h1, h1');
      if (heading) {
        badge.style.cssText = 'display:block;font:10px system-ui,sans-serif;opacity:.8;margin-top:2px';
        heading.append(badge);
        return;
      }
    }
    document.body.append(badge);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', showRelease, {once:true});
  else showRelease();
})();

/* Zeilenumbrüche für Waben unabhängig vom gespeicherten Namen. */
window.ecwTileLabel = function (title, menu) {
  const label = String(title || '').trim();
  switch (menu) {
    case 'documents':
      if (/^vereins[\s-]*dokumente$/i.test(label)) return 'Vereins-\ndokumente';
      if (/^turnier[\s-]*unterlagen$/i.test(label)) return 'Turnier-\nunterlagen';
      break;
  }
  /* in allen Menüs und auf der Startseite */
  if (/^eigene\s+turniere$/i.test(label)) return 'Eigene\nTurniere';
  if (/^(jahres[\s-]*meisterschaft[\s-]+ziel|ziel[\s-]*jahres[\s-]*meisterschaft)$/i.test(label)) return 'Jahres\nMeisterschaft\nZiel';
  if (/^turnier[\s-]*auslosung$/i.test(label)) return 'Turnier-\nauslosung';
  if (/^stockdart[\s-]*auswertung$/i.test(label)) return 'Stockdart-\nauswertung';
  if (/^neue\s+spielmöglichkeiten$/i.test(label)) return 'Neue\nSpielarten';
  if (/^vereins[\s-]*veranstaltungen$/i.test(label)) return 'Vereins-\nEvents';
  if (/^fotos\s+(und|&)\s+zeitungs[\s-]*berichte$/i.test(label)) return 'Fotos und\nZeitungs-\nberichte';
  if (/^zeitungs[\s-]*berichte$/i.test(label)) return 'Zeitungs-\nberichte';
  if (/^bedienungs[\s-]*anleitung$/i.test(label)) return 'Bedienungs-\nanleitung';
  if (/^diashow\s+vereinsfotos$/i.test(label)) return 'Diashow\nVereinsfotos';
  if (/^belegungsplan\s+eishalle\s+waldkirchen$/i.test(label)) return 'Belegung\nEishalle\nWaldkirchen';
  if (/^stocksport[\s-]*videos$/i.test(label)) return 'Stocksport-\nVideos';
  if (/^stocksport\s+seiwald$/i.test(label)) return 'Seiwald\nEisstöcke';
  if (/^ladler\s+perlesreut$/i.test(label)) return 'Ladler\nEisstöcke';
  if (/^(balu|ebra)\s+eisstöcke$/i.test(label)) return label.replace(/\s+/, '\n');
  if (/^hls\s+stocksport$/i.test(label)) return 'HLS\nStocksport';
  return title;
};

/* Auch gespeicherte Smartphone-Direktlinks auf neue Releases prüfen. */
(function () {
  if (!/\/(smartphone-mitglieder|mobile-zugang)\.html$/.test(location.pathname) ||
      !/^https?:$/.test(location.protocol)) return;

  async function checkMobileRelease() {
    const openedUrl = location.href;
    try {
      const manifest = new URL('version.json', window.ECW_SITE_BASE);
      manifest.searchParams.set('check', String(Date.now()));
      const response = await fetch(manifest, {cache: 'no-store'});
      if (!response.ok) return;
      const {version: latest} = await response.json();
      if (!/^\d+\.\d+\.\d+\.\d{6}$/.test(latest) ||
          latest === window.ECW_APP_VERSION ||
          openedUrl !== location.href ||
          document.activeElement?.matches('input, select, textarea')) return;
      const target = new URL(openedUrl);
      if (target.searchParams.get('v') === latest) return;
      target.searchParams.set('v', latest);
      window.ecwSeiteWechsel?.();location.replace(target.href);
    } catch {}
  }

  void checkMobileRelease();
  window.addEventListener('pageshow', event => {
    if (event.persisted) void checkMobileRelease();
  });
})();

/* Vereinsverwaltung am PC: Hinweis, sobald eine neuere Version veröffentlicht ist.
   Nicht automatisch neu laden – sonst gingen ungespeicherte Eingaben verloren. */
(function () {
  if (!/\/(index\.html)?$/.test(location.pathname) || !/^https?:$/.test(location.protocol) ||
      (window.top !== window && !inStartseitenApp())) return;
  // V3.1.325: Die App „Startseite“ (startseite.html, z. B. auf dem iPad) zeigt diese Seite in einem Rahmen.
  // Dort gibt es keinen Neuladen-Knopf des Browsers, deshalb muss der Hinweis auch hier erscheinen.
  function inStartseitenApp() {
    try { return window.parent === window.top && /\/startseite\.html$/.test(window.top.location.pathname); } catch { return false; }
  }
  let shown = false;
  async function checkDesktopRelease() {
    if (shown) return;
    try {
      const manifest = new URL('version.json', window.ECW_SITE_BASE);
      manifest.searchParams.set('check', String(Date.now()));
      const response = await fetch(manifest, {cache: 'no-store'});
      if (!response.ok) return;
      const {version: latest} = await response.json();
      if (!/^\d+\.\d+\.\d+\.\d{6}$/.test(latest) || latest === window.ECW_APP_VERSION) return;
      shown = true;
      const bar = document.createElement('div');
      bar.setAttribute('role', 'status');
      bar.style.cssText = 'position:fixed;left:50%;bottom:16px;transform:translateX(-50%);z-index:2147483647;' +
        'background:#1f6f3f;color:#fff;padding:12px 16px;border-radius:10px;box-shadow:0 4px 18px rgba(0,0,0,.4);' +
        'font:15px system-ui,sans-serif;display:flex;gap:12px;align-items:center;max-width:92vw';
      const text = document.createElement('span');
      text.textContent = 'Neue Version ' + latest + ' verfügbar.' + (window.top === window ? ' Bitte vorher speichern, dann aktualisieren.' : '');
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = 'Jetzt aktualisieren';
      button.style.cssText = 'background:#fff;color:#1f6f3f;border:0;border-radius:6px;padding:7px 12px;font-weight:700;cursor:pointer';
      button.addEventListener('click', async () => {
        button.disabled = true; button.textContent = 'Wird geladen …';
        // V3.1.243: wie ein Neustart laden – ohne #startseite o. Ä., sonst läuft der langsame Direktaufruf-Start
        const target = new URL(location.pathname + location.search, location.href);
        target.searchParams.set('v', latest);
        // Eine noch im Browser gemerkte alte Fassung vorher durch die neue ersetzen (höchstens 8 Sekunden warten)
        await Promise.race([
          fetch(target.href, {cache: 'reload'}).then(r => r.text()).catch(() => {}),
          new Promise(done => setTimeout(done, 8000))
        ]);
        window.ecwSeiteWechsel?.();location.replace(target.href);
      });
      bar.append(text, button);
      document.body.appendChild(bar);
    } catch {}
  }
  const start = () => {
    void checkDesktopRelease();
    setInterval(checkDesktopRelease, 5 * 60 * 1000);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) void checkDesktopRelease(); });
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();

/* Knopf-Effekte (Drücken und silberner Glanz wie auf der Homepage) auf allen Seiten laden. */
(function () {
  const script = document.createElement('script');
  script.src = new URL('js/ecw-druckeffekt.js?v=' + window.ECW_APP_VERSION, window.ECW_SITE_BASE).href;
  document.head.append(script);
})();
