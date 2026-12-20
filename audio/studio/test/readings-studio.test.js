// Drives Sacristan's readings screen (the Bible) in jsdom with stand-in recordings and an in-memory Sacristy.
// Usage (needs jsdom): cp ../lib.js . && SACRISTY_LAME_STUB=1 python3 ../build.py /tmp/S.html && node readings-studio.test.js /tmp/S.html
// Stand-in audio only: made-up voices in a made-up room, written as WAV under .m4a names. The stand-in encoder
// writes the samples as bytes after the ID3 tag, so the read-back here decodes those.
const fs = require("fs"), zlib = require("zlib");
const { JSDOM } = require("jsdom");
const [, , file] = process.argv;
const html = fs.readFileSync(file, "utf8");
const Lib = (() => { const src = fs.readFileSync(__dirname + "/lib.js", "utf8"); const m = { exports: {} }; new Function("module", src)(m); return m.exports; })();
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

/* ---------- the Cartridges folder ---------- */
const library = new FDir("Cartridges"), sources = mk(library, "Sources");
const bible = mk(sources, "Bible readings");
const cj = JSON.parse(fs.readFileSync((process.env.SACRISTY_FIXTURES || __dirname + "/fixtures") + "/readings/cartridge.json", "utf8"));
put(bible, "cartridge.json", JSON.stringify(cj, null, 2));
put(bible, "Source/books.tsv", "# order\tbook\tfile\tplan\tsection\tchapters\n1\tGenesis\tGenesis\tGenesis\tThe Pentateuch\t2\n23\tPsalms\tPsalm\tPsalm|Psalms\tThe Wisdom Books\t2\n24\tProverbs\tProverbs\tProverbs\tThe Wisdom Books\t31\n");
put(bible, "Source/plan.tsv", "# day\tpart\treadings\tquestion\n1\tEarly World\tGenesis 1; Psalm 1:1-3\tWhat did God make first?\n2\tEarly World\tGenesis 2; Psalm 1:4-6; Proverbs 1:1-7\tWhere do you rest?\n3\tPatriarchs\tPsalm 2\tWho is your refuge?\n");
put(bible, "Source/splits.tsv", "# recording\tverses\tcut at\nPsalm 1\t6\t\n");
put(bible, "Source/lists.tsv", "# section\tstory\treadings\nStories\tThe first days\tGenesis 1-2\nStories\tThe second psalm\tPsalm 2\n");
const recs = {
  "Chapters/01 Genesis/Genesis 1.m4a": reading(14, []),
  "Chapters/01 Genesis/Genesis 2.m4a": reading(12, []),
  "Chapters/23 Psalms/Psalm 1.m4a": reading(16, [[7.4, 8.8]]),   // verse 4 of 6 starts near the middle: the long pause
  "Chapters/23 Psalms/Psalm 2.m4a": reading(11, []),
  "Chapters/24 Proverbs/Proverbs 1_1-7.m4a": reading(9, []),
};
const srcFiles = {}; for (const [p, d] of Object.entries(recs)) srcFiles[p] = put(bible, p, d);
const srcCopy = Object.fromEntries(Object.entries(srcFiles).map(([p, f]) => [p, Buffer.from(f.data)]));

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

/* ---------- page ---------- */
const dom = new JSDOM(html, { runScripts: "dangerously", pretendToBeVisual: true, url: "https://studio.local/", beforeParse(w) {
  w.showDirectoryPicker = async () => library;
  w.AudioContext = FakeCtx; w.OfflineAudioContext = FakeCtx; w.Blob = Blob; w.Response = Response; w.TextEncoder = TextEncoder; w.TextDecoder = TextDecoder;
  w.navigator.mediaDevices = { getUserMedia: async () => { throw new Error("no mic needed here"); }, enumerateDevices: async () => [] };
  w.scrollTo = () => {}; w.URL.createObjectURL = () => "blob:x"; w.URL.revokeObjectURL = () => {};
} });
const w = dom.window, doc = w.document, $ = (id) => doc.getElementById(id);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(f, what, ms = 120000) { const t0 = Date.now(); while (!f()) { if (Date.now() - t0 > ms) throw new Error("timeout: " + what); await sleep(20); } }
const S = (expr) => w.eval(expr);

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

// Sacristan remembers Sacristy and the last cartridge (here the course): "Open something else" lists what's in
// Sacristy without asking for the folder again. A tiny stand-in for the browser's saved settings.
function fakeIDB(store) {
  const req = (v) => { const r = {}; setTimeout(() => { r.result = v; r.onsuccess && r.onsuccess(); }, 0); return r; };
  const db = { createObjectStore() {}, transaction: () => { const t = { objectStore: () => ({ get: (k) => req(store[k]), put: (v, k) => { store[k] = v; setTimeout(() => t.oncomplete && t.oncomplete(), 0); } }) }; return t; } };
  return { open: () => req(db) };
}
(function copyIn(from, to) { for (const n of fs.readdirSync(from)) { const f = from + "/" + n;
  if (fs.statSync(f).isDirectory()) { const d = new FDir(n); to.e.set(n, d); copyIn(f, d); } else to.e.set(n, new FFile(n, new Uint8Array(fs.readFileSync(f)))); } })((process.env.SACRISTY_FIXTURES || __dirname + "/fixtures") + "/course", mk(sources, "Daily course"));
async function rememberedSacristy() {
  let picked = 0;
  const d2 = new JSDOM(html, { runScripts: "dangerously", pretendToBeVisual: true, url: "https://studio.local/", beforeParse(w2) {
    w2.showDirectoryPicker = async () => { picked++; return library; };
    w2.indexedDB = fakeIDB({ lib: library, cart: "Daily course" });
    w2.AudioContext = FakeCtx; w2.OfflineAudioContext = FakeCtx; w2.Blob = Blob; w2.TextEncoder = TextEncoder; w2.TextDecoder = TextDecoder;
    w2.navigator.mediaDevices = { getUserMedia: async () => { throw new Error("no mic here"); }, enumerateDevices: async () => [] };
    w2.scrollTo = () => {};
  } });
  const $2 = (id) => d2.window.document.getElementById(id);
  await until(() => !$2("resumeBtn").classList.contains("hidden"), "Continue shown");
  ok($2("resumeBtn").textContent === "Continue “A Test Course”" && $2("startBtn").textContent === "Open something else", "home: Continue the course, or Open something else");
  $2("startBtn").click();
  await until(() => !$2("cartPick").classList.contains("hidden"), "choice of cartridges");
  const btns = [...$2("cartPick").querySelectorAll(".hm-card b")].map((b) => b.textContent);
  ok(picked === 0 && btns.join("|") === "A Test Course|The Bible" && $2("cartPick").textContent.includes("Folder · Daily course"), "Open something else lists the folder's cartridges without asking for the folder: " + btns.join(", "));
  $2("cartPick").querySelector('.hm-card[data-folder="Bible readings"] button').click();
  await until(() => d2.window.eval("state.screen") === "director" && $2("dvState").querySelector("button"), "Bible opened");
  ok(!!$2("dvSheet").querySelector(".olp-grid") && /Finish and pack|Update the cartridge/.test($2("dvState").textContent), "picking the Bible opens its own page, this cartridge, with its next step on top: " + $2("dvState").textContent);
  d2.window.close();
}

(async () => {
  await rememberedSacristy();
  await sleep(50);
  $("startBtn").click();
  await until(() => !$("cartPick").classList.contains("hidden"), "choice");
  [...$("cartPick").querySelectorAll(".hm-card")].find((c) => c.dataset.folder === "Bible readings").querySelector("button").click();
  await until(() => S("state.screen") === "director", "the Bible's page");
  ok(S("state.readings") === true && !S("eng.stream"), "Sacristy with the Bible opens its own page, no mic step");
  await S("showReadings()");
  await until(() => S("state.screen") === "readings" && !$("rdGo").disabled || !$("rdRes").classList.contains("hidden"), "readings screen");
  ok(S("state.screen") === "readings", "its Finish page opens from there");
  ok($("rdTitle").textContent === "The Bible" && doc.title === "Sacristan · The Bible", "title from cartridge.json");
  ok(/5 recordings in 3 books, on 3 days/.test($("rdSub").textContent), "counts the recordings: " + $("rdSub").textContent);
  ok($("rdGo").textContent === "Finish and pack" && /0 of 5/.test($("rdBig").textContent), "nothing finished yet: " + $("rdBig").textContent);
  ok($("rdRes").classList.contains("hidden"), "no error shown: " + $("rdRes").textContent);

  // last night's build under the old short name, and the numbered copy iCloud left beside it; another cartridge stays
  put(library, `${cj.code}.verger.zip`, "old"); put(library, `${cj.code}.verger 2.zip`, "older"); put(library, "Daily course.verger.zip", "keep");
  const t0 = Date.now();
  $("rdGo").click();
  await until(() => !S("RD.running") && !$("rdRes").classList.contains("hidden"), "finish and pack");
  const secs = (Date.now() - t0) / 1000;
  ok(/is ready: Cartridges › The Bible\.verger\.zip/.test($("rdRes").textContent), "says where the cartridge is: " + $("rdRes").textContent);
  ok(/5 of 5/.test($("rdBig").textContent) && $("rdGo").textContent === "Pack again", "all finished, button says Pack again (" + secs.toFixed(1) + " s)");

  const all = walk(library), names = Object.keys(all).sort();
  const mp3s = names.filter((n) => n.startsWith("Sources/Bible readings/The Bible - MP3s/") && n.endsWith(".mp3"));
  ok(mp3s.join("|") === [
    "Sources/Bible readings/The Bible - MP3s/01 Genesis/001 Genesis 1.mp3", "Sources/Bible readings/The Bible - MP3s/01 Genesis/002 Genesis 2.mp3",
    "Sources/Bible readings/The Bible - MP3s/23 Psalms/001 Psalm 1.1-3.mp3", "Sources/Bible readings/The Bible - MP3s/23 Psalms/002 Psalm 1.4-6.mp3",
    "Sources/Bible readings/The Bible - MP3s/23 Psalms/003 Psalm 2.mp3", "Sources/Bible readings/The Bible - MP3s/24 Proverbs/001 Proverbs 1.1-7.mp3"].join("|"),
    "plain MP3s by book, in reading order, Psalm 1 in two: " + mp3s.map((n) => n.split("/").slice(-2).join("/")).join(", "));
  const pls = names.filter((n) => n.startsWith("Sources/Bible readings/The Bible - MP3s/The Year/"));
  ok(pls.length === 3, "a playlist a day for a plain player: " + pls.map((n) => n.split("/").pop()).join(", "));
  const day2 = pls[1] && new TextDecoder().decode(all[pls[1]].data);
  ok(day2 && /\.\.\/01 Genesis\/002 Genesis 2\.mp3/.test(day2) && /\.\.\/23 Psalms\/002 Psalm 1\.4-6\.mp3/.test(day2) && /Proverbs 1\.1-7/.test(day2), "day 2 playlist: Genesis 2, second half of Psalm 1, Proverbs");
  ok(Object.entries(srcCopy).every(([p, d]) => Buffer.compare(Buffer.from(srcFiles[p].data), d) === 0 && srcFiles[p].writes === 0), "the reader's recordings are untouched");
  ok(!names.some((n) => n.startsWith("Sources/Bible readings/Chapters/") && !(n.replace("Sources/Bible readings/", "") in recs)), "nothing new written into the Chapters folder");

  const log = JSON.parse(new TextDecoder().decode(all["Sources/Bible readings/Finished/finished.json"].data));
  const ps1 = log.recordings[Object.keys(log.recordings).find((k) => /Psalm/.test(log.recordings[k].source) && /Psalm 1\./.test(log.recordings[k].source))];
  ok(ps1 && ps1.pieces.length === 2 && ps1.qc.splitAtS.length === 1, "Psalm 1 finished as two pieces");
  if (ps1) ok(ps1.qc.splitAtS[0] > 7.3 && ps1.qc.splitAtS[0] < 8.9, "cut in the long pause (7.4–8.8 s): " + ps1.qc.splitAtS[0]);
  const pieces = Object.values(log.recordings).flatMap((e) => e.pieces || []);
  ok(pieces.length === 6 && pieces.every((p) => Math.abs(p.loudnessLUFS + 18) <= 1 && p.truePeakDb <= -3), "every piece at -18 LUFS, peaks under -3 dB: " + pieces.map((p) => p.loudnessLUFS).join(", "));
  ok(pieces.every((p) => p.truePeakMp3Db != null), "every MP3 read back after writing");
  ok(Object.values(log.recordings).every((e) => !e.error), "no recording failed");

  const zipF = all["The Bible.verger.zip"];
  ok(!!zipF, "cartridge at the top of Cartridges, named for its title");
  ok(!!all[`${cj.code}.verger.zip`] && !!all[`${cj.code}.verger 2.zip`] && !!all["Daily course.verger.zip"], "the old copies under its code are kept, the other cartridge is left alone");
  ok(new RegExp(`Earlier files kept: ${cj.code}\\.verger\\.zip and ${cj.code}\\.verger 2\\.zip`).test($("rdRes").textContent), "the result names the earlier copies: " + $("rdRes").textContent);
  const z = unzip(zipF.data), man = JSON.parse(new TextDecoder().decode(z["verger.json"].data));
  ok(Object.values(z).every((x) => x.ok), "every file in the zip reads back whole (sizes and CRCs)");
  ok(man.steps.length === 3 && man.tracks.length === 6 && Object.keys(z).length === 8 && !!z["How this was made.txt"], `3 days, 6 tracks, ${Object.keys(z).filter((k) => k.startsWith("audio/") || /\.mp3$/.test(k)).length} audio files, and How this was made`);
  ok(man.steps[1].tracks.length === 3 && man.steps[1].tracks.map((id) => man.tracks.find((t) => t.id === id).title).join(", ") === "Genesis 2, Psalm 1:4-6, Proverbs 1:1-7", "day 2 plays its three readings in order");
  ok(man.tracks.every((t) => z[t.src] && t.seconds > 0), "every track's audio is in the zip, with its length");
  const shelf = man.collection ? man.collection.sections.filter((s) => s.title !== "Stories") : [];
  ok(man.collection && man.collection.word === "Books" && shelf.length === 2 && shelf.flatMap((s) => s.items).length === 3, "Books shelf: two sections, three books");
  const st = man.collection && man.collection.sections[0], tt = (id) => man.tracks.find((t) => t.id === id).title;
  ok(st && st.title === "Stories" && st.items.length === 2 && st.items[0].tracks.map(tt).join(", ") === "Genesis 1, Genesis 2" && st.items[1].tracks.map(tt).join(", ") === "Psalm 2", "Stories come first and play the book's own tracks: " + (st ? st.items.map((i) => i.title + " = " + i.tracks.map(tt).join("+")).join("; ") : "none"));
  const C = man.collection || {}, unitOf = (title) => (man.tracks.find((t) => t.title === title) || {}).unit;
  ok((C.doors || []).map((d) => d.title).join(", ") === "Selections, Every book" && C.sections.every((x) => x.door === (x.title === "Stories" ? "lists" : "books")), "with lists, the shelf stands behind two doors: Selections (the lists) and Every book");
  ok(unitOf("Psalm 1:1-3") === "Psalm 1" && unitOf("Psalm 1:4-6") === "Psalm 1" && unitOf("Genesis 1") === undefined, "a chapter in two tracks is marked as one chapter on both; a whole chapter isn't marked");
  const mp3Bytes = all["Sources/Bible readings/The Bible - MP3s/23 Psalms/003 Psalm 2.mp3"].data, inZip = z[man.tracks.find((t) => t.title === "Psalm 2").src].data;
  ok(Buffer.compare(Buffer.from(mp3Bytes), Buffer.from(inZip)) === 0, "the cartridge carries the very same MP3s");
  const rep = all["Sources/Bible readings/Finished/Quality report.html"];
  ok(rep && /divided between two days/.test(new TextDecoder().decode(rep.data)) && /Psalm 1:1-3/.test(new TextDecoder().decode(rep.data)), "quality report says where Psalm 1 is cut");
  ok(!$("rdReport").classList.contains("hidden"), "report button shown");

  // pressing again finishes nothing again, only packs
  const before = decodes, writesBefore = Object.fromEntries(mp3s.map((n) => [n, all[n].writes]));
  $("rdGo").click(); await sleep(30);
  await until(() => !S("RD.running"), "pack again");
  ok(decodes === before && mp3s.every((n) => all[n].writes === writesBefore[n]), "Pack again decodes nothing and rewrites no MP3");
  ok(/is ready/.test($("rdRes").textContent), "packed again");

  // the director's view: the lists that open the shelf, made and changed in Sacristan, checked as they're typed
  {
    const sheet = () => $("dvSheet"), rail = () => $("dvRail"), lists = () => new TextDecoder().decode(walk(library)["Sources/Bible readings/Source/lists.tsv"].data);
    const link = (root, text) => [...root.querySelectorAll("a")].find((a) => a.textContent === text);
    const btn = (root, text) => [...root.querySelectorAll("button")].find((b) => b.textContent === text);
    const type = (el, v) => { el.value = v; el.dispatchEvent(new w.Event("input")); };
    const save = async () => { btn(sheet(), "Save").click(); await sleep(40); };
    const srow = (re) => [...rail().querySelectorAll(".srow")].find((r) => re.test(r.textContent));
    const plan = () => new TextDecoder().decode(walk(library)["Sources/Bible readings/Source/plan.tsv"].data);
    const pathGrp = () => [...rail().querySelectorAll(".grp")].find((g) => /^Reading plan/.test(g.textContent));
    $("rdDirector").click(); await sleep(40);
    ok(S("state.screen") === "director" && !!sheet().querySelector(".olp-grid") && /Reading plan · 3 days/.test(rail().textContent) && /Early World/.test(rail().textContent) && /Patriarchs/.test(rail().textContent) && /Stories/.test(rail().textContent) && /Bookslisten in any order/.test(rail().textContent), "the Bible's page opens on this cartridge, the days by period, then the shelf's lists: " + rail().textContent.slice(0, 120));
    ok(/^✓/.test($("dvState").textContent), "it knows the cartridge is up to date: " + $("dvState").textContent);
    srow(/Every book/).click();
    ok(sheet().querySelector(".rdv-section summary").textContent.includes("Genesis"), "browse books in catalog order");
    sheet().querySelector(".rdv-section summary").click(); await sleep(20);
    ok(sheet().querySelector(".rdv-section li")?.textContent === "Genesis 1", "expanding a book lists the recorded chapters");
    type(sheet().querySelector("input[type=search]"), "psalm");
    ok(sheet().querySelector(".rdv-section details").hidden && sheet().querySelector(".rdv-section details:not([hidden])").textContent.includes("Psalm"), "filter across sections");
    btn(sheet(), "Selections").click();
    ok(sheet().querySelector(".rdv-entry").textContent.includes("Stories"), "switch back to the editable lists");
    srow(/Early World/).click(); await sleep(20);
    ok(/Day 1/.test(sheet().textContent) && /Plays Genesis 1, Psalm 1:1-3/.test(sheet().textContent) && /What did God make first\?/.test(sheet().textContent), "a period shows each day: its readings, what it plays, its question");
    srow(/Stories/).click(); await sleep(20);
    ok(/Plays Genesis 1, Genesis 2/.test(sheet().textContent) && /Plays Psalm 2/.test(sheet().textContent), "each entry says what it plays");
    link(sheet(), "+ Add an entry").click(); await sleep(20);
    let ins = sheet().querySelectorAll("input.dv-input");
    type(ins[0], "Nowhere"); type(ins[1], "Hezekiah 3");
    ok(/rdv-bad/.test(sheet().querySelector(".rbox .rdv-says").className), "a reading it can't place is red as it's typed: " + sheet().querySelector(".rbox .rdv-says").textContent);
    await save();
    ok(!sheet().querySelector(".ederr").classList.contains("hidden") && !/Nowhere/.test(lists()), "and isn't saved: " + sheet().querySelector(".ederr").textContent);
    ins = sheet().querySelectorAll("input.dv-input"); type(ins[0], "Light"); type(ins[1], "Genesis 1");
    await save();
    ok(/\nStories\tLight\tGenesis 1\n/.test(lists()), "a new entry is written to Source/lists.tsv");
    ok(Object.keys(walk(library)).some((k) => /Source\/Older versions\/lists .*\.tsv$/.test(k)), "the earlier list is kept in Source › Older versions");
    ok(sheet().querySelectorAll("input.dv-input").length === 2, "after adding one, the next is ready to write");
    btn(sheet(), "Cancel").click(); await sleep(20);
    ok(/changes not in the cartridge yet/.test($("dvState").textContent), "the top bar says the cartridge needs updating");
    link(rail(), "+ New list").click(); await sleep(20);
    type(sheet().querySelector("input.dv-input"), "Wisdom"); await save();
    ins = sheet().querySelectorAll("input.dv-input"); type(ins[0], "Rest"); type(ins[1], "Psalm 2"); await save();
    btn(sheet(), "Cancel").click(); await sleep(20);
    ok(/\nWisdom\tRest\tPsalm 2\n/.test(lists()) && /Wisdom/.test(rail().textContent), "a new list, saved with its first entry");
    link(sheet(), "Move up").click(); const first = () => lists().split("\n").find((l) => l && !l.startsWith("#")) || ""; await until(() => first().startsWith("Wisdom"), "move up", 3000).catch(() => {});
    ok(first() === "Wisdom\tRest\tPsalm 2" && lists().startsWith("# section"), "Move up puts the list first, the notes at the top kept: " + first());
    // the days: change one, add one, split a period, join it back, take the last one out
    srow(/Patriarchs/).click(); await sleep(20);
    ok(/Period 2 of 2 · Days 3 to 3/.test(sheet().textContent) && !!link(sheet(), "+ Add Day 4"), "the last period offers the next day");
    link(sheet(), "Edit").click(); await sleep(20);
    ins = sheet().querySelectorAll(".rbox input.dv-input");
    type(ins[0], "Genesis 9"); ok(/rdv-warn/.test(sheet().querySelector(".rbox .rdv-says").className), "a chapter not recorded shows as it's typed: " + sheet().querySelector(".rbox .rdv-says").textContent);
    await save();
    ok(/no recording of Genesis 9/.test(sheet().querySelector(".ederr").textContent) && /\n3\tPatriarchs\tPsalm 2\t/.test(plan()), "a change that would leave a day with nothing to play isn't saved: " + sheet().querySelector(".ederr").textContent);
    ins = sheet().querySelectorAll(".rbox input.dv-input"); type(ins[0], "Psalm 2; Genesis 1"); type(ins[1], "Who keeps you?"); await save();
    ok(/\n3\tPatriarchs\tPsalm 2; Genesis 1\tWho keeps you\?\n/.test(plan()) && plan().startsWith("# day\tpart"), "a day's readings and question are written to Source/plan.tsv, its notes kept");
    ok(Object.keys(walk(library)).some((k) => /Source\/Older versions\/plan .*\.tsv$/.test(k)), "the earlier plan is kept in Source › Older versions");
    ok(/Plays Psalm 2, Genesis 1/.test(sheet().textContent), "the day now says what it plays");
    link(sheet(), "+ Add Day 4").click(); await sleep(20);
    ins = sheet().querySelectorAll(".rbox input.dv-input"); type(ins[0], "Genesis 2"); await save();
    ok(/\n4\tPatriarchs\tGenesis 2\n$/.test(plan()) && sheet().querySelectorAll(".rbox input.dv-input").length === 2, "a new day goes at the end, and the next is ready to write");
    btn(sheet(), "Cancel").click(); await sleep(20);
    [...sheet().querySelectorAll(".r")].find((r) => /Day 4/.test(r.textContent)).querySelector("a.e").click(); await sleep(20);
    link(sheet(), "Start a new period here").click(); await sleep(20);
    type(sheet().querySelector(".askbox input.dv-input"), "Exodus"); btn(sheet().querySelector(".askbox"), "Save").click(); await sleep(40);
    ok(/\n4\tExodus\tGenesis 2\n$/.test(plan()) && pathGrp().querySelectorAll(".srow").length === 3 && /Exodus/.test(sheet().querySelector("h1").textContent), "a period can be split at a day, and opens: " + sheet().querySelector("h1").textContent);
    link(sheet(), "Rename").click(); await sleep(20); type(sheet().querySelector("input.dv-input"), "Patriarchs"); await save();
    ok(/\n4\tPatriarchs\tGenesis 2\n$/.test(plan()) && pathGrp().querySelectorAll(".srow").length === 2, "naming it like the period before joins them again");
    srow(/Patriarchs/).click(); await sleep(20);
    [...sheet().querySelectorAll(".r")].find((r) => /Day 4/.test(r.textContent)).querySelector("a.e").click(); await sleep(20);
    link(sheet(), "Remove").click(); await sleep(40);
    ok(!/\n4\t/.test(plan()) && /\n3\tPatriarchs/.test(plan()), "the last day can be taken out");
    srow(/Early World/).click(); await sleep(20);
    [...sheet().querySelectorAll(".r")].find((r) => /Day 1/.test(r.textContent)).querySelector("a.e").click(); await sleep(20);
    ok(!link(sheet(), "Remove") && !link(sheet(), "+ Add Day 4"), "only the last day can go, and new days only at the end, so no phone's day changes number");
    btn(sheet(), "Cancel").click(); await sleep(20);
    // Help, at the foot of the list
    srow(/^Help$/).click(); await sleep(20);
    ok(sheet().querySelector("h1").textContent === "Help" && /The screen/.test(sheet().textContent) && sheet().querySelectorAll(".hp-q").length >= 4 && srow(/^Help$/).classList.contains("on"), "Help opens on the right, with how this screen works and the questions");
    // the cartridge itself: how a listener moves through it
    srow(/^Name and pace$/).click(); await sleep(20);
    ok(/Seeking and skipping/.test(sheet().textContent) && /Allowed in Books and after the first listen in Days/.test(sheet().textContent), "the cartridge itself: days heard through, the shelf free, by default");
    link(sheet(), "Edit").click(); await sleep(20);
    sheet().querySelector("select").value = "anywhere"; btn(sheet(), "Save").click(); await sleep(40);
    const cjNow = JSON.parse(new TextDecoder().decode(walk(library)["Sources/Bible readings/cartridge.json"].data));
    ok(cjNow.seek === "anywhere" && /Free to move everywhere/.test(sheet().textContent), "Free to move everywhere is written to cartridge.json");
    btn($("dvState"), "Update the cartridge").click(); await sleep(40);
    await until(() => !S("RD.running"), "update from the director's view");
    const man3 = JSON.parse(new TextDecoder().decode(unzip(walk(library)["The Bible.verger.zip"].data)["verger.json"].data));
    ok(man3.seek === "anywhere" && man3.steps[2].carry === "Who keeps you?" && man3.steps[2].title === "Psalm 2 · Genesis 1" && man3.steps.length === 3, "and the days as they are now, and how to move through them");
    ok(man3.collection.sections[0].title === "Wisdom" && man3.collection.sections[1].items.map((i) => i.title).join(", ") === "The first days, The second psalm, Light", "Update the cartridge packs the lists as they are now: " + man3.collection.sections.map((x) => x.title).join(", "));
    $("rdDirector").click(); await sleep(40);
    ok(/^✓/.test($("dvState").textContent), "and the top bar agrees: " + $("dvState").textContent);
    // the shelf's doors: which first, their names, or one plain list
    srow(/^Name and pace$/).click(); await sleep(20);
    const doorsRow = () => [...sheet().querySelectorAll(".r")].find((r) => /The Books tab/.test(r.textContent));
    ok(/Selections · Every book/.test(doorsRow().textContent), "the Books tab row: two doors, the lists first, by default");
    doorsRow().querySelector("a.e").click(); await sleep(20);
    const dsel = doorsRow().querySelector("select"), [nl, il, ml, nb, ib, mb] = doorsRow().querySelectorAll("input");
    ok([nl, il, ml, nb, ib, mb].map((x) => x.value).join(",") === "Selections,reading,readings,Every book,book,books", "each door's name and counting words, ready to change");
    dsel.value = "books"; dsel.dispatchEvent(new w.Event("change")); nl.value = "Favorites"; nb.value = "Favorites"; btn(sheet(), "Save").click(); await sleep(40);
    ok(/different names/.test(doorsRow().textContent), "two doors with one name: asked to give them different names");
    nb.value = "The whole Bible"; ml.value = " "; btn(sheet(), "Save").click(); await sleep(40);
    ok(/Enter both counting words for Favorites/.test(doorsRow().textContent), "a counting word left empty: asked for it");
    il.value = "passage"; ml.value = "passages"; btn(sheet(), "Save").click(); await sleep(40);
    const cjDoors = JSON.parse(new TextDecoder().decode(walk(library)["Sources/Bible readings/cartridge.json"].data)).readings.doors;
    ok(JSON.stringify(cjDoors) === JSON.stringify([{ holds: "books", title: "The whole Bible", item: "book", items: "books" }, { holds: "lists", title: "Favorites", item: "passage", items: "passages" }]) && /The whole Bible · Favorites/.test(doorsRow().textContent), "written to cartridge.json, books first, with the new counting words");
    btn($("dvState"), "Update the cartridge").click(); await sleep(40);
    await until(() => !S("RD.running"), "update with the doors changed");
    const man4 = JSON.parse(new TextDecoder().decode(unzip(walk(library)["The Bible.verger.zip"].data)["verger.json"].data)).collection;
    ok(man4.doors.map((d) => `${d.title} (${d.items})`).join(", ") === "The whole Bible (books), Favorites (passages)" && man4.sections[0].door === "books", "packed with the books' door first, its sections first too");
    $("rdDirector").click(); await sleep(40); srow(/^Name and pace$/).click(); await sleep(20);
    doorsRow().querySelector("a.e").click(); await sleep(20);
    doorsRow().querySelector("select").value = "one"; btn(sheet(), "Save").click(); await sleep(40);
    ok(JSON.parse(new TextDecoder().decode(walk(library)["Sources/Bible readings/cartridge.json"].data)).readings.doors === false && /One list/.test(doorsRow().textContent), "One list: doors off");
    btn($("dvState"), "Update the cartridge").click(); await sleep(40);
    await until(() => !S("RD.running"), "update with one list");
    const man5 = JSON.parse(new TextDecoder().decode(unzip(walk(library)["The Bible.verger.zip"].data)["verger.json"].data)).collection;
    ok(!man5.doors && man5.sections.every((x) => !x.door), "packed as one plain list");
    $("rdDirector").click(); await sleep(40);
    srow(/Wisdom/).click(); await sleep(20);
    link(sheet(), "Remove list").click(); await sleep(20); btn(sheet(), "Remove it").click(); await sleep(40);
    ok(!/Wisdom/.test(lists()) && /Light/.test(lists()), "Remove list takes only that list out");
    // Ask an LLM: copy a prompt, paste the answer, every line checked before it's saved
    let copied = ""; Object.defineProperty(w.navigator, "clipboard", { configurable: true, value: { writeText: async (t) => { copied = t; } } });
    const ask = (id) => $(id), useIt = async () => { ask("rdvAskUse").click(); await sleep(60); };
    srow(/^Bring in from outside$/).click(); await sleep(20);
    ask("rdvAskCopy").click(); await sleep(20);
    ok(/Genesis 1-2/.test(copied) && /Psalm 1-2/.test(copied) && /one line per day: its number, a tab, the question/.test(copied) && /“The Bible”/.test(copied), "the prompt lists the recordings there are and the one shape to answer in");
    type(ask("rdvAskAnswer"), "Here you go:\n```\n1\tWhat did you notice first?\n9\tAnything?\n```");
    ok(/no day 9/.test(ask("rdvAskCheck").textContent) && ask("rdvAskUse").disabled, "a line for a day that isn't there is caught, and nothing can be saved: " + ask("rdvAskCheck").textContent);
    type(ask("rdvAskAnswer"), "| Day | Question |\n|---|---|\n| 1 | What did you notice first? |");
    ok(/^1 question/.test(ask("rdvAskCheck").textContent) && !ask("rdvAskUse").disabled, "a table answer is read too: " + ask("rdvAskCheck").textContent);
    await useIt();
    ok(/^1\t[^\t]+\t[^\t]+\tWhat did you notice first\?$/m.test(plan()) && S("rdv.view") === "plan", "Use it saves the question and shows the days");
    srow(/^Bring in from outside$/).click(); await sleep(20);
    ask("rdvAskKind").value = "plan"; ask("rdvAskKind").dispatchEvent(new w.Event("change")); await sleep(20);
    const rows = plan().split("\n").filter((l) => l && !l.startsWith("#")).map((l) => l.split("\t"));
    type(ask("rdvAskAnswer"), rows.map((r) => [r[0], "Beginnings", r[2], ...r.slice(3)].join("\t")).join("\n") + "\n4\tBeginnings\tGenesis 9");
    ok(/no recording of Genesis 9/.test(ask("rdvAskCheck").textContent) && ask("rdvAskUse").disabled, "a plan that names a chapter not recorded is refused: " + ask("rdvAskCheck").textContent);
    type(ask("rdvAskAnswer"), "```\n" + rows.map((r) => [r[0], "Beginnings", r[2], ...r.slice(3)].join("\t")).join("\n") + "\n```");
    ok(/^3 days in 1 part\. Every reading plays/.test(ask("rdvAskCheck").textContent), "the whole plan back: " + ask("rdvAskCheck").textContent);
    await useIt();
    ok(plan().split("\n").filter((l) => l && !l.startsWith("#")).every((l) => l.split("\t")[1] === "Beginnings") && Object.keys(walk(library)).some((k) => /Source\/Older versions\/plan /.test(k)), "the plan is saved, the earlier one kept");
    srow(/^Bring in from outside$/).click(); await sleep(20);
    ask("rdvAskKind").value = "list"; ask("rdvAskKind").dispatchEvent(new w.Event("change")); await sleep(20);
    ask("rdvAskCopy").click(); await sleep(20);
    ok(/one line per entry: the list's name, a tab, the entry's title/.test(copied), "a list prompt asks for name, title, readings");
    type(ask("rdvAskAnswer"), "Comfort\tThe shepherd\tPsalm 2\nComfort\tA made-up book\tHezekiah 3");
    ok(/A made-up book/.test(ask("rdvAskCheck").textContent) && ask("rdvAskUse").disabled, "a book there's no recording of is named and refused: " + ask("rdvAskCheck").textContent);
    type(ask("rdvAskAnswer"), "Comfort\tThe shepherd\tPsalm 2\nComfort\tAfter the flood\tGenesis 9");
    ok(/Not recorded yet: After the flood/.test(ask("rdvAskCheck").textContent), "a chapter not recorded yet is said, as for a list made by hand: " + ask("rdvAskCheck").textContent);
    type(ask("rdvAskAnswer"), "Comfort\tThe shepherd\tPsalm 2\nComfort\tThe beginning\tGenesis 1");
    await useIt();
    ok(/^Comfort\tThe shepherd\tPsalm 2$/m.test(lists()) && /Light/.test(lists()) && S("rdv.view") === "list", "the list is saved beside the others");
    ok([...doc.querySelectorAll("#director .trail a.tr, #director .trail b")].map((x) => x.textContent).join(" › ") === "Sacristan › The Bible", "its page is named as the cartridge, one step from Home");
  }

  // a recording the reader re-exports (new date): only that one is made again
  srcFiles["Chapters/01 Genesis/Genesis 2.m4a"].mtime = ++clockMs;
  // and one finished MP3 that went missing is made again too
  all["Sources/Bible readings/The Bible - MP3s/23 Psalms/003 Psalm 2.mp3"]; bible.e.get("The Bible - MP3s").e.get("23 Psalms").e.delete("003 Psalm 2.mp3");
  // back to the screen: it should see two to do
  await S("showReadings()");
  ok(/4 of 5/.test($("rdBig").textContent) || /3 of 5/.test($("rdBig").textContent), "screen sees what changed: " + $("rdBig").textContent);
  ok($("rdGo").textContent === "Carry on", "button says Carry on");
  const d0 = decodes; $("rdGo").click(); await sleep(30);
  await until(() => !S("RD.running"), "carry on");
  ok(decodes - d0 === 2, "only Genesis 2 and Psalm 2 made again: " + (decodes - d0) + " decoded");
  ok(!!walk(library)["Sources/Bible readings/The Bible - MP3s/23 Psalms/003 Psalm 2.mp3"], "the missing MP3 is back");

  // stop for now: a fresh start with more to do, then Stop, keeps what's done
  const log2 = JSON.parse(new TextDecoder().decode(walk(library)["Sources/Bible readings/Finished/finished.json"].data));
  ok(Object.keys(log2.recordings).length === 5, "finished.json lists all 5 recordings");

  // a recording still only in iCloud: said plainly, nothing starts
  const ph = put(bible, "Chapters/24 Proverbs/.Proverbs 2_1-5.m4a.icloud", new Uint8Array(4));
  await S("showReadings()");
  ok(/1 recording is still only in iCloud/.test($("rdRes").textContent) && $("rdGo").disabled, "a recording only in iCloud stops it, with how to fix: " + $("rdRes").textContent.slice(0, 60));
  mk(bible, "Chapters/24 Proverbs").e.delete(".Proverbs 2_1-5.m4a.icloud");

  // A broken source must not replace a previously working listening copy.
  const beforeDamage = Buffer.from(walk(library)["The Bible.verger.zip"].data);
  put(bible, "Chapters/24 Proverbs/Proverbs 1_1-7.m4a", new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8]));
  await S("showReadings()"); const d1 = decodes; $("rdGo").click(); await sleep(30);
  await until(() => !S("RD.running"), "with a bad file");
  ok(/couldn't be read/.test($("rdRes").textContent), "a file that won't open is named in the result: " + $("rdRes").textContent);
  const rep2 = new TextDecoder().decode(walk(library)["Sources/Bible readings/Finished/Quality report.html"].data);
  ok(/Proverbs 1_1-7\.m4a/.test(rep2) && /Couldn't be read/.test(rep2), "report lists it under Couldn't be read");
  ok(Buffer.from(walk(library)["The Bible.verger.zip"].data).equals(beforeDamage), "broken media leaves the prior ZIP byte-identical");

  // a recording finished before the checks changed: its old warnings are looked at again, without finishing it again
  { const lf = walk(library)["Sources/Bible readings/Finished/finished.json"], lg = JSON.parse(new TextDecoder().decode(lf.data));
    const g1 = Object.values(lg.recordings).find((e) => /Genesis 1\.m4a$/.test(e.source));
    delete g1.qc.checks; g1.pieces[0].truePeakMp3Db = -2.5; g1.qc.roomFloorDb = -48;
    g1.qc.warnings = ["It clipped (3 samples at full scale), so it may sound harsh in places.", "It may be cut off: it is still loud when the recording ends.",
      "The room was noisy (-48 dB before cleaning).", "The MP3 peaks at -2.5 dB, above the -3 dB ceiling."];
    lf.data = new TextEncoder().encode(JSON.stringify(lg));
    await S("showReadings()"); const dd = decodes, mw = all["Sources/Bible readings/The Bible - MP3s/01 Genesis/001 Genesis 1.mp3"].writes;
    $("rdGo").click(); await sleep(30); await until(() => !S("RD.running"), "recheck");
    const lg2 = JSON.parse(new TextDecoder().decode(walk(library)["Sources/Bible readings/Finished/finished.json"].data));
    const g2 = Object.values(lg2.recordings).find((e) => /Genesis 1\.m4a$/.test(e.source));
    ok(g2.qc.checks === 2 && g2.qc.warnings.length === 0, "old false flags cleared (3 samples, a tap at the end, a -48 dB room, an MP3 at -2.5 dB): " + g2.qc.warnings.join(" "));
    ok(decodes - dd === 1 && walk(library)["Sources/Bible readings/The Bible - MP3s/01 Genesis/001 Genesis 1.mp3"].writes === mw, "only the end is checked again (one read), nothing is finished again");
    const rep3 = new TextDecoder().decode(walk(library)["Sources/Bible readings/Finished/Quality report.html"].data);
    ok(!/Genesis 1 \(/.test(rep3), "Genesis 1 is no longer in Worth a listen");
  }
  // a recording saved as Apple Lossless: the report says so, in words the reader can act on
  { const fake = new Uint8Array(64); fake.set([0, 0, 0, 24], 0); fake.set([..."ftypM4A "].map((c) => c.charCodeAt(0)), 4); fake.set([..."moov"].map((c) => c.charCodeAt(0)), 30); fake.set([..."alac"].map((c) => c.charCodeAt(0)), 50);
    put(bible, "Chapters/24 Proverbs/Proverbs 1_1-7.m4a", fake);
    await S("showReadings()"); $("rdGo").click(); await sleep(30); await until(() => !S("RD.running"), "alac");
    const rep4 = new TextDecoder().decode(walk(library)["Sources/Bible readings/Finished/Quality report.html"].data);
    ok(/Apple Lossless/.test(rep4), "a file Chrome can't open says why (Apple Lossless)");
    put(bible, "Chapters/24 Proverbs/Proverbs 1_1-7.m4a", new Uint8Array(0));
    await S("showReadings()"); $("rdGo").click(); await sleep(30); await until(() => !S("RD.running"), "empty");
    ok(/file is empty \(0 bytes\)/.test(new TextDecoder().decode(walk(library)["Sources/Bible readings/Finished/Quality report.html"].data)), "an empty (not downloaded) file says to Download Now");
    // the Mac made a readable copy (Make readable copies): Sacristan uses it, and the recording stays as it was
    put(bible, "Chapters/24 Proverbs/Proverbs 1_1-7.m4a", fake);
    put(bible, "Readable copies/Chapters/24 Proverbs/Proverbs 1_1-7.wav", srcCopy["Chapters/24 Proverbs/Proverbs 1_1-7.m4a"]);
    await S("showReadings()"); $("rdGo").click(); await sleep(30); await until(() => !S("RD.running"), "copy");
    const lg5 = JSON.parse(new TextDecoder().decode(walk(library)["Sources/Bible readings/Finished/finished.json"].data));
    const p5 = Object.values(lg5.recordings).find((e) => /Proverbs 1_1-7\.m4a$/.test(e.source));
    ok(p5 && !p5.error && p5.pieces.length === 1, "a readable copy is used when Chrome can't open the recording");
    ok(!/Couldn't be read/.test(new TextDecoder().decode(walk(library)["Sources/Bible readings/Finished/Quality report.html"].data)), "and the report no longer lists it");
    ok(Buffer.from(walk(library)["Sources/Bible readings/Chapters/24 Proverbs/Proverbs 1_1-7.m4a"].data).equals(Buffer.from(fake)), "the recording is untouched");
  }

  // a new reading cartridge from recordings already made: books and chapters come from the file names
  {
    const txt = (d, p) => new TextDecoder().decode(walk(d)[p].data);
    const recFolder = new FDir("Psalms and Wisdom");
    const r1 = put(recFolder, "01 Wisdom/19 Psalms/Psalm 1.m4a", reading(6, [])).data, r2 = put(recFolder, "01 Wisdom/19 Psalms/Psalm 2.m4a", reading(6, [])).data;
    put(recFolder, "01 Wisdom/20 Proverbs/Proverbs 1_1-7.m4a", reading(5, [])); put(recFolder, "01 Wisdom/20 Proverbs/Proverbs 1_8-33.m4a", reading(5, []));
    put(recFolder, "02 Letters/57 Jude/Jude.m4a", reading(5, [])); put(recFolder, "02 Letters/notes.txt", "not audio"); put(recFolder, "Psalm 3 take 2.m4a", reading(3, []));
    put(recFolder, "Day 042 Journal.m4a", reading(3, []));
    const pickBefore = w.showDirectoryPicker;
    S(`show("home")`); $("newBtn").click(); await until(() => S("state.screen") === "newcart", "new cartridge form");
    $("ncKind").value = "readings"; $("ncKind").dispatchEvent(new w.Event("change"));
    ok(!$("ncRdg").classList.contains("hidden") && $("ncRead").classList.contains("hidden") && $("ncWork").classList.contains("hidden"), "choosing Readings shows the recordings questions only");
    $("ncMake").click(); await until(() => !$("ncErr").classList.contains("hidden"), "no folder yet");
    ok(/Choose the folder/.test($("ncErr").textContent), "Make it before a folder is chosen says to choose one");
    w.showDirectoryPicker = async () => recFolder;
    $("ncPerDay").value = "2"; $("ncPick").click(); await until(() => /books?,/.test($("ncRdSum").textContent) , "summary");
    const sum = $("ncRdSum").textContent;
    ok(/3 books, 4 chapters, 2 days at 2 a day/.test(sum) && $("ncName").value === "Psalms and Wisdom", "the folder is read by name: " + sum.split("\n")[0]);
    ok(/2 files aren't named like a chapter/.test(sum) && /Psalm 3 take 2\.m4a/.test(sum) && /edit the chapter order/.test(sum), "files named some other way are listed, with what to do: " + sum.split("\n")[1]);
    $("ncRNarr").value = "A Reader"; $("ncMake").click();
    await until(() => S("state.screen") === "director", "new readings open on their page", 8000);
    await S("showReadings()"); await until(() => S("state.screen") === "readings" && /recordings in/.test($("rdSub").textContent), "its Finish page", 8000);
    const nr = sources.e.get("Psalms and Wisdom"), ncj = JSON.parse(txt(nr, "cartridge.json")), all = walk(nr);
    ok(ncj.readings && ncj.narrator === "A Reader" && ncj.code === "PAW" && ncj.pace === "daily", "its cartridge.json is a readings cartridge");
    ok(Buffer.from(all["Chapters/01 Wisdom/19 Psalms/Psalm 1.m4a"].data).equals(Buffer.from(r1)) && Buffer.from(all["Chapters/01 Wisdom/19 Psalms/Psalm 2.m4a"].data).equals(Buffer.from(r2)) && all["Chapters/02 Letters/57 Jude/Jude.m4a"], "the recordings are copied in, folders and all");
    ok(!all["Chapters/Psalm 3 take 2.m4a"] && !all["Chapters/02 Letters/notes.txt"], "files it couldn't place are left where they were");
    ok(walk(recFolder)["01 Wisdom/19 Psalms/Psalm 1.m4a"].writes === 0, "the chosen folder is never changed");
    const plan = txt(nr, "Source/plan.tsv");
    ok(/^1\tPsalm\tPsalm 1-2$/m.test(plan) && /^2\tProverbs\tProverbs 1; Jude$/m.test(plan), "a first plan, two a day, Proverbs 1 from its two parts: " + plan.split("\n").filter((l) => l && !l.startsWith("#")).join(" | "));
    ok(/\tWisdom\t/.test(txt(nr, "Source/books.tsv")) && /\tLetters\t/.test(txt(nr, "Source/books.tsv")), "the numbered folders above the books name their shelves");
    ok(/5 recordings in 3 books, on 2 days/.test($("rdSub").textContent) && $("rdRes").classList.contains("hidden"), "it opens ready to finish: " + $("rdSub").textContent);
    S(`show("home")`); $("newBtn").click(); await until(() => S("state.screen") === "newcart", "form again");
    $("ncKind").value = "readings"; $("ncKind").dispatchEvent(new w.Event("change"));
    ok($("ncRdSum").textContent === "", "the form starts fresh");
    $("ncPick").click(); await until(() => /books?,/.test($("ncRdSum").textContent), "summary 2");
    $("ncMake").click(); await until(() => !$("ncErr").classList.contains("hidden"), "taken");
    ok(/already has “Psalms and Wisdom”/.test($("ncErr").textContent), "the same name twice is refused");
    w.showDirectoryPicker = pickBefore;
  }

  console.log(results.join("\n"));
  console.log(results.filter((r) => r.startsWith("FAIL")).length ? "SOME FAILED" : "ALL PASS");
  process.exit();
})().catch((e) => { console.log(results.join("\n")); console.log("CRASH", e && e.stack || e); console.log("rdRes:", $("rdRes").textContent, "| line:", $("rdLine").textContent); process.exit(1); });
