const CACHE='tournament-manager-v12';
const ASSETS=['./','./index.html','./styles.css','./app.js','./sync.js','./cloud.js','./firebase-config.js','./manifest.webmanifest','./icon.svg'];
const TIMEOUT=3000;
self.addEventListener('install',e=>{self.skipWaiting();e.waitUntil(caches.open(CACHE).then(c=>c.addAll(ASSETS.map(u=>new Request(u,{cache:'no-cache'})))))});
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim())));
// Primero la red, para que los cambios publicados se vean enseguida; sin conexión (o si tarda), la copia guardada.
// Las peticiones a otros dominios (Firebase) no se tocan.
self.addEventListener('fetch',e=>{
 if(e.request.method!=='GET'||new URL(e.request.url).origin!==location.origin)return;
 const cached=()=>caches.match(e.request,{ignoreSearch:true}).then(r=>r||(e.request.mode==='navigate'?caches.match('./index.html'):undefined));
 const network=fetch(e.request.url,{cache:'no-cache'}).then(async r=>{if(r.ok)await (await caches.open(CACHE)).put(e.request,r.clone());return r});
 e.waitUntil(network.catch(()=>{}));
 const late=new Promise(ok=>setTimeout(ok,TIMEOUT)).then(cached).then(r=>r||network);
 e.respondWith(Promise.race([network,late]).catch(()=>cached().then(r=>r||Response.error())));
});
