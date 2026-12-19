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
 let xml=new XMLSerializer().serializeToString(doc);
 xml=xml.replace(/^<\?xml[^?]*\?>\s*/,'');
 return {xml:'<?xml version="1.0" encoding="utf-8"?>\n'+xml,mapping,withPlayers};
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
function schedule(b,n){
 const parent=b.querySelector(':scope > Mannschaften'),matches=b.querySelector(':scope > Spiele');
 const sample=parent?.querySelector(':scope > Mannschaft'),gameSample=matches?.querySelector(':scope > Spiel');
 if(!sample||!gameSample)throw Error('Die SKMR-Grundvorlage enthält keine Mannschaften oder Spiele.');
 const teamProto=sample.cloneNode(true),gameProto=gameSample.cloneNode(true);
 parent.replaceChildren();
 for(let i=0;i<n;i++){const t=teamProto.cloneNode(true);set(t,'StartNumber',i+1);set(t,'TeamName','Mannschaft '+(i+1));t.querySelector(':scope > Spieler')?.replaceChildren();parent.appendChild(t);}
 if(n===9)return;   // geprüfter Original-Spielplan der Vorlage bleibt
 matches.replaceChildren();
 // Circle-Methode wie in der Turnierverwaltung: jede Paarung genau einmal, bei ungerader Zahl ein Freilos je Runde.
 const count=n%2?n+1:n,slots=Array.from({length:count},(_,i)=>i<n?i+1:0);
 for(let round=1;round<count;round++){
  let court=0;
  for(let i=0;i<count/2;i++){
   const a=slots[i],c=slots[count-1-i],bye=!a||!c,g=gameProto.cloneNode(true);
   if(!bye)court++;
   const aNum=bye?(a||c):a,bNum=bye?aNum:c;
   for(const [tag,value] of Object.entries({RoundOfGame:1,CourtNumber:bye?0:court,GameNumber:round,GameNumberOverAll:round,StartnummerA:aNum,StartnummerB:bNum,IsTeamA_Starting:(round+i)%2===0?'true':'false'}))set(g,tag,value);
   const st=g.querySelector(':scope > Spielstand');if(st){set(st,'A',0);set(st,'B',0);st.querySelector(':scope > Kehren')?.replaceChildren();}
   matches.appendChild(g);
  }
  slots.splice(1,0,slots.pop());
 }
 set(b,'Spielplan','0');set(b,'AnzahlAussetzer',n%2);set(b,'SpielRunden','1');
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
