// The old address's service worker. Sacristan lives at make/ now, with its own (make/sw.js).
// This one keeps what stays here working with no internet, once opened: the way on to make/, and Classic Studio.
// Everything is fetched fresh whenever the internet is there, and kept as the fallback.
const CACHE = "sacristan-v12";
const SHELL = ["index.html", "manifest.webmanifest"];
self.addEventListener("install", (e) => { e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k.startsWith("sacristan-") && k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener("fetch", (e) => {
  const r = e.request, u = new URL(r.url);
  if (r.method !== "GET" || u.origin !== location.origin) return;
  const scope = new URL("./", self.registration.scope).pathname, rel = u.pathname.startsWith(scope) ? u.pathname.slice(scope.length) : null;
  const key = rel === "" || rel === "index.html" ? "index.html" : rel;
  if (rel === null || !(key === "index.html" || key === "classic.html" || SHELL.includes(key) || key.startsWith("listen/"))) return;
  e.respondWith(fetch(r).then((res) => {
    if (!res.ok) return caches.match(key).then((hit) => hit || res);
    const c = res.clone(); return caches.open(CACHE).then((x) => x.put(key, c)).catch(() => {}).then(() => res);
  }).catch(() => caches.match(key).then((hit) => hit || Response.error())));
});
