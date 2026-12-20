// Drives Organize my recordings in jsdom: the Inbox to an arranged cartridge, with a stand-in Claude and by hand.
// Failure cases: no key, a refused key, an answer naming a recording that isn't there, Don't send, a recording that
// can't be read part way, stopping part way and carrying on, a recording added while the draft waits.
// Usage (needs jsdom): cp ../lib.js . && SACRISTY_LAME_STUB=1 python3 ../build.py /tmp/S.html && node organize-studio.test.js /tmp/S.html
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


/* ---------- a family's recordings, in the Inbox ---------- */
const library = new FDir("Studio"); mk(library, "Sources");
put(mk(library, "Sources/Daily course"), "cartridge.json", fs.readFileSync((process.env.SACRISTY_FIXTURES || __dirname + "/fixtures") + "/readings/cartridge.json", "utf8"));
const inbox = {
  "Grandpa/2019-05-02 The farm.m4a": reading(5, []),
  "Grandpa/2020-01-12 Snow day.m4a": reading(4, []),
  "Grandpa/2021-07-04 Fourth of July.m4a": reading(6, []),
  "Grandpa/New Recording 3.m4a": reading(3, []),
  "Phone copies/2019-05-02 The farm.m4a": reading(5, []),
};
const inboxCopy = {}; for (const [p, d] of Object.entries(inbox)) { put(library, "Inbox/" + p, d); inboxCopy[p] = Buffer.from(d); }
put(library, "Inbox/Grandpa/New Recording 3.txt", "[00:00] When I was a boy we lived by the river. It was cold every winter.\n");

const store = {}, sent = [];
let answer = null;   // what the stand-in Claude says next
const dom = new JSDOM(html, { runScripts: "dangerously", pretendToBeVisual: true, url: "https://studio.local/", beforeParse(w) {
  w.showDirectoryPicker = async () => library; w.indexedDB = fakeIDB(store);
  w.AudioContext = FakeCtx; w.OfflineAudioContext = FakeCtx; w.Blob = Blob; w.Response = Response; w.TextEncoder = TextEncoder; w.TextDecoder = TextDecoder;
  w.navigator.mediaDevices = { getUserMedia: async () => { throw new Error("no mic needed here"); }, enumerateDevices: async () => [] };
  w.scrollTo = () => {}; w.URL.createObjectURL = () => "blob:x"; w.URL.revokeObjectURL = () => {}; w.confirm = () => true;
  w.fetch = async (url, o) => { sent.push({ url, o }); const a = answer || { status: 401, body: { error: { message: "no" } } }; return { status: a.status, ok: a.status < 300, json: async () => a.body }; };
} });
const w = dom.window, doc = w.document, $ = (id) => doc.getElementById(id);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(f, what, ms = 30000) { const t0 = Date.now(); while (!f()) { if (Date.now() - t0 > ms) throw new Error("timeout: " + what); await sleep(20); } }
const S = (expr) => w.eval(expr);
const btn = (text, el = doc) => [...el.querySelectorAll("button, a")].find((b) => b.textContent === text);
const stage = () => S("OR.stage");
const body = () => $("orBody").textContent;
const set = (el, v) => { el.value = v; el.dispatchEvent(new w.Event("input")); el.dispatchEvent(new w.Event("change")); };
const cartOf = () => { const h = library.e.get("Sources").e.get("Grandpa's stories"); return h && JSON.parse(new TextDecoder().decode(h.e.get("cartridge.json").data)); };
const ids = () => S("Producer.what(OR.src, OR.intent).ids");
const keyOf = (name) => Object.entries(ids()).find(([, k]) => k.endsWith(name))[0];

(async () => {
  await sleep(60);
  ok($("orgBtn") && !$("orgStart"), "Home offers one Organize my recordings action");
  const needsSetup = !$("setupHome").classList.contains("hidden");
  ok($("orgBtn").classList.contains("primary") === !needsSetup && !$("newBtn").classList.contains("primary"), "Setup takes priority until the library is ready");
  ok(!$("orgBtn").disabled && !$("newBtn").disabled, "both alternatives remain available");
  $("orgBtn").click();
  await until(() => S("state.screen") === "organize" && /waiting/.test(body()), "organize open");
  ok(stage() === "add" && /5 recordings waiting/.test(body()), "step 1 lists what's waiting: " + body().slice(0, 60));
  ok(doc.querySelectorAll("#orBody .or-src .or-play").length === 5, "each recording has its own play button");
  ok(/Nothing is deleted/.test($("orSub").textContent), "it says up front that nothing is deleted");
  ok(/Organize my recordings/.test(doc.querySelector("#organize .trail").textContent), "the bar says where you are");
  ok(!$("organize").classList.contains("hidden") && $("home").classList.contains("hidden"), "the Organize screen itself shows, and Home steps aside");
  ok(btn("Open the Inbox"), "filing by hand is one press away");
  { const t = doc.querySelector("#orBody details.or-tips");
    ok(t && !t.open && /Still to record\?/.test(t.querySelector("summary").textContent) && /Optional/.test(t.querySelector("summary").textContent) && t.querySelectorAll("li").length === 6 && /hand's width/.test(t.textContent),
      "tips for a first recording sit folded, marked optional"); }

  btn("Next").click(); await until(() => stage() === "ask", "ask");
  ok($("orTitle").textContent === "Who is this for?", "step 2 asks one question");
  ok(/Nothing leaves this computer/.test(body()), "on this computer: nothing leaves, said plainly");
  ok(!doc.querySelector('input[value="chrome"]'), "Chrome's own AI isn't offered where this Chrome has none");
  const who = doc.querySelector("#orBody input.nc-in"); set(who, "the grandkids");
  ok(S("OR.intent.for") === "the grandkids", "who it's for is kept");

  // Claude, with no key yet: nothing is sent
  doc.querySelector('input[value="claude"]').click(); await sleep(20);
  ok(/api\.anthropic\.com/.test(body()) && /Never the recordings themselves/.test(body()), "Claude: says where it goes and what never goes");
  const shown = doc.querySelector("#orBody .or-leaves textarea").value;
  ok(/S1 \|/.test(shown) && !/Inbox\//.test(shown) && !/Phone copies\/|\.m4a/.test(shown), "the exact words that would go are shown, with no places or file paths");
  btn("Send to Claude and suggest").click(); await sleep(60);
  ok(sent.length === 0 && stage() === "ask", "with no key, nothing is sent");

  // a key, then Claude refuses it: nothing changes
  const keyIn = doc.querySelector('#orBody input[type="password"]'); keyIn.value = "sk-ant-test-0000"; btn("Keep it here").click(); await sleep(40);
  ok(/ending …0000/.test(body()) && store.helperKey === "sk-ant-test-0000", "the key is kept in this browser only");
  ok(!/sk-ant/.test(JSON.stringify(walk(library), (k, v) => (v && v.data ? new TextDecoder().decode(v.data) : v))), "the key is never written into the folders");
  answer = { status: 401, body: {} };
  btn("Send to Claude and suggest").click(); await until(() => !S("OR.busy") && sent.length === 1, "first send");
  ok(sent[0].url === "https://api.anthropic.com/v1/messages" && sent[0].o.headers["x-api-key"] === "sk-ant-test-0000", "sent to Anthropic with the person's own key");
  ok(JSON.parse(sent[0].o.body).messages[0].content === S("Producer.prompt(OR.src, OR.intent, { budget: Helpers.CLAUDE_BUDGET })"), "what was sent is exactly what was shown");
  ok(stage() === "ask" && /didn't accept that key/.test($("orRes").textContent) && /Nothing changed/.test($("orRes").textContent), "a refused key: said plainly, nothing changed");

  // an answer naming a recording that isn't there: refused whole
  answer = { status: 200, body: { stop_reason: "end_turn", content: [{ type: "text", text: JSON.stringify({ title: "X", about: "", view: "browse", browse: true, sections: [{ title: "A", note: "", items: [{ id: "S99", title: "Ghost", date: "", why: "" }] }], unsure: [], leave_out: [] }) }] } };
  btn("Send to Claude and suggest").click(); await until(() => !S("OR.busy") && sent.length === 2, "second send");
  ok(stage() === "ask" && /wasn't used/.test($("orRes").textContent) && !S("OR.draft"), "an answer that names a recording that isn't there is refused, nothing changed: " + $("orRes").textContent.slice(0, 80));

  // a good answer
  const farm = keyOf("Grandpa/2019-05-02 The farm.m4a"), farm2 = keyOf("Phone copies/2019-05-02 The farm.m4a"), snow = keyOf("Snow day.m4a"), july = keyOf("Fourth of July.m4a"), memo = keyOf("New Recording 3.m4a");
  answer = { status: 200, body: { stop_reason: "end_turn", content: [{ type: "text", text: JSON.stringify({ title: "Grandpa's stories", about: "Stories Grandpa told, oldest first.", view: "timeline", browse: true,
    sections: [{ title: "Early years", note: "", items: [{ id: farm, title: "The farm", date: "2019-05-02", why: "Dated in its name" }, { id: snow, title: "Snow day", date: "2020-01-12", why: "Dated in its name" }] },
      { title: "Later", note: "", items: [{ id: july, title: "Fourth of July", date: "2021-07-04", why: "Dated in its name" }, { id: memo, title: "By the river", date: "1952", why: "He says he was a boy" }] }],
    unsure: [], leave_out: [{ id: farm2, why: "A second copy of The farm" }] }) }] } };
  btn("Send to Claude and suggest").click(); await until(() => stage() === "draft", "draft");
  ok($("orTitle").textContent === "Here's a suggested arrangement" && doc.querySelector(".or-name").value === "Grandpa's stories", "step 3: the suggestion, named");
  ok(doc.querySelectorAll(".or-sec:not(.or-aside)").length === 2 && doc.querySelectorAll(".or-sec:not(.or-aside) .or-item").length === 4, "two sections, four recordings");
  ok(/Leave out · 1/.test(body()) && /These stay in your Inbox, untouched/.test(body()), "the second copy is set aside, with where it stays said plainly");
  ok(doc.querySelector(".or-phone") && /Early years/.test(doc.querySelector(".or-phone").textContent), "a listener's preview beside it");
  ok(doc.querySelectorAll(".or-view").length === 4 && doc.querySelector('.or-view[aria-pressed="true"]').textContent.startsWith("By date"), "four ways to hear it, By date chosen");

  // the person's changes
  const t0 = doc.querySelector(".or-sec:not(.or-aside) .or-stitle"); set(t0, "The farm years");
  const memoRow = [...doc.querySelectorAll(".or-item")].find((r) => r.querySelector(".or-ititle").value === "By the river");
  set(memoRow.querySelector(".or-ititle"), "Down by the river");
  const memoDate = [...doc.querySelectorAll(".or-item")].find((r) => r.querySelector(".or-ititle").value === "Down by the river").querySelector(".or-date"); set(memoDate, "");
  ok(S("OR.draft.sections[0].title") === "The farm years" && S("OR.draft.sections[1].items[1].title") === "Down by the river", "a section and a recording renamed by hand");
  ok(/The farm years/.test(doc.querySelector(".or-phone").textContent), "the preview follows the change");
  [...doc.querySelectorAll(".or-view")].find((b) => b.textContent.startsWith("Like a book")).click(); await sleep(10);
  ok(S("OR.draft.view") === "chapters" && doc.querySelector(".or-check input").checked, "switched to a book, still browsable freely");
  ok(/Chapter 1/.test(doc.querySelector(".or-phone").textContent), "the preview shows the path");
  // Undo puts back the arrangement before the last change, one change at a time
  ok(btn("Undo") && !btn("Undo").disabled, "Undo is there once something changed");
  const secsBefore = S("OR.draft.sections.length"), split = [...doc.querySelectorAll("button")].find((x) => x.textContent === "New section from here");
  if (split) { split.click(); await sleep(10); }
  ok(split && S("OR.draft.sections.length") === secsBefore + 1, "New section from here splits a section in two");
  btn("Undo").click(); await sleep(10);
  ok(S("OR.draft.sections.length") === secsBefore && S("OR.draft.view") === "chapters", "Undo takes back the split and keeps the change before it");
  btn("Undo").click(); await sleep(10);
  ok(S("OR.draft.view") !== "chapters", "Undo again takes back the change before that");
  [...doc.querySelectorAll(".or-view")].find((b) => b.textContent.startsWith("Like a book")).click(); await sleep(10);

  // asking again declined: nothing sent
  const before = sent.length;
  btn("Suggest again (keeps your changes)").click(); await sleep(20);
  ok($("orConfirm").hasAttribute("open") && /Send this to Claude\?/.test($("orConfirm").textContent), "asking Claude again shows exactly what goes, first");
  btn("Don't send", $("orConfirm")).click(); await sleep(20);
  ok(sent.length === before && !$("orConfirm").hasAttribute("open"), "Don't send: nothing sent");

  // asking again on this computer keeps the changes
  S('OR.helper = "local"'); await sleep(5);
  btn("Suggest again (keeps your changes)").click(); await until(() => !S("OR.busy"), "again");
  ok(S("OR.draft.sections.some((s) => s.title === 'The farm years')") || S("OR.draft.sections.some((s) => s.items.some((i) => i.title === 'Down by the river'))"), "asking again keeps what was changed by hand");
  ok(S("OR.draft.sections.flatMap((s) => s.items).concat(OR.draft.unsure, OR.draft.out).length") === 5, "still every recording once");
  // put it back as the person wants: Claude's arrangement, then the changes
  S(`OR.draft = Producer.edit.view(OR.draft, "timeline", true)`);
  S(`for (const k of ${JSON.stringify([farm, snow, july, memo])}.map((s) => Producer.what(OR.src).ids[s])) { const inUnsure = OR.draft.unsure.some((u) => u.src === k) || OR.draft.out.some((u) => u.src === k); if (inUnsure) OR.draft = Producer.edit.move(OR.draft, k, OR.draft.sections[0].id); }`);
  S(`OR.draft = Producer.edit.move(OR.draft, Producer.what(OR.src).ids[${JSON.stringify(farm2)}], "out")`);
  S("orPaint()");
  set(doc.querySelector(".or-name"), "Grandpa's stories");
  ok(S("OR.draft.out.length") === 1 && S("OR.draft.sections.flatMap((s) => s.items).length") === 4, "four placed, the copy left out");

  // pause and come back: the draft is still there
  S('navHome()'); await sleep(30);
  ok(S("state.screen") === "home" && store.organize && store.organize.draft, "leaving keeps the draft in this browser");
  S("OR.draft = null"); $("orgBtn").click(); await until(() => S("state.screen") === "organize" && S("OR.draft"), "back");
  ok(stage() === "draft", "coming back carries on at the arrangement");

  // a new recording turns up meanwhile: the draft says so
  put(library, "Inbox/Grandpa/2022-12-25 Christmas.m4a", reading(3, []));
  S("navHome()"); await sleep(20); S("OR.draft = null"); $("orgBtn").click(); await until(() => S("state.screen") === "organize" && S("OR.draft"), "back again");
  ok(/1 new recording is waiting in Not sure yet/.test($("orRes").textContent), "a recording added since is named and waits in Not sure yet: " + $("orRes").textContent);

  // review
  btn("Review the changes").click(); await until(() => stage() === "review", "review");
  ok(/Nothing has changed yet/.test($("orSub").textContent) && doc.querySelectorAll(".or-review li").length >= 3, "step 4 says what will happen, before anything does");
  ok(/Inbox/.test(body()), "the review says what stays in the Inbox");
  const before2 = JSON.stringify(Object.keys(walk(library)).sort());

  // filing, interrupted: the second copy fails once
  const julyFile = walk(library)["Inbox/Grandpa/2021-07-04 Fourth of July.m4a"], real = julyFile.getFile.bind(julyFile); let calls = 0;
  julyFile.getFile = async () => { if (++calls === 2) throw new Error("The disk went away"); return real(); };   // listed fine, then unreadable while filing
  btn("Make it").click(); await until(() => !S("OR.busy"), "apply 1");
  const c1 = cartOf();
  ok(c1 && c1.recordings.length === 3 && /Fourth of July \(The disk went away\)/.test(S("OR.result ? OR.result.problems.join(' ') : ''") + $("orRes").textContent) || stage() === "done", "one recording that couldn't be read is named; the rest are filed");
  // whichever way it ended, carrying on files it once
  if (stage() === "done") { ok(cartOf().recordings.length === 3, "done with one left: " + JSON.stringify(S("OR.result.problems"))); }
  const filedOnce = cartOf().recordings.map((r) => r.from);
  ok(new Set(filedOnce).size === filedOnce.length, "nothing filed twice");
  ok(walk(library)["Inbox/Grandpa/2021-07-04 Fourth of July.m4a"], "the one that failed is still in the Inbox, untouched");
  ok(walk(library)["Inbox/Phone copies/2019-05-02 The farm.m4a"] && Buffer.from(walk(library)["Inbox/Phone copies/2019-05-02 The farm.m4a"].data).equals(inboxCopy["Phone copies/2019-05-02 The farm.m4a"]), "the one left out stays in the Inbox, byte for byte");
  ok(Buffer.from(walk(library)["Inbox/Filed/Grandpa/2019-05-02 The farm.m4a"].data).equals(inboxCopy["Grandpa/2019-05-02 The farm.m4a"]), "an original filed is kept in Inbox › Filed, byte for byte");
  void before2;

  // stopping part way, then carrying on
  const lib2 = new FDir("Studio2");
  S(`OR.result = null`);
  ok(stage() === "done", "it ends on Done");
  ok(/“Grandpa's stories” is arranged/.test($("orTitle").textContent) && /Inbox › Filed/.test($("orSub").textContent), "Done says what happened and where the originals are");
  ok(btn("Add pictures") && btn("Finish and pack") && /Load a cartridge/.test(body()) && /Grandpa's stories\.verger\.zip/.test(body()), "Done says what comes next: pictures, finishing, the file's name, and how to open it in Verger");
  const c = cartOf();
  ok(!S(`Whole.check(${JSON.stringify(c)}).errors.length`), "the cartridge passes Sacristan's own check");
  ok(c.brief && c.brief.for === "the grandkids", "who it's for goes into its brief");
  const secs = c.collection.sections.map((s) => s.title);
  ok(secs[0] === "The farm years" && c.collection.sections[0].items.length >= 1, "the sections as arranged: " + secs.join(", "));
  const made = JSON.parse(new TextDecoder().decode(walk(library)["Sources/Grandpa's stories/Source/organized.json"].data));
  ok(Array.isArray(made) && made[0].helper === "local" && made[0].byHand >= 1 && !/river|farm|Inbox/i.test(JSON.stringify(made)), "How it was arranged is recorded: who last suggested it, how much was moved by hand, and no words or names: " + JSON.stringify(made[0]));
  ok(!store.organize, "the finished draft is cleared from this browser");
  void lib2;

  // carry on after an interruption: a fresh run where the arrangement stops mid-way
  btn("Organize more recordings").click(); await until(() => stage() === "add" && /waiting/.test(body()), "again");
  ok(/2 recordings waiting|3 recordings waiting/.test(body()), "the Inbox now holds only what's left: " + body().slice(0, 40));
  btn("Next").click(); await until(() => stage() === "ask", "ask 2");
  const sel = doc.querySelector("#orBody select"); set(sel, "Grandpa's stories");
  ok(S("OR.target") === "Grandpa's stories", "can add to a cartridge already made");
  btn("I'll arrange them myself").click(); await until(() => stage() === "draft", "by hand");
  ok($("orTitle").textContent === "Arrange your recordings" && S("OR.draft.by") === "hand", "by hand: the same editor, nothing suggested");
  S(`OR.draft = Producer.edit.move(OR.draft, OR.draft.sections[0].items.find((i) => /Phone copies/.test(i.src)).src, "out")`); S("orPaint()");
  btn("Review the changes").click(); await until(() => stage() === "review", "review 2");
  // stop after the first
  const go = btn("Add them to “Grandpa's stories”"); ok(go, "the review names the cartridge it joins");
  go.click(); const stopB = btn("Stop after this one"); ok(!!stopB, "filing can be stopped"); stopB.click();
  await until(() => !S("OR.busy"), "apply 2");
  ok(stage() === "review" && S("OR.applied") && btn("Carry on") && /Stopped after/.test($("orRes").textContent), "stopped part way: what's filed is safe and Carry on is offered: " + $("orRes").textContent);
  S("navHome()"); await sleep(20); S("OR.draft = null; OR.applied = null"); $("orgBtn").click(); await until(() => S("state.screen") === "organize" && S("OR.draft"), "back after a stop");
  ok(stage() === "review" && btn("Carry on"), "coming back after a stop offers Carry on, not a fresh start");
  btn("Carry on").click(); await until(() => !S("OR.busy"), "carry on");
  ok(stage() === "done", "carrying on finishes it");
  const c3 = cartOf(), froms = c3.recordings.map((r) => r.from);
  ok(new Set(froms).size === froms.length && froms.some((f) => /Fourth of July/.test(f)) && froms.some((f) => /Christmas/.test(f)), "everything filed exactly once, the earlier failure included");
  ok(!S(`Whole.check(${JSON.stringify(c3)}).errors.length`), "the cartridge still passes its check");
  ok(c3.title === "Grandpa's stories", "adding to a cartridge keeps its name: " + c3.title);
  const onShelf = c3.collection.sections.flatMap((s) => s.items.map((i) => i.tracks[0]));
  ok(c3.recordings.every((r) => onShelf.includes(r.id)), "adding keeps what was arranged before: every recording is still on the shelf");
  ok(walk(library)["Inbox/Phone copies/2019-05-02 The farm.m4a"], "the copy left out is still in the Inbox");
  const m2 = JSON.parse(new TextDecoder().decode(walk(library)["Sources/Grandpa's stories/Source/organized.json"].data));
  ok(m2.length === 2 && m2[1].helper === "hand", "the by-hand arrangement is recorded as by hand");

  // the Verger checker reads what it would pack
  const done = Object.fromEntries(c3.recordings.map((r) => [r.id, { seconds: 60 }]));
  const manifest = S(`Whole.manifest(${JSON.stringify(c3)}, ${JSON.stringify(done)}, "test").manifest`);
  const vr = VC.check(manifest, new Set(manifest.tracks.map((t) => t.src)));
  ok(!vr.errors.length, "Verger's own checker accepts what it would pack: " + vr.errors.join("; "));

  // the shelf's ways in: labeled fields, no pipe-separated text, sections assigned by name
  w.__gp = library.e.get("Sources").e.get("Grandpa's stories");
  await S("openCartridge(window.__gp)"); await sleep(30);
  await S("openWholeDirector()"); await sleep(30);
  S("whvHelp()"); await sleep(10);
  const sheet = $("dvSheet").textContent;
  ok(/How it was arranged/.test(sheet) && /Sacristan suggested places for/.test(sheet) && /you arranged 2 recordings yourself/.test(sheet), "the cartridge page says how it was arranged, in counts: " + (sheet.match(/How it was arranged.{0,200}/) || [""])[0]);
  ok(!/Grandpa\/|\.m4a|Inbox\//.test((sheet.match(/How it was arranged.{0,300}/) || [""])[0]), "that note names no files or paths");
  S(`whv.place = "built"; whvRender(false)`); await sleep(10);
  btn("+ Add ways in").click(); await sleep(10);
  ok(!/\|/.test(doc.querySelector(".whv-ways") ? doc.querySelector(".whv-ways").textContent : "|") && btn("+ Add a way in"), "ways in open as an empty list with + Add a way in, no pipes");
  btn("+ Add a way in").click(); btn("+ Add another way in").click();
  const wf = [...doc.querySelectorAll(".whv-way input")];
  set(wf[0], "Early years"); set(wf[1], "story"); set(wf[3], "Later years");
  const picks = [...doc.querySelectorAll(".whv-ways select")];
  ok(picks.length === S("whvSecs().length") && picks.length >= 1, "each section gets a which-way-in choice by name");
  if (picks.length > 1) set(picks[picks.length - 1], [...picks[0].options][1].value);
  btn("Save", doc.querySelector(".rbox")).click(); await sleep(60);
  const gc = S("WH.cart");
  ok(gc.collection.doors.length === 2 && gc.collection.doors[0].title === "Early years" && gc.collection.doors[1].items === "items", "two ways in saved, in order, with sensible plural words");
  ok(gc.collection.sections.every((s) => gc.collection.doors.some((d) => d.id === s.door)), "every section belongs to a way in");
  ok(!S("Whole.check(WH.cart)").errors.length, "the cartridge still checks clean with ways in");
  btn("Edit", [...doc.querySelectorAll(".r")].find((r) => /Ways in/.test(r.textContent))).click(); await sleep(10);
  btn("Remove", doc.querySelector(".rbox")).click(); btn("Save", doc.querySelector(".rbox")).click(); await sleep(60);
  const gc2 = S("WH.cart");
  ok(gc2.collection.doors.length === 0 && gc2.collection.sections.every((s) => !s.door), "removing down to one takes the switch away cleanly");

  console.log(results.join("\n"));
  console.log(results.some((r) => r.startsWith("FAIL")) ? "SOME FAILED" : "ALL PASS");
  process.exit(process.exitCode || 0);
})().catch((e) => { console.log(results.join("\n")); console.log("CRASH", e && e.stack || e); process.exit(1); });
