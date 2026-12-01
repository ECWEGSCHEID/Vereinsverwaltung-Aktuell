// Lebenszeichen des Whiteboards (Samsung WM65B) für „Aktivität Halle“.
// Nur das Whiteboard selbst meldet sich. Erkannt wird es an
//  - der bestehenden Whiteboard-Anmeldung auf diesem Gerät oder
//  - einmaligem Aufruf mit ?geraet=whiteboard (rückgängig: ?geraet=kein-whiteboard).
// Andere Besucher der Seite schreiben nichts.
// Geschrieben wird nur technik/whiteboardStatus, Regeln: firebase-regelblock-whiteboard-status.txt
(function(){
  'use strict';
  const FLAG='ecw_hallen_whiteboard', LOGIN_FLAG='ecw_whiteboard_trusted_device', INTERVAL=120000;
  try{
    const u=new URL(location.href),g=u.searchParams.get('geraet');
    if(g==='whiteboard')localStorage.setItem(FLAG,'1');
    if(g==='kein-whiteboard'){localStorage.setItem(FLAG,'0');}
    if(g){u.searchParams.delete('geraet');history.replaceState(null,'',u.pathname+u.search+u.hash);}
  }catch(e){}
  const started=Date.now();
  let timer=null,lastError='';
  function isWhiteboardDevice(){
    try{
      const own=localStorage.getItem(FLAG);
      if(own==='0')return false;
      return own==='1'||localStorage.getItem(LOGIN_FLAG)==='1';
    }catch(e){return false;}
  }
  function send(){
    if(!isWhiteboardDevice())return;
    const db=window.firestoreDb;
    if(!db||typeof firebase==='undefined'||!firebase.firestore)return;
    const anzeige=typeof isPublicWhiteboardMode==='function'&&isPublicWhiteboardMode();
    db.collection('technik').doc('whiteboardStatus').set({
      zuletztAktiv:firebase.firestore.FieldValue.serverTimestamp(),
      gestartetAm:started,
      sichtbar:document.visibilityState==='visible',
      modus:anzeige?'anzeige':'angemeldet'
    }).then(()=>{lastError='';}).catch(e=>{
      const code=(e&&e.code)||String(e);
      if(code!==lastError){lastError=code;console.warn('Whiteboard-Lebenszeichen nicht gespeichert:',code);}
    });
  }
  function start(){if(timer)return;send();timer=setInterval(send,INTERVAL);}
  document.addEventListener('visibilitychange',send);
  if(document.readyState==='complete')setTimeout(start,5000);
  else window.addEventListener('load',()=>setTimeout(start,5000));
})();
