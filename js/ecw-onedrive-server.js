/* EC Wegscheid – In OneDrive speichern über den Hallen-Server (ECWDRUCKSERVER, V3.1.220).
   Für Geräte ohne OneDrive-Ordner (Whiteboard, Handy): Die Datei wird als Auftrag in Firebase
   (onedriveAuftraege/<id>) abgelegt, der Raspberry Pi (ecw_onedrive_sync.py, rclone) speichert sie in
   OneDrive unter ECWegscheid/<ordner>/<name> und meldet „gespeichert“ zurück. Keine Microsoft-Anmeldung
   im Browser, kein Azure. Funktioniert auch in eingebetteten Seiten (nutzt Firebase der Vereinsverwaltung).
   ecwOneDriveServer.speichern({name, ordner, text}) → {status:'gespeichert'|'fehler'|'wartet', detail}
   ecwOneDriveServer.bereit() → true, wenn der Pi in den letzten 5 Minuten „bereit“ gemeldet hat.
   ecwOneDriveServer.anfrage('liste'|'link', pfad) → Ergebnis vom Pi (V3.1.221, Werbung):
     'liste': {pfad, eintraege:[{name, ordner:bool, groesse}]} – nur innerhalb des Werbe-Ordners am Pi
     'link':  {link, src} – Freigabe-Link „Jeder mit dem Link“ und abspielbare Adresse */
(function(g){
'use strict';
const ORDNER=['02.Auslosungen','StockTV'];
function app(){
  try{let p=window;for(;;){if(p.firestoreDb&&p.firebase)return p;if(p.parent===p)break;p=p.parent;}}catch(_){}
  return null;
}
const neueId=()=>{const z='ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789',r=crypto.getRandomValues(new Uint8Array(20));return Array.from(r,x=>z[x%62]).join('');};
const sauber=s=>String(s||'').replace(/["*:<>?\\|\/#%\x00-\x1f]/g,'_').replace(/[. ]+$/,'').replace(/\s+/g,' ').trim().slice(0,150)||'Datei';

async function bereit(){
  const a=app();if(!a)return false;
  try{const s=await a.firestoreDb.collection('technik').doc('onedriveStatus').get();
    const d=s.exists?s.data():null,t=d&&d.updatedAt&&d.updatedAt.toMillis?d.updatedAt.toMillis():0;
    return !!(d&&d.bereit===true&&Date.now()-t<5*60000);
  }catch(_){return false;}
}
async function speichern({name,ordner='02.Auslosungen',text,warteMs=90000}){
  const a=app();
  if(!a)throw Error('Bitte über die Vereinsverwaltung öffnen.');
  if(!a.firebaseAuthUser)throw Error('Bitte zuerst anmelden.');
  if(!ORDNER.includes(ordner))throw Error('Ordner nicht erlaubt.');
  const inhalt=String(text||'');
  if(!inhalt)throw Error('Die Datei ist leer.');
  if(inhalt.length>900000)throw Error('Die Datei ist zu groß für die Übertragung (max. ca. 900 KB).');
  const db=a.firestoreDb,id=neueId();
  // Objekt im Fenster der Vereinsverwaltung bauen (Firebase lehnt Objekte aus eingebetteten Fenstern ab)
  const o=new a.Object();
  o.name=sauber(name);o.ordner=ordner;o.inhalt=inhalt;o.status='offen';o.uid=a.firebaseAuthUser.uid;
  o.erstellt=a.firebase.firestore.FieldValue.serverTimestamp();
  await db.collection('onedriveAuftraege').doc(id).set(o);
  return new Promise(res=>{
    let stop=()=>{};
    const t=setTimeout(()=>{stop();res({status:'wartet',detail:'Der Hallen-Server hat noch nicht geantwortet – die Datei wird gespeichert, sobald er erreichbar ist.'});},warteMs);
    stop=db.collection('onedriveAuftraege').doc(id).onSnapshot(s=>{
      const d=s.data();
      if(d&&d.status&&d.status!=='offen'){clearTimeout(t);stop();res({status:d.status,detail:String(d.detail||'')});}
    },()=>{});
  });
}
async function anfrage(art,pfad='',warteMs=60000){
  const a=app();
  if(!a)throw Error('Bitte über die Vereinsverwaltung öffnen.');
  if(!a.firebaseAuthUser)throw Error('Bitte zuerst anmelden.');
  if(!['liste','link'].includes(art))throw Error('Unbekannte Anfrage.');
  pfad=String(pfad||'').split('/').filter(x=>x&&x!=='.'&&x!=='..').join('/').slice(0,300);
  const db=a.firestoreDb,id=neueId(),o=new a.Object();
  o.art=art;o.pfad=pfad;o.status='offen';o.uid=a.firebaseAuthUser.uid;o.erstellt=a.firebase.firestore.FieldValue.serverTimestamp();
  await db.collection('onedriveAnfragen').doc(id).set(o);
  return new Promise((ok,nok)=>{
    let stop=()=>{};
    const t=setTimeout(()=>{stop();nok(Error('Der Hallen-Server antwortet nicht. Ist der Raspberry Pi eingeschaltet und die OneDrive-Verbindung eingerichtet?'));},warteMs);
    stop=db.collection('onedriveAnfragen').doc(id).onSnapshot(s=>{
      const d=s.data();if(!d||!d.status||d.status==='offen')return;
      clearTimeout(t);stop();
      if(d.status==='fehler')return nok(Error(d.detail||'Fehler am Hallen-Server'));
      try{ok(JSON.parse(d.ergebnis||'{}'));}catch(_){nok(Error('Ungültige Antwort vom Hallen-Server'));}
    },e=>{clearTimeout(t);nok(e);});
  });
}
g.ecwOneDriveServer={speichern,bereit,anfrage,ORDNER};
})(window);
