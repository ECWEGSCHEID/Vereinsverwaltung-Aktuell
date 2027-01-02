// Tests für ecwSicherungsstatus mit nachgebauter Datenbank und Google-Cloud-Antworten.
// Aufruf: node functions/test/sicherung.js
const Module=require('module'),assert=require('assert'),path=require('path');
const users={ADMIN:{admin:true},MEMBER:{admin:false}};
class TS{constructor(s,n){this.seconds=s;this.nanoseconds=n}}class GP{constructor(a,b){this.latitude=a;this.longitude=b}}
class HttpsError extends Error{constructor(code,msg){super(msg);this.code=code}}
const db={doc:p=>({p}),getAll:async(...r)=>r.map(x=>({data:()=>users[x.p.split('/')[1]]}))};
const mocks={'firebase-admin/app':{applicationDefault:()=>({getAccessToken:async()=>({access_token:'t'})})},
 'firebase-admin/firestore':{getFirestore:()=>db,Timestamp:TS,GeoPoint:GP},
 'firebase-functions/v2/https':{HttpsError,onCall:(o,f)=>f}};
const orig=Module._load;Module._load=function(r,...a){return mocks[r]??orig.call(this,r,...a)};
const {_test}=require(path.join(__dirname,'..','sicherung.js'));
const ok=b=>({status:200,ok:true,json:async()=>b});
const prefixes=['Automatisch/2026-11-29_02-00-19_05724f19/','Automatisch/2026-12-06_02-00-28_a87fc29e/','Automatisch/2026-11-22_02-00-17_a5f7b656/'];
(async()=>{
 // Export vorhanden, Firestore-Sicherungen ohne Berechtigung -> nur Export
 let r=await _test.status({auth:{uid:'ADMIN'}},{token:'t',fetch:async u=>u.includes('storage.googleapis')?ok({prefixes}):{status:403,ok:false}});
 assert.strictEqual(r.anzahl,3);assert.strictEqual(r.letzte.zeit,'2026-12-06T02:00:28Z');assert.match(r.zeitplan[0].rhythmus,/wöchentlich/);
 // Export und Firestore-Sicherungen -> neueste gewinnt
 r=await _test.status({auth:{uid:'ADMIN'}},{token:'t',fetch:async u=>u.includes('storage.googleapis')?ok({prefixes}):u.includes('backupSchedules')?ok({backupSchedules:[{dailyRecurrence:{}}]}):ok({backups:[{state:'READY',snapshotTime:'2026-12-09T05:00:00Z'}]})});
 assert.strictEqual(r.letzte.zeit,'2026-12-09T05:00:00Z');assert.strictEqual(r.anzahl,4);
 // nichts vorhanden
 r=await _test.status({auth:{uid:'ADMIN'}},{token:'t',fetch:async()=>ok({})});
 assert.strictEqual(r.letzte,null);assert.strictEqual(r.anzahl,0);
 // Bucket nicht lesbar -> verständliche Meldung
 await assert.rejects(_test.status({auth:{uid:'ADMIN'}},{token:'t',fetch:async()=>({status:403,ok:false})}),e=>e.code==='permission-denied');
 // nur Administratoren
 await assert.rejects(_test.status({auth:{uid:'MEMBER'}},{token:'t',fetch:async()=>ok({})}),e=>e.code==='permission-denied');
 await assert.rejects(_test.status({},{token:'t',fetch:async()=>ok({})}),e=>e.code==='unauthenticated');
 // ecwSicherungDaten: nachgebaute Datenbank
 const S=new Map(),log=[];for(let i=0;i<120;i++)S.set('reservierungBuchungstage/2027-'+String(i).padStart(3,'0'),{list:[{id:i}],zeit:new TS(i,5)});
 S.set('finanzen/archiv-2025',{data:'alt'});
 const ref=p=>({path:p,set:async d=>S.set(p,d),create:async d=>{if(S.has(p))throw Object.assign(Error('exists'),{code:6});S.set(p,d)},get(){}});
 const db2={doc:ref,collection:c=>({add:async d=>log.push(d),orderBy:()=>{let n=0,a='';const q={limit:x=>(n=x,q),startAfter:x=>(a=x,q),get:async()=>({docs:[...S.keys()].filter(k=>k.startsWith(c+'/')&&k.slice(c.length+1)>a).sort().slice(0,n).map(k=>({id:k.slice(c.length+1),data:()=>S.get(k)}))})};return q}})};
 const ruf=(uid,data)=>_test.daten({auth:uid?{uid}:undefined,data},{db:db2});
 for(const u of ['MEMBER',null])for(const a of ['export','restore'])await assert.rejects(ruf(u,{action:a,sammlung:'reservierungBuchungstage',documents:[{path:'news/x',data:{}}]}),e=>/permission-denied|unauthenticated/.test(e.code));
 r=await ruf('ADMIN',{action:'export',sammlung:'reservierungBuchungstage'});assert.strictEqual(r.documents.length,120);assert.strictEqual(r.weiter,'');
 assert.deepStrictEqual(r.documents[3].data.zeit,{__ecwType:'timestamp',seconds:3,nanoseconds:5});
 // große Bestände: seitenweise, nichts doppelt, nichts verloren
 for(let i=0;i<9;i++)S.set('reservierungMigration/g'+i,{t:'x'.repeat(900000)});
 let alle=[],nach='',runden=0;do{r=await ruf('ADMIN',{action:'export',sammlung:'reservierungMigration',nach});alle.push(...r.documents.map(d=>d.path));nach=r.weiter;assert(JSON.stringify(r).length<6e6);runden++}while(nach&&runden<9);
 assert.strictEqual(alle.length,9);assert.strictEqual(new Set(alle).size,9);assert(runden>1);
 await assert.rejects(ruf('ADMIN',{action:'export',sammlung:'anmeldeRueckkehr'}),e=>e.code==='invalid-argument');
 // Wiederherstellen: Zeitstempel bleiben, Finanzarchiv wird nicht überschrieben, fremde Pfade abgelehnt
 r=await ruf('ADMIN',{action:'restore',documents:[{path:'schussbewertung/spiel-1',data:{updatedAt:{__ecwType:'timestamp',seconds:7,nanoseconds:0}}},{path:'finanzen/archiv-2025',data:{data:'neu'}},{path:'finanzen/archiv-2024',data:{data:'neu'}},{path:'ergebnisdateien/result-1/blocks/0',data:{data:'x'}}]});
 assert.deepStrictEqual(r.ergebnisse.map(x=>x.ok),[true,false,true,true]);assert(S.get('schussbewertung/spiel-1').updatedAt instanceof TS);assert.strictEqual(S.get('finanzen/archiv-2025').data,'alt');
 assert.strictEqual(log.length,1);assert.strictEqual(log[0].von,'ADMIN');assert.strictEqual(log[0].abgelehnt.length,1);
 for(const p of ['anmeldeRueckkehr/x','users','users/a/b/c','../users/x','news/../x','news/',5])await assert.rejects(ruf('ADMIN',{action:'restore',documents:[{path:p,data:{}}]}),e=>e.code==='invalid-argument');
 await assert.rejects(ruf('ADMIN',{action:'restore',documents:[{path:'users/ADMIN',data:{admin:false}}]}),e=>e.code==='failed-precondition');
 await assert.rejects(ruf('ADMIN',{action:'restore',documents:Array(51).fill({path:'news/x',data:{}})}),e=>e.code==='invalid-argument');
 // Der Server kennt alle Bereiche, die die Vereinsverwaltung sichert
 const hp=require('fs').readFileSync(path.join(__dirname,'..','..','ecw-hauptprogramm-v2956.js'),'utf8').match(/APP_BACKUP_COLLECTIONS=\[([\s\S]*?)\];/)[1];
 for(const [,n] of hp.matchAll(/'(\w+)'/g))assert(_test.BEREICHE.has(n),'Bereich fehlt am Server: '+n);
 console.log('Sicherungsstatus: alle Tests bestanden');
})().catch(e=>{console.error(e);process.exit(1)});
