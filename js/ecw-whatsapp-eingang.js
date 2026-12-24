/* EC Wegscheid – WhatsApp-Eingang für „Ergebnisse eingeben“ (nur Administratoren).
   Weg der Bilder: Vereinshandy (WhatsApp Business) → OneDrive-App (Kamerasicherung) →
   OneDrive „Bilder/WhatsApp Business Images“ → ECWDRUCKSERVER (ecw_onedrive_sync.py) →
   Firebase whatsappEingang/<id> + blocks/<n> (Base64). Nichts davon ist öffentlich.
   „Entfernen“ löscht nur den Eintrag im Eingang; das Original bleibt in OneDrive. */
(function(g){
'use strict';
const ID=/^wa[0-9a-f]{18}$/,MAX=40;
const sammlung=()=>firestoreDb.collection('whatsappEingang');
const urls=new Map();   // id → {file,url}
async function liste(){
  const s=await sammlung().orderBy('aufgenommen','desc').limit(MAX).get();
  return s.docs.filter(d=>ID.test(d.id)).map(d=>({id:d.id,...d.data()}));
}
async function bild(x){
  if(urls.has(x.id))return urls.get(x.id);
  const teile=await Promise.all(Array.from({length:x.teile},(_,i)=>sammlung().doc(x.id).collection('blocks').doc(String(i)).get()));
  if(teile.some(t=>!t.exists))throw Error('Bild ist unvollständig.');
  const roh=atob(teile.map(t=>t.data().data).join('')),b=new Uint8Array(roh.length);
  for(let i=0;i<roh.length;i++)b[i]=roh.charCodeAt(i);
  const file=new File([b],x.name,{type:x.mime});file.waId=x.id;
  const e={file,url:URL.createObjectURL(file)};urls.set(x.id,e);return e;
}
async function entfernen(id){
  if(!ID.test(id))return;
  const ref=sammlung().doc(id),s=await ref.get();
  if(s.exists){const b=firestoreDb.batch();for(let i=0;i<(s.data().teile||0);i++)b.delete(ref.collection('blocks').doc(String(i)));b.delete(ref);await b.commit();}
  const e=urls.get(id);if(e){URL.revokeObjectURL(e.url);urls.delete(id);}
}
// IMG-20261224-WA0003.jpg → 2026-12-24
function datum(x){const m=String(x.name||'').match(/(20\d\d)(\d\d)(\d\d)/);return m?m[1]+'-'+m[2]+'-'+m[3]:String(x.aufgenommen||'').slice(0,10);}
g.ECWWhatsAppEingang={liste,bild,entfernen,datum};
})(window);
