
const firebaseConfig = {
  apiKey: "AIzaSyDmK54G30_JK8ma8tJ7YWyza-OrdrUC24I",
  authDomain: "ec-wegscheid-verwaltung-neu.firebaseapp.com",
  projectId: "ec-wegscheid-verwaltung-neu",
  storageBucket: "ec-wegscheid-verwaltung-neu.firebasestorage.app",
  messagingSenderId: "558472054725",
  appId: "1:558472054725:web:10145e2d8d6f168b056dac"
};
let firebaseReady=false, firestoreDb=null, firebaseAuth=null, firebaseAuthUser=null;
let loginPurpose='admin';
let appPermissions={};

// V3.1.209: Kein öffentlicher Anzeigemodus mehr – ohne Anmeldung kein Zugriff auf Informationssystem und Startseite.
// Jedes Gerät meldet sich einmalig an (Konto Informationssystem oder eigenes Konto), die Anmeldung bleibt gespeichert.
const ECW_PUBLIC_WHITEBOARD=false;
function isPublicWhiteboardMode(){return ECW_PUBLIC_WHITEBOARD===true;}
const APP_PERMISSIONS={vs:'Versammlungen und Arbeitseinsätze bearbeiten',heizung:'Heizung steuern (Aktivität Halle)',werbung:'Werbung auf StockTV (Bilder/Videos verwalten, ein/aus)',tp:'Turnierplaner bearbeiten',tv:'Turnierverwaltung bearbeiten',jm:'Ziel Jahresmeisterschaft – Mobil eingeben',tw:'Turnierwirtschaftlichkeit bearbeiten',fi:'Finanzverwaltung (Kassabuch, Jahresabschluss)',fiPruefer:'Kassenprüfer (Lesen und Prüfvermerke)',t:'Turniereinladungen bearbeiten',o:'Eigene Turniere bearbeiten',n:'Vereinsnachrichten bearbeiten',p:'Fotos Verein bearbeiten',sp:'Sponsoren bearbeiten',mv:'Mitgliederverwaltung',m:'Mannschaften bearbeiten',lk:'Links bearbeiten',sh:'Startseite bearbeiten',shView:'Startseite ansehen',tpView:'Turnierplaner ansehen',tView:'Turniereinladungen ansehen',oView:'Eigene Turniere ansehen',nView:'Vereinsnachrichten ansehen',pView:'Fotos Verein ansehen',spView:'Sponsoren ansehen',mView:'Mannschaften ansehen',lkView:'Links ansehen',mvView:'Mitglieder und Geburtstage ansehen'};
const PRESENTATION_PERMISSIONS=['sh','tp','t','o','n','p','sp','m','lk','mv'];
window.appPermissions=appPermissions;
try{
  firebase.initializeApp(firebaseConfig);
  firestoreDb=firebase.firestore();
  if (/SamsungBrowser\//i.test(navigator.userAgent)) {
    firestoreDb.settings({experimentalForceLongPolling:true});
  }
  window.firestoreDb=firestoreDb;
  firebaseReady=true;
  firebaseAuth=firebase.auth(); window.firebaseAuth=firebaseAuth;
  // V2.5.2: Dauerhafte Anmeldung initialisieren und beim Start abwarten.
  window.__ecwPersistenceReady=firebaseAuth.setPersistence(firebase.auth.Auth.Persistence.LOCAL)
    .then(()=>true)
    .catch(e=>{console.warn('Firebase Persistenz:',e);return false;});
  window.__ecwAuthInitialResolved=false;
  window.__ecwAuthInitialUser=null;
}catch(e){console.error("Firebase Initialisierung:",e);}
