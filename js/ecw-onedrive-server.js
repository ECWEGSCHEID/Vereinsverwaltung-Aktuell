/* EC Wegscheid – In OneDrive speichern über den Hallen-Server (ECWDRUCKSERVER, ab V3.1.220).
   Für Geräte ohne OneDrive-Ordner (Whiteboard, Handy, Tablet): Die Datei wird als Auftrag in Firebase
   (onedriveAuftraege/<id>) abgelegt, der Raspberry Pi (ecw_onedrive_sync.py, rclone) speichert sie in
   OneDrive unter EC Wegscheid/<ordner>/<name> und meldet „gespeichert“ zurück. Keine Microsoft-Anmeldung
   im Browser, kein Azure. Funktioniert in eingebetteten Seiten (nutzt Firebase der Vereinsverwaltung)
   und in eigenständigen Seiten mit eigener Firebase-Anmeldung (z. B. Finanzverwaltung).

   ecwOneDriveServer.speichern({name, ordner, text | blob}) → {status:'gespeichert'|'fehler'|'wartet', detail}
     ordner: z. B. '02.Auslosungen', 'Turniere/2026/Duo Cup', 'Belege/2026/Ausgaben/Getraenke'
     blob:   PDF/Bild (wird als Base64 übertragen, Fotos werden bei Bedarf verkleinert)
   ecwOneDriveServer.speichernAlle([{name, blob|text}], ordner, fortschritt) → Zusammenfassung
   ecwOneDriveServer.bereit() → true, wenn der Pi in den letzten 5 Minuten „bereit“ gemeldet hat.
   ecwOneDriveServer.anfrage('liste'|'link', pfad) → Ergebnis vom Pi (Werbevideos, V3.1.221). */
(function(g){
'use strict';
// Erlaubte Hauptordner unter ECWegscheid (gleiche Liste im Pi-Programm und in den Firebase-Regeln)
const HAUPTORDNER=['02.Auslosungen','StockTV','Montags Solo','Turniere','Ergebnisse','Rechnungen','Spendenbestaetigungen','Belege'];
const MAX=950000;   // Zeichen je Auftrag (Firebase-Dokument max. 1 MB)

function kontext(){
  try{let p=window;for(;;){
    if(p.firestoreDb&&p.firebase&&p.firebaseAuthUser)return {db:p.firestoreDb,user:p.firebaseAuthUser,FV:p.firebase.firestore.FieldValue,Obj:p.Object};
    if(p.parent===p)break;p=p.parent;}}catch(_){}
  try{const f=window.firebase;if(f&&f.apps&&f.apps.length){const a=f.app();
    return {db:a.firestore(),user:a.auth().currentUser,FV:f.firestore.FieldValue,Obj:Object};}}catch(_){}
  return null;
}
function objekt(k,daten){const o=new k.Obj();for(const [s,v] of Object.entries(daten))o[s]=v;return o;}   // im Fenster der Firebase-Instanz bauen
const neueId=()=>{const z='ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789',r=crypto.getRandomValues(new Uint8Array(20));return Array.from(r,x=>z[x%62]).join('');};
const sauber=s=>String(s||'').replace(/["*:<>?\\|\/#%\x00-\x1f]/g,'_').replace(/[. ]+$/,'').replace(/\s+/g,' ').trim().slice(0,150)||'Datei';
function ordnerPruefen(o){
  const teile=String(o||'').split('/').map(t=>t.replace(/["*:<>?\\|#%\x00-\x1f]/g,'_').replace(/[. ]+$/,'').replace(/\s+/g,' ').trim()).filter(Boolean);
  if(!teile.length||!HAUPTORDNER.includes(teile[0])||teile.length>5||teile.some(t=>t==='.'||t==='..'||t.length>80))throw Error('Ordner nicht erlaubt: '+o);
  return teile.join('/');
}
function base64(buf){const b=new Uint8Array(buf);let s='';for(let i=0;i<b.length;i+=0x8000)s+=String.fromCharCode.apply(null,b.subarray(i,i+0x8000));return btoa(s);}
async function bildVerkleinern(blob){
  const url=URL.createObjectURL(blob);
  try{
    const img=await new Promise((ok,nok)=>{const i=new Image();i.onload=()=>ok(i);i.onerror=()=>nok(Error('Bild nicht lesbar'));i.src=url;});
    for(const max of [2400,1800,1400,1100]){
      const f=Math.min(1,max/Math.max(img.width,img.height)),c=document.createElement('canvas');
      c.width=Math.round(img.width*f);c.height=Math.round(img.height*f);
      const x=c.getContext('2d');x.fillStyle='#fff';x.fillRect(0,0,c.width,c.height);x.drawImage(img,0,0,c.width,c.height);
      for(const q of [.85,.72,.6]){const b=await new Promise(ok=>c.toBlob(ok,'image/jpeg',q));if(b&&b.size*1.34<MAX)return b;}
    }
    throw Error('Das Bild ist auch verkleinert zu groß.');
  }finally{URL.revokeObjectURL(url);}
}

async function bereit(){
  const k=kontext();if(!k)return false;
  try{const s=await k.db.collection('technik').doc('onedriveStatus').get();
    const d=s.exists?s.data():null,t=d&&d.updatedAt&&d.updatedAt.toMillis?d.updatedAt.toMillis():0;
    return !!(d&&d.bereit===true&&Date.now()-t<5*60000);
  }catch(_){return false;}
}
async function speichern({name,ordner='02.Auslosungen',text,blob,warteMs=90000}){
  const k=kontext();
  if(!k)throw Error('Bitte über die Vereinsverwaltung öffnen.');
  if(!k.user)throw Error('Bitte zuerst anmelden.');
  ordner=ordnerPruefen(ordner);
  let inhalt,kodierung='text';
  if(blob){
    if(/^image\//.test(blob.type)&&blob.size*1.34>=MAX){blob=await bildVerkleinern(blob);name=String(name||'').replace(/\.(png|jpe?g|webp|heic)$/i,'')+'.jpg';}
    inhalt=base64(await blob.arrayBuffer());kodierung='base64';
  }else inhalt=String(text||'');
  if(!inhalt)throw Error('Die Datei ist leer.');
  if(inhalt.length>MAX)throw Error('Die Datei ist zu groß für die Übertragung über den Hallen-Server (max. ca. 700 KB). Bitte am Vereins-PC speichern.');
  const id=neueId();
  await k.db.collection('onedriveAuftraege').doc(id).set(objekt(k,{name:sauber(name),ordner,inhalt,kodierung,status:'offen',uid:k.user.uid,erstellt:k.FV.serverTimestamp()}));
  return new Promise(res=>{
    let stop=()=>{};
    const t=setTimeout(()=>{stop();res({status:'wartet',detail:'Der Hallen-Server hat noch nicht geantwortet – die Datei wird gespeichert, sobald er erreichbar ist.'});},warteMs);
    stop=k.db.collection('onedriveAuftraege').doc(id).onSnapshot(s=>{
      const d=s.data();
      if(d&&d.status&&d.status!=='offen'){clearTimeout(t);stop();res({status:d.status,detail:String(d.detail||'')});}
    },()=>{});
  });
}
/* Mehrere Dateien nacheinander; Ergebnis mit kurzem Text für die Anzeige */
async function speichernAlle(dateien,ordner,fortschritt){
  const ok=[],offen=[],fehler=[];
  for(const [i,f] of dateien.entries()){
    if(fortschritt)fortschritt('OneDrive: '+f.name+' ('+(i+1)+'/'+dateien.length+') …');
    try{const r=await speichern({name:f.name,ordner,blob:f.blob,text:f.text});
      (r.status==='gespeichert'?ok:r.status==='wartet'?offen:fehler).push(f.name+(r.status==='fehler'?': '+r.detail:''));}
    catch(e){fehler.push(f.name+': '+e.message);}
  }
  return {ok,offen,fehler,text:[ok.length?'OneDrive: '+ok.length+' Datei(en) in „EC Wegscheid/'+ordner+'“ gespeichert':'',
    offen.length?offen.length+' Datei(en) warten auf den Hallen-Server':'',
    fehler.length?'Nicht gespeichert: '+fehler.join('; '):''].filter(Boolean).join(' · ')};
}
async function anfrage(art,pfad='',warteMs=60000){
  const k=kontext();
  if(!k)throw Error('Bitte über die Vereinsverwaltung öffnen.');
  if(!k.user)throw Error('Bitte zuerst anmelden.');
  if(!['liste','link'].includes(art))throw Error('Unbekannte Anfrage.');
  pfad=String(pfad||'').split('/').filter(x=>x&&x!=='.'&&x!=='..').join('/').slice(0,300);
  const id=neueId();
  await k.db.collection('onedriveAnfragen').doc(id).set(objekt(k,{art,pfad,status:'offen',uid:k.user.uid,erstellt:k.FV.serverTimestamp()}));
  return new Promise((ok,nok)=>{
    let stop=()=>{};
    const t=setTimeout(()=>{stop();nok(Error('Der Hallen-Server antwortet nicht. Ist der Raspberry Pi eingeschaltet und die OneDrive-Verbindung eingerichtet?'));},warteMs);
    stop=k.db.collection('onedriveAnfragen').doc(id).onSnapshot(s=>{
      const d=s.data();if(!d||!d.status||d.status==='offen')return;
      clearTimeout(t);stop();
      if(d.status==='fehler')return nok(Error(d.detail||'Fehler am Hallen-Server'));
      try{ok(JSON.parse(d.ergebnis||'{}'));}catch(_){nok(Error('Ungültige Antwort vom Hallen-Server'));}
    },e=>{clearTimeout(t);nok(e);});
  });
}
g.ecwOneDriveServer={speichern,speichernAlle,bereit,anfrage,HAUPTORDNER};
})(window);
