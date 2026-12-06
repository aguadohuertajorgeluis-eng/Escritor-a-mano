/* sw.js — Service worker: permite instalar la app y usarla sin internet.
   CAMBIA CACHE_VERSION cada vez que subas cambios a internet para que los celulares se actualicen.
   En localhost el caché se desactiva solo (lo decide app.js). */
const CACHE_VERSION='escritor-v5';
const ARCHIVOS=['./','index.html','styles.css','motor_escritura.js','glifos.js','escaner_ocr.js','fondo.js','app.js','manifest.webmanifest','icon-192.png','icon-512.png'];
self.addEventListener('install',e=>{e.waitUntil(caches.open(CACHE_VERSION).then(c=>c.addAll(ARCHIVOS)));self.skipWaiting()});
self.addEventListener('activate',e=>{e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(n=>n!==CACHE_VERSION).map(n=>caches.delete(n)))));self.clients.claim()});
self.addEventListener('fetch',e=>{if(e.request.method!=='GET')return;
  // Páginas: primero la red (versión nueva); si no hay internet, la copia guardada.
  if(e.request.mode==='navigate'){e.respondWith(fetch(e.request,{cache:'no-store'}).then(r=>{const c=r.clone();caches.open(CACHE_VERSION).then(x=>x.put('index.html',c));return r}).catch(()=>caches.match('index.html')));return}
  // Lo demás: lo guardado al instante y se actualiza en segundo plano.
  e.respondWith(caches.open(CACHE_VERSION).then(async c=>{const hit=await c.match(e.request);
    const red=fetch(e.request).then(r=>{if(r&&(r.ok||r.type==='opaque'))c.put(e.request,r.clone());return r}).catch(()=>hit);
    return hit||red}))});
