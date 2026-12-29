// Capa fina sobre Firebase. Se empaqueta en cloud.js con esbuild.
import {initializeApp} from 'firebase/app';
import {initializeAuth,indexedDBLocalPersistence,browserLocalPersistence,onAuthStateChanged,signInWithEmailAndPassword,sendPasswordResetEmail,signOut} from 'firebase/auth';
import {getFirestore,collection,doc,query,where,onSnapshot,runTransaction} from 'firebase/firestore';
export function connect(config){
 const app=initializeApp(config),db=getFirestore(app),ref=id=>doc(db,'torneos',id);
 let auth;const getAuth=()=>{if(!auth){auth=initializeAuth(app,{persistence:[indexedDBLocalPersistence,browserLocalPersistence]});auth.languageCode='es'}return auth};
 return {
  onUser:cb=>onAuthStateChanged(getAuth(),cb),
  login:(email,password)=>signInWithEmailAndPassword(getAuth(),email,password),
  resetPassword:email=>sendPasswordResetEmail(getAuth(),email),
  logout:()=>signOut(getAuth()),
  // El primer aviso puede venir vacio de la cache si no hay red: solo valen los datos del servidor.
  watchAll:(uid,cb,fail)=>onSnapshot(query(collection(db,'torneos'),where('owner','==',uid)),{includeMetadataChanges:true},s=>{if(!s.metadata.fromCache&&!s.metadata.hasPendingWrites)cb(new Map(s.docs.map(d=>[d.id,d.data()])))},fail),
  watchOne:(id,cb,fail)=>onSnapshot(ref(id),{includeMetadataChanges:true},s=>{if(!s.metadata.fromCache)cb(s.exists()?s.data():null)},fail),
  // decide(remoto|null) devuelve {set:datos}, {remove:true} o null (no escribir). Se ejecuta de forma atomica.
  update:(id,decide)=>runTransaction(db,async tx=>{const s=await tx.get(ref(id)),r=decide(s.exists()?s.data():null);if(r?.set)tx.set(ref(id),r.set);else if(r?.remove)tx.delete(ref(id))})
 };
}
