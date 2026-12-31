/* EC Wegscheid – Knopf-Effekte wie auf der Homepage, für alle Knöpfe (seit V3.1.323).
   - Drücken: Der Knopf gibt weich nach (97 % in 0,16 s) und federt beim Loslassen zurück.
   - Silberner Glanz: läuft beim Drücken und beim Zeigen mit der Maus einmal schräg über den Knopf.
   - Zeigen mit der Maus: Der Knopf wird etwas größer.
   - Langes Drücken (seit V3.1.324): Kacheln sind Links. Browser öffnen sie beim Halten oder Ziehen gern in einem
     neuen Fenster. Das ist hier abgeschaltet, nach dem Loslassen öffnet sich die Kachel ganz normal.
   Wird von ecw-site-base.js auf jeder Seite geladen und gilt auch für eingebettete Seiten desselben Programms.
   Die Knöpfe selbst bleiben unverändert: bewegt wird nur „scale“, der Glanz liegt als eigene, nicht anklickbare Schicht darüber. */
(function () {
  'use strict';
  const BEWEGT = !!(window.CSS && CSS.supports('scale', '1') && Element.prototype.animate);
  const KLEIN = 0.97, GROSS = 1.05, DAUER = 160, GLANZ = 1000, KURVE = 'cubic-bezier(.23,1,.32,1)';
  const KNOEPFE = 'button,input[type=button],input[type=submit],input[type=reset],[role=button],a[href],a[onclick]';
  const KEINE = 'tr,td,th,table,tbody,label,input,select,textarea,summary,img,canvas,iframe,dialog,html,body';
  const MERKER = '__ecwDruckeffekt';

  function knopf(ziel) {
    const start = ziel && ziel.nodeType === 1 ? ziel : ziel && ziel.parentElement;
    if (!start) return null;
    const fenster = start.ownerDocument.defaultView, stil = e => fenster.getComputedStyle(e);
    let el = start.closest(KNOEPFE);
    // Als Knopf bediente Flächen ohne <button> (z. B. Spielerkarten der Solo Pyramide)
    if (!el) {
      for (let e = start; e && !el; e = e.parentElement) if (typeof e.onclick === 'function') el = e;
      if (!el) for (let e = start; e && stil(e).cursor === 'pointer'; e = e.parentElement) el = e;
      if (!el || el.matches(KEINE) || /^\s*event\.stopPropagation\(\);?\s*$/.test(el.getAttribute('onclick') || '')) return null;
    }
    if (el.matches(':disabled,[aria-disabled=true],.disabled,.app-disabled,.nolink')) return null;
    // Links im Fließtext bleiben ruhig, nur als Knopf gestaltete reagieren
    if (stil(el).display === 'inline') return null;
    // Hintergründe und ganze Bereiche mit Klick (z. B. „Antippen schließt“) sind keine Knöpfe
    const r = el.getBoundingClientRect();
    if (r.width > fenster.innerWidth * .6 && r.height > fenster.innerHeight * .5) return null;
    return el;
  }

  // Kein „In neuem Fenster öffnen“ durch langes Drücken oder Ziehen einer Kachel
  function haltenSichern(doc) {
    const fenster = doc.defaultView, LANG = 400;
    const stil = doc.createElement('style');
    stil.textContent = 'a[href]:not([href^="mailto:"]):not([href^="tel:"]),button{-webkit-touch-callout:none}'
      + '.shbtn,.gbtn,button{-webkit-user-select:none;user-select:none}';
    (doc.head || doc.documentElement).append(stil);
    const link = ziel => { const el = knopf(ziel); return el && el.matches('a[href]') ? el : null; };
    const whiteboard = () => { try { return !!fenster.top.isWhiteboardUser?.(); } catch (e) { return false; } };
    let halt = null, zeiger = 'mouse', ersatz = null;
    doc.addEventListener('pointerdown', e => {
      zeiger = e.pointerType || 'mouse';
      const el = zeiger !== 'mouse' && e.isPrimary !== false && link(e.target);
      halt = el ? {el, x: e.clientX, y: e.clientY, seit: performance.now()} : null;
    }, {capture: true, passive: true});
    doc.addEventListener('pointercancel', () => { halt = null; }, {capture: true, passive: true});
    doc.addEventListener('contextmenu', e => {
      // Rechtsklick mit der Maus am PC bleibt möglich
      if ((zeiger !== 'mouse' || whiteboard()) && link(e.target)) e.preventDefault();
    }, true);
    doc.addEventListener('dragstart', e => {
      const start = e.target?.nodeType === 1 ? e.target : e.target?.parentElement;
      // Bereiche, in denen Verschieben gewollt ist (Startseite bearbeiten), tragen draggable="true"
      if (start && !start.closest('[draggable=true]') && link(start)) e.preventDefault();
    }, true);
    // Nach langem Halten melden manche Browser keinen Klick mehr: dann selbst auslösen, aber nie doppelt
    doc.addEventListener('pointerup', e => {
      const h = halt; halt = null;
      if (!h || performance.now() - h.seit < LANG || Math.hypot(e.clientX - h.x, e.clientY - h.y) > 12) return;
      const lauf = ersatz = {el: h.el, fertig: false};
      setTimeout(() => {
        if (lauf.fertig || !h.el.isConnected) return;
        lauf.fertig = true; h.el.click();
        setTimeout(() => { if (ersatz === lauf) ersatz = null; }, 400);
      }, 60);
    }, {capture: true, passive: true});
    fenster.addEventListener('click', e => {
      if (!ersatz || !e.isTrusted || !ersatz.el.contains(e.target)) return;
      if (ersatz.fertig) { e.preventDefault(); e.stopImmediatePropagation(); } else ersatz.fertig = true;
    }, true);
  }

  function anbringen(doc) {
    if (!doc || doc[MERKER]) return;
    // Der Homepage-Baukasten bringt seine Effekte schon selbst mit
    if (/\/homepage-baukasten\.html$/.test(doc.location?.pathname || '')) return;
    doc[MERKER] = true;
    haltenSichern(doc);
    if (BEWEGT) effekte(doc);
    // Eingebettete Seiten (gleiche Herkunft) mitnehmen
    const rahmen = f => { try { anbringen(f.contentDocument); } catch (e) { /* fremde Seite */ } };
    doc.addEventListener('load', e => { if (e.target?.tagName === 'IFRAME') rahmen(e.target); }, true);
    doc.querySelectorAll('iframe').forEach(rahmen);
  }

  function effekte(doc) {
    const fenster = doc.defaultView, laeufe = new WeakMap(), glaenzt = new WeakMap();
    const ruhig = () => fenster.matchMedia('(prefers-reduced-motion:reduce)').matches;
    let aktiv = null, unterMaus = null;

    function groesse(el, ziel) {
      const alt = laeufe.get(el), jetzt = fenster.getComputedStyle(el).scale;
      const neu = el.animate([{scale: jetzt === 'none' ? '1' : jetzt}, {scale: String(ziel)}],
        {duration: ruhig() ? 1 : DAUER, easing: KURVE, fill: 'forwards'});
      if (alt) alt.cancel();
      laeufe.set(el, neu);
      if (ziel === 1) neu.onfinish = () => { neu.cancel(); if (laeufe.get(el) === neu) laeufe.delete(el); };
    }
    // Breite Knöpfe wachsen höchstens um ein paar Pixel, damit sie nichts verdecken
    const gross = el => ruhig() ? 1 : Math.min(GROSS, 1 + 10 / Math.max(1, el.offsetWidth || 1));

    // Beim Drücken blitzt der ganze Knopf sofort silbern auf, damit auch kurzes Antippen sichtbar ist
    function glanz(el, gedrueckt) {
      if (ruhig()) return;
      if (glaenzt.has(el)) { if (!gedrueckt) return; glaenzt.get(el)(); }
      const r = el.getBoundingClientRect();
      if (r.width < 24 || r.height < 16) return;
      const stil = fenster.getComputedStyle(el), wabe = /url\([^)]*wabe[^)]*\)/.exec(stil.backgroundImage)?.[0];
      const schicht = doc.createElement('span'), streifen = doc.createElement('span');
      schicht.className = 'ecw-glanz'; schicht.setAttribute('aria-hidden', 'true');
      schicht.style.cssText = 'all:initial;position:fixed;display:block;overflow:hidden;pointer-events:none;z-index:2147483000;left:' + r.left + 'px;top:' + r.top + 'px;width:' + r.width + 'px;height:' + r.height + 'px';
      schicht.style.borderRadius = stil.borderRadius;
      if (stil.clipPath !== 'none') schicht.style.clipPath = stil.clipPath;
      if (wabe) { schicht.style.webkitMask = wabe + ' center/100% 100% no-repeat'; schicht.style.mask = wabe + ' center/100% 100% no-repeat'; }
      streifen.style.cssText = 'all:initial;position:absolute;display:block;pointer-events:none;top:-20%;bottom:-20%;left:-70%;width:60%;background:linear-gradient(90deg,transparent,rgba(170,178,190,.5) 22%,rgba(255,255,255,.95) 50%,rgba(170,178,190,.5) 78%,transparent)';
      schicht.append(streifen);
      // In offenen Dialogen und im Vollbild muss die Schicht darin liegen, sonst wäre sie verdeckt
      const voll = doc.fullscreenElement;
      (el.closest('dialog[open]') || (voll && voll !== doc.documentElement && voll.contains(el) ? voll : doc.documentElement)).append(schicht);
      const s = schicht.getBoundingClientRect();
      if (Math.abs(s.left - r.left) > .5 || Math.abs(s.top - r.top) > .5) {
        schicht.style.left = 2 * r.left - s.left + 'px'; schicht.style.top = 2 * r.top - s.top + 'px';
      }
      const von = gedrueckt ? '75%' : '0%';
      const lauf = streifen.animate([{transform: 'translateX(' + von + ') skewX(-20deg)'}, {transform: 'translateX(320%) skewX(-20deg)'}], {duration: GLANZ, easing: 'cubic-bezier(.3,.5,.5,1)', fill: 'forwards'});
      if (gedrueckt) schicht.animate([{backgroundColor: 'rgba(225,230,238,.42)'}, {backgroundColor: 'rgba(225,230,238,0)'}], {duration: GLANZ * .7, easing: 'ease-out'});
      const ende = () => { schicht.remove(); if (glaenzt.get(el) === ende) glaenzt.delete(el); };
      glaenzt.set(el, ende);
      lauf.onfinish = ende;
      // Verschwindet, verschiebt oder verdeckt sich der Knopf (Seite gewechselt, gescrollt), verschwindet auch der Glanz
      (function wache() {
        if (!schicht.isConnected) return;
        const n = el.getBoundingClientRect(), x = n.left + n.width / 2, y = n.top + n.height / 2;
        const oben = doc.elementFromPoint(x, y);
        const weg = !el.isConnected || !n.width || Math.abs(x - r.left - r.width / 2) > 3 || Math.abs(y - r.top - r.height / 2) > 3
          || (oben && !el.contains(oben) && !oben.contains(el));
        if (weg) { lauf.cancel(); ende(); } else fenster.requestAnimationFrame(wache);
      })();
    }

    function los() {
      if (!aktiv) return;
      const {el, seit} = aktiv; aktiv = null;
      // Auch ein ganz kurzes Antippen soll sichtbar sein
      const rest = 90 - (performance.now() - seit), zurueck = () => { if (aktiv?.el !== el) groesse(el, unterMaus === el ? gross(el) : 1); };
      if (rest > 0) setTimeout(zurueck, rest); else zurueck();
    }
    const horche = (art, f) => doc.addEventListener(art, f, {capture: true, passive: true});
    horche('pointerdown', e => {
      if (e.button || e.isPrimary === false) return;
      los();
      const el = knopf(e.target);
      if (!el) return;
      aktiv = {el, seit: performance.now()};
      glanz(el, true); groesse(el, KLEIN);
    });
    for (const art of ['pointerup', 'pointercancel', 'dragend']) horche(art, los);
    function maus(el) {
      if (el === unterMaus) return;
      const alt = unterMaus; unterMaus = el;
      if (alt && aktiv?.el !== alt) groesse(alt, 1);
      if (el && aktiv?.el !== el) { glanz(el); groesse(el, gross(el)); }
    }
    horche('pointerover', e => { if (e.pointerType === 'mouse' && !e.buttons) maus(knopf(e.target)); });
    horche('pointerout', e => { if (e.pointerType === 'mouse' && !e.relatedTarget) maus(null); });
    fenster.addEventListener('blur', () => { los(); maus(null); });
  }
  anbringen(document);
})();
