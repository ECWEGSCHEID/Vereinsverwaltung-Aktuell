/* V3.1.265: Bildausschnitt für Spielerfotos wählen (Hochformat 3:4).
   ecwBildAusschnitt(fileOderBildadresse) → Promise<JPEG-Data-URL (600×800) | null bei Abbruch>
   Bild mit Maus/Finger verschieben, mit Schieberegler oder Mausrad vergrößern/verkleinern. */
(function(){
  const W=600,H=800,VW=270,VH=360;   // V3.1.265: höhere Auflösung für scharfe Anzeige
  function laden(quelle){return new Promise((ok,err)=>{const img=new Image();let url=null;
    if(quelle instanceof Blob){url=URL.createObjectURL(quelle);img.src=url;}else img.src=quelle;
    img.onload=()=>{if(url)URL.revokeObjectURL(url);ok(img);};img.onerror=()=>{if(url)URL.revokeObjectURL(url);err(new Error('Bild konnte nicht gelesen werden.'));};});}
  function stil(){
    if(document.getElementById('ecwBaStil'))return;
    const s=document.createElement('style');s.id='ecwBaStil';
    s.textContent='#ecwBa{position:fixed;inset:0;z-index:100000;background:rgba(0,0,0,.82);display:flex;align-items:center;justify-content:center;font-family:Arial,sans-serif}'
     +'#ecwBa .ba-box{background:#1b1b1b;color:#fff;border:1px solid #666;border-radius:14px;padding:16px;max-width:96vw;text-align:center}'
     +'#ecwBa canvas{display:block;margin:10px auto;width:'+VW+'px;height:'+VH+'px;max-width:80vw;max-height:60vh;border-radius:8px;background:#fff;cursor:grab;touch-action:none;box-shadow:0 0 0 2px #fff}'
     +'#ecwBa input[type=range]{width:'+VW+'px;max-width:80vw}#ecwBa .ba-knoepfe{display:flex;gap:8px;justify-content:center;margin-top:10px;flex-wrap:wrap}'
     +'#ecwBa button{padding:9px 16px;border-radius:9px;border:1px solid #999;background:#333;color:#fff;font-size:15px;cursor:pointer}#ecwBa button.ba-ok{background:#b40000;border-color:#fff}'
     +'#ecwBa .ba-hinweis{font-size:13px;color:#ccc;max-width:320px;margin:0 auto}';
    document.head.appendChild(s);}
  window.ecwBildAusschnitt=async function(quelle,titel){
    const img=await laden(quelle);stil();
    return new Promise(ok=>{
      const d=document.createElement('div');d.id='ecwBa';
      d.innerHTML='<div class="ba-box"><b>'+(titel||'Bildausschnitt wählen')+'</b><div class="ba-hinweis">Bild verschieben (ziehen) und mit dem Regler verkleinern oder vergrößern, bis der Kopf gut im Rahmen ist.</div>'
        +'<canvas width="'+W+'" height="'+H+'"></canvas><input type="range" min="0" max="100" value="0" aria-label="Größe">'
        +'<div class="ba-knoepfe"><button type="button" class="ba-abbr">Abbrechen</button><button type="button" class="ba-zur">Zurücksetzen</button><button type="button" class="ba-ok">Übernehmen</button></div></div>';
      document.body.appendChild(d);
      const c=d.querySelector('canvas'),g=c.getContext('2d'),r=d.querySelector('input');
      const min=Math.min(W/img.naturalWidth,H/img.naturalHeight)*0.4; // V3.1.266: deutlich kleiner als „ganzes Bild“ möglich (Rand weiß)
      const fuell=Math.max(W/img.naturalWidth,H/img.naturalHeight); // Rahmen gefüllt
      let sc=fuell,x=0,y=0;
      const maxSc=fuell*4;
      const reg=()=>{r.value=String(Math.round(100*Math.log(sc/min)/Math.log(maxSc/min)));};
      const vonReg=()=>{const alt=sc;sc=min*Math.pow(maxSc/min,(+r.value)/100);x=W/2-(W/2-x)*sc/alt;y=H/2-(H/2-y)*sc/alt;};
      const mitte=()=>{x=(W-img.naturalWidth*sc)/2;y=(H-img.naturalHeight*sc)/2;};
      const zeichnen=()=>{g.fillStyle='#fff';g.fillRect(0,0,W,H);g.imageSmoothingQuality='high';g.drawImage(img,x,y,img.naturalWidth*sc,img.naturalHeight*sc);};
      mitte();reg();zeichnen();
      r.oninput=()=>{vonReg();zeichnen();};
      let zug=null;const f=()=>W/c.getBoundingClientRect().width;
      c.onpointerdown=e=>{zug={px:e.clientX,py:e.clientY,x,y};c.setPointerCapture(e.pointerId);c.style.cursor='grabbing';};
      c.onpointermove=e=>{if(!zug)return;x=zug.x+(e.clientX-zug.px)*f();y=zug.y+(e.clientY-zug.py)*f();zeichnen();};
      c.onpointerup=c.onpointercancel=()=>{zug=null;c.style.cursor='grab';};
      c.onwheel=e=>{e.preventDefault();r.value=String(Math.max(0,Math.min(100,+r.value+(e.deltaY<0?4:-4))));vonReg();zeichnen();};
      const ende=wert=>{d.remove();ok(wert);};
      d.querySelector('.ba-abbr').onclick=()=>ende(null);
      d.querySelector('.ba-zur').onclick=()=>{sc=fuell;mitte();reg();zeichnen();};
      d.querySelector('.ba-ok').onclick=()=>{let q=.92,u=c.toDataURL('image/jpeg',q);while(u.length>240000&&q>.5){q-=.05;u=c.toDataURL('image/jpeg',q);}ende(u);};
    });
  };
})();
