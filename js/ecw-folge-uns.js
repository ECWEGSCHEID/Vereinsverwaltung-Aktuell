/* „Folge uns“ – Facebook und Instagram des Vereins (V3.1.333)
   Kleine QR-Codes für Start- und Ergebnislisten. Die Codes sind fertig berechnet: Ändert sich eine Adresse,
   müssen „url“, „n“ und „d“ hier und die Bilder assets/folge-uns-*.webp neu erzeugt werden.
   d = schwarze Striche „Spalte,Zeile,Länge“, n = Felder je Seite. */
(function(){'use strict';
const KANAL=[
 {name:'Facebook',url:'https://www.facebook.com/share/1FvLYMHoPU/',n:29,d:'0,0,7 8,0,1 11,0,2 14,0,2 18,0,1 22,0,7 0,1,1 6,1,1 8,1,3 13,1,1 16,1,2 19,1,1 22,1,1 28,1,1 0,2,1 2,2,3 6,2,1 8,2,2 11,2,1 13,2,4 22,2,1 24,2,3 28,2,1 0,3,1 2,3,3 6,3,1 11,3,1 15,3,1 17,3,1 20,3,1 22,3,1 24,3,3 28,3,1 0,4,1 2,4,3 6,4,1 8,4,1 12,4,5 18,4,2 22,4,1 24,4,3 28,4,1 0,5,1 6,5,1 9,5,1 11,5,1 16,5,2 22,5,1 28,5,1 0,6,7 8,6,1 10,6,1 12,6,1 14,6,1 16,6,1 18,6,1 20,6,1 22,6,7 9,7,2 13,7,2 16,7,1 0,8,1 3,8,7 11,8,1 14,8,1 16,8,3 21,8,1 24,8,1 26,8,3 0,9,1 3,9,1 8,9,3 12,9,3 17,9,4 23,9,2 26,9,2 0,10,2 4,10,5 10,10,2 13,10,1 15,10,1 23,10,1 26,10,1 0,11,3 5,11,1 7,11,5 14,11,2 17,11,1 19,11,1 25,11,1 28,11,1 2,12,2 5,12,5 13,12,1 15,12,1 20,12,1 22,12,2 28,12,1 4,13,1 7,13,1 9,13,2 12,13,2 15,13,2 22,13,1 24,13,5 0,14,2 6,14,1 11,14,1 13,14,1 15,14,9 26,14,1 28,14,1 1,15,1 7,15,2 10,15,2 14,15,2 19,15,1 21,15,4 26,15,1 28,15,1 1,16,1 4,16,1 6,16,1 9,16,1 11,16,1 15,16,1 19,16,2 25,16,1 0,17,1 2,17,2 5,17,1 7,17,2 10,17,3 14,17,1 18,17,3 24,17,1 26,17,2 0,18,4 6,18,1 9,18,2 13,18,1 15,18,1 17,18,3 21,18,2 25,18,1 28,18,1 0,19,2 4,19,1 8,19,6 18,19,1 21,19,6 0,20,4 5,20,2 8,20,1 10,20,1 15,20,1 17,20,1 20,20,8 8,21,4 13,21,4 18,21,1 20,21,1 24,21,2 0,22,7 8,22,1 12,22,2 15,22,6 22,22,1 24,22,2 0,23,1 6,23,1 8,23,1 11,23,1 14,23,2 17,23,1 19,23,2 24,23,1 0,24,1 2,24,3 6,24,1 8,24,1 10,24,1 12,24,3 16,24,1 19,24,7 27,24,1 0,25,1 2,25,3 6,25,1 8,25,1 14,25,2 19,25,1 21,25,1 23,25,1 28,25,1 0,26,1 2,26,3 6,26,1 11,26,2 14,26,2 17,26,3 21,26,1 23,26,2 26,26,3 0,27,1 6,27,1 9,27,1 11,27,2 18,27,1 21,27,3 25,27,2 28,27,1 0,28,7 8,28,1 10,28,3 15,28,1 19,28,2 24,28,2'},
 {name:'Instagram',url:'https://www.instagram.com/ecwegscheid1971/',n:29,d:'0,0,7 8,0,2 12,0,1 16,0,1 18,0,3 22,0,7 0,1,1 6,1,1 8,1,1 10,1,2 16,1,1 20,1,1 22,1,1 28,1,1 0,2,1 2,2,3 6,2,1 9,2,3 13,2,1 16,2,1 18,2,1 20,2,1 22,2,1 24,2,3 28,2,1 0,3,1 2,3,3 6,3,1 8,3,6 17,3,1 19,3,1 22,3,1 24,3,3 28,3,1 0,4,1 2,4,3 6,4,1 11,4,2 15,4,2 19,4,2 22,4,1 24,4,3 28,4,1 0,5,1 6,5,1 9,5,1 11,5,1 13,5,1 17,5,4 22,5,1 28,5,1 0,6,7 8,6,1 10,6,1 12,6,1 14,6,1 16,6,1 18,6,1 20,6,1 22,6,7 8,7,1 10,7,3 16,7,3 0,8,1 2,8,2 5,8,3 9,8,1 16,8,3 22,8,1 25,8,1 27,8,2 1,9,5 11,9,1 13,9,2 16,9,9 28,9,1 3,10,2 6,10,1 12,10,1 14,10,1 17,10,2 22,10,3 26,10,2 1,11,1 3,11,2 7,11,1 9,11,1 13,11,2 16,11,1 18,11,2 21,11,4 28,11,1 3,12,1 6,12,2 10,12,4 17,12,2 25,12,2 0,13,2 4,13,1 9,13,2 12,13,1 15,13,2 19,13,1 22,13,2 26,13,3 1,14,6 11,14,1 14,14,1 17,14,3 21,14,1 23,14,2 26,14,3 4,15,2 7,15,2 10,15,1 14,15,1 19,15,1 21,15,4 27,15,1 2,16,6 9,16,1 11,16,1 13,16,2 18,16,1 21,16,1 24,16,2 27,16,1 1,17,1 4,17,2 8,17,2 11,17,1 13,17,3 20,17,2 23,17,1 25,17,3 0,18,1 2,18,8 12,18,1 15,18,2 20,18,2 23,18,1 26,18,1 2,19,3 8,19,1 11,19,2 15,19,1 17,19,3 21,19,2 26,19,1 1,20,1 6,20,2 10,20,2 17,20,10 8,21,2 11,21,3 16,21,1 18,21,1 20,21,1 24,21,5 0,22,7 8,22,3 12,22,2 16,22,1 19,22,2 22,22,1 24,22,2 27,22,1 0,23,1 6,23,1 8,23,2 12,23,4 18,23,1 20,23,1 24,23,2 0,24,1 2,24,3 6,24,1 10,24,2 15,24,1 17,24,1 20,24,5 26,24,3 0,25,1 2,25,3 6,25,1 8,25,1 10,25,1 12,25,10 24,25,2 28,25,1 0,26,1 2,26,3 6,26,1 8,26,1 11,26,1 13,26,2 17,26,3 21,26,1 23,26,1 26,26,1 28,26,1 0,27,1 6,27,1 10,27,1 12,27,1 14,27,3 20,27,1 23,27,1 25,27,1 27,27,1 0,28,7 8,28,1 10,28,1 14,28,1 18,28,3 25,28,1 27,28,1'}
];
const striche=k=>k.d.split(' ').map(s=>s.split(',').map(Number));
const svg=k=>'data:image/svg+xml,'+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="'+k.n*12+'" height="'+k.n*12+'" viewBox="0 0 '+k.n+' '+k.n+'" shape-rendering="crispEdges"><path fill="#000" d="'+striche(k).map(([x,y,w])=>'M'+x+' '+y+'h'+w+'v1h-'+w+'z').join('')+'"/></svg>');
/* HTML für Druckseiten. mm = Kantenlänge eines Codes, stil = zusätzliche Angaben zur Lage */
function html(mm,stil){
 return '<div class="ecw-folge-uns" style="display:flex;justify-content:center;gap:'+Math.max(4,mm/4)+'mm;break-inside:avoid;page-break-inside:avoid;color:#111;'+(stil||'')+'">'
  +KANAL.map(k=>'<div style="text-align:center;font:bold 7pt Arial,sans-serif;line-height:1.2;width:'+mm+'mm"><img alt="QR-Code '+k.name+'" src="'+svg(k)+'" style="display:block;position:static;width:'+mm+'mm;height:'+mm+'mm;max-width:none;margin:0 0 1mm;padding:0;object-fit:fill">'+k.name+'</div>').join('')+'</div>';
}
/* Für gezeichnete Listen: rechte obere Ecke, feld = Bildpunkte je Feld. Gibt die Breite zurück. */
function zeichnen(ctx,rechts,oben,feld){
 const abstand=feld*8,breite=KANAL.reduce((a,k)=>a+k.n*feld,0)+abstand*(KANAL.length-1);let x=rechts-breite;
 ctx.save();ctx.fillStyle='#000';ctx.font='bold '+feld*5+'px Arial, sans-serif';ctx.textAlign='center';
 for(const k of KANAL){for(const [a,b,w] of striche(k))ctx.fillRect(x+a*feld,oben+b*feld,w*feld,feld);ctx.fillText(k.name,x+k.n*feld/2,oben+(k.n+6)*feld);x+=k.n*feld+abstand;}
 ctx.restore();return breite;
}
/* Für selbst geschriebene PDF-Seiten (Ursprung unten links), groesse in Punkt */
function pdf(rechts,oben,groesse){
 let s='0 g\n',x=rechts-KANAL.length*groesse-(KANAL.length-1)*14;const z=v=>v.toFixed(2);
 for(const k of KANAL){const f=groesse/k.n;for(const [a,b,w] of striche(k))s+=z(x+a*f)+' '+z(oben-(b+1)*f)+' '+z(w*f)+' '+z(f)+' re\n';
  s+='f\nBT /F2 7 Tf '+z(x+groesse/2-k.name.length*1.95)+' '+z(oben-groesse-9)+' Td ('+k.name+') Tj ET\n';x+=groesse+14;}
 return s;
}
window.ecwFolgeUns={kanaele:KANAL.map(k=>({name:k.name,url:k.url})),html,zeichnen,pdf};
})();
