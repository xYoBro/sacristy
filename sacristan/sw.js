// Sacristan's service worker: keeps the studio opening with no internet, once it has opened once.
// The page is fetched fresh whenever the internet is there (so updates arrive on their own), and kept as the fallback.
// Recordings and cartridges never pass through here: they live in the Cartridges folder on the Mac.
// The listener's engine (listen/) is kept the same way, fresh when it can be; its speech model is kept by the engine itself.
const CACHE = "sacristan-v2";
const SHELL = ["./", "index.html", "manifest.webmanifest"];
self.addEventListener("install", (e) => { e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k.startsWith("sacristan-") && k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener("fetch", (e) => {
  const r = e.request, u = new URL(r.url);
  if (r.method !== "GET" || u.origin !== location.origin) return;
  const scope = new URL("./", self.registration.scope).pathname, rel = u.pathname.startsWith(scope) ? u.pathname.slice(scope.length) : null;
  const page = rel !== null && (r.mode === "navigate" || rel === "" || rel === "index.html");
  const listen = rel !== null && rel.startsWith("listen/");   // the listener's engine: kept too, so it works offline
  if (!page && !listen && !SHELL.includes(rel)) return;   // everything else (icons, Verger, the front page) always comes fresh
  const key = page ? "index.html" : rel;
  // Only a good answer replaces the kept one: if the site ever goes away, the installed app keeps the studio it has.
  e.respondWith(fetch(r).then((res) => {
    if (!res.ok) return caches.match(key).then((hit) => hit || res);
    const c = res.clone(); caches.open(CACHE).then((x) => x.put(key, c)); return res;
  }).catch(() => caches.match(key).then((hit) => hit || Response.error())));
});
