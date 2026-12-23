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
  async removeEntry(n, o = {}) { if (!this.e.has(n)) throw Object.assign(new Error("NotFound " + n), { name: "NotFoundError" }); const x = this.e.get(n); if (x.kind === "directory" && x.e.size && !o.recursive) throw new Error("InvalidModification"); this.e.delete(n); }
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
  ok(/Where your work goes/.test($("fdBox").textContent) && $("fdBox").querySelector("details > summary") && byText("#hmStart button", /^Set up Sacristy$/) && !/iCloud Drive, press New Folder/.test($("fdBox").textContent), "new on this Mac: Home shows one press, Set up Sacristy");
  const used = mk(icloud, "Used"); mk(used, "Sources");
  const was = { ...store };
  picks = [used]; byText("#hmStart button", /^Set up Sacristy$/).click(); await until(() => S("state.lib") === used, "opened as it is"); await sleep(80);
  ok(!used.e.has("Sacristy") && !used.e.has("Studio"), "a folder from before is opened, not made into another");
  for (const k of Object.keys(store)) delete store[k]; Object.assign(store, was);
  S(`state.lib = null; state.out = null; state.home = null; $("otherLib").classList.add("hidden")`); await S("fdHome()"); await sleep(40);
  const shared = mk(icloud, "Shared"); put(shared, "A.verger.zip", "x");
  picks = [shared]; byText("#hmStart button", /^Set up Sacristy$/).click(); await sleep(80);
  ok(/is a Cartridges folder/.test(toastText()) && !shared.e.has("Sacristy"), "nor a Cartridges folder: " + toastText());
  const busy = mk(icloud, "Busy"); put(busy, "Sacristy/notes.txt", "mine");
  picks = [busy]; byText("#hmStart button", /^Set up Sacristy$/).click(); await sleep(80);
  ok(/other things in it/.test(toastText()) && !busy.e.get("Sacristy").e.has("Studio"), "a Sacristy folder already holding other things is left alone: " + toastText());
  icloud.e.delete("Used"); icloud.e.delete("Shared"); icloud.e.delete("Busy");
  mk(icloud, "Photos"); put(icloud, "Photos/a.jpg", "x");
  picks = [icloud]; byText("#hmStart button", /^Set up Sacristy$/).click();
  await until(() => /Made: Sacristy › Studio and Cartridges/.test(toastText()), "folders made");
  const studio = icloud.e.get("Sacristy").e.get("Studio"), out = icloud.e.get("Sacristy").e.get("Cartridges");
  ok(studio && out && [...icloud.e.get("Sacristy").e.keys()].sort().join("|") === "Cartridges|Studio", "a folder with things in it gets a Sacristy folder, holding Studio and Cartridges side by side");
  ok(studio.e.has("Sources") && studio.e.has("Inbox") && txt(studio.e.get("READ ME FIRST.txt")) === STUDIO_README, "Studio gets Sources, Inbox and its own READ ME FIRST");
  ok(txt(out.e.get("READ ME FIRST.txt")) === FAMILY_README && out.e.size === 1, "Cartridges gets only the family's READ ME FIRST");
  const sac = icloud.e.get("Sacristy");
  ok(store.home === sac && store.lib === studio && store.out === out, "Sacristan remembers Sacristy, and both inside it");
  await sleep(1400);
  ok($("fdBox").classList.contains("hidden"), "with both made, the card goes");
  // an empty folder picked becomes Sacristy itself
  const keep = { ...store }; for (const k of Object.keys(store)) delete store[k];
  const fresh = mk(icloud, "My Sacristy");
  S(`state.lib = null; state.out = null; state.home = null`); await S("fdHome()");
  picks = [fresh]; byText("#hmStart button", /^Set up Sacristy$/).click();
  await until(() => /Made: My Sacristy › Studio/.test(toastText()), "made in the empty folder"); await sleep(60);
  ok(!fresh.e.has("Sacristy") && fresh.e.get("Studio").e.has("Sources") && fresh.e.has("Cartridges"), "an empty folder is used as it is, with Studio and Cartridges inside");
  icloud.e.delete("My Sacristy"); for (const k of Object.keys(store)) delete store[k]; Object.assign(store, keep);
  S(`state.lib = null; state.out = null; state.home = null`); await sleep(1400);

  /* ---------- Sacristy is the one folder picked; Studio and Cartridges are found inside it ---------- */
  const ex = mk(studio, "Sources/Example Workouts"); copyIn(path.join(__dirname, "../../../cartridges/example-workouts"), ex);
  S(`state.lib = null; state.out = null; state.home = null; show("home")`); await sleep(40);
  $("cartErr").classList.add("hidden"); picks = [studio]; $("startBtn").click(); await until(() => !$("cartErr").classList.contains("hidden"), "studio refused");
  ok(/is the folder you work in\. Pick Sacristy, the folder it's in/.test($("cartErr").textContent) && !S("state.lib"), "picking Studio says to pick Sacristy instead: " + $("cartErr").textContent);
  picks = [out]; $("startBtn").click(); await sleep(120);
  ok(/is the folder you share, with the finished cartridges\. Pick Sacristy/.test($("cartErr").textContent) && !S("state.lib"), "so does picking Cartridges: " + $("cartErr").textContent);
  const stray = mk(icloud, "Photos");
  picks = [stray]; $("startBtn").click(); await sleep(120);
  ok(/isn't a Sacristy folder/.test($("cartErr").textContent), "and any other folder: " + $("cartErr").textContent);
  picks = [sac]; $("startBtn").click();
  await until(() => S("state.screen") !== "home" || S("state.lib") === studio, "opened");
  ok(S("state.lib") === studio && S("state.out") === out && S("state.home") === sac, "picking Sacristy opens Studio, with Cartridges as where cartridges go");
  ok((await S("fdFin()")) === out, "a finished cartridge is written to Cartridges, not the studio");
  ok(S("libName()") === "Studio" && S("outName()") === "Cartridges", "messages name the folders as they are");

  // renamed after it was set up: Chrome's saved Studio no longer opens, but Sacristy still finds it by its READ ME
  sac.e.delete("Studio"); studio.name = "Sacristan"; sac.e.set("Sacristan", studio);
  store.lib = new FDir("Studio"); store.out = new FDir("Cartridges");   // what Chrome kept, gone after the rename
  S(`state.lib = null; state.out = null; state.home = null; show("home")`); await sleep(40);
  ok((await S("fdKnown(true)")) === studio && S("state.out") === out && S("libName()") === "Sacristan", "a renamed Studio is still found, through Sacristy, with no folder to pick");
  ok(store.lib === studio && store.out === out, "and Sacristan remembers it as it is now");
  // Cartridges missing beside the studio: made again; two studios: a plain answer
  const sac2 = mk(icloud, "Two"); mk(sac2, "A/Sources"); put(sac2, "A/READ ME FIRST.txt", STUDIO_README); mk(sac2, "B/Sources"); put(sac2, "B/READ ME FIRST.txt", STUDIO_README);
  S(`state.lib = null; state.home = null`); picks = [sac2]; $("startBtn").click(); await sleep(150);
  ok(/holds two studio folders, A and B/.test($("cartErr").textContent) && !S("state.lib"), "two studios in one Sacristy get a plain answer: " + $("cartErr").textContent);
  sac2.e.delete("B");
  picks = [sac2]; $("startBtn").click(); await until(() => S("state.lib") === sac2.e.get("A"), "the one studio opens");
  ok(sac2.e.has("Cartridges") && txt(sac2.e.get("Cartridges").e.get("READ ME FIRST.txt")) === FAMILY_README && S("state.out") === sac2.e.get("Cartridges"), "a studio with no Cartridges beside it gets one made");
  icloud.e.delete("Two"); icloud.e.delete("Photos");
  for (const k of Object.keys(store)) delete store[k]; Object.assign(store, { home: sac, lib: studio, out: out });

  /* ---------- the one-time move, from a Cartridges folder that holds everything ---------- */
  const fam = mk(icloud, "Family Sacristy"), old = mk(fam, "Old Cartridges");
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
  S(`state.lib = null; state.out = null; state.home = null; show("home")`); await sleep(40);
  picks = [old]; $("startBtn").click();
  await until(() => /Move your working files/.test($("fdBox").textContent), "the move card, opened on its own");
  ok(S("state.lib") === old && /put Old Cartridges in a new folder named Sacristy/.test($("fdBox").textContent) && !byText("#fdBox button", /^Move/), "the old Cartridges picked on its own still opens; Home says to put it in a Sacristy folder first");
  S(`state.lib = null; state.out = null; state.home = null; show("home")`); await sleep(40);
  S(`$("fdBox").replaceChildren()`); picks = [fam]; $("startBtn").click();
  await until(() => S("state.home") === fam && /Move your working files/.test($("fdBox").textContent), "the move card");
  ok(S("state.lib") === old && S("state.out") === old && S("state.home") === fam, "before the move, one folder is both, inside Sacristy: " + [S("state.lib") && S("state.lib.name"), S("state.out") && S("state.out.name"), S("state.home") && S("state.home.name")]);
  ok(/sharing doesn't change/.test($("fdBox").textContent) && !byText("#fdBox button", /Choose/) && /moves them into Studio/.test($("fdBox").textContent), "Home offers the move with no folder to choose: Studio is made beside Cartridges");
  await until(() => byText("#fdBox button", /^Move \d+ files/), "the move button");
  // Chrome forgets the folder on reload: Home still shows the move is due, one press from going on
  denied.add(fam); denied.add(old); S(`state.lib = null; state.out = null; state.home = null`); await S("fdHome()");
  ok(/one step left/.test($("fdBox").textContent) && byText("#fdBox button", /^Open Family Sacristy$/), "after a reload, Home asks to open Sacristy instead of hiding the move");
  denied.delete(old); byText("#fdBox button", /^Open Family Sacristy$/).click();
  await until(() => byText("#fdBox button", /^Move \d+ files/), "the move card again");
  ok(!denied.has(fam), "one press lets Sacristan back in and shows the move");
  S(`show("home")`);

  // a Studio folder already there with other things in it: nothing moves
  put(fam, "Studio/notes.txt", "mine");
  byText("#fdBox button", /^Move \d+ files/).click();
  await until(() => byText("#fdBox button", /Try the move again/), "the stop");
  ok(/already has a folder named Studio/.test($("fdBox").textContent) && /Nothing was moved/.test($("fdBox").textContent) && old.e.has("Sources"), "a Studio with other things in it stops the move: nothing copied, nothing cleared");
  fam.e.delete("Studio");

  // a file still only in iCloud: nothing moves until it's on this Mac
  put(old, "Inbox/.late.m4a.icloud", "");
  byText("#fdBox button", /Try the move again/).click();
  await until(() => byText("#fdBox button", /Check again/), "the iCloud stop");
  ok(/still only in iCloud/.test($("fdBox").textContent) && !fam.e.has("Studio"), "a file only in iCloud stops the move before anything is copied");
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
  const st2 = fam.e.get("Studio"), after = walk(st2);
  ok(st2 && before.every(([k, b64]) => after[k] && Buffer.from(after[k].data).toString("base64") === b64), "every file is in Studio, beside Cartridges, byte for byte");
  ok(after["Sources/Example Workouts/Source/Older versions/"], "empty folders come along too");
  ok([...old.e.keys()].sort().join("|") === "Ninety Days.verger.zip|READ ME FIRST.txt", "Cartridges keeps only the cartridges and READ ME FIRST: " + [...old.e.keys()].join(", "));
  ok(txt(old.e.get("READ ME FIRST.txt")) === FAMILY_README && txt(st2.e.get("READ ME FIRST.txt")) === STUDIO_README, "each folder's READ ME FIRST says what it holds");
  ok(store.home === fam && store.lib === st2 && store.out === old && S("state.lib") === st2 && S("state.out") === old && !store.moveDue, "Sacristan opens Studio from now on, through Sacristy, and packs into Cartridges");
  ok(byText("#fdBox button", /^Open Studio$/), "and one press opens it");

  console.log(results.join("\n"));
  console.log(results.every((r) => r.startsWith("PASS")) ? "ALL PASS" : "SOME FAILED");
  process.exit(process.exitCode || 0);
})().catch((e) => { console.log(results.join("\n")); console.log("ERROR " + (e.stack || e)); process.exit(1); });
