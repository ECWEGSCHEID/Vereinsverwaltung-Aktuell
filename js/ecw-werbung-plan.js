/* EC Wegscheid · Werbung auf StockTV – gemeinsame Berechnung (V3.1.212)
   Wird von ecw-werbung-anzeige.html (Raspberrys) und ecw-werbung.html (Steuerung) benutzt,
   damit alle Fernseher und die Vorschau dasselbe Ergebnis ausrechnen – ohne Absprache untereinander.

   Modus „durchlauf“: Alle aktiven Bilder liegen auf einem Kreis. Die laufenden Bahnen sind die
   ersten Plätze des Kreises, weitere Bilder warten auf den übrigen Plätzen. Nach jeder Wechselzeit
   rückt alles einen Platz weiter: Bild auf Bahn 1 → Bahn 2 → … → letzte laufende Bahn → Warteplätze
   → wieder erste Bahn. Bahnen, deren Raspberry nicht läuft, werden einfach übersprungen.
   Takt: (Serverzeit / Wechselzeit) – alle Geräte springen gleichzeitig. */
(function (g) {
  'use strict';
  const FRISCH_MS = 150000;   // Lebenszeichen jede Minute -> 2,5 Minuten Toleranz
  const ms = v => v && typeof v.toMillis === 'function' ? v.toMillis() : (typeof v === 'number' ? v : 0);

  function aktiveMedien(medien) {
    return (medien || []).filter(m => m && m.aktiv !== false && m.src)
      .sort((a, b) => (a.reihenfolge ?? 0) - (b.reihenfolge ?? 0));
  }
  function wechselMs(status) {
    const s = Math.round(Number(status && status.wechselSek) || 15);
    return Math.min(600, Math.max(5, s)) * 1000;
  }
  /* Minuten ohne Eingabe, bis nach einer Tasten-Pause wieder Werbung kommt (V3.1.291). */
  function pauseMin(status) {
    const m = Math.round(Number(status && status.pauseMin) || 3);
    return Math.min(30, Math.max(1, m));
  }
  /* Bahnen, die gerade Werbung zeigen: ausgewählt + frisches Lebenszeichen (eigene Bahn zählt immer).
     Eine Bahn, an der StockTV gerade bedient wird (pause: true vom Raspberry), wird übersprungen. */
  function laufendeBahnen(status, anzeigen, jetzt, eigene) {
    const gew = ((status && status.bahnen) || []).map(Number);
    return [1, 2, 3, 4].filter(n => {
      if (!gew.includes(n)) return false;
      if (n === eigene) return true;
      const a = anzeigen && anzeigen['bahn' + n];
      return !!a && a.pause !== true && jetzt - ms(a.zuletzt) < FRISCH_MS;
    });
  }
  /* Liefert {bahnNr: medium} für den Durchlauf. */
  function durchlauf(medien, bahnen, takt) {
    const l = aktiveMedien(medien), N = l.length, k = bahnen.length, R = Math.max(N, k), plan = {};
    if (!N || !k) return plan;
    bahnen.forEach((bahn, j) => {
      const p = ((j - takt) % R + R) % R;               // Startplatz des Bildes, das jetzt hier steht
      const idx = (p < k ? p : k + (R - 1 - p)) % N;     // Warteplätze so belegt, dass Bild k+1 als nächstes kommt
      plan[bahn] = l[idx];
    });
    return plan;
  }
  function takt(status, jetzt) { return Math.floor(jetzt / wechselMs(status)); }
  function restMs(status, jetzt) { const w = wechselMs(status); return w - (jetzt % w); }

  g.ecwWerbungPlan = { aktiveMedien, wechselMs, pauseMin, laufendeBahnen, durchlauf, takt, restMs, FRISCH_MS, ms };
})(window);
