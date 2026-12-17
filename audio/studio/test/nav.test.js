// Getting around Sacristan, in jsdom: every screen but Home opens with the same bar (Sacristan › … › where you are),
// every name on it goes back there, the browser's Back takes one step back along it and stops at Home, and nothing
// leaves mid-work. A screen with no way back or home fails here.
// Usage (needs jsdom): cp ../lib.js . && SACRISTY_LAME_STUB=1 python3 ../build.py /tmp/S.html && node nav.test.js /tmp/S.html
const fs = require("fs"), path = require("path");
const { JSDOM } = require("jsdom");
const [, , file] = process.argv;
const html = fs.readFileSync(file, "utf8");
const results = []; const ok = (c, msg) => { results.push((c ? "PASS " : "FAIL ") + msg); if (!c) process.exitCode = 1; };

/* ---------- fake folder (as in playback.test.js, with file dates) ---------- */
let clockMs = Date.parse("2022-03-01T12:00:00Z");
class FFile { constructor(name, data) { this.kind = "file"; this.name = name; this.data = data || new Uint8Array(0); this.mtime = clockMs; this.writes = 0; }
  async createWritable() { const f = this; let buf = []; return { async write(d) { buf.push(d); }, async abort() { buf = []; }, async close() {
    const parts = []; for (const d of buf) parts.push(typeof d === "string" ? new TextEncoder().encode(d) : ArrayBuffer.isView(d) ? new Uint8Array(d.buffer, d.byteOffset, d.byteLength) : new Uint8Array(await d.arrayBuffer()));
    const n = parts.reduce((a, p) => a + p.length, 0); const o = new Uint8Array(n); let k = 0; for (const p of parts) { o.set(p, k); k += p.length; } f.data = o; f.mtime = ++clockMs; f.writes++; } }; }
  async getFile() { const d = this.data; return { arrayBuffer: async () => d.buffer.slice(d.byteOffset, d.byteOffset + d.byteLength), size: d.length, lastModified: this.mtime, name: this.name }; } }
class FDir { constructor(name) { this.kind = "directory"; this.name = name; this.e = new Map(); }
  async getDirectoryHandle(n, o = {}) { if (!this.e.has(n)) { if (!o.create) throw Object.assign(new Error("NotFound " + n), { name: "NotFoundError" }); this.e.set(n, new FDir(n)); } const x = this.e.get(n); if (x.kind !== "directory") throw new Error("TypeMismatch " + n); return x; }
  async getFileHandle(n, o = {}) { if (!this.e.has(n)) { if (!o.create) throw Object.assign(new Error("NotFound " + n), { name: "NotFoundError" }); this.e.set(n, new FFile(n)); } const x = this.e.get(n); if (x.kind !== "file") throw new Error("TypeMismatch " + n); return x; }
  async removeEntry(n) { if (!this.e.has(n)) throw new Error("NotFound " + n); this.e.delete(n); }
  async *entries() { yield* [...this.e.entries()]; }
  async queryPermission() { return "granted"; } async requestPermission() { return "granted"; } }
function walk(d, p = "") { const out = {}; for (const [k, v] of d.e) { if (v.kind === "file") out[p + k] = v; else Object.assign(out, walk(v, p + k + "/")); } return out; }
const mk = (d, path) => path.split("/").reduce((x, n) => { if (!x.e.has(n)) x.e.set(n, new FDir(n)); return x.e.get(n); }, d);
const put = (d, path, data) => { const parts = path.split("/"), name = parts.pop(), dd = parts.length ? mk(d, parts.join("/")) : d; dd.e.set(name, new FFile(name, typeof data === "string" ? new TextEncoder().encode(data) : data)); return dd.e.get(name); };

function fakeIDB(store) {
  const req = (v) => { const r = {}; setTimeout(() => { r.result = v; r.onsuccess && r.onsuccess(); }, 0); return r; };
  const db = { createObjectStore() {}, transaction: () => { const t = { objectStore: () => ({ get: (k) => req(store[k]), put: (v, k) => { store[k] = v; setTimeout(() => t.oncomplete && t.oncomplete(), 0); } }) }; return t; } };
  return { open: () => req(db) };
}


/* ---------- the Cartridges folder: a course, the Bible kind, workouts, an Inbox ---------- */
const FIX = process.env.SACRISTY_FIXTURES || __dirname + "/fixtures";
const library = new FDir("Cartridges"), sources = mk(library, "Sources");
function copyIn(from, to) { for (const n of fs.readdirSync(from)) { const f = from + "/" + n;
  if (fs.statSync(f).isDirectory()) { const d = new FDir(n); to.e.set(n, d); copyIn(f, d); } else to.e.set(n, new FFile(n, new Uint8Array(fs.readFileSync(f)))); } }
copyIn(FIX + "/course", mk(sources, "Daily course"));
put(mk(sources, "Bible readings"), "cartridge.json", fs.readFileSync(FIX + "/readings/cartridge.json", "utf8"));
copyIn(path.join(__dirname, "../../../cartridges/example-workouts"), mk(sources, "Example Workouts"));
mk(library, "Inbox");

const dom = new JSDOM(html, { runScripts: "dangerously", pretendToBeVisual: true, url: "https://studio.local/", beforeParse(w) {
  w.showDirectoryPicker = async () => library; w.indexedDB = fakeIDB({});
  w.Blob = Blob; w.Response = Response; w.TextEncoder = TextEncoder; w.TextDecoder = TextDecoder;
  w.navigator.mediaDevices = { getUserMedia: async () => { throw new Error("no mic needed here"); }, enumerateDevices: async () => [] };
  w.scrollTo = () => {}; w.URL.createObjectURL = () => "blob:x"; w.URL.revokeObjectURL = () => {};
} });
const w = dom.window, doc = w.document, $ = (id) => doc.getElementById(id);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(f, what, ms = 20000) { const t0 = Date.now(); while (!f()) { if (Date.now() - t0 > ms) throw new Error("timeout: " + what); await sleep(20); } }
const S = (expr) => w.eval(expr);
const scr = () => S("state.screen");
const bar = () => { const el = $(scr()); return el && el.querySelector(".trail"); };
const trail = () => { const b = bar(); return b ? [...b.querySelectorAll("a.tr, b")].map((x) => x.textContent).join(" › ") : ""; };
const up = () => bar().querySelector("a.up"), homeLink = () => bar().querySelector("a.home");
const back = async () => { w.history.back(); await sleep(80); };
const pick = async (name) => {
  S(`show("home")`); $("startBtn").click();
  await until(() => !$("cartPick").classList.contains("hidden"), "the list of cartridges");
  [...$("cartPick").querySelectorAll("button")].find((b) => b.textContent === name).click();
};
// What every screen's bar must be: Home first, this screen last, each name before it a way back.
function barOk(want, what) {
  const b = bar(), links = b ? [...b.querySelectorAll("a.tr")] : [], last = b && b.lastElementChild;
  ok(trail() === want && links[0] && links[0].classList.contains("home") && last && last.tagName === "B" && last.getAttribute("aria-current") === "page" && links.every((a) => a.getAttribute("href") === "#"),
    `${what}: the bar reads ${trail() || "(nothing)"}`);
}

(async () => {
  await sleep(60);
  /* ---------- no dead ends: every screen has the bar ---------- */
  const screens = S("SCREENS"), ways = S("Object.keys(NAV_WAY)");
  for (const id of screens) {
    if (id === "home" || id === "unsupported") continue;
    const n = $(id).querySelectorAll("nav.trail").length;
    ok(n === 1 && ways.includes(id), `the ${id} screen has one bar and a way back (${n} bar${n === 1 ? "" : "s"})`);
  }
  ok(!$("home").querySelector(".trail"), "Home has no bar: it is where every bar starts");
  ok(!["backLib", "dvBack", "ibBack", "ncBack"].some((id) => $(id)), "the old one-off back links are gone, so there is one way to go back");

  /* ---------- the Inbox and Start a new cartridge, from Home ---------- */
  $("inboxBtn").click(); await until(() => scr() === "inbox", "Inbox");
  barOk("Sacristan › Inbox", "the Inbox from Home");
  ok(homeLink().title === "Home" && up() === homeLink(), "Sacristan is the way back and the way home here");
  homeLink().click(); await until(() => scr() === "home", "home");
  ok(true, "Sacristan goes home");
  $("newBtn").click(); await until(() => scr() === "newcart", "new cartridge");
  barOk("Sacristan › Start a new cartridge", "Start a new cartridge from Home");
  await back();
  ok(scr() === "home", "the browser's Back goes home from it: " + scr());

  /* ---------- a one-file cartridge: its page, Inbox and director's view ---------- */
  $("newBtn").click(); await until(() => scr() === "newcart", "new cartridge 2");
  $("ncKind").value = "recordings"; $("ncKind").dispatchEvent(new w.Event("change"));
  $("ncName").value = "Home life"; $("ncMake").click();
  await until(() => scr() === "whole", "the new cartridge's page");
  barOk("Sacristan › Home life", "a one-file cartridge's page (where Game nights had no way back)");
  $("whInbox").click(); await until(() => scr() === "inbox", "its Inbox");
  barOk("Sacristan › Home life › Inbox", "the Inbox opened from the cartridge keeps the way you came");
  up().click(); await until(() => scr() === "whole", "back to the page");
  ok(true, "one step back from that Inbox is the cartridge's page");
  $("whDirector").click(); await until(() => scr() === "director", "its director's view");
  barOk("Sacristan › Home life › Director's view", "the director's view");
  await back();
  ok(scr() === "whole", "the browser's Back takes one step: director's view to the cartridge's page (" + scr() + ")");
  await back();
  ok(scr() === "home", "and one more: to Home (" + scr() + ")");
  ok(!$("resumeBtn").classList.contains("hidden") && $("resumeBtn").textContent === "Continue “Home life”", "Home offers the open cartridge: " + $("resumeBtn").textContent);
  await back();
  ok(scr() === "home", "Back stops at Home");
  $("resumeBtn").click(); await until(() => scr() === "whole", "Continue");
  ok(true, "Continue goes back to the cartridge's page");

  // leaving mid-work says why instead
  S("WH.running = true"); homeLink().click(); await sleep(40);
  ok(scr() === "whole" && /Finish is still running/.test($("toast").textContent), "while Finish runs, Sacristan stays and says why: " + $("toast").textContent);
  await back();
  ok(scr() === "whole", "the browser's Back stays too");
  S("WH.running = false");
  await back();
  ok(scr() === "home", "once it's done, Back goes home");

  /* ---------- a course: mic, days, a day, director's view ---------- */
  await pick("Daily course"); await until(() => scr() === "setup", "setup");
  const T = S("DATA.title"), steps = S("W.steps");
  barOk(`Sacristan › ${T} › Set up the mic`, "setting up the mic");
  up().click(); await until(() => scr() === "library", "the days");
  barOk(`Sacristan › ${T}`, "the course's days");
  ok(S("state.session") === null && !S("eng.stream"), "leaving the mic checks unfinished puts the mic down");
  S("state.day = DAYS[1]"); S(`show("done")`);
  barOk(`Sacristan › ${T} › ${S("DAYS[1].title")}`, "a finished day");
  up().click(); await until(() => scr() === "library", "days again");
  S("state.day = DAYS[2]"); S(`show("record")`);
  barOk(`Sacristan › ${T} › ${S("DAYS[2].title")}`, "recording a day");
  S("eng.recording = true"); up().click(); await sleep(40);
  ok(scr() === "record" && /A take is recording/.test($("toast").textContent), "while a take records, the bar stays and says why");
  S("eng.recording = false"); up().click(); await until(() => scr() === "library", "days from record");
  $("libDirector").click(); await until(() => scr() === "director", "course director");
  barOk(`Sacristan › ${T} › Director's view`, "the course's director's view");
  bar().querySelector("a.cart").click(); await until(() => scr() === "library", "days from director");
  ok(true, "the cartridge's name goes to its " + steps.toLowerCase());

  /* ---------- the Bible kind and workouts ---------- */
  await pick("Bible readings"); await until(() => scr() === "readings", "readings");
  const RT = S("RD.cart.title");
  barOk(`Sacristan › ${RT}`, "a readings cartridge's page");
  // (its director's view needs the Bible's own files; readings-studio.test.js goes back from it by the bar)
  homeLink().click(); await until(() => scr() === "home", "home from readings");

  await pick("Example Workouts"); await until(() => scr() === "workouts" && !$("wkPack").disabled, "workouts");
  const KT = S("WK.cart.title");
  barOk(`Sacristan › ${KT}`, "a workouts cartridge's page");
  $("wkOpenEdit").click(); await until(() => !$("wkEdit").classList.contains("hidden"), "edit");
  barOk(`Sacristan › ${KT} › Edit the workouts`, "editing the workouts");
  up().click(); await sleep(40);
  ok(scr() === "workouts" && $("wkEdit").classList.contains("hidden"), "one step back closes the editor, unsaved");
  await back();
  ok(scr() === "home", "and Back from the page goes home");

  /* ---------- the quality report's own tab ---------- */
  let opened = null; w.open = (u) => { opened = u; return null; }; let made = "";
  w.URL.createObjectURL = (b) => { made = b; return "blob:report"; };
  await S(`navReport(new TextEncoder().encode("<!doctype html><title>Quality report</title><style>body{}</style><h1>Home life: quality report</h1>"))`);
  const shown = made ? await made.text() : "";
  ok(opened === "blob:report" && /window\.close\(\)/.test(shown) && /Back to Sacristan/.test(shown) && shown.indexOf("Back to Sacristan") < shown.indexOf("<h1>"), "the quality report opens with a way back at its top, which closes its tab");

  console.log(results.join("\n"));
  console.log(results.filter((r) => r.startsWith("FAIL")).length ? "SOME FAILED" : "ALL PASS");
  process.exit();
})().catch((e) => { console.log(results.join("\n")); console.log("CRASH", e && e.stack || e); console.log("screen:", S("state.screen"), "| bar:", trail(), "| toast:", $("toast").textContent); process.exit(1); });
