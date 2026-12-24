// Guarda o app para abrir rápido e mesmo sem internet. Dados de /api nunca ficam guardados: tempo velho engana.
const CACHE = "onibus-sp-1";
self.addEventListener("install", (e) => e.waitUntil(caches.open(CACHE).then((c) => c.add("/")).then(() => self.skipWaiting())));
self.addEventListener("activate", (e) => e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())));
const guardar = async (chave, r) => { if (r.ok) await (await caches.open(CACHE)).put(chave, r.clone()); return r; };
self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== location.origin || url.pathname.startsWith("/api/")) return;
  if (e.request.mode === "navigate") e.respondWith(fetch(e.request).then((r) => guardar("/", r)).catch(() => caches.match("/")));
  // Arquivos de /assets têm o conteúdo no nome, então nunca mudam.
  else if (url.pathname.startsWith("/assets/")) e.respondWith(caches.match(e.request).then((r) => r ?? fetch(e.request).then((n) => guardar(e.request, n))));
});
