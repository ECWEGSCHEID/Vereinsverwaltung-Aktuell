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

function speichern(id) {
  Shelly.call("KVS.Set", { key: "ecwf_" + id, value: JSON.stringify(S[id]) }, null);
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

function anmelden(id, addr, wert) {
  Shelly.call("KVS.Get", { key: "ecwf_" + id }, function (r) {
    let s = null;
    if (r && r.value) {
      try { s = JSON.parse(r.value); } catch (e) { s = null; }
    }
    if (!s || s.a !== addr) s = { a: addr, n: 0, d: 0, o: 0, auf: 0, zu: 0, l: 0 };
    S[id] = s;
    // Zustand beim Start übernehmen (z. B. nach Stromausfall), ohne eine Öffnung zu zählen
    if (wert === true && !s.o) { s.o = jetzt(); speichern(id); }
    if (wert === false && s.o) aendern(id, false);
  });
}

function suchen(offset) {
  Shelly.call("Shelly.GetComponents", { offset: offset, dynamic_only: true, include: ["config", "status"] }, function (r) {
    let liste = (r && r.components) || [];
    for (let i = 0; i < liste.length; i++) {
      let c = liste[i];
      if (c.key.indexOf("bthomesensor:") !== 0 || !c.config || c.config.obj_id !== 45) continue;
      anmelden(c.key.slice(13), c.config.addr, c.status ? c.status.value : null);
    }
    if (liste.length && r.total && offset + liste.length < r.total) suchen(offset + liste.length);
  });
}
suchen(0);

Shelly.addStatusHandler(function (e) {
  if (!e || typeof e.component !== "string" || e.component.indexOf("bthomesensor:") !== 0) return;
  if (!e.delta || typeof e.delta.value !== "boolean") return;
  aendern(e.component.slice(13), e.delta.value);
});
