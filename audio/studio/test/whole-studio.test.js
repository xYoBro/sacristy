// Drives Sacristan's one-file cartridges in jsdom: the Inbox, filing by hand, Start a new cartridge › Recordings,
// Finish and pack, and the director's view of the five places. Stand-in audio only (WAV under .m4a names).
// Usage (needs jsdom): cp ../lib.js . && SACRISTY_LAME_STUB=1 python3 ../build.py /tmp/S.html && node whole-studio.test.js /tmp/S.html
const fs = require("fs"), zlib = require("zlib"), path = require("path");
const { JSDOM } = require("jsdom");
const [, , file] = process.argv;
const html = fs.readFileSync(file, "utf8");
const Lib = (() => { const src = fs.readFileSync(__dirname + "/lib.js", "utf8"); const m = { exports: {} }; new Function("module", src)(m); return m.exports; })();
const VC = require(path.join(__dirname, "..", "..", "..", "verger", "tools", "check.js"));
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
  async removeEntry(n) { if (!this.e.has(n)) throw Object.assign(new Error("NotFound " + n), { name: "NotFoundError" }); this.e.delete(n); }
  async *entries() { yield* [...this.e.entries()]; }
  async queryPermission() { return "granted"; } async requestPermission() { return "granted"; } }
function walk(d, p = "") { const out = {}; for (const [k, v] of d.e) { if (v.kind === "file") out[p + k] = v; else Object.assign(out, walk(v, p + k + "/")); } return out; }
const mk = (d, path) => path.split("/").reduce((x, n) => { if (!x.e.has(n)) x.e.set(n, new FDir(n)); return x.e.get(n); }, d);
const put = (d, path, data) => { const parts = path.split("/"), name = parts.pop(), dd = parts.length ? mk(d, parts.join("/")) : d; dd.e.set(name, new FFile(name, typeof data === "string" ? new TextEncoder().encode(data) : data)); return dd.e.get(name); };

/* ---------- stand-in recordings ---------- */
const SR = 48000; let seed = 11; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647) - 0.5;
function reading(L, pauses) {   // L seconds of a voice reading, a long pause at each [from, to], a tap at the start
  const y = new Float32Array(Math.round(L * SR));
  for (let i = 0; i < y.length; i++) y[i] = rnd() * 0.004;
  for (let i = 0; i < 0.15 * SR; i++) y[Math.round(0.3 * SR) + i] += 0.3 * Math.exp(-i / (0.002 * SR)) * Math.sign(Math.sin(i * 0.9));
  const quiet = (t) => pauses.some(([a, b]) => t >= a && t < b);
  for (let i = Math.round(1.6 * SR); i < y.length - 1.2 * SR; i++) {
    const t = i / SR; if (quiet(t) || t % 3.4 > 3.0) continue;   // sentences with short breaths, and the long pauses
    const syl = 0.55 + 0.45 * Math.sin(2 * Math.PI * 4 * t); let v = 0;
    for (let h = 1; h <= 10; h++) v += Math.sin(2 * Math.PI * 118 * h * t) * (118 * h < 900 ? 1 : 900 / (118 * h)) / h ** 0.5;
    y[i] += 0.15 * syl * v / 4;
  }
  return new Uint8Array(Lib.encodeWav(y, SR, 16));
}

/* ---------- decoding: WAV for the reader's recordings, the stand-in MP3 for read-back ---------- */
let decodes = 0;
class FakeBuffer { constructor(x, sr) { this.d = x; this.length = x.length; this.sampleRate = sr; this.duration = x.length / sr; this.numberOfChannels = 1; } getChannelData() { return this.d; } }
class FakeCtx { constructor(ch, len, sr) { this.sampleRate = sr || 48000; }
  async decodeAudioData(ab) {
    const u = new Uint8Array(ab);
    if (u[0] === 0x52 && u[1] === 0x49) { decodes++; const w = Lib.decodeWav(u); return new FakeBuffer(w.samples, w.sr); }
    if (u[0] === 0x49 && u[1] === 0x44 && u[2] === 0x33) {
      const size = ((u[6] & 127) << 21) | ((u[7] & 127) << 14) | ((u[8] & 127) << 7) | (u[9] & 127), o = 10 + size;
      const v = new DataView(ab, o), n = (u.length - o) >> 1, x = new Float32Array(n);
      for (let i = 0; i < n; i++) x[i] = v.getInt16(2 * i, true) / 32768;
      return new FakeBuffer(x, 44100);
    }
    throw new Error("EncodingError: can't decode");
  } }

function unzip(u8) {   // the cartridge, read the way a plain zip reader would
  const v = new DataView(u8.buffer, u8.byteOffset, u8.byteLength); let e = u8.length - 22; while (v.getUint32(e, true) !== 0x06054b50) e--;
  const n = v.getUint16(e + 10, true); let o = v.getUint32(e + 16, true); const out = {};
  for (let i = 0; i < n; i++) {
    const meth = v.getUint16(o + 10, true), crc = v.getUint32(o + 16, true), cs = v.getUint32(o + 20, true), size = v.getUint32(o + 24, true), nl = v.getUint16(o + 28, true), xl = v.getUint16(o + 30, true), cl = v.getUint16(o + 32, true), lo = v.getUint32(o + 42, true);
    const name = new TextDecoder().decode(u8.subarray(o + 46, o + 46 + nl));
    const ds = lo + 30 + v.getUint16(lo + 26, true) + v.getUint16(lo + 28, true), raw = u8.subarray(ds, ds + cs);
    const data = meth === 8 ? new Uint8Array(zlib.inflateRawSync(raw)) : raw;
    out[name] = { data, crc, size, ok: data.length === size && (zlib.crc32 ? zlib.crc32(data) >>> 0 === crc : true) };
    o += 46 + nl + xl + cl;
  }
  return out;
}


function fakeIDB(store) {
  const req = (v) => { const r = {}; setTimeout(() => { r.result = v; r.onsuccess && r.onsuccess(); }, 0); return r; };
  const db = { createObjectStore() {}, transaction: () => { const t = { objectStore: () => ({ get: (k) => req(store[k]), put: (v, k) => { store[k] = v; setTimeout(() => t.oncomplete && t.oncomplete(), 0); } }) }; return t; } };
  return { open: () => req(db) };
}

/* ---------- the Cartridges folder: the old three kinds beside the Inbox ---------- */
const FIX = process.env.SACRISTY_FIXTURES || __dirname + "/fixtures";
const library = new FDir("Cartridges"), sources = mk(library, "Sources");
(function copyIn(from, to) { for (const n of fs.readdirSync(from)) { const f = from + "/" + n;
  if (fs.statSync(f).isDirectory()) { const d = new FDir(n); to.e.set(n, d); copyIn(f, d); } else to.e.set(n, new FFile(n, new Uint8Array(fs.readFileSync(f)))); } })(FIX + "/course", mk(sources, "Daily course"));
put(mk(sources, "Bible readings"), "cartridge.json", fs.readFileSync(FIX + "/readings/cartridge.json", "utf8"));
const oldBefore = Object.fromEntries(Object.entries(walk(sources)).map(([p, f]) => [p, Buffer.from(f.data)]));
const inbox = {
  "2026-12-10 First snow.m4a": reading(6, []),
  "Christmas 2025/2025-12-24 Carols.m4a": reading(5, []),
  "Christmas 2025/2025-12-25_Morning.m4a": reading(4, []),
};
const inboxCopy = {}; for (const [p, d] of Object.entries(inbox)) { put(library, "Inbox/" + p, d); inboxCopy[p] = Buffer.from(d); }
put(library, "Inbox/.2026-11-01 Leaves.m4a.icloud", "placeholder");
put(library, "Inbox/notes.txt", "a note");

const dom = new JSDOM(html, { runScripts: "dangerously", pretendToBeVisual: true, url: "https://studio.local/", beforeParse(w) {
  w.showDirectoryPicker = async () => library; w.indexedDB = fakeIDB({});
  w.AudioContext = FakeCtx; w.OfflineAudioContext = FakeCtx; w.Blob = Blob; w.Response = Response; w.TextEncoder = TextEncoder; w.TextDecoder = TextDecoder;
  w.navigator.mediaDevices = { getUserMedia: async () => { throw new Error("no mic needed here"); }, enumerateDevices: async () => [] };
  w.scrollTo = () => {}; w.URL.createObjectURL = () => "blob:x"; w.URL.revokeObjectURL = () => {};
} });
const w = dom.window, doc = w.document, $ = (id) => doc.getElementById(id);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(f, what, ms = 60000) { const t0 = Date.now(); while (!f()) { if (Date.now() - t0 > ms) throw new Error("timeout: " + what); await sleep(20); } }
const S = (expr) => w.eval(expr);
const txt = (d, p) => new TextDecoder().decode(walk(d)[p].data);
const rows = () => [...doc.querySelectorAll("#ibList .ib-row")];
const rowOf = (name) => rows().find((r) => r.querySelector(".ib-name").textContent === name);
const btn = (el, text) => [...el.querySelectorAll("button, a")].find((b) => b.textContent === text);

(async () => {
  await sleep(50);
  ok($("inboxBtn") && !$("inboxBtn").classList.contains("hidden"), "home has an Inbox button");
  $("inboxBtn").click();
  await until(() => S("state.screen") === "inbox" && /waiting/.test($("ibSub").textContent), "Inbox open");
  ok(/^3 recordings are waiting/.test($("ibSub").textContent), "the Inbox counts what's waiting: " + $("ibSub").textContent);
  ok(["Filed", "Left out"].every((n) => library.e.get("Inbox").e.get(n) && library.e.get("Inbox").e.get(n).kind === "directory") && !library.e.get("Inbox").e.get("Transcripts"), "the Inbox holds Filed and Left out (words sit beside their recordings, so no Transcripts folder)");
  const notes = [...doc.querySelectorAll("#ibList .ib-note")].map((n) => n.textContent);
  ok(notes.some((n) => /still only in iCloud/.test(n) && /2026-11-01 Leaves\.m4a/.test(n) && /Download Now/.test(n)), "a recording only in iCloud gets the Download Now line");
  ok(notes.some((n) => /Not recordings/.test(n) && /notes\.txt/.test(n)), "a file that isn't a recording is left as it is");
  ok(notes.some((n) => /no cartridge to file into yet/.test(n)), "with nothing to file into, it says how to start one");
  const heads = [...doc.querySelectorAll("#ibList .ib-head b")].map((b) => b.textContent);
  ok(heads.join("|") === "Loose recordings|Christmas 2025", "loose recordings, then each folder as a batch: " + heads.join(", "));
  const snow = rowOf("2026-12-10 First snow.m4a");
  ok(snow && /December 10, 2026/.test(snow.querySelector(".ib-facts").textContent), "each shows its date from its name: " + (snow && snow.querySelector(".ib-facts").textContent));
  ok($("inboxBtn").textContent === "Inbox (3)", "the home button shows the count: " + $("inboxBtn").textContent);

  // File it… with no cartridge yet: Start a new cartridge, set to Recordings, then back here
  btn(snow, "File it…").click();
  await until(() => S("state.screen") === "newcart", "new cartridge form");
  ok($("ncKind").value === "recordings" && !$("ncRec").classList.contains("hidden") && $("ncRead").classList.contains("hidden"), "the form opens set to Recordings, with its shelf choice");
  const ncSel = $("ncShelf").querySelector("select");
  ok([...ncSel.options].map((o) => o.textContent).join("|") === "Family|Stories|Training|Faith|None|New shelf…" && ncSel.value === "Family", "one shelf box: the four starters, None and New shelf…, set to Family for recordings");
  ncSel.value = "\u0001new"; ncSel.dispatchEvent(new w.Event("change", { bubbles: true }));
  const ncNew = $("ncShelf").querySelector("input"); ncNew.value = " family "; ncNew.dispatchEvent(new w.Event("input", { bubbles: true }));
  ok(!ncNew.classList.contains("hidden") && /That's your Family shelf/.test($("ncShelf").textContent) && $("ncShelf").value === "Family", "a new name that differs only in capitals or spaces joins the shelf there");
  $("ncName").value = "Home life"; $("ncMake").click();
  await until(() => S("state.screen") === "inbox" && !$("ibRes").classList.contains("hidden"), "back in the Inbox");
  ok(/Made “Home life”/.test($("ibRes").textContent), "made, and back in the Inbox: " + $("ibRes").textContent);
  const home = sources.e.get("Home life");
  const cj0 = JSON.parse(txt(home, "cartridge.json"));
  ok(cj0.cartridge === 2 && cj0.start === "recordings" && cj0.shelf === "Family" && cj0.recordings.length === 0 && home.e.get("Recordings"), "its cartridge.json is the one-file kind, an open shelf, nothing filed yet");

  // file the loose one, by year
  const snow2 = rowOf("2026-12-10 First snow.m4a");
  ok(!!snow2.querySelector(".ib-form"), "creating a destination resumes review on the original recording without another click");
  const form = snow2.querySelector(".ib-form"), inputs = form.querySelectorAll("input");
  ok(form.querySelector("select").value === "Home life", "the new cartridge is chosen");
  ok(inputs[0].value === "First snow" && inputs[1].value === "2026-12-10" && inputs[2].value === "" && /2026/.test(inputs[2].placeholder), "title and date from the file name, section by year");
  btn(form, "File it").click();
  await until(() => !$("ibRes").classList.contains("hidden") && /Filed/.test($("ibRes").textContent), "filed one");
  ok(/Filed “First snow” in Home life › 2026/.test($("ibRes").textContent), "says where it went: " + $("ibRes").textContent);
  let all = walk(library);
  ok(all["Sources/Home life/Recordings/2026/2026-12-10 First snow.m4a"] && Buffer.compare(Buffer.from(all["Sources/Home life/Recordings/2026/2026-12-10 First snow.m4a"].data), inboxCopy["2026-12-10 First snow.m4a"]) === 0, "the copy in the cartridge is the same bytes");
  ok(all["Inbox/Filed/2026-12-10 First snow.m4a"] && Buffer.compare(Buffer.from(all["Inbox/Filed/2026-12-10 First snow.m4a"].data), inboxCopy["2026-12-10 First snow.m4a"]) === 0 && !all["Inbox/2026-12-10 First snow.m4a"], "the original moved to Inbox › Filed, whole");
  const cj1 = JSON.parse(txt(home, "cartridge.json"));
  ok(cj1.recordings.length === 1 && cj1.recordings[0].date === "2026-12-10" && cj1.recordings[0].from === "Inbox/2026-12-10 First snow.m4a", "the cartridge file lists it, with where it came from");
  ok(cj1.collection.sections.length === 1 && cj1.collection.sections[0].title === "2026" && cj1.collection.sections[0].items[0].date === "2026-12-10", "a shelf item in the year's section, dated");
  ok(walk(home)["Source/Older versions/" + Object.keys(walk(home)).find((p) => p.startsWith("Source/Older versions/")).split("/").pop()], "the earlier cartridge file is kept in Source › Older versions");
  ok(/^2 recordings are waiting/.test($("ibSub").textContent) && $("inboxBtn").textContent === "Inbox (2)", "two left: " + $("ibSub").textContent);

  // the batch, together, under its folder's name
  const box = [...doc.querySelectorAll("#ibList .ib-batch")].find((b) => /Christmas 2025/.test(b.querySelector(".ib-head").textContent));
  btn(box, "File all 2 together…").click();
  const bf = box.querySelector(".ib-form");
  ok(bf && bf.querySelector("select").value === "Home life" && bf.querySelector("input").value === "Christmas 2025", "a batch goes in its own section, named for its folder");
  btn(bf, "File all 2").click();
  await until(() => /Filed all 2/.test($("ibRes").textContent), "filed the batch");
  all = walk(library);
  ok(Buffer.compare(Buffer.from(all["Sources/Home life/Recordings/Christmas 2025/2025-12-24 Carols.m4a"].data), inboxCopy["Christmas 2025/2025-12-24 Carols.m4a"]) === 0
    && Buffer.compare(Buffer.from(all["Sources/Home life/Recordings/Christmas 2025/2025-12-25 Morning.m4a"].data), inboxCopy["Christmas 2025/2025-12-25_Morning.m4a"]) === 0, "both copied in, named by date and title");
  ok(all["Inbox/Filed/Christmas 2025/2025-12-24 Carols.m4a"] && all["Inbox/Filed/Christmas 2025/2025-12-25_Morning.m4a"] && !library.e.get("Inbox").e.has("Christmas 2025"), "the originals are in Inbox › Filed › Christmas 2025, and the empty batch folder is gone");
  ok(Object.entries(inboxCopy).every(([p, d]) => { const f = all["Inbox/Filed/" + p]; return f && Buffer.compare(Buffer.from(f.data), d) === 0; }), "nothing deleted: every original is in Filed, byte for byte");
  ok(/Nothing is waiting/.test($("ibSub").textContent) && $("inboxBtn").textContent === "Inbox", "the Inbox is empty and the button says so");
  ok(all["Inbox/notes.txt"] && all["Inbox/.2026-11-01 Leaves.m4a.icloud"], "what it couldn't file is still where it was");

  // open the cartridge from there: its own screen, Finish and pack
  const goB = $("ibGo").querySelector("button");
  ok(!$("ibGo").classList.contains("hidden") && goB && goB.textContent === "Open Home life", "after filing, the way on is one button: " + (goB && goB.textContent));
  goB.click();
  await until(() => S("state.screen") === "director" && $("dvState").querySelector("button"), "its page");
  ok(/^0 of 3 recordings finished/.test($("dvState").textContent) && $("dvState").querySelector("button.primary").textContent === "Finish and pack", "its page, with Finish and pack on top: " + $("dvState").textContent);
  $("dvState").querySelector("button.primary").click();
  await until(() => S("state.screen") === "whole", "its Finish page");
  ok($("whTitle").textContent === "Home life" && /3 recordings, 3 in the collection/.test($("whSub").textContent), "Finish runs on its own page: " + $("whSub").textContent);
  await until(() => !S("WH.running") && !$("whRes").classList.contains("hidden"), "finish and pack");
  ok(/Home life is ready: Cartridges › Home life\.verger\.zip/.test($("whRes").textContent) && /AirDrop/.test($("whRes").textContent), "says where it is and what's next: " + $("whRes").textContent);
  ok(/3 of 3/.test($("whBig").textContent) && $("whGo").textContent === "Pack again", "all finished");
  all = walk(library);
  const mp3s = Object.keys(all).filter((n) => n.startsWith("Sources/Home life/Home life - MP3s/")).sort();
  ok(mp3s.join("|") === ["Sources/Home life/Home life - MP3s/2026/2026-12-10 First snow.mp3", "Sources/Home life/Home life - MP3s/Christmas 2025/2025-12-24 Carols.mp3", "Sources/Home life/Home life - MP3s/Christmas 2025/2025-12-25 Morning.mp3"].join("|"), "plain MP3s by section: " + mp3s.map((n) => n.split("/").slice(-2).join("/")).join(", "));
  const log = JSON.parse(txt(home, "Finished/finished.json"));
  const pieces = Object.values(log.recordings).flatMap((e) => e.pieces || []);
  ok(pieces.length === 3 && pieces.every((p) => Math.abs(p.loudnessLUFS + 18) <= 1 && p.truePeakDb <= -3), "every one at -18 LUFS, peaks under -3 dB");
  ok(Object.keys(walk(home)).filter((p) => p.startsWith("Recordings/")).every((p) => walk(home)[p].writes <= 1), "the filed copies are never written again");
  const z = unzip(all["Home life.verger.zip"].data), man = JSON.parse(new TextDecoder().decode(z["verger.json"].data));
  ok(Object.values(z).every((x) => x.ok) && Object.keys(z).length === 5, "the zip reads back whole: verger.json, 3 recordings and How this was made");
  { const how = new TextDecoder().decode(z["How this was made.txt"].data);
    ok(/^How this was made\nHome life\n/.test(how) && /brought into Sacristan from files/.test(how) && /unverified at capture/.test(how) && /holds 3 recordings/.test(how) && !/AI helped/.test(how),
      "it says its recordings came from files, unverified at capture, and claims no AI help it didn't have"); }
  const vc = VC.check(man, new Set(Object.keys(z)));
  ok(!vc.errors.length, "Verger's own check takes it: " + vc.errors.join("; "));
  ok((!man.steps || !man.steps.length) && man.collection.sections.map((s) => s.title).join("|") === "Christmas 2025|2026" || man.collection.sections.map((s) => s.title).join("|") === "2026|Christmas 2025", "a shelf alone, in its two sections: " + man.collection.sections.map((s) => s.title).join(", "));
  ok(man.collection.sections.flatMap((s) => s.items).every((i) => /^\d{4}-\d{2}-\d{2}$/.test(i.date)), "every shelf item carries its date");
  ok(walk(home)["Finished/Quality report.html"], "a quality report");

  // the director's view: the five places, an edit saved with the earlier file kept
  const row = (n) => [...doc.querySelectorAll("#dvRail .srow")].find((r) => { const t = r.querySelector(".th"); return t && t.textContent.split(" · ")[0] === n; });
  $("whDirector").click();
  await until(() => S("state.screen") === "director" && doc.querySelectorAll("#dvRail .srow").length === 9, "director");
  ok([...doc.querySelectorAll("#dvRail .srow .th")].map((x) => x.textContent).join("|") === "This cartridge|Name and pace|Pictures|The path · in order|The collection · Recordings in Verger · any time|The library · pages|Recordings|Organize with AI|Help", "the outline, the same as every cartridge's: " + [...doc.querySelectorAll("#dvRail .srow .th")].map((x) => x.textContent).join("|"));
  ok(!!$("dvSheet").querySelector(".olp-grid .olp-phone") && $("dvSheet").querySelectorAll(".olp-place, .olp-er").length === 3, "it opens on this cartridge: the phone beside the path, the shelf and the library");
  await until(() => /in the cartridge/.test($("dvState").textContent), "state");
  ok(/^✓/.test($("dvState").textContent), "it says the phone's copy is up to date: " + $("dvState").textContent);
  row("Name and pace").click(); await sleep(20);
  const olderBefore = Object.keys(walk(home)).filter((p) => p.startsWith("Source/Older versions/")).length;
  const nameRow = [...doc.querySelectorAll("#dvSheet .r")].find((r) => r.querySelector(".k").textContent === "Name");
  nameRow.querySelector("a.e").click();
  const nr = [...doc.querySelectorAll("#dvSheet .r")].find((r) => r.querySelector(".k").textContent === "Name");
  nr.querySelector("input").value = "Our Home";
  btn(nr, "Save").click();
  await until(() => JSON.parse(txt(home, "cartridge.json")).title === "Our Home", "saved");
  const olders = Object.keys(walk(home)).filter((p) => p.startsWith("Source/Older versions/"));
  ok(olders.length >= olderBefore && olders.length >= 1 && olders.every((p) => JSON.parse(txt(home, p)).title === "Home life"), "the earlier file is kept (one a minute, from before a run of changes)");
  await until(() => doc.querySelector("#director .trail b").textContent === "Our Home", "the new name");
  ok(doc.querySelector("#director .trail b").textContent === "Our Home" && /changes not in the cartridge yet/.test($("dvState").textContent), "the page follows the new name, and says the phone's copy is behind");
  // the shelf it sits on: one box, a new shelf typed, then offered by name
  const shelfRow = () => [...doc.querySelectorAll("#dvSheet .r")].find((r) => r.querySelector(".k").textContent === "Shelf");
  shelfRow().querySelector("a.e").click();
  let sp = shelfRow().querySelector(".ol-shelf select");
  ok(sp && sp.value === "Family", "Shelf opens the shelf box, on the shelf it sits on");
  sp.value = "\u0001new"; sp.dispatchEvent(new w.Event("change", { bubbles: true }));
  shelfRow().querySelector(".ol-shelf input").value = "Game   nights";
  btn(shelfRow(), "Save").click();
  await until(() => JSON.parse(txt(home, "cartridge.json")).shelf === "Game nights", "new shelf saved");
  ok(JSON.parse(txt(home, "cartridge.json")).shelf === "Game nights", "a new shelf is saved as typed, spaces tidied");
  shelfRow().querySelector("a.e").click(); sp = shelfRow().querySelector(".ol-shelf select");
  ok([...sp.options].map((o) => o.textContent).includes("Game nights") && sp.value === "Game nights", "and is offered in the list from then on");
  btn(shelfRow(), "Cancel").click();
  ok(S('Whole.check(JSON.parse(' + JSON.stringify(JSON.stringify(JSON.parse(txt(home, "cartridge.json")))) + ')).warnings.every((w) => !/shelf “/.test(w))'), "a shelf of one's own is no warning");
  row("Recordings").click();
  ok(/2026-12-10/.test($("dvSheet").textContent) && /First snow/.test($("dvSheet").textContent) && /Carols/.test($("dvSheet").textContent), "Recordings lists every one with its date");
  row("The collection").click();
  ok(/Christmas 2025/.test($("dvSheet").textContent) && /Morning/.test($("dvSheet").textContent), "The collection shows its sections and items");
  ok(doc.querySelectorAll("#dvSheet .tag.start").length === 1 && doc.querySelector("#dvSheet .tag.start").closest(".v").querySelector("b").textContent === S("WH.cart.collection.sections.find((x) => x.items.length).items[0].title"), "Start here is a small tag on the first item of the first section");
  row("The path").click();
  ok(/collection alone/.test($("dvSheet").textContent), "an empty path says the cartridge is a collection alone");
  const tc = JSON.parse(txt(home, "cartridge.json")); tc.title = "";
  ok(S(`Whole.check(${JSON.stringify(tc)}).errors.length`) > 0, "a change that would break it is refused by the check");
  // one voice per place: its name, one guide line with More in Help, its parts; nothing else strewn about
  ok(doc.querySelectorAll("#dvSheet .guide").length === 1 && /More in Help/.test(doc.querySelector("#dvSheet .guide").textContent), "a place says one guide line, ending in More in Help");
  ok(!doc.querySelector("#dvSheet .eyebrow") && !doc.querySelector("#dvSheet .sl .why") && !doc.querySelector("#dvSheet .sh-list") && !doc.querySelector("#dvRail .legend"), "no eyebrow, no side notes, no checklist on the page, no tip under the list");
  const litKey = S("(Shape.checklist(WH.cart, false).find((x) => x.lit) || {}).key"), nexts = [...doc.querySelectorAll("#dvRail .next")];
  ok(nexts.length === (["brief", "path", "around", "shelf"].includes(litKey) ? 1 : 0) && nexts.every((n) => /^Next: /.test(n.textContent)), `the list shows the next step as one red line (${litKey}: ${nexts.map((n) => n.closest(".srow").querySelector(".th").textContent + " › " + n.textContent).join("") || "none, the top bar has it"})`);
  // Help: one page, reachable from every place, core first, the rest folded
  const helpRow = [...doc.querySelectorAll("#dvRail .srow")].pop();
  ok(helpRow.querySelector(".th").textContent === "Help", "Help is the last row of the list");
  helpRow.click(); await sleep(30);
  ok(doc.querySelector("#dvSheet h1").textContent === "Help" && helpRow.isConnected === false && [...doc.querySelectorAll("#dvRail .srow")].pop().classList.contains("on"), "Help opens on the right, its row lit");
  const helpNames = [...doc.querySelectorAll("#dvSheet .sl .name")].map((x) => x.textContent).join("|");
  ok(helpNames === "The screen|The order to make it in|The five places|What each piece is made of|Where each change is made" && doc.querySelectorAll("#dvSheet .sl .tag.core").length === 3, "Help's core parts, in order: " + helpNames);
  ok(doc.querySelectorAll(".sh-list .sh-step").length === 6, "the maker's checklist, on Help, shows its six lines");
  ok(doc.querySelectorAll(".sh-list .sh-step.lit").length === 1, "one line lit at a time: " + (doc.querySelector(".sh-step.lit") || {}).textContent);
  ok([...doc.querySelectorAll("#dvSheet details.opt > summary .name")].map((x) => x.textContent).join("|") === "Shaping with an LLM|Questions" && [...doc.querySelectorAll("#dvSheet details.opt")].every((d) => !d.open && /Optional/.test(d.querySelector("summary").textContent)), "shaping and the questions are folded, marked Optional");
  ok(doc.querySelectorAll("#dvSheet .hp-q").length >= 8 && [...doc.querySelectorAll("#dvSheet .hp-q summary")].some((x) => /join this cartridge/.test(x.textContent)), "the questions: " + doc.querySelectorAll("#dvSheet .hp-q").length);
  row("The path").click();
  [...doc.querySelectorAll("#dvSheet .guide a")][0].click(); await sleep(30);
  ok(doc.querySelector("#dvSheet h1").textContent === "Help" && doc.getElementById("hp-path").classList.contains("hp-here"), "More in Help opens Help at that place");
  row("The path").click();
  // Shape it with an LLM, behind Organize with AI
  row("Organize with AI").click();
  await until(() => doc.querySelector(".sh-answer"), "shape panel");
  btn($("dvSheet"), "Preview organization brief").click();
  await until(()=>!btn($("dvSheet"),"Copy the prompt").disabled,"brief ready");
  btn($("dvSheet"), "Copy the prompt").click();
  await until(() => S("SH.prompt"), "prompt");
  ok(/Organize with AI/.test($("dvSheet").textContent) && /r-0001/.test(S("SH.prompt")) && /SECTION/.test(S("SH.prompt")), "the prompt names the recordings by id and says how to answer");
  const ans = S("Shape.asLines(WH.cart).join('\\n')").replace(/^SECTION Christmas 2025/m, "SECTION Christmas at home");
  const ta = doc.querySelector(".sh-answer"); ta.value = ans; ta.dispatchEvent(new w.Event("input"));
  await until(() => /What changes/.test($("dvSheet").textContent), "checked");
  ok(/Christmas at home/.test($("dvSheet").textContent), "it shows what changes before anything is saved");
  ok(JSON.parse(txt(home, "cartridge.json")).collection.sections.every((s) => s.title !== "Christmas at home"), "nothing changes until Use it");
  const idsBefore = JSON.parse(txt(home, "cartridge.json")).collection.sections.flatMap((s) => s.items.map((i) => i.id)).sort().join("|");
  btn($("dvSheet"), "Use it").click();
  await until(() => JSON.parse(txt(home, "cartridge.json")).collection.sections.some((s) => s.title === "Christmas at home"), "shape used");
  await until(() => S('whv.place === "what" && !whv.busy'), "it lands on the cartridge's page");   // the file is written a moment before the screen moves on
  const shaped = JSON.parse(txt(home, "cartridge.json"));
  ok(shaped.collection.sections.flatMap((s) => s.items.map((i) => i.id)).sort().join("|") === idsBefore, "every item keeps its id, so places on phones hold");
  ok(shaped.title === "Our Home" && !S(`Whole.check(${JSON.stringify(shaped)}).errors.length`), "the shaped cartridge passes the check");
  // by hand: a page with moves on a step, and a step pointing to a library page
  const plus = S(`Shape.check(Shape.asLines(WH.cart).join("\\n") + "\\nSTEP First listen | r-0001\\nLIBRARY How we keep these\\nTEXT Each recording has its date.", WH.cart)`);
  ok(!plus.problems.length, "an answer can add a path and a library page: " + plus.problems.join("; "));
  w.__next = plus.next; await S("whvSave(window.__next)"); S(`whv.place = "path"; whv.edit = null; whvRender()`);
  btn($("dvSheet"), "+ Add a page").click();
  await until(() => doc.querySelector("#dvSheet .pe-b textarea"), "the page editor");
  const field = (t) => [...doc.querySelectorAll("#dvSheet label")].find((l) => l.textContent.trim().startsWith(t)).querySelector("input, textarea");
  ok(doc.querySelector("#dvSheet .pe .phone") && doc.querySelector("#dvSheet details.opt"), "a step's page is written in the one page editor, the moves folded away as optional");
  doc.querySelector("#dvSheet .pe input.dv-input").value = "Before you listen";
  const pta = doc.querySelector("#dvSheet .pe-b textarea"); pta.value = "Sit somewhere quiet."; pta.dispatchEvent(new w.Event("input"));
  field("Walk through it in moves").value = "Listen | Once through.\nRest | Let it sit.";
  field("Fade the words").checked = true;
  btn($("dvSheet"), "Save").click();
  await until(() => (JSON.parse(txt(home, "cartridge.json")).steps[0].panels || []).length, "page saved");
  const pg = JSON.parse(txt(home, "cartridge.json")).steps[0].panels[0];
  ok(pg.title === "Before you listen" && pg.guided.moves.length === 2 && pg.guided.moves[1][0] === "Rest" && pg.guided.dimLast === true && pg.blocks.length === 1, "a page with guided moves is written by hand");
  await until(() => /Pages: Before you listen/.test($("dvSheet").textContent), "the path again");
  ok(/Pages: Before you listen \(guided\)/.test($("dvSheet").textContent), "the path lists the step's pages");
  [...doc.querySelectorAll("#dvSheet a.e")][0].click();
  [...doc.querySelectorAll("#dvSheet .whv-list input")].find((x) => x.parentNode.textContent.includes("How we keep these")).checked = true;
  btn($("dvSheet"), "Save").click();
  await until(() => (JSON.parse(txt(home, "cartridge.json")).steps[0].links || []).length, "link saved");
  const sl = JSON.parse(txt(home, "cartridge.json"));
  ok(sl.steps[0].links[0].to.startsWith("library:") && sl.steps[0].panels.length === 1 && !S(`Whole.check(${JSON.stringify(sl)}).errors.length`), "a step points to a library page, its page kept, and the check takes it");
  await S("whvLeave()");
  await until(() => S("state.screen") === "whole" && !$("whGo").disabled, "back");
  ok($("whTitle").textContent === "Our Home" && $("whGo").textContent === "Pack again", "back on its screen with the new name: " + $("whTitle").textContent + " / " + $("whGo").textContent);

  // Pictures: one for each item on the shelf, shown on its page and in the player
  $("whDirector").click(); await until(() => S("state.screen") === "director", "director again");
  const prow = [...doc.querySelectorAll("#dvRail .srow")].find((r) => r.textContent === "Pictures");
  ok(!!prow, "the rail has a Pictures row");
  prow.click(); await until(() => !!$("picCopy"), "the Pictures page");
  const names = S("Pictures.names(WH.cart)");
  ok(names.length === 3 && doc.querySelectorAll("#dvSheet .pic-card").length === 4 && /top of its page/.test($("dvSheet").textContent), "a card for the cartridge and each shelf item: " + names.join(", "));
  const pid = S("Pictures.idOf({ for: " + JSON.stringify(names[0]) + " })");
  await S(`writeFile("Source/pictures.tsv", Pictures.HEAD + ${JSON.stringify(names[0] + "\tWinter Landscape\tFile:Winter.jpg\tSnow.\tA. Painter\t1880\tPublic domain\thttps://commons.wikimedia.org/wiki/File:Winter.jpg\n")})`);
  await S(`writeFile("Source/Pictures/${pid}.jpg", new Uint8Array([1, 2, 3]))`); await S(`writeFile("Source/Pictures/${pid}-square.jpg", new Uint8Array([4, 5]))`);
  S("picReset()");
  ok(!(await S("whUpToDate(WH.cart)")), "a new picture means the cartridge needs packing again");
  await S("whvLeave()"); await until(() => S("state.screen") === "whole", "back again");
  await until(() => !$("whGo").disabled, "ready to pack"); await sleep(50);
  $("whGo").click(); await until(() => !S("WH.running") && !$("whRes").classList.contains("hidden"), "pack with pictures");
  ok(/with 1 picture/.test($("whLine").textContent), "the screen says the picture is in: " + $("whLine").textContent);
  const za = walk(library), zn = Object.keys(za).filter((k) => /^[^/]+\.verger\.zip$/.test(k) && /Home/.test(k)).sort((a, b) => za[b].data.length - za[a].data.length)[0];
  const zp = unzip(za["Our Home.verger.zip"] ? za["Our Home.verger.zip"].data : za[zn].data), mp = JSON.parse(new TextDecoder().decode(zp["verger.json"].data));
  const item = mp.collection.sections.flatMap((x) => x.items).find((i) => i.title === names[0]);
  ok(item && item.picture === pid && zp[`pictures/${pid}.jpg`] && zp[`pictures/${pid}-square.jpg`], "the item carries its picture, and the zip the files");
  ok(!VC.check(mp, new Set(Object.keys(zp))).errors.length, "and Verger's own check still takes it");
  ok(!JSON.stringify(JSON.parse(txt(home, "cartridge.json"))).includes(`"picture"`), "cartridge.json itself is left as it was");
  ok(await S("whUpToDate(WH.cart)"), "and once packed it counts as up to date");
  await S(`writeFile("Source/pictures.tsv", "")`); S("picReset()");

  // the old three still open on their own screens, their files untouched
  S(`show("home")`);
  $("startBtn").click(); await until(() => !$("cartPick").classList.contains("hidden"), "choice 2");
  ok([...$("cartPick").querySelectorAll(".hm-card b")].map((b) => b.textContent).includes("Our Home"), "Home lists it with the others, by its title: " + [...$("cartPick").querySelectorAll(".hm-card b")].map((b) => b.textContent).join(", "));
  [...$("cartPick").querySelectorAll(".hm-card")].find((c) => c.dataset.folder === "Bible readings").querySelector("button").click();
  await until(() => S("state.screen") === "director" || S("state.screen") === "readings", "readings");
  ok(S("state.whole") === false && S("state.readings") === true, "the Bible opens as a readings cartridge, as before");
  const after = walk(sources);
  ok(Object.entries(oldBefore).every(([p, d]) => after[p] && Buffer.compare(Buffer.from(after[p].data), d) === 0), "the Bible's and the course's files are untouched");

  console.log(results.join("\n"));
  console.log(results.filter((r) => r.startsWith("FAIL")).length ? "SOME FAILED" : "ALL PASS");
  process.exit();
})().catch((e) => { console.log(results.join("\n")); console.log("CRASH", e && e.stack || e); console.log("screen:", S("state.screen"), "| ibRes:", $("ibRes").textContent, "| whRes:", $("whRes").textContent, "| ncErr:", $("ncErr").textContent); process.exit(1); });
