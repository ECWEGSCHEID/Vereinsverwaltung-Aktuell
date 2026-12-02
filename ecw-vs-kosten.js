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
const STATUS=[['idee','Idee'],['angebot','Angebot liegt vor'],['beschlossen','Beschlossen'],['bestellt','Bestellt'],['bezahlt','Bezahlt']];
const AB_BESCHLUSS=['beschlossen','bestellt','bezahlt'];
const DEFAULT=['Heizung','Heizung Zubehör','Abtrennung Halle','Wandverkleidung','Kästen Galerie'];
let state,root;
function migrate(d){
 if(!d||!Array.isArray(d.projekte))d={stand:0,projekte:DEFAULT.map(n=>({id:uid(),name:n,positionen:[]}))};
 for(const pr of d.projekte){pr.positionen=pr.positionen||[];for(const p of pr.positionen){
  if(!Array.isArray(p.lieferanten))p.lieferanten=[{id:uid(),name:p.lief||'',preis:p.preis??null}];
  delete p.lief;delete p.preis;if(p.notiz==null)p.notiz='';if(p.beschluss===undefined)p.beschluss=null;
  if(!p.lieferanten.length)p.lieferanten.push({id:uid(),name:'',preis:null});}}
 return d;
}
state=migrate(readLS(PK_KEY));
const save=()=>{state.stand=Date.now();writeLS(PK_KEY,state)};
const best=p=>{let b=null;for(const l of p.lieferanten)if(l.preis!=null&&(b==null||l.preis<b.preis))b=l;return b};
const menge=p=>p.menge??1;
const posSum=p=>{const b=best(p);return b?menge(p)*b.preis:0};
const beschBetrag=p=>AB_BESCHLUSS.includes(p.status)?(p.beschluss&&p.beschluss.betrag!=null?p.beschluss.betrag:posSum(p)):0;
const projSum=pr=>pr.positionen.reduce((a,p)=>a+posSum(p),0);
const projBesch=pr=>pr.positionen.reduce((a,p)=>a+beschBetrag(p),0);
const projPaid=pr=>pr.positionen.filter(p=>p.status==='bezahlt').reduce((a,p)=>a+beschBetrag(p),0);
const projMissing=pr=>pr.positionen.filter(p=>!best(p)).length;
const ungeprueft=p=>p.status==='beschlossen'&&p.beschluss&&!p.beschluss.geprueft;
const findProj=id=>state.projekte.find(p=>p.id===id);

function liefHtml(p,l,i){
 return `<div class="lrow" id="pk-lr-${esc(l.id)}" data-l="${esc(l.id)}"><div class="tag">L${i+1}</div>
  <div class="c-name"><input data-f="name" value="${esc(l.name)}" placeholder="Lieferant ${i+1}" aria-label="Lieferant ${i+1}"></div>
  <div class="c-preis"><input class="num" data-f="preis" inputmode="decimal" value="${l.preis==null?'':esc(dec.format(l.preis))}" placeholder="Einzelpreis €" aria-label="Einzelpreis Lieferant ${i+1}"></div>
  <div class="ls" id="pk-ls-${esc(l.id)}"></div><div class="badge2">günstigster</div>
  <div class="c-del">${p.lieferanten.length>1?'<button type="button" class="btn icon" data-act="del-lief" title="Lieferant entfernen" aria-label="Lieferant entfernen">✕</button>':''}</div></div>`}
function beschHtml(p){
 const b=p.beschluss,zu=!ui.besch[p.id];
 const opts=['<option value="">– kein bestimmter –</option>'].concat(p.lieferanten.map((l,i)=>`<option value="${esc(l.id)}"${b.lieferant===l.id?' selected':''}>${esc(l.name||'Lieferant '+(i+1))}</option>`)).join('');
 return `<div class="besch${zu?' zu':''}"><div class="besch-h" data-act="toggle-besch"><span>Beschluss &amp; Kostenprüfung</span><span id="pk-bh-${esc(p.id)}"></span></div>
  <div class="besch-b">
   <div><span class="lbl">Beschlossene Kosten €</span><input class="num" data-f="b-betrag" inputmode="decimal" value="${b.betrag==null?'':esc(dec.format(b.betrag))}"></div>
   <div><span class="lbl">Beschlossen am</span><input type="date" data-f="b-datum" value="${esc(b.datum||'')}"></div>
   <div><span class="lbl">Beschlossener Lieferant</span><select data-f="b-lief">${opts}</select></div>
   <div class="full cmp" id="pk-bc-${esc(p.id)}"></div>
   <label class="full check${b.geprueft?' done':''}"><input type="checkbox" data-f="b-geprueft"${b.geprueft?' checked':''}><span>Kosten überprüft – Angebot, Menge und Betrag kontrolliert</span></label>
   <div><span class="lbl">Geprüft am</span><input type="date" data-f="b-pdatum" value="${esc(b.pdatum||'')}"></div>
   <div class="w2"><span class="lbl">Geprüft von / Bemerkung</span><input data-f="b-pnotiz" value="${esc(b.pnotiz||'')}" placeholder="z. B. Name, Rückfrage beim Lieferanten …"></div>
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
  <div class="pnote"><input data-f="notiz" value="${esc(p.notiz)}" placeholder="Notiz" aria-label="Notiz"></div>
  ${p.beschluss&&AB_BESCHLUSS.includes(p.status)?beschHtml(p):''}</div>`}
function render(){
 root=el('pkApp');if(!root)return;
 const L=state.projekte;
 root.innerHTML=`<div class="panel"><div class="kx-head"><div><div class="sub">EC WEGSCHEID</div><h2>💶 Projektkosten</h2><div class="small">Zukünftige Projekte laufend erfassen · Angebote vergleichen · Beschlüsse prüfen</div></div>
  <div class="kx-grand"><small>Summe aller Projekte (günstigste Angebote)</small><b id="pk-grand"></b></div></div>
  <div class="kx-tools"><button type="button" class="btn red" data-act="add-proj">＋ Neues Projekt</button><button type="button" class="btn" data-act="expand">Alle öffnen</button><button type="button" class="btn" data-act="collapse">Alle schließen</button><button type="button" class="btn" data-act="csv">CSV für Excel</button><button type="button" class="btn" data-act="backup">⬇ Sicherung speichern</button><button type="button" class="btn" data-act="import">Sicherung einlesen</button></div></div>
 <div class="kpis"><div class="kpi"><span>Geplante Kosten gesamt</span><b id="pk-kt"></b></div><div class="kpi gold"><span>Davon beschlossen</span><b id="pk-kb"></b></div><div class="kpi ok"><span>Davon bezahlt</span><b id="pk-kp"></b></div><div class="kpi"><span>Noch offen</span><b id="pk-ko"></b></div><div class="kpi warn"><span>Ohne Preis / ungeprüft</span><b id="pk-km"></b></div></div>
 ${L.map((pr,i)=>`<section class="panel proj${ui.closed[pr.id]?' closed':''}" data-p="${esc(pr.id)}">
  <div class="phead" data-act="toggle"><div class="nr">${i+1}</div><div><div class="pname"><span class="chev">▾</span>${esc(pr.name)}</div><div class="pmeta" id="pk-m-${esc(pr.id)}"></div></div><div class="psum" id="pk-ps-${esc(pr.id)}"></div>
   <div class="pact"><button type="button" class="btn icon" data-act="up" title="Nach oben" aria-label="Nach oben"${i===0?' disabled':''}>↑</button><button type="button" class="btn icon" data-act="down" title="Nach unten" aria-label="Nach unten"${i===L.length-1?' disabled':''}>↓</button><button type="button" class="btn icon" data-act="rename" title="Umbenennen" aria-label="Umbenennen">✎</button><button type="button" class="btn icon" data-act="del-proj" title="Projekt löschen" aria-label="Projekt löschen">✕</button></div></div>
  <div class="bar"><i id="pk-b-${esc(pr.id)}"></i></div>
  <div class="pbody">${pr.positionen.length?pr.positionen.map(p=>posHtml(pr,p)).join(''):'<div class="empty">Noch keine Unterpunkte – mit „＋ Unterpunkt“ beginnen.</div>'}
   <div class="pfoot"><button type="button" class="btn red" data-act="add-pos">＋ Unterpunkt</button><div class="tot" id="pk-t-${esc(pr.id)}"></div></div></div></section>`).join('')||'<div class="panel empty">Noch keine Projekte angelegt.</div>'}
 <p class="note">Beträge brutto in Euro. Für die Projektkosten zählt je Unterpunkt das günstigste Angebot (Menge × Einzelpreis). Unterpunkte ohne Preis zählen noch nicht zur Summe.</p>`;
 refresh();
}
function refresh(){
 if(!root)return;let tot=0,besch=0,paid=0,miss=0,ung=0;const max=Math.max(1,...state.projekte.map(projSum));
 const set=(id,t)=>{const e=el(id);if(e)e.textContent=t};
 for(const pr of state.projekte){
  const s=projSum(pr),bs=projBesch(pr),pd=projPaid(pr),m=projMissing(pr),n=pr.positionen.length;tot+=s;besch+=bs;paid+=pd;miss+=m;
  set('pk-ps-'+pr.id,eur.format(s));
  set('pk-m-'+pr.id,`${n} ${n===1?'Unterpunkt':'Unterpunkte'}${m?` · ${m} ohne Preis`:''}${bs?` · beschlossen ${eur.format(bs)}`:''}${pd?` · bezahlt ${eur.format(pd)}`:''}`);
  const t=el('pk-t-'+pr.id);if(t)t.innerHTML=`Projektkosten <b>${esc(eur.format(s))}</b>`;
  const b=el('pk-b-'+pr.id);if(b)b.style.width=(s/max*100).toFixed(1)+'%';
  for(const p of pr.positionen){
   if(ungeprueft(p))ung++;const bl=best(p),e=el('pk-s-'+p.id);
   if(e){e.textContent=bl?eur.format(posSum(p)):'Preis fehlt';e.classList.toggle('missing',!bl)}
   for(const l of p.lieferanten){set('pk-ls-'+l.id,l.preis==null?'':eur.format(menge(p)*l.preis));const r=el('pk-lr-'+l.id);if(r)r.classList.toggle('best',!!bl&&bl===l)}
   const bh=el('pk-bh-'+p.id),bc=el('pk-bc-'+p.id);
   if(p.beschluss){const bb=p.beschluss;
    if(bh)bh.textContent=(bb.betrag!=null?eur.format(bb.betrag):'Betrag fehlt')+(bb.geprueft?' · geprüft ✓':' · nicht geprüft');
    if(bc){const cur=bl?posSum(p):null;
     if(bb.betrag==null||cur==null)bc.innerHTML='Aktuell günstigstes Angebot: <b>'+(cur==null?'kein Preis':esc(eur.format(cur)))+'</b>';
     else{const d=cur-bb.betrag;bc.innerHTML=`Aktuell günstigstes Angebot: <b>${esc(eur.format(cur))}</b> · `+(Math.abs(d)<0.005?'<span class="down">entspricht dem Beschluss</span>':d>0?`<span class="up">${esc(eur.format(d))} über dem Beschluss</span>`:`<span class="down">${esc(eur.format(-d))} unter dem Beschluss</span>`)}}}
  }
 }
 set('pk-grand',eur.format(tot));set('pk-kt',eur.format(tot));set('pk-kb',eur.format(besch));set('pk-kp',eur.format(paid));set('pk-ko',eur.format(tot-paid));set('pk-km',`${miss} / ${ung}`);
}
function csv(){
 const maxL=Math.max(1,...state.projekte.flatMap(pr=>pr.positionen.map(p=>p.lieferanten.length)));
 const head=['Nr','Projekt','Unterpunkt','Menge'];for(let i=1;i<=maxL;i++)head.push(`Lieferant ${i}`,`Preis ${i} €`);
 head.push('Günstigster','Summe €','Status','Beschlossen €','Beschlossen am','Geprüft','Notiz');
 const lines=[head.map(csvQ).join(';')];
 state.projekte.forEach((pr,i)=>{
  pr.positionen.forEach(p=>{const b=best(p),bb=p.beschluss,r=[i+1,pr.name,p.text,p.menge==null?'':qty.format(p.menge)];
   for(let k=0;k<maxL;k++){const l=p.lieferanten[k];r.push(l?l.name:'',l?csvN(l.preis):'')}
   r.push(b?b.name:'',b?csvN(posSum(p)):'',(STATUS.find(s=>s[0]===p.status)||['',''])[1],bb?csvN(bb.betrag):'',bb?fmtDate(bb.datum):'',bb?(bb.geprueft?'ja':'nein'):'',p.notiz);lines.push(r.map(csvQ).join(';'))});
  const r=['',pr.name+' – Projektkosten','',''];for(let k=0;k<maxL;k++)r.push('','');r.push('',csvN(projSum(pr)),'',csvN(projBesch(pr)),'','','');lines.push(r.map(csvQ).join(';'));
 });
 return '﻿'+lines.join('\r\n');
}
function ctx(t){const pos=t.closest('.pos');if(!pos)return {};const pr=findProj(pos.dataset.p),p=pr&&pr.positionen.find(x=>x.id===pos.dataset.i);const lr=t.closest('.lrow'),l=lr&&p?p.lieferanten.find(x=>x.id===lr.dataset.l):null;return {pr,p,l}}
function onInput(e){
 const t=e.target,f=t.dataset.f;if(!f)return;const {p,l}=ctx(t);if(!p)return;
 if(l){if(f==='preis')l.preis=parseNum(t.value);else l.name=t.value}
 else if(f==='menge')p.menge=parseNum(t.value);
 else if(f==='text'||f==='notiz')p[f]=t.value;
 else if(f==='status'){p.status=t.value;t.className='s-'+t.value}
 else if(f.startsWith('b-')&&p.beschluss){const b=p.beschluss;
  if(f==='b-betrag')b.betrag=parseNum(t.value);else if(f==='b-datum')b.datum=t.value;else if(f==='b-lief')b.lieferant=t.value;else if(f==='b-pdatum')b.pdatum=t.value;else if(f==='b-pnotiz')b.pnotiz=t.value;
  else if(f==='b-geprueft'){b.geprueft=t.checked;if(t.checked&&!b.pdatum){b.pdatum=today();const d=t.closest('.besch').querySelector('[data-f=b-pdatum]');if(d)d.value=b.pdatum}t.closest('.check').classList.toggle('done',t.checked)}}
 save();refresh();
}
function onChange(e){
 const t=e.target,f=t.dataset.f;if(!f)return;const {p,l}=ctx(t);if(!p)return;
 if(l&&f==='preis')t.value=l.preis==null?'':dec.format(l.preis);
 if(f==='menge')t.value=p.menge==null?'':qty.format(p.menge);
 if(f==='b-betrag'&&p.beschluss)t.value=p.beschluss.betrag==null?'':dec.format(p.beschluss.betrag);
 if(f==='name'&&l){const o=t.closest('.pos').querySelector(`[data-f=b-lief] option[value="${l.id}"]`);if(o)o.textContent=l.name||('Lieferant '+(p.lieferanten.indexOf(l)+1))}
 if(f==='status'){if(p.status==='beschlossen'){if(!p.beschluss){const b=best(p);p.beschluss={betrag:b?posSum(p):null,datum:today(),lieferant:b?b.id:'',geprueft:false,pdatum:'',pnotiz:''}}ui.besch[p.id]=true;saveUi()}save();render()}
 else save();
}
async function onClick(e){
 const b=e.target.closest('[data-act]');if(!b||b.disabled||!root.contains(b))return;
 const act=b.dataset.act,sec=b.closest('.proj'),pr=sec&&findProj(sec.dataset.p),L=state.projekte,{p}=ctx(b);
 const done=()=>{save();render();notify(root)};
 if(act==='toggle'){if(e.target.closest('button'))return;ui.closed[pr.id]=!ui.closed[pr.id];saveUi();sec.classList.toggle('closed');return}
 if(act==='toggle-besch'){ui.besch[p.id]=!ui.besch[p.id];saveUi();b.closest('.besch').classList.toggle('zu');return}
 if(act==='add-pos'){const n={id:uid(),text:'',menge:1,status:'idee',notiz:'',beschluss:null,lieferanten:[{id:uid(),name:'',preis:null}]};pr.positionen.push(n);done();const r=root.querySelector(`.pos[data-i="${n.id}"] input`);if(r)r.focus();return}
 if(act==='del-pos'){const i=pr.positionen.indexOf(p),[old]=pr.positionen.splice(i,1);done();toast(`„${old.text||'Unterpunkt'}“ gelöscht`,()=>{pr.positionen.splice(i,0,old);done()});return}
 if(act==='add-lief'){const l={id:uid(),name:'',preis:null};p.lieferanten.push(l);done();const r=root.querySelector(`#pk-lr-${l.id} input`);if(r)r.focus();return}
 if(act==='del-lief'){const lr=b.closest('.lrow'),i=p.lieferanten.findIndex(x=>x.id===lr.dataset.l),[old]=p.lieferanten.splice(i,1);done();toast(`Lieferant „${old.name||'L'+(i+1)}“ entfernt`,()=>{p.lieferanten.splice(i,0,old);done()});return}
 if(act==='up'||act==='down'){const i=L.indexOf(pr),j=act==='up'?i-1:i+1;if(j<0||j>=L.length)return;[L[i],L[j]]=[L[j],L[i]];done();return}
 if(act==='rename'){const v=await dialog({title:'Projekt umbenennen',input:pr.name,ok:'Speichern'});if(v&&v.trim()){pr.name=v.trim();done()}return}
 if(act==='del-proj'){const ok=await dialog({title:'Projekt löschen',text:`„${pr.name}“ mit ${pr.positionen.length} Unterpunkten wirklich löschen?`,ok:'Löschen',danger:true});if(ok){const i=L.indexOf(pr);L.splice(i,1);done();toast(`Projekt „${pr.name}“ gelöscht`,()=>{L.splice(i,0,pr);done()})}return}
 if(act==='add-proj'){const v=await dialog({title:'Neues Projekt',text:'Name des Projekts:',input:'',ok:'Anlegen'});if(v&&v.trim()){const n={id:uid(),name:v.trim(),positionen:[]};L.push(n);done();const s=root.querySelector(`.proj[data-p="${n.id}"]`);if(s)s.scrollIntoView({behavior:'smooth',block:'center'})}return}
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
let state,root;
function migrate(d){
 if(!d||!Array.isArray(d.eintraege))d={stand:0,eintraege:[],anmerkungen:[],listen:null};
 d.anmerkungen=d.anmerkungen||[];d.listen=Object.assign(JSON.parse(JSON.stringify(LISTEN)),d.listen||{});
 for(const x of d.eintraege){x.id=x.id||uid();for(const k of ['datum','text','bereich','kategorie','lieferant','zahlung','beleg','belegNr','eingereicht','erstattetAm','notiz'])if(x[k]==null)x[k]='';if(x.betrag===undefined)x.betrag=null;if(x.erstattet===undefined)x.erstattet=null}
 for(const a of d.anmerkungen){a.id=a.id||uid();a.erledigt=!!a.erledigt}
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
  <div style="overflow-x:auto"><table class="ab-table"><thead><tr><th>Nr.</th><th>Datum</th><th>Beschreibung</th><th class="hm">Bereich / Projekt</th><th class="hm">Lieferant</th><th class="r">Betrag</th><th class="r">Offen</th><th>Status</th></tr></thead><tbody id="ab-body"></tbody><tfoot id="ab-foot"></tfoot></table></div></div>
 <div class="split"><div class="panel"><div class="kx-head"><h3 style="margin:0">Anmerkungen / To-dos</h3><button type="button" class="btn small" data-act="add-an">＋ Anmerkung</button></div><div id="ab-an" style="margin-top:10px"></div></div>
  <div class="panel"><h3>Auswertung nach Bereich / Projekt</h3><div id="ab-ausw"></div><h3 style="margin-top:16px">Nach Jahr</h3><div id="ab-jahr"></div></div></div>
 <details class="panel"><summary style="cursor:pointer;font-weight:bold">Auswahllisten bearbeiten</summary><p class="small">Ein Eintrag pro Zeile. Wird beim Verlassen des Feldes gespeichert.</p>
  <div class="listgrid">${[['bereich','Bereich / Projekt'],['kategorie','Kategorie'],['zahlung','Zahlungsart']].map(([k,t])=>`<div><span class="lbl">${t}</span><textarea class="listen" data-list="${k}">${esc(state.listen[k].join('\n'))}</textarea></div>`).join('')}</div></details>`;
 renderTable();renderSide();
}
function rowHtml(x){
 const s=status(x),open=ui.abOpen===x.id;
 return `<tr class="ab-row${open?' open':''}" data-id="${esc(x.id)}" data-act="open"><td>${nr(x)}</td><td>${esc(fmtDate(x.datum))}</td><td id="ab-t-${esc(x.id)}">${esc(x.text||'(ohne Beschreibung)')}</td><td class="hm">${esc(x.bereich)}</td><td class="hm">${esc(x.lieferant)}</td><td class="r" id="ab-b-${esc(x.id)}">${x.betrag==null?'':esc(eur.format(x.betrag))}</td><td class="r" id="ab-o-${esc(x.id)}">${x.betrag==null?'':esc(eur.format(offen(x)))}</td><td id="ab-s-${esc(x.id)}">${s?`<span class="st st-${s}">${s}</span>`:''}</td></tr>`
 +(open?`<tr class="ab-edit" data-id="${esc(x.id)}"><td colspan="8"><div class="ab-form">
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
  <div class="w2"><span class="lbl">Bemerkung</span><input data-af="notiz" value="${esc(x.notiz)}"></div>
  <div class="acts"><div class="row"><button type="button" class="btn small" data-act="submit-one">Heute eingereicht</button><button type="button" class="btn small green" data-act="refund">Voll erstattet (heute)</button></div><div class="row"><button type="button" class="btn small" data-act="del" style="background:#7a1a1a">Löschen</button><button type="button" class="btn small" data-act="close">Schließen</button></div></div>
 </div></td></tr>`:'');
}
function renderTable(){
 const body=el('ab-body');if(!body)return;const list=filtered();
 body.innerHTML=list.map(rowHtml).join('')||`<tr><td colspan="8" class="empty">${state.eintraege.length?'Keine Ausgabe passt zum Filter.':'Noch keine Ausgaben erfasst – mit „＋ Neue Ausgabe“ beginnen oder eine Sicherung einlesen.'}</td></tr>`;
 const sb=list.reduce((a,x)=>a+(x.betrag||0),0),so=list.reduce((a,x)=>a+offen(x),0);
 el('ab-foot').innerHTML=list.length?`<tr><td colspan="5">${list.length===state.eintraege.length?'Summe':'Summe der gefilterten Ausgaben'} (${list.length})</td><td class="r">${esc(eur.format(sb))}</td><td class="r">${esc(eur.format(so))}</td><td></td></tr>`:'';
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
 if(t.id==='ab-fs'){ui.abStatus=t.value;saveUi();renderTable();return}
 if(t.id==='ab-fb'){ui.abBereich=t.value;saveUi();renderTable();return}
 if(t.dataset.list){state.listen[t.dataset.list]=t.value.split('\n').map(s=>s.trim()).filter(Boolean);save();const k=t.dataset.list;render();const d=root.querySelector('details');if(d)d.open=true;void k;return}
 const f=t.dataset.af;if(f){const x=entry(t);if(x&&(f==='betrag'||f==='erstattet'))t.value=x[f]==null?'':dec.format(x[f]);if(x&&['datum','bereich'].includes(f)){const tr=root.querySelector(`tr.ab-row[data-id="${x.id}"]`);if(tr){tr.children[1].textContent=fmtDate(x.datum);tr.children[3].textContent=x.bereich}}renderSide()}
}
async function onClick(e){
 const b=e.target.closest('[data-act]');if(!b||!root.contains(b))return;const act=b.dataset.act;
 const done=(table=true)=>{save();if(table)renderTable();renderSide();notify(root)};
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
function csv(){
 const head=['Nr.','Datum','Beschreibung','Bereich / Projekt','Kategorie','Lieferant / Händler','Betrag brutto (€)','Zahlungsart','Beleg vorhanden','Beleg-Ablage / Nr.','Eingereicht am','Erstattet am','Erstattet (€)','Offen (€)','Status','Bemerkung'];
 const lines=[head.map(csvQ).join(';')].concat(state.eintraege.map(x=>[nr(x),fmtDate(x.datum),x.text,x.bereich,x.kategorie,x.lieferant,csvN(x.betrag),x.zahlung,x.beleg,x.belegNr,fmtDate(x.eingereicht),fmtDate(x.erstattetAm),csvN(x.erstattet),x.betrag==null?'':csvN(offen(x)),status(x),x.notiz].map(csvQ).join(';')));
 const E=state.eintraege;lines.push(['','','Summe','','','',csvN(E.reduce((a,x)=>a+(x.betrag||0),0)),'','','','','',csvN(E.reduce((a,x)=>a+(x.erstattet||0),0)),csvN(E.reduce((a,x)=>a+offen(x),0)),'',''].map(csvQ).join(';'));
 return '﻿'+lines.join('\r\n');
}
function bind(){const r=el('abApp');if(!r||r.dataset.bound)return;r.dataset.bound='1';r.addEventListener('input',onInput);r.addEventListener('change',onChange);r.addEventListener('click',onClick)}
return {render:()=>{bind();render()},get:()=>JSON.parse(JSON.stringify(state)),set:d=>{state=migrate(JSON.parse(JSON.stringify(d)));save();render();if(root)notify(root)},hydrate:d=>{state=migrate(d);render()},data:()=>state};
})();

/* ---------- Reiter ---------- */
const OWN=['projektkosten','abrechnung'];
function show(tab){for(const id of OWN){const s=el(id);if(s)s.classList.toggle('hidden',id!==tab)}if(tab==='projektkosten')PK.render();if(tab==='abrechnung')AB.render()}
document.querySelectorAll('main > nav [data-tab]').forEach(b=>b.addEventListener('click',()=>{const t=b.dataset.tab;if(OWN.includes(t)){b.classList.add('active');document.querySelectorAll('main > nav [data-tab]').forEach(x=>x.classList.toggle('active',x===b))}show(OWN.includes(t)?t:null)}));
PK.render();AB.render();
window.pkApi={hydrate:PK.hydrate,render:PK.render,data:PK.data};
window.abApi={hydrate:AB.hydrate,render:AB.render,data:AB.data};
})();
