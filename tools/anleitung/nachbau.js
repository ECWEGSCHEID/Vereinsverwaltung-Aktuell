/* Nachbau von Firebase im Speicher – NUR für die Bildschirmfotos der Bedienungsanleitung (bilder.py).
   Wird in keiner Seite der Vereinsverwaltung geladen und hat keine Verbindung zur echten Datenbank. */
(function(){
if(window.__fs)return;
class TS{constructor(s,n){this.seconds=s;this.nanoseconds=n||0}toDate(){return new Date(this.seconds*1000)}toMillis(){return this.seconds*1000}static now(){return new TS(Date.now()/1000|0)}static fromDate(d){return new TS(d/1000|0)}static fromMillis(m){return new TS(m/1000|0)}}
let root=null;try{root=(window.top&&window.top.__fsStore)||(window.opener&&window.opener.__fsStore)}catch(e){}
const store=window.__fsStore=root||{docs:{},subs:new Set()};
function FVc(){};const mf=o=>Object.assign(new FVc(),o);const SV=mf({__sv:1}),DEL=mf({__del:1});
const fix=v=>{if(v===null||typeof v!=='object')return v;if(v.__sv)return TS.now();if('seconds'in v&&'nanoseconds'in v)return new TS(v.seconds,v.nanoseconds);if(v instanceof Date||Object.prototype.toString.call(v)==='[object Date]')return TS.fromDate(v);if(Array.isArray(v))return Array.from(v,fix);const o={};for(const k in v)if(v[k]!==undefined)o[k]=fix(v[k]);return o};
// Wie das echte Firebase: Objekte aus einem anderen Fenster (iframe) und Listen direkt in Listen werden abgelehnt
const pruef=(v,liste)=>{if(v===null||typeof v!=='object')return;if(Array.isArray(v)){if(liste)throw Error('Nested arrays are not supported');v.forEach(x=>pruef(x,true));return}
if(v instanceof FVc||v instanceof TS||v instanceof Date||v.toMillis)return;const p=Object.getPrototypeOf(v);if(p!==Object.prototype&&p!==null)throw Error('Function DocumentReference.set() called with invalid data. Data must be an object, but it was: a custom Object object');for(const k in v)pruef(v[k])};
const setPath=(o,p,v)=>{const a=p.split('.');let x=o;while(a.length>1){const k=a.shift();x=x[k]=x[k]&&typeof x[k]==='object'?x[k]:{}}if(v&&v.__del)delete x[a[0]];else if(v&&v.__un)x[a[0]]=[...(x[a[0]]||[]),...v.__un];else if(v&&v.__inc)x[a[0]]=(x[a[0]]||0)+v.__inc;else x[a[0]]=fix(v)};
if(!root){for(const p in (window.__SEED||{}))if(/^(technik|sensors|statistik)/.test(p)){const d=window.__SEED[p];for(const k of ['updatedAt','zuletztAktiv'])if(d[k])d[k]={seconds:(Date.now()/1000|0)-20,nanoseconds:0}}for(const p in (window.__SEED||{}))store.docs[p]=window.__SEED[p]}
const fire=()=>setTimeout(()=>store.subs.forEach(f=>{try{f()}catch(e){}}),0);
const meta={fromCache:false,hasPendingWrites:false};
class Snap{constructor(ref,d,q){this.ref=ref;this.id=ref.id;this._d=d;this._q=q;this.metadata=meta;const has=d!==undefined;this.exists=ref._m?(()=>has):has}data(){return this._d===undefined?undefined:fix(this._d)}get(k){return k.split('.').reduce((a,b)=>a?.[b],this.data())}}
class QS{constructor(docs){this.docs=docs;this.size=docs.length;this.empty=!docs.length;this.metadata=meta}forEach(f){this.docs.forEach(f)}docChanges(){return this.docs.map((d,i)=>({type:'added',doc:d,newIndex:i,oldIndex:-1}))}}
const val=v=>v&&v.toMillis?v.toMillis():v;
class Q{constructor(path,cs,m){this.path=path;this.id=path.split('/').pop();this.cs=cs||[];this._m=m}
_add(c){return new Q(this.path,[...this.cs,c],this._m)}
where(f,o,v){return this._add({t:'w',f,o,v})}orderBy(f,d){return this._add({t:'o',f,d})}limit(n){return this._add({t:'l',n})}startAfter(){return this}
_get(){const pre=this.path+'/';let r=Object.keys(store.docs).filter(p=>p.startsWith(pre)&&!p.slice(pre.length).includes('/')).sort().map(p=>new Snap(new D(p,this._m),store.docs[p]));
for(const c of this.cs){if(c.t==='w')r=r.filter(s=>{const a=val(c.f==='__name__'?s.id:s.get(c.f)),b=val(c.v);return{'==':a===b,'!=':a!==b,'>':a>b,'>=':a>=b,'<':a<b,'<=':a<=b,'in':Array.isArray(b)&&b.includes(a),'array-contains':Array.isArray(a)&&a.includes(b)}[c.o]});
if(c.t==='o')r.sort((x,y)=>{const a=val(x.get(c.f)),b=val(y.get(c.f));return(a<b?-1:a>b?1:0)*(c.d==='desc'?-1:1)});if(c.t==='l')r=r.slice(0,c.n)}return new QS(r)}
async get(){return this._get()}
onSnapshot(...a){let f=a.find(x=>typeof x==='function')||a.find(x=>x&&x.next)?.next;const g=()=>f(this._get());store.subs.add(g);setTimeout(g,0);return()=>store.subs.delete(g)}
doc(id){return new D(this.path+'/'+(id===undefined?Array.from({length:20},()=>'ABCDEFGHJKabcdefghjk23456789'[Math.random()*28|0]).join(''):id),this._m)}
async add(d){const r=this.doc();await r.set(d);return r}}
class D{constructor(path,m){this.path=path;this.id=path.split('/').pop();this._m=m}
get parent(){return new Q(this.path.split('/').slice(0,-1).join('/'),[],this._m)}
async get(){return new Snap(this,store.docs[this.path])}
async set(d,o){pruef(d);if(o&&(o.merge||o.mergeFields)){const x=fix(store.docs[this.path]||{});for(const k in d)setPath(x,k,d[k]);store.docs[this.path]=x}else store.docs[this.path]=fix(d);fire()}
async update(d){pruef(d);const x=fix(store.docs[this.path]||{});for(const k in d)setPath(x,k,d[k]);store.docs[this.path]=x;fire()}
async delete(){delete store.docs[this.path];fire()}
collection(n){return new Q(this.path+'/'+n,[],this._m)}
onSnapshot(...a){let f=a.find(x=>typeof x==='function')||a.find(x=>x&&x.next)?.next;const g=()=>f(new Snap(this,store.docs[this.path]));store.subs.add(g);setTimeout(g,0);return()=>store.subs.delete(g)}}
class Batch{constructor(){this.q=[]}set(r,d,o){this.q.push(()=>r.set(d,o));return this}update(r,d){this.q.push(()=>r.update(d));return this}delete(r){this.q.push(()=>r.delete());return this}async commit(){for(const f of this.q)await f()}async get(r){return r.get()}}
const mkdb=m=>({_m:m,collection:n=>new Q(n,[],m),doc:p=>new D(p,m),batch:()=>new Batch(),async runTransaction(f){const b=new Batch();const r=await f(b);await b.commit();return r},settings(){},enablePersistence:async()=>{},enableNetwork:async()=>{},disableNetwork:async()=>{},app:{}});
const FV=Object.assign(FVc,{serverTimestamp:()=>SV,delete:()=>DEL,arrayUnion:(...a)=>mf({__un:a}),increment:n=>mf({__inc:n})});
const users=window.__USERS||{};
const mkauth=()=>{const u=users[window.__ROLE||'admin'];const cbs=new Set();const a={currentUser:u?{...u,getIdToken:async()=>'x',getIdTokenResult:async()=>({claims:{},token:'x'}),reload:async()=>{},providerData:[{providerId:'password'}]}:null,
onAuthStateChanged(f){f=f.next||f;cbs.add(f);setTimeout(()=>f(a.currentUser),10);return()=>cbs.delete(f)},onIdTokenChanged(f){return a.onAuthStateChanged(f)},setPersistence:async()=>{},authStateReady:async()=>{},signOut:async()=>{a.currentUser=null;cbs.forEach(f=>f(null))},signInWithEmailAndPassword:async()=>({user:a.currentUser}),useDeviceLanguage(){},languageCode:'de'};return a};
const callable=name=>async d=>({data:(window.__FN&&window.__FN[name]?await window.__FN[name](d):{ok:true})});
// REST
const enc=v=>{if(v===null||v===undefined)return{nullValue:null};if(typeof v==='boolean')return{booleanValue:v};if(typeof v==='number')return Number.isInteger(v)?{integerValue:String(v)}:{doubleValue:v};if(typeof v==='string')return{stringValue:v};if(v.toMillis)return{timestampValue:v.toDate().toISOString()};if(Array.isArray(v))return{arrayValue:{values:v.map(enc)}};return{mapValue:{fields:Object.fromEntries(Object.entries(v).map(([k,x])=>[k,enc(x)]))}}};
const of=window.fetch.bind(window);
window.fetch=async function(u,o){const s=String(u&&u.url||u);const m=s.match(/firestore\.googleapis\.com\/v1\/projects\/[^/]+\/databases\/[^/]+\/documents\/([^?]+)/);
if(m){const p=decodeURIComponent(m[1]);const J=(b,st)=>new Response(JSON.stringify(b),{status:st||200,headers:{'content-type':'application/json'}});
if(p.split('/').length%2===0){const d=store.docs[p];return d?J({name:'x/'+p,fields:enc(fix(d)).mapValue.fields}):J({error:{message:'nf'}},404)}
return J({documents:new Q(p)._get().docs.map(x=>({name:'x/'+p+'/'+x.id,fields:enc(x.data()).mapValue.fields}))})}
return of(u,o)};
// Sicherung über den Server (functions/sicherung.js) und Dateispeicher
const dek=v=>v===null||typeof v!=='object'?v:Array.isArray(v)?v.map(dek):v.__ecwType==='timestamp'?new TS(v.seconds,v.nanoseconds):Object.fromEntries(Object.entries(v).map(([k,x])=>[k,dek(x)]));
const kod=v=>v===null||typeof v!=='object'?v:Array.isArray(v)?v.map(kod):'seconds'in v&&'nanoseconds'in v?{__ecwType:'timestamp',seconds:v.seconds,nanoseconds:v.nanoseconds}:Object.fromEntries(Object.entries(v).map(([k,x])=>[k,kod(x)]));
store.dateien=store.dateien||{};
const speicher={ref:p=>({getMetadata:async()=>{if(!store.dateien[p])throw Object.assign(Error('fehlt'),{code:'storage/object-not-found'});return{}},getDownloadURL:async()=>{if(!store.dateien[p])throw Object.assign(Error('fehlt'),{code:'storage/object-not-found'});return URL.createObjectURL(store.dateien[p])},put:async b=>{store.dateien[p]=b}})};
window.__FN={ecwSicherungDaten:async d=>{if(d.action==='export')return{documents:Object.keys(store.docs).filter(p=>p.startsWith(d.sammlung+'/')).sort().map(path=>({path,data:kod(fix(store.docs[path]))})),weiter:''};store.serverSchreiben=(store.serverSchreiben||0)+1;return{ergebnisse:d.documents.map(x=>{store.docs[x.path]=fix(dek(x.data));fire();return{path:x.path,ok:true}})}},ecwBahnreservierung:async d=>{const m=window.__ROLE==='member',w=window.__ROLE==='wb';if(d.action==='bookingOptions')return{owner:'Muster Max',players:(window.__SEED['appSettings/playerList'].players),chooseBooker:w};if(d.action==='list')return{canBook:d.view!=='spiele'&&d.date>='2026-12-25',admin:window.__ROLE==='admin',bookings:window.__SEED['nachbau/buchungen'].list.filter(b=>b.date===d.date).map((b,i)=>({...b,id:(i+'a'.repeat(64)).slice(0,64),own:m&&b.bookedBy==='Muster Max'}))};return{ok:true}},ecwSicherungsstatus:async()=>({ok:true,letzte:'2026-12-20T03:00:00Z'}),ecwQrAnmeldung:async()=>({id:'ABCDEFGHJKabcdefghjk',ok:true})};
class GP{};class BL{};window.__fs={GP,BL,TS,FV,Q,D,Batch,mkdb,mkauth,callable,users,speicher};
})();
