// EC Wegscheid · Fenster-/Türzähler für Shelly Plug M Gen3 als BLU-Gateway (V3.1.311)
// Zählt jede Öffnung der angelernten Shelly BLU Door/Window sofort (auch kurze) und merkt sich
// die Zeit. Der ECWDRUCKSERVER liest die Zahlen jede Minute (KVS „ecwf_<Sensor-ID>“) und rechnet
// daraus heute / Monat / Jahr. Aufspielen: python3 ecw_shelly.py --fensterzaehler-installieren
// Je Sensor: a = MAC, n = Öffnungen gesamt, d = Sekunden geöffnet gesamt (abgeschlossene Öffnungen),
// o = offen seit (Unixzeit, 0 = zu), auf/zu = letzte Öffnung von/bis, l = längste Öffnung (Sek.)
let S = {};

function jetzt() {
  return Math.floor(Shelly.getComponentStatus("sys").unixtime);
}

function speichern(id, danach) {
  Shelly.call("KVS.Set", { key: "ecwf_" + id, value: JSON.stringify(S[id]) }, danach || null);
}

function aendern(id, offen) {
  let s = S[id];
  if (!s) return;
  let t = jetzt();
  if (offen && !s.o) {
    s.o = t;
    s.n = s.n + 1;
    s.auf = t;
    speichern(id);
  } else if (!offen && s.o) {
    let d = t - s.o;
    if (d < 0) d = 0;
    s.d = s.d + d;
    if (d > s.l) s.l = d;
    s.zu = t;
    s.o = 0;
    speichern(id);
  }
}

// V3.1.321: Sensoren wie der ECWDRUCKSERVER suchen – nur Einstellungen seitenweise lesen (mit „status“
// blättert der Plug nicht zuverlässig und Fenster fehlen), doppelte Einträge überspringen und danach
// jeden Fenstersensor einzeln der Reihe nach abfragen (ein Skript darf nur wenige Aufrufe gleichzeitig offen haben).
let gesehen = {};
let anzahl = 0;
let sensoren = [];

// V3.1.346: Den Zähler gleich beim Start mit 0 anlegen. Vorher entstand er erst mit der ersten Öffnung:
// bis dahin stand in der Anzeige „Zähl-Skript fehlt“, und diese erste Öffnung wurde nicht mitgezählt.
let fertig = false;
let suchtNeu = false;

function anmelden(nr) {
  if (nr >= sensoren.length) { fertig = true; return; }
  let id = sensoren[nr].id;
  let addr = sensoren[nr].addr;
  Shelly.call("KVS.Get", { key: "ecwf_" + id }, function (r) {
    let s = null;
    if (r && r.value) {
      try { s = JSON.parse(r.value); } catch (e) { s = null; }
    }
    let neu = !s || s.a !== addr;
    if (neu) s = { a: addr, n: 0, d: 0, o: 0, auf: 0, zu: 0, l: 0 };
    S[id] = s;
    Shelly.call("BTHomeSensor.GetStatus", { id: parseInt(id, 10) }, function (st) {
      let wert = st ? st.value : null;
      // Zustand beim Start übernehmen (z. B. nach Stromausfall), ohne eine Öffnung zu zählen
      if (wert === true && !s.o) { s.o = jetzt(); neu = true; }
      if (wert === false && s.o) { aendern(id, false); neu = false; }
      if (neu) speichern(id, function () { anmelden(nr + 1); });
      else anmelden(nr + 1);
    });
  });
}

function suchen(offset) {
  Shelly.call("Shelly.GetComponents", { offset: offset, dynamic_only: true, include: ["config"] }, function (r) {
    let liste = (r && r.components) || [];
    let neu = 0;
    for (let i = 0; i < liste.length; i++) {
      let c = liste[i];
      if (gesehen[c.key]) continue;
      gesehen[c.key] = true;
      neu++;
      anzahl++;
      if (c.key.indexOf("bthomesensor:") !== 0 || !c.config || c.config.obj_id !== 45) continue;
      sensoren.push({ id: c.key.slice(13), addr: c.config.addr });
    }
    if (neu && r.total && anzahl < r.total) suchen(offset + liste.length);
    else anmelden(0);
  });
}
suchen(0);

Shelly.addStatusHandler(function (e) {
  if (!e || typeof e.component !== "string" || e.component.indexOf("bthomesensor:") !== 0) return;
  if (!e.delta || typeof e.delta.value !== "boolean") return;
  let id = e.component.slice(13);
  let offen = e.delta.value;
  if (S[id]) { aendern(id, offen); return; }
  // V3.1.346: Sensor wurde erst nach dem Start angelernt – nachtragen, sonst zählt er bis zum nächsten Neustart nicht
  if (!fertig || suchtNeu) return;
  suchtNeu = true;
  Shelly.call("BTHomeSensor.GetConfig", { id: parseInt(id, 10) }, function (c) {
    suchtNeu = false;
    if (!c || c.obj_id !== 45 || S[id]) return;
    S[id] = { a: c.addr, n: 0, d: 0, o: 0, auf: 0, zu: 0, l: 0 };
    if (offen) aendern(id, true);
    else speichern(id);
  });
});
