/* SKMR bleibt lokal. Nur Namen werden geändert, Spielplan und Wertungen bleiben erhalten. */
(() => {
'use strict';
const children=(n,name)=>[...n.children].filter(x=>x.localName===name);
const child=(n,name)=>children(n,name)[0];
const text=(n,name)=>child(n,name)?.textContent||'';
function read(source){
 if(typeof source!=='string'||source.length>12*1024*1024||/<!DOCTYPE|<!ENTITY/i.test(source))throw Error('Die SKMR-Datei ist zu groß oder enthält eine nicht unterstützte XML-Deklaration.');
 const doc=new DOMParser().parseFromString(source,'application/xml');
 if(doc.querySelector('parsererror')||doc.documentElement.localName!=='Turnier')throw Error('Keine gültige SKMR-Turnierdatei.');
 const groups=[...doc.getElementsByTagName('Teambewerb')].map((g,i)=>({node:g,name:text(g,'Gruppenname')||`Gruppe ${i+1}`,teams:children(child(g,'Mannschaften')||g,'Mannschaft')})).filter(g=>g.teams.length);
 if(!groups.length)throw Error('Die Datei enthält keine Mannschaften.');
 // Durch eine echte SKMR-Datei bestätigtes Schema: Spieler/Spieler/FirstName,LastName,LicenseNumber.
 const containers=groups.flatMap(g=>g.teams.map(t=>child(t,'Spieler')).filter(Boolean));
 const entries=containers.flatMap(p=>[...p.children]);
 const structured=entries.every(p=>p.localName==='Spieler'&&child(p,'FirstName')&&child(p,'LastName')&&[...p.children].every(x=>['FirstName','LastName','LicenseNumber'].includes(x.localName)));
 const strings=entries.length>0&&entries.every(p=>p.localName==='string'&&!p.children.length);
 if(!structured&&!strings)throw Error('Diese SKMR-Datei verwendet ein noch nicht unterstütztes Spielerformat.');
 return {doc,groups,playerFormat:structured?'structured':'strings'};
}
/* V3.1.248: Ausgabe genau im Format von StockTV (.NET XmlSerializer): Namensräume am <Turnier>,
   2 Leerzeichen Einrückung, leere Elemente als <Tag />, Windows-Zeilenenden. */
const escXml=t=>String(t).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
function stocktvXml(doc){
 // V3.1.249: Werte, an denen StockTV die ganze Datei verwirft: leere Nation (nur GER/AUT/… oder gar nicht),
 // leere Startgebühr (Zahl erwartet)
 [...doc.getElementsByTagName('Nation')].forEach(n=>{if(!n.textContent.trim())n.remove();});
 [...doc.getElementsByTagName('Starttgebuehr')].forEach(f=>{const v=[...f.children].find(x=>x.localName==='Value');if(v&&!v.textContent.trim())v.textContent='0';});
 // leere Textfelder der Organisation weglassen (so speichert StockTV selbst, z. B. <Schiedsrichter />)
 const org=doc.documentElement.querySelector(':scope > Organisation');
 if(org)[...org.querySelectorAll('*')].reverse().forEach(e=>{if(!e.children.length&&!e.textContent.trim()&&e.localName!=='Value'&&e.parentNode!==org)e.remove();else if(!e.children.length&&!e.textContent.trim()&&e.parentNode===org&&!['Schiedsrichter','Wettbewerbsleiter','Rechenbuero','Starttgebuehr'].includes(e.localName))e.remove();});
 const out=['<?xml version="1.0" encoding="utf-8"?>'];
 const walk=(el,depth)=>{
  const pad='  '.repeat(depth),kids=[...el.children];
  let attrs='';
  if(depth===0)attrs=' xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xmlns:xsd="http://www.w3.org/2001/XMLSchema"';
  if(!kids.length){const t=el.textContent.trim()===''?'':el.textContent;out.push(t===''?pad+'<'+el.localName+attrs+' />':pad+'<'+el.localName+attrs+'>'+escXml(t).replace(/\r?\n/g,'\r\n')+'</'+el.localName+'>');return;}
  out.push(pad+'<'+el.localName+attrs+'>');kids.forEach(k=>walk(k,depth+1));out.push(pad+'</'+el.localName+'>');
 };
 walk(doc.documentElement,0);
 return out.join('\r\n');
}
function fill(source,draw,withPlayers=true){
 const parsed=read(source),{doc,groups}=parsed;
 if(!Array.isArray(draw)||!draw.length)throw Error('Bitte zuerst die Auslosung abschließen.');
 const indices=[...new Set(draw.map(t=>t.groupIndex))].sort((a,b)=>a-b);
 if(groups.length!==indices.length)throw Error('Die Gruppenanzahl der SKMR-Datei passt nicht zur Auslosung.');
 const mapping=[];
 groups.forEach((g,i)=>{
  const src=draw.filter(t=>t.groupIndex===indices[i]);
  const teams=[...g.teams].sort((a,b)=>Number(text(a,'StartNumber'))-Number(text(b,'StartNumber')));
  const starts=teams.map(t=>Number(text(t,'StartNumber')));
  if(starts.some(n=>!Number.isInteger(n)||n<1)||new Set(starts).size!==starts.length)throw Error('Die Startnummern in der SKMR-Datei sind nicht eindeutig.');
  if(teams.length!==src.length)throw Error(`In ${g.name} stehen ${teams.length} Mannschaften, in der Auslosung ${src.length}. Bitte passende Vorlage wählen.`);
  // Keine bereits ausgewertete Datei versehentlich mit neuen Mannschaften beschriften.
  const scored=[...g.node.getElementsByTagName('Spielstand')].some(s=>['A','B'].some(k=>Number(text(s,k))!==0)||[...s.querySelectorAll('PunkteTeamA,PunkteTeamB')].some(x=>Number(x.textContent)!==0));
  const pre=teams.some(t=>['StrafSpielpunkte','VorergebnisSpielpunktePlus','VorergebnisSpielpunkteMinus','VorergebnisStockpunktePlus','VorergebnisStockpunkteMinus'].some(k=>Number(text(t,k))!==0));
  if(scored||pre)throw Error('Diese SKMR-Datei enthält bereits Wertungen. Bitte eine unbespielte Turniervorlage verwenden.');
  teams.forEach((team,j)=>{
   const name=child(team,'TeamName');if(!name)throw Error('In der SKMR-Datei fehlt ein Mannschaftsname.');
   const d=src[j];if(typeof d.name!=='string'||!d.name.trim())throw Error('Ein Mannschaftsname fehlt.');
   mapping.push({group:g.name,slot:starts[j],old:name.textContent,name:d.name.trim(),players:[...d.members]});
   name.textContent=d.name.trim();
   if(withPlayers){
    const p=child(team,'Spieler');if(!p)throw Error('Spielerfeld fehlt in der SKMR-Vorlage.');
    p.replaceChildren();d.members.forEach((n,k)=>{
     const create=tag=>doc.createElementNS(doc.documentElement.namespaceURI,tag);
     if(parsed.playerFormat==='strings'){const el=create('string');el.textContent=n;p.appendChild(el);return;}
     const parts=d.skmrPlayers?.[k];
     if(!parts||typeof parts.firstName!=='string'||typeof parts.lastName!=='string'||!parts.lastName.trim())throw Error('Bitte Vor- und Nachnamen für den SKMR-Export prüfen.');
     const el=create('Spieler');
     [['FirstName',parts.firstName.trim()],['LastName',parts.lastName.trim()],['LicenseNumber','']].forEach(([tag,value])=>{const field=create(tag);field.textContent=value;el.appendChild(field);});p.appendChild(el);
    });
   }
  });
 });
 // V3.1.248: wie StockTV selbst – Spielernamen-Anzeige (PlayerNames 10 statt 3), wenn Spieler eingetragen sind
 if(withPlayers){for(const g of groups){const pn=child(g.node,'PlayerNames');if(pn&&g.teams.some(t=>child(child(t,'Spieler')||t,'Spieler')))pn.textContent='10';}}
 return {xml:stocktvXml(doc),mapping,withPlayers};
}
/* V3.1.241: Neue, leere SKMR-Datei ohne eigene Vorlage erzeugen (Auslosung → SKMR).
   Grundlage ist die geprüfte StockApp-Vorlage assets/stockapp-vorlage-9-teams.skmr (auch in der Turnierverwaltung).
   Je Gruppe ein Teambewerb mit Platzhalter-Mannschaften und Spielplan „jeder gegen jeden“;
   die Namen trägt danach fill() ein. 9 Mannschaften in einer Gruppe: Original-Spielplan der Vorlage. */
const VORLAGE='assets/stockapp-vorlage-9-teams.skmr?v=2.5.2c';
let vorlageText=null;
async function template(){
 if(vorlageText)return vorlageText;
 const r=await fetch(VORLAGE,{cache:'no-store'});
 if(!r.ok)throw Error('Die SKMR-Grundvorlage (assets/stockapp-vorlage-9-teams.skmr) fehlt.');
 vorlageText=await r.text();return vorlageText;
}
const set=(parent,tag,value)=>{const n=parent.querySelector(':scope > '+tag);if(n)n.textContent=String(value??'');};
/* V3.1.246: Spielplan im StockTV-Format (aus echten StockTV-Dateien abgeleitet):
   Spielplan-Nummer = Mannschaften·100 + Bahnen·10 (9 Teams/4 Bahnen = 940, 10 Teams/4 Bahnen = 1040).
   Je Runde (GameNumber) höchstens ein Spiel pro Bahn; jede Mannschaft ohne Spiel steht als Aussetzer
   (CourtNumber 0, gegen sich selbst) in derselben Runde. Bahn 1 und 3: Team A beginnt, Bahn 2 und 4: Team B. */
const STOCKTV_PLAENE={
 // Original StockTV „420“ (Testdatei 4 Mannschaften, 2 Bahnen)
 4:[[1,1,1,4],[1,2,2,3],[2,2,1,2],[2,1,4,3],[3,2,3,1],[3,1,4,2]],
 // Original StockTV „1040“ (Brotzeitturnier Herbst 2026): [Runde, Bahn, A, B]
 10:[[1,1,1,10],[1,2,9,2],[1,3,3,8],[1,4,7,4],[2,1,9,3],[2,2,4,8],[2,3,7,5],[2,4,6,10],[3,4,1,3],[3,3,2,10],[3,1,5,8],[3,2,7,6],
  [4,3,1,4],[4,2,3,2],[4,4,5,9],[4,1,10,7],[5,2,1,5],[5,1,4,2],[5,3,6,9],[5,4,8,7],[6,1,1,6],[6,4,4,3],[6,2,7,9],[6,3,10,8],
  [7,4,2,6],[7,3,5,3],[7,2,10,4],[7,1,8,9],[8,4,8,1],[8,3,2,7],[8,2,6,3],[8,1,4,5],[9,3,9,1],[9,2,2,8],[9,1,7,3],[9,4,10,5],
  [10,4,7,1],[10,3,3,10],[10,2,9,4],[10,1,5,6],[11,2,2,1],[11,1,6,4],[11,3,10,9],[12,1,2,5],[12,2,6,8]]
};
const BAHNEN=4;
function eigenerPlan(n){
 // Jeder gegen jeden (Circle-Methode), dann auf Runden mit höchstens BAHNEN Spielen verteilen.
 const count=n%2?n+1:n,slots=Array.from({length:count},(_,i)=>i<n?i+1:0),paare=[];
 for(let r=1;r<count;r++){for(let i=0;i<count/2;i++){const a=slots[i],c=slots[count-1-i];if(a&&c)paare.push(r%2?[a,c]:[c,a]);}slots.splice(1,0,slots.pop());}
 const bahnen=Math.min(BAHNEN,Math.floor(n/2)),plan=[],gespielt=new Array(n+1).fill(0);let runde=0;
 while(paare.length){
  runde++;const belegt=new Set(),diese=[];
  const reihe=paare.map((p,i)=>({p,i,last:gespielt[p[0]]+gespielt[p[1]]})).sort((x,y)=>x.last-y.last||x.i-y.i);
  for(const {p} of reihe){if(diese.length>=bahnen)break;if(belegt.has(p[0])||belegt.has(p[1]))continue;belegt.add(p[0]);belegt.add(p[1]);diese.push(p);}
  diese.forEach((p,k)=>{plan.push([runde,k+1,p[0],p[1]]);gespielt[p[0]]++;gespielt[p[1]]++;paare.splice(paare.indexOf(p),1);});
 }
 return {plan,bahnen};
}
function schedule(b,n){
 const parent=b.querySelector(':scope > Mannschaften'),matches=b.querySelector(':scope > Spiele');
 const sample=parent?.querySelector(':scope > Mannschaft'),gameSample=matches?.querySelector(':scope > Spiel');
 if(!sample||!gameSample)throw Error('Die SKMR-Grundvorlage enthält keine Mannschaften oder Spiele.');
 const teamProto=sample.cloneNode(true),gameProto=gameSample.cloneNode(true);
 parent.replaceChildren();
 for(let i=0;i<n;i++){const t=teamProto.cloneNode(true);set(t,'StartNumber',i+1);set(t,'TeamName','Mannschaft '+(i+1));t.querySelector(':scope > Spieler')?.replaceChildren();parent.appendChild(t);}
 if(n===9)return;   // Original-Spielplan „940“ der Vorlage bleibt
 const {plan,bahnen}=STOCKTV_PLAENE[n]?{plan:STOCKTV_PLAENE[n],bahnen:Math.max(...STOCKTV_PLAENE[n].map(x=>x[1]))}:eigenerPlan(n);
 matches.replaceChildren();
 const runden=[...new Set(plan.map(x=>x[0]))].sort((a,b)=>a-b);
 for(const r of runden){
  const spiele=plan.filter(x=>x[0]===r),aktiv=new Set(spiele.flatMap(x=>[x[2],x[3]]));
  const eintraege=[...spiele.map(x=>({bahn:x[1],a:x[2],b:x[3]})),
   ...Array.from({length:n},(_,i)=>i+1).filter(t=>!aktiv.has(t)).map(t=>({bahn:0,a:t,b:t}))];
  eintraege.sort((x,y)=>Math.min(x.a,x.b)-Math.min(y.a,y.b));
  for(const e of eintraege){
   const g=gameProto.cloneNode(true);
   for(const [tag,value] of Object.entries({RoundOfGame:1,CourtNumber:e.bahn,GameNumber:r,GameNumberOverAll:r,IsTeamA_Starting:e.bahn===1||e.bahn===3?'true':'false',StartnummerA:e.a,StartnummerB:e.b}))set(g,tag,value);
   const st=g.querySelector(':scope > Spielstand');if(st){set(st,'A',0);set(st,'B',0);st.querySelector(':scope > Kehren')?.replaceChildren();}
   matches.appendChild(g);
  }
 }
 set(b,'Spielplan',n*100+bahnen*10);set(b,'AnzahlAussetzer',0);set(b,'SpielRunden','1');
}
// gruppen: [{name:'Gruppe A', anzahl:8}, …]; info: {titel, datum:'JJJJ-MM-TT', ort}
async function create(gruppen,info={}){
 if(!Array.isArray(gruppen)||!gruppen.length)throw Error('Bitte zuerst die Auslosung abschließen.');
 if(gruppen.some(g=>!Number.isInteger(g.anzahl)||g.anzahl<2||g.anzahl>16))throw Error('Für eine SKMR-Datei braucht jede Gruppe 2 bis 16 Mannschaften.');
 const doc=new DOMParser().parseFromString(await template(),'application/xml');
 if(doc.querySelector('parsererror'))throw Error('Die SKMR-Grundvorlage ist ungültig.');
 const org=doc.querySelector('Turnier > Organisation'),b0=doc.querySelector('Teambewerb'),box=b0?.parentNode;
 if(!org||!b0)throw Error('Die SKMR-Grundvorlage enthält nicht die erwarteten Turnierdaten.');
 for(const [tag,val] of Object.entries({TournamentName:info.titel||'',DateOfTournament:info.datum?info.datum+'T00:00:00':'',Organizer:'EC Wegscheid',Operator:'EC Wegscheid',Venue:info.ort||''}))set(org,tag,val);
 const proto=b0.cloneNode(true);
 [...box.children].filter(x=>x.localName==='Teambewerb').forEach(x=>x.remove());
 gruppen.forEach((g,i)=>{
  const b=proto.cloneNode(true);
  set(b,'ID',i+1);set(b,'SpielGruppe',i);set(b,'Gruppenname',g.name||'Gruppe '+(i+1));
  schedule(b,g.anzahl);box.appendChild(b);
 });
 return '<?xml version="1.0" encoding="utf-8"?>\n'+new XMLSerializer().serializeToString(doc).replace(/^<\?xml[^?]*\?>\s*/,'');
}
window.ecwSkmrTransfer={read,fill,create,preload:()=>template().catch(()=>null)};
})();
