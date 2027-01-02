/* EC Wegscheid – To-do- und Testliste in der Verwaltung am Handy (V3.1.347).
   Gleiche Daten wie am PC (adminChecklists/state), nur für Administratoren. Einlesen aus Dateien und Löschen bleiben am PC. */
(function(){
  'use strict';
  const $=id=>document.getElementById(id);
  const LISTEN={topics:'To-do-Liste',tests:'Testliste'},STATUS=[[0,'Offen'],[2,'Nachprüfung'],[3,'Fertig']];
  const stufe=v=>[2,3].includes(Number(v))?Number(v):0;   // „In Arbeit“ (1) zählt zu „Offen“ wie am PC
  let daten=null,liste='topics',fertigAuf=false,laeuft=false;
  const darf=()=>typeof can==='function'&&can('admin')&&!!currentUser;
  const ref=()=>db.collection('adminChecklists').doc('state');
  const melden=(t,art)=>setStatus('todoStatus',t,art);
  function el(tag,cls,text){const e=document.createElement(tag);if(cls)e.className=cls;if(text!=null)e.textContent=text;return e;}
  const punkte=k=>Array.isArray(daten?.[k])?daten[k]:[];

  async function laden(){
    if(!darf())return;
    melden(daten?'':'Liste wird geladen …');zeichnen();
    try{const s=await ref().get({source:'server'});daten=s.exists?s.data():{topics:[],tests:[]};melden('');zeichnen();}
    catch(e){melden('Die Liste konnte nicht geladen werden. Bitte Internet prüfen und noch einmal öffnen.','err');}
  }
  // Immer auf dem neuesten Stand ändern, damit am PC Eingetragenes nicht verloren geht
  async function aendern(tun,text){
    if(laeuft||!darf())return false;
    laeuft=true;melden('Wird gespeichert …');$('todoView').classList.add('todo-laeuft');
    try{
      daten=await db.runTransaction(async t=>{
        const s=await t.get(ref()),d=s.exists?s.data():{topics:[],tests:[]};
        const neu={...d,[liste]:tun(Array.isArray(d[liste])?d[liste]:[])};t.set(ref(),neu);return neu;
      });
      melden(text,'ok');return true;
    }catch(e){melden(e?.ecw?e.message:'Nicht gespeichert. Bitte Internet prüfen und noch einmal versuchen.','err');return false;}
    finally{laeuft=false;$('todoView').classList.remove('todo-laeuft');zeichnen();}
  }
  function karte(p){
    const k=el('article','todo-karte'),jetzt=stufe(p.status),g=el('div','todo-wahl');k.dataset.status=jetzt;
    k.append(el('b','',p.title));if(p.description)k.append(el('p','',p.description));
    g.setAttribute('role','group');g.setAttribute('aria-label','Status für '+p.title);
    for(const [s,name] of STATUS){const b=el('button',s===jetzt?'an':'',name);b.type='button';b.setAttribute('aria-pressed',String(s===jetzt));
      b.onclick=()=>{if(s!==jetzt)void aendern(l=>{if(!l.some(x=>x.id===p.id))throw Object.assign(Error('Dieser Punkt wurde inzwischen gelöscht.'),{ecw:true});return l.map(x=>x.id===p.id?{...x,status:s}:x);},'Gespeichert: „'+p.title+'“ ist '+(s===3?'fertig':s===2?'zur Nachprüfung':'offen')+'.');};g.append(b);}
    k.append(g);return k;
  }
  function zeichnen(){
    const reiter=$('todoReiter'),box=$('todoPunkte');reiter.replaceChildren();box.replaceChildren();
    for(const [k,name] of Object.entries(LISTEN)){const n=punkte(k).filter(p=>stufe(p.status)!==3).length,b=el('button',k===liste?'an':'',name+(daten?' ('+n+')':''));b.type='button';b.setAttribute('aria-pressed',String(k===liste));
      b.onclick=()=>{liste=k;fertigAuf=false;melden('');zeichnen();};reiter.append(b);}
    $('todoNeu').hidden=!daten;if(!daten)return;
    const alle=punkte(liste),offen=alle.filter(p=>stufe(p.status)!==3),fertig=alle.filter(p=>stufe(p.status)===3);
    if(!offen.length)box.append(el('p','small',alle.length?'Alles erledigt.':'Noch keine Punkte eingetragen.'));
    offen.forEach(p=>box.append(karte(p)));
    if(fertig.length){const d=el('details','todo-fertig');d.open=fertigAuf;d.ontoggle=()=>{fertigAuf=d.open;};d.append(el('summary','','Fertig ('+fertig.length+')'));fertig.forEach(p=>d.append(karte(p)));box.append(d);}
  }
  async function neu(ev){
    ev.preventDefault();const t=$('todoTitel').value.trim(),b=$('todoText').value.trim();if(!t)return;
    const id=crypto.randomUUID?.()||makeId('todo');
    if(await aendern(l=>{if(l.length>=100)throw Object.assign(Error('Die Liste enthält bereits 100 Punkte. Bitte am PC alte Punkte löschen.'),{ecw:true});return [...l,{id,title:t,description:b,status:0}];},'Eingetragen: „'+t+'“.')){$('todoTitel').value='';$('todoText').value='';$('todoNeu').open=false;}
  }
  const css=document.createElement('style');
  css.textContent='.todo-zeile{display:flex;gap:6px}#todoReiter{display:flex;gap:8px;margin-bottom:10px}#todoReiter button,.todo-wahl button{flex:1 1 0;min-width:0;min-height:46px;border:1px solid rgba(255,255,255,.35);border-radius:10px;background:#2a2d33;color:#fff;font-weight:700;padding:6px 4px}'
    +'#todoReiter button.an{background:linear-gradient(135deg,#a30b0b,#6b0000);border-color:#fff}.todo-karte{border:1px solid var(--line);border-left:5px solid #c9463d;border-radius:12px;background:rgba(0,0,0,.3);padding:12px;margin:0 0 10px;overflow-wrap:anywhere}'
    +'.todo-karte[data-status="2"]{border-left-color:#e0a52a}.todo-karte[data-status="3"]{border-left-color:#2f9e44}.todo-karte p{margin:6px 0 0;color:var(--muted);white-space:pre-line}.todo-wahl{display:flex;gap:6px;margin-top:10px}.todo-wahl button{flex:1 1 auto;font-size:.9rem;overflow-wrap:normal;white-space:nowrap}.todo-wahl button.an{background:#e9ecef;color:#111;border-color:#fff}'
    +'#todoNeu,.todo-fertig{margin:0 0 12px}#todoNeu summary,.todo-fertig summary{min-height:44px;display:flex;align-items:center;cursor:pointer;font-weight:800}#todoNeu summary::before{content:"＋";margin-right:8px}.todo-fertig summary::before{content:"▸";margin-right:8px}.todo-fertig[open] summary::before{content:"▾"}#todoNeu textarea{min-height:90px}#todoStatus:empty{display:none}#todoStatus{position:sticky;top:0;z-index:5;background:#202023;border-radius:10px;padding:10px 12px;margin:0 0 10px}.todo-laeuft button{opacity:.6}';
  document.head.append(css);
  $('todoNeuForm').onsubmit=neu;
  $('tileTodo').onclick=()=>{if(darf()){show('todoView');void laden();}};
  window.ecwMobileTodo=laden;   // nach „Zurück“ oder Neuladen erneut füllen
})();
