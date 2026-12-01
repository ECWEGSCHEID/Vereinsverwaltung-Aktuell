/* EC Wegscheid Dokumentenverwaltung V2.8.6 – Firestore PDF in Einzelblöcken.
   Nur ausdrücklich freigegebene PDFs; Druckauflage ist ein Browserdialog-Standard,
   KEINE technisch erzwungene Begrenzung. */
(function(){'use strict';
const META='druckdokumente',COL='appSettings',SIZE=360000,MAX_BYTES=8*1024*1024;
const defaults=[{id:'verein',title:'Vereinsdokumente'},{id:'turnier',title:'Turnierunterlagen'},{id:'formulare',title:'Formulare'}];
let state={categories:defaults.map(x=>({...x})),files:[],printer:'HP Color Laser MFP 178nwg',paper:'A4',note:'',updatedAt:''};
let selected=null,previewFromAdmin=false,loading=false,busy=false,urls=new Map(),localPreviewUrl=null;
let loadError='',loadSource='',lastLoaded='',loadPromise=null;
const VERSION=window.ECW_APP_VERSION || '3.1.1.161126';
function withDeadline(p,ms){return Promise.race([p,new Promise((_,reject)=>setTimeout(()=>reject(Error('Zeitüberschreitung nach '+Math.round(ms/1000)+' Sekunden')),ms))])}
function explainError(e){const code=String(e?.code||'');const msg=String(e?.message||e||'Unbekannter Fehler');
 if(code.includes('permission-denied')||/permission.?denied|insufficient permissions/i.test(msg))return 'Firebase-Zugriff verweigert (permission-denied). Bitte veröffentlichte Firestore-Regeln für appSettings/druckdokumente und druckpdf_* prüfen.';
 if(code.includes('unavailable')||/network|offline|failed to fetch/i.test(msg))return 'Firebase nicht erreichbar. Netzwerk und Verbindung des Whiteboards prüfen. '+msg;
 return msg;
}
const $=id=>document.getElementById(id);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const toast=s=>{if(typeof showToast==='function')showToast(s,4500);else alert(s)};
function db(){if(typeof firestoreDb==='undefined'||!firestoreDb)throw Error('Firebase ist noch nicht verbunden.');return firestoreDb}
function editor(){return typeof firebaseAuthUser!=='undefined'&&!!firebaseAuthUser&&typeof hasAppPermission==='function'&&hasAppPermission('sh')&&!isWhiteboardUser()}
function ref(){return db().collection(COL).doc(META)}
function normalized(x){const c=Array.isArray(x?.categories)?x.categories:defaults;return {categories:c.filter(y=>y&&typeof y.id==='string'&&typeof y.title==='string').slice(0,25),files:(Array.isArray(x?.files)?x.files:[]).filter(y=>y&&typeof y.id==='string'&&typeof y.title==='string').slice(0,200),printer:String(x?.printer||'HP Color Laser MFP 178nwg'),paper:String(x?.paper||'A4'),note:String(x?.note||''),updatedAt:String(x?.updatedAt||'')}}
async function load(force=false){
 if(loadPromise)return loadPromise;
 loading=true;loadError='';loadSource='';
 loadPromise=(async()=>{
  try{
   // SERVER statt lokaler Browser-Cache: PC und Whiteboard müssen dieselben Daten sehen.
   const snap=await withDeadline(ref().get({source:'server'}),18000);
   if(!snap.exists){state=normalized({});loadSource='missing';}
   else{state=normalized(snap.data());loadSource='server';}
   lastLoaded=new Date().toLocaleString('de-DE');
   if(force)toast('Dokumente vom Firebase-Server aktualisiert ✓');
   return true;
  }catch(e){
   console.error('Dokumente laden (Server)',e);
   loadError=explainError(e);loadSource='error';
   return false;
  }finally{loading=false;loadPromise=null}
 })();
 return loadPromise;
}
function menuSync(){
  if(typeof SH==='undefined')return;
  const b=SH.buttons.find(b=>String(b.t||'').replace(/\s/g,'').toLowerCase().includes('dokumentedrucken')||b.sub?.some(x=>String(x.u||'').startsWith('#druckdokumente-')));
  if(!b)return;
  b.sub=state.categories.map(c=>({t:c.title,u:'#druckdokumente-'+c.id}));
  if(typeof shSave==='function')shSave();
  if(typeof shRender==='function')shRender();
}
async function save(quiet=false){if(!editor())throw Error('Keine Berechtigung zur Dokumentenverwaltung.');if(loadSource==='error'||!loadSource)throw Error('Zentrale Dokumentenliste wurde nicht erfolgreich geladen.');state.updatedAt=new Date().toISOString();await withDeadline(ref().set(JSON.parse(JSON.stringify(state))),25000);const verified=await withDeadline(ref().get({source:'server'}),18000);if(!verified.exists||!Array.isArray(verified.data()?.files)||verified.data().files.length!==state.files.length)throw Error('Speicherung konnte nicht vom Firebase-Server bestätigt werden. Bitte vor erneutem Upload aktualisieren.');loadSource='server';if(!quiet){toast('Dokumentenverwaltung zentral gespeichert und vom Server bestätigt ✓');menuSync()}}
function isDocumentWhiteboardMode(){
 return isPublicWhiteboardMode() ||
  (appPermissions.admin!==true && (isWhiteboardUser() || isWhiteboardKioskAccount()));
}
function canPrintDocument(){
 return !!firebaseAuthUser && !isDocumentWhiteboardMode();
}
function htmlPublic(){const c=selected?state.categories.find(x=>x.id===selected):null;
 let html='<div class="ecw-doc-card"><p>PDF-Dokumente in der Vorschau ansehen. Beim Drucken bitte nur <b>1 Exemplar</b> auswählen.</p>';
 if(!c){html+='<h2>Bereich auswählen</h2><div class="ecw-doc-tiles">'+state.categories.map((x,i)=>{
   const [wideRow,wideColumn]=shStaggeredPosition(i,state.categories.length,4);
   const [narrowRow,narrowColumn]=shStaggeredPosition(i,state.categories.length,2);
   const position='--doc-row-wide:'+wideRow+';--doc-column-wide:'+wideColumn+';--doc-row-narrow:'+narrowRow+';--doc-column-narrow:'+narrowColumn;
   return '<button type="button" style="'+position+'" data-doc-cat="'+esc(x.id)+'">'+esc(window.ecwTileLabel?.(x.title,'documents')??x.title)+'</button>';
  }).join('')+'</div>';}
 else {html+='<h2>'+esc(c.title)+'</h2><button type="button" data-doc-cat="">← Alle Bereiche</button><div class="ecw-doc-list">';
 const files=state.files.filter(x=>x.category===selected);
 html+=files.length?files.map(f=>'<div class="ecw-doc-file"><span>📄 '+esc(f.title)+'</span><div><button type="button" data-doc-open="'+esc(f.id)+'">Vorschau</button> <button type="button" data-doc-print="'+esc(f.id)+'"'+(canPrintDocument()?'':' disabled')+'>Drucken</button> <button type="button" data-doc-hall="'+esc(f.id)+'"'+(canPrintToHall()?'':' disabled')+'>Über Hallendrucker drucken</button></div></div>').join(''):'<p>Hier sind noch keine PDF-Dokumente hinterlegt.</p>';
 html+='</div>'}
 html+='</div>';return html;
}
async function open(category,fromAdmin=false){
 // Admin-Vorschau zeigt die normale Benutzeransicht; Bearbeitungsrechte werden nicht erweitert.
 previewFromAdmin=!!(fromAdmin && typeof firebaseAuthUser!=='undefined' && firebaseAuthUser && typeof isWhiteboardUser==='function' && !isWhiteboardUser() && typeof canViewApp==='function' && canViewApp('sh'));
 selected=category||null;
 const backButton=$('ecwDocsBackButton');
 if(backButton)backButton.textContent=previewFromAdmin?'Zurück zur Verwaltung':'Zurück zur Startseite';
 if(typeof showView==='function')showView('druckdokumente');
 const box=$('ecwDocPublic');if(box)box.innerHTML='<div class="ecw-doc-card">Dokumente werden direkt vom Firebase-Server geladen …</div>';
 await load();
 if($('druckdokumente')?.classList.contains('active'))renderPublic();
 if(editor())syncMemberApplication().then(()=>{if($('druckdokumente')?.classList.contains('active'))renderPublic()});
}
function renderPublic(){
 const box=$('ecwDocPublic');if(!box)return;
 // ab der 3. Ebene (Dokumentenliste eines Bereichs) Hintergrund ohne Logo
 document.body.classList.toggle('ecw-ohne-logo',!!selected&&!!$('druckdokumente')?.classList.contains('active'));
 if(loadSource==='error'){
  box.innerHTML='<div class="ecw-doc-card" role="alert"><h2>⚠ Dokumente konnten nicht geladen werden</h2><p>'+esc(loadError)+'</p><p>Die Dokumente sind nicht automatisch gelöscht. Die Liste wird bei einem Ladefehler bewusst nicht als leer angezeigt.</p><button type="button" id="ecwDocRetry">Erneut vom Firebase-Server laden</button><p class="small">Diagnose: Dokumentenverwaltung '+VERSION+' · Firestore appSettings/druckdokumente</p></div>';
 }else{
  const info=loadSource==='missing'?'⚠ In Firebase existiert noch keine zentrale Dokumentenliste. Falls am PC Dokumente angezeigt werden, bitte dort die Speicherung überprüfen.':'✓ Vom Firebase-Server geladen: '+state.files.length+' Dokument(e) · '+state.categories.length+' Bereich(e) · '+esc(lastLoaded);
  box.innerHTML='<div class="ecw-doc-card"><div role="status" class="small">'+info+' · Version '+VERSION+' <button type="button" id="ecwDocRetry">Aktualisieren</button></div></div>'+htmlPublic();
 }
 const retry=$('ecwDocRetry');if(retry)retry.addEventListener('click',async()=>{box.innerHTML='<div class="ecw-doc-card">Firebase-Server wird abgefragt …</div>';await load();renderPublic()});
 box.querySelectorAll('[data-doc-cat]').forEach(b=>b.addEventListener('click',()=>{selected=b.dataset.docCat||null;renderPublic()}));
 box.querySelectorAll('[data-doc-open]').forEach(b=>b.addEventListener('click',()=>previewPdf(b.dataset.docOpen)));
 box.querySelectorAll('[data-doc-print]').forEach(b=>b.addEventListener('click',()=>printPdf(b.dataset.docPrint,b)));
 box.querySelectorAll('[data-doc-hall]').forEach(b=>b.addEventListener('click',()=>enqueueHallPrint(b.dataset.docHall,b)));
}
// ECW Hallendruck: kein Browser-Druckdialog; ausschließlich bewusst erstellte Aufträge.
// Bestehende Firestore-Regeln erlauben CREATE nur für das Informationssystem-Konto.
const HALL_PRINT_UID='ewlezYPZBQUb0t0wMEZZ9Uytkcy1';
function canPrintToHall(){
 return firebaseAuthUser?.uid===HALL_PRINT_UID && appPermissions.admin!==true;
}
function waitForHallPrint(job){
 return new Promise((resolve,reject)=>{
  let unsubscribe;
  const finish=(complete,value)=>{
   clearTimeout(timeout);
   unsubscribe?.();
   complete(value);
  };
  const timeout=setTimeout(()=>finish(reject,Error('Der Druckserver hat noch keinen Abschluss gemeldet.')),90000);
  unsubscribe=job.onSnapshot({includeMetadataChanges:true},snap=>{
   if(!snap.exists||snap.metadata.fromCache||snap.metadata.hasPendingWrites)return;
   const {status,detail}=snap.data();
   if(status==='an_cups')finish(resolve);
   else if(status==='fehler'||status==='unklar')finish(reject,Error(detail||'Druckstatus: '+status));
  },error=>finish(reject,error));
 });
}
function returnFromDocumentPrint(button){
 if(button.isConnected&&$('druckdokumente')?.classList.contains('active'))back();
}
async function enqueueHallPrint(id,button){
 const file=state.files.find(f=>f.id===id);
 if(!file || !/^[a-z0-9]{8,40}$/.test(id)){toast('PDF-ID nicht gültig.');return;}
 const authUser=typeof firebaseAuthUser!=='undefined'?firebaseAuthUser:null;
 if(!canPrintToHall()){
  toast('Hallendruck ist für das angemeldete Informationssystem-Konto freigegeben. Bitte am Whiteboard mit diesem Konto anmelden.');return;
 }
 if(!confirm('„'+file.title+'“ wirklich einmal über den Hallendrucker drucken?'))return;
 if(button.disabled)return;
 button.disabled=true;
 const old=button.textContent;
 button.textContent='Druckauftrag wird übermittelt …';
 try{
  const created=await withDeadline(db().collection('druckauftraege').add({
   pdfId:id,status:'wartend',erstellt:firebase.firestore.FieldValue.serverTimestamp(),uid:authUser.uid
  }),20000);
  button.textContent='Warte auf Hallendrucker …';
  try{await waitForHallPrint(created)}
  catch(e){toast('Auftrag '+created.id+': '+explainError(e));return;}
  toast('Auftrag an den Hallendrucker übergeben.');
  returnFromDocumentPrint(button);
 }catch(e){
  console.warn('Hallendruckauftrag fehlgeschlagen',e);
  toast('Druckauftrag konnte nicht bestätigt werden: '+explainError(e)+'. Vor erneutem Tippen Warteschlange prüfen.');
 }finally{
  if(button.isConnected){button.disabled=false;button.textContent=old;}
 }
}

function back(){
 selected=null;
 if(previewFromAdmin){
  previewFromAdmin=false;
  if(typeof returnToAdminManagementView==='function'){returnToAdminManagementView();return;}
 }
 if(typeof window!=='undefined')window.__adminPreviewMode=false;
 try{history.replaceState(null,'',location.pathname+location.search+'#startseite')}catch(e){}
 if(typeof showView==='function')showView('startseite');
}
async function getUrl(id){const f=state.files.find(x=>x.id===id);if(!f)throw Error('Dokument nicht gefunden.');
 if(f.auto==='mitgliedsantrag'||/mitglieds?antrag|aufnahmeantrag/i.test(f.title||'')){const fee=await currentMemberFee().catch(()=>null);if(fee!==null&&(fee!==f.fee||f.year!==new Date().getFullYear()||f.autoVersion!==2)){const key=id+'@'+fee;if(!urls.has(key))urls.set(key,URL.createObjectURL(await memberApplicationBlob(fee)));return urls.get(key);}}
 if(urls.has(id))return urls.get(id);const parts=[];for(let i=0;i<f.parts;i++){const snap=await db().collection(COL).doc('druckpdf_'+id+'_'+i).get();if(!snap.exists)throw Error('PDF-Daten fehlen (Block '+(i+1)+').');parts.push(snap.data().data||'')}
 const base64=parts.join('');const binary=atob(base64);const chunks=[];for(let i=0;i<binary.length;i+=32768){const sl=binary.slice(i,i+32768),arr=new Uint8Array(sl.length);for(let j=0;j<sl.length;j++)arr[j]=sl.charCodeAt(j);chunks.push(arr)}
 const url=URL.createObjectURL(new Blob(chunks,{type:'application/pdf'}));urls.set(id,url);return url}
async function previewPdf(id){
 const file=state.files.find(item=>item.id===id);
 if(!file){toast('Dokument nicht gefunden.');return;}
 const dialog=document.createElement('dialog');
 dialog.className='ecw-doc-preview-dialog';
 dialog.classList.toggle('ecw-doc-preview-whiteboard',isDocumentWhiteboardMode());
 dialog.setAttribute('aria-label',file.title);
 dialog.innerHTML='<header><strong></strong><button type="button" data-close>Schließen</button></header><div class="ecw-doc-preview-page"><canvas hidden></canvas></div><footer><button type="button" data-prev disabled>Vorige Seite</button><output aria-live="polite">PDF wird geladen …</output><button type="button" data-next disabled>Nächste Seite</button></footer>';
 dialog.querySelector('strong').textContent=file.title;
 const canvas=dialog.querySelector('canvas'),status=dialog.querySelector('output');
 const previous=dialog.querySelector('[data-prev]'),next=dialog.querySelector('[data-next]');
 let task,pdf,pageNumber=1;
 dialog.addEventListener('close',()=>{
  dialog.remove();
  if(task)void task.destroy().catch(()=>{});
 },{once:true});
 dialog.querySelector('[data-close]').onclick=()=>dialog.close();
 document.body.append(dialog);
 dialog.showModal();
 async function renderPage(){
  previous.disabled=next.disabled=true;
  status.textContent='Seite wird geladen …';
  try{
   const page=await pdf.getPage(pageNumber);
   if(!dialog.open)return;
   const original=page.getViewport({scale:1});
   const viewport=page.getViewport({scale:Math.min(2,1600/Math.max(original.width,original.height))});
   canvas.width=Math.ceil(viewport.width);
   canvas.height=Math.ceil(viewport.height);
   await page.render({canvasContext:canvas.getContext('2d'),viewport}).promise;
   if(!dialog.open)return;
   canvas.hidden=false;
   status.textContent=pageNumber+' / '+pdf.numPages;
  }catch(e){
   if(dialog.open)status.textContent='Seite konnte nicht angezeigt werden: '+e.message;
  }finally{
   if(dialog.open){previous.disabled=pageNumber<=1;next.disabled=pageNumber>=pdf.numPages;}
  }
 }
 previous.onclick=()=>{pageNumber--;void renderPage()};
 next.onclick=()=>{pageNumber++;void renderPage()};
 try{
  const [url,ready]=await Promise.all([getUrl(id),loadPdfJs()]);
  if(!dialog.open)return;
  if(!ready)throw Error('PDF-Viewer konnte nicht geladen werden.');
  task=window.pdfjsLib.getDocument(url);
  pdf=await task.promise;
  if(dialog.open)await renderPage();
 }catch(e){
  if(dialog.open)status.textContent='PDF konnte nicht angezeigt werden: '+e.message;
 }
}
// Der Druckaufruf muss mit einem echten Klick beginnen: Druckfenster sofort öffnen,
// PDF-Daten danach asynchron laden und nach dem Laden den nativen Dialog versuchen.
// Browser/PDF-Viewer (insbesondere Samsung Internet) entscheiden selbst, ob
// programmgesteuertes Drucken unterstützt wird. Deshalb gibt es einen sichtbaren
// Wiederholen-Knopf und eine PDF-Fallback-Ansicht im Druckfenster.
async function printPdf(id,button){
 if(!canPrintDocument())return;
 // Popup direkt innerhalb des Klick-Handlers anlegen, nicht erst nach Firebase-await.
 const tab=window.open('about:blank','_blank');
 if(!tab){toast('Druckfenster blockiert. Bitte Pop-ups für diese Vereinsseite erlauben und erneut auf „Drucken“ tippen.');return}
 try{
  tab.document.open();
  tab.document.write(`<!doctype html><html lang="de"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>EC Wegscheid – Dokument drucken</title><style>
  *{box-sizing:border-box}body{margin:0;font:16px Arial,sans-serif;background:#f2f2f2;color:#181818}
  header{display:flex;gap:10px;align-items:center;flex-wrap:wrap;padding:12px 16px;background:#800000;color:white}
  header strong{margin-right:auto}button{font:inherit;min-height:42px;border:1px solid #bbb;border-radius:7px;padding:8px 13px;cursor:pointer}
  button.primary{background:#fff;color:#800000;font-weight:700}button:disabled{opacity:.5;cursor:default}
  #ecwPrintStatus{padding:10px 16px;background:#fff3cd;color:#382a0b;min-height:42px}
  iframe{display:block;width:100%;height:calc(100vh - 117px);border:0;background:white}
  @media print{header,#ecwPrintStatus{display:none}iframe{width:100%;height:100vh}}
  </style></head><body><header><strong>EC Wegscheid · PDF drucken</strong><button type="button" class="primary" id="ecwPrintAgain" disabled>Druckdialog öffnen</button><button type="button" id="ecwPrintView" disabled>PDF separat öffnen</button><button type="button" id="ecwPrintBack">Zurück zum Menü</button></header><div id="ecwPrintStatus" role="status">PDF wird geladen …</div><iframe id="ecwPrintFrame" title="Druckvorschau PDF"></iframe></body></html>`);
  tab.document.close();
 }catch(e){toast('Druckfenster konnte nicht vorbereitet werden: '+e.message);try{tab.close()}catch(_){}return}
 const status=tab.document.getElementById('ecwPrintStatus');
 const frame=tab.document.getElementById('ecwPrintFrame');
 const again=tab.document.getElementById('ecwPrintAgain');
 const view=tab.document.getElementById('ecwPrintView');
 let ready=false,requested=false,pdfUrl=null,printing=false,finished=false;
 const finish=()=>{
  if(finished)return;
  finished=true;
  tab.close();
  returnFromDocumentPrint(button);
 };
 const afterPrint=()=>{if(printing)finish()};
 tab.document.getElementById('ecwPrintBack').addEventListener('click',finish);
 tab.addEventListener('afterprint',afterPrint);
 const launch=()=>{
  if(!ready||tab.closed)return;
  status.textContent='Druckdialog wird geöffnet. Bitte Drucker und Einstellungen prüfen und 1 Exemplar auswählen. Falls kein Dialog erscheint, „Druckdialog öffnen“ erneut drücken oder „PDF separat öffnen“ wählen.';
  try{
   tab.focus();
   // Bei Browsern mit integriertem PDF-Viewer druckt dessen Fenster das PDF.
   // Ein Print des äußeren HTML-Fensters wäre nicht zuverlässig (leere Seiten).
   const pdfWindow=frame.contentWindow;
   if(!pdfWindow||typeof pdfWindow.print!=='function')throw Error('PDF-Druckfunktion nicht verfügbar');
   try{pdfWindow.addEventListener('afterprint',afterPrint,{once:true})}catch(e){}
   pdfWindow.focus();
   printing=true;
   pdfWindow.print();
  }catch(e){
   printing=false;
   console.warn('Direktdruck nicht verfügbar:',e);
   status.textContent='Automatischer Druckdialog wird von diesem Browser nicht unterstützt. Bitte „PDF separat öffnen“ und dort Drucken wählen.';
  }
 };
 again.addEventListener('click',launch);
 try{
  pdfUrl=await getUrl(id);
  if(tab.closed)return;
  view.disabled=false;
  view.addEventListener('click',()=>{const a=tab.document.createElement('a');a.href=pdfUrl;a.target='_blank';a.rel='noopener';tab.document.body.appendChild(a);a.click();a.remove()});
  frame.addEventListener('load',()=>{
   if(tab.closed||requested)return;
   requested=true;ready=true;again.disabled=false;
   // Kurze Wartezeit, bis der integrierte PDF-Viewer nach iframe-load bereit ist.
   tab.setTimeout(launch,650);
  });
  status.textContent='PDF wird für den Druck vorbereitet …';
  frame.src=pdfUrl;
  // Einige mobile PDF-Viewer melden kein load; manuelle PDF-Ansicht bleibt verfügbar.
  tab.setTimeout(()=>{if(!tab.closed&&!ready){again.disabled=false;ready=true;status.textContent='Falls der Druckdialog nicht automatisch erscheint, „Druckdialog öffnen“ oder „PDF separat öffnen“ wählen.'}},5000);
 }catch(e){if(!tab.closed){status.textContent='PDF konnte nicht geladen werden: '+e.message;again.disabled=true;view.disabled=true}toast('PDF konnte nicht geladen werden: '+e.message)}
}

function htmlAdmin(){
 let h='<h2>Dokumente und Drucken</h2>';
 h+='<div class="card"><p class="small">Die Bereiche erscheinen auf der Startseite unter „Dokumente Drucken“. Bereiche und PDFs werden zentral in Firebase gespeichert. Nach dem Ändern von Bereichsnamen die Startseite ebenfalls zentral speichern.</p><h3>Unterbuttons / Bereiche</h3>';
 h+=state.categories.map((c,i)=>'<div class="ecw-doc-adminrow"><input aria-label="Bereichsname" data-cat-title="'+i+'" value="'+esc(c.title)+'"><button type="button" data-cat-remove="'+i+'">Entfernen</button></div>').join('');
 h+='<button type="button" id="ecwDocAddCat">+ Unterbutton hinzufügen</button></div><div class="card"><h3>PDF-Dokumente</h3><label>Bereich</label><select id="ecwDocCat">'+state.categories.map(c=>'<option value="'+esc(c.id)+'">'+esc(c.title)+'</option>').join('')+'</select><label>Titel (optional)</label><input id="ecwDocTitle" placeholder="Dokumentname"><label>PDF-Datei auswählen (max. 8 MB)</label><input id="ecwDocUpload" type="file" accept="application/pdf,.pdf"><div id="ecwDocLocalPreviewWrap" class="ecw-doc-local-preview" hidden><strong>Vorschau vor dem Speichern</strong><div id="ecwDocLocalPreviewInfo" class="small"></div><iframe id="ecwDocLocalPreviewFrame" title="Vorschau der ausgewählten PDF-Datei"></iframe></div><button class="primary" id="ecwDocUploadBtn" type="button">PDF hinzufügen und speichern</button><div id="ecwDocStatus" class="small" aria-live="polite"></div><h3>Vorhandene Dokumente</h3>';
 h+=state.files.length?state.files.map(f=>'<div class="ecw-doc-adminrow"><span>'+esc(f.title)+' <small>('+esc(state.categories.find(c=>c.id===f.category)?.title||'Ohne Bereich')+')</small></span><div class="row" style="gap:6px;flex-wrap:wrap"><button type="button" data-file-open="'+esc(f.id)+'">Vorschau</button><button type="button" data-file-delete="'+esc(f.id)+'">Entfernen</button></div></div>').join(''):'<p>Noch keine PDFs gespeichert.</p>';
 h+='</div><div class="card"><h3>Druckereinstellungen / Hinweise</h3><label>Druckerbezeichnung (Information, keine automatische Druckerwahl)</label><input id="ecwDocPrinter" value="'+esc(state.printer)+'"><label>Papierformat (Information)</label><select id="ecwDocPaper"><option '+(state.paper==='A4'?'selected':'')+'>A4</option><option '+(state.paper==='A5'?'selected':'')+'>A5</option></select><p class="small">Der normale Browser-Druckdialog wird verwendet. Die Anzahl 1 ist die Vorgabe in der Oberfläche, kann im Browserdialog aber nicht gesperrt werden. Drucker, Papierformat und Kopien müssen im Browser kontrolliert werden.</p><button type="button" class="primary" id="ecwDocSave">Einstellungen und Unterbuttons speichern</button><div id="ecwDocAdminStatus" class="small" aria-live="polite"></div></div>';
 return h;
}
async function admin(){
 if(!editor()){toast('Keine Berechtigung.');return}
 const a=$('adminMain');a.innerHTML='<h2>Dokumente werden direkt vom Firebase-Server geladen …</h2>';
 const ok=await load();
 if(!ok){a.innerHTML='<div class="card" role="alert"><h2>⚠ Dokumentenverwaltung nicht geladen</h2><p>'+esc(loadError)+'</p><p>Zur Sicherheit ist das Bearbeiten gesperrt. So kann eine leere Liste nicht versehentlich die zentral gespeicherten Dokumente überschreiben.</p><button type="button" id="ecwDocAdminRetry">Erneut versuchen</button></div>';a.querySelector('#ecwDocAdminRetry').onclick=admin;return}
 renderAdmin();syncMemberApplication().then(()=>{if($('ecwDocUpload'))renderAdmin()});
}
function renderAdmin(){const a=$('adminMain');if(!a)return;
 if(localPreviewUrl){URL.revokeObjectURL(localPreviewUrl);localPreviewUrl=null;}
 a.innerHTML=htmlAdmin();
 const uploadInput=$('ecwDocUpload');
 uploadInput.addEventListener('change',()=>{
  if(localPreviewUrl){URL.revokeObjectURL(localPreviewUrl);localPreviewUrl=null;}
  const wrap=$('ecwDocLocalPreviewWrap'),frame=$('ecwDocLocalPreviewFrame'),info=$('ecwDocLocalPreviewInfo');
  frame.removeAttribute('src');wrap.hidden=true;
  const file=uploadInput.files?.[0];
  if(!file)return;
  if(!/\.pdf$/i.test(file.name)||(file.type&&file.type!=='application/pdf')||file.size>MAX_BYTES){info.textContent='Nur PDF-Dateien bis 8 MB können angezeigt werden.';wrap.hidden=false;return;}
  localPreviewUrl=URL.createObjectURL(file);
  info.textContent=file.name+' · '+(file.size/1024/1024).toFixed(2)+' MB · noch nicht gespeichert';
  frame.src=localPreviewUrl;wrap.hidden=false;
 });
 a.querySelectorAll('[data-cat-title]').forEach(x=>x.addEventListener('input',()=>{state.categories[+x.dataset.catTitle].title=x.value}));
 a.querySelectorAll('[data-cat-remove]').forEach(x=>x.addEventListener('click',async()=>{const i=+x.dataset.catRemove,c=state.categories[i];if(state.files.some(f=>f.category===c.id)){toast('Zuerst die Dokumente dieses Bereichs entfernen.');return}if(!confirm('Unterbutton „'+c.title+'“ entfernen?'))return;state.categories.splice(i,1);try{await save();renderAdmin()}catch(e){toast('Speichern fehlgeschlagen: '+e.message)}}));
 $('ecwDocAddCat').onclick=async()=>{const title=prompt('Name des neuen Unterbuttons:');if(!title?.trim())return;state.categories.push({id:'c'+Date.now().toString(36),title:title.trim().slice(0,80)});try{await save();renderAdmin()}catch(e){toast('Speichern fehlgeschlagen: '+e.message)}};
 $('ecwDocUploadBtn').onclick=upload;
 a.querySelectorAll('[data-file-open]').forEach(x=>x.addEventListener('click',()=>previewPdf(x.dataset.fileOpen)));
 a.querySelectorAll('[data-file-delete]').forEach(x=>x.addEventListener('click',()=>removeFile(x.dataset.fileDelete)));
 $('ecwDocSave').onclick=async()=>{state.printer=$('ecwDocPrinter').value.trim();state.paper=$('ecwDocPaper').value;try{await save();$('ecwDocAdminStatus').textContent='Zentral gespeichert ✓ · Bitte „Startseite bearbeiten“ → „Startseite speichern“ für die neuen Unterbuttons wählen.'}catch(e){toast('Speichern fehlgeschlagen: '+e.message)}};
}

function fileBase64(file){return new Promise((resolve,reject)=>{const r=new FileReader();r.onerror=()=>reject(Error('Datei konnte nicht gelesen werden.'));r.onload=()=>resolve(String(r.result).split(',')[1]||'');r.readAsDataURL(file)})}

/* Mitgliedsantrag immer aktuell: wird aus der Vorlage (assets/mitgliedsantrag_basis.png) mit dem
   Mitgliedsbeitrag aus der Mitgliederverwaltung erzeugt und als normales Druckdokument gespeichert
   (damit auch der Hallendrucker die aktuelle Fassung druckt). */
const AUTO_APPLICATION='mitgliedsantrag';
async function currentMemberFee(){
 const valid=v=>{const n=Number(v);return v!==undefined&&v!==null&&v!==''&&Number.isFinite(n)&&n>=0?Math.round(n*100)/100:null;};
 for(const docId of ['publicMembers','state']){
  try{const snap=await withDeadline(db().collection('ecw').doc(docId).get(),12000);const fee=valid(snap.exists?snap.data()?.settings?.fee:null);if(fee!==null)return fee;}catch(e){}
 }
 return 16; // Standard der Mitgliederverwaltung, solange dort noch nichts gespeichert ist
}
function applicationPdfFromJpeg(jpegBytes,w,h){
 const enc=new TextEncoder();const chunks=[];let length=0;const offsets=[0];
 const put=v=>{const b=typeof v==='string'?enc.encode(v):v;chunks.push(b);length+=b.length;};
 const obj=(id,body)=>{offsets[id]=length;put(id+' 0 obj\n'+body+'\nendobj\n');};
 put('%PDF-1.4\n');
 obj(1,'<< /Type /Catalog /Pages 2 0 R >>');
 obj(2,'<< /Type /Pages /Kids [3 0 R] /Count 1 >>');
 obj(3,'<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595.32 841.92] /Resources << /XObject << /Im0 4 0 R >> >> /Contents 5 0 R >>');
 offsets[4]=length;put('4 0 obj\n<< /Type /XObject /Subtype /Image /Width '+w+' /Height '+h+' /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length '+jpegBytes.length+' >>\nstream\n');put(jpegBytes);put('\nendstream\nendobj\n');
 const content='q 595.32 0 0 841.92 0 0 cm /Im0 Do Q\n';
 obj(5,'<< /Length '+enc.encode(content).length+' >>\nstream\n'+content+'endstream');
 const xref=length;put('xref\n0 6\n0000000000 65535 f \n');for(let i=1;i<=5;i++)put(String(offsets[i]).padStart(10,'0')+' 00000 n \n');
 put('trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n'+xref+'\n%%EOF');
 return new Blob(chunks,{type:'application/pdf'});
}
async function memberApplicationBlob(fee){
 const img=new Image();img.src='assets/mitgliedsantrag_basis.png?v=2026-11-datenschutz';await img.decode();
 const canvas=document.createElement('canvas');canvas.width=img.naturalWidth;canvas.height=img.naturalHeight;
 const ctx=canvas.getContext('2d');ctx.drawImage(img,0,0);const factor=canvas.width/595.32;
 ctx.fillStyle='#111';ctx.textBaseline='top';ctx.font='bold '+Math.round(17*factor)+'px Arial,sans-serif';
 ctx.textAlign='center';ctx.fillText(fee.toLocaleString('de-DE',{minimumFractionDigits:2,maximumFractionDigits:2})+' €',431*factor,251*factor);
 ctx.textAlign='left';ctx.font='bold '+Math.round(7*factor)+'px Arial,sans-serif';
 ctx.fillText('Stand '+new Date().getFullYear(),298*factor,280*factor);
 const bin=atob(canvas.toDataURL('image/jpeg',0.94).split(',')[1]);const bytes=new Uint8Array(bin.length);
 for(let i=0;i<bin.length;i++)bytes[i]=bin.charCodeAt(i);
 return applicationPdfFromJpeg(bytes,canvas.width,canvas.height);
}
let applicationSyncing=null;
async function syncMemberApplication(knownFee){
 if(applicationSyncing)return applicationSyncing;
 applicationSyncing=(async()=>{
  try{
   if(!editor())return false;
   if(loadSource!=='server'&&loadSource!=='missing'){await load();if(loadSource!=='server'&&loadSource!=='missing')return false;}
   const fee=Number.isFinite(knownFee)?Math.round(knownFee*100)/100:await currentMemberFee();
   if(fee===null)return false;
   const year=new Date().getFullYear();
   let f=state.files.find(x=>x.auto===AUTO_APPLICATION);
   if(!f){
    // Bisher hochgeladenen Mitgliedsantrag weiterverwenden (gleicher Platz, gleicher Titel).
    f=state.files.find(x=>/mitglieds?antrag|aufnahmeantrag/i.test(x.title||''));
    if(f)f.auto=AUTO_APPLICATION;
   }
   // Bereich für den Antrag: der Bereich mit „Mitglied…“ im Namen, sonst „Formulare“, sonst der erste.
   const target=(state.categories.find(c=>/mitglied/i.test(c.title||''))||state.categories.find(c=>c.id==='formulare')||state.categories[0]||{id:'formulare'}).id;
   // Doppelte alte Mitgliedsanträge entfernen (nur hochgeladene, nicht der automatische).
   const duplicates=f?state.files.filter(x=>x!==f&&!x.auto&&/mitglieds?antrag|aufnahmeantrag/i.test(x.title||'')):[];
   let changed=false;
   if(f&&f.category!==target){f.category=target;changed=true;}
   if(duplicates.length){state.files=state.files.filter(x=>!duplicates.includes(x));changed=true;}
   if(f&&f.fee===fee&&f.year===year&&f.autoVersion===2){
    if(changed){await save(true);for(const d of duplicates)for(let i=0;i<(d.parts||0);i++)await db().collection(COL).doc('druckpdf_'+d.id+'_'+i).delete().catch(()=>{});}
    return true;
   }
   const blob=await memberApplicationBlob(fee);
   const base64=await fileBase64(blob);
   const parts=Math.ceil(base64.length/SIZE),old=f?f.parts:0;
   const fileId=f?f.id:AUTO_APPLICATION;
   for(let i=0;i<parts;i++)await db().collection(COL).doc('druckpdf_'+fileId+'_'+i).set({data:base64.slice(i*SIZE,(i+1)*SIZE),createdAt:new Date().toISOString()});
   for(let i=parts;i<old;i++)await db().collection(COL).doc('druckpdf_'+fileId+'_'+i).delete().catch(()=>{});
   if(f)Object.assign(f,{parts,size:blob.size,fee,year,autoVersion:2});
   else{f={id:AUTO_APPLICATION,title:'Mitgliedsantrag',category:target,parts,size:blob.size,auto:AUTO_APPLICATION,fee,year,autoVersion:2};state.files.unshift(f);}
   if(urls.has(fileId)){URL.revokeObjectURL(urls.get(fileId));urls.delete(fileId);}
   await save(true);
   for(const d of duplicates)for(let i=0;i<(d.parts||0);i++)await db().collection(COL).doc('druckpdf_'+d.id+'_'+i).delete().catch(()=>{});
   return true;
  }catch(e){console.warn('Mitgliedsantrag konnte nicht aktualisiert werden',e);return false;}
  finally{applicationSyncing=null;}
 })();
 return applicationSyncing;
}
async function upload(){if(!editor())return;const f=$('ecwDocUpload').files[0],cat=$('ecwDocCat').value,title=$('ecwDocTitle').value.trim()||f?.name;if(!f){toast('Bitte PDF-Datei auswählen.');return}if(f.size>MAX_BYTES){toast('PDF zu groß. Maximal 8 MB.');return}if(!/\.pdf$/i.test(f.name)||f.type&&f.type!=='application/pdf'){toast('Nur PDF-Dateien sind erlaubt.');return}
 if(busy)return;busy=true;const btn=$('ecwDocUploadBtn');btn.disabled=true;const status=$('ecwDocStatus');try{if(loadSource==='error'||!loadSource)throw Error('Zentrale Liste ist nicht geladen.');const base64=await fileBase64(f);if(!base64.startsWith('JVBERi0'))throw Error('Die Datei ist kein gültiges PDF.');const id='p'+Date.now().toString(36)+Math.random().toString(36).slice(2,8),parts=Math.ceil(base64.length/SIZE);for(let i=0;i<parts;i++){status.textContent='PDF wird gespeichert: Block '+(i+1)+' von '+parts;await db().collection(COL).doc('druckpdf_'+id+'_'+i).set({data:base64.slice(i*SIZE,(i+1)*SIZE),createdAt:new Date().toISOString()})}
 state.files.push({id,title:title.slice(0,130),category:cat,parts,size:f.size});await save();renderAdmin();toast('PDF zentral gespeichert ✓');
 }catch(e){status.textContent='Speichern fehlgeschlagen: '+e.message;toast('PDF konnte nicht gespeichert werden: '+e.message)}finally{busy=false;if(btn.isConnected)btn.disabled=false}}
async function removeFile(id){if(!editor())return;const f=state.files.find(x=>x.id===id);if(!f||!confirm('PDF „'+f.title+'“ endgültig entfernen?'))return;const previous=state.files;state.files=state.files.filter(x=>x.id!==id);try{await save();renderAdmin();for(let i=0;i<f.parts;i++)await db().collection(COL).doc('druckpdf_'+id+'_'+i).delete();if(urls.has(id)){URL.revokeObjectURL(urls.get(id));urls.delete(id)}toast('PDF entfernt ✓')}catch(e){state.files=previous;toast('Entfernen fehlgeschlagen: '+e.message)}}
window.ecwDocsSyncMemberApplication=syncMemberApplication;window.ecwDocsOpen=open;window.ecwDocsBack=back;window.ecwDocsAdmin=admin;
})();
