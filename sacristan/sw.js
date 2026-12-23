// The old address's service worker. Sacristan lives at make/ now, with its own (make/sw.js, where the rule is told).
// This one keeps what stays here working with no internet, once opened: the way on to make/, and Classic Studio.
// Everything is fetched fresh whenever the internet is there, and kept as the fallback.
const CACHE = "sacristan-v14", WAIT = 4000;
const PAGES = { "index.html": "<title>Sacristan has moved</title>", "classic.html": "<title>Classic Studio</title>" };   // each page kept, and what only the real one has in it
const at = (name) => new URL(name, self.registration.scope).href;
const SHELL = ["index.html", "manifest.webmanifest", "classic.html"].map(at);
const markOf = (url) => { for (const n in PAGES) if (at(n) === url) return PAGES[n]; };

/* the same in both workers, from here to the end of fresh() */
const kept = async (url) => { try { return await (await caches.open(CACHE)).match(url); } catch (e) { return undefined; } };
// The file from the site, asked for afresh, read to its end and known to be ours; kept before it's handed over.
async function fresh(url, must, signal) {
  const res = await fetch(url, { cache: "no-cache", redirect: "error", signal }), type = res.headers.get("content-type") || "", mark = markOf(url);
  if (!res.ok) throw new Error("HTTP " + res.status);
  const body = mark ? await res.text() : await res.blob();
  if (mark ? !(body.includes(mark) && body.trimEnd().endsWith("</html>")) : /text\/html/i.test(type)) throw new Error("Not ours: " + url);
  const good = new Response(body, { headers: { "Content-Type": type || "text/html; charset=utf-8" } });
  try { await (await caches.open(CACHE)).put(url, good.clone()); } catch (e) { if (must) throw e; }   // a full disk still opens it
  return good;
}

self.addEventListener("install", (e) => { e.waitUntil(Promise.all(SHELL.map((url) => fresh(url, true))).then(() => self.skipWaiting())); });
self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k.startsWith("sacristan-") && k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
const asking = {};
self.addEventListener("fetch", (e) => {
  const r = e.request, u = new URL(r.url), scope = self.registration.scope;
  if (r.method !== "GET" || u.origin !== location.origin) return;
  const here = u.origin + u.pathname, url = here === scope ? SHELL[0] : here;
  if (!SHELL.includes(url) && !url.startsWith(at("listen/"))) return;
  if (markOf(url) && asking[url]) asking[url].abort();   // one that's still hanging from the last time would hold this one up
  const net = fresh(url, false, (asking[url] = new AbortController()).signal);
  e.waitUntil(net.catch(() => {}));   // a slow one goes on behind the kept copy, and is there the next time
  e.respondWith((async () => {
    const have = await kept(url);
    if (!have) return net.catch(() => fetch(r));   // nothing kept yet: whatever the network says, its sign-in page included
    // no network, and make/ was never opened here: Classic Studio, rather than a way on to a page that isn't kept yet
    const lost = async (err) => (url === SHELL[0] && err.name !== "AbortError" && !(await caches.match(at("../make/index.html"))) && await kept(SHELL[2])) || have;
    return Promise.race([net.catch(lost), new Promise((done) => setTimeout(done, WAIT, have))]);
  })());
});
