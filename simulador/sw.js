// Guarda o simulador no aparelho para abrir sem internet (só mexe nos caches do simulador)
const C='simfv-ab7bf91d';const A=['./','./index.html','./manifest.webmanifest','./icon-192.png','./icon-512.png'];
self.addEventListener('install',e=>{e.waitUntil(caches.open(C).then(c=>c.addAll(A)).then(()=>self.skipWaiting()));});
self.addEventListener('activate',e=>{e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(x=>x.startsWith('simfv-')&&x!==C).map(x=>caches.delete(x)))).then(()=>self.clients.claim()));});
self.addEventListener('fetch',e=>{
  const r=e.request; if(r.method!=='GET'||new URL(r.url).origin!==location.origin) return;
  e.respondWith(caches.match(r,{ignoreSearch:true}).then(x=>x||fetch(r).then(y=>{const c=y.clone();caches.open(C).then(k=>k.put(r,c));return y;}).catch(()=>caches.match('./index.html'))));
});
