// Listen, in real Chrome: the listener's worker starts from Sacristan's own web address, its engine (the files kept in
// sacristan/listen/) loads and runs a model entirely from this site, never a CDN, and a speech model that can't be
// fetched is reported, not a crash. It downloads no speech model: the model run here is a tiny stand-in built below.
// Usage, from the repo root (needs Chrome and puppeteer-core):
//   CHROME=/path/to/chrome node audio/studio/test/listen-chrome.test.js
// Run on its own, like Verger's screen tests; tools/test.sh doesn't need Chrome.
const http = require("http"), fs = require("fs"), path = require("path");
const puppeteer = require("puppeteer-core");
const ROOT = path.join(__dirname, "..", "..", "..");
const results = []; const ok = (c, msg) => { results.push((c ? "PASS " : "FAIL ") + msg); if (!c) process.exitCode = 1; };
// A model that multiplies its two inputs: the smallest thing the engine can load and run.
const TINY = Buffer.from("CAg65gEKIwoJaW5wdXRfaWRzCg5hdHRlbnRpb25fbWFzaxIBbSIDTXVsChcKAW0SAWYiBENhc3QqCQoCdG8YAaABAgolCgFmCgJheBIRbGFzdF9oaWRkZW5fc3RhdGUiCVVuc3F1ZWV6ZRIEdGlueSoLCAEQBzoBAkICYXhaHQoJaW5wdXRfaWRzEhAKDggHEgoKAxIBYgoDEgFzWiIKDmF0dGVudGlvbl9tYXNrEhAKDggHEgoKAxIBYgoDEgFzYikKEWxhc3RfaGlkZGVuX3N0YXRlEhQKEggBEg4KAxIBYgoDEgFzCgIIAUIECgAQDQ==", "base64");
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript", ".wasm": "application/wasm", ".json": "application/json", ".webmanifest": "application/manifest+json" };

const server = http.createServer((req, res) => {
  const u = decodeURIComponent(new URL(req.url, "http://x").pathname);
  if (u === "/test-model/tiny/config.json") { res.writeHead(200, { "content-type": "application/json" }); return res.end(JSON.stringify({ model_type: "bert", architectures: ["BertModel"] })); }
  if (u === "/test-model/tiny/onnx/model.onnx") { res.writeHead(200, { "content-type": "application/octet-stream" }); return res.end(TINY); }
  let f = path.join(ROOT, u); if (u.endsWith("/")) f = path.join(f, "index.html");
  if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); return res.end("no"); }
  res.writeHead(200, { "content-type": TYPES[path.extname(f)] || "application/octet-stream" }); fs.createReadStream(f).pipe(res);
});

(async () => {
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const origin = `http://127.0.0.1:${server.address().port}`;
  const browser = await puppeteer.launch({ executablePath: process.env.CHROME, headless: true, args: ["--no-sandbox"] });
  try {
    const page = await browser.newPage(), asked = [];
    page.on("request", (r) => asked.push(r.url()));
    page.on("pageerror", (e) => ok(false, "the page has no errors: " + e.message));
    await page.goto(`${origin}/sacristan/`, { waitUntil: "load" });

    // 1. The listener's own worker starts and says what this computer can run
    const hello = await page.evaluate(() => lsStart().then((h) => h, (e) => ({ error: e.message })));
    ok(hello && !hello.error && (hello.kind === "gpu" || hello.kind === "cpu") && /^Whisper/.test(hello.name), "the listener starts and says which model it would use: " + JSON.stringify(hello));

    // 2. Its engine runs a model, with every file from this site
    const run = await page.evaluate(async (origin) => {
      const src = `import { AutoModel, Tensor, env } from "${origin}/sacristan/listen/transformers.min.js";
        env.backends.onnx.wasm.wasmPaths = "${origin}/sacristan/listen/"; env.backends.onnx.wasm.numThreads = 1;
        env.allowRemoteModels = false; env.allowLocalModels = true; env.localModelPath = "${origin}/test-model/";
        try { const m = await AutoModel.from_pretrained("tiny", { device: "wasm", dtype: "fp32" });
          const ids = new Tensor("int64", new BigInt64Array([2n, 3n, 4n]), [1, 3]), mask = new Tensor("int64", new BigInt64Array([1n, 1n, 0n]), [1, 3]);
          const out = await m({ input_ids: ids, attention_mask: mask });
          postMessage({ data: Array.from(out.last_hidden_state.data) }); } catch (e) { postMessage({ error: String(e && e.message || e) }); }`;
      const w = new Worker(URL.createObjectURL(new Blob([src], { type: "text/javascript" })), { type: "module" });
      return await new Promise((res) => { w.onmessage = (e) => res(e.data); w.onerror = (e) => res({ error: "worker: " + (e.message || "failed") }); setTimeout(() => res({ error: "timeout" }), 60000); });
    }, origin);
    ok(run && run.data && run.data.join(",") === "2,3,0", "the engine kept in sacristan/listen loads and runs a model: " + JSON.stringify(run));
    const away = asked.filter((u) => !u.startsWith(origin) && !u.startsWith("blob:") && !u.startsWith("data:"));
    ok(away.length === 0, "nothing came from anywhere but this site: " + (away.join(", ") || "none"));
    ok(asked.some((u) => /listen\/ort-wasm-simd-threaded\.asyncify\.wasm$/.test(u)), "the engine's wasm came from sacristan/listen");

    // 3. A speech model that can't be fetched: reported in the Words card, and nothing is left busy
    await page.setRequestInterception(true);
    page.on("request", (r) => (/huggingface\.co/.test(r.url()) ? r.abort() : r.continue()));
    const fail = await page.evaluate(() => lsLoad(() => {}).then(() => ({ loaded: true }), (e) => ({ error: e.message })));
    ok(fail && fail.error, "a speech model that can't be fetched gives a reason: " + JSON.stringify(fail));
  } finally { await browser.close(); server.close(); }
  console.log(results.join("\n"));
  console.log(results.some((r) => r.startsWith("FAIL")) ? "SOME FAILED" : `ALL ${results.length} PASSED`);
})().catch((e) => { console.log(results.join("\n")); console.log("FAIL crashed: " + (e && e.stack || e)); server.close(); process.exit(1); });
