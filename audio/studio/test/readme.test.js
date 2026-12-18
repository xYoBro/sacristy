// READ ME FIRST.txt (readme.js): from the web address, Sacristan keeps that one plain file current in the Cartridges folder, and writes nothing else there.
// Usage (needs jsdom): cp ../lib.js . && SACRISTY_LAME_STUB=1 python3 ../build.py /tmp/S.html && node readme.test.js /tmp/S.html
const fs = require("fs"), path = require("path"), { JSDOM } = require("jsdom");
const REPO = path.join(__dirname, "../../.."), html = fs.readFileSync(process.argv[2], "utf8");
let pass = 0, fail = 0; const ok = (c, m) => { console.log((c ? "PASS " : "FAIL ") + m); c ? pass++ : fail++; };
class FFile { constructor(name) { this.kind = "file"; this.name = name; this.data = new Uint8Array(0); this.writes = 0; }
  async createWritable() { const f = this, buf = []; return { async write(d) { buf.push(typeof d === "string" ? new TextEncoder().encode(d) : d); }, async close() {
    const n = buf.reduce((a, p) => a + p.length, 0), o = new Uint8Array(n); let k = 0; for (const p of buf) { o.set(p, k); k += p.length; } f.data = o; f.writes++; } }; }
  async getFile() { const d = this.data; return { arrayBuffer: async () => d.buffer.slice(d.byteOffset, d.byteOffset + d.byteLength) }; } }
class FDir { constructor(name) { this.kind = "directory"; this.name = name; this.e = new Map(); }
  async getDirectoryHandle(n, o = {}) { if (!this.e.has(n)) { if (!o.create) throw Object.assign(new Error("NotFound " + n), { name: "NotFoundError" }); this.e.set(n, new FDir(n)); } return this.e.get(n); }
  async getFileHandle(n, o = {}) { if (!this.e.has(n)) { if (!o.create) throw Object.assign(new Error("NotFound " + n), { name: "NotFoundError" }); this.e.set(n, new FFile(n)); } return this.e.get(n); }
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
  const want = fs.readFileSync(path.join(REPO, "folder", "READ ME FIRST.txt"));

  const local = open("file:///Users/x/Code/sacristy/sacristan/index.html");
  ok((await local.eval("refreshReadme")(lib)) === 0 && !lib.e.has("READ ME FIRST.txt"), "opened from a local copy (file://): nothing is written");

  const w = open("https://xyobro.github.io/sacristy/sacristan/");
  const n1 = await w.eval("refreshReadme")(lib), all = walk(lib);
  ok(n1 === 1 && Buffer.from(all["READ ME FIRST.txt"].data).equals(want), "from the web: READ ME FIRST.txt is written, the same as folder/READ ME FIRST.txt");
  ok(Object.keys(all).sort().join("|") === ["A Course.verger.zip", "READ ME FIRST.txt", "Sources/A Course/take.flac"].join("|"), "nothing else is written: no app code, no offline copy, no Start Here");
  ok(take.writes === 0 && take.data.join() === "1,2,3" && zipF.writes === 0, "recordings and cartridges are never touched");
  ok((await w.eval("refreshReadme")(lib)) === 0 && all["READ ME FIRST.txt"].writes === 1, "opened again with nothing new: nothing is rewritten");
  all["READ ME FIRST.txt"].data = new TextEncoder().encode("an older read me");
  ok((await w.eval("refreshReadme")(lib)) === 1 && Buffer.from(walk(lib)["READ ME FIRST.txt"].data).equals(want), "an older READ ME FIRST.txt is brought up to date");
  ok(!/\/(Users|home)\//.test(want.toString()) && !/Sacristy \(offline copy\)|Start Here/.test(want.toString()), "the read me names no one's paths and no app files in the folder");
  console.log(`${pass} pass, ${fail} fail`); process.exit(fail ? 1 : 0);
})().catch((e) => { console.log("FAIL threw: " + e.stack); process.exit(1); });
