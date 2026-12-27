/* EC Wegscheid · Werbung auf StockTV – Bild-Editor (V3.1.214)
   Einfügen (Datei, Strg+V, Hineinziehen), Zuschneiden per Zoom/Verschieben, Drehen,
   Hintergrund, Überschrift, Sponsoren-Fußleiste mit EC-Logo (Text immer mittig). Ergebnis: 1920×1080 JPEG.
   Touch: Bild mit einem Finger verschieben, mit zwei Fingern zoomen; große Knöpfe für das Whiteboard.
   ed.rendern(quelle, einstellungen) zeichnet ein Bild ohne Dialog neu (z. B. neuer Fußleisten-Text für alle).
   Benutzung: const ed=ecwWerbungEditor({onSave:async(ergebnis)=>{…}});
              ed.open({quelle:<Bild-URL|null>, einstellungen:{…}|null, name, dauer, id})
   ergebnis = {id, name, dauer, bild:<dataURL 1920×1080>, quelle:<dataURL Original verkleinert>, einstellungen} */
(function(g){'use strict';
const W=1920,H=1080,FUSS=170,KOPF=150;
const STANDARD={zoom:1,ox:0,oy:0,rot:0,hinter:'weiss',fuss:true,fussText:'Danke an unseren Sponsor',ecLogo:true,titel:'',rand:4};
const HINTER={weiss:'Weiß',schwarz:'Schwarz',rot:'Vereinsrot',unscharf:'Bild unscharf'};
const css=`
.we{position:fixed;inset:0;z-index:50;background:rgba(10,0,2,.82);display:flex;align-items:flex-start;justify-content:center;overflow:auto;padding:16px 16px 200px}
.we[hidden]{display:none}
.we-box{width:min(1280px,100%);background:linear-gradient(160deg,#7a0f19,#3a050b);border:2px solid rgba(230,234,238,.45);border-radius:16px;padding:18px;color:#fff;display:grid;grid-template-columns:minmax(0,1.7fr) minmax(260px,1fr);gap:18px}
@media(max-width:900px){.we-box{grid-template-columns:1fr}}
.we-kopf{grid-column:1/-1;display:flex;gap:10px;align-items:center;flex-wrap:wrap}.we h2{margin:0;font-size:22px;margin-right:auto}
.we-vor{position:relative;background:#0b0b0c;border-radius:10px;padding:8px;box-shadow:0 10px 24px rgba(0,0,0,.5)}
.we-vor canvas{display:block;width:100%;aspect-ratio:16/9;border-radius:4px;touch-action:none;cursor:grab;background:#222}
.we-vor canvas.zieht{cursor:grabbing}
.we-leer{position:absolute;inset:8px;display:flex;flex-direction:column;gap:10px;align-items:center;justify-content:center;text-align:center;background:rgba(40,2,7,.82);border:3px dashed rgba(255,255,255,.5);border-radius:6px;font-size:18px;padding:20px}
.we-leer[hidden]{display:none}
.we-tipp{font-size:13px;color:#ffd2d6;margin-top:8px}
.we-st{display:flex;flex-direction:column;gap:12px}
.we-st fieldset{border:1px solid rgba(255,255,255,.3);border-radius:10px;padding:10px 12px;margin:0}
.we-st legend{font-weight:800;font-size:13px;letter-spacing:.08em;text-transform:uppercase;padding:0 4px}
.we-z{display:flex;gap:8px;flex-wrap:wrap;align-items:center}
.we-st label{font-size:15px}
.we-st input[type=text],.we-st input[type=number]{width:100%;min-height:50px;padding:10px 12px;border-radius:10px;border:1px solid #d9dde2;background:#2a0308;color:#fff;font-size:18px}
.we-st input[type=range]{flex:1;min-width:120px;height:48px;accent-color:#ffd16e}
.we-st input[type=range]::-webkit-slider-thumb{width:34px;height:34px}
.we-st label{font-size:16px}
.we-b.we-rund{width:56px;padding:0;font-size:30px;line-height:1}
.we-b{background:rgba(25,0,4,.7);color:#fff;border:2px solid #d9dde2;border-radius:12px;padding:10px 16px;font:700 17px system-ui,Arial;cursor:pointer;min-height:52px;touch-action:manipulation;user-select:none}
.we-b:hover{background:rgba(120,10,20,.8)}.we-b.an{background:#ffd16e;color:#2a0308;border-color:#ffd16e}
.we-b.gross{font-size:19px;padding:12px 26px;min-height:58px}.we-b.gold{background:#ffd16e;color:#2a0308;border-color:#ffd16e}
.we-b:disabled{opacity:.45;cursor:not-allowed}
.we-meld{color:#ffe4a7;font-weight:700}`;
function ladeBild(src){return new Promise((ok,nok)=>{const i=new Image();i.onload=()=>ok(i);i.onerror=()=>nok(Error('Bild konnte nicht geladen werden'));i.src=src;});}
function dateiAlsUrl(f){return new Promise((ok,nok)=>{const r=new FileReader();r.onload=()=>ok(r.result);r.onerror=()=>nok(Error('Datei konnte nicht gelesen werden'));r.readAsDataURL(f);});}
function jpeg(c,max){let q=.88,u=c.toDataURL('image/jpeg',q);while(u.length>max&&q>.4){q-=.08;u=c.toDataURL('image/jpeg',q);}if(u.length>max)throw Error('Bild ist zu groß');return u;}

g.ecwWerbungEditor=function({onSave,ecLogo='assets/werbung-ec-logo.png'}){
  if(!document.getElementById('weCss')){const s=document.createElement('style');s.id='weCss';s.textContent=css;document.head.append(s);}
  const root=document.createElement('div');root.className='we';root.hidden=true;
  root.innerHTML=`<div class="we-box" role="dialog" aria-label="Werbung bearbeiten">
   <div class="we-kopf"><h2 data-r="titel">Werbung bearbeiten</h2><span class="we-meld" data-r="meld"></span><button type="button" class="we-b gross" data-a="abbr">Abbrechen</button><button type="button" class="we-b gross gold" data-a="speich">Speichern</button></div>
   <div><div class="we-vor"><canvas width="${W}" height="${H}" data-r="cv"></canvas>
     <div class="we-leer" data-r="leer"><b>Bild einfügen</b><span>Datei wählen, Bild hierher ziehen<br>oder kopiertes Bild mit Strg+V einfügen</span><label class="we-b gold">Bild auswählen<input type="file" accept="image/*" hidden data-r="datei"></label></div></div>
     <div class="we-tipp">Zuschneiden: Bild mit dem Finger oder der Maus verschieben, mit zwei Fingern, + / − oder dem Mausrad zoomen. So sieht es später auf dem Fernseher aus.</div></div>
   <div class="we-st">
    <fieldset><legend>Ausschnitt</legend>
     <div class="we-z"><label>Zoom</label><button type="button" class="we-b we-rund" data-a="minus" aria-label="Verkleinern">−</button><input type="range" min="0.2" max="4" step="0.01" data-r="zoom"><button type="button" class="we-b we-rund" data-a="plus" aria-label="Vergrößern">+</button></div>
     <div class="we-z" style="margin-top:8px">
      <button type="button" class="we-b" data-a="ganz">Ganz zeigen</button>
      <button type="button" class="we-b" data-a="fuell">Fläche füllen</button>
      <button type="button" class="we-b" data-a="mitte">Zentrieren</button>
      <button type="button" class="we-b" data-a="dreh">⟳ Drehen</button>
      <label class="we-b">Anderes Bild<input type="file" accept="image/*" hidden data-r="datei2"></label></div>
     <div class="we-z" style="margin-top:8px"><label>Rand</label><input type="range" min="0" max="20" step="1" data-r="rand"></div></fieldset>
    <fieldset><legend>Hintergrund</legend><div class="we-z" data-r="hinter">${Object.entries(HINTER).map(([k,v])=>`<button type="button" class="we-b" data-h="${k}">${v}</button>`).join('')}</div></fieldset>
    <fieldset><legend>Texte</legend>
     <label>Überschrift (leer = keine)<input type="text" maxlength="60" data-r="ueber" placeholder="z. B. Glühwein-Abend am Samstag"></label>
     <div class="we-z" style="margin-top:8px"><button type="button" class="we-b" data-a="fuss">Fußleiste</button><button type="button" class="we-b" data-a="logo">EC-Logo</button></div>
     <label style="display:block;margin-top:8px">Text der Fußleiste<input type="text" maxlength="60" data-r="ftext"></label></fieldset>
    <fieldset><legend>Anzeige</legend>
     <label>Name<input type="text" maxlength="80" data-r="name" placeholder="z. B. Raiffeisenbank"></label>
     <label style="display:block;margin-top:8px">Anzeigedauer (Sekunden, Ablauf „einzeln“)<input type="number" min="3" max="300" data-r="dauer"></label></fieldset>
   </div>
  </div>`;
  document.body.append(root);
  const r=n=>root.querySelector(`[data-r="${n}"]`),a=n=>root.querySelector(`[data-a="${n}"]`);
  const cv=r('cv'),cx=cv.getContext('2d');
  let bild=null,quelle=null,e={...STANDARD},meta={},logo=null;
  ladeBild(ecLogo).then(i=>{logo=i;zeichne();}).catch(()=>{});

  /* ---------- Geometrie ---------- */
  function flaeche(){const top=e.titel?KOPF:0,bot=e.fuss?FUSS:0,p=Math.round(Math.min(W,H)*e.rand/100);
    return {x:p,y:top+p,w:W-2*p,h:H-top-bot-2*p};}
  function masse(){const q=e.rot%180!==0;return {bw:q?bild.height:bild.width,bh:q?bild.width:bild.height};}
  function basis(){const f=flaeche(),{bw,bh}=masse();return Math.min(f.w/bw,f.h/bh);}
  function fuellZoom(){const f=flaeche(),{bw,bh}=masse();return Math.max(f.w/bw,f.h/bh)/basis();}

  /* ---------- Zeichnen ---------- */
  function zeichne(){
    const f=flaeche();
    cx.save();
    cx.fillStyle=e.hinter==='schwarz'?'#000':e.hinter==='rot'?'#8e0f19':'#fff';cx.fillRect(0,0,W,H);
    if(e.hinter==='rot'){const gr=cx.createLinearGradient(0,0,W,H);gr.addColorStop(0,'#c8202f');gr.addColorStop(1,'#5e0a12');cx.fillStyle=gr;cx.fillRect(0,0,W,H);}
    if(bild&&e.hinter==='unscharf'){cx.filter='blur(40px) brightness(.75)';const s=Math.max(W/bild.width,H/bild.height)*1.1;cx.drawImage(bild,(W-bild.width*s)/2,(H-bild.height*s)/2,bild.width*s,bild.height*s);cx.filter='none';}
    if(bild){
      cx.save();cx.beginPath();cx.rect(f.x,f.y,f.w,f.h);cx.clip();
      const s=basis()*e.zoom;
      cx.translate(f.x+f.w/2+e.ox,f.y+f.h/2+e.oy);cx.rotate(e.rot*Math.PI/180);
      cx.drawImage(bild,-bild.width*s/2,-bild.height*s/2,bild.width*s,bild.height*s);
      cx.restore();
    }
    const dunkel=e.hinter!=='weiss';
    if(e.titel){cx.fillStyle=dunkel?'#fff':'#8e0f19';cx.font='800 88px system-ui,"Segoe UI",Arial,sans-serif';cx.textAlign='center';cx.textBaseline='middle';
      passend(e.titel,W-120,88,800);cx.fillText(e.titel,W/2,KOPF/2+10);}
    if(e.fuss){
      const y=H-FUSS,gr=cx.createLinearGradient(0,0,W,0);gr.addColorStop(0,'#8e0f19');gr.addColorStop(1,'#c8202f');
      cx.fillStyle=gr;cx.fillRect(0,y,W,FUSS);cx.fillStyle='rgba(255,255,255,.65)';cx.fillRect(0,y,W,4);
      let platz=60;                                   // Text immer mittig; Logo links, gleicher Abstand rechts frei
      if(e.ecLogo&&logo){const lh=FUSS-44,lw=logo.width*lh/logo.height;cx.fillStyle='#fff';rund(52,y+14,lw+16,lh+16,10);cx.fill();cx.drawImage(logo,60,y+22,lw,lh);platz=60+lw+40;}
      if(e.fussText){cx.fillStyle='#fff';cx.textAlign='center';cx.textBaseline='middle';passend(e.fussText,W-2*platz,68,700);cx.fillText(e.fussText,W/2,y+FUSS/2+4);}
    }
    cx.restore();
    r('leer').hidden=!!bild;
  }
  function passend(t,max,gr,gew){let s=gr;do{cx.font=`${gew} ${s}px system-ui,"Segoe UI",Arial,sans-serif`;s-=4;}while(cx.measureText(t).width>max&&s>20);}
  function rund(x,y,w,h,rr){cx.beginPath();cx.moveTo(x+rr,y);cx.arcTo(x+w,y,x+w,y+h,rr);cx.arcTo(x+w,y+h,x,y+h,rr);cx.arcTo(x,y+h,x,y,rr);cx.arcTo(x,y,x+w,y,rr);cx.closePath();}

  /* ---------- Bedienelemente ---------- */
  function ui(){
    r('zoom').value=e.zoom;r('rand').value=e.rand;r('ueber').value=e.titel;r('ftext').value=e.fussText;
    a('fuss').classList.toggle('an',e.fuss);a('logo').classList.toggle('an',e.ecLogo);
    r('hinter').querySelectorAll('[data-h]').forEach(b=>b.classList.toggle('an',b.dataset.h===e.hinter));
    ['zoom','rand'].forEach(n=>r(n).disabled=!bild);['ganz','fuell','mitte','dreh','plus','minus'].forEach(n=>a(n).disabled=!bild);
    a('speich').disabled=!bild;
  }
  const neu=()=>{zeichne();ui();};
  r('zoom').oninput=ev=>{e.zoom=+ev.target.value;zeichne();};
  r('rand').oninput=ev=>{e.rand=+ev.target.value;zeichne();};
  r('ueber').oninput=ev=>{e.titel=ev.target.value.trim();zeichne();};
  r('ftext').oninput=ev=>{e.fussText=ev.target.value.trim();zeichne();};
  r('name').oninput=ev=>{meta.name=ev.target.value;};
  r('dauer').oninput=ev=>{meta.dauer=ev.target.value;};
  r('hinter').onclick=ev=>{const b=ev.target.closest('[data-h]');if(b){e.hinter=b.dataset.h;neu();}};
  const zoomen=f=>{e.zoom=Math.min(4,Math.max(.2,e.zoom*f));r('zoom').value=e.zoom;zeichne();};
  a('plus').onclick=()=>zoomen(1.12);a('minus').onclick=()=>zoomen(1/1.12);
  a('ganz').onclick=()=>{e.zoom=1;e.ox=e.oy=0;neu();};
  a('fuell').onclick=()=>{e.zoom=+fuellZoom().toFixed(3);e.ox=e.oy=0;neu();};
  a('mitte').onclick=()=>{e.ox=e.oy=0;neu();};
  a('dreh').onclick=()=>{e.rot=(e.rot+90)%360;e.ox=e.oy=0;neu();};
  a('fuss').onclick=()=>{e.fuss=!e.fuss;neu();};
  a('logo').onclick=()=>{e.ecLogo=!e.ecLogo;neu();};
  a('abbr').onclick=()=>schliessen();
  root.addEventListener('keydown',ev=>{if(ev.key==='Escape')schliessen();});

  /* Verschieben (1 Finger/Maus) und Zoomen (2 Finger, Mausrad) direkt im Bild */
  const finger=new Map();let zug=null;
  function zugStart(){
    const p=[...finger.values()],k=W/cv.clientWidth;
    if(p.length===1)zug={art:1,x:p[0].x,y:p[0].y,ox:e.ox,oy:e.oy,k};
    else if(p.length>=2){const d=Math.hypot(p[0].x-p[1].x,p[0].y-p[1].y)||1;
      zug={art:2,d,zoom:e.zoom,mx:(p[0].x+p[1].x)/2,my:(p[0].y+p[1].y)/2,ox:e.ox,oy:e.oy,k};}
    else zug=null;
  }
  cv.addEventListener('pointerdown',ev=>{if(!bild)return;ev.preventDefault();cv.setPointerCapture(ev.pointerId);finger.set(ev.pointerId,{x:ev.clientX,y:ev.clientY});cv.classList.add('zieht');zugStart();});
  cv.addEventListener('pointermove',ev=>{
    if(!zug||!finger.has(ev.pointerId))return;finger.set(ev.pointerId,{x:ev.clientX,y:ev.clientY});
    const p=[...finger.values()];
    if(zug.art===1&&p.length===1){e.ox=zug.ox+(p[0].x-zug.x)*zug.k;e.oy=zug.oy+(p[0].y-zug.y)*zug.k;}
    else if(zug.art===2&&p.length>=2){
      const d=Math.hypot(p[0].x-p[1].x,p[0].y-p[1].y)||1,f=d/zug.d;
      e.zoom=Math.min(4,Math.max(.2,zug.zoom*f));
      const mx=(p[0].x+p[1].x)/2,my=(p[0].y+p[1].y)/2,real=e.zoom/zug.zoom;
      e.ox=zug.ox*real+(mx-zug.mx)*zug.k;e.oy=zug.oy*real+(my-zug.my)*zug.k;r('zoom').value=e.zoom;}
    zeichne();
  });
  const los=ev=>{finger.delete(ev.pointerId);if(!finger.size){zug=null;cv.classList.remove('zieht');}else zugStart();};
  cv.addEventListener('pointerup',los);cv.addEventListener('pointercancel',los);
  cv.addEventListener('wheel',ev=>{if(!bild)return;ev.preventDefault();zoomen(ev.deltaY<0?1.06:1/1.06);},{passive:false});

  /* Einfügen: Datei, Ziehen, Strg+V */
  async function setzeQuelle(src,neuStart){
    try{bild=await ladeBild(src);quelle=src;if(neuStart){e={...e,zoom:1,ox:0,oy:0,rot:0};}meldung('');neu();}
    catch(err){meldung(err.message);}
  }
  async function datei(f){if(!f)return;if(!/^image\//.test(f.type))return meldung('Bitte eine Bilddatei wählen.');
    if(!meta.name){meta.name=f.name.replace(/\.[^.]+$/,'').slice(0,80);r('name').value=meta.name;}setzeQuelle(await dateiAlsUrl(f),true);}
  r('datei').onchange=ev=>{datei(ev.target.files[0]);ev.target.value='';};
  r('datei2').onchange=ev=>{datei(ev.target.files[0]);ev.target.value='';};
  root.addEventListener('dragover',ev=>{ev.preventDefault();});
  root.addEventListener('drop',ev=>{ev.preventDefault();datei(ev.dataTransfer.files[0]);});
  document.addEventListener('paste',ev=>{if(root.hidden)return;const it=[...(ev.clipboardData?.items||[])].find(x=>x.type.startsWith('image/'));if(it){ev.preventDefault();datei(it.getAsFile());}});

  function meldung(t){r('meld').textContent=t;}

  /* Speichern: fertiges Bild 1920×1080 + verkleinertes Original für spätere Bearbeitung */
  a('speich').onclick=async()=>{
    if(!bild)return;
    a('speich').disabled=true;meldung('Speichert …');
    try{
      zeichne();
      const fertig=jpeg(cv,900000);
      const qc=document.createElement('canvas'),f=Math.min(1,1600/bild.width,1600/bild.height);
      qc.width=Math.round(bild.width*f);qc.height=Math.round(bild.height*f);
      const qx=qc.getContext('2d');qx.fillStyle='#fff';qx.fillRect(0,0,qc.width,qc.height);qx.drawImage(bild,0,0,qc.width,qc.height);
      const original=jpeg(qc,900000);
      await onSave({id:meta.id||null,name:(r('name').value.trim()||'Werbung').slice(0,80),
        dauer:Math.min(300,Math.max(3,Math.round(+r('dauer').value)||10)),bild:fertig,quelle:original,einstellungen:{...e}});
      schliessen();
    }catch(err){meldung('Fehler: '+(err.message||err));a('speich').disabled=false;}
  };

  function schliessen(){root.hidden=true;bild=null;quelle=null;}
  let standardText=STANDARD.fussText;
  return {
    open({quelle:src=null,einstellungen=null,name='',dauer=10,id=null}={}){
      e={...STANDARD,fussText:standardText,...(einstellungen||{})};meta={name,dauer,id};bild=null;
      r('titel').textContent=id?'Werbung bearbeiten':'Neue Werbung einfügen';
      r('name').value=name||'';r('dauer').value=dauer||10;
      meldung('');root.hidden=false;neu();
      if(src)setzeQuelle(src,!einstellungen);
      root.querySelector('.we-box').scrollIntoView({block:'start'});
    },
    schliessen(){schliessen();},
    setzeStandardText(t){standardText=String(t||'').slice(0,60);},
    offen(){return !root.hidden;},
    /* Ohne Dialog neu zeichnen (nur wenn der Editor geschlossen ist) */
    async rendern(src,einst){
      if(!root.hidden)throw Error('Editor ist geöffnet');
      if(!logo)try{logo=await ladeBild(ecLogo);}catch(_){}
      bild=await ladeBild(src);e={...STANDARD,...(einst||{})};
      try{zeichne();return jpeg(cv,900000);}finally{bild=null;}
    }
  };
};
})(window);
