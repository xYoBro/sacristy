// Drives Sort in the Inbox (sort-studio.js) in jsdom: an LLM's answer pasted back, File them, a new cartridge and a
// brief made from it, and a split: cuts in pauses, lossless stereo pieces that make the original, Left out, Filed.
// The old three kinds stay untouched. (Started from whole-studio.test.js.)
// Usage (needs jsdom): cp ../lib.js . && SACRISTY_LAME_STUB=1 python3 ../build.py /tmp/S.html && node sort-studio.test.js /tmp/S.html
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
  return y;
}

/* ---------- decoding: WAV (any channels), FLAC (the pieces), the stand-in MP3 for read-back ---------- */
let decodes = 0;
class FakeBuffer { constructor(ch, sr) { this.ch = ch; this.length = ch[0].length; this.sampleRate = sr; this.duration = this.length / sr; this.numberOfChannels = ch.length; } getChannelData(c) { return this.ch[c || 0]; } }
function wavChans(u) { const v = new DataView(u.buffer, u.byteOffset, u.byteLength); let o = 12, sr = 48000, nc = 1, d = 0, len = 0;
  while (o + 8 <= u.length) { const id = String.fromCharCode(u[o], u[o + 1], u[o + 2], u[o + 3]), sz = v.getUint32(o + 4, true); if (id === "fmt ") { nc = v.getUint16(o + 10, true); sr = v.getUint32(o + 12, true); } if (id === "data") { d = o + 8; len = sz; break; } o += 8 + sz + (sz & 1); }
  const n = len / 2 / nc, ch = []; for (let c = 0; c < nc; c++) { const x = new Float32Array(n); for (let i = 0; i < n; i++) x[i] = v.getInt16(d + (i * nc + c) * 2, true) / 32768; ch.push(x); } return { ch, sr }; }
class FakeCtx { constructor(ch, len, sr) { this.sampleRate = sr || 48000; }
  async decodeAudioData(ab) {
    const u = new Uint8Array(ab);
    if (u[0] === 0x52 && u[1] === 0x49) { decodes++; const w = wavChans(u); return new FakeBuffer(w.ch, w.sr); }
    if (u[0] === 0x66 && u[1] === 0x4c) { decodes++; const f = Lib.decodeFlac(u); return new FakeBuffer(f.channels.map((x) => Float32Array.from(x)), f.sr || f.sampleRate || 48000); }
    if (u[0] === 0x49 && u[1] === 0x44 && u[2] === 0x33) {
      const size = ((u[6] & 127) << 21) | ((u[7] & 127) << 14) | ((u[8] & 127) << 7) | (u[9] & 127), o = 10 + size;
      const v = new DataView(ab, o), n = (u.length - o) >> 1, x = new Float32Array(n);
      for (let i = 0; i < n; i++) x[i] = v.getInt16(2 * i, true) / 32768;
      return new FakeBuffer([x], 44100);
    }
    throw new Error("EncodingError: can't decode");
  } }
function stereoWav(a, b, sr) { const n = a.length, u = new Uint8Array(44 + n * 4), v = new DataView(u.buffer); const s = (o, t) => { for (let i = 0; i < 4; i++) u[o + i] = t.charCodeAt(i); };
  s(0, "RIFF"); v.setUint32(4, 36 + n * 4, true); s(8, "WAVE"); s(12, "fmt "); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 2, true); v.setUint32(24, sr, true); v.setUint32(28, sr * 4, true); v.setUint16(32, 4, true); v.setUint16(34, 16, true); s(36, "data"); v.setUint32(40, n * 4, true);
  for (let i = 0; i < n; i++) { v.setInt16(44 + i * 4, Math.max(-32768, Math.min(32767, Math.round(a[i] * 32767))), true); v.setInt16(46 + i * 4, Math.max(-32768, Math.min(32767, Math.round(b[i] * 32767))), true); } return u; }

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

const Whole = require("../whole.js"), Listen = require("../listen.js");
/* ---------- the Cartridges folder: the old three kinds, a recordings cartridge with no brief, and the Inbox ---------- */
const FIX = process.env.SACRISTY_FIXTURES || __dirname + "/fixtures";
const library = new FDir("Cartridges"), sources = mk(library, "Sources");
(function copyIn(from, to) { for (const n of fs.readdirSync(from)) { const f = from + "/" + n;
  if (fs.statSync(f).isDirectory()) { const d = new FDir(n); to.e.set(n, d); copyIn(f, d); } else to.e.set(n, new FFile(n, new Uint8Array(fs.readFileSync(f)))); } })(FIX + "/course", mk(sources, "Daily course"));
put(mk(sources, "Bible readings"), "cartridge.json", fs.readFileSync(FIX + "/readings/cartridge.json", "utf8"));
const oldBefore = Object.fromEntries(Object.entries(walk(sources)).map(([p, f]) => [p, Buffer.from(f.data)]));
const homeC = Whole.blank({ title: "Home life", shelf: "Family" }); mk(sources, "Home life/Recordings");
put(sources, "Home life/cartridge.json", JSON.stringify(homeC, null, 2));
const toWav = (y) => new Uint8Array(Lib.encodeWav(y, SR, 16));
const snowY = reading(6, []), gameL = reading(30, [[9.5, 11], [19.5, 21]]), gameR = gameL.map((x, i) => 0.7 * x + rnd() * 0.003);
const inbox = {
  "2026-12-10 First snow.wav": toWav(snowY),
  "Game night.wav": stereoWav(gameL, gameR, SR),
  "Mystery.wav": toWav(reading(4, [])),
};
const inboxCopy = {}; for (const [p, d] of Object.entries(inbox)) { put(library, "Inbox/" + p, d); inboxCopy[p] = Buffer.from(d); }
put(library, "Inbox/2026-12-10 First snow.txt", "[0:00:01] It snowed this morning and we made a snowman.\n");
put(library, "Inbox/Game night.txt", 'Words of "Game night.wav", written down by Sacristan on 2026-12-15.\nNames may be spelled wrong. Correct anything here by hand; Sacristan never writes over this file.\n\n' +
  "[0:00:02] The marines step onto the derelict.\n[0:00:06] Roll for fear.\n[0:00:12] At dinner Dad told the story of the flood.\n[0:00:16] The water came up to the porch.\n[0:00:22] Okay, who left the tape running.\n[0:00:26] Testing, testing.\n");
let clip = "";
const dom = new JSDOM(html, { runScripts: "dangerously", pretendToBeVisual: true, url: "https://studio.local/", beforeParse(w) {
  w.showDirectoryPicker = async () => library; w.indexedDB = fakeIDB({});
  w.AudioContext = FakeCtx; w.OfflineAudioContext = FakeCtx; w.Blob = Blob; w.Response = Response; w.TextEncoder = TextEncoder; w.TextDecoder = TextDecoder;
  w.navigator.mediaDevices = { getUserMedia: async () => { throw new Error("no mic needed here"); }, enumerateDevices: async () => [] };
  Object.defineProperty(w.navigator, "clipboard", { value: { writeText: async (t) => { clip = t; } } });
  w.scrollTo = () => {}; w.URL.createObjectURL = () => "blob:x"; w.URL.revokeObjectURL = () => {};
} });
const w = dom.window, doc = w.document, $ = (id) => doc.getElementById(id);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(f, what, ms = 60000) { const t0 = Date.now(); while (!f()) { if (Date.now() - t0 > ms) throw new Error("timeout: " + what); await sleep(20); } }
const S = (expr) => w.eval(expr);
const json = (d, p) => JSON.parse(new TextDecoder().decode(walk(d)[p].data));
const rows = () => [...doc.querySelectorAll("#ibList .ib-row")];
const rowOf = (name) => rows().find((r) => r.querySelector(".ib-name").textContent === name);
const btn = (el, text) => [...el.querySelectorAll("button, a")].find((b) => b.textContent === text);
const answer = (t) => { $("ibsAnswer").value = t; $("ibsAnswer").dispatchEvent(new w.Event("input")); return sleep(400); };

(async () => {
  await sleep(50);
  $("inboxBtn").click();
  await until(() => S("state.screen") === "inbox" && /waiting/.test($("ibSub").textContent) && !$("ibSort").classList.contains("hidden"), "Inbox open, with Sort");
  ok(/Copy the prompt/.test($("ibsCopy").textContent) && $("ibsFile").classList.contains("hidden"), "the Sort card: Copy the prompt, and nothing to file yet");
  ok(/One recording has no words yet/.test($("ibsLine").textContent), "it says one recording has no words yet: " + $("ibsLine").textContent);
  $("ibsCopy").click();
  await until(() => clip, "copied");
  ok(/CARTRIDGE Home life[\s\S]*Brief: none yet/.test(clip) && /Made another way, and not open to new recordings: .*(Daily course|Bible)/.test(clip.replace(/\n/g, " ")) || /Made another way/.test(clip), "the prompt lists Home life (no brief yet) and the old kinds as closed");
  ok(/RECORDING Game night\.wav[\s\S]*\[0:00:12\] At dinner Dad told the story/.test(clip) && !/Words of "Game night/.test(clip), "each recording's words, without the header line");

  // a broken answer: nothing moves, and each row says why
  await answer("FILE Game night.wav\nTO Nowhere › 2026\nTITLE Lost\n");
  const gp = rowOf("Game night.wav").querySelector(".ib-prop");
  ok(gp && gp.classList.contains("bad") && /isn't one of your cartridges/.test(gp.textContent) && $("ibsFile").classList.contains("hidden"), "a place that doesn't exist is refused on its row, and there's nothing to file");

  await answer(`CARTRIDGE Home life
BRIEF The kids | To hear home again | An open shelf, by year

CARTRIDGE Game nights
SHELF Stories
BRIEF The kids and their friends | To hear their games again | An open shelf, by campaign

FILE 2026-12-10 First snow.wav
TO Home life › 2026
TITLE First snow
WHY Same family, same shelf.

FILE Game night.wav
DATE 2026-11-02
PART 0:00:00 0:00:10 | Game nights › Bug Hunt | Session 4: The derelict
PART 0:00:10 0:00:20 | Home life › 2026 | The story of the flood
PART 0:00:20 end | leave out
WHY A game, then dinner, then the tape left running.

FILE Mystery.wav
KEEP No words to go on.`);
  ok(/1 to file/.test($("ibsCheck").textContent) && /1 to split/.test($("ibsCheck").textContent) && /1 kept/.test($("ibsCheck").textContent), "the check sums it up: " + $("ibsCheck").textContent.split("\n")[0]);
  ok(/New cartridge: Game nights, on the Stories shelf/.test($("ibsCheck").textContent) && /Home life gets the brief it didn't have/.test($("ibsCheck").textContent), "it names the new cartridge and the brief it adds");
  ok($("ibsFile").textContent === "File it" && !$("ibsFile").classList.contains("hidden"), "one button to file: " + $("ibsFile").textContent);
  const sp = rowOf("2026-12-10 First snow.wav").querySelector(".ib-prop");
  ok(sp && /➜ Home life › 2026/.test(sp.textContent) && /as “First snow”, December 10, 2026/.test(sp.textContent), "its row shows where it goes and as what: " + (sp && sp.textContent.slice(0, 80)));
  ok(/Stays in the Inbox/.test(rowOf("Mystery.wav").querySelector(".ib-prop").textContent), "KEEP: it stays");

  $("ibsFile").click();
  await until(() => !$("ibRes").classList.contains("hidden") && /Filed/.test($("ibRes").textContent), "filed");
  ok(/Filed “First snow” in Home life\. The original is in Inbox › Filed\. A cartridge got its brief\./.test($("ibRes").textContent), "says what it did: " + $("ibRes").textContent);
  let all = walk(library);
  const hc = json(sources, "Home life/cartridge.json");
  ok(hc.brief.for === "The kids" && hc.brief.way === "An open shelf, by year", "Home life got the brief it had none of");
  ok(hc.recordings.length === 1 && hc.recordings[0].title === "First snow" && all["Sources/Home life/Recordings/2026/2026-12-10 First snow.wav"] && all["Sources/Home life/Recordings/2026/2026-12-10 First snow.txt"], "filed with its words beside it");
  ok(all["Inbox/Filed/2026-12-10 First snow.wav"] && !all["Inbox/2026-12-10 First snow.wav"], "the original went to Inbox › Filed");
  ok(!all["Sources/Game nights/cartridge.json"], "the new cartridge waits until something goes in it");

  // the split: first the pauses
  await until(() => rowOf("Game night.wav") && rowOf("Game night.wav").querySelector(".ib-prop"), "the split card is back");
  let g = rowOf("Game night.wav").querySelector(".ib-prop");
  ok(/0:00:00 to 0:00:10: ➜ Game nights › Bug Hunt  \(new cartridge\), as “Session 4: The derelict”/.test(g.textContent) && /left out, to Inbox › Left out/.test(g.textContent), "the split card lists each part: " + g.textContent.slice(0, 140));
  btn(g, "Find the pauses").click();
  await until(() => { const p = rowOf("Game night.wav").querySelector(".ib-prop"); return p && btn(p, "Split it and file the parts"); }, "pauses found");
  g = rowOf("Game night.wav").querySelector(".ib-prop");
  const cuts = S("JSON.stringify(SO.cuts[\"Game night.wav\"])"), C = JSON.parse(cuts);
  ok(C.length === 2 && C[0].found && C[0].at > 9.6 && C[0].at < 10.9 && C[1].at > 19.6 && C[1].at < 20.9, `each cut is in the pause: ${C.map((c) => c.at.toFixed(2)).join(", ")}`);
  ok([...g.querySelectorAll(".ib-cut")].length === 2 && /in a pause of 1\.\d s/.test(g.textContent) && btn(g, "▶ Hear it"), "each cut can be heard, and says its pause");
  const mv = g.querySelectorAll(".ib-move")[1]; mv.value = "0:00:03"; mv.dispatchEvent(new w.Event("change")); await sleep(50);
  ok(JSON.parse(S("JSON.stringify(SO.cuts[\"Game night.wav\"])"))[1].at === C[1].at, "a cut moved before the one ahead of it is refused");
  g = rowOf("Game night.wav").querySelector(".ib-prop");
  btn(g, "Split it and file the parts").click();
  await until(() => !$("ibRes").classList.contains("hidden") && /Split|stopped/.test($("ibRes").textContent), "split");
  ok(/Split “Game night\.wav” into 3 lossless pieces, checked against the original sample for sample\. Filed “Session 4: The derelict” in Game nights, “The story of the flood” in Home life\./.test($("ibRes").textContent) && /Inbox › Left out/.test($("ibRes").textContent), "says what it did: " + $("ibRes").textContent);
  all = walk(library);
  const gc = json(sources, "Game nights/cartridge.json"), hc2 = json(sources, "Home life/cartridge.json");
  ok(gc.shelf === "Stories" && gc.brief.why === "To hear their games again" && gc.collection.sections[0].title === "Bug Hunt", "Game nights was made, on its shelf, with its brief and section");
  const r1 = gc.recordings[0], r2 = hc2.recordings.find((r) => r.title === "The story of the flood");
  ok(r1 && /\.flac$/.test(r1.file) && r1.from === "Inbox/Game night.wav" && r1.cut.from === 0 && Math.abs(r1.cut.to - C[0].at) < 0.01 && r1.date === "2026-11-02", "each piece remembers where it was cut from: " + JSON.stringify(r1 && r1.cut));
  ok(r2 && r2.cut.from === r1.cut.to, "the next piece starts where the first ends");
  const lo = Object.keys(all).filter((p) => p.startsWith("Inbox/Left out/"));
  ok(lo.some((p) => /Game night \(left out, 0\.00\.\d\d to end\)\.flac$/.test(p)) && lo.some((p) => /\.txt$/.test(p)), "the left-out stretch is in Inbox › Left out, with its words: " + lo.join(", "));
  ok(all["Inbox/Filed/Game night.wav"] && Buffer.compare(Buffer.from(all["Inbox/Filed/Game night.wav"].data), inboxCopy["Game night.wav"]) === 0 && all["Inbox/Filed/Game night.txt"] && !all["Inbox/Game night.wav"] && !all["Inbox/Game night.txt"], "the original and its words went to Inbox › Filed, whole");
  // the pieces, laid end to end, are the original: every sample, both channels
  const pf = [all["Sources/Game nights/" + r1.file], all["Sources/Home life/" + r2.file], all[lo.find((p) => /\.flac$/.test(p))]].map((f) => Lib.decodeFlac(f.data));
  ok(pf.every((d) => d.channels.length === 2 && d.sr === SR), "stereo pieces, at the rate it was made at");
  let worst = 0, n = 0; const orig = wavChans(new Uint8Array(inboxCopy["Game night.wav"]));
  for (const d of pf) { for (let c = 0; c < 2; c++) for (let i = 0; i < d.channels[c].length; i++) worst = Math.max(worst, Math.abs(d.channels[c][i] - orig.ch[c][n + i])); n += d.channels[0].length; }
  ok(n === orig.ch[0].length && worst < 2.5 / 8388608, `laid end to end, they're the original sample for sample (${n} samples, worst ${(worst * 8388608).toFixed(2)} of a 24-bit step)`);
  const w1 = new TextDecoder().decode(all["Sources/Game nights/" + r1.file.replace(/\.flac$/, ".txt")].data), w2 = new TextDecoder().decode(all["Sources/Home life/" + r2.file.replace(/\.flac$/, ".txt")].data);
  const L1 = Listen.read(w1), L2 = Listen.read(w2);
  ok(L1.length === 2 && /derelict/.test(L1[0].text) && L2.length === 2 && /flood/.test(L2[0].text) && L2[0].t < 3, "each piece has its own words, timed from its own start, headers skipped");
  ok(rowOf("Mystery.wav") && !rowOf("Game night.wav"), "only the kept one is left in the Inbox");
  for (const p of ["Home life", "Game nights"]) { const ch = Whole.check(json(sources, p + "/cartridge.json")); ok(!ch.errors.length, `${p} checks clean: ${ch.errors.join("; ")}`); }

  // one that holds several things, asked about again with all its words
  clip = "";
  await answer("FILE Mystery.wav\nMIXED a talk, then music\n");
  let m = rowOf("Mystery.wav").querySelector(".ib-prop");
  ok(m && /Holds several things: a talk, then music/.test(m.textContent) && btn(m, "Copy its whole words"), "MIXED: its row offers to ask again with all its words");
  btn(m, "Copy its whole words").click(); await until(() => clip, "copied 2");
  ok(/FILE Mystery\.wav/.test(clip) && /a talk, then music/.test(clip) && /All its words/.test(clip), "the second prompt is about that one recording");
  const ta = rowOf("Mystery.wav").querySelector("textarea.ib-mix"); ta.value = "FILE Mystery.wav\nPART 0:00:00 0:00:02 | Home life › 2026 | A talk\nPART 0:00:02 end | leave out\n"; ta.dispatchEvent(new w.Event("input")); await sleep(400);
  m = rowOf("Mystery.wav").querySelector(".ib-prop");
  ok(/Holds several things \(a talk, then music\), so it's split/.test(m.textContent) && btn(m, "Find the pauses"), "its own answer turns it into a split, ready for its pauses");
  $("ibsClear").click(); await sleep(50);
  ok(!rowOf("Mystery.wav").querySelector(".ib-prop") && !$("ibsAnswer").value, "Start over clears the answer");

  // the new cartridge finishes and packs, its FLAC pieces as any recording
  S(`show("home")`);
  const gameCard = () => [...$("cartPick").querySelectorAll(".hm-card")].find((c) => c.querySelector("b").textContent === "Game nights");
  $("startBtn").click(); await until(() => !$("cartPick").classList.contains("hidden") && gameCard(), "choice");
  gameCard().querySelector("button").click();
  await until(() => S("state.screen") === "director" && $("dvState").querySelector("button.primary"), "its page");
  ok($("dvState").querySelector("button.primary").textContent === "Finish and pack", "its page puts Finish and pack on top: " + $("dvState").textContent);
  $("dvState").querySelector("button.primary").click();
  await until(() => !S("WH.running") && !$("whRes").classList.contains("hidden"), "finish and pack");
  all = walk(library);
  ok(all["Game nights.verger.zip"] && /Game nights is ready/.test($("whRes").textContent), "Game nights packs: " + $("whRes").textContent.slice(0, 90));
  const z = unzip(all["Game nights.verger.zip"].data), man = JSON.parse(new TextDecoder().decode(z["verger.json"].data));
  ok(!VC.check(man, new Set(Object.keys(z))).errors.length, "Verger's own check takes it");

  const after = walk(sources);
  ok(Object.entries(oldBefore).every(([p, d]) => after[p] && Buffer.compare(Buffer.from(after[p].data), d) === 0), "the Bible's and the course's files are untouched");

  console.log(results.join("\n"));
  console.log(results.filter((r) => r.startsWith("FAIL")).length ? "SOME FAILED" : "ALL PASS");
  process.exit();
})().catch((e) => { console.log(results.join("\n")); console.log("CRASH", e && e.stack || e); console.log("screen:", S("state.screen"), "| ibRes:", $("ibRes").textContent, "| check:", $("ibsCheck").textContent); process.exit(1); });
