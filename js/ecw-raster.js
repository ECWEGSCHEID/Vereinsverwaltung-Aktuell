/* EC Wegscheid – ein gemeinsames Raster für alle Menüseiten im Querformat (seit V3.1.327).
   PC, Whiteboard und Tablet quer: Startseite, Untermenüs, Nützliches, Links, Ergebnisse und Mannschaften.
   - Schräge Titel sitzen genau auf der Mittellinie des roten Schrägbalkens im Hintergrundbild.
   - Kacheln aller Menüseiten liegen auf denselben Plätzen und sind gleich groß wie die der Startseite.
   Logo und Hintergrund: css/hauptprogramm.css („Gemeinsames Raster“).
   Hochformat und Handy behalten ihre eigene Darstellung. */
(function () {
  'use strict';
  const QUER = '(min-width:1000px) and (min-aspect-ratio:8/5),(min-width:768px) and (min-height:500px) and (orientation:landscape)';
  const WINKEL = -51.8, LUECKE = 8;
  const quer = doc => doc.defaultView.matchMedia(QUER).matches;
  const setze = (el, stile) => { for (const n in stile) stile[n] === null ? el.style.removeProperty(n) : el.style.setProperty(n, stile[n], 'important'); };
  const sichtbar = el => !!el && el.getClientRects().length > 0;
  const leiste = (doc) => Math.min(65, Math.max(48, doc.defaultView.innerHeight * .058));

  /* ---------- Schräge Titel ---------- */
  // Mittellinie des roten Balkens: schneidet den oberen Bildrand bei x und den linken bei y (Anteile von Bildbreite/-höhe)
  function balken(doc, eigenes) {
    const design = document.documentElement.classList.contains('ecw-design-bild');
    const vw = doc.defaultView.innerWidth, vh = doc.defaultView.innerHeight;
    let b, h, ox, oy, ax, ay;
    if (design) {   // andere Designs (16:9), bildschirmfüllend und mittig
      eigenes = false; ax = 329 / 1536; ay = 417 / 864;
      b = Math.max(vw, vh * 16 / 9); h = b * .5625; ox = (vw - b) / 2; oy = (vh - h) / 2;
    } else if (!eigenes) { // hintergrund-carbon-rot.jpg (3:2), bildschirmfüllend und mittig
      b = Math.max(vw, vh * 1.5); h = b / 1.5; ox = (vw - b) / 2; oy = (vh - h) / 2; ax = 393 / 1536; ay = 499 / 1024;
    } else {        // selbst gewähltes Startbild (16:9 wie das frühere Standardbild)
      ax = 329 / 1536; ay = 417 / 864;
      if (vw / vh < 1.599) { b = vw; h = b * .5625; ox = 0; oy = Math.max(0, (vh - h - leiste(doc)) / 2); }
      else { b = Math.max(vw, vh * 16 / 9); h = b * .5625; ox = (vw - b) * .3; oy = (vh - h) * .6; }
    }
    const X = b * ax, Y = h * ay, oben = eigenes ? Math.max(0, oy) : 0;
    const x0 = ox + X * (1 - (oben - oy) / Y), y0 = oy + Y * (1 + ox / X);
    return {x: x0 / 2, y: (y0 + oben) / 2, laenge: Math.hypot(x0, y0 - oben), dicke: b * .0566, schrift: b * .0305};
  }
  const TITEL = ['font-size', 'left', 'top', 'right', 'bottom', 'transform', 'inline-size', 'max-inline-size', 'white-space', 'position', 'margin', 'padding', 'line-height', 'letter-spacing', 'font-weight', 'text-align', 'height', 'min-height'];
  function titel(el) {
    if (!el) return;
    const doc = el.ownerDocument;
    if (!quer(doc)) { TITEL.forEach(n => el.style.removeProperty(n)); return; }
    if (!sichtbar(el)) return;
    const eigenesBild = !!el.closest('#shArt,#ecwUtilityDialog,#ecwResultsDialog.er-start') && !!window.SH_EIGENES_BILD?.();
    const b = balken(doc, eigenesBild);
    setze(el, {position: 'fixed', left: '0px', top: '0px', right: 'auto', bottom: 'auto', transform: 'none', margin: '0', padding: '0', height: 'auto', 'min-height': '0',
      'inline-size': 'max-content', 'max-inline-size': 'none', 'white-space': 'nowrap', 'line-height': '1.08', 'letter-spacing': '.02em', 'font-weight': '500', 'text-align': 'center', 'font-size': b.schrift + 'px'});
    // Die Enden des Balkens sind schräg abgeschnitten: je höher die Schrift, desto weniger Länge bleibt
    const passt = (breite, hoehe) => (b.laenge - b.schrift * .4) / (breite + 1.3 * hoehe);
    let groesse = b.schrift * Math.min(1, passt(el.offsetWidth, el.offsetHeight));
    if (groesse < b.schrift * .72 && /\s/.test(el.textContent.trim())) { // sehr lange Titel zweizeilig
      const zwei = b.schrift * .64;
      setze(el, {'font-size': zwei + 'px', 'white-space': 'normal', 'inline-size': 'min-content', 'text-wrap': 'balance'});
      const breite = el.offsetWidth;
      setze(el, {'inline-size': Math.max(breite, b.laenge * .5) + 'px'});
      if (el.offsetHeight <= zwei * 2.3 && passt(breite, el.offsetHeight) >= .8) groesse = zwei * Math.min(1, passt(breite, el.offsetHeight));
      else setze(el, {'white-space': 'nowrap', 'inline-size': 'max-content'});
    }
    setze(el, {'font-size': groesse + 'px'});
    const r = el.getBoundingClientRect();
    setze(el, {left: b.x - r.left - r.width / 2 + 'px', top: b.y - r.top - r.height / 2 + 'px', transform: 'rotate(' + WINKEL + 'deg)', 'transform-origin': '50% 50%'});
  }
  function alleTitel(doc) {
    doc.querySelectorAll('#shTitle,#ecwUtilityDialog .ecw-diagonal-title,#ecwResultsDialog .ecw-diagonal-title,.ecw-side-title-view>.ecw-diagonal-title-strip,#links.ecw-side-title-view>.header .title,#tournaments.ecw-side-title-view>.header :is(.title,.tournament-title)').forEach(titel);
  }

  /* ---------- Kachelraster (gleiche Rechnung wie #shGrid.sh-whiteboard-hex im CSS) ---------- */
  function raster(doc, verkleinert) {
    const vw = doc.defaultView.innerWidth, vh = doc.defaultView.innerHeight, l = leiste(doc);
    const reihen = Math.max(1, +window.shRows?.() || 4), skala = +window.shTileScale?.() || 1;
    const oben = vw / vh < 1.599 ? Math.max(0, (vh - l - vw * .5625) / 2) + vw * .018 : vh * .032;
    const b = Math.min(vw * .668 / 5.85, (vh - oben - l - 16) / (.8399 * reihen + .655)) * skala * (verkleinert || 1);
    const spalte = b + LUECKE, links = vw * .985 - spalte * 5.5;
    return {b, h: b * 1.135, reihen, oben, unten: vh - 6, leiste: vh - l - 8,
      x: s => links + (s - 1) * spalte / 2 + LUECKE / 2, y: r => oben + r * (b * .8399 + LUECKE * .8661)};
  }
  /* kacheln: Elemente, plaetze: je Kachel [Reihe ab 0, Halbspalte ab 1] bei 4 pro Reihe */
  function legen(flaeche, kacheln, plaetze, o) {
    const doc = flaeche.ownerDocument, frei = () => {
      flaeche.classList.remove('ecw-raster');
      kacheln.forEach(k => { // eigenen Platz der Kachel wiederherstellen (Hochformat, Handy)
        if (k.dataset.platz === undefined) return;
        ['position', 'left', 'top', 'width', 'height', 'margin', 'font-size', 'aspect-ratio'].forEach(n => k.style.removeProperty(n));
        k.style.gridArea = k.dataset.platz; delete k.dataset.platz;
      });
    };
    if (!quer(doc) || !kacheln.length) { frei(); return false; }
    if (!sichtbar(flaeche)) return false;
    const vw = doc.defaultView.innerWidth, vh = doc.defaultView.innerHeight;
    // Nicht verdecken: Zurück-Knöpfe und Beschreibungstext
    const hindernisse = [...doc.querySelectorAll('.ecw-zb,.er-description')].filter(e => sichtbar(e) && (!o.dialog || o.dialog.contains(e))).map(e => e.getBoundingClientRect());
    if (!o.dialog && !hindernisse.length) hindernisse.push({left: vw - 285, right: vw - 25, top: vh - 116, bottom: vh - 70});
    let bester = null;
    for (const klein of [1, .94, .88, .82, .76, .7, .64, .58, .52]) {
      const g = raster(doc, klein), ende = o.leiste ? g.leiste : g.unten;
      const passt = lage => lage.every(([r, s], i) => {
        const x = g.x(s), y = g.y(r), rand = g.b * .05;
        if (r < 0 || s < 1 || s > 10 || y + g.h > ende) return false;
        return kacheln[i].classList.contains('sh-free') || hindernisse.every(e => x + g.b - rand < e.left || x + rand > e.right || y + g.h - rand < e.top || y + rand > e.bottom);
      });
      for (const p of o.varianten || [plaetze]) {
        const reihen = o.reihen || Math.max(...p.map(e => e[0])) + 1;
        for (let start = 0; start < 9; start++) {
          // Reihen sind wie auf der Startseite versetzt: gerade Reihen beginnen auf Halbspalte 2, ungerade auf 1
          const lage = p.map(([r, s, fest]) => [r + start, fest ? ((r + start) % 2 ? 1 : 2) + 2 * s : s + (start % 2 ? 2 : 1)]);
          if (!passt(lage)) continue;
          const guete = Math.abs(start + reihen / 2 - g.reihen / 2) + (start % 2 ? .6 : 0);
          if (!bester || guete < bester.guete) bester = {guete, lage, g};
        }
        if (bester) break;
      }
      if (bester) break;
    }
    if (!bester) { frei(); return false; }
    flaeche.classList.add('ecw-raster');
    const {g, lage} = bester;
    kacheln.forEach((k, i) => {
      if (k.dataset.platz === undefined) k.dataset.platz = k.style.gridArea;
      setze(k, {position: 'absolute', left: '0px', top: '0px', margin: '0', 'grid-area': 'auto', width: g.b + 'px', height: g.h + 'px', 'aspect-ratio': 'auto', 'font-size': Math.min(36, Math.max(11, g.b * .115)) + 'px'});
    });
    // Erst alle messen, dann setzen (Bezugspunkt kann je Gruppe verschieden sein)
    const null0 = kacheln.map(k => { const alt = k.style.scale; k.style.scale = '1'; const r = k.getBoundingClientRect(); k.style.scale = alt; return r; });
    kacheln.forEach((k, i) => setze(k, {left: g.x(lage[i][1]) - null0[i].left + 'px', top: g.y(lage[i][0]) - null0[i].top + 'px'}));
    return true;
  }
  const nachReihe = (n, je) => Array.from({length: n}, (_, i) => { const r = Math.floor(i / je); return je === 4 ? [r, (r % 2 ? 2 : 1) + 2 * (i % 4)] : [r, i % 5, true]; });

  function menue(doc) { // Untermenü der Startseite (auch in der Vorschau der Verwaltung)
    const g = doc.getElementById('shGrid'); if (!g) return;
    const kacheln = [...g.children];
    if (!g.classList.contains('sh-centered-submenu-hex')) { g.classList.remove('ecw-raster'); return; }
    legen(g, kacheln, kacheln.map(k => [+k.style.getPropertyValue('--sh-tile-row') - 1, +k.style.getPropertyValue('--sh-tile-column')]),
      {leiste: true, reihen: +g.style.getPropertyValue('--centered-submenu-rows') || 0});
  }
  function nuetzliches(dialog, reihen) {
    const g = dialog?.querySelector('.utility-hex-grid'); if (!g || !dialog.open) return;
    const kacheln = [...g.children], p = kacheln.map(k => [+k.dataset.reihe - 1, +k.dataset.spalte]);
    legen(g, kacheln, p, {dialog, reihen: g.reihenAnzahl || 0, varianten: [p, nachReihe(kacheln.length, 5)]});
  }
  function ergebnisse(dialog) {
    const g = dialog?.querySelector('.er-public-grid'); if (!g || !dialog.open) return false;
    const kacheln = [...g.children], text = dialog.querySelector('.er-description');
    // Beschreibungstext oben über den Kacheln, damit darunter Platz für die volle Kachelgröße bleibt
    if (text) {
      const r = raster(document);
      setze(text, quer(document) ? {position: 'fixed', left: r.x(2) + 'px', top: '14px', width: innerWidth * .975 - r.x(2) + 'px', 'max-width': 'none', margin: '0', transform: 'none', 'font-size': innerWidth < 1100 ? '14px' : null}
        : {position: null, left: null, top: null, width: null, 'max-width': null, margin: null, transform: null, 'font-size': null});
    }
    return legen(g, kacheln, null, {dialog, varianten: [nachReihe(kacheln.length, 4), nachReihe(kacheln.length, 5)]});
  }
  function mannschaften(doc) {
    const g = doc.getElementById('teamsGrid'); if (!g) return;
    const gruppen = [...g.querySelectorAll('.team-group-grid')], kacheln = gruppen.flatMap(x => [...x.children]);
    const p = gruppen.flatMap((x, r) => [...x.children].map((_, k) => [r, k + Math.floor((5 - x.children.length) / 2), true]));
    legen(g, kacheln, p, {varianten: [p, nachReihe(kacheln.length, 5)]});
  }
  function alles() {
    menue(document); mannschaften(document);
    nuetzliches(document.getElementById('ecwUtilityDialog'));
    alleTitel(document);
  }
  let wartet = 0;
  function spaeter() { cancelAnimationFrame(wartet); wartet = requestAnimationFrame(alles); }
  window.ecwRaster = {alles, spaeter, menue, nuetzliches, ergebnisse, mannschaften, titel, alleTitel};
  addEventListener('resize', spaeter);
  document.fonts?.ready.then(spaeter);
  // Beim Wechsel der Ansicht neu ausrichten (noch vor dem nächsten Bildaufbau)
  const bereit = () => { const m = new MutationObserver(spaeter); document.querySelectorAll('.view').forEach(v => m.observe(v, {attributes: true, attributeFilter: ['class']})); spaeter(); };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', bereit); else bereit();
})();
