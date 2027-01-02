(function(){if(window.firebase)return;const F=window.__fs;const apps=[];
const mk=name=>{let au,db=F.mkdb(false);const a={name:name||'[DEFAULT]',options:{},firestore:()=>db,auth:()=>au||(au=F.mkauth()),functions:()=>fn,storage:()=>F.speicher,delete:async()=>{}};apps.push(a);return a};
const fn={httpsCallable:F.callable,useEmulator(){}};
const def=()=>apps.find(a=>a.name==='[DEFAULT]')||apps[0];
const fb=window.firebase={apps,initializeApp:(c,n)=>apps.find(a=>a.name===(n||'[DEFAULT]'))||mk(n),app:n=>n&&typeof n==='string'?apps.find(a=>a.name===n):def(),firestore:()=>def().firestore(),auth:()=>def().auth(),functions:()=>fn,SDK_VERSION:'12'};
fb.firestore.FieldValue=F.FV;fb.firestore.Timestamp=F.TS;fb.firestore.GeoPoint=F.GP;fb.firestore.Blob=F.BL;fb.firestore.DocumentReference=F.D;fb.firestore.Query=F.Q;fb.firestore.CollectionReference={[Symbol.hasInstance]:x=>x instanceof F.Q&&!x.cs.length};fb.firestore.FieldPath={documentId:()=>'__name__'};
fb.auth.Auth={Persistence:{LOCAL:'l',SESSION:'s',NONE:'n'}};fb.auth.EmailAuthProvider={credential:()=>({})};
})();
