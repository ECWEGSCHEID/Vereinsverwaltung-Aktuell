/* Spielerpässe aus Excel oder CSV übernehmen (Mitgliederverwaltung › Spielerpässe bearbeiten). Nur Administratoren. */
(function(){
'use strict';
const L=window.ECWListenImport;
const FELDER=[
  {k:'lastName',titel:'Nachname',namen:['Name','Familienname'],pflicht:true},
  {k:'firstName',titel:'Vorname',pflicht:true},
  {k:'birthDate',titel:'Geburtsdatum',namen:['Geb.-Datum','Geboren','Geburtstag'],art:'datum'},
  {k:'passportNo',titel:'Pass-Nr.',namen:['Passnummer','Passnr','Spielerpassnummer','Spielerpass-Nr.','Pass']},
  {k:'gruppe',titel:'Passgruppe',namen:['Passgruppen','Gruppe','Altersklasse','Klasse'],hinweis:PASS_GROUPS.join(', ')+' – mehrere mit Komma trennen'},
  {k:'passportExpiry',titel:'Gültig bis',namen:['Ablaufdatum','Gültigkeit','Ablauf','Gültig'],art:'datum'}
];
const gleich=(a,b)=>normName(a)===normName(b);
const passNr=v=>String(v||'').replace(/\s+/g,'').toLowerCase();
let plan=[];

function gruppen(d){
  const roh=d.gruppe.split(/[,;|\/]+/).map(x=>x.trim().replace(/^Jugend\s+/i,'')).filter(Boolean);
  const g=roh.map(x=>PASS_GROUPS.find(p=>L.schluessel(p)===L.schluessel(x)));
  if(g.includes(undefined))throw Error('Passgruppe „'+roh[g.indexOf(undefined)]+'“ ist unbekannt');
  if(g.includes('U14')&&g.includes('Herren'))throw Error('U14 und Herren dürfen nicht gleichzeitig eingetragen sein');
  return [...new Set(g)];
}
function mitgliedZu(d){
  const t=(S.members||[]).filter(m=>gleich(m.lastName,d.lastName)&&gleich(m.firstName,d.firstName)&&(!d.birthDate||!m.birthDate||m.birthDate===d.birthDate));
  return t.length===1?t[0]:null;
}
function passZu(d){
  const nr=passNr(d.passportNo),alle=S.passes||[];
  const name=p=>{const m=p.memberId!=null&&(S.members||[]).find(x=>String(x.id)===String(p.memberId));return [m||p,p].some(x=>gleich(x.lastName,d.lastName)&&gleich(x.firstName,d.firstName));};
  const mitNr=nr?alle.filter(p=>passNr(p.passportNo)===nr):[];
  if(mitNr.length){if(mitNr.length>1||!name(mitNr[0]))throw Error('Pass-Nr. '+d.passportNo+' gehört schon zu einem anderen Spieler');return mitNr[0];}
  const t=alle.filter(p=>name(p)&&(!d.birthDate||!p.birthDate||p.birthDate===d.birthDate));
  if(t.length>1)throw Error('Mehrere Pässe mit diesem Namen – bitte Geburtsdatum oder Pass-Nr. angeben');
  return t[0]||null;
}
function pruefen(daten){
  plan=[];const gesehen=new Set(),nummern=new Set();
  return daten.map(d=>{
    const name=(d.lastName+', '+d.firstName).replace(/^, |, $/g,'')||'Zeile '+d.zeile;
    try{
      if(d.fehler.length)throw Error(d.fehler.join('; '));
      const k=[normName(d.lastName),normName(d.firstName),d.birthDate].join('|'),nr=passNr(d.passportNo);
      if(gesehen.has(k)||(nr&&nummern.has(nr)))throw Error('steht doppelt in der Datei');gesehen.add(k);if(nr)nummern.add(nr);
      const g=gruppen(d),alt=passZu(d),mitglied=mitgliedZu(d),neu={};
      for(const f of ['birthDate','passportNo','passportExpiry'])if(d[f]&&String(alt?.[f]||'')!==d[f])neu[f]=d[f];
      const gNeu=g.length&&g.slice().sort().join()!==passGroups(alt||{}).sort().join()?g:null;
      const teile=[];if(neu.passportNo)teile.push('Pass-Nr. '+neu.passportNo);if(gNeu)teile.push(gNeu.join(', '));if(neu.passportExpiry)teile.push('gültig bis '+fd(neu.passportExpiry));if(alt&&neu.birthDate)teile.push('Geburtsdatum '+fd(neu.birthDate));
      if(alt&&!teile.length)return {art:'gleich',name};
      plan.push({d,alt,mitglied,neu,gNeu});
      if(!alt)teile.push(mitglied?'mit Mitglied verknüpft':'kein passendes Mitglied gefunden');
      return {art:alt?'geaendert':'neu',name,info:teile.join(' · ')};
    }catch(e){return {art:'fehler',name,info:'Zeile '+d.zeile+': '+e.message};}
  });
}
async function speichern(){
  if(!ensureAdmin())throw Error('Nur für Administratoren.');
  const vorher=JSON.stringify(S.passes||[]);let id=Math.max(0,...(S.passes||[]).map(p=>Number(p.id)||0)),neu=0,anders=0;
  S.passes=S.passes||[];
  for(const x of plan){
    let p=x.alt;
    if(p)anders++;else{p={id:++id,lastName:x.d.lastName,firstName:x.d.firstName,passportNo:'',passportExpiry:'',passNotRenewed:false};S.passes.push(p);neu++;}
    Object.assign(p,x.neu);if(x.gNeu)setPassGroups(p,x.gNeu);
    if(p.memberId==null&&x.mitglied){p.memberId=x.mitglied.id;p.lastName=x.mitglied.lastName||p.lastName;p.firstName=x.mitglied.firstName||p.firstName;if(!p.birthDate&&x.mitglied.birthDate)p.birthDate=x.mitglied.birthDate;}
  }
  plan=[];const zeigen=()=>{renderPasses();renderMembersPasses();dashboard();};
  save();zeigen();
  return {text:'Fertig: '+neu+' Spielerpässe neu, '+anders+' ergänzt.',zurueck:async()=>{S.passes=JSON.parse(vorher);save();zeigen();return 'Der Import wurde zurückgenommen.';}};
}
window.spielerpaesseImportieren=()=>{
  if(!ensureAdmin())return;
  L.starten({titel:'Spielerpässe importieren',erklaerung:'Neue Pässe werden angelegt. Bei vorhandenen Pässen werden Pass-Nr., Passgruppe und Gültigkeit aus der Datei übernommen, leere Felder ändern nichts. Mitglieder mit gleichem Namen werden automatisch verknüpft.',
    felder:FELDER,vorlage:'Vorlage_Spielerpaesse',hinweise:['Eine Zeile je Spieler. Nachname und Vorname sind Pflicht.','Das Geburtsdatum hilft bei gleichen Namen.'],klassen:{normal:'btn',haupt:'btn primary'},pruefen,speichern});
};
window.spielerpaesseImportieren._test={pruefen};
})();
