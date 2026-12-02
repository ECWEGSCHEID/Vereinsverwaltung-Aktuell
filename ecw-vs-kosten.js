/* EC Wegscheid – Reiter „Projektkosten“ und „Abrechnung EC Wegscheid“
   in Versammlungen und Arbeitseinsätze.
   Speicherung: localStorage-Schlüssel ecw_projektkosten_v1 und ecw_abrechnung_v1.
   Beide Schlüssel werden von der bestehenden Firebase-Speicherung des Moduls
   (ecw-vs-datensicherung.js / ecw-vs-firebase-mobile-auto.js) mitgesichert und abgeglichen.
   Dieses Repository enthält keine Daten – Startdaten werden über „Sicherung einlesen“ geladen. */
(function(){'use strict';
const PK_KEY='ecw_projektkosten_v1',AB_KEY='ecw_abrechnung_v1',UI_KEY='ecwui_kosten_v1';
const el=id=>document.getElementById(id);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const uid=()=>Math.random().toString(36).slice(2,9);
const eur=new Intl.NumberFormat('de-AT',{style:'currency',currency:'EUR'});
const dec=new Intl.NumberFormat('de-DE',{minimumFractionDigits:2,maximumFractionDigits:2});
const qty=new Intl.NumberFormat('de-DE',{maximumFractionDigits:3});
const today=()=>{const d=new Date();return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0')};
const fmtDate=s=>s?String(s).split('-').reverse().join('.'):'';
function parseNum(v){let s=String(v??'').trim().replace(/[€\s]/g,'');if(!s)return null;
 if(s.includes(','))s=s.replace(/\./g,'').replace(',','.');else if(/^\d{1,3}(\.\d{3})+$/.test(s))s=s.replace(/\./g,'');
 const n=Number(s);return Number.isFinite(n)?n:null}
const readLS=k=>{try{return JSON.parse(localStorage.getItem(k)||'null')}catch(e){return null}};
const writeLS=(k,v)=>{try{localStorage.setItem(k,JSON.stringify(v));return true}catch(e){toast('Speichern im Browser fehlgeschlagen: '+e.message);return false}};
let ui=Object.assign({closed:{},besch:{},abOpen:null,abQ:'',abStatus:'',abBereich:''},readLS(UI_KEY)||{});
const saveUi=()=>{try{localStorage.setItem(UI_KEY,JSON.stringify(ui))}catch(e){}};
/* Meldet der Firebase-Speicherung eine Änderung (sie hört auf input/change/click im Dokument). */
const notify=root=>root.dispatchEvent(new Event('change',{bubbles:true}));

/* ---------- Dialog, Hinweis, Dateien ---------- */
const modal=document.createElement('div');modal.className='kx-modal';modal.innerHTML='<div class="mbox"><div class="mhead"></div><div class="mbody"></div><div class="mfoot"></div></div>';
const toastBox=document.createElement('div');toastBox.className='kx-toast';toastBox.innerHTML='<span></span><button type="button" class="btn small">Rückgängig</button>';
document.body.append(modal,toastBox);
function dialog({title,text='',input=null,ok='OK',danger=false}){
 return new Promise(res=>{
  modal.querySelector('.mhead').textContent=title;
  modal.querySelector('.mbody').innerHTML=(text?`<p>${esc(text)}</p>`:'')+(input!=null?`<input class="kx-in" value="${esc(input)}">`:'');
  modal.querySelector('.mfoot').innerHTML=`<button type="button" class="btn" data-m="no">Abbrechen</button><button type="button" class="btn ${danger?'':'red'}" data-m="ok" ${danger?'style="background:#7a1a1a"':''}>${esc(ok)}</button>`;
  modal.classList.add('open');const inp=modal.querySelector('.kx-in');(inp||modal.querySelector('[data-m=ok]')).focus();if(inp)inp.select();
  const close=v=>{modal.classList.remove('open');modal.onclick=null;modal.onkeydown=null;res(v)};
  modal.onclick=e=>{const m=e.target.dataset&&e.target.dataset.m;if(m==='ok')close(inp?inp.value:true);if(m==='no')close(null)};
  modal.onkeydown=e=>{if(e.key==='Escape')close(null);if(e.key==='Enter'&&inp)close(inp.value)};
 })}
let undoFn=null,toastT=null;
function toast(t,undo){toastBox.firstChild.textContent=t;undoFn=undo||null;toastBox.lastChild.style.display=undo?'':'none';toastBox.classList.add('show');clearTimeout(toastT);toastT=setTimeout(()=>toastBox.classList.remove('show'),6000)}
toastBox.lastChild.onclick=()=>{if(undoFn){undoFn();undoFn=null}toastBox.classList.remove('show')};
function download(name,text,type){const blob=new Blob([text],{type}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=name;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),60000)}
function pickFile(){return new Promise(res=>{const i=document.createElement('input');i.type='file';i.accept='.json,application/json';i.onchange=async()=>{const f=i.files[0];res(f?await f.text():null)};i.click()})}
const csvQ=v=>{const s=String(v??'');return /[;"\n]/.test(s)?'"'+s.replace(/"/g,'""')+'"':s};
const csvN=v=>v==null?'':dec.format(v);
const stamp=()=>new Date().toISOString().slice(0,10);
/* Sicherung einlesen: nimmt Projektkosten- und/oder Abrechnungsdaten aus einer JSON-Datei */
async function importFile(){
 const text=await pickFile();if(!text)return;
 let d;try{d=JSON.parse(text)}catch(e){toast('Die Datei ist keine gültige Sicherung.');return}
 const pk=d.projektkosten||(Array.isArray(d.projekte)?d:null),ab=d.abrechnung||(Array.isArray(d.eintraege)?d:null);
 if(!pk&&!ab){toast('In der Datei wurden keine Projektkosten oder Abrechnungsdaten gefunden.');return}
 const parts=[pk&&`Projektkosten (${pk.projekte.length} Projekte)`,ab&&`Abrechnung (${(ab.eintraege||[]).length} Ausgaben)`].filter(Boolean).join(' und ');
 const ok=await dialog({title:'Sicherung einlesen',text:`Gefunden: ${parts}. Der aktuelle Stand dieser Bereiche wird ersetzt. Fortfahren?`,ok:'Einlesen'});if(!ok)return;
 const prevPk=PK.get(),prevAb=AB.get();
 if(pk)PK.set(pk);if(ab)AB.set(ab);
 toast(parts+' eingelesen.',()=>{PK.set(prevPk);AB.set(prevAb)});
}

/* ======================= PROJEKTKOSTEN ======================= */
const PK=(function(){
const STATUS=[['idee','Idee'],['angebot','Angebot liegt vor'],['bestellt','Bestellt'],['bezahlt','Bezahlt']];
const DEFAULT=['Heizung','Heizung Zubehör','Abtrennung Halle','Wandverkleidung','Kästen Galerie'];
let state,root;
function migrate(d){
 if(!d||!Array.isArray(d.projekte))d={stand:0,projekte:DEFAULT.map(n=>({id:uid(),name:n,positionen:[]}))};
 for(const pr of d.projekte){pr.positionen=pr.positionen||[];if(pr.beschluss===undefined)pr.beschluss=null;
  for(const p of pr.positionen){
   if(!Array.isArray(p.lieferanten))p.lieferanten=[{id:uid(),name:p.lief||'',preis:p.preis??null}];
   delete p.lief;delete p.preis;delete p.beschluss;if(p.notiz==null)p.notiz='';
   if(p.status==='beschlossen')p.status='angebot';
   if(!p.lieferanten.length)p.lieferanten.push({id:uid(),name:'',preis:null});}}
 return d;
}
state=migrate(readLS(PK_KEY));
const save=()=>{state.stand=Date.now();writeLS(PK_KEY,state)};
const best=p=>{let b=null;for(const l of p.lieferanten)if(l.preis!=null&&(b==null||l.preis<b.preis))b=l;return b};
const menge=p=>p.menge??1;
const posSum=p=>{const b=best(p);return b?menge(p)*b.preis:0};
const projSum=pr=>pr.positionen.reduce((a,p)=>a+posSum(p),0);
const projBesch=pr=>pr.beschluss&&pr.beschluss.betrag!=null?pr.beschluss.betrag:0;
const projPaid=pr=>pr.positionen.filter(p=>p.status==='bezahlt').reduce((a,p)=>a+posSum(p),0);
const projMissing=pr=>pr.positionen.filter(p=>!best(p)).length;
const hasBesch=pr=>!!(pr.beschluss&&pr.beschluss.betrag!=null);
const ungeprueft=pr=>hasBesch(pr)&&!pr.beschluss.geprueft;
const findProj=id=>state.projekte.find(p=>p.id===id);
const B=pr=>pr.beschluss||(pr.beschluss={betrag:null,datum:'',durch:'',geprueft:false,pdatum:'',pnotiz:''});

function liefHtml(p,l,i){
 return `<div class="lrow" id="pk-lr-${esc(l.id)}" data-l="${esc(l.id)}"><div class="tag">L${i+1}</div>
  <div class="c-name"><input data-f="name" value="${esc(l.name)}" placeholder="Lieferant ${i+1}" aria-label="Lieferant ${i+1}"></div>
  <div class="c-preis"><input class="num" data-f="preis" inputmode="decimal" value="${l.preis==null?'':esc(dec.format(l.preis))}" placeholder="Einzelpreis €" aria-label="Einzelpreis Lieferant ${i+1}"></div>
  <div class="ls" id="pk-ls-${esc(l.id)}"></div><div class="badge2">günstigster</div>
  <div class="c-del">${p.lieferanten.length>1?'<button type="button" class="btn icon" data-act="del-lief" title="Lieferant entfernen" aria-label="Lieferant entfernen">✕</button>':''}</div></div>`}
function pruefHtml(pr){
 const b=pr.beschluss||{betrag:null,datum:'',durch:'',geprueft:false,pdatum:'',pnotiz:''};
 return `<div class="besch" data-pruef="${esc(pr.id)}"><div class="besch-h" data-act="pruefen"><span>Prüfen · Beschluss &amp; Kostenprüfung für das ganze Projekt</span><span>schließen ▴</span></div>
  <div class="besch-b">
   <div class="full cmp row" style="justify-content:space-between">Aktuelle Projektkosten (günstigste Angebote): <b id="pk-cur-${esc(pr.id)}"></b><button type="button" class="btn small" data-act="take-sum">Als beschlossene Kosten übernehmen</button></div>
   <div><span class="lbl">Beschlossene Kosten €</span><input class="num" data-g="betrag" inputmode="decimal" value="${b.betrag==null?'':esc(dec.format(b.betrag))}"></div>
   <div><span class="lbl">Beschlossen am</span><input type="date" data-g="datum" value="${esc(b.datum||'')}"></div>
   <div><span class="lbl">Beschlossen durch</span><input data-g="durch" value="${esc(b.durch||'')}" placeholder="z. B. Vorstandssitzung"></div>
   <div class="full cmp" id="pk-bc-${esc(pr.id)}"></div>
   <label class="full check${b.geprueft?' done':''}"><input type="checkbox" data-g="geprueft"${b.geprueft?' checked':''}><span>Kosten überprüft – Unterpunkte, Mengen, Angebote und Gesamtbetrag kontrolliert</span></label>
   <div><span class="lbl">Geprüft am</span><input type="date" data-g="pdatum" value="${esc(b.pdatum||'')}"></div>
   <div class="w2"><span class="lbl">Geprüft von / Bemerkung</span><input data-g="pnotiz" value="${esc(b.pnotiz||'')}" placeholder="z. B. Name, Rückfrage beim Lieferanten …"></div>
   ${pr.beschluss?'<div class="full" style="text-align:right"><button type="button" class="btn small" data-act="del-besch">Beschluss entfernen</button></div>':''}
  </div></div>`}
function posHtml(pr,p){
 const opts=STATUS.map(([v,l])=>`<option value="${v}"${p.status===v?' selected':''}>${l}</option>`).join('');
 return `<div class="pos" data-p="${esc(pr.id)}" data-i="${esc(p.id)}">
  <div class="ptop">
   <div class="c-text"><span class="lbl">Unterpunkt</span><input data-f="text" value="${esc(p.text)}" placeholder="Bezeichnung"></div>
   <div class="c-menge"><span class="lbl">Menge</span><input class="num" data-f="menge" inputmode="decimal" value="${p.menge==null?'':esc(qty.format(p.menge))}"></div>
   <div class="c-status"><span class="lbl">Status</span><select data-f="status" class="s-${esc(p.status)}">${opts}</select></div>
   <div class="psumv" id="pk-s-${esc(p.id)}"></div>
   <div class="c-del"><button type="button" class="btn icon" data-act="del-pos" title="Unterpunkt löschen" aria-label="Unterpunkt löschen">✕</button></div>
  </div>
  <div class="liefs">${p.lieferanten.map((l,i)=>liefHtml(p,l,i)).join('')}
   <div class="lfoot"><button type="button" class="btn small" data-act="add-lief">+ ${p.lieferanten.length+1}. Lieferant</button><span>Für die Projektkosten zählt das günstigste Angebot.</span></div></div>
  <div class="pnote"><input data-f="notiz" value="${esc(p.notiz)}" placeholder="Notiz" aria-label="Notiz"></div></div>`}
function render(){
 root=el('pkApp');if(!root)return;
 const L=state.projekte;
 root.innerHTML=`<div class="panel"><div class="kx-head"><div><div class="sub">EC WEGSCHEID</div><h2>💶 Projektkosten</h2><div class="small">Zukünftige Projekte laufend erfassen · Angebote vergleichen · Projekte prüfen</div></div>
  <div class="kx-grand"><small>Summe aller Projekte (günstigste Angebote)</small><b id="pk-grand"></b></div></div>
  <div class="kx-tools"><button type="button" class="btn red" data-act="add-proj">＋ Neues Projekt</button><button type="button" class="btn" data-act="expand">Alle öffnen</button><button type="button" class="btn" data-act="collapse">Alle schließen</button><button type="button" class="btn" data-act="csv">CSV für Excel</button><button type="button" class="btn" data-act="backup">⬇ Sicherung speichern</button><button type="button" class="btn" data-act="import">Sicherung einlesen</button></div></div>
 <div class="kpis"><div class="kpi"><span>Geplante Kosten gesamt</span><b id="pk-kt"></b></div><div class="kpi gold"><span>Davon beschlossen</span><b id="pk-kb"></b></div><div class="kpi ok"><span>Davon bezahlt</span><b id="pk-kp"></b></div><div class="kpi"><span>Noch offen</span><b id="pk-ko"></b></div><div class="kpi warn"><span>Ohne Preis / ungeprüft</span><b id="pk-km"></b></div></div>
 ${L.map((pr,i)=>`<section class="panel proj${ui.closed[pr.id]?' closed':''}" data-p="${esc(pr.id)}">
  <div class="phead" data-act="toggle"><div class="nr">${i+1}</div><div><div class="pname"><span class="chev">▾</span>${esc(pr.name)}</div><div class="pmeta" id="pk-m-${esc(pr.id)}"></div></div><div class="psum" id="pk-ps-${esc(pr.id)}"></div>
   <div class="pact"><button type="button" class="btn pruef-btn${hasBesch(pr)?(pr.beschluss.geprueft?' ok':' open'):''}" data-act="pruefen" id="pk-pb-${esc(pr.id)}" title="Beschluss und Kostenprüfung für das ganze Projekt">${hasBesch(pr)?(pr.beschluss.geprueft?'Geprüft ✓':'Prüfen !'):'Prüfen'}</button><button type="button" class="btn icon" data-act="up" title="Nach oben" aria-label="Nach oben"${i===0?' disabled':''}>↑</button><button type="button" class="btn icon" data-act="down" title="Nach unten" aria-label="Nach unten"${i===L.length-1?' disabled':''}>↓</button><button type="button" class="btn icon" data-act="rename" title="Umbenennen" aria-label="Umbenennen">✎</button><button type="button" class="btn icon" data-act="del-proj" title="Projekt löschen" aria-label="Projekt löschen">✕</button></div></div>
  <div class="bar"><i id="pk-b-${esc(pr.id)}"></i></div>
  <div class="pbody">${ui.besch[pr.id]?pruefHtml(pr):''}${pr.positionen.length?pr.positionen.map(p=>posHtml(pr,p)).join(''):'<div class="empty">Noch keine Unterpunkte – mit „＋ Unterpunkt“ beginnen.</div>'}
   <div class="pfoot"><button type="button" class="btn red" data-act="add-pos">＋ Unterpunkt</button><div class="tot" id="pk-t-${esc(pr.id)}"></div></div></div></section>`).join('')||'<div class="panel empty">Noch keine Projekte angelegt.</div>'}
 <p class="note">Beträge brutto in Euro. Für die Projektkosten zählt je Unterpunkt das günstigste Angebot (Menge × Einzelpreis). Unterpunkte ohne Preis zählen noch nicht zur Summe. „Prüfen“ hält Beschluss und Kostenprüfung für das ganze Projekt fest.</p>`;
 refresh();
}
function refresh(){
 if(!root)return;let tot=0,besch=0,paid=0,miss=0,ung=0;const max=Math.max(1,...state.projekte.map(projSum));
 const set=(id,t)=>{const e=el(id);if(e)e.textContent=t};
 for(const pr of state.projekte){
  const s=projSum(pr),bs=projBesch(pr),pd=projPaid(pr),m=projMissing(pr),n=pr.positionen.length;tot+=s;besch+=bs;paid+=pd;miss+=m;if(ungeprueft(pr))ung++;
  set('pk-ps-'+pr.id,eur.format(s));
  const bInfo=hasBesch(pr)?` · beschlossen ${eur.format(bs)}${pr.beschluss.geprueft?' · geprüft ✓':' · Prüfung offen'}`:'';
  set('pk-m-'+pr.id,`${n} ${n===1?'Unterpunkt':'Unterpunkte'}${m?` · ${m} ohne Preis`:''}${pd?` · bezahlt ${eur.format(pd)}`:''}${bInfo}`);
  const t=el('pk-t-'+pr.id);if(t)t.innerHTML=`Projektkosten <b>${esc(eur.format(s))}</b>`;
  const b=el('pk-b-'+pr.id);if(b)b.style.width=(s/max*100).toFixed(1)+'%';
  const pb=el('pk-pb-'+pr.id);if(pb){pb.textContent=hasBesch(pr)?(pr.beschluss.geprueft?'Geprüft ✓':'Prüfen !'):'Prüfen';pb.classList.toggle('ok',hasBesch(pr)&&pr.beschluss.geprueft);pb.classList.toggle('open',ungeprueft(pr))}
  set('pk-cur-'+pr.id,eur.format(s));
  const bc=el('pk-bc-'+pr.id);
  if(bc){if(!hasBesch(pr))bc.innerHTML=m?`<span class="up">${m} ${m===1?"Unterpunkt":"Unterpunkte"} ohne Preis</span> – vor dem Beschluss Preise ergänzen.`:'Noch kein Betrag beschlossen.';
   else{const d=s-pr.beschluss.betrag;bc.innerHTML=(Math.abs(d)<0.005?'<span class="down">Aktuelle Projektkosten entsprechen dem Beschluss</span>':d>0?`<span class="up">Aktuelle Projektkosten liegen ${esc(eur.format(d))} über dem Beschluss</span>`:`<span class="down">Aktuelle Projektkosten liegen ${esc(eur.format(-d))} unter dem Beschluss</span>`)+(m?` · <span class="up">${m} ${m===1?"Unterpunkt":"Unterpunkte"} ohne Preis</span>`:'')}}
  for(const p of pr.positionen){
   const bl=best(p),e=el('pk-s-'+p.id);
   if(e){e.textContent=bl?eur.format(posSum(p)):'Preis fehlt';e.classList.toggle('missing',!bl)}
   for(const l of p.lieferanten){set('pk-ls-'+l.id,l.preis==null?'':eur.format(menge(p)*l.preis));const r=el('pk-lr-'+l.id);if(r)r.classList.toggle('best',!!bl&&bl===l)}
  }
 }
 set('pk-grand',eur.format(tot));set('pk-kt',eur.format(tot));set('pk-kb',eur.format(besch));set('pk-kp',eur.format(paid));set('pk-ko',eur.format(tot-paid));set('pk-km',`${miss} / ${ung}`);
}
function csv(){
 const maxL=Math.max(1,...state.projekte.flatMap(pr=>pr.positionen.map(p=>p.lieferanten.length)));
 const head=['Nr','Projekt','Unterpunkt','Menge'];for(let i=1;i<=maxL;i++)head.push(`Lieferant ${i}`,`Preis ${i} €`);
 head.push('Günstigster','Summe €','Status','Notiz','Beschlossen €','Beschlossen am','Beschlossen durch','Geprüft','Geprüft am','Geprüft von / Bemerkung');
 const lines=[head.map(csvQ).join(';')];const pad=()=>{const r=[];for(let k=0;k<maxL;k++)r.push('','');return r};
 state.projekte.forEach((pr,i)=>{
  pr.positionen.forEach(p=>{const b=best(p),r=[i+1,pr.name,p.text,p.menge==null?'':qty.format(p.menge)];
   for(let k=0;k<maxL;k++){const l=p.lieferanten[k];r.push(l?l.name:'',l?csvN(l.preis):'')}
   r.push(b?b.name:'',b?csvN(posSum(p)):'',(STATUS.find(s=>s[0]===p.status)||['',''])[1],p.notiz,'','','','','','');lines.push(r.map(csvQ).join(';'))});
  const bb=pr.beschluss||{};
  lines.push(['',pr.name+' – Projektkosten','',''].concat(pad(),['',csvN(projSum(pr)),'','',csvN(bb.betrag),fmtDate(bb.datum),bb.durch||'',hasBesch(pr)?(bb.geprueft?'ja':'nein'):'',fmtDate(bb.pdatum),bb.pnotiz||'']).map(csvQ).join(';'));
 });
 return '﻿'+lines.join('\r\n');
}
function ctx(t){const sec=t.closest('.proj'),pr=sec&&findProj(sec.dataset.p);const pos=t.closest('.pos');const p=pos&&pr?pr.positionen.find(x=>x.id===pos.dataset.i):null;const lr=t.closest('.lrow'),l=lr&&p?p.lieferanten.find(x=>x.id===lr.dataset.l):null;return {pr,p,l}}
function onInput(e){
 const t=e.target,{pr,p,l}=ctx(t);
 if(t.dataset.g&&pr){const b=B(pr),g=t.dataset.g;
  if(g==='betrag')b.betrag=parseNum(t.value);else if(g==='geprueft'){b.geprueft=t.checked;if(t.checked&&!b.pdatum){b.pdatum=today();const d=t.closest('.besch').querySelector('[data-g=pdatum]');if(d)d.value=b.pdatum}t.closest('.check').classList.toggle('done',t.checked)}else b[g]=t.value;
  if(g==='betrag'&&b.betrag!=null&&!b.datum){b.datum=today();const d=t.closest('.besch').querySelector('[data-g=datum]');if(d)d.value=b.datum}
  save();refresh();return}
 const f=t.dataset.f;if(!f||!p)return;
 if(l){if(f==='preis')l.preis=parseNum(t.value);else l.name=t.value}
 else if(f==='menge')p.menge=parseNum(t.value);
 else if(f==='text'||f==='notiz')p[f]=t.value;
 else if(f==='status'){p.status=t.value;t.className='s-'+t.value}
 save();refresh();
}
function onChange(e){
 const t=e.target,{pr,p,l}=ctx(t);
 if(t.dataset.g==='betrag'&&pr&&pr.beschluss){t.value=pr.beschluss.betrag==null?'':dec.format(pr.beschluss.betrag);save();return}
 const f=t.dataset.f;if(!f||!p)return;
 if(l&&f==='preis')t.value=l.preis==null?'':dec.format(l.preis);
 if(f==='menge')t.value=p.menge==null?'':qty.format(p.menge);
 save();
}
async function onClick(e){
 const b=e.target.closest('[data-act]');if(!b||b.disabled||!root.contains(b))return;
 const act=b.dataset.act,sec=b.closest('.proj'),L=state.projekte,{pr,p}=ctx(b);
 const done=()=>{save();render();notify(root)};
 if(act==='toggle'){if(e.target.closest('button'))return;ui.closed[pr.id]=!ui.closed[pr.id];saveUi();sec.classList.toggle('closed');return}
 if(act==='pruefen'){ui.besch[pr.id]=!ui.besch[pr.id];if(ui.besch[pr.id])ui.closed[pr.id]=false;saveUi();render();const s=root.querySelector(`.besch[data-pruef="${pr.id}"]`);if(s)s.scrollIntoView({behavior:'smooth',block:'nearest'});return}
 if(act==='take-sum'){const bb=B(pr);bb.betrag=Math.round(projSum(pr)*100)/100;if(!bb.datum)bb.datum=today();done();return}
 if(act==='del-besch'){const old=pr.beschluss;const ok=await dialog({title:'Beschluss entfernen',text:`Beschluss und Kostenprüfung für „${pr.name}“ entfernen?`,ok:'Entfernen',danger:true});if(!ok)return;pr.beschluss=null;done();toast('Beschluss entfernt',()=>{pr.beschluss=old;done()});return}
 if(act==='add-pos'){const n={id:uid(),text:'',menge:1,status:'idee',notiz:'',lieferanten:[{id:uid(),name:'',preis:null}]};pr.positionen.push(n);done();const r=root.querySelector(`.pos[data-i="${n.id}"] input`);if(r)r.focus();return}
 if(act==='del-pos'){const i=pr.positionen.indexOf(p),[old]=pr.positionen.splice(i,1);done();toast(`„${old.text||'Unterpunkt'}“ gelöscht`,()=>{pr.positionen.splice(i,0,old);done()});return}
 if(act==='add-lief'){const l={id:uid(),name:'',preis:null};p.lieferanten.push(l);done();const r=root.querySelector(`#pk-lr-${l.id} input`);if(r)r.focus();return}
 if(act==='del-lief'){const lr=b.closest('.lrow'),i=p.lieferanten.findIndex(x=>x.id===lr.dataset.l),[old]=p.lieferanten.splice(i,1);done();toast(`Lieferant „${old.name||'L'+(i+1)}“ entfernt`,()=>{p.lieferanten.splice(i,0,old);done()});return}
 if(act==='up'||act==='down'){const i=L.indexOf(pr),j=act==='up'?i-1:i+1;if(j<0||j>=L.length)return;[L[i],L[j]]=[L[j],L[i]];done();return}
 if(act==='rename'){const v=await dialog({title:'Projekt umbenennen',input:pr.name,ok:'Speichern'});if(v&&v.trim()){pr.name=v.trim();done()}return}
 if(act==='del-proj'){const ok=await dialog({title:'Projekt löschen',text:`„${pr.name}“ mit ${pr.positionen.length} Unterpunkten wirklich löschen?`,ok:'Löschen',danger:true});if(ok){const i=L.indexOf(pr);L.splice(i,1);done();toast(`Projekt „${pr.name}“ gelöscht`,()=>{L.splice(i,0,pr);done()})}return}
 if(act==='add-proj'){const v=await dialog({title:'Neues Projekt',text:'Name des Projekts:',input:'',ok:'Anlegen'});if(v&&v.trim()){const n={id:uid(),name:v.trim(),positionen:[],beschluss:null};L.push(n);done();const s=root.querySelector(`.proj[data-p="${n.id}"]`);if(s)s.scrollIntoView({behavior:'smooth',block:'center'})}return}
 if(act==='expand'||act==='collapse'){for(const x of L)ui.closed[x.id]=act==='collapse';saveUi();render();return}
 if(act==='csv'){download(`Projektkosten_EC_Wegscheid_${stamp()}.csv`,csv(),'text/csv;charset=utf-8');return}
 if(act==='backup'){download(`ECW_Projektkosten_Sicherung_${stamp()}.json`,JSON.stringify({format:'ecw-kosten',projektkosten:state},null,1),'application/json');return}
 if(act==='import'){importFile();return}
}
function bind(){const r=el('pkApp');if(!r||r.dataset.bound)return;r.dataset.bound='1';r.addEventListener('input',onInput);r.addEventListener('change',onChange);r.addEventListener('click',onClick)}
return {render:()=>{bind();render()},get:()=>JSON.parse(JSON.stringify(state)),set:d=>{state=migrate(JSON.parse(JSON.stringify(d)));save();render();if(root)notify(root)},hydrate:d=>{state=migrate(d);render()},data:()=>state};
})();

/* ======================= ABRECHNUNG EC WEGSCHEID ======================= */
const AB=(function(){
const LISTEN={
 bereich:['Stockmesssystem','Dieselheizung Halle','Homematic Heizung Vereinsheim','Aktivität Halle (Licht/StockTV)','WhatsApp Business / Vereinshandy','Turnierverwaltung','Reservierungssystem','Vereins-Informationssystem / Website','Mitgliederverwaltung','Software / Abos / KI','Hosting / Domain','Hardware','Material / Werkzeug','Fahrtkosten','Sonstiges'],
 kategorie:['Software / Lizenz','Abo (monatlich)','Abo (jährlich)','Hardware / Elektronik','Material','Werkzeug','Dienstleistung','Versand','Fahrtkosten','Sonstiges'],
 zahlung:['Bar','Bankomatkarte','Kreditkarte','Überweisung','PayPal','Lastschrift','Sonstiges']};
const STATI=['Offen','Eingereicht','Teilweise','Erstattet'];
let state,root;const sel=new Set();
function migrate(d){
 if(!d||!Array.isArray(d.eintraege))d={stand:0,eintraege:[],anmerkungen:[],listen:null};
 d.anmerkungen=d.anmerkungen||[];d.listen=Object.assign(JSON.parse(JSON.stringify(LISTEN)),d.listen||{});
 for(const x of d.eintraege){x.id=x.id||uid();for(const k of ['datum','text','bereich','kategorie','lieferant','zahlung','beleg','belegNr','eingereicht','erstattetAm','notiz','quittung'])if(x[k]==null)x[k]='';if(x.betrag===undefined)x.betrag=null;if(x.erstattet===undefined)x.erstattet=null}
 for(const a of d.anmerkungen){a.id=a.id||uid();a.erledigt=!!a.erledigt}
 d.quittung=Object.assign({letzteNr:'',von:'EC Wegscheid',fuer:'Erstattung Kosten in Vorleistung',ort:'Wegscheid',art:'Ausgabe',basis:'offen'},d.quittung||{});
 return d;
}
state=migrate(readLS(AB_KEY));
const save=()=>{state.stand=Date.now();writeLS(AB_KEY,state)};
const offen=x=>x.betrag==null?0:x.betrag-(x.erstattet||0);
const status=x=>x.betrag==null?'':offen(x)<=0.004?'Erstattet':(x.erstattet||0)>0?'Teilweise':x.eingereicht?'Eingereicht':'Offen';
const nr=x=>state.eintraege.indexOf(x)+1;
function filtered(){const q=ui.abQ.trim().toLowerCase();return state.eintraege.filter(x=>(!ui.abStatus||status(x)===ui.abStatus)&&(!ui.abBereich||x.bereich===ui.abBereich)&&(!q||[x.text,x.lieferant,x.notiz,x.bereich,x.kategorie,x.belegNr].join(' ').toLowerCase().includes(q)))}
const opts=(list,v,empty='–')=>`<option value="">${empty}</option>`+[...list,...(v&&!list.includes(v)?[v]:[])].map(o=>`<option${o===v?' selected':''}>${esc(o)}</option>`).join('');

function render(){
 root=el('abApp');if(!root)return;
 root.innerHTML=`<div class="panel"><div class="kx-head"><div><div class="sub">EC WEGSCHEID</div><h2>🧾 Abrechnung EC Wegscheid</h2><div class="small">Kosten in Vorleistung – privat vorgestreckte Ausgaben für den Verein</div></div>
  <div class="kx-grand"><small>Noch offen</small><b id="ab-grand"></b></div></div>
  <div class="kx-tools"><button type="button" class="btn red" data-act="add">＋ Neue Ausgabe</button><button type="button" class="btn" data-act="submit-all">Offene als eingereicht markieren</button><button type="button" class="btn" data-act="csv">CSV für Excel</button><button type="button" class="btn" data-act="backup">⬇ Sicherung speichern</button><button type="button" class="btn" data-act="import">Sicherung einlesen</button></div></div>
 <div class="kpis"><div class="kpi"><span>Gesamt ausgelegt</span><b id="ab-k1"></b></div><div class="kpi ok"><span>Davon erstattet</span><b id="ab-k2"></b></div><div class="kpi warn"><span>Noch offen</span><b id="ab-k3"></b></div><div class="kpi"><span>Anzahl Positionen</span><b id="ab-k4"></b></div><div class="kpi gold"><span>Offene Anmerkungen</span><b id="ab-k5"></b></div></div>
 <div class="panel"><div class="ab-filter"><div class="c-q"><span class="lbl">Suche</span><input id="ab-q" value="${esc(ui.abQ)}" placeholder="Beschreibung, Lieferant, Bemerkung …"></div>
  <div><span class="lbl">Status</span><select id="ab-fs">${opts(STATI,ui.abStatus,'Alle')}</select></div>
  <div><span class="lbl">Bereich / Projekt</span><select id="ab-fb">${opts(state.listen.bereich,ui.abBereich,'Alle')}</select></div></div>
  <div class="selbar" id="ab-selbar" hidden></div><div style="overflow-x:auto"><table class="ab-table"><thead><tr><th class="selc"><input type="checkbox" id="ab-all" title="Alle angezeigten auswählen" aria-label="Alle angezeigten auswählen"></th><th>Nr.</th><th>Datum</th><th>Beschreibung</th><th class="hm">Bereich / Projekt</th><th class="hm">Lieferant</th><th class="r">Betrag</th><th class="r">Offen</th><th>Status</th></tr></thead><tbody id="ab-body"></tbody><tfoot id="ab-foot"></tfoot></table></div></div>
 <div class="split"><div class="panel"><div class="kx-head"><h3 style="margin:0">Anmerkungen / To-dos</h3><button type="button" class="btn small" data-act="add-an">＋ Anmerkung</button></div><div id="ab-an" style="margin-top:10px"></div></div>
  <div class="panel"><h3>Auswertung nach Bereich / Projekt</h3><div id="ab-ausw"></div><h3 style="margin-top:16px">Nach Jahr</h3><div id="ab-jahr"></div></div></div>
 <details class="panel"><summary style="cursor:pointer;font-weight:bold">Auswahllisten bearbeiten</summary><p class="small">Ein Eintrag pro Zeile. Wird beim Verlassen des Feldes gespeichert.</p>
  <div class="listgrid">${[['bereich','Bereich / Projekt'],['kategorie','Kategorie'],['zahlung','Zahlungsart']].map(([k,t])=>`<div><span class="lbl">${t}</span><textarea class="listen" data-list="${k}">${esc(state.listen[k].join('\n'))}</textarea></div>`).join('')}</div></details>`;
 renderTable();renderSide();
}
function rowHtml(x){
 const s=status(x),open=ui.abOpen===x.id;
 return `<tr class="ab-row${open?' open':''}${sel.has(x.id)?' picked':''}" data-id="${esc(x.id)}" data-act="open"><td class="selc" data-act="sel"><input type="checkbox" data-sel="${esc(x.id)}"${sel.has(x.id)?' checked':''} aria-label="Ausgabe ${nr(x)} auswählen"></td><td>${nr(x)}</td><td>${esc(fmtDate(x.datum))}</td><td id="ab-t-${esc(x.id)}">${esc(x.text||'(ohne Beschreibung)')}</td><td class="hm">${esc(x.bereich)}</td><td class="hm">${esc(x.lieferant)}</td><td class="r" id="ab-b-${esc(x.id)}">${x.betrag==null?'':esc(eur.format(x.betrag))}</td><td class="r" id="ab-o-${esc(x.id)}">${x.betrag==null?'':esc(eur.format(offen(x)))}</td><td id="ab-s-${esc(x.id)}">${s?`<span class="st st-${s}">${s}</span>`:''}</td></tr>`
 +(open?`<tr class="ab-edit" data-id="${esc(x.id)}"><td colspan="9"><div class="ab-form">
  <div><span class="lbl">Datum</span><input type="date" data-af="datum" value="${esc(x.datum)}"></div>
  <div class="w2"><span class="lbl">Beschreibung</span><input data-af="text" value="${esc(x.text)}"></div>
  <div><span class="lbl">Betrag brutto €</span><input class="num" inputmode="decimal" data-af="betrag" value="${x.betrag==null?'':esc(dec.format(x.betrag))}"></div>
  <div><span class="lbl">Bereich / Projekt</span><select data-af="bereich">${opts(state.listen.bereich,x.bereich)}</select></div>
  <div><span class="lbl">Kategorie</span><select data-af="kategorie">${opts(state.listen.kategorie,x.kategorie)}</select></div>
  <div><span class="lbl">Lieferant / Händler</span><input data-af="lieferant" value="${esc(x.lieferant)}"></div>
  <div><span class="lbl">Zahlungsart</span><select data-af="zahlung">${opts(state.listen.zahlung,x.zahlung)}</select></div>
  <div><span class="lbl">Beleg vorhanden</span><select data-af="beleg">${opts(['Ja','Nein'],x.beleg)}</select></div>
  <div><span class="lbl">Beleg-Ablage / Nr.</span><input data-af="belegNr" value="${esc(x.belegNr)}"></div>
  <div><span class="lbl">Eingereicht am</span><input type="date" data-af="eingereicht" value="${esc(x.eingereicht)}"></div>
  <div><span class="lbl">Erstattet am</span><input type="date" data-af="erstattetAm" value="${esc(x.erstattetAm)}"></div>
  <div><span class="lbl">Erstattet €</span><input class="num" inputmode="decimal" data-af="erstattet" value="${x.erstattet==null?'':esc(dec.format(x.erstattet))}"></div>
  <div><span class="lbl">Quittung Nr.</span><input data-af="quittung" value="${esc(x.quittung)}"></div>
  <div><span class="lbl">Bemerkung</span><input data-af="notiz" value="${esc(x.notiz)}"></div>
  <div class="acts"><div class="row"><button type="button" class="btn small" data-act="submit-one">Heute eingereicht</button><button type="button" class="btn small green" data-act="refund">Voll erstattet (heute)</button></div><div class="row"><button type="button" class="btn small" data-act="del" style="background:#7a1a1a">Löschen</button><button type="button" class="btn small" data-act="close">Schließen</button></div></div>
 </div></td></tr>`:'');
}
function renderTable(){
 const body=el('ab-body');if(!body)return;const list=filtered();
 body.innerHTML=list.map(rowHtml).join('')||`<tr><td colspan="9" class="empty">${state.eintraege.length?'Keine Ausgabe passt zum Filter.':'Noch keine Ausgaben erfasst – mit „＋ Neue Ausgabe“ beginnen oder eine Sicherung einlesen.'}</td></tr>`;
 const sb=list.reduce((a,x)=>a+(x.betrag||0),0),so=list.reduce((a,x)=>a+offen(x),0);
 selUi(list);
 el('ab-foot').innerHTML=list.length?`<tr><td colspan="6">${list.length===state.eintraege.length?'Summe':'Summe der gefilterten Ausgaben'} (${list.length})</td><td class="r">${esc(eur.format(sb))}</td><td class="r">${esc(eur.format(so))}</td><td></td></tr>`:'';
 kpis();
}
function kpis(){
 const E=state.eintraege,set=(id,t)=>{const e=el(id);if(e)e.textContent=t};
 const tot=E.reduce((a,x)=>a+(x.betrag||0),0),er=E.reduce((a,x)=>a+(x.erstattet||0),0),of=E.reduce((a,x)=>a+offen(x),0);
 set('ab-k1',eur.format(tot));set('ab-k2',eur.format(er));set('ab-k3',eur.format(of));set('ab-grand',eur.format(of));
 set('ab-k4',String(E.filter(x=>(x.betrag||0)>0).length));set('ab-k5',String(state.anmerkungen.filter(a=>a.text&&!a.erledigt).length));
}
function renderSide(){
 const an=el('ab-an');if(!an)return;
 an.innerHTML=state.anmerkungen.map(a=>`<div class="an-row${a.erledigt?' done':''}" data-aid="${esc(a.id)}"><div><input type="date" data-anf="datum" value="${esc(a.datum)}" aria-label="Datum"></div><div class="c-at"><input data-anf="text" data-af="text" value="${esc(a.text)}" placeholder="Anmerkung" aria-label="Anmerkung"></div><div><input type="date" data-anf="bis" value="${esc(a.bis)}" title="Zu erledigen bis" aria-label="Zu erledigen bis"></div><label class="check${a.erledigt?' done':''}" style="min-height:40px;padding:6px 8px"><input type="checkbox" data-anf="erledigt"${a.erledigt?' checked':''}>Erledigt</label><button type="button" class="btn icon" data-act="del-an" aria-label="Anmerkung löschen">✕</button></div>`).join('')||'<p class="small">Keine Anmerkungen.</p>';
 const by={};for(const x of state.eintraege){const k=x.bereich||'(ohne Bereich)';(by[k]=by[k]||{a:0,e:0,o:0,n:0});by[k].a+=x.betrag||0;by[k].e+=x.erstattet||0;by[k].o+=offen(x);if((x.betrag||0)>0)by[k].n++}
 const rows=Object.entries(by).sort((a,b)=>b[1].a-a[1].a),tot=rows.reduce((s,[,v])=>({a:s.a+v.a,e:s.e+v.e,o:s.o+v.o,n:s.n+v.n}),{a:0,e:0,o:0,n:0});
 el('ab-ausw').innerHTML=rows.length?`<table class="mini"><thead><tr><th>Bereich</th><th class="r">Ausgelegt</th><th class="r">Erstattet</th><th class="r">Offen</th><th class="r">Pos.</th></tr></thead><tbody>${rows.map(([k,v])=>`<tr><td>${esc(k)}</td><td class="r">${esc(eur.format(v.a))}</td><td class="r">${esc(eur.format(v.e))}</td><td class="r">${esc(eur.format(v.o))}</td><td class="r">${v.n}</td></tr>`).join('')}</tbody><tfoot><tr><td>Summe</td><td class="r">${esc(eur.format(tot.a))}</td><td class="r">${esc(eur.format(tot.e))}</td><td class="r">${esc(eur.format(tot.o))}</td><td class="r">${tot.n}</td></tr></tfoot></table>`:'<p class="small">Noch keine Daten.</p>';
 const yr={};for(const x of state.eintraege){const y=(x.datum||'').slice(0,4)||'ohne Datum';(yr[y]=yr[y]||{a:0,o:0});yr[y].a+=x.betrag||0;yr[y].o+=offen(x)}
 const ys=Object.entries(yr).sort((a,b)=>a[0].localeCompare(b[0]));
 el('ab-jahr').innerHTML=ys.length?`<table class="mini"><thead><tr><th>Jahr</th><th class="r">Ausgelegt</th><th class="r">Offen</th></tr></thead><tbody>${ys.map(([y,v])=>`<tr><td>${esc(y)}</td><td class="r">${esc(eur.format(v.a))}</td><td class="r">${esc(eur.format(v.o))}</td></tr>`).join('')}</tbody></table>`:'';
 kpis();
}
function updateRow(x){
 const set=(id,h)=>{const e=el(id);if(e)e.innerHTML=h};const s=status(x);
 set('ab-t-'+x.id,esc(x.text||'(ohne Beschreibung)'));set('ab-b-'+x.id,x.betrag==null?'':esc(eur.format(x.betrag)));set('ab-o-'+x.id,x.betrag==null?'':esc(eur.format(offen(x))));set('ab-s-'+x.id,s?`<span class="st st-${s}">${s}</span>`:'');
}
const entry=t=>{const tr=t.closest('tr[data-id]');return tr?state.eintraege.find(x=>x.id===tr.dataset.id):null};
const note=t=>{const r=t.closest('[data-aid]');return r?state.anmerkungen.find(a=>a.id===r.dataset.aid):null};
function onInput(e){
 const t=e.target;
 if(t.id==='ab-q'){ui.abQ=t.value;saveUi();renderTable();return}
 if(t.dataset.anf){const a=note(t);if(!a)return;const f=t.dataset.anf;a[f]=f==='erledigt'?t.checked:t.value;if(f==='erledigt'){t.closest('.an-row').classList.toggle('done',t.checked);t.closest('.check').classList.toggle('done',t.checked)}save();kpis();return}
 const f=t.dataset.af;if(!f)return;const x=entry(t);if(!x)return;
 x[f]=f==='betrag'||f==='erstattet'?parseNum(t.value):t.value;save();updateRow(x);kpis();
}
function onChange(e){
 const t=e.target;
 if(t.dataset.sel){t.checked?sel.add(t.dataset.sel):sel.delete(t.dataset.sel);t.closest('tr').classList.toggle('picked',t.checked);selUi(filtered());return}
 if(t.id==='ab-all'){for(const x of filtered())t.checked?sel.add(x.id):sel.delete(x.id);renderTable();return}
 if(t.id==='ab-fs'){ui.abStatus=t.value;saveUi();renderTable();return}
 if(t.id==='ab-fb'){ui.abBereich=t.value;saveUi();renderTable();return}
 if(t.dataset.list){state.listen[t.dataset.list]=t.value.split('\n').map(s=>s.trim()).filter(Boolean);save();const k=t.dataset.list;render();const d=root.querySelector('details');if(d)d.open=true;void k;return}
 const f=t.dataset.af;if(f){const x=entry(t);if(x&&(f==='betrag'||f==='erstattet'))t.value=x[f]==null?'':dec.format(x[f]);if(x&&['datum','bereich'].includes(f)){const tr=root.querySelector(`tr.ab-row[data-id="${x.id}"]`);if(tr){tr.children[1].textContent=fmtDate(x.datum);tr.children[3].textContent=x.bereich}}renderSide()}
}
async function onClick(e){
 const b=e.target.closest('[data-act]');if(!b||!root.contains(b))return;const act=b.dataset.act;
 const done=(table=true)=>{save();if(table)renderTable();renderSide();notify(root)};
 if(act==='sel'){if(e.target.matches('input'))return;const c=b.querySelector('input');c.checked=!c.checked;c.dispatchEvent(new Event('change',{bubbles:true}));return}
 if(act==='sel-none'){sel.clear();renderTable();return}
 if(act==='quittung'){quittung();return}
 if(act==='open'){const x=entry(b);ui.abOpen=ui.abOpen===x.id?null:x.id;saveUi();renderTable();return}
 if(act==='close'){ui.abOpen=null;saveUi();renderTable();return}
 if(act==='add'){const x={id:uid(),datum:today(),text:'',bereich:'',kategorie:'',lieferant:'',betrag:null,zahlung:'',beleg:'',belegNr:'',eingereicht:'',erstattetAm:'',erstattet:null,notiz:''};state.eintraege.push(x);ui.abOpen=x.id;ui.abQ='';ui.abStatus='';ui.abBereich='';saveUi();save();render();notify(root);const i=root.querySelector('tr.ab-edit [data-af=text]');if(i){i.focus();i.scrollIntoView({block:'center'})}return}
 if(act==='submit-one'){const x=entry(b);x.eingereicht=x.eingereicht||today();done();return}
 if(act==='refund'){const x=entry(b);if(x.betrag==null){toast('Bitte zuerst den Betrag eintragen.');return}x.erstattet=x.betrag;x.erstattetAm=today();if(!x.eingereicht)x.eingereicht=today();done();return}
 if(act==='del'){const x=entry(b),i=state.eintraege.indexOf(x);const ok=await dialog({title:'Ausgabe löschen',text:`„${x.text||'Ausgabe'}“ (${x.betrag==null?'ohne Betrag':eur.format(x.betrag)}) wirklich löschen?`,ok:'Löschen',danger:true});if(!ok)return;state.eintraege.splice(i,1);ui.abOpen=null;saveUi();done();toast('Ausgabe gelöscht',()=>{state.eintraege.splice(i,0,x);done()});return}
 if(act==='submit-all'){const list=state.eintraege.filter(x=>status(x)==='Offen'&&x.betrag);if(!list.length){toast('Keine offenen, noch nicht eingereichten Ausgaben.');return}
  const sum=list.reduce((a,x)=>a+x.betrag,0);const ok=await dialog({title:'Als eingereicht markieren',text:`${list.length} offene Ausgaben über ${eur.format(sum)} mit heutigem Datum als eingereicht markieren?`,ok:'Markieren'});if(!ok)return;
  list.forEach(x=>x.eingereicht=today());done();toast(`${list.length} Ausgaben als eingereicht markiert`,()=>{list.forEach(x=>x.eingereicht='');done()});return}
 if(act==='add-an'){state.anmerkungen.push({id:uid(),datum:today(),text:'',bis:'',erledigt:false});done(false);const i=root.querySelectorAll('#ab-an [data-anf=text]');if(i.length)i[i.length-1].focus();return}
 if(act==='del-an'){const a=note(b),i=state.anmerkungen.indexOf(a);state.anmerkungen.splice(i,1);done(false);toast('Anmerkung gelöscht',()=>{state.anmerkungen.splice(i,0,a);done(false)});return}
 if(act==='csv'){download(`Abrechnung_EC_Wegscheid_${stamp()}.csv`,csv(),'text/csv;charset=utf-8');return}
 if(act==='backup'){download(`ECW_Abrechnung_Sicherung_${stamp()}.json`,JSON.stringify({format:'ecw-kosten',abrechnung:state},null,1),'application/json');return}
 if(act==='import'){importFile();return}
}
function selUi(list){
 const all=el('ab-all');if(all){const n=list.filter(x=>sel.has(x.id)).length;all.checked=n>0&&n===list.length;all.indeterminate=n>0&&n<list.length}
 const bar=el('ab-selbar');if(!bar)return;const S=state.eintraege.filter(x=>sel.has(x.id));
 bar.hidden=!S.length;if(!S.length)return;
 bar.innerHTML=`<b>${S.length} ausgewählt</b><span>Betrag ${esc(eur.format(S.reduce((a,x)=>a+(x.betrag||0),0)))} · offen ${esc(eur.format(S.reduce((a,x)=>a+offen(x),0)))}</span><span class="push"></span><button type="button" class="btn red" data-act="quittung">🧾 Quittung drucken</button><button type="button" class="btn" data-act="sel-none">Auswahl aufheben</button>`;
}
/* Betrag in Worten (Euro-Anteil, „Cent wie oben“) */
function inWorten(n){
 const E=['','ein','zwei','drei','vier','fünf','sechs','sieben','acht','neun'],Z=['zehn','elf','zwölf','dreizehn','vierzehn','fünfzehn','sechzehn','siebzehn','achtzehn','neunzehn'],T=['','','zwanzig','dreißig','vierzig','fünfzig','sechzig','siebzig','achtzig','neunzig'];
 const u100=x=>x<10?E[x]:x<20?Z[x-10]:(x%10?E[x%10]+'und':'')+T[Math.floor(x/10)];
 const u1000=x=>(x>=100?E[Math.floor(x/100)]+'hundert':'')+u100(x%100);
 const end=w=>w.endsWith('ein')?w+'s':w;
 if(n===0)return 'Null';
 let w='';const mio=Math.floor(n/1e6),tsd=Math.floor(n%1e6/1000),rest=n%1000;
 if(mio)w+=(mio===1?'einemillion':u1000(mio)+'millionen');
 if(tsd)w+=u1000(tsd)+'tausend';
 if(rest)w+=end(u1000(rest));
 return w.charAt(0).toUpperCase()+w.slice(1);
}
const QLOGO='data:image/png;base64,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';
function quittungHtml(q,items){
 const euro=Math.floor(Math.round(q.betrag*100)/100),lines=q.vermerke.split('\n').filter(l=>l.trim());
 /* Immer eine Seite: bis 10 Vermerkzeilen in normaler Höhe, darüber wird enger gesetzt */
 const n=Math.max(lines.length,1),rows=Math.max(n,5),lh=n<=10?6.2:Math.max(3.6,62/n),fs=n<=10?9.5:Math.max(6.5,9.5*lh/6.2);
 const box=on=>`<span class="cb">${on?'X':''}</span>`;
 return `<!DOCTYPE html><html lang="de"><head><meta charset="utf-8"><title>Quittung ${esc(q.nr)}</title><style>
 @page{size:A4;margin:8mm 12mm 8mm 25mm}*{box-sizing:border-box}html,body{margin:0}
 body{font:10.5pt Arial,Helvetica,sans-serif;color:#000}.page{height:279mm;overflow:hidden;display:flex;flex-direction:column}
 .top{display:flex;justify-content:space-between;align-items:flex-start}.logo{width:42mm}
 .qt{text-align:right}.qt h1{font-size:20pt;margin:3mm 0 2mm}.nr{display:flex;justify-content:flex-end;align-items:flex-end;gap:3mm;font-weight:bold}
 .f{border-bottom:1px solid #000;min-width:28mm;padding:0.5mm 3mm;font-size:13pt;font-weight:normal;text-align:center}
 .betrag{margin:3mm 0 0 auto;width:60mm;border-top:2px solid #b30000;border-bottom:1px solid #000;font-size:18pt;text-align:right;padding:1.5mm 3mm;font-weight:bold}
 .lbl{font-size:9pt;margin-top:1mm;text-align:right}
 .worte{display:flex;gap:5mm;align-items:flex-end;margin-top:5mm}.worte small{font-size:8.5pt;line-height:1.35;width:26mm}
 .worte .v{flex:1;border-bottom:1px solid #000;font-size:13pt;padding:0.5mm 3mm}
 .art{display:flex;gap:25mm;margin:5mm 0 0 10mm;font-size:10pt;align-items:center}.art span{display:flex;align-items:center;gap:3mm}
 .cb{display:inline-grid;place-items:center;width:6mm;height:6mm;border:1px solid #000;font-weight:bold;font-size:12pt}
 .line{display:flex;gap:4mm;align-items:flex-end;margin-top:5mm}.line b{font-weight:normal;width:9mm}.line .v{flex:1;border-bottom:1px solid #000;padding:0 2mm 0.5mm;font-size:11.5pt}
 table{width:100%;border-collapse:collapse;margin-top:6mm;font-size:10pt}td{width:50%;text-align:center;vertical-align:top;padding:1.5mm}
 td+td{border-left:1px solid #000}tr.sig td{border-top:1px solid #000;height:20mm}
 .verm{margin-top:5mm}.verm h3{font-size:10pt;font-weight:normal;margin:0 0 1mm}
 .verm div{border-bottom:1px solid #000;height:${lh}mm;line-height:${lh-0.8}mm;padding:0 1mm;font-size:${fs.toFixed(1)}pt;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
 </style></head><body><div class="page">
 <div class="top"><img class="logo" src="${QLOGO}" alt="EC Wegscheid"><div class="qt"><h1>Quittung</h1><div class="nr">Nr.<span class="f">${esc(q.nr)}</span></div>
  <div class="betrag">${esc(dec.format(q.betrag))}</div><div class="lbl">Gesamtbetrag EUR, Cent incl. MwSt.</div></div></div>
 <div class="worte"><small>EUR in Worten<br>Cent wie oben</small><div class="v">${esc(inWorten(euro))}</div></div>
 <div class="art"><span>${box(q.art==='Einnahme')} Einnahme</span><span>${box(q.art==='Ausgabe')} Ausgabe</span></div>
 <div class="line"><b>von</b><div class="v">${esc(q.von)}</div></div>
 <div class="line"><b>für</b><div class="v">${esc(q.fuer)}</div></div>
 <table><tr><td>Ort<br>${esc(q.ort)}</td><td>Datum<br>${esc(fmtDate(q.datum))}</td></tr><tr class="sig"><td>Unterschrift Vorstand</td><td>Stempel/Unterschrift Kassier</td></tr></table>
 <div class="verm"><h3>Vermerke:</h3>${Array.from({length:rows},(_,i)=>`<div>${esc(lines[i]||'')}</div>`).join('')}</div>
 </div></body></html>`;
}
function printHtml(html){
 const f=document.createElement('iframe');f.style.cssText='position:fixed;right:0;bottom:0;width:0;height:0;border:0';document.body.appendChild(f);
 const d=f.contentDocument;d.open();d.write(html);d.close();
 const go=()=>{try{f.contentWindow.focus();f.contentWindow.print()}catch(e){toast('Drucken nicht möglich: '+e.message)}setTimeout(()=>f.remove(),60000)};
 const img=d.querySelector('img');if(img&&!img.complete){img.onload=go;img.onerror=go}else setTimeout(go,50);
}
function quittung(){
 const S=state.eintraege.filter(x=>sel.has(x.id));if(!S.length){toast('Bitte zuerst Ausgaben auswählen.');return}
 const Q=state.quittung,nextNr=/^\d+$/.test(Q.letzteNr)?String(+Q.letzteNr+1):'';
 const verm=basis=>S.map(x=>`Nr. ${nr(x)} · ${fmtDate(x.datum)} · ${x.text}${x.lieferant?' ('+x.lieferant+')':''} · ${eur.format(basis==='offen'?offen(x):(x.betrag||0))}`).join('\n');
 const sum=basis=>Math.round(S.reduce((a,x)=>a+(basis==='offen'?offen(x):(x.betrag||0)),0)*100)/100;
 modal.querySelector('.mhead').textContent=`Quittung für ${S.length} ${S.length===1?'Ausgabe':'Ausgaben'}`;
 modal.querySelector('.mbox').style.width='min(720px,100%)';
 modal.querySelector('.mbody').innerHTML=`<div class="qform">
  <div><span class="lbl">Quittung Nr.</span><input id="q-nr" value="${esc(nextNr)}" placeholder="${Q.letzteNr?'zuletzt '+esc(Q.letzteNr):'z. B. 98'}"></div>
  <div><span class="lbl">Betrag</span><select id="q-basis"><option value="offen"${Q.basis==='offen'?' selected':''}>Offener Betrag</option><option value="gesamt"${Q.basis==='gesamt'?' selected':''}>Gesamtbetrag der Ausgaben</option></select></div>
  <div><span class="lbl">Summe €</span><input id="q-sum" class="num" inputmode="decimal" value="${esc(dec.format(sum(Q.basis)))}"></div>
  <div><span class="lbl">Art</span><select id="q-art"><option${Q.art==='Ausgabe'?' selected':''}>Ausgabe</option><option${Q.art==='Einnahme'?' selected':''}>Einnahme</option></select></div>
  <div class="w2"><span class="lbl">von</span><input id="q-von" value="${esc(Q.von)}"></div>
  <div class="w2"><span class="lbl">für</span><input id="q-fuer" value="${esc(Q.fuer)}"></div>
  <div class="w2"><span class="lbl">Ort</span><input id="q-ort" value="${esc(Q.ort)}"></div>
  <div class="w2"><span class="lbl">Datum</span><input id="q-datum" type="date" value="${today()}"></div>
  <div class="full"><span class="lbl">In Worten</span><div id="q-worte" class="small"></div></div>
  <div class="full"><span class="lbl">Vermerke (eine Zeile je Position)</span><textarea id="q-verm" rows="5">${esc(verm(Q.basis))}</textarea></div>
  <label class="full check"><input type="checkbox" id="q-mark" checked><span>Ausgewählte Ausgaben als eingereicht markieren und Quittungs-Nr. eintragen</span></label></div>`;
 modal.querySelector('.mfoot').innerHTML='<button type="button" class="btn" data-m="no">Abbrechen</button><button type="button" class="btn red" data-m="ok">🖨 Quittung drucken</button>';
 modal.classList.add('open');
 const g=id=>modal.querySelector('#'+id);
 const worte=()=>{const v=parseNum(g('q-sum').value);g('q-worte').textContent=v==null?'–':inWorten(Math.floor(v))+' Euro, Cent wie oben'};worte();
 g('q-sum').oninput=worte;
 g('q-basis').onchange=()=>{g('q-sum').value=dec.format(sum(g('q-basis').value));g('q-verm').value=verm(g('q-basis').value);worte()};
 const close=()=>{modal.classList.remove('open');modal.onclick=null;modal.onkeydown=null;modal.querySelector('.mbox').style.width=''};
 modal.onkeydown=e=>{if(e.key==='Escape')close()};
 modal.onclick=e=>{const m=e.target.dataset&&e.target.dataset.m;if(m==='no')close();if(m!=='ok')return;
  const q={nr:g('q-nr').value.trim(),betrag:parseNum(g('q-sum').value),art:g('q-art').value,von:g('q-von').value.trim(),fuer:g('q-fuer').value.trim(),ort:g('q-ort').value.trim(),datum:g('q-datum').value,vermerke:g('q-verm').value};
  if(q.betrag==null){toast('Bitte einen gültigen Betrag eintragen.');return}
  Object.assign(Q,{von:q.von,fuer:q.fuer,ort:q.ort,art:q.art,basis:g('q-basis').value});if(q.nr)Q.letzteNr=q.nr;
  if(g('q-mark').checked)for(const x of S){if(!x.eingereicht)x.eingereicht=q.datum||today();if(q.nr)x.quittung=q.nr}
  save();close();printHtml(quittungHtml(q,S));sel.clear();renderTable();renderSide();notify(root);
 };
}
function csv(){
 const head=['Nr.','Datum','Beschreibung','Bereich / Projekt','Kategorie','Lieferant / Händler','Betrag brutto (€)','Zahlungsart','Beleg vorhanden','Beleg-Ablage / Nr.','Eingereicht am','Erstattet am','Erstattet (€)','Offen (€)','Status','Quittung Nr.','Bemerkung'];
 const lines=[head.map(csvQ).join(';')].concat(state.eintraege.map(x=>[nr(x),fmtDate(x.datum),x.text,x.bereich,x.kategorie,x.lieferant,csvN(x.betrag),x.zahlung,x.beleg,x.belegNr,fmtDate(x.eingereicht),fmtDate(x.erstattetAm),csvN(x.erstattet),x.betrag==null?'':csvN(offen(x)),status(x),x.quittung,x.notiz].map(csvQ).join(';')));
 const E=state.eintraege;lines.push(['','','Summe','','','',csvN(E.reduce((a,x)=>a+(x.betrag||0),0)),'','','','','',csvN(E.reduce((a,x)=>a+(x.erstattet||0),0)),csvN(E.reduce((a,x)=>a+offen(x),0)),'','',''].map(csvQ).join(';'));
 return '﻿'+lines.join('\r\n');
}
function bind(){const r=el('abApp');if(!r||r.dataset.bound)return;r.dataset.bound='1';r.addEventListener('input',onInput);r.addEventListener('change',onChange);r.addEventListener('click',onClick)}
return {render:()=>{bind();render()},get:()=>JSON.parse(JSON.stringify(state)),set:d=>{state=migrate(JSON.parse(JSON.stringify(d)));save();render();if(root)notify(root)},hydrate:d=>{state=migrate(d);render()},data:()=>state};
})();

/* ---------- Reiter ---------- */
const OWN=['projektkosten','abrechnung'];
function show(tab){for(const id of OWN){const s=el(id);if(s)s.classList.toggle('hidden',id!==tab)}
 /* „Archiv je Bereich“ (Sitzungsarchiv) unter der Seite gehört nicht zu Projektkosten/Abrechnung */
 const arch=el('ecwSessionArchive');if(arch)arch.classList.toggle('hidden',!!tab);if(tab==='projektkosten')PK.render();if(tab==='abrechnung')AB.render()}
document.querySelectorAll('main > nav [data-tab]').forEach(b=>b.addEventListener('click',()=>{const t=b.dataset.tab;if(OWN.includes(t)){b.classList.add('active');document.querySelectorAll('main > nav [data-tab]').forEach(x=>x.classList.toggle('active',x===b))}show(OWN.includes(t)?t:null)}));
PK.render();AB.render();
window.pkApi={hydrate:PK.hydrate,render:PK.render,data:PK.data};
window.abApi={hydrate:AB.hydrate,render:AB.render,data:AB.data};
})();
