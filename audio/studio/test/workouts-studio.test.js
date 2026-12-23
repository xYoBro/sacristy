// Drives Sacristan's workouts screen in jsdom with an in-memory Cartridges folder holding the example workouts cartridge.
// Usage (needs jsdom): SACRISTY_LAME_STUB=1 python3 ../build.py /tmp/S.html && node workouts-studio.test.js /tmp/S.html
const fs = require("fs"), path = require("path"), zlib = require("zlib");
const { JSDOM } = require("jsdom");
const html = fs.readFileSync(process.argv[2], "utf8");
let fail = 0; const ok = (c, m) => { console.log((c ? "PASS " : "FAIL ") + m); if (!c) fail++; };

class FFile { constructor(name, data) { this.kind = "file"; this.name = name; this.data = data || new Uint8Array(0); }
  async createWritable() { const f = this; let buf = []; return { async write(d) { buf.push(d); }, async abort() { buf = []; }, async close() {
    const parts = []; for (const d of buf) parts.push(typeof d === "string" ? new TextEncoder().encode(d) : ArrayBuffer.isView(d) ? new Uint8Array(d.buffer, d.byteOffset, d.byteLength) : new Uint8Array(await d.arrayBuffer()));
    const o = new Uint8Array(parts.reduce((a, p) => a + p.length, 0)); let k = 0; for (const p of parts) { o.set(p, k); k += p.length; } f.data = o; } }; }
  async getFile() { const d = this.data; return { arrayBuffer: async () => d.buffer.slice(d.byteOffset, d.byteOffset + d.byteLength), size: d.length, lastModified: 1, name: this.name }; } }
class FDir { constructor(name) { this.kind = "directory"; this.name = name; this.e = new Map(); }
  async getDirectoryHandle(n, o = {}) { if (!this.e.has(n)) { if (!o.create) throw Object.assign(new Error("NotFound " + n), { name: "NotFoundError" }); this.e.set(n, new FDir(n)); } return this.e.get(n); }
  async getFileHandle(n, o = {}) { if (!this.e.has(n)) { if (!o.create) throw Object.assign(new Error("NotFound " + n), { name: "NotFoundError" }); this.e.set(n, new FFile(n)); } return this.e.get(n); }
  async removeEntry(n) { this.e.delete(n); }
  async *entries() { yield* [...this.e.entries()]; }
  async queryPermission() { return "granted"; } async requestPermission() { return "granted"; } }
const mk = (d, p) => p.split("/").reduce((x, n) => { if (!x.e.has(n)) x.e.set(n, new FDir(n)); return x.e.get(n); }, d);
const text = (d, p) => { const parts = p.split("/"), n = parts.pop(); let x = d; for (const q of parts) { x = x.e.get(q); if (!x) return null; } const f = x.e.get(n); return f ? new TextDecoder().decode(f.data) : null; };
const library = new FDir("Cartridges"), sources = mk(library, "Sources");
const cart = mk(sources, "Example Workouts");
(function copyIn(from, to) { for (const n of fs.readdirSync(from)) { const f = from + "/" + n;
  if (fs.statSync(f).isDirectory()) { const d = new FDir(n); to.e.set(n, d); copyIn(f, d); } else to.e.set(n, new FFile(n, new Uint8Array(fs.readFileSync(f)))); } })(path.join(__dirname, "../../../cartridges/example-workouts"), cart);
// a picture on the page, to see it packed
cart.e.get("Source").e.get("pages").e.set("Breathing.md", new FFile("Breathing.md", new TextEncoder().encode("# Breathing between sets\n\n![Box breathing](box.png)\n\nIn for four, hold, out for four.\n")));
cart.e.get("Source").e.get("pages").e.set("box.png", new FFile("box.png", new Uint8Array([137, 80, 78, 71, 1, 2, 3])));

function unzip(u8) {
  const v = new DataView(u8.buffer, u8.byteOffset, u8.byteLength); let e = u8.length - 22; while (v.getUint32(e, true) !== 0x06054b50) e--;
  const n = v.getUint16(e + 10, true); let o = v.getUint32(e + 16, true); const out = {};
  for (let i = 0; i < n; i++) {
    const meth = v.getUint16(o + 10, true), cs = v.getUint32(o + 20, true), nl = v.getUint16(o + 28, true), xl = v.getUint16(o + 30, true), cl = v.getUint16(o + 32, true), lo = v.getUint32(o + 42, true);
    const name = new TextDecoder().decode(u8.subarray(o + 46, o + 46 + nl)), ds = lo + 30 + v.getUint16(lo + 26, true) + v.getUint16(lo + 28, true), raw = u8.subarray(ds, ds + cs);
    out[name] = meth === 8 ? new Uint8Array(zlib.inflateRawSync(raw)) : raw; o += 46 + nl + xl + cl;
  }
  return out;
}
const dom = new JSDOM(html, { runScripts: "dangerously", pretendToBeVisual: true, url: "https://studio.local/", beforeParse(w) {
  w.showDirectoryPicker = async () => library; w.Blob = Blob; w.Response = Response; w.TextEncoder = TextEncoder; w.TextDecoder = TextDecoder;
  w.navigator.mediaDevices = { getUserMedia: async () => { throw new Error("no mic here"); }, enumerateDevices: async () => [] };
  w.scrollTo = () => {}; w.URL.createObjectURL = () => "blob:x";
} });
const w = dom.window, $ = (id) => w.document.getElementById(id), S = (x) => w.eval(x);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(f, what, ms = 20000) { const t0 = Date.now(); while (!f()) { if (Date.now() - t0 > ms) throw new Error("timeout: " + what); await sleep(20); } }
(async () => {
  await sleep(100);
  $("startBtn").click();
  await until(() => S("state.screen") === "workouts" || !$("cartPick").classList.contains("hidden"), "opened");
  if (S("state.screen") !== "workouts") { [...$("cartPick").querySelectorAll(".hm-card")].find((c) => c.querySelector("b").textContent === "Example Workouts").querySelector("button").click(); }
  await until(() => S("state.screen") === "workouts" && !$("wkPack").disabled, "workouts screen");
  ok(S("state.workouts") === true && S("state.readings") === false, "a workouts cartridge opens its own screen: no mic step, no readings");
  ok($("wkTitle").textContent === "Example Workouts" && /4 days over 2 weeks\. After each rest/.test($("wkSub").textContent), "title and count: " + $("wkSub").textContent);
  ok(/Push\s*Bench Press 3 × 8, Overhead Press 3 × 10, Plank 3 × 30 s/.test($("wkDays").textContent), "the days listed with their exercises");
  ok(/^\/\/\/ Made from program\.liftoscript/.test(text(cart, "Source/workouts.txt") || ""), "the plain workouts file is written from the program");
  $("wkPack").click();
  await until(() => /Packed/.test($("wkRes").textContent) || /bad/.test($("wkRes").className), "packed");
  const zipFile = library.e.get("Example Workouts.verger.zip");
  ok(zipFile && /good/.test($("wkRes").className), "packed at the top of Cartridges: " + $("wkRes").textContent.split("\n")[0]);
  const z = unzip(zipFile.data), man = JSON.parse(new TextDecoder().decode(z["verger.json"]));
  ok(man.steps.length === 4 && "pages/box.png" in z, "the zip holds the days and the page's picture: " + Object.keys(z).join(", "));
  const vchk = path.join(process.env.VERGER || path.join(__dirname, "../../../../verger"), "tools/check.js");
  if (fs.existsSync(vchk)) { const c = require(vchk).check(man, new Set(Object.keys(z))); ok(c.errors.length === 0, "the packed zip passes Verger's cartridge check" + (c.errors.length ? ": " + c.errors.join(" | ") : "")); }
  // Pictures: one for each workout, shown on every session of it
  ok(!Object.keys(z).some((k) => k.startsWith("pictures/")), "with no pictures chosen, the workouts pack as before");
  $("wkPics").click(); await until(() => S("state.screen") === "director" && !!$("picCopy"), "the Pictures page");
  const units = S("Pictures.names(WK.r.manifest, { steps: true })");
  ok(units.length > 0 && units.length < man.steps.length && w.document.querySelectorAll("#dvSheet .pic-card").length === units.length + 1 && /A picture for each workout/.test($("dvSheet").textContent), "a card for the cartridge and each workout, not each session: " + units.join(", "));
  ok(/The workouts/.test($("dvRail").textContent) && /Pack for Verger/.test($("dvState").textContent), "the rail leads back to the workouts, and the top bar packs");
  const pid = S("Pictures.idOf({ for: " + JSON.stringify(units[0]) + " })");
  await S(`writeFile("Source/pictures.tsv", Pictures.HEAD + ${JSON.stringify(units[0] + "\tThe Smith\tFile:Smith.jpg\tStrength.\tA. Painter\t1880\tPublic domain\thttps://commons.wikimedia.org/wiki/File:Smith.jpg\n")})`);
  await S(`writeFile("Source/Pictures/${pid}.jpg", new Uint8Array([1, 2, 3]))`); await S(`writeFile("Source/Pictures/${pid}-square.jpg", new Uint8Array([4, 5]))`);
  S("picReset()");
  [...$("dvState").querySelectorAll("button")].find((b) => /Pack for Verger/.test(b.textContent)).click();
  await until(() => S("state.screen") === "workouts" && /Packed/.test($("wkRes").textContent) && /picture/.test($("wkRes").textContent), "packed with pictures");
  const zp = unzip(library.e.get("Example Workouts.verger.zip").data), mp = JSON.parse(new TextDecoder().decode(zp["verger.json"]));
  const same = mp.steps.filter((x) => (x.title || x.label) === units[0]);
  ok(same.length > 1 && same.every((x) => x.picture === pid) && mp.steps.filter((x) => (x.title || x.label) !== units[0]).every((x) => !x.picture), "every session of that workout carries its picture, and the others none");
  ok(`pictures/${pid}.jpg` in zp && `pictures/${pid}-square.jpg` in zp && !S("WK.r.manifest.steps.some((x) => x.picture)"), "the zip carries the picture, and the program itself is left as it was");
  if (fs.existsSync(vchk)) { const c = require(vchk).check(mp, new Set(Object.keys(zp))); ok(c.errors.length === 0, "and it still passes Verger's cartridge check" + (c.errors.length ? ": " + c.errors.join(" | ") : "")); }
  await S(`writeFile("Source/pictures.tsv", "")`); S("picReset()");
  // edit by hand: the program
  $("wkOpenEdit").click();
  await until(() => !$("wkEdit").classList.contains("hidden"), "editor");
  ok($("wkEditName").textContent === "program.liftoscript" && /Bench Press \/ 3x8/.test($("wkArea").value), "Edit the workouts opens the program");
  $("wkArea").value = $("wkArea").value.replace("Bench Press / 3x8", "Bench Press / 4x8");
  $("wkSave").click();
  await until(() => !$("wkMain").classList.contains("hidden") && /Bench Press 4 × 8/.test($("wkDays").textContent), "saved");
  ok(/Bench Press \/ 4x8/.test(text(cart, "Source/program.liftoscript")) && /Bench Press \/ 4x8/.test(text(cart, "Source/workouts.txt")), "the edit is saved, and the plain file follows it");
  // the program goes away: the plain file stands in, and once edited it is the source
  cart.e.get("Source").e.delete("program.liftoscript");
  S("showWorkouts()");
  await until(() => !$("wkNotes").classList.contains("hidden") && !$("wkPack").disabled, "fell back");
  ok(/isn't there, so the plain workouts file is used/.test($("wkNoteList").textContent), "with the program gone, it says the plain file is used");
  $("wkOpenEdit").click();
  await until(() => !$("wkEdit").classList.contains("hidden"), "editor 2");
  ok($("wkEditName").textContent === "workouts.txt", "and Edit the workouts opens the plain file");
  $("wkArea").value = $("wkArea").value.replace("Overhead Press / 3x10", "Overhead Press / 2x10");
  $("wkSave").click();
  await until(() => !$("wkMain").classList.contains("hidden") && /Overhead Press 2 × 10/.test($("wkDays").textContent), "saved 2");
  const cj = JSON.parse(text(cart, "cartridge.json")), plain = text(cart, "Source/workouts.txt");
  ok(cj.workouts === "Source/workouts.txt" && !/^\/\/\/ Made from/.test(plain), "after a hand edit the plain file is the source: cartridge.json says so and the 'made from' line is gone");
  ok($("wkNotes").classList.contains("hidden"), "and nothing more to say about it");
  // a broken edit: saved, and says what to fix
  $("wkOpenEdit").click(); await until(() => !$("wkEdit").classList.contains("hidden"), "editor 3");
  $("wkArea").value = "# Week 1\n## Day 1\n"; $("wkSave").click();
  await until(() => /needs a fix/.test($("wkRes").textContent), "broken edit");
  ok(/no exercises/.test($("wkRes").textContent), "a program with no exercises: " + $("wkRes").textContent);
  ok(S('typeof openDirector') === "function" && (S("openDirector()"), S("state.screen")) !== "director", "the director's view stays out of a workouts cartridge");
  // a new workout cartridge from Home: name it, paste a program, and it opens on its days
  S(`state.lib = null`); S(`show("home")`); $("newBtn").click(); await until(() => S("state.screen") === "newcart", "new cartridge form");
  $("ncKind").value = "workouts"; $("ncKind").dispatchEvent(new w.Event("change"));
  ok(!$("ncWork").classList.contains("hidden") && $("ncRead").classList.contains("hidden"), "choosing Workouts shows the program box, not the recording questions");
  $("ncName").value = "Two Day Lift";
  $("ncExercise").value="Squat";
  ok(S("workoutStart()")==="## Day 1\nSquat / 3x8 60s","guided creation produces a first exercise");
  $("ncFromProgram").click();
  $("ncProg").value = "## Day A\nSquat / 3x5 / 135lb / 120s / progress: lp(5lb)\nPull Up / 3x8 / 90s\n\n## Day B\nBench Press / 3x5 / 115lb / 120s\nPlank / 3x1 30s|30s";
  $("ncProg").dispatchEvent(new w.Event("input"));
  ok(/Read 2 days: Day A \(2 exercises\), Day B \(2 exercises\)/.test($("ncProgSum").textContent) && /Progression/.test($("ncProgSum").textContent), "what it read shows as it is pasted: " + $("ncProgSum").textContent.split("\n")[0]);
  $("ncWStep").value = "Session"; $("ncSess").value = "12"; $("ncPer").value = "3";
  $("ncMake").click();
  await until(() => S("state.screen") === "workouts" && !$("wkPack").disabled, "new workouts open", 8000);
  const nw = sources.e.get("Two Day Lift"), ncj = JSON.parse(text(nw, "cartridge.json"));
  ok(ncj.workouts === "Source/program.liftoscript" && ncj.sessions === 12 && ncj.perWeek === 3 && ncj.shelf === "Training" && /Squat \/ 3x5/.test(text(nw, "Source/program.liftoscript")), "its folder is made in Sources with the pasted program");
  ok(/12 sessions over 4 weeks/.test($("wkSub").textContent), "it opens on its days: " + $("wkSub").textContent);
  S(`show("home")`); $("newBtn").click(); await until(() => S("state.screen") === "newcart", "form again");
  $("ncKind").value = "workouts"; $("ncKind").dispatchEvent(new w.Event("change"));
  $("ncFromProgram").click(); $("ncName").value = "Nothing Here"; $("ncProg").value = "just some words"; $("ncMake").click();
  await until(() => !$("ncErr").classList.contains("hidden"), "refused");
  ok(/no exercises Sacristan could read/.test($("ncErr").textContent) && !sources.e.has("Nothing Here"), "a paste with no exercises says what to fix and makes nothing");
  console.log(fail ? `${fail} FAILED` : "ALL PASS"); process.exit(fail ? 1 : 0);
})().catch((e) => { console.log("FAIL " + e.message); process.exit(1); });
