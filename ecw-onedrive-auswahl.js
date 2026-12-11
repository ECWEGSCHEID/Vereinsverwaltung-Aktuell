/* EC Wegscheid – Video aus OneDrive für die Werbung auf StockTV auswählen (V3.1.218).
   Läuft in ecw-onedrive.html (gleiche Microsoft-Anmeldung und Umleitungs-URI wie beim Speichern),
   aufgerufen mit ecw-onedrive.html#auswahl=werbung aus Nützliches › Werbung.
   Zugriff nur auf den eigenen App-Ordner (Berechtigung Files.ReadWrite.AppFolder): OneDrive/Apps/<App-Name>.
   Ablauf: App-Ordner und seine Unterordner durchsuchen → Video antippen → Freigabe-Link
   „jeder mit dem Link“ anlegen → abspielbare Adresse ermitteln und testen → Ergebnis per
   localStorage an die Werbe-Steuerung (Schlüssel ecwWerbungVideoAuswahl) zurückgeben.
   Die Raspberrys spielen das Video dann direkt aus OneDrive ab (ohne Anmeldung). */
(() => {
'use strict';
const VIDEO=/\.(mp4|m4v|webm|mov)$/i;
const b64u=s=>btoa(unescape(encodeURIComponent(s))).replace(/=+$/,'').replace(/\//g,'_').replace(/\+/g,'-');
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let ctx=null,pfad=[];   // pfad: [{id,name}] – leer = App-Ordner selbst

function box(){
  let d=document.getElementById('auswahl');
  if(!d){
    d=document.createElement('section');d.id='auswahl';
    d.innerHTML='<h2>Video für die Werbung auswählen</h2><p id="awPfad" style="font-weight:600;overflow-wrap:anywhere"></p>'
      +'<div id="awListe" style="display:flex;flex-direction:column;gap:6px;margin:10px 0"></div>'
      +'<small>Die Vereinsverwaltung sieht nur diesen einen Ordner in OneDrive (Apps › App-Name), sonst nichts. Am besten MP4 (H.264), 1280×720, unter 50 MB. Das Video wird über einen OneDrive-Link „Jeder mit dem Link kann anzeigen“ freigegeben, damit die StockTV-Raspberrys es ohne Anmeldung abspielen können.</small>';
    document.getElementById('status').before(d);
  }
  return d;
}
const zeile=(html,fn,aktiv=true)=>{const b=document.createElement('button');b.type='button';b.innerHTML=html;b.style.cssText='text-align:left;margin:0;'+(aktiv?'':'background:#94a3b8');b.disabled=!aktiv;b.onclick=fn;return b;};

async function liste(){
  const l=document.getElementById('awListe');l.innerHTML='Wird geladen …';
  document.getElementById('awPfad').textContent='Freigegebener Ordner'+(pfad.length?' / '+pfad.map(x=>x.name).join(' / '):'');
  const weg=pfad.length?'/me/drive/items/'+encodeURIComponent(pfad[pfad.length-1].id)+'/children':'/me/drive/special/approot/children';
  let r;
  try{r=await ctx.graph(weg+'?$select=id,name,folder,file,size&$top=200&$orderby=name',ctx.token);}
  catch(e){
    l.textContent='Fehler: '+e.message;return;
  }
  l.innerHTML='';
  if(pfad.length)l.append(zeile('⬆️ Ordner höher',()=>{pfad.pop();liste();}));
  const ordner=(r.value||[]).filter(x=>x.folder),videos=(r.value||[]).filter(x=>x.file&&VIDEO.test(x.name));
  ordner.forEach(x=>l.append(zeile('📁 '+esc(x.name),()=>{pfad.push({id:x.id,name:x.name});liste();})));
  videos.forEach(x=>l.append(zeile('🎬 '+esc(x.name)+' <span style="font-weight:400">('+(x.size/1048576).toFixed(1)+' MB)</span>',()=>waehlen(x))));
  if(!ordner.length&&!videos.length)l.append(Object.assign(document.createElement('p'),{textContent:pfad.length?'Keine Ordner oder Videos (MP4, WebM, MOV) in diesem Ordner.':'Der freigegebene Ordner ist noch leer. Videos in OneDrive in den Ordner „Apps“ › „'+(ctx.appName||'App-Name')+'“ legen und hier „Neu laden“ drücken.'}));
  l.append(zeile('🔄 Neu laden',()=>liste()));
}

function abspielbar(url){return new Promise(ok=>{
  const v=document.createElement('video');let fertig=false;
  const ende=x=>{if(fertig)return;fertig=true;clearTimeout(t);v.removeAttribute('src');v.load();ok(x);};
  const t=setTimeout(()=>ende(false),25000);
  v.muted=true;v.preload='metadata';v.onloadedmetadata=()=>ende(true);v.onerror=()=>ende(false);v.src=url;
});}

async function waehlen(x){
  const st=ctx.status;
  if(x.size>150*1048576&&!confirm('Das Video ist '+(x.size/1048576).toFixed(0)+' MB groß. Die Raspberrys spielen große Videos oft ruckelig. Trotzdem verwenden?'))return;
  document.querySelectorAll('#awListe button').forEach(b=>b.disabled=true);
  try{
    st('Freigabe-Link für „'+x.name+'“ wird angelegt …');
    const kandidaten=[];
    try{
      const v=await ctx.graph('/me/drive/items/'+x.id+'/createLink',ctx.token,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({type:'view',scope:'anonymous'})});
      if(v.link?.webUrl)kandidaten.push('https://api.onedrive.com/v1.0/shares/u!'+b64u(v.link.webUrl)+'/root/content');
    }catch(e){console.warn('view-Link',e);}
    try{
      const e2=await ctx.graph('/me/drive/items/'+x.id+'/createLink',ctx.token,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({type:'embed'})});
      const u=e2.link?.webUrl||'';
      if(/\/embed\b/.test(u))kandidaten.push(u.replace('/embed','/download'));
    }catch(e){console.warn('embed-Link',e);}
    if(!kandidaten.length)throw Error('OneDrive hat keinen Freigabe-Link erstellt. Bitte prüfen, ob „Freigeben“ für dieses Konto erlaubt ist.');
    let src='';
    for(const k of kandidaten){st('Prüfe, ob das Video ohne Anmeldung abspielbar ist …');if(await abspielbar(k)){src=k;break;}}
    if(!src)throw Error('OneDrive gibt dieses Video nicht direkt zum Abspielen frei. Bitte das Video stattdessen im GitHub-Ordner „werbung/“ ablegen.');
    const name=x.name.replace(/\.[^.]+$/,'').slice(0,80);
    localStorage.setItem('ecwWerbungVideoAuswahl',JSON.stringify({name,src,t:Date.now()}));
    st('✓ „'+name+'“ wurde an die Werbe-Steuerung übergeben.\nDieser Tab kann geschlossen werden.');
    document.getElementById('auswahl').hidden=true;
    sessionStorage.removeItem('ecwOneDriveAuswahl');
    setTimeout(()=>{try{window.close();}catch(_){}},2500);
  }catch(e){
    st('Nicht übernommen: '+e.message);
    document.querySelectorAll('#awListe button').forEach(b=>b.disabled=false);
  }
}

window.ecwOneDriveAuswahl={
  async start(c){
    ctx=c;
    ['files','upload','cancel'].forEach(id=>{const e=document.getElementById(id);if(e)e.hidden=true;});
    const hinweis=document.querySelector('main>small:last-of-type');if(hinweis)hinweis.hidden=true;
    document.querySelector('h1').textContent='Video aus OneDrive auswählen';
    document.getElementById('title').textContent='Werbung auf StockTV';
    box();pfad=[];
    try{const r=await c.graph('/me/drive/special/approot?$select=name,webUrl',c.token);c.appName=r.name||'';}catch(_){}
    c.status('Ordner wählen und Video antippen.');
    await liste();
  }
};
})();
