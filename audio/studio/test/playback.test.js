// Drives Sacristan.html in jsdom with a fake mic, fake Web Audio and an in-memory folder.
// Usage (needs jsdom): cp ../lib.js . && SACRISTY_LAME_STUB=1 python3 ../build.py /tmp/S.html && node playback.test.js /tmp/S.html new out.json [cartridge folder]
// The cartridge folder (default: course in test/fixtures, or $SACRISTY_FIXTURES) is copied into the in-memory folder, as he keeps it in iCloud.
// (built with the stand-in encoder: the finishing runs for real, only the MP3 bytes are a stand-in)
const fs = require("fs");
const { JSDOM } = require("jsdom");
const [, , file, mode, outPath, cartDir = (process.env.SACRISTY_FIXTURES || __dirname + "/fixtures") + "/course"] = process.argv;
const html = fs.readFileSync(file, "utf8");
const FIXC = JSON.parse(fs.readFileSync(cartDir + "/cartridge.json", "utf8")), TITLE = FIXC.title, CODE = FIXC.code, rxT = TITLE.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const Lib = (() => { const src = fs.readFileSync(__dirname + "/lib.js", "utf8"); const m = { exports: {} }; new Function("module", src)(m); return m.exports; })();

/* ---------- fake folder ---------- */
class FFile { constructor(name) { this.kind = "file"; this.name = name; this.data = new Uint8Array(0); }
  async createWritable() { const f = this; let buf = []; return { async write(d) { buf.push(d); }, async abort() { buf = []; }, async close() {
    const parts = []; for (const d of buf) parts.push(typeof d === 'string' ? new TextEncoder().encode(d) : ArrayBuffer.isView(d) ? new Uint8Array(d.buffer, d.byteOffset, d.byteLength) : new Uint8Array(await d.arrayBuffer()));
    const n = parts.reduce((a, p) => a + p.length, 0); const o = new Uint8Array(n); let k = 0; for (const p of parts) { o.set(p, k); k += p.length; } f.data = o; } }; }
  async getFile() { const d = this.data; return { arrayBuffer: async () => d.buffer.slice(d.byteOffset, d.byteOffset + d.byteLength), size: d.length }; } }
class FDir { constructor(name) { this.kind = "directory"; this.name = name; this.e = new Map(); }
  async getDirectoryHandle(n, o = {}) { if (!this.e.has(n)) { if (!o.create) throw Object.assign(new Error("NotFound " + n), { name: "NotFoundError" }); this.e.set(n, new FDir(n)); } return this.e.get(n); }
  async getFileHandle(n, o = {}) { if (!this.e.has(n)) { if (!o.create) throw Object.assign(new Error("NotFound " + n), { name: "NotFoundError" }); this.e.set(n, new FFile(n)); } return this.e.get(n); }
  async removeEntry(n) { if (!this.e.has(n)) throw Object.assign(new Error("NotFound " + n), { name: "NotFoundError" }); this.e.delete(n); }
  async *entries() { yield* [...this.e.entries()]; }
  async queryPermission() { return "granted"; } }
// iCloud: Cartridges/Sources/<title> (cartridge.json, Source/, takes, Finished); packed cartridges at the top of Cartridges
const root = new FDir(TITLE), library = new FDir("Cartridges"), sources = new FDir("Sources");
library.e.set("Sources", sources); sources.e.set(root.name, root);
const bible = new FDir("Recordings with no plan yet"); sources.e.set(bible.name, bible);   // raw recordings only, no cartridge.json yet: not offered
(function copyIn(from, to) { for (const n of fs.readdirSync(from)) { const f = from + "/" + n;
  if (fs.statSync(f).isDirectory()) { const d = new FDir(n); to.e.set(n, d); copyIn(f, d); } else { const x = new FFile(n); x.data = new Uint8Array(fs.readFileSync(f)); to.e.set(n, x); } } })(cartDir, root);
let pickFolder = library;
function walk(d, p = "") { const out = {}; for (const [k, v] of d.e) { if (v.kind === "file") out[p + k] = v; else Object.assign(out, walk(v, p + k + "/")); } return out; }

/* ---------- fake audio ---------- */
const plays = []; let clock = 0; let proc = null;
class FakeBuffer { constructor(ch, len, sr) { this.length = len; this.sampleRate = sr; this.duration = len / sr; this.d = new Float32Array(len); }
  copyToChannel(s) { this.d.set(s); } getChannelData() { return this.d; } }
class FakeCtx {
  constructor(o) { this.sampleRate = (o && o.sampleRate) || 48000; this.destination = { name: "dest" }; this.state = "running";
    this.audioWorklet = { addModule: async () => { throw new Error("no worklet in test"); } }; }
  get currentTime() { return clock; }
  async resume() {} async close() { this.state = "closed"; }
  createMediaStreamSource() { return { connect() {} }; }
  createGain() { return { gain: { value: 1 }, connect() {} }; }
  createScriptProcessor() { proc = { connect() {}, onaudioprocess: null }; return proc; }
  createBuffer(ch, len, sr) { return new FakeBuffer(ch, len, sr); }
  async decodeAudioData(ab) { const b = new FakeBuffer(1, Math.max(1, ab.byteLength >> 1), 44100); b.d.fill(0.1); return b; }
  createBufferSource() { const s = { buffer: null, connect() {}, onended: null, stopped: false,
    start(when, off) { plays.push({ len: s.buffer.length, off: off || 0, buf: s.buffer, src: s }); },
    stop() { s.stopped = true; } }; return s; }
}
function pump(seconds, fn, fn2) { // feed the mic; fn2 = a second input channel
  const n = 4096, total = Math.round(seconds * 48000);
  for (let i = 0; i < total; i += n) { const c = new Float32Array(n), c2 = new Float32Array(n); for (let j = 0; j < n; j++) { c[j] = fn((i + j) / 48000); if (fn2) c2[j] = fn2((i + j) / 48000); }
    proc.onaudioprocess({ inputBuffer: { numberOfChannels: fn2 ? 2 : 1, getChannelData: (k) => (k ? c2 : c) } }); }
}
const zero = () => 0;
let gumFail = null; const gumCalls = [];
const DEVICES = [{ kind: "audioinput", deviceId: "default", label: "Default - MacBook Pro Microphone (Built-in)" }, { kind: "audioinput", deviceId: "mbp", label: "MacBook Pro Microphone (Built-in)" }, { kind: "audioinput", deviceId: "mv7", label: "Shure MV7" }];
const voice = (f, a) => (t) => a * Math.sin(2 * Math.PI * f * t) * (t % 1 < 0.8 ? 1 : 0.02) + (Math.random() - .5) * 0.0004;
const hush = (t) => (Math.random() - .5) * 0.0004;

/* ---------- page ---------- */
const realNow = Date.now(); let warp = 1;
const downloads = [];
const dom = new JSDOM(html, { runScripts: "dangerously", pretendToBeVisual: true, url: "https://studio.local/", beforeParse(w) {
  w.showDirectoryPicker = async () => pickFolder;
  Object.defineProperty(w.crypto, "subtle", { value: require("crypto").webcrypto.subtle, configurable: true });   // signing for the Made by hand record
  w.AudioContext = FakeCtx; w.OfflineAudioContext = FakeCtx; w.Blob = Blob; w.TextEncoder = TextEncoder; w.TextDecoder = TextDecoder;
  w.navigator.mediaDevices = { getUserMedia: async (c) => { const id = c.audio.deviceId ? c.audio.deviceId.exact : "default"; gumCalls.push(id);
      if (gumFail) { const e = new Error(gumFail.msg); e.name = gumFail.name; gumFail = null; throw e; }
      const d = DEVICES.find((x) => x.deviceId === id); return { getAudioTracks: () => [{ label: id === "default" ? "MacBook Pro Microphone (Built-in)" : d.label }], getTracks: () => [{ stop() {} }] }; },
    enumerateDevices: async () => DEVICES };
  const st = w.setTimeout.bind(w), si = w.setInterval.bind(w);
  w.setTimeout = (f, ms, ...a) => st(f, (ms || 0) / warp, ...a); w.setInterval = (f, ms, ...a) => si(f, (ms || 0) / warp, ...a);
  w.Date.now = () => realNow + (Date.now() - realNow) * warp;
  w.scrollTo = () => {};
  w.URL.createObjectURL = () => "blob:x"; w.URL.revokeObjectURL = () => {};
  w.HTMLAnchorElement.prototype.click = function () { downloads.push(this.download); };
} });
const w = dom.window, doc = w.document, $ = (id) => doc.getElementById(id), ev = (code) => doc.dispatchEvent(new w.KeyboardEvent("keydown", { code, bubbles: true }));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(f, what, ms = 4000) { const t0 = Date.now(); while (!f()) { if (Date.now() - t0 > ms) throw new Error("timeout: " + what); await sleep(5); } }
const S = (expr) => w.eval(expr);
const results = []; const ok = (c, msg) => { results.push((c ? "PASS " : "FAIL ") + msg); if (!c) process.exitCode = 1; };

(async () => {
  await sleep(50);
  { // before a cartridge is open: no words filled in yet, and a folder without cartridge.json is refused plainly
    ok(S("DATA") === null && !/Sacristan ·/.test(doc.title) && /^Build a cartridge/.test($("cartTitle").textContent), "opens with no cartridge built in (the first line says what Sacristan is for)");
    pickFolder = new FDir("Some folder"); $("startBtn").click(); await until(() => !$("cartErr").classList.contains("hidden"), "no cartridge error");
    ok(/isn.t a Sacristy folder/.test($("cartErr").textContent) && S("state.screen") === "home", "a folder with no cartridge.json is refused: " + $("cartErr").textContent);
    const bad = new FDir("Broken"), bj = new FFile("cartridge.json"), bs = new FFile("scripts.txt");
    bj.data = new TextEncoder().encode(JSON.stringify({ code: "BX", title: "Broken", scripts: "scripts.txt" }));
    bs.data = new TextEncoder().encode("=== DAY 1 | A | Week 1: X | 1\n* bell\n~ 0:10\n~ 0:10\n");
    bad.e.set("cartridge.json", bj); bad.e.set("scripts.txt", bs);
    pickFolder = bad; $("startBtn").click(); await until(() => /needs a fix/.test($("cartErr").textContent), "must-fix shown");
    ok(/two silences in a row/.test($("cartErr").textContent) && S("state.screen") === "home", "a cartridge with a mistake says what to fix: " + $("cartErr").textContent.replace(/\n/g, " "));
    const old = new FDir("Sacristy"); old.e.set("Sources", sources); old.e.set("Studio", new FDir("Studio")); old.e.set("Players", new FDir("Players"));
    pickFolder = old; $("startBtn").click(); await until(() => /old app folders/.test($("cartErr").textContent), "old layout refused");
    ok(/Tidy Cartridges/.test($("cartErr").textContent) && S("state.screen") === "home" && S("state.lib") === null, "a folder still in the old layout is sent to Tidy Cartridges: " + $("cartErr").textContent);
    $("cartErr").textContent = "";
    const moved = new FDir("Cartridges"); moved.e.set("Sources", sources); moved.e.set("Sacristy (offline copy)", new FDir("Sacristy (offline copy)")); moved.e.set("MP3s for any player", new FDir("MP3s for any player"));
    pickFolder = moved; $("startBtn").click(); await until(() => /old app folders/.test($("cartErr").textContent), "untidied folder refused");
    ok(S("state.lib") === null, "a folder with the offline copy and the plain MP3s still at the top is sent to Tidy Cartridges too");
    pickFolder = library;   // the Cartridges folder: its one cartridge in Sources opens
  }
  if (mode === "new") gumFail = { name: "NotAllowedError", msg: "Permission denied" };
  $("startBtn").click(); await until(() => S("state.screen") === "director" && $("dvState").querySelector("button.primary"), "the course's page");
  ok(/^Record /.test($("dvState").querySelector("button.primary").textContent), "the course opens on its own page, its next recording on top: " + $("dvState").textContent);
  $("dvState").querySelector("button.primary").click(); await until(() => S("state.screen") === "setup", "setup");
  { // the page's words come from the cartridge folder: no tokens left, no hard "day"/"course" in the page text
    ok(S("state.root") === root && S("DATA.title") === TITLE && S("DAYS.length") === 91, "the Cartridges folder opens the cartridge in Sources, read from its own scripts");
    ok(doc.title === "Sacristan · " + TITLE && S("DISC.steps.length") === 91 && S("DISC_NAME") === TITLE + ".verger.zip", "title, disc and names from cartridge.json");
    const tw = doc.createTreeWalker(doc.body, 4); let txt = "";
    for (let n = tw.nextNode(); n; n = tw.nextNode()) if (!["SCRIPT", "STYLE"].includes(n.parentNode.nodeName)) txt += n.nodeValue + " ";
    const W = S("W");
    ok(!/\{(step|steps|Step|Steps|group|groups)\}/.test(txt), "every {word} token filled in from the cartridge");
    ok($("levelLine").textContent === S("CART.levelCheck") && $("levelLine").querySelector("q"), "level-check line from the cartridge: " + $("levelLine").textContent.slice(0, 50));
    ok(new RegExp("The " + W.steps.toLowerCase()).test(txt) && !/\bcourse\b/i.test(txt.split(S("DATA.title")).join("")), "page says the cartridge's own words (" + W.steps + "), not \"course\"");
  }
  if (mode === "new") {
    await until(() => !$("micRetry").classList.contains("hidden"), "permission message");
    ok(/isn't allowed/.test($("micState").textContent), "blocked permission is said plainly: " + $("micState").textContent);
    gumFail = { name: "NotAllowedError", msg: "Permission denied by system" }; $("micRetry").click();
    await until(() => /System Settings/.test($("micState").textContent), "mac permission message");
    ok(true, "Mac-level block is said plainly");
    $("micRetry").click(); await until(() => S("eng.deviceLabel") === "Shure MV7", "picked podcast mic");
    ok($("micSel").value === "mv7" && gumCalls.at(-1) === "mv7", "first run picks the podcast mic over built-in ones");
    ok($("micNext").disabled, "can't go on before the mic is heard");
    pump(1, zero); S("eng.openedAt -= 5000"); await sleep(40);
    ok(/no sound at all/.test($("micState").textContent) && $("micNext").disabled, "pure silence is flagged: " + $("micState").textContent);
    $("micSel").value = "mbp"; $("micSel").dispatchEvent(new w.Event("change")); await until(() => S("eng.deviceLabel").startsWith("MacBook"), "switch");
    pump(1, hush); S("eng.openedAt -= 5000"); await sleep(40);
    ok(/Nothing loud enough/.test($("micState").textContent), "hiss only is flagged: " + $("micState").textContent);
    $("micSel").value = "mv7"; $("micSel").dispatchEvent(new w.Event("change")); await until(() => S("eng.deviceLabel") === "Shure MV7", "back");
    pump(2, hush, voice(200, 0.25)); await sleep(40);
    ok(S("eng.chan") === 1, "voice on input 2 of a two-input interface is followed");
    ok(/Hearing you/.test($("micState").textContent) && !$("micNext").disabled, "Hearing you, and can go on");
  } else pump(1, voice(200, .25));
  $("micNext").click(); await sleep(20);
  if (mode === "new") {
    pump(0.5, hush, hush); ev("Space"); pump(3, voice(200, 0.25) /* wrong input only */, hush); ev("Space"); await until(() => !$("levelNext").classList.contains("hidden"), "level");
    ok(S("eng.chan") === 1, "channel stays locked after the mic step");
  }
  if (mode === "new") {
    // a level check that hears nothing: input 2 gets hiss only
    // (channel locked to input 2 and the voice went to input 1)
    ok(/No voice came in/.test($("levelRes").textContent) && $("levelNext").textContent === "Pick the mic again", "silent level check sends you back: " + $("levelRes").textContent);
    $("levelNext").click(); await sleep(10);
    ok(!$("s-mic").classList.contains("hidden") && !S("eng.lockChan"), "back on the mic step, input free to follow again");
    pump(2, hush, voice(200, 0.25)); await sleep(30); $("micNext").click(); await sleep(10);
    const n0 = plays.length;
    ev("Space"); pump(3, hush, voice(200, 0.25)); ev("Space"); await until(() => !$("levelNext").classList.contains("hidden"), "level 2");
    ok(/Good: peaks/.test($("levelRes").textContent), "level check good: " + $("levelRes").textContent);
    ok(plays.length === n0 + 1 && plays.at(-1).len > 3 * 48000 - 5000, "level read plays back by itself");
    await sleep(30); ok(!$("levelPlay").classList.contains("hidden") && $("levelPlay").textContent === "Stop", "Play button shows, reads Stop while playing");
    $("levelPlay").click(); await sleep(30); ok($("levelPlay").textContent === "Play it back", "Stop stops");
    $("levelPlay").click(); ok(plays.length === n0 + 2, "Play it back replays");
  } else { ev("Space"); pump(3, voice(200, 0.25)); ev("Space"); await until(() => !$("levelNext").classList.contains("hidden"), "level"); }
  $("levelNext").click();
  warp = 200; $("roomBtn").click();
  while (S("!state.session")) { pump(0.1, hush); await sleep(2); }
  warp = 1; await until(() => !$("roomNext").classList.contains("hidden"), "room");
  if (mode === "new") ok(!$("roomPlay").classList.contains("hidden"), "room tone has Play it back");
  ok(/dB/.test($("roomRes").textContent) && !/I heard/.test($("roomRes").textContent), "a still room tone, no sounds heard in it: " + $("roomRes").textContent);
  $("roomNext").click(); await until(() => S("state.screen") === "record", "the day the top button picked");
  ok(S("state.day && state.day.id") === S("DAYS[0].id"), "after the room tone, the day picked on the cartridge's page opens: " + S("state.day && state.day.id"));
  await S("openLibrary()"); await until(() => S("state.screen") === "library", "library");
  if (mode === "new") ok($("cNext").textContent === "Record next: Before Day 1 · " + S("DAYS[0].theme"), "library offers the next day: " + $("cNext").textContent);
  const day = S("DAYS[1]"); // Day 1
  doc.querySelectorAll(".day")[1].click(); await until(() => S("state.screen") === "record", "record");
  const parts = S("partsOf(state.day)").map((p) => p.id);
  const folder = `takes/${day.folder}/`;
  const files = () => Object.keys(walk(root)).filter((k) => k.startsWith(folder) && k.endsWith(".flac"));
  const man = () => S(`state.manifests["${day.id}"]`);
  const recordTake = async (secs, f, f2) => { if (mode === "new" && !f2) { f2 = f; f = hush; } ev("Space"); await sleep(5); pump(secs, f, f2); ev("Space"); await until(() => !S("state.busy") && !S("eng.recording"), "saved"); };

  if (mode === "old") {
    for (let i = 0; i < parts.length; i++) { await recordTake(1, voice(220 + i, 0.3)); ev("ArrowRight"); await sleep(10); }
  } else {
    // 1. stop -> plays back at once, exactly the saved file
    const n0 = plays.length;
    await recordTake(2, hush, voice(220, 0.3));
    ok(!$("review").classList.contains("hidden"), "review shows after a take");
    ok(plays.length === n0 + 1 && plays[plays.length - 1].off === 0, "playback starts by itself from the top");
    const f1 = Object.keys(walk(root)).find((k) => k === folder + parts[0] + "-T01.flac");
    ok(!!f1, "take saved to disk as " + parts[0] + "-T01.flac");
    const saved = Lib.decodeAudio(walk(root)[f1].data), pb = plays[plays.length - 1].buf;
    ok(pb.length === saved.samples.length && pb.sampleRate === saved.sr, `playback length ${pb.length} = saved file ${saved.samples.length}`);
    let maxd = 0; for (let i = 0; i < pb.length; i++) maxd = Math.max(maxd, Math.abs(pb.d[i] - saved.samples[i]));
    ok(maxd < 1e-6, `playback = the saved file (max diff ${maxd})`);
    ok(man().parts[parts[0]].keep === parts[0] + "-T01.flac", "take kept by default");
    ok(/Take 1/.test($("status").textContent), "status: " + $("status").textContent);
    // 2. pause / resume with P
    clock = 0.7; ev("KeyP"); ok(S("eng.player") === null, "P pauses"); ev("KeyP");
    ok(plays[plays.length - 1].off > 0.6, "P resumes where it stopped");
    // 3. Redo with Space: take gone, recording again
    ev("Space"); await until(() => S("eng.recording"), "redo re-arms");
    ok(files().join() === folder + parts[0] + "-T01.flac", "redo sets the take aside, file still there");
    ok(!man().parts[parts[0]].keep && man().parts[parts[0]].takes[0].dropped, "redo: nothing kept, T01 marked set aside");
    ok($("review").classList.contains("hidden") && $("recBtn").classList.contains("on"), "recording again after redo");
    pump(1.5, hush, voice(330, 0.3)); ev("Space"); await until(() => !S("state.busy") && S("state.review"), "second take");
    ok(files().join() === [folder + parts[0] + "-T01.flac", folder + parts[0] + "-T02.flac"].join() && man().parts[parts[0]].keep === parts[0] + "-T02.flac", "new take is T02, kept");
    ok(plays[plays.length - 1].len === Lib.decodeAudio(walk(root)[folder + parts[0] + "-T02.flac"].data).samples.length, "plays the new take");
    ok(!$("takes").textContent.includes("1"), "the set-aside take isn't offered: " + $("takes").textContent);
    // 4. Keep with the arrow: next part, nothing playing
    const before = plays[plays.length - 1].src; ev("ArrowRight"); await sleep(10);
    ok(S("state.partIdx") === 1 && $("review").classList.contains("hidden"), "→ keeps and moves to part 2");
    ok(before.stopped, "playback stops on keep");
    // 5. Keep button
    await recordTake(1, voice(240, 0.3)); $("keepBtn").click(); await sleep(10);
    ok(S("state.partIdx") === 2, "Keep button moves on");
    // 6. Redo button on a part that already had a kept take restores it
    ev("ArrowLeft"); await sleep(10);
    await recordTake(1, voice(250, 0.3));
    ok(man().parts[parts[1]].keep === parts[1] + "-T02.flac", "second take of part 2 kept while reviewing");
    $("redoBtn").click(); await until(() => S("eng.recording"), "redo button re-arms");
    ok(man().parts[parts[1]].keep === parts[1] + "-T01.flac" && man().parts[parts[1]].takes.filter((t) => !t.dropped).length === 1, "redo restores the earlier kept take");
    ok(files().includes(folder + parts[1] + "-T02.flac") && man().parts[parts[1]].takes[1].dropped, "the redone take is set aside, not deleted");
    ev("Space"); await until(() => !S("state.busy") && S("state.review"), "take after redo button");
    // 7. Leaving mid-review keeps the take (← back)
    ev("ArrowLeft"); await sleep(10);
    ok(S("state.partIdx") === 0 && man().parts[parts[1]].keep === parts[1] + "-T03.flac", "leaving during review keeps the take");
    // 8. Clicking the record button while reviewing = redo
    ev("ArrowRight"); await sleep(10); ev("ArrowRight"); await sleep(10);
    await recordTake(1, voice(260, 0.3)); $("recBtn").click(); await until(() => S("eng.recording"), "rec button redo");
    ok(!man().parts[parts[2]].keep, "record button during review redoes");
    pump(1, hush, voice(260, 0.3)); $("recBtn").click(); await until(() => !S("state.busy") && S("state.review"), "rec stop");
    ev("ArrowRight"); await sleep(10);
    // rest of the parts
    for (let i = 3; i < parts.length; i++) { await recordTake(1, voice(220 + i, 0.3)); ev("ArrowRight"); await sleep(10); }
  }
  await until(() => S("state.screen") === "done", "day done");
  // a take from before FLAC: the last part's kept take as a WAV, as the earliest takes were
  const lastP = parts[parts.length - 1], mOld = man(), eOld = mOld.parts[lastP], flacName = eOld.keep, wavName = flacName.replace(/\.flac$/, ".wav");
  const tdir = await root.getDirectoryHandle("takes").then((d) => day.folder.split("/").reduce((p, n) => p.then((x) => x.getDirectoryHandle(n)), Promise.resolve(d)));
  const oldSamples = Lib.decodeAudio(tdir.e.get(flacName).data).samples, wf = new FFile(wavName); wf.data = Lib.encodeWav(oldSamples, 48000, 24);
  tdir.e.set(wavName, wf); tdir.e.delete(flacName); eOld.keep = wavName; eOld.takes.find((t) => t.file === flacName).file = wavName;
  $("packOne").click(); await until(() => /^Finished\.|redoing first|Couldn't/.test($("packRes").textContent), "finished", 120000);
  ok(!/Couldn't/.test($("packRes").textContent), "Finish ran: " + $("packRes").textContent);
  const all = walk(root), zipName = TITLE + ".verger.zip", allLib = walk(library);
  { // Finishing must never prune performances.
    const mm = man(), takeFiles = Object.keys(all).filter(k => k.startsWith(folder) && /\.(wav|flac)$/.test(k));
    ok(takeFiles.length > parts.length && parts.every(p => mm.parts[p].takes.every(t => all[folder + t.file])), "alternate files and manifest entries survive Finish");
    const back = Lib.decodeAudio(all[folder + mm.parts[lastP].keep].data).samples;
    ok(mm.parts[lastP].keep === wavName && back.every((x,i) => x === oldSamples[i]), "original WAV preserved sample for sample");
    ok(!all["Finished/" + TITLE + ".verger.zip"], "no second copy of the cartridge in Finished");
    // the plain copy for any player, and the one-page report
    const plainKeys = Object.keys(all).filter((k) => k.startsWith(TITLE + " - MP3s/"));
    ok(plainKeys.length === 1 && new RegExp(`^${rxT} - MP3s/01 [^/]+/002 Day 1 - [^/]+\\.mp3$`).test(plainKeys[0]), "plain numbered copy for any player, in the cartridge's own folder: " + plainKeys[0]);
    ok(Object.keys(allLib).every((k) => k.startsWith("Sources/") || k.endsWith(".verger.zip") || k === "READ ME FIRST.txt"), "nothing but the cartridge and READ ME FIRST at the top of Cartridges: " + Object.keys(allLib).filter((k) => !k.startsWith("Sources/")).join(", "));
    ok(all[plainKeys[0]] && all[plainKeys[0]].data.length === all[`Finished/${day.folder.split("/")[0]}/${day.name}.mp3`].data.length, "the plain copy is the same MP3");
    const rep = all["Finished/Quality report.html"] && new TextDecoder().decode(all["Finished/Quality report.html"].data);
    ok(rep && rep.includes("Day 1") && /LUFS/.test(rep) && /1 finished · \d+ with notes · \d+ to redo/.test(rep), "quality report written: " + (rep || "").match(/<p class="top">([^<]*)/)?.[1]);
  }
  ok(!!all[`Finished/${day.folder.split("/")[0]}/${day.name}.mp3`], `MP3 written to Finished/${day.folder.split("/")[0]}/${day.name}.mp3`);
  ok(!!allLib[zipName], "packed cartridge written to the top of Cartridges");
  // list zip entries
  const z = allLib[zipName].data, v = new DataView(z.buffer, z.byteOffset, z.byteLength); const names = []; let o = 0;
  while (v.getUint32(o, true) === 0x04034b50) { const sz = v.getUint32(o + 18, true), nl = v.getUint16(o + 26, true); names.push(new TextDecoder().decode(z.subarray(o + 30, o + 30 + nl)).replace(/_sessions\/[^/]+\//, "_sessions/SESSION/")); o += 30 + nl + sz; }
  {
    // the recording's facts travel with it: in the day's manifest, in the packed cartridge, and in the MP3's tags
    const mm = JSON.parse(new TextDecoder().decode(all[`${folder}manifest.json`].data));
    const rec = mm.qc && mm.qc.recording || {}, tl = rec.timeline || [];
    ok(tl.filter((e) => e.k === "voice").length === parts.length && tl.some((e) => e.k === "bell") && tl.some((e) => e.k === "quiet"), `timeline saved: ${tl.length} events (bells, ${parts.length} voices, silences)`);
    ok(tl.every((e, i) => i === 0 || e.at >= tl[i - 1].at), "timeline in order");
    ok(/^\d{4}-\d\d-\d\d/.test(rec.recorded || "") && /^\d{4}-\d\d-\d\d$/.test(rec.finished || "") && rec.seconds > 0, "recorded and finished dates saved: " + rec.recorded);
    let jo = 0, vj = null;
    while (v.getUint32(jo, true) === 0x04034b50) { const meth = v.getUint16(jo + 8, true), sz = v.getUint32(jo + 18, true), nl = v.getUint16(jo + 26, true), nm = new TextDecoder().decode(z.subarray(jo + 30, jo + 30 + nl));
      if (nm === "verger.json" && meth === 0) vj = JSON.parse(new TextDecoder().decode(z.subarray(jo + 30 + nl, jo + 30 + nl + sz))); jo += 30 + nl + sz; }
    if (vj) { const st = vj.steps.find((x) => x.id === day.id), r = st && st.recording;
      ok(vj.steps.some(s=>s.pendingAudio) && vj.steps.every(s=>!s.audio || names.includes(s.audio)), "partial script declares only packed MP3s and identifies pending steps");
      ok(r && JSON.stringify(r) === JSON.stringify(rec), `packed step has its recording: ${r && r.seconds} s, ${r && r.timeline.length} events`);
      ok(vj.meta && vj.meta.narrator === JSON.parse(fs.readFileSync(cartDir + "/cartridge.json", "utf8")).narrator && vj.meta.language === "en", "the packed cartridge carries who and what language"); }
    const mp3 = all[`Finished/${day.folder.split("/")[0]}/${day.name}.mp3`].data, tagLen = 10 + ((mp3[6] << 21) | (mp3[7] << 14) | (mp3[8] << 7) | mp3[9]);
    const tagTxt = new TextDecoder("utf-16le").decode(mp3.subarray(0, tagLen)) + new TextDecoder("utf-16le").decode(mp3.subarray(1, tagLen));
    const ascii = new TextDecoder("latin1").decode(mp3.subarray(0, tagLen));
    ok(["TLEN", "TLAN", "TSSE"].every((f) => ascii.includes(f)) && ["CARTRIDGE", "STEP_ID", "RECORDED", "FINISHED", "REPLAYGAIN_TRACK_GAIN", "TIMELINE"].every((k) => tagTxt.includes(k)), "MP3 tags: length, language, encoder, cartridge, dates, ReplayGain, timeline");
    ok(/1\/90/.test(tagTxt) && /1\/9/.test(tagTxt), "track 1/90 and disc number 1/9 from the cartridge");
    // the space bar: what was heard before the press is not kept, and the first 0.15 s after it is cut
    const t3 = mm.parts[parts[3]] && mm.parts[parts[3]].takes[0];
    if (mode === "new" && t3) ok(t3.durS > 0.8 && t3.durS < 0.9, `key click cut from the head of each take (1.02 s fed, ${t3.durS} s kept)`);
    // hearing a finished day
    $("hearOne").click(); await sleep(20);
    ok(!$("fin").classList.contains("hidden") && S("eng.playingId") === "fin" && S("finScrub.buf") && /finished/.test($("finT").textContent), "Hear it finished plays the day's MP3 on the waveform bar: " + $("finT").textContent);
    ev("KeyP"); ok(S("eng.player") === null, "P pauses it"); ev("KeyP"); ok(S("eng.playingId") === "fin" && S("eng.player") !== null, "P plays it again");
    $("finX").click(); ok($("fin").classList.contains("hidden") && S("eng.player") === null, "Close stops it and hides the bar");
  }
  if (mode === "new") {
    ok(/Day 1 is recorded/.test($("doneTitle").textContent) && /1 of 91 recorded · Stage 1: 1 of 11/.test($("doneSub").textContent), "day done shows progress: " + $("doneSub").textContent);
    S("state.manifests = {}"); $("toLib").click(); await until(() => S("state.screen") === "director", "the cartridge's page");
    await S("openLibrary()"); await until(() => S("state.screen") === "library", "lib");
    await sleep(20); const hb = doc.querySelectorAll(".day")[1].querySelector(".hear");
    ok(!!hb && doc.querySelectorAll(".hear").length === 1, "library: ▶ beside the finished day only");
    hb.click(); await sleep(20); ok(!$("fin").classList.contains("hidden") && /Day 1/.test($("finT").textContent) && S("eng.playingId") === "fin", "▶ plays it from the library");
    doc.querySelectorAll(".day")[2].click(); await until(() => S("state.screen") === "record", "open day 2");
    ok($("fin").classList.contains("hidden") && S("eng.playingId") !== "fin" || !S("eng.player"), "opening a day closes the finished-day bar"); await S("openLibrary()");
    ok(/^1\s*of 91 recorded/.test($("cBig").textContent), "course count read back from the folder: " + $("cBig").textContent);
    ok(/0 of 9 stages done · 1 finished/.test($("cSub").textContent), "course line: " + $("cSub").textContent);
    { // a day finished with the older recipe (no de-esser) is offered again, and Finish recorded picks it up
      const id = S("DAYS.find((x) => x.n === 1).id"); ok(S(`state.manifests["${id}"].qc.finishVersion`) === S("Finish.VERSION"), "finished day records its recipe: " + S("Finish.VERSION"));
      S(`state.manifests["${id}"].qc.finishVersion = 1`); await S("openLibrary()");
      ok(doc.querySelectorAll(".day")[1].querySelector(".chip").textContent === "Finished · newer cleanup ready" && /1 ready to finish/.test($("cSub").textContent) && !$("packAll").classList.contains("hidden"),
        "older-recipe day offered again: " + $("cSub").textContent);
      S(`state.manifests["${id}"].qc.finishVersion = Finish.VERSION`); await S("openLibrary()");
    }
    const mq = man().qc; ok(mq && Math.abs(mq.loudnessLUFS + 18) < 0.6 && mq.truePeakDb <= -3, `finished day leveled: ${mq && mq.loudnessLUFS} LUFS, peak ${mq && mq.truePeakDb} dB`);
    const HAND = ["Made by hand/log.jsonl", "Made by hand/key.txt", "Made by hand/How this was made.txt"];
    ok(names.join() === ["verger.json", "audio/" + day.id + ".mp3", ...HAND].join(), "the packed cartridge holds verger.json, the day and its Made by hand record: " + names.join());
    { // Made by hand: the record of how the day was made travels in the cartridge, signed, and checks out on its own
      const MadeByHand = require("../madebyhand.js"), crypt = require("crypto");
      const entry = (want) => { let jo = 0; while (v.getUint32(jo, true) === 0x04034b50) { const sz = v.getUint32(jo + 18, true), nl = v.getUint16(jo + 26, true);
        if (new TextDecoder().decode(z.subarray(jo + 30, jo + 30 + nl)) === want) return z.subarray(jo + 30 + nl, jo + 30 + nl + sz); jo += 30 + nl + sz; } return null; };
      const logText = new TextDecoder().decode(entry(HAND[0]));
      const chk = await MadeByHand.verify(logText), kinds = chk.entries.map((e) => e.what);
      ok(chk.ok && chk.keys.length === 1, "the record checks out, one studio key: " + (chk.problems.join("; ") || chk.keys.join()));
      ok(kinds[0] === "key" && kinds.includes("room tone") && kinds.filter((k) => k === "recorded").length >= parts.length && kinds.includes("finished") && kinds[kinds.length - 1] === "packed",
        "the record has the key, room tone, every take, Finish and the packing: " + [...new Set(kinds)].join(", "));
      const takesIn = chk.entries.filter((e) => e.what === "recorded");
      ok(takesIn.every((e) => e.started && e.stopped && e.started <= e.stopped && /^[0-9a-f]{64}$/.test(e.sound) && /^[0-9a-f]{64}$/.test(e.words) && e.mic), "each take has when, the mic, its words and its sound print");
      const mp3Hash = crypt.createHash("sha256").update(entry("audio/" + day.id + ".mp3")).digest("hex");
      const packed = chk.entries[chk.entries.length - 1], fin = chk.entries.filter((e) => e.what === "finished").pop();
      ok(packed.files.length === 1 && packed.files[0].sha256 === mp3Hash && fin.mp3.sha256 === mp3Hash, "the packed MP3 is the one Finish made, by its print");
      const acc = MadeByHand.account(chk.entries, [{ name: "audio/" + day.id + ".mp3", sha256: mp3Hash }]);
      ok(acc.unknown.length === 0 && acc.made.length + acc.before.length === 1, "the day is accounted for: " + JSON.stringify(acc));
      const tampered = logText.replace(/"mic":"[^"]*"/, '"mic":"Something else"');
      ok(!(await MadeByHand.verify(tampered)).ok, "a changed line in the record is caught");
      const sum = new TextDecoder().decode(entry(HAND[2])), keyTxt = new TextDecoder().decode(entry(HAND[1]));
      const narrator = JSON.parse(fs.readFileSync(cartDir + "/cartridge.json", "utf8")).narrator;
      ok(/can't prove whose voice/i.test(sum) && (!narrator || !sum.includes(narrator)) && !/"d"\s*:/.test(keyTxt) && keyTxt.includes(MadeByHand.showId(chk.keys[0])), "the summary says what it shows and doesn't, names no one, and the key file is the public half");
      ok(all["Made by hand/log.jsonl"] && new TextDecoder().decode(all["Made by hand/log.jsonl"].data) === logText, "the record also stays in the cartridge's own folder in the studio");
    }
    if (mq.redo.length) ok(doc.querySelectorAll("#redoList button").length === mq.redo.length && /Redo part/.test($("redoList").textContent), "redo flags shown with a button each: " + $("redoList").textContent);
    const h1 = doc.querySelector(".stage h3"); ok(/1 of 11/.test(h1.textContent), "stage 1 line: " + h1.textContent);
    ok($("packAll").classList.contains("hidden"), "Finish button hidden with nothing to finish");
    ok(downloads.length === 0 && !Object.keys(all).some((k) => k.startsWith("outbox/")), "nothing downloaded, no outbox: " + JSON.stringify(downloads).slice(0, 200));
    // a half-done day comes first
    S(`state.manifests["${CODE}-D02"] = { parts: { "${CODE}-D02-P01": { keep: "${CODE}-D02-P01-T01.flac", takes: [] } } }`); await S("openLibrary()");
    ok(/^Carry on: Day 2 · .* \(1 of \d+ parts\)$/.test($("cNext").textContent), "half-done day offered first: " + $("cNext").textContent);
    S(`delete state.manifests["${CODE}-D02"]`);
    // back later the same day: today's room tone is offered
    const sid = S("state.session.id"); S("state.session = null"); await S("offerRoomReuse()");
    ok(!$("roomReuse").classList.contains("hidden") && /^Use the one from /.test($("roomReuse").textContent), "same mic and level within hours: room tone reuse offered: " + $("roomReuse").textContent);
    $("roomReuse").click(); await until(() => S("state.screen") === "director", "reuse goes on to the cartridge's page");
    ok(S("state.session.id") === sid, "reuse keeps the earlier session (and its room tone)");
    S("levelSamples.speechDb += 6"); S("state.session = null"); await S("offerRoomReuse()");
    ok($("roomReuse").classList.contains("hidden"), "not offered when the level changed");
    S("levelSamples.speechDb -= 6"); S(`state.session = ${JSON.stringify({})}`); S("state.session.id = " + JSON.stringify(sid));
    // finish stage 1 on paper: every part kept
    S(`for (const d of DAYS.filter((x) => x.stage === 1)) { const m = state.manifests[d.id] || (state.manifests[d.id] = emptyManifest(d)); for (const p of partsOf(d)) m.parts[p.id] = m.parts[p.id] || { takes: [{ n: 1, file: "x" }], keep: "x" }; }`);
    await S("openLibrary()"); await sleep(20);
    const st1 = doc.querySelector(".stage");
    ok(st1.classList.contains("full") && st1.classList.contains("closed") && /✓ All 11 recorded/.test(st1.textContent), "finished stage folds with a check: " + st1.querySelector("h3").textContent);
    ok(/1 of 9 stages done/.test($("cSub").textContent) && /10 ready to finish/.test($("cSub").textContent) && !$("packAll").classList.contains("hidden"), "course line: " + $("cSub").textContent);
    st1.querySelector("h3").click(); ok(!st1.classList.contains("closed"), "click opens a finished stage");
    S("state.day = DAYS[5]"); await S("dayDone()"); ok($("doneTitle").textContent === "Stage 1 is recorded", "stage done moment: " + $("doneTitle").textContent + " / " + $("doneSub").textContent);
    S(`for (const d of DAYS) { const m = state.manifests[d.id] || (state.manifests[d.id] = emptyManifest(d)); for (const p of partsOf(d)) m.parts[p.id] = m.parts[p.id] || { takes: [{ n: 1, file: "x" }], keep: "x" }; }`);
    await S("openLibrary()"); ok($("cBig").textContent === "Every day is recorded" && doc.querySelectorAll(".stage.closed").length === 8, "whole course done; finished stages folded (stage 1 left open)");
    S("state.day = DAYS[90]"); await S("dayDone()"); ok($("doneTitle").textContent === TITLE + " is all recorded", "course done moment: " + $("doneSub").textContent);
  }
  const m = JSON.parse(new TextDecoder().decode(all[`${folder}manifest.json`].data));
  const shape = { zip: zipName, names, manifestKeys: Object.keys(m).sort(), takeKeys: Object.keys(Object.values(m.parts)[0].takes[0]).sort(),
    keeps: Object.fromEntries(Object.entries(m.parts).map(([k, e]) => [k, e.keep])) };
  fs.writeFileSync(outPath, JSON.stringify(shape, null, 1));
  results.push(`finished: ${zipName} with ${names.length} files`);
  console.log(results.join("\n"));
  process.exit(process.exitCode || 0);
})().catch((e) => { console.log(results.join("\n")); console.error("ERROR", e); process.exit(1); });
