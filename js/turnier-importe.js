/* Turnierverwaltung: Vereinsliste und vergangene Turniere importieren.
   Die Turnierverwaltung übergibt ihre Datenbank-Funktionen über ECWTurnierImporte.einrichten(). */
(function(root){
'use strict';
const L=root.ECWListenImport,KLASSEN={normal:'secondary',haupt:'primary'},ARTEN=['Herren','Damen','Mixed','Brotzeit'];
const MAIL=/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/;
const jeListe=(a,n)=>Array.from({length:Math.ceil(a.length/n)},(_,i)=>a.slice(i*n,(i+1)*n));
let T;

/* ---------- Vereine ---------- */
const VEREIN=[
  {k:'vereinszusatz',titel:'Vereinszusatz',namen:['Zusatz','Kürzel'],hinweis:'z. B. EC, ESC, SV'},
  {k:'name',titel:'Verein',namen:['Vereinsname','Name','Name des Vereins'],pflicht:true},
  {k:'strasse',titel:'Straße',namen:['Strasse','Straße und Hausnummer','Adresse','Anschrift']},
  {k:'plz',titel:'PLZ',namen:['Postleitzahl']},{k:'ort',titel:'Ort',namen:['Stadt','Gemeinde','Wohnort']},
  {k:'kontakte',titel:'Vorstand / Ansprechpartner',namen:['Ansprechpartner','Vorstand','Obmann','Kontakt','Kontaktperson'],hinweis:'mehrere mit Strichpunkt trennen'},
  {k:'telefon',titel:'Telefon',namen:['Telefonnummer','Tel','Handy','Mobil']},
  {k:'emails',titel:'E-Mail',namen:['Mail','E-Mail-Adresse','Email'],hinweis:'mehrere mit Strichpunkt trennen'},
  {k:'homepage',titel:'Homepage',namen:['Webseite','Website','Internet']},
  {k:'kategorie',titel:'Kategorie',hinweis:'1 = benachbart/befreundet, 2 = benachbarte Kreise, 3 = frühere Teilnehmer, 4 = noch nie dabei'},
  {k:'gewuenscht',titel:'Gewünschte Turniere',hinweis:'Herren, Damen, Mixed, Brotzeit – mehrere mit Komma trennen'}
];
const teilen=(v,re)=>[...new Set(String(v||'').split(re).map(x=>x.trim()).filter(Boolean))];
let vereinPlan=[];
function vereinePruefen(daten){
  vereinPlan=[];const alle=T.vereine(),voll=v=>L.schluessel((v.vereinszusatz||'')+' '+(v.name||'')),gesehen=new Set();
  return daten.map(d=>{
    const name=[d.vereinszusatz,d.name].filter(Boolean).join(' ')||'Zeile '+d.zeile;
    try{
      if(d.fehler.length)throw Error(d.fehler.join('; '));
      const k=voll(d);if(gesehen.has(k))throw Error('steht doppelt in der Datei');gesehen.add(k);
      const mails=teilen(d.emails,/[;,|\n]|\s+/),kontakte=teilen(d.kontakte,/[;|\n]|\s\/\s/),wunsch=teilen(d.gewuenscht,/[,;|\/]/).map(x=>ARTEN.find(a=>L.schluessel(a)===L.schluessel(x))||x);
      const falsch=mails.find(m=>!MAIL.test(m));if(falsch)throw Error('E-Mail-Adresse „'+falsch+'“ ist ungültig');
      const kat=d.kategorie&&(d.kategorie.match(/^[1-4](?!\d)/)||[])[0];if(d.kategorie&&!kat)throw Error('Kategorie muss 1, 2, 3 oder 4 sein');
      const fremd=wunsch.find(w=>!ARTEN.includes(w));if(fremd)throw Error('Gewünschtes Turnier „'+fremd+'“ ist unbekannt');
      let treffer=alle.filter(v=>voll(v)===k);
      if(!treffer.length)treffer=alle.filter(v=>L.schluessel(v.name)===L.schluessel(d.name)&&(!v.vereinszusatz||!d.vereinszusatz));
      if(treffer.length>1)throw Error('ist mehrfach in der Vereinsliste vorhanden');
      const alt=treffer[0];
      if(!alt){
        vereinPlan.push({neu:{name:d.name,vereinszusatz:d.vereinszusatz,vorstand:kontakte.join(' / '),ansprechpartner:kontakte.join(' / '),ansprechpartnerListe:kontakte,strasse:d.strasse,plz:d.plz,ort:d.ort,telefon:d.telefon,email:mails.join('; '),emails:mails,homepage:d.homepage,gewuenschteTurniere:wunsch,kategorie:kat||'',aktualisiertAm:''}});
        return {art:'neu',name,info:[d.plz,d.ort,mails.join(', ')].filter(Boolean).join(' · ')};
      }
      const f={},was=[];
      for(const [q,t] of [['vereinszusatz','Vereinszusatz'],['strasse','Straße'],['plz','PLZ'],['ort','Ort'],['telefon','Telefon'],['homepage','Homepage']])
        if(d[q]&&!alt[q]&&!(q==='strasse'&&alt.strasseHausnummer)){f[q]=d[q];was.push(t);}
      if(kat&&!alt.kategorie){f.kategorie=kat;was.push('Kategorie');}
      const m0=T.mails(alt),m1=[...m0,...mails.filter(m=>!m0.some(x=>x.toLowerCase()===m.toLowerCase()))];if(m1.length>m0.length){f.emails=m1;f.email=m1.join('; ');was.push('E-Mail');}
      const k0=T.kontakte(alt),k1=[...k0,...kontakte.filter(m=>!k0.some(x=>x.toLowerCase()===m.toLowerCase()))];if(k1.length>k0.length){f.ansprechpartnerListe=k1;f.ansprechpartner=f.vorstand=k1.join(' / ');was.push('Ansprechpartner');}
      if(wunsch.length&&!(alt.gewuenschteTurniere||[]).length){f.gewuenschteTurniere=wunsch;was.push('Gewünschte Turniere');}
      if(!was.length)return {art:'gleich',name};
      vereinPlan.push({id:alt.id,felder:f,vorher:Object.fromEntries(Object.keys(f).map(x=>[x,alt[x]??(Array.isArray(f[x])?[]:'')]))});
      return {art:'geaendert',name,info:was.join(', ')};
    }catch(e){return {art:'fehler',name,info:'Zeile '+d.zeile+': '+e.message};}
  });
}
async function vereineSpeichern(melden){
  const plan=vereinPlan;vereinPlan=[];let fertig=0;const angelegt=[];
  for(const teil of jeListe(plan,200)){
    const b=T.stapel();
    for(const x of teil){if(x.id)b.update(T.ref('vereine',x.id),{...x.felder,updatedAt:T.zeit()});else{x.neuId=T.neueId('vereine');b.set(T.ref('vereine',x.neuId),{...x.neu,createdAt:T.zeit(),updatedAt:T.zeit()});}}
    await b.commit();angelegt.push(...teil);fertig+=teil.length;melden(fertig+' von '+plan.length+' Vereinen gespeichert …');
  }
  return {text:'Fertig: '+plan.filter(x=>!x.id).length+' Vereine neu, '+plan.filter(x=>x.id).length+' ergänzt.',zurueck:async()=>{
    for(const teil of jeListe(angelegt,200)){const b=T.stapel();for(const x of teil)x.id?b.update(T.ref('vereine',x.id),{...x.vorher,updatedAt:T.zeit()}):b.delete(T.ref('vereine',x.neuId));await b.commit();}
    return 'Der Import wurde zurückgenommen.';}};
}

/* ---------- Vergangene Turniere ---------- */
const TURNIER=[
  {k:'turnier',titel:'Turniername',namen:['Turnier','Name','Bezeichnung','Veranstaltung'],pflicht:true},
  {k:'datum',titel:'Datum',namen:['Turnierdatum','Termin','Tag'],pflicht:true,art:'datum'},
  {k:'ort',titel:'Ort',namen:['Veranstaltungsort','Austragungsort','Halle']},{k:'veranstalter',titel:'Veranstalter',namen:['Ausrichter']},
  {k:'art',titel:'Turnierart',namen:['Kategorie','Art'],hinweis:ARTEN.join(', ')},
  {k:'mannschaft',titel:'Mannschaft',namen:['Verein','Team','Moarschaft','Teilnehmer'],hinweis:'eine Zeile je Mannschaft, zweite Mannschaft z. B. „SV Muster 2“'},
  {k:'platz',titel:'Platz',namen:['Rang','Platzierung'],hinweis:'optional'},{k:'punkte',titel:'Punkte',hinweis:'optional, z. B. 12:4'}
];
/* StockTV-Datei: eine Zeile je Mannschaft, nach der Rangfolge im Turnierarchiv */
function skmr(inhalt,dateiname){
  const xml=new DOMParser().parseFromString(inhalt,'application/xml');
  if(xml.querySelector('parsererror')||xml.documentElement.tagName!=='Turnier')throw Error(dateiname+': keine gültige SKMR-Datei');
  const val=(e,k)=>e?.getElementsByTagName(k)?.[0]?.textContent?.trim()||'';
  const teams=[...xml.getElementsByTagName('Mannschaft')].map(x=>({id:val(x,'StartNumber'),name:val(x,'TeamName'),points:0,minus:0,for:0,against:0})),je=new Map(teams.map(t=>[t.id,t]));
  let gespielt=0;
  for(const g of xml.getElementsByTagName('Spiel')){
    const ai=val(g,'StartnummerA'),bi=val(g,'StartnummerB'),a=je.get(ai),b=je.get(bi),s=g.getElementsByTagName('Spielstand')[0];if(ai===bi||!a||!b||!s)continue;
    const x=Number(val(s,'A')),y=Number(val(s,'B'));if(!Number.isFinite(x)||!Number.isFinite(y)||(!x&&!y))continue;
    gespielt++;a.for+=x;a.against+=y;b.for+=y;b.against+=x;
    if(x>y){a.points+=2;b.minus+=2;}else if(y>x){b.points+=2;a.minus+=2;}else{a.points++;a.minus++;b.points++;b.minus++;}
  }
  teams.sort((a,b)=>b.points-a.points||(b.for-b.against)-(a.for-a.against)||b.for-a.for||a.name.localeCompare(b.name,'de'));
  const roh=['DateOfTournament','TournamentDate','Date','Datum'].map(k=>val(xml,k)).find(Boolean)||'',tag=(roh.match(/\d{4}-\d{2}-\d{2}|\d{2}\.\d{2}\.\d{4}/)||[])[0]||'';
  const kopf={turnier:val(xml,'TournamentName')||dateiname.replace(/\.[^.]+$/,''),datum:L.datum(tag)||'',ort:val(xml,'Venue')||val(xml,'Location')||val(xml,'TournamentLocation'),veranstalter:val(xml,'Organizer'),art:'',zeile:dateiname,fehler:[]};
  if(!kopf.datum)kopf.fehler.push('In der Datei steht kein Datum. Bitte über „Älteres Turnier nachtragen“ anlegen');
  const liste=teams.filter(t=>t.name).map((t,i)=>({...kopf,mannschaft:t.name,platz:gespielt?String(i+1):'',punkte:'',wertung:gespielt?{points:t.points,minus:t.minus,for:t.for,against:t.against,diff:t.for-t.against}:null}));
  return liste.length?liste:[{...kopf,mannschaft:'',platz:'',punkte:''}];
}
let turnierPlan=[];
const ohneSpiel=n=>/^(frei|freilos|spielfrei)$/i.test(n);
function turnierePruefen(daten){
  turnierPlan=[];const gruppen=new Map(),da=new Set(T.turniere().map(t=>L.schluessel(t.name)+'|'+t.datum)),aus=[];
  for(const d of daten){
    if(d.fehler.length){aus.push({art:'fehler',name:d.turnier||'Zeile '+d.zeile,info:'Zeile '+d.zeile+': '+d.fehler.join('; ')});continue;}
    const k=L.schluessel(d.turnier)+'|'+d.datum;let g=gruppen.get(k);if(!g)gruppen.set(k,g={name:d.turnier,datum:d.datum,ort:'',veranstalter:'',art:'',teams:[],k,fehler:[]});
    for(const f of ['ort','veranstalter','art'])if(!g[f])g[f]=d[f]||'';
    if(!d.mannschaft||ohneSpiel(d.mannschaft))continue;
    if(d.platz&&!/^\d{1,3}\.?$/.test(d.platz)){g.fehler.push('Platz „'+d.platz+'“ ist keine Zahl');continue;}
    if(g.teams.some(t=>L.schluessel(t.name)===L.schluessel(d.mannschaft))){g.fehler.push('„'+d.mannschaft+'“ steht doppelt');continue;}
    const p=(d.punkte||'').match(/^(\d+)\s*:\s*(\d+)$/);
    g.teams.push({name:d.mannschaft,platz:parseInt(d.platz,10)||0,wertung:d.wertung||(p?{points:+p[1],minus:+p[2]}:null)});
  }
  for(const g of gruppen.values()){
    const art=g.art?ARTEN.find(a=>L.schluessel(g.art).startsWith(L.schluessel(a))):T.kategorie({name:g.name}),name=g.name+' · '+g.datum.split('-').reverse().join('.');
    if(!art)g.fehler.push('Turnierart „'+g.art+'“ ist unbekannt');
    if(g.datum>=T.heute())g.fehler.push('liegt nicht in der Vergangenheit');
    if(g.teams.length>200)g.fehler.push('hat mehr als 200 Mannschaften');
    if(g.fehler.length){aus.push({art:'fehler',name,info:[...new Set(g.fehler)].slice(0,4).join('; ')});continue;}
    if(da.has(g.k)){aus.push({art:'gleich',name});continue;}
    const rang=g.teams.length&&g.teams.every(t=>t.platz);if(rang)g.teams.sort((a,b)=>a.platz-b.platz);
    turnierPlan.push({...g,art,rang});
    aus.push({art:'neu',name,info:[art,g.ort,g.teams.length?g.teams.length+(g.teams.length===1?' Mannschaft':' Mannschaften')+(rang?' mit Rangliste':''):'ohne Mannschaften'].filter(Boolean).join(' · ')});
  }
  return aus;
}
/* „SV Muster 2“ gehört zum Verein „SV Muster“, zweite Mannschaft */
function meldung(name){
  const vereine=T.vereine(),finde=n=>vereine.find(v=>[v.name,(v.vereinszusatz||'')+' '+(v.name||'')].some(x=>L.schluessel(x)===L.schluessel(n)));
  let v=finde(name),zusatz='',basis=name;
  if(!v){const m=name.match(/^(.*\S)\s+([1-9]|I{1,3}|IV)$/);if(m){basis=m[1];zusatz=m[2];v=finde(basis);}}
  return {vereinId:v?.id||'',vereinName:v?.name||basis,teamZusatz:zusatz,anmeldedatum:'',angemeldetPer:''};
}
async function turniereSpeichern(melden){
  const plan=turnierPlan;turnierPlan=[];const refs=[];let n=0;
  for(const g of plan){
    const b=T.stapel(),id=T.neueId('turniere'),eigene=[['turniere',id]];
    b.set(T.ref('turniere',id),{name:g.name,datum:g.datum,ort:g.ort,veranstalter:g.veranstalter,kategorie:g.art,status:'abgeschlossen',abgeschlossen:true,archivNachtrag:true,
      ...(g.rang?{archivSkmrRangliste:{title:g.name,filename:'Import',rows:g.teams.map(t=>({name:t.name,platz:t.platz,...(t.wertung||{})})),uploadedAt:new Date().toISOString()}}:{})});
    for(const t of g.teams){const m=T.neueId('meldungen');eigene.push(['meldungen',m]);b.set(T.ref('meldungen',m),{turnierId:id,...meldung(t.name),erstelltAm:T.zeit()});}
    await b.commit();refs.push(eigene);melden(++n+' von '+plan.length+' Turnieren gespeichert …');
  }
  return {text:'Fertig: '+n+' '+(n===1?'Turnier':'Turniere')+' ins Archiv übernommen.',zurueck:async()=>{
    for(const e of refs){const b=T.stapel();for(const [s,id] of e)b.delete(T.ref(s,id));await b.commit();}return 'Der Import wurde zurückgenommen.';}};
}

root.ECWTurnierImporte={
  einrichten(t){T=t;
    document.getElementById('vereineImportBtn')?.addEventListener('click',()=>{
      if(!T.bereit())return T.hinweis('Bitte warten, bis die Vereine geladen sind.');
      L.starten({titel:'Vereinsliste importieren',erklaerung:'Neue Vereine werden angelegt. Bei vorhandenen Vereinen werden nur leere Felder ergänzt, nichts wird überschrieben. Eine hier exportierte CSV-Datei kann direkt wieder eingelesen werden.',
        felder:VEREIN,vorlage:'Vorlage_Vereinsliste',hinweise:['Eine Zeile je Verein. Nur die Spalte „Verein“ ist Pflicht.'],klassen:KLASSEN,pruefen:vereinePruefen,speichern:vereineSpeichern});});
    document.getElementById('archivImportBtn')?.addEventListener('click',()=>{
      if(!T.bereit())return T.hinweis('Bitte warten, bis die Vereine geladen sind.');
      L.starten({titel:'Vergangene Turniere importieren',erklaerung:'Mehrere Turniere auf einmal: entweder eine Excel- oder CSV-Liste mit einer Zeile je Mannschaft oder mehrere StockApp-Dateien (.skmr). Die Mannschaften zählen auch in der Historie. Schon vorhandene Turniere werden ausgelassen.',
        felder:TURNIER,vorlage:'Vorlage_Turnierarchiv',hinweise:['Eine Zeile je Mannschaft. Turniername und Datum in jeder Zeile wiederholen.','Ein Turnier ohne Mannschaften geht auch, dann bleibt die Spalte „Mannschaft“ leer.','Die Rangliste wird angelegt, wenn bei allen Mannschaften der Platz steht.'],
        klassen:KLASSEN,annahme:'.xlsx,.xls,.csv,.skmr,.xml',mehrere:true,dateiText:'Datei(en) auswählen (Excel, CSV oder .skmr)',
        eigene:async f=>/\.(skmr|xml)$/i.test(f.name)?skmr(await f.text(),f.name):null,pruefen:turnierePruefen,speichern:turniereSpeichern});});
  },
  _test:{vereinePruefen,turnierePruefen,skmr,meldung}
};
})(window);
