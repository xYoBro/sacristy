// Sacristan's service worker: keeps the studio opening with no internet, once it has opened once.
// The page is fetched fresh whenever the internet is there (so updates arrive on their own), and kept as the fallback.
// Recordings and cartridges never pass through here: they live in the Sacristy folder on this computer.
// The listener's engine (../sacristan/listen/) is kept the same way; its speech model is kept by the engine itself.
const CACHE = "make-v1", LISTEN = "/sacristan/listen/";
const SHELL = ["index.html", "../coast.svg", "../icon-192.png"].map((p) => new URL(p, self.registration.scope).href);
self.addEventListener("install", (e) => { e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k.startsWith("make-") && k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener("fetch", (e) => {
  const r = e.request, u = new URL(r.url);
  if (r.method !== "GET" || u.origin !== location.origin) return;
  const at = u.origin + u.pathname, key = at === self.registration.scope ? SHELL[0] : at;
  if (!SHELL.includes(key) && !u.pathname.includes(LISTEN)) return;   // everything else (Verger, the front page) always comes fresh
  // Only a good answer replaces the kept one: if the site ever goes away, the installed app keeps the studio it has.
  e.respondWith(fetch(r).then((res) => {
    if (!res.ok) return caches.match(key).then((hit) => hit || res);
    const c = res.clone(); return caches.open(CACHE).then((x) => x.put(key, c)).catch(() => {}).then(() => res);
  }).catch(() => caches.match(key).then((hit) => hit || Response.error())));
});
