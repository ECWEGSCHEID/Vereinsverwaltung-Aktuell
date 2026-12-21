/* V3.1.268: Bildausschnitt für Spielerfotos – Seitenverhältnis des Originals bleibt erhalten.
   ecwBildAusschnitt(fileOderBildadresse, titel) → Promise<JPEG-Data-URL | null bei Abbruch>
   Der Rahmen hat das Seitenverhältnis des Originals. Vergrößern (Regler/Mausrad) und verschieben
   wählt den Ausschnitt; kleinste Stufe = ganzes Bild. Es entsteht nie ein weißer Rand. */
(function(){
  const LANG=1000,VMAX=380;
  function laden(quelle){return new Promise((ok,err)=>{const img=new Image();let url=null;
    if(quelle instanceof Blob){url=URL.createObjectURL(quelle);img.src=url;}else img.src=quelle;
    img.onload=()=>{if(url)URL.revokeObjectURL(url);ok(img);};img.onerror=()=>{if(url)URL.revokeObjectURL(url);err(new Error('Bild konnte nicht gelesen werden.'));};});}
  function stil(){
    if(document.getElementById('ecwBaStil'))return;
    const s=document.createElement('style');s.id='ecwBaStil';
    s.textContent='#ecwBa{position:fixed;inset:0;z-index:100000;background:rgba(0,0,0,.82);display:flex;align-items:center;justify-content:center;font-family:Arial,sans-serif}'
     +'#ecwBa .ba-box{background:#1b1b1b;color:#fff;border:1px solid #666;border-radius:14px;padding:16px;max-width:96vw;text-align:center}'
     +'#ecwBa canvas{display:block;margin:10px auto;max-width:80vw;max-height:60vh;border-radius:8px;background:#000;cursor:grab;touch-action:none;box-shadow:0 0 0 2px #fff}'
     +'#ecwBa input[type=range]{width:300px;max-width:80vw}#ecwBa .ba-zoom{display:flex;align-items:center;justify-content:center;gap:8px}'
     +'#ecwBa .ba-knoepfe{display:flex;gap:8px;justify-content:center;margin-top:10px;flex-wrap:wrap}'
     +'#ecwBa button{padding:9px 16px;border-radius:9px;border:1px solid #999;background:#333;color:#fff;font-size:15px;cursor:pointer}#ecwBa button.ba-ok{background:#b40000;border-color:#fff}'
     +'#ecwBa .ba-zoom button{padding:4px 12px;font-size:18px}#ecwBa .ba-hinweis{font-size:13px;color:#ccc;max-width:340px;margin:0 auto}';
    document.head.appendChild(s);}
  window.ecwBildAusschnitt=async function(quelle,titel){
    const img=await laden(quelle);stil();
    const nw=img.naturalWidth,nh=img.naturalHeight,f0=Math.min(1,LANG/Math.max(nw,nh));
    const W=Math.max(1,Math.round(nw*f0)),H=Math.max(1,Math.round(nh*f0));
    const vs=Math.min(1,VMAX/Math.max(W,H));
    return new Promise(ok=>{
      const d=document.createElement('div');d.id='ecwBa';
      d.innerHTML='<div class="ba-box"><b>'+(titel||'Bildausschnitt')+'</b><div class="ba-hinweis">Mit − / + oder dem Regler vergrößern und verkleinern, Bild mit Maus oder Finger verschieben. Ganz links = ganzes Foto.</div>'
        +'<canvas width="'+W+'" height="'+H+'" style="width:'+Math.round(W*vs)+'px;height:'+Math.round(H*vs)+'px"></canvas>'
        +'<div class="ba-zoom"><button type="button" class="ba-minus" title="Verkleinern">−</button><input type="range" min="0" max="100" value="0" aria-label="Größe"><button type="button" class="ba-plus" title="Vergrößern">+</button></div>'
        +'<div class="ba-knoepfe"><button type="button" class="ba-abbr">Abbrechen</button><button type="button" class="ba-zur">Ganzes Foto</button><button type="button" class="ba-ok">Übernehmen</button></div></div>';
      document.body.appendChild(d);
      const c=d.querySelector('canvas'),g=c.getContext('2d'),r=d.querySelector('input');
      const min=W/nw,max=min*4;let sc=min,x=0,y=0;
      const begrenzen=()=>{x=Math.min(0,Math.max(W-nw*sc,x));y=Math.min(0,Math.max(H-nh*sc,y));};
      const zeichnen=()=>{begrenzen();g.imageSmoothingQuality='high';g.clearRect(0,0,W,H);g.drawImage(img,x,y,nw*sc,nh*sc);};
      const setzen=v=>{v=Math.max(0,Math.min(100,v));r.value=String(v);const alt=sc;sc=min*Math.pow(max/min,v/100);x=W/2-(W/2-x)*sc/alt;y=H/2-(H/2-y)*sc/alt;zeichnen();};
      zeichnen();
      r.oninput=()=>setzen(+r.value);
      d.querySelector('.ba-minus').onclick=()=>setzen(+r.value-10);
      d.querySelector('.ba-plus').onclick=()=>setzen(+r.value+10);
      let zug=null;const f=()=>W/c.getBoundingClientRect().width;
      c.onpointerdown=e=>{zug={px:e.clientX,py:e.clientY,x,y};c.setPointerCapture(e.pointerId);c.style.cursor='grabbing';};
      c.onpointermove=e=>{if(!zug)return;x=zug.x+(e.clientX-zug.px)*f();y=zug.y+(e.clientY-zug.py)*f();zeichnen();};
      c.onpointerup=c.onpointercancel=()=>{zug=null;c.style.cursor='grab';};
      c.onwheel=e=>{e.preventDefault();setzen(+r.value+(e.deltaY<0?5:-5));};
      const ende=w=>{d.remove();ok(w);};
      d.querySelector('.ba-abbr').onclick=()=>ende(null);
      d.querySelector('.ba-zur').onclick=()=>{x=0;y=0;sc=min;r.value='0';zeichnen();};
      d.querySelector('.ba-ok').onclick=()=>{const o=document.createElement('canvas');o.width=W;o.height=H;const og=o.getContext('2d');og.fillStyle='#fff';og.fillRect(0,0,W,H);og.drawImage(c,0,0);
        let q=.92,u=o.toDataURL('image/jpeg',q);while(u.length>240000&&q>.45){q-=.05;u=o.toDataURL('image/jpeg',q);}ende(u);};
    });
  };
})();
