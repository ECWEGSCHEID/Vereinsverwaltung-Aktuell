/* V3.1.285: Schließschutz am Whiteboard.
   Tippt jemand auf das X des Browsers, fragt der Browser nach, bevor das Informationssystem geschlossen wird.
   Lädt oder wechselt das Programm die Seite selbst, meldet es das vorher mit ecwSeiteWechsel() – dann kommt keine Rückfrage. */
(function(){'use strict';
let erlaubtBis=0;
window.ecwSeiteWechsel=function(){erlaubtBis=Date.now()+15000};
const amWhiteboard=()=>{try{return isWhiteboardUser()||isWhiteboardKioskAccount()}catch(e){return false}};
// Links, die im selben Fenster öffnen
document.addEventListener('click',e=>{const a=e.target.closest?.('a[href]');if(a&&!e.defaultPrevented&&!String(a.getAttribute('href')).startsWith('#')&&(!a.target||a.target==='_self'))window.ecwSeiteWechsel();});
window.addEventListener('beforeunload',e=>{
 if(Date.now()<erlaubtBis||!amWhiteboard())return;
 e.preventDefault();e.returnValue='';
});
})();
