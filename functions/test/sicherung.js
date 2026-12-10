// Tests für ecwSicherungsstatus mit nachgebauter Datenbank und Google-Cloud-Antwort.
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
const antwort=(status,body)=>async()=>({status,ok:status<300,json:async()=>body});
(async()=>{
 const fetchOk=async url=>url.includes('/backups')&&!url.includes('Schedules')
  ?{status:200,ok:true,json:async()=>({backups:[{state:'READY',snapshotTime:'2026-12-06T03:00:00Z',expireTime:'2027-01-31T03:00:00Z'},{state:'READY',snapshotTime:'2026-12-13T03:00:00Z',expireTime:'2027-02-07T03:00:00Z'},{state:'CREATING',snapshotTime:'2026-12-20T03:00:00Z'}]})}
  :{status:200,ok:true,json:async()=>({backupSchedules:[{weeklyRecurrence:{day:'SUNDAY'},retention:'4838400s'}]})};
 const r=await _test.status({auth:{uid:'ADMIN'}},{fetch:fetchOk,token:'t'});
 assert.strictEqual(r.anzahl,2);assert.strictEqual(r.letzte.zeit,'2026-12-13T03:00:00Z');assert.strictEqual(r.inArbeit,true);
 assert.deepStrictEqual(r.zeitplan,[{rhythmus:'wöchentlich',tag:'SUNDAY',aufbewahrung:'4838400s'}]);
 // keine Sicherung vorhanden
 const leer=await _test.status({auth:{uid:'ADMIN'}},{fetch:async()=>({status:200,ok:true,json:async()=>({})}),token:'t'});
 assert.strictEqual(leer.letzte,null);assert.strictEqual(leer.anzahl,0);
 // nur Administratoren
 await assert.rejects(_test.status({auth:{uid:'MEMBER'}},{fetch:fetchOk,token:'t'}),e=>e.code==='permission-denied');
 await assert.rejects(_test.status({},{fetch:fetchOk,token:'t'}),e=>e.code==='unauthenticated');
 // fehlende IAM-Rolle verständlich melden
 await assert.rejects(_test.status({auth:{uid:'ADMIN'}},{fetch:antwort(403,{}),token:'t'}),e=>e.code==='permission-denied'&&/Backups Viewer/.test(e.message));
 console.log('Sicherungsstatus: alle Tests bestanden');
})().catch(e=>{console.error(e);process.exit(1)});
