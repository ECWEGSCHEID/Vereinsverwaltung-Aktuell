/* EC Wegscheid – Word-Dateien (.docx) als Bilder übernehmen (V3.1.299).
   Für Turniereinladungen und eigene Turniereinladungen: Jede Seite der Word-Datei wird wie eine PDF-Seite
   zu einem Bild. Die Darstellung übernimmt docx-preview (js/lib, Apache-2.0) mit JSZip (js/lib, MIT),
   beide liegen im Programm und werden erst beim ersten Word-Import geladen.
   Alte .doc-Dateien (Word 97–2003) gehen nicht: in Word „Speichern unter“ → .docx oder PDF. */
(function(){
'use strict';
let laden=null;
function skript(src){return new Promise((ok,err)=>{const s=document.createElement('script');s.src=src;s.onload=ok;s.onerror=()=>{s.remove();err(new Error(src+' nicht ladbar'));};document.head.appendChild(s);});}
function bibliothek(){
  if(window.docx?.renderAsync)return Promise.resolve();
  if(!laden)laden=(async()=>{
    const basis=new URL('js/lib/',document.baseURI).href;
    if(!window.JSZip)await skript(basis+'jszip.min.js?v=3.10.1');
    await skript(basis+'docx-preview.min.js?v=0.4.1');
    if(!window.docx?.renderAsync)throw new Error('Word-Anzeige konnte nicht geladen werden');
  })().catch(e=>{laden=null;throw e;});
  return laden;
}
// Eine gerenderte Seite über SVG/foreignObject auf ein Canvas zeichnen (ohne weitere Bibliothek).
function seiteZuCanvas(seite,styles,massstab){
  const w=Math.ceil(seite.offsetWidth),h=Math.ceil(seite.offsetHeight);
  const XH='http://www.w3.org/1999/xhtml',huelle=document.createElementNS(XH,'div');
  huelle.setAttribute('style','width:'+w+'px;height:'+h+'px;background:#fff;margin:0;padding:0');
  const st=document.createElementNS(XH,'style');st.textContent=styles;huelle.appendChild(st);
  const kopie=seite.cloneNode(true);kopie.style.margin='0';kopie.style.boxShadow='none';huelle.appendChild(kopie);
  const svg='<svg xmlns="http://www.w3.org/2000/svg" width="'+w+'" height="'+h+'"><foreignObject x="0" y="0" width="100%" height="100%">'+new XMLSerializer().serializeToString(huelle)+'</foreignObject></svg>';
  return new Promise((ok,err)=>{
    const img=new Image();
    img.onload=()=>{const c=document.createElement('canvas');c.width=Math.round(w*massstab);c.height=Math.round(h*massstab);const x=c.getContext('2d');x.fillStyle='#fff';x.fillRect(0,0,c.width,c.height);x.drawImage(img,0,0,c.width,c.height);ok(c);};
    img.onerror=()=>err(new Error('Seite konnte nicht gezeichnet werden'));
    img.src='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(svg);
  });
}
// Liefert je Seite ein Canvas.
async function seiten(datei,massstab){
  if(/\.doc$/i.test(datei.name)||datei.type==='application/msword')throw new Error('Alte Word-Datei (.doc) – bitte in Word als .docx oder PDF speichern');
  await bibliothek();
  const host=document.createElement('div');
  host.setAttribute('aria-hidden','true');
  host.style.cssText='position:fixed;left:-30000px;top:0;background:#fff;color:#000;z-index:-1';
  document.body.appendChild(host);
  try{
    await window.docx.renderAsync(await datei.arrayBuffer(),host,host,{className:'docx',inWrapper:false,breakPages:true,ignoreLastRenderedPageBreak:false,renderHeaders:true,renderFooters:true,renderFootnotes:true,useBase64URL:true,experimental:true});
    await new Promise(r=>setTimeout(r,300));
    try{await document.fonts?.ready;}catch(_){}
    const styles=[...host.querySelectorAll('style')].map(s=>s.textContent).join('\n');
    const liste=[...host.querySelectorAll('section.docx')];
    if(!liste.length)throw new Error('Die Word-Datei enthält keine Seiten');
    const out=[];
    for(const s of liste)out.push(await seiteZuCanvas(s,styles,massstab||2));
    return out;
  }finally{host.remove();}
}
window.ecwWordImport={seiten,istWord:f=>/\.docx?$/i.test(f?.name||'')||/officedocument\.wordprocessingml|msword/.test(f?.type||'')};
})();
