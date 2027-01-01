/* Separate Wabenmenüs für Links und Nützliches. */
(function(){'use strict';
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const norm=s=>String(s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/\s+/g,' ').trim();
// V3.1.285: Hersteller und Händler unter „Links“
const DEALERS=[
 {t:'Stocksport Obermüller',u:'https://www.stock-sport.at/',partner:true},
 {t:'Stocksport Gottfried',u:'https://eisstock-gottfried.at/',partner:true},
 {t:'Stocksport Spöckner',u:'https://www.stocksport-spoeckner.de/',partner:true},
 {t:'Ladler Perlesreut',u:'https://www.ladler-eisstock.de/'},
 {t:'BaLu Eisstöcke',u:'https://www.balu-eisstoecke.de/'},
 {t:'EBRA Eisstöcke',u:'https://www.ebra-eisstoecke.de/'},
 {t:'Stocksport Seiwald',u:'https://www.seiwald-stocksport.at/'},
 {t:'HLS Stocksport',u:'https://www.stocksport.net/'}
];
// Direkt die PDF-Datei: Links auf der IFI-Seite öffnen am Whiteboard nicht. Jedes Jahr im Oktober erscheint eine neue Liste
// (https://www.icestock.sport/ifi/regeln/), die Adresse dann in „Startseite verwalten“ austauschen.
const GERAETELISTE={t:'IFI Sportgeräteliste 2026',u:'https://www.icestock.sport/wp-content/uploads/2026/10/IFI-SpGLi_01.10.2026-A-Z.pdf'};
const host=u=>{try{return new URL(String(u||'')).hostname.toLowerCase().replace(/^www\./,'')}catch(e){return ''}};
// Diese Anbieter verbieten das Einbetten (X-Frame-Options / frame-ancestors, geprüft 25.12.2026) – sie öffnen im neuen Tab
const NICHT_EINBETTBAR=new Set(['stock-sport.at','balu-eisstoecke.de','stocksport.net']);
function blocksEmbedding(u){return NICHT_EINBETTBAR.has(host(u))}
function markPartner(tile){
 const s=document.createElement('span');s.className='ecw-partner';s.textContent='★ Partner des EC\u00a0Wegscheid';
 tile.classList.add('ist-partner');tile.append(s);
}
// Einmalig anlegen, zusammen ab einer neuen Reihe. Danach frei verschiebbar, änderbar und löschbar.
function addDealers(d){
 const cells=d.links.map(x=>x.cell).filter(Number.isInteger);
 if(!cells.length)d.links.forEach((x,i)=>{x.cell=i;cells.push(i)});
 if(d.links.length<100&&!d.links.some(x=>x.u===GERAETELISTE.u||/sportger(ä|ae)te/i.test(x.t))){
  let frei=0;while(cells.includes(frei))frei++;
  d.links.push({...GERAETELISTE,cell:frei});cells.push(frei);
 }
 let cell=Math.ceil((Math.max(-1,...cells)+1)/4)*4;
 for(const x of DEALERS){
  const old=d.links.find(y=>host(y.u)===host(x.u));
  if(old){if(x.partner)old.partner=true;}
  else if(d.links.length<100)d.links.push({...x,cell:cell++});
 }
}
function normalize(d,j){
 const item=x=>{const y={t:x.t.slice(0,250),u:String(x.u||'').slice(0,2048)};if(Number.isInteger(x.cell)&&x.cell>=0&&x.cell<200)y.cell=x.cell;return y;};
 d.utilityItems=Array.isArray(j.utilityItems)?j.utilityItems.filter(x=>x&&typeof x.t==='string').slice(0,100).map(x=>{const y=item(x);
  // V3.1.188: Ordner in Nützliches (Eintrag mit eigenen Unterpunkten, z. B. Stock TV)
  if(Array.isArray(x.sub)){y.sub=x.sub.filter(s=>s&&typeof s.t==='string').slice(0,48).map(item);if(Number.isInteger(x.subRows)&&x.subRows>=1&&x.subRows<=8)y.subRows=x.subRows;}
  return y;}):[];
 if(j.utilityMenuInitialized!==true){
  const indices=[];
  d.buttons.forEach((b,i)=>{const name=norm(b.t);if((name==='links'||name==='nutzliches')&&!/#ecw-(?:nuetzliches-links|utility-links)$/.test(b.u))indices.push(i)});
  for(const i of indices){const b=d.buttons[i],items=Array.isArray(b.sub)&&b.sub.length?b.sub:(b.u&&!String(b.u).endsWith('#links')?[{t:b.t,u:b.u}]:[]),target=norm(b.t)==='links'?d.links:d.utilityItems;
   for(const item of items)if(!target.some(x=>x.t===item.t&&x.u===item.u))target.push({t:item.t,u:item.u||''});
  }
  const at=indices.length?indices[0]:d.buttons.length;
  d.buttons=d.buttons.filter((b,i)=>!indices.includes(i));
  if(!d.buttons.some(b=>b.u==='#ecw-nuetzliches-links'))d.buttons.splice(Math.min(at,d.buttons.length),0,{t:'Nützliches und Links',u:'#ecw-nuetzliches-links'});
 }
 const useful=d.buttons.find(b=>String(b.u).endsWith('#ecw-nuetzliches-links'));
 if(useful)useful.t='Nützliches';
 const links=d.buttons.find(b=>String(b.u).endsWith('#ecw-utility-links'));
 if(!links)d.buttons.splice(1,0,{t:'Links',u:'#ecw-utility-links'});
 const w=j.wlan&&typeof j.wlan==='object'?j.wlan:{};
 d.wlan={ssid:String(w.ssid||'').slice(0,32),pass:String(w.pass||'').slice(0,63)};
 if(j.wlanItemAdded!==true&&!d.utilityItems.some(x=>x.u==='#ecw-wlan'))d.utilityItems.unshift({t:'W-Lan Passwort',u:'#ecw-wlan'});
 d.wlanItemAdded=true;
 // V3.1.188: die Stock-TV-Buttons einmalig in einen Ordner „Stock TV“ legen
 if(j.stockTvFolderVersion!==1){
  const lanes=d.utilityItems.filter(x=>!Array.isArray(x.sub)&&stockTvLane(x.t));
  if(lanes.length&&!d.utilityItems.some(x=>Array.isArray(x.sub)&&/^stock[\s-]*tv$/i.test(x.t.trim()))){
   const first=lanes[0],folder={t:'Stock TV',u:'',sub:lanes.sort((a,b)=>stockTvLane(a.t)-stockTvLane(b.t)).map(x=>({t:x.t,u:x.u}))};
   if(Number.isInteger(first.cell))folder.cell=first.cell;
   d.utilityItems.splice(d.utilityItems.indexOf(first),0,folder);
   d.utilityItems=d.utilityItems.filter(x=>!lanes.includes(x));
  }
 }
 d.stockTvFolderVersion=1;
 if(!d.utilityItems.some(x=>x.u==='#ecw-info-halle'||norm(x.t)==='info halle'))d.utilityItems.push({t:'INFO Halle',u:'#ecw-info-halle'});
 // V3.1.211: Werbung auf den StockTV-Fernsehern (einmalig in Nützliches anlegen, danach frei verschiebbar/löschbar)
 if(j.werbungItemAdded!==true&&!d.utilityItems.some(x=>x.u==='#ecw-werbung'))d.utilityItems.push({t:'Werbung',u:'#ecw-werbung'});
 d.werbungItemAdded=true;
 // V3.1.239: Begrüßungstext für den Bildschirm des Informationssystems (einmalig anlegen)
 if(j.begruessungItemAdded!==true&&!d.utilityItems.some(x=>x.u==='#ecw-begruessung'))d.utilityItems.push({t:'Begrüßungstext',u:'#ecw-begruessung'});
 d.begruessungItemAdded=true;
 // V3.1.293: Ruhebildschirm ein-/ausschalten (einmalig anlegen, danach frei verschiebbar/löschbar)
 if(j.ruheItemAdded!==true&&!d.utilityItems.some(x=>x.u==='#ecw-ruhebildschirm'))d.utilityItems.push({t:'Ruhebildschirm',u:'#ecw-ruhebildschirm'});
 d.ruheItemAdded=true;
 // V3.1.283: Bedienungsanleitung (einmalig anlegen, danach frei verschiebbar/löschbar)
 if(j.anleitungItemAdded!==true&&!d.utilityItems.some(x=>x.u==='#ecw-anleitung'))d.utilityItems.push({t:'Bedienungsanleitung',u:'#ecw-anleitung'});
 d.anleitungItemAdded=true;
 // V3.1.333: Folge uns – QR-Codes zu Facebook und Instagram (einmalig anlegen, danach frei verschiebbar/löschbar)
 if(j.folgeUnsItemAdded!==true&&!d.utilityItems.some(x=>x.u==='#ecw-folge-uns'))d.utilityItems.push({t:'Folge uns',u:'#ecw-folge-uns'});
 d.folgeUnsItemAdded=true;
 if(j.dealerLinksAdded!==true)addDealers(d);
 d.dealerLinksAdded=true;
 d.utilityMenuInitialized=true;return d;
}
function dialog(){let d=document.getElementById('ecwUtilityDialog');if(!d){d=document.createElement('dialog');d.id='ecwUtilityDialog';d.className='ecw-results-dialog';d.setAttribute('aria-label','Nützliches und Links');d.addEventListener('cancel',()=>document.body.classList.remove('ecw-utility-open'));document.body.append(d)}return d}
function close(){const d=dialog();if(d.close)d.close();else{d.open=false;d.removeAttribute('open')}document.body.classList.remove('ecw-utility-open')}
function home(){close();shOpen=-1;showView('startseite');shRender()}
const utilityColumns=window.matchMedia('(max-width: 620px)');
let activeMenu='useful',page=0,folder=null;
function stockTvLane(title){
 const name=String(title||'').replace(/\n/g,' ').trim();
 const lane=name.match(/^stock[\s-]*tv[\s:–—-]*(?:bahn\s*)?(\d+)$/i)||name.match(/^bahn\s*(\d+)(?:[\s:–—-]+stock[\s-]*tv)?$/i);
 return lane?+lane[1]:0;
}
function stockTvLabel(title){
 const name=String(title||'').trim();
 const lane=name.match(/^stock[\s-]*tv[\s:–—-]*(?:bahn\s*)?(\d+)$/i)
   ||name.match(/^bahn\s*(\d+)(?:[\s:–—-]+stock[\s-]*tv)?$/i);
 return lane?'Stock TV\nBahn '+lane[1]:title;
}
function ecwMenueRaster(){const d=dialog();if(!d.open)return;window.ecwRaster?.nuetzliches(d);window.ecwRaster?.titel(d.querySelector('h1'));}
function renderPage(){
 const d=dialog();
 if(folder&&(activeMenu!=='useful'||!(SH.utilityItems||[]).includes(folder)||!Array.isArray(folder.sub)))folder=null;
 const items=folder?folder.sub:activeMenu==='links'?SH.links||[]:SH.utilityItems||[];
 d.querySelector('h1').textContent=folder?String(folder.t).replace(/\n/g,' '):activeMenu==='links'?'Links':'Nützliches';
 const fb=d.querySelector('[data-folderback]');if(fb)fb.hidden=!folder;
 const columns=utilityColumns.matches?2:4;
 // V3.1.182: feste Plätze (wie in „Untermenüs – Anordnung“ eingestellt), 12 Plätze je Seite
 if(typeof shEnsureSubCells==='function')shEnsureSubCells(items,12);
 const cellMode=columns===4&&items.every(x=>Number.isInteger(x.cell));
 const sorted=[...items].sort((a,b)=>(a.cell??0)-(b.cell??0));
 // V3.1.285: Links stehen immer alle auf einer Seite, die Kacheln werden dafür kleiner
 const einSeitig=activeMenu==='links'&&!folder;
 const reihen=einSeitig?Math.max(3,Math.ceil((cellMode?Math.max(-1,...items.map(x=>x.cell))+1:items.length)/columns)):3;
 const pageSize=cellMode?reihen*4:columns*reihen;
 const rowsSetting=folder?(+folder.subRows||3):+(activeMenu==='links'?SH.linksRows:SH.utilityRows)||3;
 const lastCell=cellMode?Math.max(-1,...items.map(x=>x.cell)):items.length-1;
 const pageCount=Math.max(1,Math.ceil((lastCell+1)/pageSize),cellMode&&!einSeitig?Math.ceil(rowsSetting/3):1);
 page=Math.min(page,pageCount-1);
 const holder=d.querySelector('.utility-hex-grid');
 holder.style.setProperty('--utility-columns',columns);
 holder.style.setProperty('--utility-rows',cellMode?(reihen>3?reihen+.4:3):3);
 holder.classList.toggle('scrollbar',!cellMode&&reihen>3);   // Handy: Kacheln bleiben groß, dafür scrollen
 holder.replaceChildren();
 holder.reihenAnzahl=cellMode?reihen:0;
 const visible=cellMode?sorted.filter(x=>Math.floor(x.cell/pageSize)===page):sorted.slice(page*pageSize,(page+1)*pageSize);
 visible.forEach((item,i)=>{
  const [row,column]=cellMode?shSubCellPos(item.cell%pageSize):shStaggeredPosition(i,visible.length,columns);
  const isFolder=!folder&&Array.isArray(item.sub);
  const b=(isFolder||item.u==='#ecw-info-halle'||item.u==='#ecw-werbung'||item.u==='#ecw-begruessung'||item.u==='#ecw-ruhebildschirm'||item.u==='#ecw-anleitung'||item.u==='#ecw-folge-uns')?shMakeBtn({t:item.t,u:''},-1):shMakeBtn(item,-1);
  if(activeMenu==='useful')b.textContent=stockTvLabel(window.ecwTileLabel?.(item.t,'useful')??item.t);
  if(activeMenu==='links'&&item.partner)markPartner(b);
  b.classList.add('utility-hex-tile');
  b.style.gridArea=row+' / '+column+' / span 1 / span 2';b.dataset.reihe=row;b.dataset.spalte=column;
  if(isFolder){b.classList.remove('nolink');b.classList.add('hassub');b.href='#';b.onclick=e=>{e.preventDefault();folder=item;page=0;renderPage()};}
  else if(item.u==='#ecw-info-halle'){b.classList.remove('nolink');b.href='#';b.onclick=e=>{e.preventDefault();e.stopImmediatePropagation();hallInfo();};}
  else if(item.u==='#ecw-begruessung'){b.classList.remove('nolink');b.href='#';b.onclick=e=>{e.preventDefault();e.stopImmediatePropagation();begruessung();};}
  else if(item.u==='#ecw-ruhebildschirm'){b.classList.remove('nolink');b.href='#';b.onclick=e=>{e.preventDefault();e.stopImmediatePropagation();ruhebildschirm();};}
  else if(item.u==='#ecw-anleitung'){b.classList.remove('nolink');b.href='#';b.onclick=e=>{e.preventDefault();e.stopImmediatePropagation();anleitung();};}
  else if(item.u==='#ecw-folge-uns'){b.classList.remove('nolink');b.href='#';b.onclick=e=>{e.preventDefault();e.stopImmediatePropagation();folgeUns();};}
  else if(item.u==='#ecw-werbung'){b.classList.remove('nolink');b.href='#';b.onclick=e=>{e.preventDefault();e.stopImmediatePropagation();werbung();};}
  else b.addEventListener('click',()=>{if(!b.classList.contains('nolink')&&!b.classList.contains('app-disabled')){
    // V3.1.223: merken, woher die Seite geöffnet wurde → „Eine Ebene zurück“ führt wieder hierher
    window.__ecwAusNuetzliches={menu:activeMenu,folderIdx:folder?(SH.utilityItems||[]).indexOf(folder):-1};
    close();try{ecwZurueckUpdate();}catch(_){}}});
  holder.append(b);
 });
 d.querySelector('.utility-empty').hidden=items.length!==0;
 const paging=d.querySelector('.utility-paging');
 paging.hidden=pageCount===1;
 paging.querySelector('[data-prev]').disabled=page===0;
 paging.querySelector('[data-next]').disabled=page===pageCount-1;
 paging.querySelector('output').textContent=(page+1)+' / '+pageCount;
 ecwMenueRaster();
}
utilityColumns.addEventListener('change',()=>{
 if(document.getElementById('ecwUtilityDialog')?.open){page=0;renderPage()}
});
function hallInfo(){let d=document.getElementById('ecwHallInfoDialog');if(!d){d=document.createElement('dialog');d.id='ecwHallInfoDialog';d.setAttribute('aria-label','INFO Halle');d.style.cssText='width:96vw;height:94dvh;max-width:none;max-height:none;padding:8px;background:#151515;color:white;border:2px solid #a51d29;border-radius:12px';document.body.append(d);}d.innerHTML='<div style="height:100%;display:flex;flex-direction:column;gap:6px"><iframe title="INFO Halle" src="ecw-aktivitaet-halle.html?info=1&amp;v='+encodeURIComponent(window.ECW_APP_VERSION||'')+'" style="flex:1;min-height:0;width:100%;border:0"></iframe></div><div class="ecw-zb-stapel"><button type="button" class="ecw-zb" onclick="this.closest(\'dialog\').close()">Eine Ebene zurück</button><button type="button" class="ecw-zb" onclick="this.closest(\'dialog\').close();ecwUtility.home()">Zurück zum Startmenü</button></div>';if(!d.open)d.showModal();}
// V3.1.211: Werbung auf StockTV – Steuerseite im Vollbild-Dialog, Zurück-Knöpfe rechts unten
// V3.1.239: Begrüßungstext – Eingabe im Vollbild-Dialog
function begruessung(){let d=document.getElementById('ecwBegruessungDialog');if(!d){d=document.createElement('dialog');d.id='ecwBegruessungDialog';d.setAttribute('aria-label','Begrüßungstext');d.style.cssText='width:100vw;height:100dvh;max-width:none;max-height:none;margin:0;padding:0;background:#151515;color:white;border:0';document.body.append(d);}d.innerHTML='<iframe title="Begrüßungstext" src="begruessung-eingabe.html?v='+encodeURIComponent(typeof APP_RELEASE!=='undefined'?APP_RELEASE:'')+'" style="width:100%;height:100%;border:0;display:block"></iframe><div class="ecw-zb-stapel"><button type="button" class="ecw-zb" onclick="this.closest(\'dialog\').close()">Eine Ebene zurück</button><button type="button" class="ecw-zb" onclick="this.closest(\'dialog\').close();ecwUtility.home()">Zurück zum Startmenü</button></div>';if(!d.open)d.showModal();}
// V3.1.293: Ruhebildschirm – Einstellungen im Vollbild-Dialog (auch am Informationssystem)
function ruhebildschirm(){let d=document.getElementById('ecwRuheDialog');if(!d){d=document.createElement('dialog');d.id='ecwRuheDialog';d.setAttribute('aria-label','Ruhebildschirm');d.style.cssText='width:100vw;height:100dvh;max-width:none;max-height:none;margin:0;padding:0;background:#151515 url(assets/hintergrund-carbon-rot.jpg) center/cover;color:white;border:0';document.body.append(d);}
 d.innerHTML='<div style="max-width:980px;margin:0 auto;padding:28px 24px 120px;box-sizing:border-box;font-size:20px"><h2 style="font-size:34px;margin:0 0 12px;text-shadow:0 2px 4px #000a">Ruhebildschirm</h2><div id="ecwRuheEinst" class="ecw-ruhe-einst"></div></div><div class="ecw-zb-stapel"><button type="button" class="ecw-zb" onclick="this.closest(\'dialog\').close()">Eine Ebene zurück</button><button type="button" class="ecw-zb" onclick="this.closest(\'dialog\').close();ecwUtility.home()">Zurück zum Startmenü</button></div>';
 if(window.ECWRuhebildschirm)ECWRuhebildschirm.admin(d.querySelector('#ecwRuheEinst'));else d.querySelector('#ecwRuheEinst').textContent='Ruhebildschirm ist nicht geladen.';
 if(!d.open)d.showModal();}
// V3.1.283: Bedienungsanleitung im Vollbild-Dialog
function anleitung(){let d=document.getElementById('ecwAnleitungDialog');if(!d){d=document.createElement('dialog');d.id='ecwAnleitungDialog';d.setAttribute('aria-label','Bedienungsanleitung');d.style.cssText='width:100vw;height:100dvh;max-width:none;max-height:none;margin:0;padding:0;background:#151515;color:white;border:0';document.body.append(d);}d.innerHTML='<iframe title="Bedienungsanleitung" src="anleitung.html?eingebettet=1&amp;v='+encodeURIComponent(typeof APP_RELEASE!=='undefined'?APP_RELEASE:'')+'" style="width:100%;height:100%;border:0;display:block"></iframe><div class="ecw-zb-stapel"><button type="button" class="ecw-zb" onclick="this.closest(\'dialog\').close()">Eine Ebene zurück</button><button type="button" class="ecw-zb" onclick="this.closest(\'dialog\').close();ecwUtility.home()">Zurück zum Startmenü</button></div>';if(!d.open)d.showModal();}
// V3.1.333: „Folge uns“ – Bild mit den QR-Codes im Vollbild. Am Handy zusätzlich Knöpfe, weil man den eigenen Bildschirm nicht scannen kann.
function folgeUns(){let d=document.getElementById('ecwFolgeUnsDialog');if(!d){d=document.createElement('dialog');d.id='ecwFolgeUnsDialog';d.setAttribute('aria-label','Folge uns auf Facebook und Instagram');document.body.append(d);
  const st=document.createElement('style');st.textContent='#ecwFolgeUnsDialog{width:100vw;height:100dvh;max-width:none;max-height:none;margin:0;padding:0;border:0;color:#fff;background:#151515 url(assets/hintergrund-carbon-rot.jpg) center/cover;overflow:auto}#ecwFolgeUnsDialog picture{display:block;width:100%;height:100%}#ecwFolgeUnsDialog img{display:block;width:100%;height:100%;object-fit:contain}#ecwFolgeUnsDialog .fu-knoepfe{display:none}@media(max-width:760px),(max-height:500px){#ecwFolgeUnsDialog picture,#ecwFolgeUnsDialog img{height:auto}#ecwFolgeUnsDialog .fu-knoepfe{display:flex;flex-wrap:wrap;gap:10px;padding:12px 12px 150px}#ecwFolgeUnsDialog .fu-knoepfe a{flex:1 1 140px;padding:15px 6px;border-radius:12px;border:1px solid #ffffff80;background:#141416;color:#fff;font-weight:700;font-size:18px;text-align:center;text-decoration:none}}';document.head.append(st);}
 d.innerHTML='<picture><source media="(orientation:portrait)" srcset="assets/folge-uns-hoch.webp?v=2"><img src="assets/folge-uns-quer.webp?v=2" alt="Facebook, Instagram und Homepage: QR-Codes zum Scannen mit dem Handy"></picture><div class="fu-knoepfe">'+(window.ecwFolgeUns?.kanaele||[]).map(k=>'<a href="'+esc(k.url)+'" target="_blank" rel="noopener">'+esc(k.name)+' öffnen</a>').join('')+'</div><div class="ecw-zb-stapel"><button type="button" class="ecw-zb" onclick="this.closest(\'dialog\').close()">Eine Ebene zurück</button><button type="button" class="ecw-zb" onclick="this.closest(\'dialog\').close();ecwUtility.home()">Zurück zum Startmenü</button></div>';if(!d.open)d.showModal();}
function werbung(){let d=document.getElementById('ecwWerbungDialog');if(!d){d=document.createElement('dialog');d.id='ecwWerbungDialog';d.setAttribute('aria-label','Werbung auf StockTV');d.style.cssText='width:100vw;height:100dvh;max-width:none;max-height:none;margin:0;padding:0;background:#151515;color:white;border:0';document.body.append(d);}d.innerHTML='<iframe title="Werbung auf StockTV" src="ecw-werbung.html?v='+encodeURIComponent(typeof APP_RELEASE!=='undefined'?APP_RELEASE:'')+'" style="width:100%;height:100%;border:0;display:block"></iframe><div class="ecw-zb-stapel"><button type="button" class="ecw-zb" onclick="this.closest(\'dialog\').close()">Eine Ebene zurück</button><button type="button" class="ecw-zb" onclick="this.closest(\'dialog\').close();ecwUtility.home()">Zurück zum Startmenü</button></div>';if(!d.open)d.showModal();}
function changePage(step){page=Math.max(0,page+step);renderPage()}
function folderBack(){folder=null;page=0;renderPage()}
function open(menu='useful'){
 if(menu==='links'&&!canViewApp('lk'))return;
 activeMenu=menu;page=0;folder=null;
 const title=menu==='links'?'Links':'Nützliches';
 const d=dialog();
 d.setAttribute('aria-label',title);
 d.style.backgroundImage='url('+JSON.stringify(SH.bg||'assets/startseite-standard.jpg')+')';
 d.innerHTML='<div class="utility-hex-shell"><h1 class="ecw-diagonal-title">'+title+'</h1><div class="utility-hex-grid"></div><p class="utility-empty" hidden>Noch keine Einträge vorhanden.</p><nav class="utility-hex-nav" aria-label="Menünavigation"><div class="utility-paging" hidden><button type="button" data-prev onclick="ecwUtility.changePage(-1)" aria-label="Vorige Seite">‹</button><output aria-live="polite"></output><button type="button" data-next onclick="ecwUtility.changePage(1)" aria-label="Nächste Seite">›</button></div><div class="ecw-zb-stapel"><button type="button" class="ecw-zb" data-folderback hidden onclick="ecwUtility.folderBack()">Eine Ebene zurück</button><button type="button" class="ecw-zb" onclick="ecwUtility.home()">Zurück zum Startmenü</button></div></nav></div>';
 renderPage();
 if(!d.open){if(d.showModal)d.showModal();else{d.open=true;d.setAttribute('open','')}}
 document.body.classList.add('ecw-utility-open');
 ecwMenueRaster();
}
function allowed(){return hasAppPermission('sh')&&(typeof isWhiteboardUser!=='function'||!isWhiteboardUser())}
function adminHtml(){return '<div class="card" id="utilityItemsAdmin"><h3>Nützliches verwalten</h3><p class="small">Hier die Einträge für die Kachel „Nützliches“ ergänzen oder verschieben. Anschließend „Startseite speichern“ drücken.</p>'+(SH.utilityItems||[]).map((x,i)=>'<div class="sh-row"><div class="in"><label>Bezeichnung<input value="'+esc(x.t)+'" oninput="ecwUtility.set('+i+',\'t\',this.value)"></label><label>Adresse oder interner Link<input value="'+esc(x.u)+'" oninput="ecwUtility.set('+i+',\'u\',this.value)"></label></div><div class="acts"><button type="button" onclick="ecwUtility.move('+i+',-1)">↑</button><button type="button" onclick="ecwUtility.move('+i+',1)">↓</button><button type="button" class="danger" onclick="ecwUtility.remove('+i+')">Löschen</button></div></div>'+(Array.isArray(x.sub)?subAdminHtml(x,i):'')).join('')+'<div class="sh-row"><div class="in"><label>W-Lan Netzwerkname (SSID, für den QR-Code)<input value="'+esc(SH.wlan?.ssid)+'" maxlength="32" oninput="ecwUtility.setWlan(\'ssid\',this.value)"></label><label>W-Lan Passwort<input value="'+esc(SH.wlan?.pass)+'" maxlength="63" autocomplete="off" oninput="ecwUtility.setWlan(\'pass\',this.value)"></label></div><div class="acts"><button type="button" onclick="ecwUtility.wlan()">👁 W-Lan anzeigen</button></div></div><p class="small">Button „W-Lan Passwort“ = Eintrag mit Adresse <b>#ecw-wlan</b>.</p>'
  +'<div class="row"><button type="button" onclick="ecwUtility.add()">+ Nützliches hinzufügen</button><button type="button" onclick="ecwUtility.open()">👁 Vorschau</button></div></div>'}
// V3.1.188: Unterpunkte eines Ordners (z. B. Stock TV) eingerückt bearbeiten
function subAdminHtml(x,i){return '<div style="margin:0 0 10px 28px;padding-left:10px;border-left:3px solid #a51d29"><p class="small" style="margin:4px 0">Ordner „'+esc(String(x.t).replace(/\n/g,' '))+'“ – Unterpunkte (Anordnung unter „Untermenüs“):</p>'+x.sub.map((s,j)=>'<div class="sh-row"><div class="in"><label>Bezeichnung<input value="'+esc(s.t)+'" oninput="ecwUtility.setSub('+i+','+j+',\'t\',this.value)"></label><label>Adresse oder interner Link<input value="'+esc(s.u)+'" oninput="ecwUtility.setSub('+i+','+j+',\'u\',this.value)"></label></div><div class="acts"><button type="button" onclick="ecwUtility.moveSub('+i+','+j+',-1)">↑</button><button type="button" onclick="ecwUtility.moveSub('+i+','+j+',1)">↓</button><button type="button" class="danger" onclick="ecwUtility.removeSub('+i+','+j+')">Löschen</button></div></div>').join('')+'<button type="button" onclick="ecwUtility.addSub('+i+')">+ Eintrag im Ordner</button></div>'}
function refresh(){shSave();shRender();renderStartseiteAdmin()}
// W-Lan Passwort: Zahlenkombination groß + QR-Code zum Verbinden (Format WIFI:T:WPA;S:…;P:…;;)
const wifiEsc=v=>String(v).replace(/([\\;,:"])/g,'\\$1');
function wlan(){
 const w=SH.wlan||{},pass=String(w.pass||''),ssid=String(w.ssid||'');
 let d=document.getElementById('ecwWlanDialog');
 if(!d){d=document.createElement('dialog');d.id='ecwWlanDialog';d.className='ecw-wlan-dialog';d.addEventListener('click',e=>{if(e.target===d)d.close()});document.body.append(d)}
 if(!pass){d.innerHTML='<h2>W-Lan</h2><p>Es ist noch kein W-Lan Passwort hinterlegt.<br>Eintragen unter Startseite → Nützliches verwalten.</p><button type="button" onclick="this.closest(\'dialog\').close()">Schließen</button>';}
 else{
  const groups=/^\d+$/.test(pass)?pass.replace(/(\d{4})(?=\d)/g,'$1 '):pass;
  let qrSvg='';
  if(ssid&&typeof qrcode==='function'){try{const q=qrcode(0,'M');q.addData('WIFI:T:WPA;S:'+wifiEsc(ssid)+';P:'+wifiEsc(pass)+';;','Byte');q.make();qrSvg=q.createSvgTag({cellSize:8,margin:2,scalable:true})}catch(e){qrSvg=''}}
  d.innerHTML='<h2>W-Lan</h2>'+(ssid?'<p class="wlan-ssid">Netzwerk: <b>'+esc(ssid)+'</b></p>':'')
   +'<div class="wlan-pass" aria-label="W-Lan Passwort">'+esc(groups)+'</div>'
   +(qrSvg?'<div class="wlan-qr">'+qrSvg+'</div><p class="wlan-hint">Mit der Handy-Kamera scannen, um sich direkt zu verbinden.</p>':(ssid?'':'<p class="wlan-hint">Für den QR-Code bitte den Netzwerknamen hinterlegen.</p>'))
   +'<button type="button" onclick="this.closest(\'dialog\').close()">Schließen</button>';
 }
 if(!d.open)d.showModal?d.showModal():d.setAttribute('open','');
}
(function(){if(document.getElementById('ecwWlanStyle'))return;const st=document.createElement('style');st.id='ecwWlanStyle';
 st.textContent='.ecw-wlan-dialog{border:2px solid #a51d29;border-radius:16px;background:#141416;color:#fff;padding:22px 26px;text-align:center;max-width:min(92vw,520px);font-family:inherit}.ecw-wlan-dialog::backdrop{background:rgba(0,0,0,.7)}.ecw-wlan-dialog h2{margin:0 0 8px;font-size:28px}.ecw-wlan-dialog .wlan-ssid{margin:0 0 10px;opacity:.85}.ecw-wlan-dialog .wlan-pass{font-size:clamp(30px,8vw,52px);font-weight:800;letter-spacing:.08em;font-variant-numeric:tabular-nums;background:#fff;color:#111;border-radius:10px;padding:8px 14px;margin:6px 0 14px;word-break:break-all}.ecw-wlan-dialog .wlan-qr{background:#fff;border-radius:10px;padding:10px;width:min(70vw,300px);margin:0 auto}.ecw-wlan-dialog .wlan-qr svg{display:block;width:100%;height:auto}.ecw-wlan-dialog .wlan-hint{font-size:13px;opacity:.8}.ecw-wlan-dialog button{margin-top:10px;padding:8px 22px;border-radius:8px;border:0;background:#a51d29;color:#fff;font-weight:700;font-size:16px;cursor:pointer}';
 document.head.append(st)})();
const subOf=i=>Array.isArray(SH.utilityItems?.[i]?.sub)?SH.utilityItems[i].sub:null;
window.ecwUtility={normalize,blocksEmbedding,markPartner,open,close,home,changePage,folderBack,adminHtml,wlan,werbung,
 openFolder(i){const f=(SH.utilityItems||[])[i];if(f&&Array.isArray(f.sub)){folder=f;page=0;renderPage();}},
 setSub(i,j,k,v){const s=subOf(i);if(!allowed()||!s||!s[j]||!['t','u'].includes(k))return;s[j][k]=String(v).slice(0,k==='t'?250:2048);shSave()},
 addSub(i){const s=subOf(i);if(!allowed()||!s)return;s.push({t:'Neuer Eintrag',u:''});refresh()},
 moveSub(i,j,delta){const s=subOf(i),k=j+delta;if(!allowed()||!s||![-1,1].includes(delta)||k<0||k>=s.length)return;[s[j],s[k]]=[s[k],s[j]];refresh()},
 removeSub(i,j){const s=subOf(i);if(!allowed()||!s||!s[j]||!confirm('Eintrag „'+s[j].t+'“ löschen?'))return;s.splice(j,1);refresh()},refreshOpen(){if(document.getElementById('ecwUtilityDialog')?.open)renderPage()},setWlan(k,v){if(!allowed()||!['ssid','pass'].includes(k))return;SH.wlan=SH.wlan||{ssid:'',pass:''};SH.wlan[k]=String(v).slice(0,k==='ssid'?32:63);shSave()},set(i,k,v){if(!allowed()||!['t','u'].includes(k)||!SH.utilityItems[i])return;SH.utilityItems[i][k]=String(v).slice(0,k==='t'?250:2048);shSave()},add(){if(!allowed())return;(SH.utilityItems=SH.utilityItems||[]).push({t:'Neuer Eintrag',u:''});refresh()},move(i,delta){if(!allowed()||![-1,1].includes(delta))return;const a=SH.utilityItems,j=i+delta;if(i<0||j<0||j>=a.length)return;[a[i],a[j]]=[a[j],a[i]];refresh()},remove(i){if(!allowed()||!SH.utilityItems[i]||!confirm('Eintrag „'+SH.utilityItems[i].t+'“ löschen?'))return;SH.utilityItems.splice(i,1);refresh()}};
})();
