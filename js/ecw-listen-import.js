/* Listen importieren (Excel oder CSV): Vereine, vergangene Turniere und Spielerpässe.
   Ablauf: leere Vorlage herunterladen, ausfüllen, Datei wählen, Vorschau prüfen, übernehmen.
   Die Datei wird nur im Browser gelesen. Gespeichert wird erst nach „Übernehmen“. */
(function(root){
'use strict';
const XLSX_URL='https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js';
const MAX_BYTES=5*1024*1024,MAX_ZEILEN=5000;
const text=v=>String(v??'').replace(/\s+/g,' ').trim();
const schluessel=v=>text(v).toLocaleLowerCase('de').normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/ß/g,'ss').replace(/[^a-z0-9]+/g,'');

let laden=null;
function xlsx(){
  if(root.XLSX)return Promise.resolve(root.XLSX);
  if(!laden)laden=new Promise((fertig,fehler)=>{
    const s=document.createElement('script');s.src=XLSX_URL;
    s.onload=()=>root.XLSX?fertig(root.XLSX):fehler(Error('Das Excel-Modul konnte nicht geladen werden.'));
    s.onerror=()=>{laden=null;s.remove();fehler(Error('Das Excel-Modul konnte nicht geladen werden. Bitte die Internetverbindung prüfen oder eine CSV-Datei verwenden.'));};
    document.head.append(s);
  });
  return laden;
}

function trennzeichen(inhalt){
  const zahl={';':0,',':0,'\t':0};let zitat=false;
  for(const c of inhalt){if(c==='"')zitat=!zitat;else if(!zitat&&c==='\n')break;else if(!zitat&&c in zahl)zahl[c]++;}
  return Object.entries(zahl).sort((a,b)=>b[1]-a[1])[0][0];
}
function csvZeilen(inhalt){
  inhalt=inhalt.replace(/^\ufeff/,'').replace(/\r\n?/g,'\n');
  const sep=trennzeichen(inhalt),zeilen=[];let zeile=[],feld='',zitat=false;
  for(let i=0;i<inhalt.length;i++){
    const c=inhalt[i];
    if(zitat){if(c==='"'){if(inhalt[i+1]==='"'){feld+='"';i++;}else zitat=false;}else feld+=c;}
    else if(c==='"'&&feld==='')zitat=true;
    else if(c===sep){zeile.push(feld);feld='';}
    else if(c==='\n'){zeile.push(feld);zeilen.push(zeile);zeile=[];feld='';}
    else feld+=c;
  }
  if(feld!==''||zeile.length){zeile.push(feld);zeilen.push(zeile);}
  if(zitat)throw Error('In der CSV-Datei fehlt ein schließendes Anführungszeichen.');
  return zeilen;
}
async function csvText(datei){
  const daten=await datei.arrayBuffer();
  try{return new TextDecoder('utf-8',{fatal:true}).decode(daten);}catch{return new TextDecoder('windows-1252').decode(daten);}
}
async function matrix(datei){
  if(datei.size>MAX_BYTES)throw Error('Die Datei ist größer als 5 MB.');
  if(/\.(csv|txt)$/i.test(datei.name))return csvZeilen(await csvText(datei));
  if(!/\.(xlsx|xls|ods)$/i.test(datei.name))throw Error('Bitte eine Excel-Datei (.xlsx) oder eine CSV-Datei wählen.');
  const X=await xlsx(),mappe=X.read(await datei.arrayBuffer(),{type:'array'});
  const blatt=mappe.Sheets[mappe.SheetNames[0]];if(!blatt)throw Error('Die Datei enthält kein Tabellenblatt.');
  const roh=X.utils.sheet_to_json(blatt,{header:1,raw:true,defval:'',blankrows:true}),lesbar=X.utils.sheet_to_json(blatt,{header:1,raw:false,defval:'',blankrows:true});
  return roh.map((z,i)=>z.map((v,j)=>typeof v==='number'?{zahl:v,text:/E\+/i.test(String(lesbar[i]?.[j]))?String(v):String(lesbar[i]?.[j]??v)}:v));
}
const alsText=v=>v&&typeof v==='object'?v.text:String(v??'');

/* ''=leer, null=ungültig, sonst JJJJ-MM-TT */
function datum(v){
  let j,m,t;
  if(v&&typeof v==='object'){const d=root.XLSX?.SSF.parse_date_code(v.zahl);if(!d||v.zahl<1000)return null;[j,m,t]=[d.y,d.m,d.d];}
  else{
    const s=text(v);if(!s)return '';let r=s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})(?:[T ].*)?$/);
    if(r)[j,m,t]=[+r[1],+r[2],+r[3]];
    else{
      r=s.match(/^(\d{1,2})[.\/](\d{1,2})[.\/](\d{4}|\d{2})$/);if(!r)return null;
      [t,m,j]=[+r[1],+r[2],+r[3]];if(j<100)j+=j>(new Date().getFullYear()%100)+20?1900:2000;
    }
  }
  const d=new Date(Date.UTC(j,m-1,t));
  if(j<1900||j>2100||d.getUTCMonth()!==m-1||d.getUTCDate()!==t)return null;
  return j+'-'+String(m).padStart(2,'0')+'-'+String(t).padStart(2,'0');
}

/* felder: [{k, titel, namen:[weitere Überschriften], pflicht, art:'datum'}] */
function zuordnen(zeilen,felder){
  const suche=new Map();for(const f of felder)for(const n of [f.titel,...(f.namen||[])])if(!suche.has(schluessel(n)))suche.set(schluessel(n),f);
  let kopf=-1,spalten=[];
  for(let i=0;i<Math.min(zeilen.length,15);i++){
    const benutzt=new Set(),s=zeilen[i].map(v=>{const f=suche.get(schluessel(alsText(v)));if(!f||benutzt.has(f.k))return null;benutzt.add(f.k);return f;});
    if(felder.filter(f=>f.pflicht).every(f=>benutzt.has(f.k))){kopf=i;spalten=s;break;}
  }
  if(kopf<0)throw Error('Die Überschriften wurden nicht erkannt. Nötig ist mindestens: '+felder.filter(f=>f.pflicht).map(f=>f.titel).join(', ')+'. Am einfachsten geht es mit der leeren Vorlage.');
  const unbekannt=zeilen[kopf].filter((v,i)=>!spalten[i]&&text(alsText(v))).map(v=>text(alsText(v)));
  const daten=[];
  zeilen.slice(kopf+1).forEach((z,i)=>{
    if(!z.some(v=>text(alsText(v))))return;
    const o={zeile:kopf+i+2,fehler:[]};
    spalten.forEach((f,j)=>{
      if(!f)return;
      if(f.art==='datum'){const d=datum(z[j]);if(d===null){o[f.k]='';o.fehler.push('„'+f.titel+'“ ist kein gültiges Datum');}else o[f.k]=d;}
      else o[f.k]=text(alsText(z[j]));
    });
    for(const f of felder){o[f.k]??='';if(f.pflicht&&!o[f.k]&&!o.fehler.some(x=>x.includes(f.titel)))o.fehler.push('„'+f.titel+'“ fehlt');}
    daten.push(o);
  });
  if(!daten.length)throw Error('Unter den Überschriften stehen keine Einträge.');
  if(daten.length>MAX_ZEILEN)throw Error('Die Datei hat mehr als '+MAX_ZEILEN+' Zeilen. Bitte aufteilen.');
  return {daten,unbekannt};
}
async function lesen(datei,felder){return zuordnen(await matrix(datei),felder);}

function herunterladen(blob,name){const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),30000);}
async function vorlage(felder,name,hinweise,art){
  if(art==='csv'){herunterladen(new Blob(['\ufeff'+felder.map(f=>'"'+f.titel.replace(/"/g,'""')+'"').join(';')+'\r\n'],{type:'text/csv;charset=utf-8'}),name+'.csv');return;}
  const X=await xlsx(),mappe=X.utils.book_new(),blatt=X.utils.aoa_to_sheet([felder.map(f=>f.titel)]);
  blatt['!cols']=felder.map(f=>({wch:Math.max(14,f.titel.length+3)}));X.utils.book_append_sheet(mappe,blatt,'Liste');
  const info=X.utils.aoa_to_sheet([['Spalte','Pflicht','Hinweis'],...felder.map(f=>[f.titel,f.pflicht?'ja':'',f.hinweis||(f.art==='datum'?'TT.MM.JJJJ':'')]),[],...hinweise.map(h=>[h])]);
  info['!cols']=[{wch:30},{wch:9},{wch:70}];X.utils.book_append_sheet(mappe,info,'Hinweise');
  herunterladen(new Blob([X.write(mappe,{bookType:'xlsx',type:'array'})],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}),name+'.xlsx');
}

function el(tag,inhalt,eltern,stil){const e=document.createElement(tag);if(inhalt!==undefined&&inhalt!==null)e.textContent=inhalt;if(stil)e.style.cssText=stil;eltern?.append(e);return e;}
const FARBE={neu:'#7fd17f',geaendert:'#ffd27f',gleich:'#b8bcc6',fehler:'#ff9a9a'},WORT={neu:'neu',geaendert:'wird ergänzt',gleich:'schon vorhanden',fehler:'Fehler'};

/* o: {titel, erklaerung, felder, vorlage, hinweise, annahme, mehrere, klassen:{normal,haupt},
      pruefen(daten,dateien) -> [{art,name,info}], speichern(melden) -> Text oder {text, zurueck()},
      eigene(dateien) -> daten (optional, für andere Dateiarten)} */
function starten(o){
  const dlg=el('dialog',null,document.body,'width:min(94vw,900px);max-height:90vh;overflow:auto;box-sizing:border-box;padding:18px;border:1px solid #ffffff55;border-radius:14px;background:#1b1d23;color:#fff;font:15px/1.45 Arial,sans-serif');
  dlg.dataset.listenImport='';
  const knopf=(t,haupt,eltern)=>{const b=el('button',t,eltern);b.type='button';b.className=(haupt?o.klassen?.haupt:o.klassen?.normal)||'';return b;};
  const zeile=()=>el('div',null,dlg,'display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin:10px 0');
  el('h3',o.titel,dlg,'margin:0 0 6px;color:#fff');el('p',o.erklaerung,dlg,'margin:0 0 8px;color:#dfe2ea');
  const z1=zeile();
  const status=el('p','',null,'margin:10px 0;white-space:pre-line;color:#fff');status.setAttribute('role','status');
  for(const [t,art] of [['Leere Excel-Vorlage herunterladen','xlsx'],['Leere CSV-Vorlage herunterladen','csv']])
    knopf(t,false,z1).onclick=()=>vorlage(o.felder,o.vorlage,o.hinweise||[],art).catch(e=>{status.textContent=e.message;});
  const lab=el('label',o.dateiText||'Ausgefüllte Datei auswählen (Excel oder CSV)',dlg,'display:block;margin:10px 0;color:#fff');
  const datei=el('input',null,lab,'display:block;margin-top:6px;max-width:100%;color:#fff');datei.type='file';datei.accept=o.annahme||'.xlsx,.xls,.csv';datei.multiple=!!o.mehrere;
  dlg.append(status);const liste=el('div',null,dlg,'max-height:42vh;overflow:auto');
  const z2=zeile(),los=knopf('Übernehmen',true,z2),zu=knopf('Schließen',false,z2);los.disabled=true;
  let laeuft=false,lauf=0;
  const sperren=v=>{laeuft=v;datei.disabled=v;zu.disabled=v;};
  datei.onchange=async()=>{
    const dateien=[...datei.files];liste.replaceChildren();los.disabled=true;los.textContent='Übernehmen';if(!dateien.length){status.textContent='';return;}
    const nr=++lauf;status.textContent='Datei wird gelesen …';
    try{
      let daten=[],unbekannt=[];
      for(const f of dateien){
        const eigene=o.eigene&&await o.eigene(f);
        if(eigene)daten.push(...eigene);else{const r=await lesen(f,o.felder);daten.push(...r.daten);unbekannt.push(...r.unbekannt);}
      }
      const erg=await o.pruefen(daten);if(nr!==lauf||!dlg.open)return;
      const zahl=a=>erg.filter(x=>x.art===a).length,offen=zahl('neu')+zahl('geaendert');
      status.textContent=['neu','geaendert','gleich','fehler'].filter(zahl).map(a=>zahl(a)+' '+WORT[a]).join(' · ')
        +(unbekannt.length?'\nNicht übernommene Spalten: '+[...new Set(unbekannt)].join(', '):'')
        +(zahl('fehler')?'\nZeilen mit Fehler werden ausgelassen.':'')+(offen?'':'\nEs gibt nichts zu übernehmen.');
      const tab=el('table',null,liste,'width:100%;border-collapse:collapse;color:#fff;background:transparent'),koerper=el('tbody',null,tab);
      const rang={fehler:0,neu:1,geaendert:1,gleich:2};
      for(const x of [...erg].sort((a,b)=>rang[a.art]-rang[b.art]).slice(0,400)){
        const tr=el('tr',null,koerper,'background:transparent');const css='padding:5px 8px;border-bottom:1px solid #ffffff22;text-align:left;vertical-align:top;background:transparent;color:';
        el('td',WORT[x.art],tr,css+FARBE[x.art]+';white-space:nowrap');el('td',x.name,tr,css+'#fff');el('td',x.info||'',tr,css+'#dfe2ea');
      }
      if(erg.length>400)el('p','… und '+(erg.length-400)+' weitere',liste);
      los.disabled=!offen;if(offen)los.textContent=offen+(offen===1?' Eintrag':' Einträge')+' übernehmen';
    }catch(e){if(nr===lauf)status.textContent=e.message;}
  };
  los.onclick=async()=>{
    if(laeuft)return;los.disabled=true;sperren(true);status.textContent='Wird gespeichert …';
    try{
      const r=await o.speichern(m=>{status.textContent=m;}),t=typeof r==='string'?{text:r}:r;
      status.textContent=t.text;liste.replaceChildren();los.textContent='Übernehmen';datei.value='';
      if(t.zurueck){const b=knopf('Diesen Import rückgängig machen',false,liste);b.onclick=async()=>{b.disabled=true;sperren(true);try{status.textContent=await t.zurueck();b.remove();}catch(e){b.disabled=false;status.textContent='Rückgängig machen nicht möglich: '+e.message;}finally{sperren(false);}};}
    }catch(e){status.textContent='Speichern fehlgeschlagen: '+e.message+'\nBitte die Datei noch einmal auswählen. Schon gespeicherte Einträge werden dann als „schon vorhanden“ erkannt.';datei.value='';}
    finally{sperren(false);}
  };
  zu.onclick=()=>dlg.close();dlg.addEventListener('cancel',e=>{if(laeuft)e.preventDefault();});dlg.addEventListener('close',()=>{lauf++;dlg.remove();});
  dlg.showModal();return dlg;
}
root.ECWListenImport={starten,lesen,zuordnen,csvZeilen,datum,schluessel,text};
})(window);
