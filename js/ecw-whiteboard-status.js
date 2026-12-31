// Lebenszeichen des Whiteboards (Samsung WM65B) für „Aktivität Halle“.
// Seit V3.1.328 meldet sich nur das Gerät, das einmal mit ?geraet=whiteboard geöffnet wurde
// (rückgängig: ?geraet=kein-whiteboard). Die Anmeldung als „Informationssystem“ reicht nicht mehr,
// weil sie auch auf PC und iPad verwendet wird. Alle anderen Geräte schreiben nichts.
// Geschrieben wird nur technik/whiteboardStatus, Regeln: firebase-regelblock-whiteboard-status.txt
(function(){
  'use strict';
  const FLAG='ecw_hallen_whiteboard', INTERVAL=120000;
  try{
    const u=new URL(location.href),g=u.searchParams.get('geraet');
    if(g==='whiteboard')localStorage.setItem(FLAG,'1');
    if(g==='kein-whiteboard'){localStorage.setItem(FLAG,'0');}
    if(g==='whiteboard'||g==='kein-whiteboard'){
      const text=g==='whiteboard'?'Dieses Gerät ist jetzt als Whiteboard in der Halle festgelegt.':'Dieses Gerät zählt nicht mehr als Whiteboard.';
      window.addEventListener('load',()=>setTimeout(()=>{if(typeof showToast==='function')showToast(text,10000);},1500));
    }
    if(g){u.searchParams.delete('geraet');history.replaceState(null,'',u.pathname+u.search+u.hash);}
  }catch(e){}
  const started=Date.now();
  let timer=null,lastError='';
  function isWhiteboardDevice(){
    try{return localStorage.getItem(FLAG)==='1';}catch(e){return false;}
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
