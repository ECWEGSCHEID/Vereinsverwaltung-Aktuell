// Tests für ecwSicherungsstatus mit nachgebauter Datenbank und Google-Cloud-Antworten.
// Aufruf: node functions/test/sicherung.js
const Module=require('module'),assert=require('assert'),path=require('path');
const users={ADMIN:{admin:true},MEMBER:{admin:false}};
class HttpsError extends Error{constructor(code,msg){super(msg);this.code=code}}
const db={doc:p=>({p}),getAll:async(...r)=>r.map(x=>({data:()=>users[x.p.split('/')[1]]}))};
const mocks={'firebase-admin/app':{applicationDefault:()=>({getAccessToken:async()=>({access_token:'t'})})},
 'firebase-admin/firestore':{getFirestore:()=>db},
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
 console.log('Sicherungsstatus: alle Tests bestanden');
})().catch(e=>{console.error(e);process.exit(1)});
