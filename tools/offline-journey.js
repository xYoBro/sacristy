// Sacristan with no signal, or with a network that lies: in real Chrome, whatever answers in the site's place, the last
// good studio still opens. A sign-in page, an error, a page cut short or silence never replaces the copy that's kept.
// (Verger's own is verger/test/offline.test.js.)
const { chromium } = require("playwright-core"), http = require("node:http"), fs = require("node:fs"), path = require("node:path");
const ROOT = process.env.PAGE_ROOT || path.resolve(__dirname, ".."), PROMPT = 7000;   // the longest anyone waits, in ms
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".mjs": "text/javascript", ".png": "image/png", ".svg": "image/svg+xml", ".webmanifest": "application/manifest+json" };
const SIGN_IN = "<!doctype html><html><head><title>Guest Wi-Fi</title></head><body><h1>Sign in to continue</h1></body></html>";
let mode = "good", edition = "one", failed = 0;
const ok = (c, m) => { console.log((c ? "PASS " : "FAIL ") + m); if (!c) failed++; };
const server = http.createServer((req, res) => {
  const url = req.url.split("?")[0], name = url.replace(/\/$/, "/index.html"), page = name.endsWith(".html");
  if (mode === "down") return req.socket.destroy();
  if (mode === "silent") return;
  if (mode === "sign-in") return res.writeHead(200, { "Content-Type": "text/html" }).end(SIGN_IN);
  if (mode === "gone") return res.writeHead(404, { "Content-Type": "text/html" }).end("<h1>404</h1>");
  const file = path.join(ROOT, name); if (!file.startsWith(ROOT) || !fs.existsSync(file)) return res.writeHead(404).end();
  let body = fs.readFileSync(file); if (page) body = Buffer.from(body.toString().replace("<head>", `<head><meta name="edition" content="${edition}">`));
  res.writeHead(200, { "Content-Type": TYPES[path.extname(file)] || "application/octet-stream", "Content-Length": body.length, "Cache-Control": "max-age=0" });
  if (page && (mode === "stuck" || mode === "cut")) return res.write(body.subarray(0, body.length >> 1), () => mode === "cut" && req.socket.destroy());
  res.end(body);
});
(async () => {
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const at = "http://127.0.0.1:" + server.address().port, browser = await chromium.launch({ executablePath: process.env.CHROME || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" });
  const title = (page) => page.waitForFunction(() => (document.title === "Sacristan" && document.querySelector("#homeIntro")?.innerText || document.title === "Classic Studio" && document.querySelector("#home")) && document.title, null, { timeout: 2500 }).then((h) => h.jsonValue(), () => page.title().catch(() => ""));
  const edit = (page) => page.evaluate(() => document.querySelector('meta[name="edition"]')?.content).catch(() => "");
  const open = async (page, where) => { const t = Date.now(); await page.goto(at + where, { waitUntil: "domcontentloaded", timeout: 12000 }).catch(() => {}); return Date.now() - t; };
  // a computer that has opened the studio before. The pages register their workers on https only, so it's done here.
  const computer = async (from) => {
    mode = "good"; edition = "one"; const ctx = await browser.newContext(), page = await ctx.newPage();
    for (const w of from) { await page.goto(at + w); await page.evaluate(async () => { await navigator.serviceWorker.register("sw.js"); await navigator.serviceWorker.ready; }); await page.waitForFunction(() => navigator.serviceWorker.controller); }
    return { ctx, page };
  };
  const NETWORKS = [["sign-in", "a sign-in page in its place"], ["gone", "the site gone"], ["cut", "a page cut short"], ["silent", "a network that never answers"], ["stuck", "a page that stops half way"], ["down", "no network"]];
  for (const [m, said] of NETWORKS) {
    const { ctx, page } = await computer(["/make/"]); mode = m; const took = await open(page, "/make/"), t = await title(page);
    ok(t === "Sacristan" && took < PROMPT, `the studio opens through ${said} (${t === "Sacristan" ? took + " ms" : `"${t}" shows`})`);
    await page.waitForTimeout(300); mode = "down"; await open(page, "/make/"); ok(await title(page) === "Sacristan", `and still opens with no signal after ${said}`);
    await ctx.close();
  }
  {
    const { ctx, page } = await computer(["/make/"]); edition = "two"; await open(page, "/make/"); ok(await edit(page) === "two", "with a good signal the newest studio opens");
    mode = "silent"; edition = "three"; await open(page, "/make/"); ok(await edit(page) === "two", "on a bad one the kept studio opens");
    mode = "good"; await open(page, "/make/"); ok(await edit(page) === "three", "and the newest once the signal is back"); await ctx.close();
  }
  {
    const { ctx, page } = await computer(["/sacristan/?stay", "/make/"]);
    mode = "sign-in"; await open(page, "/sacristan/classic.html"); ok(await title(page) === "Classic Studio", "Classic Studio opens through a sign-in page");
    await open(page, "/sacristan/"); await page.waitForTimeout(500); ok(await title(page) === "Sacristan", "the old address still leads to the studio through a sign-in page");
    mode = "down"; await open(page, "/sacristan/classic.html"); ok(await title(page) === "Classic Studio", "and Classic Studio opens with no signal"); await ctx.close();
  }
  {
    const { ctx, page } = await computer(["/sacristan/?stay"]); mode = "down"; await open(page, "/sacristan/"); ok(await title(page) === "Classic Studio", "the old address with only itself kept opens Classic Studio, not a dead end"); await ctx.close();
  }
  {
    const { ctx, page } = await computer(["/make/"]), ask = () => page.evaluate(() => fetch("/sacristan/listen/worker.js").then((r) => r.text()));
    const real = await ask(); mode = "sign-in"; ok(await ask() === real, "the listener's engine is never replaced by a sign-in page"); mode = "down"; ok(await ask() === real, "and is there with no signal"); await ctx.close();
  }
  {
    const { ctx, page } = await computer(["/make/"]); await page.evaluate(async () => { for (const k of await caches.keys()) await caches.delete(k); });
    mode = "sign-in"; await open(page, "/make/"); ok(await page.title() === "Guest Wi-Fi", "with nothing kept yet, the network's own page shows, so it can be signed in to"); await ctx.close();
  }
  { // both workers keep one rule: the shared lines are the same in each, and each page has what its worker looks for
    const [a, b] = ["make", "sacristan"].map((d) => fs.readFileSync(path.join(ROOT, d, "sw.js"), "utf8")), shared = (s) => s.slice(s.indexOf("const kept = async"), s.indexOf('self.addEventListener("install"'));
    ok(shared(a).length > 500 && shared(a) === shared(b), "both workers keep the same rule");
    const marks = [["make", a], ["sacristan", b]].flatMap(([d, s]) => [...s.matchAll(/"([a-z]+\.html)": "(<title>[^"]+)"/g)].map((m) => [path.join(ROOT, d, m[1]), m[2]]));
    ok(marks.length === 3 && marks.every(([f, m]) => { const h = fs.readFileSync(f, "utf8"); return h.includes(m) && h.trimEnd().endsWith("</html>"); }), "each page carries what its worker looks for");
  }
  await browser.close(); server.closeAllConnections(); server.close(); process.exitCode = failed ? 1 : 0;
})().catch((e) => { console.error("FAIL", e); process.exit(1); });
