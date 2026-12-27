/* EC Wegscheid – Ruhebildschirm am Informationssystem (seit V3.1.292)
   Wird die Startseite eine einstellbare Zeit nicht bedient, zeigt das Informationssystem im Vollbild
   oben immer „Halle jetzt“ (Uhr, Datum, Temperaturen) und darunter abwechselnd:
   Nächste Termine (mit gemeldeten Spielern und freien Plätzen), Letzte Ergebnisse,
   eine Tabelle (pro Durchlauf die nächste: Duo Cup, Solo Pyramide, Ziel-JM, Vereinsmeisterschaft,
   Vereinsrangliste), Geburtstage der nächsten 7 Tage und Vereinsnachrichten.
   Antippen irgendwo → Startseite. Ist die Begrüßung eingeschaltet, hat sie Vorrang.
   Einstellungen: Nützliches › Ruhebildschirm (auch am Informationssystem) und Verwaltung › Startseite verwalten › Ruhebildschirm, gespeichert in appSettings/ruhebildschirm
   {an, minuten, sekunden, seiten:{termine,ergebnisse,tabelle,geburtstage,nachrichten}, tabellen:{duo,pyramide,jm,vm,rangliste}}
   (eigener Regelblock ab V3.1.293, damit auch das Konto Informationssystem speichern darf). Liest nur. */
(function(){
  'use strict';
  const DOC = ['appSettings', 'ruhebildschirm'];
  const SEITEN = [['termine', 'Nächste Termine'], ['ergebnisse', 'Letzte Ergebnisse'], ['tabelle', 'Tabelle'], ['geburtstage', 'Geburtstage'], ['nachrichten', 'Vereinsnachrichten']];
  const TABELLEN = [['duo', 'Duo Cup'], ['pyramide', 'Solo Pyramide'], ['jm', 'Ziel-Jahresmeisterschaft'], ['vm', 'Vereinsmeisterschaft'], ['rangliste', 'Vereinsrangliste']];
  const STANDARD = {an: false, minuten: 5, sekunden: 15, seiten: {}, tabellen: {}};
  let cfg = {...STANDARD}, abo = null, el = null, letzteAktion = Date.now(), seiteNr = -1, tabNr = -1, wechsel = null, uhr = null, vorschau = false;
  const EVENTS = ['pointerdown', 'keydown', 'wheel', 'touchstart'];

  const esc = x => String(x ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
  const clean = x => String(x ?? '').replace(/\s+/g, ' ').trim();
  const db = () => window.firestoreDb;
  const seiteAn = k => cfg.seiten?.[k] !== false;
  const tabelleAn = k => cfg.tabellen?.[k] !== false;
  const minuten = () => Math.max(1, Math.min(60, Math.round(Number(cfg.minuten) || 5)));
  const sekunden = () => Math.max(5, Math.min(120, Math.round(Number(cfg.sekunden) || 15)));

  function anzeigeGeraet() {
    try { return !!window.firebaseAuthUser && (isWhiteboardKioskAccount() || isWhiteboardUser()); } catch (e) { return false; }
  }

  /* ---------- Bedienung erkennen (auch in eingebetteten Seiten) ---------- */
  const beobachtet = new WeakSet();
  function aktion() { letzteAktion = Date.now(); }
  function beobachten(win) {
    try { if (!win || beobachtet.has(win)) return; beobachtet.add(win); EVENTS.forEach(ev => win.addEventListener(ev, aktion, {capture: true, passive: true})); } catch (e) {}
  }
  function framesBeobachten(doc) {
    try { doc.querySelectorAll('iframe').forEach(f => { try { beobachten(f.contentWindow); framesBeobachten(f.contentDocument); } catch (e) {} }); } catch (e) {}
  }
  beobachten(window);

  /* ---------- Datum ---------- */
  const heuteIso = () => { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
  function iso(v) {
    const s = clean(v); let m = s.match(/^(\d{4})-(\d{2})-(\d{2})/); if (m) return m[1] + '-' + m[2] + '-' + m[3];
    m = s.match(/^(\d{1,2})\.(\d{1,2})\.(\d{4})/); return m ? m[3] + '-' + m[2].padStart(2, '0') + '-' + m[1].padStart(2, '0') : '';
  }
  const TAG = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'], TAG_LANG = ['Sonntag', 'Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag'];
  const dt = i => new Date(i + 'T12:00:00');
  const kurz = i => TAG[dt(i).getDay()] + ' ' + i.slice(8, 10) + '.' + i.slice(5, 7) + '.';
  const tm = i => i.slice(8, 10) + '.' + i.slice(5, 7) + '.';
  const plusTage = (i, n) => { const d = dt(i); d.setDate(d.getDate() + n); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
  const abgesagt = x => x.cancelled === true || x.canceled === true || /\b(abgesagt|storniert|entfällt|entfallen)\b/i.test(clean(x.name));

  /* ---------- Daten ---------- */
  const planner = () => (typeof data !== 'undefined' && Array.isArray(data.tournamentPlanner) ? data.tournamentPlanner : []).filter(x => x && !abgesagt(x));
  function spielerPlaetze(x) {
    try { if (typeof tpAllowsPlayers === 'function' && !tpAllowsPlayers(x.type)) return 0; } catch (e) {}
    if (!/turnier|meisterschaft/i.test(x.type || '')) return 0;
    try { return typeof tpContestSlots === 'function' ? tpContestSlots(x.contestClass) : 4; } catch (e) { return 4; }
  }
  function termine() {
    const h = heuteIso();
    return planner().filter(x => iso(x.date) >= h).sort((a, b) => (iso(a.date) + (a.time || '')).localeCompare(iso(b.date) + (b.time || ''))).map(x => {
      const plaetze = spielerPlaetze(x), alle = (x.players || []).slice(0, plaetze || 4).map(clean);
      const belegt = alle.filter(Boolean).length, namen = alle.filter(n => n && !/^x$/i.test(n));
      return {datum: iso(x.date), zeit: clean(x.time), name: clean(x.name) || clean(x.type) || 'Termin', ort: clean(x.location), plaetze, namen, frei: plaetze ? Math.max(0, plaetze - belegt) : null};
    });
  }
  function ergebnisse() {
    const h = heuteIso();
    return planner().filter(x => x.ergebnis && Number(x.ergebnis.platz) > 0 && iso(x.date) && iso(x.date) <= h)
      .sort((a, b) => iso(b.date).localeCompare(iso(a.date)))
      .map(x => ({datum: iso(x.date), name: clean(x.name) || 'Turnier', klasse: clean(x.contestClass), platz: Number(x.ergebnis.platz), von: Number(x.ergebnis.von) || 0}));
  }
  const cache = {};
  async function holen(sammlung, id, maxAlter = 120000) {
    const k = sammlung + '/' + id, c = cache[k];
    if (c && Date.now() - c.zeit < maxAlter) return c.wert;
    try { const s = await db().collection(sammlung).doc(id).get(); cache[k] = {zeit: Date.now(), wert: s.exists ? s.data() : null}; }
    catch (e) { cache[k] = {zeit: Date.now(), wert: c?.wert ?? null}; }
    return cache[k].wert;
  }
  async function geburtstage() {
    const d = await holen('ecw', 'publicMembers', 600000), h = heuteIso(), jahr = Number(h.slice(0, 4)), out = [];
    for (const m of (Array.isArray(d?.members) ? d.members : [])) {
      if (clean(m.exitType) || clean(m.exitDate)) continue;
      const g = iso(m.birthDate); if (!g) continue;
      for (let i = 0; i < 7; i++) {
        const tag = plusTage(h, i);
        if (tag.slice(5) !== g.slice(5)) continue;
        const alter = Number(tag.slice(0, 4)) - Number(g.slice(0, 4));
        out.push({tag, i, name: clean(m.lastName + ' ' + m.firstName), rund: alter > 0 && (alter % 10 === 0 || (alter >= 75 && alter % 5 === 0)) ? alter : 0});
      }
    }
    void jahr;
    return out.sort((a, b) => a.i - b.i || a.name.localeCompare(b.name, 'de'));
  }
  function nachrichten() {
    const n = typeof data !== 'undefined' && Array.isArray(data.news) ? data.news : [];
    return n.filter(x => x && x.active !== false && (typeof newsDateActive !== 'function' || newsDateActive(x)) && clean(x.text))
      .map(x => ({titel: x.showTitle && x.title ? clean(x.title) : '', text: clean(x.text)}));
  }

  /* Tabellen: jede liefert {titel, kopf:[...], zeilen:[[...]], ausrichtung:[...]} oder null */
  async function tabelleDuo() {
    const d = await holen('turnierauswertung', 'cup');
    const alle = Object.entries(d?.tournaments || {}).filter(([, t]) => t && typeof t === 'object' && /duo/i.test(t.name || ''));
    if (!alle.length || typeof window.ecwCupStandings !== 'function') return [];
    const jahr = t => Math.max(0, ...String(t.name || '').match(/\d{4}/g)?.map(Number) || [0]);
    alle.sort((a, b) => jahr(a[1]) - jahr(b[1]) || String(a[0]).localeCompare(String(b[0])));
    const [, t] = alle[alle.length - 1], gruppen = Object.entries(t.groups || {});
    return gruppen.map(([gid, g]) => {
      const tab = window.ecwCupStandings(g).filter(r => !r.dq && !r.dnf);
      if (!tab.length) return null;
      return {titel: clean(t.name) + (gruppen.length > 1 ? ' – ' + (clean(g.name) || gid) : '') + ' – Zwischenstand', kopf: ['Platz', 'Mannschaft', 'Spiele', 'Sätze', 'Punkte'],
        zeilen: tab.map((r, i) => [i + 1 + '.', r.name, r.played, r.sets, r.points])};
    }).filter(Boolean);
  }
  async function tabellePyramide() {
    const rl = await holen('turnierauswertung', 'rangliste');
    if (!rl?.config?.pyramidOn) return [];
    const d = await holen('soloPyramide', 'state');
    const sp = (Array.isArray(d?.players) ? d.players : []).map((p, i) => [i + 1, typeof p === 'string' ? clean(p) : '']).filter(([, n]) => n && n !== 'FREI');
    return sp.length ? [{titel: 'Solo Pyramide Herren – aktueller Stand', kopf: ['Platz', 'Spieler'], zeilen: sp.map(([i, n]) => [i + '.', n])}] : [];
  }
  async function tabelleJm() {
    const d = await holen('turnierauswertung', 'jahresmeisterschaft'), st = d?.state;
    const sp = Array.isArray(st?.players) ? st.players : [];
    if (!sp.length) return [];
    const zeilen = sp.map(p => {
      const r = Array.from({length: 6}, (_, i) => { const x = p?.r?.[i]; const s = Array.isArray(x) ? x : x?.__ecwNestedArrayV1; return Array.isArray(s) && s.every(Number.isFinite) ? s.reduce((a, b) => a + b, 0) : 0; });
      const sum = r.reduce((a, b) => a + b, 0), streich = Math.min(...r);
      return {name: clean(p?.n), sum, streich, erg: sum - streich};
    }).filter(z => z.name).sort((a, b) => b.erg - a.erg);
    let rang = 0, vor = null;
    return [{titel: (clean(st.title) || 'Ziel-Jahresmeisterschaft') + ' – Zwischenstand', kopf: ['Platz', 'Schütze', 'Gesamt', 'Streich', 'Ergebnis'],
      zeilen: zeilen.map((z, i) => { if (z.erg !== vor) rang = i + 1; vor = z.erg; return [rang + '.', z.name, z.sum, z.streich, z.erg]; })}];
  }
  async function tabelleVm() {
    const rl = await holen('turnierauswertung', 'rangliste');
    const evs = (rl?.config?.events || []).filter(e => e && (e.category === 'Vereinsmeisterschaft' || e.type === 'vm') && (e.rows || []).length);
    if (!evs.length) return [];
    evs.sort((a, b) => String(a.date || a.season || '').localeCompare(String(b.date || b.season || '')));
    const e = evs[evs.length - 1];
    return [{titel: 'Vereinsmeisterschaft' + (e.season ? ' ' + e.season : '') + (e.date ? ' – ' + iso(e.date).split('-').reverse().join('.') : ''), kopf: ['Platz', 'Mannschaft'],
      zeilen: [...e.rows].sort((a, b) => Number(a.rank) - Number(b.rank)).map(r => [Number(r.rank) + '.', (r.players || []).map(clean).filter(Boolean).join(' · ')])}];
  }
  async function tabelleRangliste() {
    const rl = await holen('turnierauswertung', 'rangliste');
    const rows = rl?.visible === true && Array.isArray(rl.rows) ? rl.rows : [];
    return rows.length ? [{titel: 'Vereinsrangliste' + (rl.season || rl.config?.season ? ' ' + (rl.season || rl.config.season) : ''), kopf: ['Platz', 'Spieler', 'Punkte'], zeilen: rows.map(r => [r.rank + '.', clean(r.name), Math.round(Number(r.total) || 0)])}] : [];
  }
  const TAB_FN = {duo: tabelleDuo, pyramide: tabellePyramide, jm: tabelleJm, vm: tabelleVm, rangliste: tabelleRangliste};
  async function naechsteTabelle() {
    const liste = [];
    for (const [k] of TABELLEN) if (tabelleAn(k)) { try { liste.push(...(await TAB_FN[k]())); } catch (e) { console.warn('Ruhebildschirm Tabelle', k, e); } }
    if (!liste.length) return null;
    tabNr = (tabNr + 1) % liste.length;
    return {...liste[tabNr], nr: tabNr, von: liste.length, weiter: liste.length > 1 ? liste[(tabNr + 1) % liste.length].titel.replace(/ – (Zwischenstand|aktueller Stand)$/, '') : ''};
  }

  /* ---------- Anzeige ---------- */
  const CSS = `#ecwRuhe{position:fixed;inset:0;z-index:2147483500;--u:min(1vw,1.7778vh);--f:1;display:flex;flex-direction:column;gap:calc(var(--u)*1);padding:calc(var(--u)*1.75) calc(var(--u)*3.75) calc(var(--u)*1.4);box-sizing:border-box;color:#fff;font-family:system-ui,'Segoe UI',Arial,sans-serif;background:#120507 url(assets/hintergrund-carbon-rot.jpg) center/cover no-repeat;cursor:pointer;overflow:hidden;user-select:none}
#ecwRuhe .rb-logo{position:absolute;left:50%;top:54%;transform:translate(-50%,-50%);height:78%;opacity:.16;pointer-events:none}
#ecwRuhe .rb-box{position:relative;background:linear-gradient(180deg,rgba(28,28,32,.62),rgba(12,12,14,.62));border:2px solid rgba(220,224,230,.75);border-radius:calc(var(--u)*.9);box-shadow:0 8px 28px rgba(0,0,0,.55)}
#ecwRuhe .rb-halle{display:flex;align-items:center;gap:calc(var(--u)*1);padding:calc(var(--u)*.9) calc(var(--u)*1.1)}
#ecwRuhe .rb-zeit{min-width:calc(var(--u)*15)}#ecwRuhe .rb-zeit small{display:block;font-size:calc(var(--u)*1.25);font-weight:700;color:#ffb9bf}
#ecwRuhe .rb-uhr{font-size:calc(var(--u)*4);font-weight:800;line-height:1}#ecwRuhe .rb-datum{font-size:calc(var(--u)*1.2);opacity:.9}
#ecwRuhe .rb-temps{display:flex;gap:calc(var(--u)*.75);flex:1}
#ecwRuhe .rb-temp{flex:1;padding:calc(var(--u)*.6) calc(var(--u)*.9);text-align:center}
#ecwRuhe .rb-temp span{display:block;font-size:calc(var(--u)*1.12);opacity:.85}#ecwRuhe .rb-temp b{display:block;font-size:calc(var(--u)*2.5);line-height:1.1}#ecwRuhe .rb-temp em{font-style:normal;font-size:calc(var(--u)*1);opacity:.8}
#ecwRuhe .rb-inhalt{flex:1;min-height:0;display:flex;flex-direction:column;overflow:hidden;transition:opacity .6s}
#ecwRuhe .rb-tit{font-size:calc(var(--u)*1.85);font-weight:800;padding:calc(var(--u)*.6) calc(var(--u)*1.25);background:linear-gradient(180deg,#c8202f,#8e0f1a);border-bottom:2px solid rgba(220,224,230,.75);border-radius:calc(var(--u)*.75) calc(var(--u)*.75) 0 0;text-shadow:0 2px 3px #0008}
#ecwRuhe .rb-liste{flex:1;min-height:0;overflow:hidden;--f:1}
#ecwRuhe .rb-z{display:grid;align-items:center;gap:calc(var(--u)*.9);padding:calc(var(--u)*.55*var(--f)) calc(var(--u)*1.25);border-bottom:1px solid rgba(255,255,255,.14);font-size:calc(var(--u)*1.38*var(--f))}
#ecwRuhe .rb-z.kopf{font-size:calc(var(--u)*1.05);opacity:.75}
#ecwRuhe .rb-klein{font-size:calc(var(--u)*1.12*var(--f));opacity:.8}#ecwRuhe .rb-sp{font-size:calc(var(--u)*1.12*var(--f));color:#ffc9ce}
#ecwRuhe .rb-frei{border-radius:8px;padding:calc(var(--u)*.25) calc(var(--u)*.75);font-weight:800;white-space:nowrap;font-size:calc(var(--u)*1.2*var(--f));background:#1f8a4c}#ecwRuhe .rb-frei.voll{background:rgba(255,255,255,.18)}
#ecwRuhe .rb-r{text-align:right}#ecwRuhe .rb-gold{color:#ffd37a}#ecwRuhe .rb-gross{font-size:calc(var(--u)*1.62*var(--f));font-weight:800}
#ecwRuhe .rb-fuss{padding:calc(var(--u)*.5) calc(var(--u)*1.25);font-size:calc(var(--u)*1.05);opacity:.8}
#ecwRuhe .rb-leer{padding:calc(var(--u)*2);font-size:calc(var(--u)*1.6);opacity:.85}
#ecwRuhe .rb-text{padding:calc(var(--u)*1.1) calc(var(--u)*1.5);font-size:calc(var(--u)*1.75);line-height:1.45}#ecwRuhe .rb-text p{margin:0 0 calc(var(--u)*1.1)}
#ecwRuhe .rb-punkte{position:relative;display:flex;justify-content:center;gap:calc(var(--u)*.6);align-items:center;font-size:calc(var(--u)*1.05)}
#ecwRuhe .rb-punkte i{width:calc(var(--u)*.9);height:calc(var(--u)*.9);border-radius:50%;background:rgba(255,255,255,.35);display:inline-block}#ecwRuhe .rb-punkte i.an{background:#fff}
#ecwRuhe .rb-punkte span{margin-left:calc(var(--u)*.9)}`;

  function aufbauen() {
    if (el) return el;
    if (!document.getElementById('ecwRuheCss')) { const st = document.createElement('style'); st.id = 'ecwRuheCss'; st.textContent = CSS; document.head.appendChild(st); }
    el = document.createElement('div'); el.id = 'ecwRuhe'; el.setAttribute('role', 'button'); el.setAttribute('aria-label', 'Ruhebildschirm – zum Bedienen antippen');
    const t = (n, id) => '<div class="rb-box rb-temp"><span>' + n + '</span><b data-t="' + id + '">–</b><em data-h="' + id + '"></em></div>';
    el.innerHTML = '<img class="rb-logo" src="assets/begruessung-logo.png" alt="">' +
      '<div class="rb-box rb-halle"><div class="rb-zeit"><small>Halle jetzt</small><div class="rb-uhr" data-uhr></div><div class="rb-datum" data-datum></div></div>' +
      '<div class="rb-temps">' + t('Halle', 'Halle') + t('Außen', 'Aussen') + t('Vereinsheim', 'Vereinsheim') + '</div></div>' +
      '<div class="rb-box rb-inhalt" data-inhalt></div><div class="rb-punkte" data-punkte></div>';
    // „click“ statt „pointerdown“: so löst das Antippen nicht zusätzlich etwas darunter aus
    el.addEventListener('click', e => { e.preventDefault(); e.stopPropagation(); verbergen(); aktion(); });
    document.body.appendChild(el);
    return el;
  }
  function halleAktualisieren() {
    if (!el) return;
    const d = new Date();
    el.querySelector('[data-uhr]').textContent = d.toLocaleTimeString('de-DE', {hour: '2-digit', minute: '2-digit'});
    el.querySelector('[data-datum]').textContent = TAG_LANG[d.getDay()] + ', ' + d.toLocaleDateString('de-DE', {day: 'numeric', month: 'long', year: 'numeric'});
    for (const id of ['Halle', 'Aussen', 'Vereinsheim']) {
      const t = clean(document.getElementById('ecwTemp' + id)?.textContent), h = clean(document.getElementById('ecwHumidity' + id)?.textContent);
      el.querySelector('[data-t="' + id + '"]').textContent = t && !/^--/.test(t) ? t : '–';
      el.querySelector('[data-h="' + id + '"]').textContent = h && h !== '–' ? '💧 ' + h : '';
    }
  }
  const tit = t => '<div class="rb-tit">' + esc(t) + '</div>';
  const leer = t => '<div class="rb-leer">' + esc(t) + '</div>';

  async function seiteHtml(k) {
    if (k === 'termine') {
      const l = termine();
      if (!l.length) return null;
      return tit('Nächste Termine') + '<div class="rb-liste" data-fuellen>' + l.map(t => '<div class="rb-z" style="grid-template-columns:calc(var(--u)*9.4) minmax(0,1fr) auto"><div><b>' + esc(kurz(t.datum)) + '</b>' +
        (t.zeit ? '<div class="rb-klein">' + esc(t.zeit) + ' Uhr</div>' : '') + '</div><div><b>' + esc(t.name) + '</b>' +
        (t.plaetze ? '<div class="rb-sp">' + (t.namen.length ? esc(t.namen.join(' · ')) : 'noch niemand gemeldet') + '</div>' : t.ort ? '<div class="rb-klein">' + esc(t.ort) + '</div>' : '') + '</div>' +
        (t.plaetze ? (t.frei > 0 ? '<span class="rb-frei">' + t.frei + (t.frei === 1 ? ' Platz' : ' Plätze') + ' frei</span>' : '<span class="rb-frei voll">voll</span>') : '<span></span>') + '</div>').join('') + '</div>';
    }
    if (k === 'ergebnisse') {
      const l = ergebnisse();
      if (!l.length) return null;
      return tit('Letzte Ergebnisse') + '<div class="rb-liste" data-fuellen>' + l.map(e => '<div class="rb-z" style="grid-template-columns:calc(var(--u)*6.9) minmax(0,1fr) calc(var(--u)*11) calc(var(--u)*10)"><b>' + esc(tm(e.datum)) + '</b><span>' + esc(e.name) + '</span><span class="rb-klein">' + esc(e.klasse) + '</span><span class="rb-r"><b class="rb-gross' + (e.platz <= 3 ? ' rb-gold' : '') + '">' + e.platz + '.</b>' + (e.von ? ' von ' + e.von : '') + '</span></div>').join('') + '</div>';
    }
    if (k === 'tabelle') {
      const t = await naechsteTabelle();
      if (!t) return null;
      const n = t.kopf.length, spalten = 'calc(var(--u)*4.4) minmax(0,1fr)' + ' calc(var(--u)*8)'.repeat(n - 2);
      const zelle = (v, i, gold) => i === 0 ? '<b class="rb-gross' + (gold ? ' rb-gold' : '') + '">' + esc(v) + '</b>' : i === 1 ? '<span style="font-weight:700">' + esc(v) + '</span>' : i === n - 1 ? '<span class="rb-r rb-gross">' + esc(v) + '</span>' : '<span class="rb-r" style="opacity:.85">' + esc(v) + '</span>';
      return tit(t.titel) + '<div class="rb-z kopf" style="grid-template-columns:' + spalten + '">' + t.kopf.map((h, i) => '<span' + (i > 1 ? ' class="rb-r"' : '') + '>' + esc(h) + '</span>').join('') + '</div>' +
        '<div class="rb-liste" data-alle>' + t.zeilen.map(z => '<div class="rb-z" style="grid-template-columns:' + spalten + '">' + z.map((v, i) => zelle(v, i, parseInt(z[0], 10) <= 3)).join('') + '</div>').join('') + '</div>' +
        (t.weiter ? '<div class="rb-fuss">Tabelle ' + (t.nr + 1) + ' von ' + t.von + ' · beim nächsten Durchlauf: ' + esc(t.weiter) + '</div>' : '');
    }
    if (k === 'geburtstage') {
      const l = await geburtstage();
      if (!l.length) return null;
      return tit('Wir gratulieren – Geburtstage der nächsten Woche') + '<div class="rb-liste" data-fuellen>' + l.map(g => '<div class="rb-z" style="grid-template-columns:calc(var(--u)*10.6) calc(var(--u)*6.9) minmax(0,1fr) auto;font-size:calc(var(--u)*1.62)"><b>' + (g.i === 0 ? 'Heute' : g.i === 1 ? 'Morgen' : TAG_LANG[dt(g.tag).getDay()]) + '</b><span style="opacity:.85">' + esc(tm(g.tag)) + '</span><span style="font-weight:800">🎂 ' + esc(g.name) + '</span><span class="rb-gold" style="font-weight:800">' + (g.rund ? g.rund + ' Jahre' : '') + '</span></div>').join('') + '</div>';
    }
    if (k === 'nachrichten') {
      const l = nachrichten();
      if (!l.length) return null;
      return tit('Vereinsnachrichten') + '<div class="rb-liste rb-text" data-fuellen>' + l.map(n => '<p>' + (n.titel ? '<b>' + esc(n.titel) + ' – </b>' : '') + esc(n.text) + '</p>').join('') + '</div>';
    }
    return null;
  }
  /* Liste an die Seite anpassen: Termine/Ergebnisse so viele wie passen, Tabellen immer alle (kleiner) */
  function einpassen(box) {
    const l = box.querySelector('[data-fuellen],[data-alle]'); if (!l) return;
    if (l.hasAttribute('data-alle')) {
      let f = 1; l.style.setProperty('--f', f);
      for (let i = 0; i < 12 && l.scrollHeight > l.clientHeight + 1; i++) { f = Math.max(.45, f * Math.max(.7, Math.min(.97, l.clientHeight / l.scrollHeight))); l.style.setProperty('--f', f.toFixed(3)); if (f <= .45) break; }
    }
    const unten = l.getBoundingClientRect().bottom;
    [...l.children].forEach(c => { if (c.getBoundingClientRect().bottom > unten + 1) c.remove(); });
  }
  async function zeigeNaechste(start) {
    if (!el) return;
    const aktiv = SEITEN.map(s => s[0]).filter(seiteAn);
    const box = el.querySelector('[data-inhalt]'), punkte = el.querySelector('[data-punkte]');
    for (let v = 0; v < aktiv.length; v++) {
      seiteNr = start ? 0 : (seiteNr + 1) % Math.max(1, aktiv.length); start = false;
      const k = aktiv[seiteNr]; let html = null;
      try { html = await seiteHtml(k); } catch (e) { console.warn('Ruhebildschirm', k, e); }
      if (!el) return;
      if (!html) continue;
      box.style.opacity = '0';
      await new Promise(r => setTimeout(r, 350));
      if (!el) return;
      box.innerHTML = html; einpassen(box); box.style.opacity = '1';
      punkte.innerHTML = aktiv.map((x, i) => '<i class="' + (i === seiteNr ? 'an' : '') + '"></i>').join('') + '<span>Zum Bedienen antippen</span>';
      return;
    }
    box.innerHTML = leer('Willkommen beim EC Wegscheid'); punkte.innerHTML = '<span>Zum Bedienen antippen</span>';
  }
  function zeigen(alsVorschau) {
    if (el) return;
    vorschau = !!alsVorschau; aufbauen(); halleAktualisieren(); seiteNr = -1;
    zeigeNaechste(true);
    clearInterval(uhr); uhr = setInterval(halleAktualisieren, 5000);
    clearInterval(wechsel); wechsel = setInterval(() => zeigeNaechste(false), sekunden() * 1000);
  }
  function verbergen() {
    clearInterval(uhr); clearInterval(wechsel); uhr = wechsel = null;
    if (el) { el.remove(); el = null; }
    const warVorschau = vorschau; vorschau = false;
    if (warVorschau) return;
    try { if (typeof showView === 'function' && document.getElementById('startseite') && !document.getElementById('startseite').classList.contains('active')) showView('startseite'); } catch (e) {}
  }

  /* ---------- Wann zeigen? ---------- */
  function startseiteRuhig() {
    const s = document.getElementById('startseite');
    if (!s?.classList.contains('active')) return false;
    if (typeof shOpen !== 'undefined' && shOpen >= 0) return false;
    if (document.getElementById('ecwBegruessung') || document.getElementById('ecwQrLogin') || document.querySelector('dialog[open]')) return false;
    if (window.ECWBegruessung?.aktiv?.()) return false;
    return true;
  }
  function pruefen() {
    framesBeobachten(document);
    if (el) {
      // Vorschau in der Verwaltung läuft unabhängig; sonst ausblenden, wenn etwas anderes Vorrang hat
      if (!vorschau && (!cfg.an || !anzeigeGeraet() || window.ECWBegruessung?.aktiv?.() || document.getElementById('ecwBegruessung'))) verbergen();
      return;
    }
    if (!cfg.an || !anzeigeGeraet() || !startseiteRuhig()) return;
    if (Date.now() - letzteAktion >= minuten() * 60000) zeigen(false);
  }

  /* ---------- Einstellungen ---------- */
  function laden() {
    if (!db() || !window.firebaseAuthUser) { setTimeout(laden, 3000); return; }
    if (abo) return;
    abo = db().collection(DOC[0]).doc(DOC[1]).onSnapshot(s => {
      const d = s.exists ? s.data() : {};
      cfg = {...STANDARD, ...d, seiten: d.seiten || {}, tabellen: d.tabellen || {}};
    }, () => { abo = null; setTimeout(laden, 60000); });
  }
  let adminBox = null;
  function admin(ziel) {
    adminBox = ziel; if (!ziel) return;
    const haken = (gruppe, k, t, an) => '<label style="display:flex;gap:8px;align-items:center;margin:4px 0"><input type="checkbox" data-rb="' + gruppe + ':' + k + '"' + (an ? ' checked' : '') + '> ' + esc(t) + '</label>';
    if (!document.getElementById('ecwRuheEinstCss')) { const c = document.createElement('style'); c.id = 'ecwRuheEinstCss'; c.textContent = '.ecw-ruhe-einst .card{background:rgba(20,20,24,.82);border:1px solid rgba(220,224,230,.6);border-radius:12px;color:#fff}.ecw-ruhe-einst .muted{color:#e6d6d8}.ecw-ruhe-einst input[type=checkbox]{width:24px;height:24px}.ecw-ruhe-einst input[type=number]{font-size:20px;padding:6px 8px;border-radius:8px;border:1px solid #888;background:#1b1c20;color:#fff}.ecw-ruhe-einst button{font-size:20px;padding:12px 18px;border-radius:10px}.ecw-ruhe-einst .row{display:flex;flex-wrap:wrap;align-items:center}'; document.head.appendChild(c); }
    ziel.innerHTML = '<p class="muted">Wird die Startseite am Informationssystem eine bestimmte Zeit nicht bedient, erscheint im Vollbild oben „Halle jetzt“ (Uhr und Temperaturen) und darunter abwechselnd die angehakten Seiten. Pro Durchlauf wird eine Tabelle gezeigt, beim nächsten Durchlauf die nächste. Antippen bringt die Startseite zurück. Ist die Begrüßung eingeschaltet, hat sie Vorrang.</p>' +
      '<div class="card" style="padding:12px;margin:10px 0">' + haken('x', 'an', 'Ruhebildschirm einschalten', cfg.an === true) +
      '<label style="display:flex;gap:8px;align-items:center;margin:8px 0">Start nach <input type="number" min="1" max="60" step="1" data-rb-zahl="minuten" value="' + minuten() + '" style="width:80px"> Minuten ohne Bedienung</label>' +
      '<label style="display:flex;gap:8px;align-items:center;margin:8px 0">Jede Seite <input type="number" min="5" max="120" step="1" data-rb-zahl="sekunden" value="' + sekunden() + '" style="width:80px"> Sekunden</label></div>' +
      '<div class="row" style="gap:16px;align-items:flex-start;flex-wrap:wrap"><div class="card" style="padding:12px;min-width:260px"><b>Seiten</b>' + SEITEN.map(([k, t]) => haken('seiten', k, t, seiteAn(k))).join('') + '</div>' +
      '<div class="card" style="padding:12px;min-width:260px"><b>Tabellen (abwechselnd)</b>' + TABELLEN.map(([k, t]) => haken('tabellen', k, t, tabelleAn(k))).join('') + '</div></div>' +
      '<div class="row" style="gap:8px;margin-top:12px"><button type="button" class="primary" data-rb-speichern>Ruhebildschirm speichern</button><button type="button" data-rb-vorschau>Vorschau anzeigen</button><span class="muted" data-rb-status></span></div>';
    ziel.querySelector('[data-rb-speichern]').onclick = speichern;
    ziel.querySelector('[data-rb-vorschau]').onclick = () => { try { ziel.closest('dialog')?.close(); } catch (e) {} verbergen(); setTimeout(() => zeigen(true), 50); };
  }
  async function speichern() {
    const z = adminBox, st = z.querySelector('[data-rb-status]'), neu = {seiten: {}, tabellen: {}};
    z.querySelectorAll('[data-rb]').forEach(c => { const [g, k] = c.dataset.rb.split(':'); if (g === 'x') neu[k] = c.checked; else neu[g][k] = c.checked; });
    z.querySelectorAll('[data-rb-zahl]').forEach(i => { neu[i.dataset.rbZahl] = Math.round(Number(i.value)) || STANDARD[i.dataset.rbZahl]; });
    neu.minuten = Math.max(1, Math.min(60, neu.minuten)); neu.sekunden = Math.max(5, Math.min(120, neu.sekunden));
    st.textContent = 'Speichern …';
    try { await db().collection(DOC[0]).doc(DOC[1]).set({...neu, geaendert: new Date().toISOString()}); cfg = {...STANDARD, ...neu}; st.textContent = 'Gespeichert.'; }
    catch (e) { st.textContent = 'Speichern fehlgeschlagen: ' + (e.code || e.message); }
  }

  window.ECWRuhebildschirm = {admin, zeigen: () => zeigen(true), verbergen, _setzen: c => { cfg = {...STANDARD, ...c}; }, _aktion: aktion, _weiter: () => zeigeNaechste(false)};
  laden();
  setInterval(pruefen, 1000);
})();
