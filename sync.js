// Sincronización de los torneos con la nube.
// localStorage sigue siendo la copia de trabajo: se puede editar sin conexión y los cambios se suben después.
// Cada torneo lleva en la nube una revisión (rev). Solo se sobrescribe si nadie lo ha cambiado desde la última
// vez que lo vimos; si dos dispositivos cambian el mismo torneo por separado, se conservan las dos versiones.
const $=s=>document.querySelector(s),tm=window.tm,config=window.FIREBASE_CONFIG;
const META_KEY='tm_sync_v1',PUSH_DELAY=800,RETRY_DELAY=30000;
let cloud=null,user=null,remote=null,stopWatch=null,pushTimer=null,retryTimer=null,queue=Promise.resolve(),shareId=null,loggingIn=false,forget=null;

// ---- Estado guardado ----
// items[id]={rev,hash,seen,shared,old:[revisiones anteriores],sent:[{rev,hash} enviadas sin confirmar]}; deleted[id]=rev
const metaKey=()=>`${META_KEY}:${tm.account()}`;
const readMeta=()=>{try{const m=JSON.parse(localStorage.getItem(metaKey()));return {items:m?.items||{},deleted:m?.deleted||{}}}catch{return {items:{},deleted:{}}}};
const writeMeta=m=>{if(tm.account())localStorage.setItem(metaKey(),JSON.stringify(m))};
const newId=()=>crypto.randomUUID().replaceAll('-','').slice(0,16);
function hash(s){let a=0xdeadbeef,b=0x41c6ce57;for(let i=0;i<s.length;i++){const c=s.charCodeAt(i);a=Math.imul(a^c,2654435761);b=Math.imul(b^c,1597334677)}
 a=Math.imul(a^(a>>>16),2246822507)^Math.imul(b^(b>>>13),3266489909);b=Math.imul(b^(b>>>16),2246822507)^Math.imul(a^(a>>>13),3266489909);return (b>>>0).toString(36)+(a>>>0).toString(36)+s.length}
const hashOf=t=>hash(JSON.stringify(t));
// Una sola operación a la vez, también entre pestañas.
function enqueue(work){
 queue=queue.then(()=>navigator.locks?navigator.locks.request('tm-sync',work):work()).catch(fail);return queue;
}

// ---- Nube -> dispositivo ----
// Los torneos subidos por la versión anterior no tienen propietario y no aparecen en la consulta por cuenta.
// Antes de dar por borrado uno que falta, se comprueba y, si es de ese tipo, se le pone.
async function claimMissing(){
 if(!remote||!user)return;
 const meta=readMeta(),owner=user.uid;
 for(const id of [...Object.keys(meta.items),...Object.keys(meta.deleted)]){
  if(remote.has(id))continue;let claimed=null;
  await cloud.update(id,r=>{claimed=r&&!r.owner?{...r,owner}:null;return claimed&&{set:claimed}});
  if(claimed)remote.set(id,claimed);
 }
}
function reconcile(){
 if(!remote||!user)return;
 const meta=readMeta(),items=meta.items,list=[...tm.get()],copies=[];
 for(const [id,r] of remote){
  let base=items[id];
  if(meta.deleted[id]){if(meta.deleted[id]===r.rev)continue;delete meta.deleted[id]}
  const sent=base?.sent?.find(x=>x.rev===r.rev);
  if(sent)base=items[id]={...base,rev:sent.rev,hash:sent.hash,old:[...(base.old||[]),base.rev].slice(-20),sent:[]};
  if(base?.old?.includes(r.rev))continue; // aviso atrasado, anterior a nuestro último envío
  const i=list.findIndex(t=>t.id===id);
  if(i<0||base?.rev!==r.rev){
   const incoming=JSON.parse(r.json),h=hashOf(incoming);
   if(i<0)list.push(incoming);
   else{
    const mine=hashOf(list[i]);
    if(mine!==h&&mine!==base?.hash){const copy={...list[i],id:newId(),name:`${list[i].name} (copia de este dispositivo)`};list.push(copy);copies.push(incoming.name)}
    list[i]=incoming;
   }
   items[id]={rev:r.rev,hash:h};
  }
  Object.assign(items[id],{seen:true,shared:!!r.shared});
 }
 // Lo que ya no está en la nube se borró en otro dispositivo, salvo que aquí tenga cambios sin subir.
 for(const id of Object.keys(items)){
  if(remote.has(id)||!items[id].seen)continue;
  const i=list.findIndex(t=>t.id===id);
  if(i>=0&&hashOf(list[i])===items[id].hash)list.splice(i,1);
  delete items[id];
 }
 for(const id of Object.keys(meta.deleted))if(!remote.has(id))delete meta.deleted[id];
 writeMeta(meta);
 if(JSON.stringify(list)!==JSON.stringify(tm.get()))tm.replace(list);
 if(copies.length)notice(`«${copies.join('», «')}» se había cambiado también en otro dispositivo. Se muestra la versión de la nube y tus cambios están en una copia aparte.`);
 renderSync();
}

// ---- Dispositivo -> nube ----
async function push(){
 if(!cloud||!user||!remote)return;
 if(!navigator.onLine)return setStatus('offline');
 let meta=readMeta();
 const changed=tm.get().filter(t=>meta.items[t.id]?.hash!==hashOf(t)),removed=Object.entries(meta.deleted);
 if(changed.length||removed.length)setStatus('saving');
 for(const [id,rev] of removed){
  await cloud.update(id,r=>r&&r.rev===rev?{remove:true}:null);
 }
 for(const t of changed){
  const json=JSON.stringify(t),rev=newId(),h=hash(json);
  meta=readMeta();const base=meta.items[t.id];
  if(base){base.sent=[...(base.sent||[]),{rev,hash:h}].slice(-20);writeMeta(meta)}
  let shared=false,conflict=false,missing=false;
  await cloud.update(t.id,r=>{
   conflict=(r?.rev??null)!==(base?.rev??null);missing=!r;shared=!!r?.shared;
   if(conflict)return r&&!r.owner?{set:{...r,owner:user.uid}}:null;
   return {set:{json,rev,shared,owner:user.uid,updated:Date.now()}};
  });
  meta=readMeta();const now=meta.items[t.id];
  if(conflict){
   // Lo resolverá reconcile() con el próximo aviso de la nube. Si se borró allí, se vuelve a crear.
   if(missing){delete meta.items[t.id];writeMeta(meta);schedulePush()}
   continue;
  }
  if(meta.deleted[t.id])meta.deleted[t.id]=rev; // eliminado mientras se subía
  else meta.items[t.id]={rev,hash:h,shared,seen:!!now?.seen,old:[...(now?.old||[]),...(now?[now.rev]:[])].slice(-20),sent:[]};
  writeMeta(meta);
 }
 setStatus('ok');
}
function schedulePush(delay=PUSH_DELAY){clearTimeout(pushTimer);pushTimer=setTimeout(()=>enqueue(push),delay)}
function fail(error){
 console.error(error);
 if(error?.code==='permission-denied'){setStatus('denied');return}
 setStatus('offline');clearTimeout(retryTimer);retryTimer=setTimeout(()=>enqueue(push),RETRY_DELAY);
}
function onRemote(map){remote=map;enqueue(async()=>{await claimMissing();reconcile();await push()})}

// ---- Interfaz ----
const LABELS={local:'MODO LOCAL',out:'INICIAR SESIÓN',connecting:'CONECTANDO…',saving:'SINCRONIZANDO…',ok:'SINCRONIZADO',offline:'SIN CONEXIÓN',denied:'SIN PERMISO',viewer:'SOLO CONSULTA'};
let status='local';
function setStatus(s){status=s;renderSync()}
function renderSync(){
 const pill=$('#syncPill');pill.disabled=!['out','connecting','saving','ok','offline','denied'].includes(status);
 $('#syncLabel').textContent=LABELS[status];pill.dataset.state=status;
 $('#loginForm').hidden=!!user;$('#sessionPanel').hidden=!user;
 $('#sessionEmail').textContent=user?.email||'';
 $('#sessionStatus').textContent={ok:'Todos los torneos están sincronizados.',saving:'Subiendo cambios…',connecting:'Conectando con la nube…',offline:'Sin conexión con la nube. Puedes seguir editando: los cambios se subirán al recuperarla.',denied:'La nube no permite el acceso. Comprueba que las reglas publicadas en Firestore son las de la última versión.'}[status]||'';
 $('#footerData').textContent=user?'TUS DATOS SE SINCRONIZAN ENTRE TUS DISPOSITIVOS':status==='viewer'?'TORNEO COMPARTIDO EN MODO CONSULTA':'TUS DATOS SE GUARDAN EN ESTE DISPOSITIVO';
 $('#shareBtn').hidden=!user;
 if($('#shareDialog').open)renderShare();
}
function notice(text){$('#noticeText').textContent=text;$('#notice').hidden=false}
$('#noticeClose').onclick=()=>$('#notice').hidden=true;
const LOGIN_ERRORS={'auth/invalid-credential':'El correo o la contraseña no son correctos.','auth/wrong-password':'El correo o la contraseña no son correctos.','auth/user-not-found':'El correo o la contraseña no son correctos.','auth/user-disabled':'Esta cuenta está desactivada.','auth/invalid-email':'El correo no es válido.','auth/too-many-requests':'Demasiados intentos. Espera unos minutos.','auth/network-request-failed':'No hay conexión.','auth/operation-not-allowed':'Activa el acceso con correo y contraseña en la consola de Firebase.'};
$('#syncPill').onclick=()=>{$('#loginError').textContent=$('#loginInfo').textContent='';$('#syncDialog').showModal()};
$('#loginForm').addEventListener('submit',async e=>{
 e.preventDefault();$('#loginError').textContent=$('#loginInfo').textContent='';$('#loginSubmit').disabled=true;
 loggingIn=true;
 try{await cloud.login($('#loginEmail').value.trim(),$('#loginPassword').value);e.target.reset();$('#syncDialog').close()}
 catch(error){loggingIn=false;console.error(error);$('#loginError').textContent=LOGIN_ERRORS[error.code]||`No se ha podido iniciar sesión (${error.code||error.message}).`}
 finally{$('#loginSubmit').disabled=false}
});
$('#resetBtn').onclick=async()=>{
 const input=$('#loginEmail'),email=input.value.trim();$('#loginError').textContent=$('#loginInfo').textContent='';
 if(!email||!input.checkValidity()){$('#loginError').textContent='Escribe arriba tu correo y vuelve a pulsar.';input.focus();return}
 $('#resetBtn').disabled=true;
 try{await cloud.resetPassword(email)}
 catch(error){if(error.code!=='auth/user-not-found'){console.error(error);$('#loginError').textContent=LOGIN_ERRORS[error.code]||`No se ha podido enviar el correo (${error.code||error.message}).`;return}}
 finally{$('#resetBtn').disabled=false}
 $('#loginInfo').textContent=`Si ${email} tiene cuenta, recibirá un enlace para elegir la contraseña. Mira también en el correo no deseado.`;
};
$('#logoutBtn').onclick=async()=>{
 await enqueue(push);
 const meta=readMeta(),pending=tm.get().some(t=>meta.items[t.id]?.hash!==hashOf(t))||Object.keys(meta.deleted).length;
 if(pending&&!confirm('Hay cambios que todavía no se han subido. Se conservarán en este dispositivo y se subirán cuando vuelvas a iniciar sesión con esta cuenta. ¿Cerrar sesión?'))return;
 forget=pending?null:user?.uid; // si todo está en la nube, no se deja copia en el dispositivo
 await cloud.logout();$('#syncDialog').close();
};

// ---- Cuentas ----
const stored=key=>{try{return JSON.parse(localStorage.getItem(key)||'[]')}catch{return []}};
function enterAccount(u){
 remote=null;user=u;
 const interactive=loggingIn;loggingIn=false;
 if(!u){
  tm.useAccount(null);
  if(forget){localStorage.removeItem(tm.storeKey(forget));localStorage.removeItem(`${META_KEY}:${forget}`);forget=null}
  return setStatus('out');
 }
 const plain=tm.storeKey(null),mine=tm.storeKey(u.uid),loose=stored(plain),legacy=localStorage.getItem(META_KEY);
 const adopt=()=>{const own=stored(mine);localStorage.setItem(mine,JSON.stringify([...own,...loose.filter(t=>!own.some(x=>x.id===t.id))]));localStorage.removeItem(plain)};
 if(legacy){
  // Versión anterior, con una sola cuenta: los datos del dispositivo ya eran de esta cuenta.
  if(!localStorage.getItem(`${META_KEY}:${u.uid}`))localStorage.setItem(`${META_KEY}:${u.uid}`,legacy);
  adopt();localStorage.removeItem(META_KEY);
 }else if(interactive&&loose.length&&confirm(`En este dispositivo hay ${loose.length===1?'1 torneo guardado':`${loose.length} torneos guardados`} sin cuenta:\n\n${loose.map(t=>'· '+t.name).join('\n')}\n\n¿Añadirlos a la cuenta ${u.email}? Si cancelas, seguirán aquí al cerrar sesión.`))adopt();
 tm.useAccount(u.uid);
 setStatus(navigator.onLine?'connecting':'offline');watch(u.uid);
}

function renderShare(){
 const item=readMeta().items[shareId],shared=!!item?.shared;
 $('#shareOff').hidden=shared;$('#shareOn').hidden=!shared;
 $('#shareLink').value=`${location.origin}${location.pathname}#ver=${shareId}`;
}
$('#shareBtn').onclick=()=>{shareId=tm.currentId();$('#shareMsg').textContent='';renderShare();$('#shareDialog').showModal()};
async function setShared(shared){
 const id=shareId;$('#shareMsg').textContent='';
 if(!navigator.onLine){$('#shareMsg').textContent='Necesitas conexión para cambiar esto.';return}
 await enqueue(async()=>{
  await push();let found=false;
  await cloud.update(id,r=>{found=!!r;return r?{set:{...r,shared}}:null});
  if(!found){$('#shareMsg').textContent='El torneo todavía no está en la nube. Inténtalo de nuevo en unos segundos.';return}
  const meta=readMeta();if(meta.items[id])meta.items[id].shared=shared;writeMeta(meta);
 });
 if(status==='offline'||status==='denied')$('#shareMsg').textContent='No se ha podido guardar el cambio.';
 renderShare();
}
$('#shareEnable').onclick=()=>setShared(true);
$('#shareDisable').onclick=()=>setShared(false);
$('#shareCopy').onclick=async()=>{
 try{await navigator.clipboard.writeText($('#shareLink').value);$('#shareMsg').textContent='Enlace copiado.'}
 catch{$('#shareLink').select();$('#shareMsg').textContent='Copia el enlace seleccionado.'}
};

// ---- Arranque ----
function watch(uid){
 const same=()=>user?.uid===uid;
 stopWatch?.();stopWatch=cloud.watchAll(uid,map=>{if(same())onRemote(map)},error=>{if(!same())return;stopWatch=null;fail(error);if(error?.code!=='permission-denied')setTimeout(()=>same()&&!stopWatch&&watch(uid),RETRY_DELAY)});
}
function listen(){
 window.addEventListener('tm:change',()=>{if(user)schedulePush()});
 window.addEventListener('tm:delete',e=>{
  // Se anota siempre, aunque no haya sesión, para que el torneo no reaparezca al volver a entrar.
  const meta=readMeta(),base=meta.items[e.detail];if(!base)return;
  meta.deleted[e.detail]=base.rev;delete meta.items[e.detail];writeMeta(meta);if(user)schedulePush();
 });
 window.addEventListener('online',()=>user&&schedulePush(0));
 window.addEventListener('offline',()=>user&&setStatus('offline'));
 document.addEventListener('visibilitychange',()=>{if(document.hidden&&user)schedulePush(0)});
}
async function start(){
 if(!config){if(tm.viewId)tm.viewerMessage('Este enlace no está disponible: falta configurar la sincronización.');return}
 setStatus(tm.viewId?'viewer':'connecting');
 if(!tm.viewId)listen(); // antes de cargar Firebase, para no perder ningún borrado
 cloud=(await import('./cloud.js')).connect(config);
 if(tm.viewId){
  cloud.watchOne(tm.viewId,r=>r?tm.showShared(JSON.parse(r.json)):tm.viewerMessage('Este torneo ya no está disponible.'),error=>{console.error(error);tm.viewerMessage(error?.code==='permission-denied'?'Este torneo no existe o ya no se comparte.':'No se ha podido cargar el torneo. Comprueba la conexión.')});
  return;
 }
 cloud.onUser(u=>{
  stopWatch?.();stopWatch=null;enqueue(()=>enterAccount(u)); // en cola: antes termina lo que se esté subiendo
 });
}
start().catch(error=>{console.error(error);if(tm.viewId)tm.viewerMessage('No se ha podido cargar el torneo. Comprueba la conexión.');else setStatus('local')});
