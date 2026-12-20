// Postes no Mapa: guarda o app no celular para abrir sem internet.
// Só apaga caches deste app (prefixo "postes-app-"); mapas, obras e fotos ficam no IndexedDB.
const CACHE = "postes-app-v10";
const FILES = ["./", "./index.html", "./app.js", "./geo.js", "./app.css", "./leaflet.js", "./leaflet.css", "./manifest.webmanifest", "./icon-192.png", "./icon-512.png"];
self.addEventListener("install", e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES.map(f => new Request(f, { cache: "reload" })))).then(() => self.skipWaiting())); });
self.addEventListener("activate", e => {
  e.waitUntil(caches.keys().then(k => Promise.all(k.filter(n => n.startsWith("postes-app-") && n !== CACHE).map(n => caches.delete(n)))).then(() => self.clients.claim()));
});
self.addEventListener("fetch", e => {
  const req = e.request;
  if (req.method !== "GET" || new URL(req.url).origin !== self.location.origin) return; // mapas vão direto (guardados pelo app)
  // Primeiro o guardado (abre na hora, sem sinal); atualiza em segundo plano quando houver internet
  e.respondWith(caches.open(CACHE).then(c => c.match(req, { ignoreSearch: true }).then(hit => {
    const rede = fetch(req, { cache: "no-cache" }).then(r => { if (r.ok) c.put(req, r.clone()); return r; });
    if (hit) { e.waitUntil(rede.catch(() => {})); return hit; }
    return rede.catch(() => c.match("./index.html").then(r => r || caches.match(req, { ignoreSearch: true })));
  })));
});
