// The offline copy (offline.js): from the web address, Sacristan keeps itself, Verger and the guides in the folder it opened.
// Usage (needs jsdom): cp ../lib.js . && SACRISTY_LAME_STUB=1 python3 ../build.py /tmp/S.html && node offline.test.js /tmp/S.html
const fs = require("fs"), path = require("path"), { JSDOM } = require("jsdom");
const REPO = path.join(__dirname, "../../.."), html = fs.readFileSync(process.argv[2], "utf8");
let pass = 0, fail = 0; const ok = (c, m) => { console.log((c ? "PASS " : "FAIL ") + m); c ? pass++ : fail++; };
class FFile { constructor(name) { this.kind = "file"; this.name = name; this.data = new Uint8Array(0); this.writes = 0; }
  async createWritable() { const f = this, buf = []; return { async write(d) { buf.push(typeof d === "string" ? new TextEncoder().encode(d) : d); }, async close() {
    const n = buf.reduce((a, p) => a + p.length, 0), o = new Uint8Array(n); let k = 0; for (const p of buf) { o.set(p, k); k += p.length; } f.data = o; f.writes++; } }; }
  async getFile() { const d = this.data; return { arrayBuffer: async () => d.buffer.slice(d.byteOffset, d.byteOffset + d.byteLength) }; } }
class FDir { constructor(name) { this.kind = "directory"; this.name = name; this.e = new Map(); }
  async getDirectoryHandle(n, o = {}) { if (!this.e.has(n)) { if (!o.create) throw new Error("NotFound " + n); this.e.set(n, new FDir(n)); } return this.e.get(n); }
  async getFileHandle(n, o = {}) { if (!this.e.has(n)) { if (!o.create) throw new Error("NotFound " + n); this.e.set(n, new FFile(n)); } return this.e.get(n); }
  async *entries() { yield* [...this.e.entries()]; } }
const walk = (d, pre = "", out = {}) => { for (const [n, h] of d.e) h.kind === "file" ? (out[pre + n] = h) : walk(h, pre + n + "/", out); return out; };
const served = {}, asked = [];   // what GitHub Pages would serve for the sacristy site
const fetchFrom = (url) => { const u = new URL(url); asked.push(u.pathname);
  const p = decodeURIComponent(u.pathname).replace(/^\/sacristy\//, ""), f = served[p] !== undefined ? null : path.join(REPO, p);
  const body = served[p] !== undefined ? served[p] : u.pathname.startsWith("/sacristy/") && fs.existsSync(f) && fs.statSync(f).isFile() ? fs.readFileSync(f) : null;
  return Promise.resolve(body === null ? { ok: false, status: 404 } : { ok: true, arrayBuffer: async () => new Uint8Array(body).buffer }); };
const open = (url) => new JSDOM(html, { runScripts: "dangerously", pretendToBeVisual: true, url, beforeParse(w) {
  w.fetch = fetchFrom; w.TextEncoder = TextEncoder; w.TextDecoder = TextDecoder; w.scrollTo = () => {};
  w.indexedDB = { open: () => { const r = {}; setTimeout(() => { r.result = { createObjectStore() {}, transaction: () => ({ objectStore: () => ({ get: () => { const q = {}; setTimeout(() => q.onsuccess && q.onsuccess(), 0); return q; }, put() {} }) }) }; r.onsuccess && r.onsuccess(); }, 0); return r; } };
} }).window;
(async () => {
  const lib = new FDir("Cartridges"), src = await (await lib.getDirectoryHandle("Sources", { create: true })).getDirectoryHandle("A Course", { create: true });
  const take = await src.getFileHandle("take.flac", { create: true }); take.data = new Uint8Array([1, 2, 3]);
  const zipF = await lib.getFileHandle("A Course.verger.zip", { create: true }); zipF.data = new Uint8Array([9]);
  served["index.html"] = fs.readFileSync(process.argv[2]);

  const local = open("file:///Users/x/Cartridges/Sacristy%20(offline%20copy)/Sacristan.html");
  ok((await local.eval("refreshOffline")(lib)) === 0 && !lib.e.has("Sacristy (offline copy)"), "opened from the offline copy itself (file://): nothing is written");

  const w = open("https://xyobro.github.io/sacristy/");
  const n1 = await w.eval("refreshOffline")(lib), all = walk(lib), off = "Sacristy (offline copy)/";
  const vfiles = JSON.parse(html.match(/const OFFLINE = (\{.*?\});/)[1]).verger;
  ok(n1 > 10, `first open from the web: the offline copy is written (${n1} files)`);
  ok(Buffer.from(all[off + "Sacristan.html"].data).equals(served["index.html"]), "Sacristan.html is this very page");
  ok(vfiles.includes("index.html") && vfiles.every((f) => all[off + "Verger/" + f] && Buffer.from(all[off + "Verger/" + f].data).equals(fs.readFileSync(path.join(REPO, "verger", f)))), `Verger's ${vfiles.length} files, the same bytes as the verger submodule`);
  ok(!vfiles.some((f) => /^(test|tools)\//.test(f)), "Verger's tests and tools are left out");
  ok(!!all["Start Here.html"] && !!all["READ ME FIRST.txt"], "Start Here and READ ME FIRST at the top of the folder");
  ok(["Cartridge format.md", "Design an experience.md", "Write a cartridge with an LLM.md", "Cartridges explained.md"].every((f) => all[off + f]), "the guides are in the offline copy");
  const wl = new TextDecoder().decode(all[off + "Open Verger.webloc"].data);
  ok(/<string>https:\/\/xyobro\.github\.io\/verger\/<\/string>/.test(wl) && /sacristy\//.test(new TextDecoder().decode(all[off + "Open Sacristan.webloc"].data)), "shortcuts to both web addresses");
  ok(take.writes === 0 && take.data.join() === "1,2,3" && zipF.writes === 0, "recordings and cartridges are never touched");
  ok(Object.keys(all).every((k) => k.startsWith(off) || ["Start Here.html", "READ ME FIRST.txt", "Sources/A Course/take.flac", "A Course.verger.zip"].includes(k)), "nothing written anywhere else");
  ok(!Object.keys(all).some((k) => /\.command$/.test(k)), "the Mac helpers are left to the one-time move (a browser can't make them runnable)");

  ok((await w.eval("refreshOffline")(lib)) === 0, "opened again with nothing new: nothing is rewritten");
  served["verger/index.html"] = Buffer.from("<!doctype html><p>a newer Verger");
  const n3 = await w.eval("refreshOffline")(lib);
  ok(n3 === 1 && new TextDecoder().decode(walk(lib)[off + "Verger/index.html"].data).includes("newer"), "a newer Verger: only that file is written");

  for (const k of Object.keys(served)) delete served[k];
  served["index.html"] = fs.readFileSync(process.argv[2]);
  const gone = walk(lib)[off + "Verger/index.html"].data;
  served["verger/FORMAT.md"] = undefined; const w2 = open("https://xyobro.github.io/sacristy/");
  const realFetch = w2.fetch; w2.fetch = () => Promise.reject(new Error("offline"));
  ok((await w2.eval("refreshOffline")(lib)) === 0 && walk(lib)[off + "Verger/index.html"].data === gone, "no internet: the copy already there is kept as it is");
  console.log(`${pass} pass, ${fail} fail`); process.exit(fail ? 1 : 0);
})().catch((e) => { console.log("FAIL threw: " + e.stack); process.exit(1); });
