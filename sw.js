// Sacristan's service worker: keeps the studio opening with no internet, once it has opened once.
// The page is fetched fresh whenever the internet is there (so updates arrive on their own), and kept as the fallback.
// Recordings and cartridges never pass through here: they live in the Cartridges folder on the Mac.
const CACHE = "sacristan-v1";
const SHELL = ["./", "index.html", "manifest.webmanifest", "icon-192.png", "icon-512.png", "apple-touch-icon.png"];
self.addEventListener("install", (e) => { e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener("fetch", (e) => {
  const r = e.request, u = new URL(r.url);
  if (r.method !== "GET" || u.origin !== location.origin) return;
  const scope = new URL("./", self.registration.scope).pathname, rel = u.pathname.startsWith(scope) ? u.pathname.slice(scope.length) : null;
  const page = r.mode === "navigate" || rel === "" || rel === "index.html";
  if (!page && !SHELL.includes(rel)) return;   // everything else (Verger and the guides for the offline copy) always comes fresh
  const key = page ? "index.html" : rel;
  // Only a good answer replaces the kept one: if the site ever goes away, the installed app keeps the studio it has.
  e.respondWith(fetch(r).then((res) => {
    if (!res.ok) return caches.match(key).then((hit) => hit || res);
    const c = res.clone(); caches.open(CACHE).then((x) => x.put(key, c)); return res;
  }).catch(() => caches.match(key).then((hit) => hit || Response.error())));
});
