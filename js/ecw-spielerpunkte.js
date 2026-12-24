/* EC Wegscheid – Punkte je Spieler aus Turnieren und Meisterschaften (V3.1.282).
   Grundlage ist nur der Terminplaner: die vier Spieler des Termins und das Ergebnis „Platz X von Y“.
   Es wird nichts zusätzlich gespeichert; ändert sich ein Termin, stimmt die Liste sofort wieder.
   Punkte = Teilnehmer − Platz + 1, ohne Obergrenze:  1. von 20 → 20 · 1. von 15 → 15 · 11. von 15 → 5 · 3. von 9 → 7.
   Nur in der Verwaltung sichtbar, nicht am Smartphone der Mitglieder (Entscheidung 24.12.2026).
   Nicht dabei: interne Turniere und Cups – die zählen in der Vereinsrangliste. */
(function(g){
'use strict';
const clean=s=>String(s??'').normalize('NFKC').replace(/\s+/g,' ').trim();
const esc=s=>String(s??'').replace(/[&<>"']/g,m=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[m]));
const deDate=iso=>String(iso).slice(0,10).split('-').reverse().join('.');
const key=n=>clean(n).toLocaleLowerCase('de').split(/[\s,]+/).filter(Boolean).sort().join(' ');   // „Huber Max“ = „Max Huber“
function punkte(platz,von){
  platz=Number(platz);von=Number(von);
  if(!Number.isInteger(platz)||!Number.isInteger(von)||platz<1||von<platz)return null;
  return von-platz+1;
}
function art(x){
  const t=clean(typeof tpEffectiveType==='function'?tpEffectiveType(x):x.type).toLowerCase();
  if(x.internal===true||/intern/.test(t)||/vereinsmeisterschaft/i.test(x.name||''))return '';
  return /meisterschaft/.test(t)?'Meisterschaft':/turnier|extern/.test(t)?'Turnier':'';
}
function spieler(x){
  const out=new Map();
  for(const p of (Array.isArray(x.players)?x.players:[]).slice(0,4)){const n=clean(typeof p==='string'?p:p?.name);if(n&&n.toUpperCase()!=='X'&&!/auswählen/.test(n)&&!out.has(key(n)))out.set(key(n),n);}
  return [...out.values()];
}
const gewertet=termine=>(Array.isArray(termine)?termine:[]).filter(x=>x&&/^\d{4}-\d\d-\d\d/.test(x.date||'')&&Number(x.ergebnis?.platz)>0&&art(x));
function jahre(termine){return [...new Set(gewertet(termine).map(x=>x.date.slice(0,4)))].sort().reverse();}
function auswerten(termine,jahr){
  const je=new Map(),ohneSpieler=[],unklar=[];
  for(const x of gewertet(termine).filter(x=>x.date.startsWith(String(jahr))).sort((a,b)=>a.date.localeCompare(b.date))){
    const p=punkte(x.ergebnis.platz,x.ergebnis.von),namen=spieler(x);
    if(p===null){unklar.push(x);continue;}
    if(!namen.length){ohneSpieler.push(x);continue;}
    for(const n of namen){const k=key(n),e=je.get(k)||{name:n,punkte:0,turniere:0,meisterschaften:0,liste:[]};
      e.punkte+=p;e[art(x)==='Turnier'?'turniere':'meisterschaften']++;
      e.liste.push({date:x.date,name:clean(x.name),art:art(x),platz:Number(x.ergebnis.platz),von:Number(x.ergebnis.von),punkte:p});je.set(k,e);}
  }
  const rang=[...je.values()].sort((a,b)=>b.punkte-a.punkte||a.liste.length-b.liste.length||a.name.localeCompare(b.name,'de'));
  rang.forEach((e,i)=>e.rang=i&&rang[i-1].punkte===e.punkte?rang[i-1].rang:i+1);
  return {rang,ohneSpieler,unklar};
}
function hinweis(titel,l){return l.length?'<div class="ea-sum-warn"><b>'+titel+'</b><ul>'+l.map(x=>'<li>'+esc(deDate(x.date))+' · '+esc(clean(x.name))+'</li>').join('')+'</ul></div>':'';}
function html(termine,jahr){
  const {rang,ohneSpieler,unklar}=auswerten(termine,jahr);
  return '<p class="small">1. Platz = so viele Punkte wie Teilnehmer, jeder weitere Platz 1 Punkt weniger. Gezählt werden die vier Spieler des Termins. Name antippen zeigt die einzelnen Ergebnisse.</p>'
    +(rang.length?'<div class="ea-pkt"><div class="ea-pkt-kopf"><span>Rang</span><span>Spieler</span><span>Turniere</span><span>Meistersch.</span><span>Ø</span><span>Punkte</span></div>'
      +rang.map(e=>'<details><summary><span>'+e.rang+'.</span><span><b>'+esc(e.name)+'</b></span><span>'+e.turniere+'</span><span>'+e.meisterschaften+'</span><span>'+(e.punkte/e.liste.length).toFixed(1).replace('.',',')+'</span><span><b>'+e.punkte+'</b></span></summary><ul>'
        +e.liste.slice().reverse().map(r=>'<li>'+esc(deDate(r.date))+' · '+esc(r.name)+' <span>('+r.art+')</span> · '+r.platz+'. von '+r.von+' → <b>'+r.punkte+' P.</b></li>').join('')+'</ul></details>').join('')+'</div>'
      :'<p class="small">Für '+esc(jahr)+' gibt es noch keine gewerteten Ergebnisse.</p>')
    +hinweis('Nicht gezählt – im Termin sind keine Spieler eingetragen:',ohneSpieler)+hinweis('Nicht gezählt – Anzahl der Teilnehmer fehlt oder passt nicht:',unklar);
}
const CSS='.ea-pkt-kopf,.ea-pkt summary{display:grid;grid-template-columns:44px minmax(110px,1fr) 66px 84px 44px 56px;gap:6px;align-items:center;padding:8px 6px}.ea-pkt-kopf{font-size:.78rem;opacity:.75;border-bottom:1px solid #4a3d42}'
  +'.ea-pkt summary{cursor:pointer;border-bottom:1px solid rgba(255,255,255,.1);list-style:none}.ea-pkt summary::-webkit-details-marker{display:none}.ea-pkt summary:hover,.ea-pkt details[open] summary{background:rgba(255,255,255,.07)}'
  +'.ea-pkt-kopf span:nth-child(n+3),.ea-pkt summary span:nth-child(n+3){text-align:right;font-variant-numeric:tabular-nums;opacity:1;font-size:inherit}.ea-pkt details ul{margin:6px 0 12px;padding-left:62px}'
  +'.ea-sum-warn{margin-top:14px;padding:10px 12px;border-radius:10px;border:1px solid #a97a1f;background:rgba(169,122,31,.18)}'
  +'@media(max-width:560px){.ea-pkt-kopf,.ea-pkt summary{grid-template-columns:32px 1fr 48px}.ea-pkt-kopf span:nth-child(n+3):nth-child(-n+5),.ea-pkt summary span:nth-child(n+3):nth-child(-n+5){display:none}.ea-pkt details ul{padding-left:20px}}';
g.ECWSpielerpunkte={punkte,auswerten,jahre,spieler,art,html,CSS};
})(window);
