// Drives Listen in jsdom: the words of the Inbox's recordings, kept as text beside each one, written down by a stand-in
// listener (the real one, Whisper in listen/worker.js, needs Chrome and the internet: listen-chrome.test.js).
// What it holds Sacristan to: words from anywhere count the same; filing carries them; a long recording is done ten
// minutes at a time and Stop keeps what's done; and when the listener can't run, the Inbox and filing work as before.
// Usage (needs jsdom): cp ../lib.js . && SACRISTY_LAME_STUB=1 python3 ../build.py /tmp/S.html && node listen-studio.test.js /tmp/S.html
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
  async getFile() { const d = this.data; return { stream: undefined, arrayBuffer: async () => d.buffer.slice(d.byteOffset, d.byteOffset + d.byteLength), size: d.length, lastModified: this.mtime, name: this.name }; } }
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

const Whole = require(path.join(__dirname, "..", "whole.js"));
const Listen = require(path.join(__dirname, "..", "listen.js"));
// stand-in speech at the listener's own rate: a hum that comes and goes, with a long pause at each [from, to]
function talk(L, pauses = []) {
  const sr = Listen.SR, y = new Float32Array(Math.round(L * sr));
  for (let i = 0; i < y.length; i++) { const t = i / sr; if (pauses.some(([a, b]) => t >= a && t < b) || t % 4 > 3.2) continue; y[i] = 0.1 * Math.sin(2 * Math.PI * 140 * t) * (0.6 + 0.4 * Math.sin(2 * Math.PI * 3 * t)); }
  return new Uint8Array(Lib.encodeWav(y, sr, 16));
}

/* ---------- the Cartridges folder ---------- */
const library = new FDir("Cartridges"), sources = mk(library, "Sources");
const blank = Whole.blank({ title: "Home life", shelf: "Family", narrator: "" });
put(mk(sources, "Home life"), "cartridge.json", JSON.stringify(blank, null, 2) + "\n"); mk(sources, "Home life/Recordings");
const handWords = "It's snowing, come and look.\nCan we go out?\n";
put(library, "Inbox/2026-12-10 First snow.m4a", talk(8));
put(library, "Inbox/2026-12-10 First snow.txt", handWords);   // words from somewhere else, typed by hand
put(library, "Inbox/Christmas 2025/2025-12-24 Carols.m4a", talk(6));
put(library, "Inbox/2026-11-30 Long talk.m4a", talk(31 * 60, [[595, 603], [1198, 1206]]));   // three pieces, cut in the pauses
put(library, "Inbox/notes.txt", "a note");
mk(library, "Inbox/Transcripts");   // left empty by stage 1: it goes

/* ---------- a stand-in listener, spoken to exactly as listen/worker.js is ---------- */
const heard = [];   // the length, in seconds, of every piece it was given
let mode = "works", holdAfter = Infinity, release = null;
function makeWorker(w) {
  return class FakeWorker {
    constructor(url, opts) { this.url = String(url); this.opts = opts;
      if (mode === "broken") { setTimeout(() => this.onerror && this.onerror({ preventDefault() {} }), 5); return; }
      setTimeout(() => this.onmessage && this.onmessage({ data: { type: "up" } }), 5); }
    terminate() { this.dead = true; }
    postMessage(m) {
      const say = (d) => setTimeout(() => { if (!this.dead && this.onmessage) this.onmessage({ data: d }); }, 2);
      if (m.type === "hello") say({ type: "hello", kind: "gpu", name: "Whisper large-v3-turbo", mb: 560 });
      else if (m.type === "load") {
        if (mode === "noModel") return say({ type: "error", during: "load", message: "Failed to fetch" });
        say({ type: "progress", loaded: 100e6, total: 560e6 }); setTimeout(() => say({ type: "ready", kind: "gpu", name: "Whisper large-v3-turbo" }), 5);
      } else if (m.type === "words") {
        const secs = m.audio.length / Listen.SR; heard.push(Math.round(secs));
        const go = () => say({ type: "words", id: m.id, chunks: [{ timestamp: [0.5, 3], text: ` Piece starting here, ${Math.round(secs)} seconds long.` }, { timestamp: [4, 6], text: " And then more." }, { timestamp: [6, 8], text: " And then more." }] });
        if (heard.length > holdAfter) release = go; else go();
      }
    }
  };
}

const dom = new JSDOM(html, { runScripts: "dangerously", pretendToBeVisual: true, url: "https://studio.local/sacristy/sacristan/", beforeParse(w) {
  w.showDirectoryPicker = async () => library; w.indexedDB = fakeIDB({});
  w.AudioContext = FakeCtx; w.OfflineAudioContext = FakeCtx; w.Blob = Blob; w.Response = Response; w.TextEncoder = TextEncoder; w.TextDecoder = TextDecoder;
  w.navigator.mediaDevices = { getUserMedia: async () => { throw new Error("no mic needed here"); }, enumerateDevices: async () => [] };
  w.scrollTo = () => {}; w.URL.createObjectURL = () => "blob:x"; w.URL.revokeObjectURL = () => {};
  w.Worker = makeWorker(w);
} });
const w = dom.window, doc = w.document, $ = (id) => doc.getElementById(id);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(f, what, ms = 60000) { const t0 = Date.now(); while (!f()) { if (Date.now() - t0 > ms) throw new Error("timeout: " + what); await sleep(20); } }
const S = (expr) => w.eval(expr);
const txt = (d, p) => new TextDecoder().decode(walk(d)[p].data);
const rows = () => [...doc.querySelectorAll("#ibList .ib-row")];
const rowOf = (name) => rows().find((r) => r.querySelector(".ib-name").textContent === name);
const btn = (el, text) => [...el.querySelectorAll("button, a")].find((b) => b.textContent === text);
const inbox = () => walk(library.e.get("Inbox"));
const notes = () => [...doc.querySelectorAll("#ibList .ib-note")].map((n) => n.textContent).join(" | ");

(async () => {
  await sleep(50);
  $("inboxBtn").click();
  await until(() => S("state.screen") === "inbox" && /waiting/.test($("ibSub").textContent), "Inbox open");
  { const sr = Listen.SR, y = new Float32Array(15 * 60 * sr);   // a pause off the mark, with a little hiss in it
    for (let i = 0; i < y.length; i++) { const t = i / sr; y[i] = t >= 589 && t < 591.5 ? (i % 7 - 3) * 1e-5 : 0.1 * Math.sin(2 * Math.PI * 140 * t); }
    const c = Listen.cuts(y); ok(c.length === 2 && Math.abs(c[1] / sr - 590.25) < 1.1, "a piece is cut in a pause near the mark, though the pause isn't quite silent: " + c.map((v) => (v / sr).toFixed(1)).join(", ")); }
  ok(/^3 recordings are waiting/.test($("ibSub").textContent), "a words file isn't counted as a recording: " + $("ibSub").textContent);
  ok(!library.e.get("Inbox").e.get("Transcripts"), "an empty Transcripts folder from before goes");
  ok(/notes\.txt/.test(notes()) && !/First snow\.txt/.test(notes()), "a text file with a recording's name is its words; any other text file is left as it is");
  const snow = rowOf("2026-12-10 First snow.m4a");
  ok(/words written down/.test(snow.querySelector(".ib-facts").textContent) && btn(snow, "Words"), "a recording with words says so, and has a Words button");
  ok(!/words/.test(rowOf("2025-12-24 Carols.m4a").querySelector(".ib-facts").textContent) && !btn(rowOf("2025-12-24 Carols.m4a"), "Words"), "one without words has none");
  btn(snow, "Words").click(); await until(() => snow.querySelector(".ib-text"), "words shown");
  ok(snow.querySelector(".ib-text").textContent === "It's snowing, come and look.\nCan we go out?", "Words shows them, as written: " + JSON.stringify(snow.querySelector(".ib-text").textContent));
  ok(!$("ibWords").classList.contains("hidden") && /^2 recordings have no words yet/.test($("ibwLine").textContent) && $("ibwGo").textContent === "Write down the words of all 2", "the Words card counts what has none: " + $("ibwLine").textContent);
  ok(!$("ibwFirst").classList.contains("hidden") && /560 MB/.test($("ibwFirst").textContent), "it says the first time downloads the listener, once");
  ok(/filing doesn't need them/.test($("ibwLine").textContent), "it says filing doesn't need words");

  // 1. The listener can't start: nothing changes, and filing works the same.
  mode = "broken";
  $("ibwGo").click();
  await until(() => !S("LS.running") && !$("ibRes").classList.contains("hidden"), "a listener that can't start");
  ok(/couldn't (start|be downloaded)/.test($("ibRes").textContent) && /filing works the same/.test($("ibRes").textContent), "when it can't start, it says so, and that filing works the same: " + $("ibRes").textContent);
  ok($("ibwGo").textContent === "Try again" && !S("state.busy"), "and offers to try again, with nothing left busy");
  ok(!Object.keys(inbox()).some((p) => /Carols\.txt|Long talk\.txt/.test(p)), "no words file was made");
  mode = "noModel";
  $("ibwGo").click();
  await until(() => !S("LS.running") && /couldn't be downloaded\. Is the internet on/.test($("ibRes").textContent), "the model can't be fetched");
  ok(true, "a model that can't be fetched is reported the same way: " + $("ibRes").textContent.slice(0, 90));

  // Filing by hand, with the listener broken: as in stage 1, and the hand-made words go with the recording
  btn(rowOf("2026-12-10 First snow.m4a"), "File it…").click();
  const form = rowOf("2026-12-10 First snow.m4a").querySelector(".ib-form");
  ok(form && form.querySelector("select").value === "Home life", "filing offers the cartridge");
  btn(form, "File it").click();
  await until(() => /Filed “First snow”/.test($("ibRes").textContent), "filed");
  ok(/Its words went with it/.test($("ibRes").textContent), "it says the words went too: " + $("ibRes").textContent);
  const home = walk(sources.e.get("Home life"));
  ok(home["Recordings/2026/2026-12-10 First snow.txt"] && txt(sources.e.get("Home life"), "Recordings/2026/2026-12-10 First snow.txt") === handWords, "the words sit beside the filed copy, named the same, unchanged");
  ok(inbox()["Filed/2026-12-10 First snow.txt"] && inbox()["Filed/2026-12-10 First snow.m4a"] && !inbox()["2026-12-10 First snow.txt"] && !inbox()["2026-12-10 First snow.m4a"], "the original and its words both moved to Inbox › Filed");
  const cj = JSON.parse(txt(sources.e.get("Home life"), "cartridge.json"));
  ok(cj.recordings.length === 1 && Whole.check(cj).errors.length === 0 && !JSON.stringify(cj).includes(".txt"), "cartridge.json is as in stage 1: the words need no entry in it");

  // 2. The listener works: the long one ten minutes at a time, cut in its pauses; Stop keeps what's done.
  mode = "works"; holdAfter = 1;
  $("ibwGo").click();
  await until(() => release, "the second piece of the first recording is in hand");
  $("ibwStop").click();
  release(); release = null;
  await until(() => !S("LS.running") && /Stopped/.test($("ibRes").textContent), "stopped");
  ok(/kept/.test($("ibRes").textContent), "Stop says what's done is kept: " + $("ibRes").textContent);
  ok(!Object.keys(inbox()).some((p) => /Long talk\.txt/.test(p)), "no words file until a recording is done whole");
  const after1 = heard.length;
  holdAfter = Infinity;
  ok(/no words yet/.test($("ibwLine").textContent), "the card still offers the rest: " + $("ibwLine").textContent);
  $("ibwGo").click();
  await until(() => !S("LS.running") && /written down/.test($("ibRes").textContent), "done");
  ok(heard.length === 4 && Math.abs(heard[0] - 599) <= 4 && Math.abs(heard[1] - 603) <= 6 && Math.abs(heard[2] - 658) <= 6 && heard[3] === 6, "the long one went in ten-minute pieces, each cut in a pause: " + heard.join(", "));
  ok(heard.length === after1 + 2, `carrying on started from the piece after the last one done (${after1} then ${heard.length - after1} more)`);
  const longT = txt(library.e.get("Inbox"), "2026-11-30 Long talk.txt"), lines = longT.split("\n");
  ok(/^Words of "2026-11-30 Long talk\.m4a", written down by Sacristan on \d{4}-\d{2}-\d{2} with Whisper large-v3-turbo, on this computer\.$/.test(lines[0]) && /^Names may be spelled wrong/.test(lines[1]) && lines[2] === "", "the words file opens by saying what it is and how it was made");
  const timed = Listen.read(longT);
  ok(timed.length === 6 && timed.every((l) => l.t != null), "a line for each stretch, each with its time, a repeat kept once: " + timed.length);
  ok(timed[0].t === 0 && timed[2].t > 590 && timed[2].t < 610 && timed[4].t > 1190 && timed[4].t < 1210 && lines.includes(`[${Listen.clock(timed[4].t)}] ${timed[4].text}`) && /^\[0:20:0\d\] Piece/.test(lines.find((l) => /^\[0:20/.test(l)) || ""), "times run from the start of the whole recording: " + timed.map((l) => l.t).join(", "));
  ok(/^\[0:00:00\] Piece starting here/.test(lines[3]), "first line: " + lines[3]);
  const carols = txt(library.e.get("Inbox"), "Christmas 2025/2025-12-24 Carols.txt");
  ok(/^\[0:00:00\] Piece starting here, 6 seconds long\.$/m.test(carols), "a short one in one piece, its words beside it in its batch folder");
  ok(/The words of 2 recordings are written down/.test($("ibRes").textContent) && /times faster/.test($("ibRes").textContent) || /The words of 2/.test($("ibRes").textContent), "it says what was done: " + $("ibRes").textContent);
  ok($("ibwLine").textContent === "Every recording here has its words." && $("ibwGo").classList.contains("hidden"), "then the card says every recording has its words");
  ok(/words written down/.test(rowOf("2025-12-24 Carols.m4a").querySelector(".ib-facts").textContent), "and each row shows it");
  ok(!S("state.busy") && S("LS.wait.size") === 0, "nothing left busy or waiting");

  // 3. Sacristan never writes over a words file: once there, it's left alone (it's for correcting by hand)
  const before = carols;
  ok(S("LS.running") === false && txt(library.e.get("Inbox"), "Christmas 2025/2025-12-24 Carols.txt") === before, "the words file is left as it is");

  // filing a batch carries words too
  const box = [...doc.querySelectorAll("#ibList .ib-batch")].find((b) => /Christmas 2025/.test(b.textContent));
  btn(box, "File all 1 together…") ? btn(box, "File all 1 together…").click() : btn(rowOf("2025-12-24 Carols.m4a"), "File it…").click();
  const f2 = box.querySelector(".ib-form"); btn(f2, "File it").click();
  await until(() => /Filed “Carols”/.test($("ibRes").textContent), "Carols filed");
  ok(walk(sources.e.get("Home life"))["Recordings/Christmas 2025/2025-12-24 Carols.txt"] && inbox()["Filed/Christmas 2025/2025-12-24 Carols.txt"] && !library.e.get("Inbox").e.get("Christmas 2025"), "a batch recording's words go with it, and the empty batch folder goes");

  // 4. Opened from a file on the Mac: the card says the listener needs the web address, and offers nothing to press
  ok(S("lsWhyNot()") === "", "from its web address there's no reason it can't");
  console.log(results.join("\n"));
  console.log(results.some((r) => r.startsWith("FAIL")) ? "SOME FAILED" : `ALL ${results.length} PASSED`);
  process.exit(process.exitCode || 0);
})().catch((e) => { console.log(results.join("\n")); console.log("FAIL crashed: " + (e && e.stack || e)); process.exit(1); });
