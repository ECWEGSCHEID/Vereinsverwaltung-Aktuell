/* EC Wegscheid – Verwaltungsmenü am Whiteboard per QR-Code und Handy öffnen (V3.1.208).
   Am Whiteboard wird kein Kennwort mehr eingegeben: QR-Code scannen, am Handy mit Fingerabdruck
   bestätigen (licht-freigabe.html?art=verwaltung), das Whiteboard meldet sich mit diesem Benutzer an.
   „Abmelden“ führt zurück zum Whiteboard-Konto bzw. zur öffentlichen Ansicht, am Whiteboard auch nach
   2 Minuten ohne Bedienung. Am normalen PC läuft die Anmeldung genauso (QR-Code), dort gibt es zusätzlich
   „Mit Kennwort anmelden“ und keine automatische Abmeldung.
   Server-Funktion: ecwQrAnmeldung (functions/anmeldung.js). */
(function(){
'use strict';
const RUECK='ecw_qr_rueckkehr', LEERLAUF_MS=2*60000;
let anfrage=null,stopSnap=()=>{},erneuern=null,abholen=false,leerlauf=null,amPc=false;
const $=id=>document.getElementById(id);
const fb=()=>window.firebase;
const call=(data)=>fb().app().functions('europe-west3').httpsCallable('ecwQrAnmeldung')(data).then(r=>r.data);
const basis=()=>new URL('.',location.href).href;
const toast=(t,ms)=>{try{window.showToast?.(t,ms||5000)}catch(_){}}
function speichern(v){try{v?sessionStorage.setItem(RUECK,JSON.stringify(v)):sessionStorage.removeItem(RUECK);}catch(_){}}
function laden(){try{return JSON.parse(sessionStorage.getItem(RUECK)||'null');}catch(_){return null;}}

function overlay(){
  let o=$('ecwQrLogin');if(o)return o;
  o=document.createElement('div');o.id='ecwQrLogin';
  o.setAttribute('style','position:fixed;inset:0;z-index:100000;display:flex;align-items:center;justify-content:center;background:rgba(20,0,4,.72)');
  o.innerHTML='<div style="background:linear-gradient(160deg,rgba(170,18,32,.98),rgba(70,4,12,.99));border:2px solid #d9dde2;border-radius:18px;padding:28px;width:min(460px,92vw);text-align:center;color:#fff;font-family:system-ui,Segoe UI,Arial,sans-serif;box-shadow:0 20px 44px rgba(0,0,0,.55)">'
   +'<h2 style="margin:0 0 6px;font-size:28px">Verwaltungsmenü öffnen</h2>'
   +'<p style="margin:0 0 16px;color:#ffd2d6;font-size:16px">Mit dem Handy QR-Code scannen und mit Fingerabdruck bestätigen</p>'
   +'<div id="ecwQrBox" style="background:#fff;border-radius:14px;padding:14px;width:min(300px,70vw);aspect-ratio:1;margin:0 auto 14px;display:flex;align-items:center;justify-content:center;color:#7a0f19;font-weight:700">…</div>'
   +'<div id="ecwQrMsg" style="min-height:24px;font-weight:700;margin-bottom:12px"></div>'
   +'<div style="display:flex;gap:10px;justify-content:center;flex-wrap:wrap">'
   +'<button type="button" id="ecwQrNeu" style="padding:12px 18px;border-radius:10px;font-weight:700">Neuer QR-Code</button>'
   +'<button type="button" id="ecwQrPw" hidden style="padding:12px 18px;border-radius:10px;font-weight:700">Mit Kennwort anmelden</button>'
   +'<button type="button" id="ecwQrAbbr" style="padding:12px 18px;border-radius:10px;font-weight:700">Abbrechen</button></div></div>';
  document.body.appendChild(o);
  $('ecwQrNeu').onclick=()=>start();
  $('ecwQrAbbr').onclick=()=>{schliessen();if(amPc)try{window.cancelUserLogin?.()}catch(_){}};
  $('ecwQrPw').onclick=()=>{schliessen();const e=$('firebaseLoginEmail');if(e)e.focus();};
  return o;
}
const meldung=t=>{const m=$('ecwQrMsg');if(m)m.textContent=t||'';};
function qr(text){
  const box=$('ecwQrBox');if(!box)return;
  if(!text){box.textContent='…';return;}
  try{const q=window.qrcode(0,'M');q.addData(text);q.make();box.innerHTML=q.createSvgTag({cellSize:6,margin:2,scalable:true});
    const svg=box.querySelector('svg');if(svg){svg.style.width='100%';svg.style.height='100%';}}
  catch(e){box.textContent='QR-Code konnte nicht erstellt werden.';}
}
function aufraeumen(){clearTimeout(erneuern);stopSnap();stopSnap=()=>{};anfrage=null;abholen=false;}
function schliessen(){aufraeumen();const o=$('ecwQrLogin');if(o)o.remove();}

function whiteboard(){
  try{return (typeof isPublicWhiteboardMode==='function'&&isPublicWhiteboardMode())||(typeof isWhiteboardUser==='function'&&isWhiteboardUser())
    ||(typeof isWhiteboardKioskAccount==='function'&&isWhiteboardKioskAccount());}catch(_){return false;}
}
async function start(){
  amPc=!whiteboard();
  overlay();aufraeumen();qr('');meldung('QR-Code wird erstellt …');
  const pw=$('ecwQrPw');if(pw)pw.hidden=!amPc;
  if(!fb()?.app||!window.firestoreDb){meldung('Firebase ist nicht verbunden.');return;}
  let r;
  try{r=await call({aktion:'start'});}
  catch(e){meldung(/not-found|internal/.test(String(e.code))?'Server-Funktion ecwQrAnmeldung ist noch nicht eingerichtet.':'Fehler: '+(e.message||e.code));return;}
  anfrage=r;
  qr(new URL('licht-freigabe.html?art=verwaltung&id='+r.id,basis()).href);
  meldung('Warte auf Bestätigung am Handy …');
  stopSnap=window.firestoreDb.collection('anmeldeFreigaben').doc(r.id).onSnapshot(s=>{
    if(anfrage?.id===r.id&&s.data()?.status==='freigegeben'&&!s.metadata.fromCache)anmelden(r);
  },()=>{});
  erneuern=setTimeout(start,Math.max(60000,(r.gueltigMs||600000)-60000));
}
async function anmelden(r){
  if(abholen)return;abholen=true;clearTimeout(erneuern);meldung('Anmeldung …');
  try{
    const warPublic=typeof isPublicWhiteboardMode==='function'&&isPublicWhiteboardMode();
    const a=await call({aktion:'abholen',id:r.id,geheim:r.geheim});
    await window.firebaseAuth.setPersistence(fb().auth.Auth.Persistence.LOCAL);
    await window.firebaseAuth.signInWithCustomToken(a.token);
    speichern({rueckkehr:a.rueckkehr,pc:amPc,oeffentlich:warPublic||!a.rueckkehr,seit:Date.now()});
    aufraeumen();
    const u=new URL('index.html',basis());u.searchParams.set('ziel','verwaltung');u.searchParams.set('login','1');
    window.ecwSeiteWechsel?.();location.href=u.href;
  }catch(e){abholen=false;meldung('Anmeldung fehlgeschlagen: '+(e.message||e.code)+' – neuer QR-Code folgt.');setTimeout(start,4000);}
}
function aktiv(){return !!laden();}
async function zurueck(grund){
  const s=laden();if(!s)return false;
  speichern(null);
  try{
    if(s.rueckkehr){
      const z=await call({aktion:'zurueck',id:s.rueckkehr.id,geheim:s.rueckkehr.geheim});
      await window.firebaseAuth.signInWithCustomToken(z.token);
      const u=new URL('index.html',basis());u.searchParams.set('login','1');window.ecwSeiteWechsel?.();location.href=u.href;
      return true;
    }
  }catch(e){toast('Rückkehr zum Whiteboard-Konto nicht möglich: '+(e.message||e.code)+'. Bitte das Whiteboard-Konto neu anmelden.',9000);}
  try{await window.firebaseAuth.signOut();}catch(_){}
  const u=new URL('index.html',basis());
  u.searchParams.set('login','1');
  window.ecwSeiteWechsel?.();location.href=u.href;
  return true;
}
// Nach 15 Minuten ohne Bedienung automatisch zurück zum Whiteboard.
function leerlaufStart(){
  const s=laden();if(!s||s.pc)return;               // nur am Whiteboard
  const reset=()=>{clearTimeout(leerlauf);leerlauf=setTimeout(()=>{toast('2 Minuten ohne Bedienung – zurück zum Whiteboard.');zurueck('leerlauf');},LEERLAUF_MS);};
  ['pointerdown','keydown','wheel','touchstart'].forEach(ev=>document.addEventListener(ev,reset,{passive:true,capture:true}));
  reset();
}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',leerlaufStart);else leerlaufStart();
// V3.1.290: Die Startseite läuft immer mit dem Geräte-Konto (Informationssystem). Wer nach einer Anmeldung
// per QR-Code bzw. Kennwort wieder auf der Startseite landet (egal über welchen Zurück-Knopf), wird nach
// 2 Sekunden automatisch zum gespeicherten Konto zurückgeschaltet.
let startSeit=0,startLaeuft=false;
setInterval(()=>{
  const s=laden();
  const start=document.getElementById('startseite')?.classList.contains('active');
  if(!s||!s.rueckkehr||!start||$('ecwQrLogin')||startLaeuft||Date.now()-(s.seit||0)<8000){startSeit=0;return;}
  if(!startSeit){startSeit=Date.now();return;}
  if(Date.now()-startSeit>=2000){startLaeuft=true;zurueck('startseite');}
},500);
// V3.1.209: vor einer Kennwort-Anmeldung das bisherige Konto merken (Rückkehr-Schlüssel vom Server)
async function merken(){
  try{const r=await call({aktion:'merken'});if(!r?.rueckkehr)return false;speichern({rueckkehr:r.rueckkehr,pc:true,oeffentlich:false,seit:Date.now()});return true;}
  catch(e){console.warn('Rückkehr merken:',e);return false;}
}
function vergessen(){speichern(null);}
window.ECWQrAnmeldung={start,aktiv,zurueck,schliessen,merken,vergessen};
})();
