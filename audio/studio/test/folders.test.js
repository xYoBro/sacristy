// The two folders (folders.js), in jsdom: a new person presses once and gets Sacristy › Studio and Cartridges, a cartridge
// packs into Cartridges, and the one-time move takes Sources and Inbox out of an older Cartridges folder: every file
// copied and compared, the old copies cleared only when all arrived, and nothing cleared when one didn't.
// Usage (needs jsdom): cp ../lib.js . && SACRISTY_LAME_STUB=1 python3 ../build.py /tmp/S.html && node folders.test.js /tmp/S.html
const fs = require("fs"), path = require("path");
const { JSDOM } = require("jsdom");
const [, , file] = process.argv;
const html = fs.readFileSync(file, "utf8");
const results = []; const ok = (c, msg) => { results.push((c ? "PASS " : "FAIL ") + msg); if (!c) process.exitCode = 1; };

/* ---------- fake folders, with parents (for resolve) and byte slices ---------- */
let corrupt = null;   // a file name whose copy arrives wrong, to show nothing is cleared then
class FFile { constructor(name, data) { this.kind = "file"; this.name = name; this.data = data || new Uint8Array(0); }
  async createWritable() { const f = this; let buf = []; return { async write(d) { buf.push(d); }, async abort() { buf = []; }, async close() {
    const parts = []; for (const d of buf) parts.push(typeof d === "string" ? new TextEncoder().encode(d) : ArrayBuffer.isView(d) ? new Uint8Array(d.buffer, d.byteOffset, d.byteLength) : new Uint8Array(await d.arrayBuffer()));
    const n = parts.reduce((a, p) => a + p.length, 0); const o = new Uint8Array(n); let k = 0; for (const p of parts) { o.set(p, k); k += p.length; }
    if (corrupt === f.name && o.length) o[0] ^= 1;
    f.data = o; } }; }
  async getFile() { const d = this.data, blob = (x) => ({ size: x.length, arrayBuffer: async () => x.buffer.slice(x.byteOffset, x.byteOffset + x.byteLength), slice: (a, b) => blob(x.subarray(a, b)) }); return { ...blob(d), name: this.name, lastModified: 0 }; }
  async isSameEntry(o) { return o === this; } }
class FDir { constructor(name, parent) { this.kind = "directory"; this.name = name; this.parent = parent || null; this.e = new Map(); }
  async getDirectoryHandle(n, o = {}) { if (!this.e.has(n)) { if (!o.create) throw Object.assign(new Error("NotFound " + n), { name: "NotFoundError" }); this.e.set(n, new FDir(n, this)); } const x = this.e.get(n); if (x.kind !== "directory") throw new Error("TypeMismatch " + n); return x; }
  async getFileHandle(n, o = {}) { if (!this.e.has(n)) { if (!o.create) throw Object.assign(new Error("NotFound " + n), { name: "NotFoundError" }); this.e.set(n, new FFile(n)); } const x = this.e.get(n); if (x.kind !== "file") throw new Error("TypeMismatch " + n); return x; }
  async removeEntry(n, o = {}) { if (!this.e.has(n)) throw new Error("NotFound " + n); const x = this.e.get(n); if (x.kind === "directory" && x.e.size && !o.recursive) throw new Error("InvalidModification"); this.e.delete(n); }
  async *entries() { yield* [...this.e.entries()]; }
  async isSameEntry(o) { return o === this; }
  async resolve(child) { const p = []; for (let d = child; d; d = d.parent) { if (d === this) return p.reverse(); p.push(d.name); } return null; }
  async queryPermission() { return denied.has(this) ? "prompt" : "granted"; } async requestPermission() { denied.delete(this); return "granted"; } }
const denied = new Set();   // folders Chrome hasn't let Sacristan back into since it opened
function walk(d, p = "") { const out = {}; for (const [k, v] of d.e) { if (v.kind === "file") out[p + k] = v; else { out[p + k + "/"] = v; Object.assign(out, walk(v, p + k + "/")); } } return out; }
const mk = (d, p) => p.split("/").reduce((x, n) => { if (!x.e.has(n)) x.e.set(n, new FDir(n, x)); return x.e.get(n); }, d);
const put = (d, p, data) => { const parts = p.split("/"), name = parts.pop(), dd = parts.length ? mk(d, parts.join("/")) : d; dd.e.set(name, new FFile(name, typeof data === "string" ? new TextEncoder().encode(data) : data)); return dd.e.get(name); };
const txt = (f) => new TextDecoder().decode(f.data);
function copyIn(from, to) { for (const n of fs.readdirSync(from)) { const f = from + "/" + n;
  if (fs.statSync(f).isDirectory()) { const d = new FDir(n, to); to.e.set(n, d); copyIn(f, d); } else to.e.set(n, new FFile(n, new Uint8Array(fs.readFileSync(f)))); } }
function fakeIDB(store) {
  const req = (v) => { const r = {}; setTimeout(() => { r.result = v; r.onsuccess && r.onsuccess(); }, 0); return r; };
  const db = { createObjectStore() {}, transaction: () => { const t = { objectStore: () => ({ get: (k) => req(store[k]), put: (v, k) => { store[k] = v; setTimeout(() => t.oncomplete && t.oncomplete(), 0); } }) }; return t; } };
  return { open: () => req(db) };
}

const icloud = new FDir("iCloud Drive");
let picks = [];   // what the folder window returns, in order
const store = {};
const dom = new JSDOM(html, { runScripts: "dangerously", pretendToBeVisual: true, url: "https://studio.local/", beforeParse(w) {
  w.showDirectoryPicker = async () => { if (!picks.length) throw Object.assign(new Error("cancelled"), { name: "AbortError" }); return picks.shift(); };
  w.indexedDB = fakeIDB(store);
  w.Blob = Blob; w.Response = Response; w.TextEncoder = TextEncoder; w.TextDecoder = TextDecoder;
  w.navigator.mediaDevices = { getUserMedia: async () => { throw new Error("no mic needed here"); }, enumerateDevices: async () => [] };
  w.scrollTo = () => {}; w.URL.createObjectURL = () => "blob:x"; w.URL.revokeObjectURL = () => {};
  w.location.reload = () => {};
} });
const w = dom.window, doc = w.document, $ = (id) => doc.getElementById(id);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(f, what, ms = 20000) { const t0 = Date.now(); while (!f()) { if (Date.now() - t0 > ms) throw new Error("timeout: " + what); await sleep(20); } }
const S = (expr) => w.eval(expr);
const byText = (sel, rx) => [...doc.querySelectorAll(sel)].find((b) => rx.test(b.textContent));
const toastText = () => $("toast").textContent;
const STUDIO_README = fs.readFileSync(path.join(__dirname, "../../../folder/Studio READ ME FIRST.txt"), "utf8");
const FAMILY_README = fs.readFileSync(path.join(__dirname, "../../../folder/READ ME FIRST.txt"), "utf8");

(async () => {
  await sleep(80);

  /* ---------- new here: one press makes Sacristy › Studio and Cartridges ---------- */
  await until(() => !$("fdBox").classList.contains("hidden"), "the folders card");
  ok(/Start here: your folders/.test($("fdBox").textContent) && byText("#fdBox button", /^Choose where$/) && !/iCloud Drive, press New Folder/.test($("fdBox").textContent), "new on this Mac: Home shows one press, Choose where");
  const used = mk(icloud, "Used"); mk(used, "Sources");
  picks = [used]; byText("#fdBox button", /^Choose where$/).click(); await sleep(80);
  ok(/already a studio folder/.test(toastText()) && !used.e.has("Sacristy"), "a folder that's already a studio isn't made into another: " + toastText());
  const shared = mk(icloud, "Shared"); put(shared, "A.verger.zip", "x");
  picks = [shared]; byText("#fdBox button", /^Choose where$/).click(); await sleep(80);
  ok(/is a Cartridges folder/.test(toastText()) && !shared.e.has("Sacristy"), "nor a Cartridges folder: " + toastText());
  const busy = mk(icloud, "Busy"); put(busy, "Sacristy/notes.txt", "mine");
  picks = [busy]; byText("#fdBox button", /^Choose where$/).click(); await sleep(80);
  ok(/other things in it/.test(toastText()) && !busy.e.get("Sacristy").e.has("Studio"), "a Sacristy folder already holding other things is left alone: " + toastText());
  icloud.e.delete("Used"); icloud.e.delete("Shared"); icloud.e.delete("Busy");
  mk(icloud, "Photos"); put(icloud, "Photos/a.jpg", "x");
  picks = [icloud]; byText("#fdBox button", /^Choose where$/).click();
  await until(() => byText("#fdBox .fd-done", /Made: Sacristy › Studio and Cartridges/), "folders made");
  const studio = icloud.e.get("Sacristy").e.get("Studio"), out = icloud.e.get("Sacristy").e.get("Cartridges");
  ok(studio && out && [...icloud.e.get("Sacristy").e.keys()].sort().join("|") === "Cartridges|Studio", "a folder with things in it gets a Sacristy folder, holding Studio and Cartridges side by side");
  ok(studio.e.has("Sources") && studio.e.has("Inbox") && txt(studio.e.get("READ ME FIRST.txt")) === STUDIO_README, "Studio gets Sources, Inbox and its own READ ME FIRST");
  ok(txt(out.e.get("READ ME FIRST.txt")) === FAMILY_README && out.e.size === 1, "Cartridges gets only the family's READ ME FIRST");
  ok(store.lib === studio && store.out === out, "Sacristan remembers both");
  await sleep(1400);
  ok($("fdBox").classList.contains("hidden"), "with both made, the card goes");
  // an empty folder picked becomes Sacristy itself
  const keep = { ...store }; for (const k of Object.keys(store)) delete store[k];
  const fresh = mk(icloud, "My Sacristy");
  S(`state.lib = null; state.out = null`); await S("fdHome()");
  picks = [fresh]; byText("#fdBox button", /^Choose where$/).click();
  await until(() => byText("#fdBox .fd-done", /Made: My Sacristy › Studio/), "made in the empty folder");
  ok(!fresh.e.has("Sacristy") && fresh.e.get("Studio").e.has("Sources") && fresh.e.has("Cartridges"), "an empty folder is used as it is, with Studio and Cartridges inside");
  icloud.e.delete("My Sacristy"); for (const k of Object.keys(store)) delete store[k]; Object.assign(store, keep);
  S(`state.lib = null; state.out = null`); await sleep(1400);

  /* ---------- a cartridge in the studio packs into Cartridges ---------- */
  const ex = mk(studio, "Sources/Example Workouts"); copyIn(path.join(__dirname, "../../../cartridges/example-workouts"), ex);
  picks = [studio]; $("startBtn").click();
  await until(() => S("state.screen") !== "home" || !$("cartErr").classList.contains("hidden"), "opened");
  ok(S("state.lib") === studio && S("state.out") === out, "opening the studio knows where cartridges go: " + S("state.screen"));
  ok((await S("fdFin()")) === out, "a finished cartridge is written to Cartridges, not the studio");
  ok(S("libName()") === "Studio" && S("outName()") === "Cartridges", "messages name the folders as they are");

  // picking Cartridges by mistake opens the studio Sacristan knows
  S(`state.lib = null; state.out = null; show("home")`); await sleep(40);
  picks = [out]; $("startBtn").click();
  await until(() => S("state.lib") === studio, "the studio opens instead");
  ok(S("state.out") === out && $("cartErr").classList.contains("hidden"), "Cartridges picked on Home opens the studio, Cartridges kept as where cartridges go");

  /* ---------- the one-time move, from a Cartridges folder that holds everything ---------- */
  const old = mk(icloud, "Old Cartridges");
  put(old, "READ ME FIRST.txt", "CARTRIDGES (an older read me)");
  put(old, "Ninety Days.verger.zip", new Uint8Array([80, 75, 3, 4, 1, 2, 3]));
  copyIn(path.join(__dirname, "../../../cartridges/example-workouts"), mk(old, "Sources/Example Workouts"));
  const big = new Uint8Array(9 << 20).map((_, i) => (i * 7) & 255);   // over one compared stretch
  put(old, "Sources/Example Workouts/takes/long.flac", big);
  mk(old, "Sources/Example Workouts/Source/Older versions");   // an empty folder comes along too
  put(old, "Inbox/Filed/old memo.m4a", "memo");
  put(old, "Inbox/new walk.m4a", "walk");
  const snap = () => Object.entries(walk(old)).filter(([k, v]) => v.kind === "file" && /^(Sources|Inbox)\//.test(k)).map(([k, v]) => [k, Buffer.from(v.data).toString("base64")]);
  let before = snap();
  for (const k of Object.keys(store)) delete store[k];
  S(`state.lib = null; state.out = null; show("home")`); await sleep(40);
  picks = [old]; $("startBtn").click();
  await until(() => /Move your working files/.test($("fdBox").textContent), "the move card");
  ok(S("state.lib") === old && S("state.out") === old, "before the move, one folder is both");
  ok(/sharing doesn't change/.test($("fdBox").textContent) && byText("#fdBox button", /^Choose the studio folder$/) && /Any name works/.test($("fdBox").textContent) && !/iCloud Drive/.test($("fdBox").textContent), "Home offers the move, saying the cartridges and sharing stay put, any name, any place");
  // Chrome forgets the folder on reload: Home still shows the move is due, one press from going on
  await sleep(60); denied.add(old); S(`state.lib = null; state.out = null`); await S("fdHome()");
  ok(/one step left/.test($("fdBox").textContent) && byText("#fdBox button", /^Open Old Cartridges$/), "after a reload, Home asks to open the folder instead of hiding the move");
  byText("#fdBox button", /^Open Old Cartridges$/).click();
  await until(() => byText("#fdBox button", /^Choose the studio folder$/), "the move card again");
  ok(!denied.has(old), "one press lets Sacristan back in and shows the move");
  S(`show("home")`);
  const st2 = mk(icloud, "Sacristy Studio 2");
  picks = [mk(old, "Studio inside")]; byText("#fdBox button", /^Choose the studio folder$/).click(); await sleep(80);
  ok(/side by side/.test(toastText()), "the studio can't go inside Cartridges: " + toastText());
  old.e.delete("Studio inside");

  // a file still only in iCloud: nothing moves until it's on this Mac
  put(old, "Inbox/.late.m4a.icloud", "");
  picks = [st2]; byText("#fdBox button", /^Choose the studio folder$/).click();
  await until(() => byText("#fdBox button", /Check again/), "the iCloud stop");
  ok(/still only in iCloud/.test($("fdBox").textContent) && !st2.e.get("Sources").e.size, "a file only in iCloud stops the move before anything is copied");
  old.e.get("Inbox").e.delete(".late.m4a.icloud");
  byText("#fdBox button", /Check again/).click();
  await until(() => byText("#fdBox button", /^Move \d+ files/), "the move button");
  before = snap(); const n = before.length;
  ok(byText("#fdBox button", new RegExp(`^Move ${n} files`)), `one press moves all ${n} files: ` + byText("#fdBox button", /^Move/).textContent);

  // one copy arrives wrong: nothing is cleared, and a second press finishes it
  corrupt = "long.flac";
  byText("#fdBox button", /^Move \d+ files/).click();
  await until(() => byText("#fdBox button", /Try the move again/), "the failed run");
  ok(/didn't arrive, so nothing was cleared/.test($("fdBox").textContent) && old.e.has("Sources") && old.e.has("Inbox"), "a file that didn't arrive the same leaves every old copy in place");
  corrupt = null;
  byText("#fdBox button", /Try the move again/).click();
  await until(() => byText("#fdBox button", /^Move \d+ files/), "ready again");
  byText("#fdBox button", /^Move \d+ files/).click();
  await until(() => /Done\. All/.test($("fdBox").textContent), "done");
  const after = walk(st2);
  ok(before.every(([k, b64]) => after[k] && Buffer.from(after[k].data).toString("base64") === b64), "every file is in the studio folder, byte for byte");
  ok(after["Sources/Example Workouts/Source/Older versions/"], "empty folders come along too");
  ok([...old.e.keys()].sort().join("|") === "Ninety Days.verger.zip|READ ME FIRST.txt", "Cartridges keeps only the cartridges and READ ME FIRST: " + [...old.e.keys()].join(", "));
  ok(txt(old.e.get("READ ME FIRST.txt")) === FAMILY_README && txt(st2.e.get("READ ME FIRST.txt")) === STUDIO_README, "each folder's READ ME FIRST says what it holds");
  ok(store.lib === st2 && store.out === old && S("state.lib") === st2 && S("state.out") === old, "Sacristan opens the studio from now on, and packs into Cartridges");
  ok(byText("#fdBox button", /^Open Sacristy Studio 2$/), "and one press opens the studio");

  console.log(results.join("\n"));
  console.log(results.every((r) => r.startsWith("PASS")) ? "ALL PASS" : "SOME FAILED");
  process.exit(process.exitCode || 0);
})().catch((e) => { console.log(results.join("\n")); console.log("ERROR " + (e.stack || e)); process.exit(1); });
