// The director's view: changes to a cartridge, line by line, and what they mean for recordings.
// Part 1 runs director.js on the real cartridges (a long course from $SACRISTY_FIXTURES, and the example) in Node.
// Part 2 drives Sacristan.html in jsdom on a copy of the example with made-up takes, in an in-memory Sacristy.
// Usage (needs jsdom): cp ../lib.js . && SACRISTY_LAME_STUB=1 python3 ../build.py /tmp/S.html && node director.test.js /tmp/S.html
const fs = require("fs"), path = require("path");
const C = require("../cartridge.js"), D = require("../director.js");
const REPO = path.join(__dirname, "..", "..", "..");
const FIX = process.env.SACRISTY_FIXTURES || `${__dirname}/fixtures`;   // a long course (course) and a Bible readings cartridge (readings)
const where = (c) => c === "example" ? `${REPO}/cartridges/example` : `${FIX}/${c}`;
const results = []; const ok = (c, msg) => { results.push((c ? "PASS " : "FAIL ") + msg); if (!c) process.exitCode = 1; };
const cartOf = (c) => C.settings(JSON.parse(fs.readFileSync(`${where(c)}/cartridge.json`, "utf8")));
const scriptsOf = (c) => fs.readFileSync(`${where(c)}/Source/scripts.txt`, "utf8");
const diff = (a, b) => { const x = a.split("\n"), y = b.split("\n"); let n = 0; for (let i = 0; i < Math.max(x.length, y.length); i++) if (x[i] !== y[i]) n++; return n; };

{
  const old = Array.from({length: 99}, (_, i) => ({id: "D" + String(i + 1).padStart(2, "0")}));
  const next = Array.from({length: 100}, (_, i) => ({id: "D" + String(i + 1).padStart(3, "0")}));
  const ids = D.stepIds(old, next, [null, ...old.map((_, i) => i)]);
  ok(ids.D100 === "D99" && ids.D002 === "D01" && ids.D001.startsWith("step-"), "identities survive insertion and wider numbering");
  const after = D.stepIds(next, old, old.map((_,i) => 98-i), ids);
  ok(after.D01 === "D98" && after.D99 === ids.D001, "identities survive removal and reorder");
}
/* ---------- part 1: director.js ---------- */
// Sacristan uses Verger's own page converter, from the verger submodule (git submodule update --init)
const PAGES = `${REPO}/verger/tools/pages.js`;
ok(fs.existsSync(PAGES), "Verger's page converter is there (verger submodule)");
for (const c of ["course", "example"]) {
  const cart = cartOf(c), t = scriptsOf(c), data = C.build(cart, t), doc = D.scan(t);
  // the scan agrees with the reader, step by step and part by part
  let same = doc.days.length === data.days.length;
  doc.days.forEach((d, i) => d.items.forEach((it, k) => { const x = data.days[i].items[k]; if (!x || it.t !== x.t || it.t === "part" && it.lines.map((j) => doc.lines[j]).join("\n") !== D.partText(x)) same = false; }));
  ok(same, `${c}: the director reads every step, bell, pause and part where the reader does`);
  // saving what's already there changes nothing, anywhere
  let still = D.renumber(t, cart) === t;
  data.days.forEach((d, i) => {
    for (const k of D.FIELDS) if (d[k] && (k !== "reflect" || d.reflect.length)) still = still && D.setField(t, i, k, k === "reflect" ? d.reflect : d[k]).text === t;
    for (const p of d.items.filter((x) => x.t === "part")) still = still && D.setPart(t, i, p.p, D.partText(p)).text === t;
    still = still && D.setHeading(t, i, {}).text === t && D.setList(t, i, "note", d.notes).text === t;
  });
  ok(still, `${c}: saving any piece unchanged leaves scripts.txt byte for byte the same`);
}
{
  const cart = cartOf("course"), t = scriptsOf("course"), data = C.build(cart, t);
  const r = D.setField(t, 5, "aim", "A new aim for this day.");
  const d2 = C.build(cart, r.text);
  ok(diff(t, r.text) === 1, "changing one aim changes one line of the long course");
  ok(d2.days.every((d, i) => i === 5 ? d.version !== data.days[i].version : d.version === data.days[i].version), "only that day's script version changes; the other 90 stay as they are");
  const p = D.setPart(t, 7, 2, D.partText(data.days[7].items.filter((x) => x.t === "part")[1]) + " One more sentence.");
  ok(diff(t, p.text) === 1 && C.build(cart, p.text).days[7].parts === data.days[7].parts, "new words for one part change only its line");
  const ins = D.insertDay(t, cart, 10, D.newDayLines(cart, { group: "Stage 1: Arriving", minutes: 2 }));
  const back = D.removeDay(ins.text, cart, 10);
  ok(back.text === t, "adding a day and taking it out again gives back the same file");
  const dIns = C.build(cart, ins.text);
  ok(dIns.days.length === 92 && dIns.days[10].n === 10 && dIns.days[11].n === 11 && dIns.days[11].theme === data.days[10].theme && C.check(dIns).err.length === 0, "a day added before Day 10 becomes Day 10, and the old Day 10 is Day 11");
  ok(ins.follow[10] === null && ins.follow[11] === 10 && ins.follow[9] === 9, "the change says which old day each day was");
  const mv = D.moveDay(t, cart, 4, 5), mvBack = D.moveDay(mv.text, cart, 5, 4);
  ok(mvBack.text === t && C.build(cart, mv.text).days[5].theme === data.days[4].theme && C.build(cart, mv.text).days[5].n === 5, "moving a day later and back gives the same file");
  const stage2 = data.days.findIndex((d) => d.stage === 2);
  const g = D.setHeading(t, stage2, { group: "Stage 2: Changed" });
  ok(diff(t, g.text) === 1, "a heading change touches its own heading only");
}
{ // what changes mean for recordings
  const cart = cartOf("example"), t = scriptsOf("example"), data = C.build(cart, t), d = data.days[2];
  const parts = d.items.filter((x) => x.t === "part");
  const m = { id: d.id, folder: d.folder, scriptVersion: d.version, finishedAt: "2026-12-01", finished: 1, parts: {} };
  for (const p of parts) m.parts[p.id] = { takes: [{ n: 1, file: `${p.id}-T01.flac` }], keep: `${p.id}-T01.flac` };
  // new words for part 2
  const r1 = D.setPart(t, 2, 2, "Today, rest your attention on your breath, as it comes and goes.");
  const pl1 = D.plan(data.days, C.build(cart, r1.text).days, r1.follow, { [d.id]: m });
  const m1 = pl1.changes[0].manifest;
  ok(pl1.changes.length === 1 && m1.parts[parts[1].id].keep === null && m1.parts[parts[1].id].changed && m1.parts[parts[0].id].keep && m1.parts[parts[2].id].keep, "new words for part 2: part 2 is to record again, parts 1 and 3 keep their takes");
  ok(m1.parts[parts[1].id].takes.length === 1 && m1.finishedAt === null && pl1.changes[0].files.length === 0, "its old take stays beside it, and the day is to finish again");
  // a pause added inside part 1 splits it: part 1's words change, the old part 2 and 3 become 3 and 4 and keep their takes
  const p1 = D.partText(parts[0]).split("\n"), r2 = D.setPart(t, 2, 1, [p1[0], "~ 0:05", ...p1.slice(1)].join("\n"));
  const nd = C.build(cart, r2.text).days[2], pl2 = D.plan(data.days, C.build(cart, r2.text).days, r2.follow, { [d.id]: m }), m2 = pl2.changes[0].manifest;
  ok(nd.parts === parts.length + 1 && m2.parts[`${d.id}-P04`].keep === `${d.id}-P04-T01.flac` && m2.parts[`${d.id}-P03`].keep === `${d.id}-P03-T01.flac`, "a pause splitting part 1: the later parts keep their takes under their new numbers");
  ok(pl2.changes[0].files.some(([a, b]) => a === `${parts[2].id}-T01.flac` && b === `${d.id}-P04-T01.flac`), "their take files are renamed to match, so a new take can't land on an old one");
  ok(!m2.parts[`${d.id}-P02`] || !m2.parts[`${d.id}-P02`].keep, "the new part 2 has nothing kept");
  const titleOnly = D.setHeading(t, 2, {theme:"A new title"});
  const renamed = D.plan(data.days,C.build(cart,titleOnly.text).days,titleOnly.follow,{[d.id]:m}).changes[0];
  ok(!renamed.manifest.finishedAt && renamed.again.length === 0 && renamed.manifest.parts[parts[0].id].keep === m.parts[parts[0].id].keep, "changing only the heading keeps the recording but rebuilds its named and tagged MP3");
  // unchanged day: nothing to do
  const r3 = D.setField(t, 2, "aim", "Another aim.");
  ok(D.plan(data.days, C.build(cart, r3.text).days, r3.follow, { [d.id]: m }).changes.length === 0, "a new aim leaves the recordings alone (only the cartridge needs updating)");
  // moving it renumbers: folders and ids follow
  const r4 = D.moveDay(t, cart, 2, 1), pl4 = D.plan(data.days, C.build(cart, r4.text).days, r4.follow, { [d.id]: m });
  const c4 = pl4.changes.find((x) => x.old.id === d.id);
  ok(c4 && c4.to.endsWith("/D01") && c4.manifest.id.endsWith("-D01") && Object.keys(c4.manifest.parts).every((k) => k.includes("-D01-")) && c4.mp3, "moving Day 2 earlier: its takes, ids and MP3 go with it as Day 1");
  ok(D.moveOrder([{ from: "a", to: "b" }, { from: "b", to: "a" }], []).length === 3, "two days trading places go through a spare folder");
}
{ // a whole scripts.txt brought in from elsewhere: steps follow by id, recordings follow their words
  const cart = cartOf("example"), t = scriptsOf("example"), data = C.build(cart, t), d = data.days[2];
  const parts = d.items.filter((x) => x.t === "part");
  const m = { id: d.id, folder: d.folder, scriptVersion: d.version, finishedAt: "2026-12-01", finished: 1, parts: {} };
  for (const p of parts) m.parts[p.id] = { takes: [{ n: 1, file: `${p.id}-T01.flac` }], keep: `${p.id}-T01.flac` };
  const edited = t.replace("Two minutes. Begin.\n~ 2:00", "Two minutes. Begin.\n~ 1:00\nIf you've wandered, come back.\n~ 0:57")
    .replace("@aim Know what the next three days ask of you.", "@aim Know what the next three days ask of you, and why.")
    .replace("Carry this into your day: the next breath", "Carry this with you: the next breath");
  const b = D.bringIn(data.days, C.build(cart, edited).days, { [d.id]: m });
  const r2 = b.rows.find((r) => r.step.id === d.id), r0 = b.rows.find((r) => r.step.n === 0);
  ok(b.rows.length === 2 && r0 && r0.kind === "changed" && !r0.recorded && !r0.sound, "bringing in a file: an aim changed on an unrecorded step is listed as words only");
  ok(r2 && r2.recorded && r2.sound && r2.toRecord === 2 && r2.again === 1 && r2.aside === 0, "the recorded day lists its new part and the part with new words: 2 to record, 1 of them new words");
  const c = b.plan.changes[0], np = C.build(cart, edited).days[2].items.filter((x) => x.t === "part");
  ok(np.length === 5 && c.manifest.parts[np[1].id].keep && !(c.manifest.parts[np[2].id] || {}).keep && c.manifest.parts[np[3].id].keep === `${np[3].id}-T01.flac` && c.manifest.parts[np[4].id].keep === null && c.files.some(([a, x]) => a === `${parts[2].id}-T01.flac` && x === `${np[3].id}-T01.flac`), "parts after the new one keep their takes under their new numbers");
  ok(D.bringIn(data.days, data.days, { [d.id]: m }).rows.length === 0, "the same file again changes nothing");
  const fewer = C.build(cart, t.split("\n=== DAY 2")[0].trimEnd() + "\n");
  const gone = D.bringIn(data.days, fewer.days, { [d.id]: m }).rows;
  ok(gone.length === 1 && gone[0].kind === "gone" && gone[0].recorded, "a recorded day missing from the file is listed as gone, with its recordings");
}
{ // a new cartridge, days to read, and pages
  const made0 = D.newCartridge({ title: "Morning Walks", step: "Session", group: "Week", pace: "daily" }), made = { ...made0, cart: C.settings(made0.cart) };
  const data = C.build(made.cart, made.scripts);
  ok(made.cart.code === "MW" && made.cart.words.steps === "Sessions" && data.days.length === 1 && data.days[0].label === "SESSION 1" && C.check(data).err.length === 0, "a new cartridge starts with one session that checks out");
  let threw = ""; try { D.newCartridge({ title: "X", step: "Part" }); } catch (e) { threw = e.message; }
  ok(/taken/.test(threw), "“Part” is refused as a step word: " + threw);
  const r = D.insertDay(made.scripts, made.cart, 1, D.newDayLines(made.cart, { group: "Week 1: First week", read: true, minutes: 0 }));
  const d2 = C.build(made.cart, r.text);
  const man = C.manifest(made.cart, d2, null, null, "2026-01-01");
  ok(d2.days[1].parts === 0 && C.check(d2).err.length === 0 && !man.steps[1].audio && man.steps[1].blocks[0].t === "p", "a session to read: no recording, its words on the step, and it checks out");
  const withPage = D.setList(made.scripts, 0, "page", ["Map.md | after"]);
  const dp = C.build(made.cart, withPage.text);
  const P = require(PAGES), pages = { "Map.md": P.fromFile("pages/Map.md", "# The map\n\nGo left.\n\n![Trail](trail.png)\n") };
  const m2 = C.manifest(made.cart, dp, null, null, "2026-01-01", pages), pn = m2.steps[0].panels.find((p) => p.id === "page-1");
  ok(pn && pn.after && pn.title === "The map" && pn.blocks.some((b) => b.t === "image" && b.src === "pages/trail.png"), "a page marked after opens when it ends, with its picture from Source/pages");
}

{ // the words it uses, changed after it's made: headings follow, ids and folders don't move
  const raw = JSON.parse(fs.readFileSync(`${where("example")}/cartridge.json`, "utf8")), t = scriptsOf("example"), cart = C.settings(raw);
  const was = C.build(cart, t).days;
  const ck = D.wordsCheck({ step: "Session", group: "Part" });
  ok(ck.words && ck.words.steps === "Sessions" && ck.words.groups === "Parts", "plurals fill themselves in when left empty");
  ok(/one word each/.test(D.wordsCheck({ step: "Quiet day", group: "Part" }).why || "") && /different/.test(D.wordsCheck({ step: "Part", group: "part" }).why || ""), "a step or group of two words, or the same word for both, is refused");
  const raw2 = D.withWords(raw, ck.words), r = D.renameWords(t, cart, ck.words), now = C.build(C.settings(raw2), r.text).days;
  ok(raw2.words.step === "Session" && raw2.idLetters && raw2.idLetters.step === "D" && raw2.idLetters.group === "W", "cartridge.json keeps the letters its ids were made with: " + JSON.stringify(raw2.idLetters));
  ok(/^=== SESSION 1 \| Arriving \| Part 1: Beginning \| 2$/m.test(r.text) && /^=== BEFORE DAY 1 \| How this works \| Orientation \| 1$/m.test(r.text) && diff(t, r.text) === was.filter((d) => d.n > 0).length,
    "each step's heading takes the new words in its own capitals, and nothing else in the file changes");
  ok(now.length === was.length && now.every((d, i) => d.id === was[i].id && d.folder === was[i].folder && d.version === was[i].version && d.parts === was[i].parts) && now[1].title === "Session 1",
    "every step keeps its id, folder and version, so no recording moves and nothing needs recording again: " + now.map((d) => d.id).join(","));
  ok(C.check(C.build(C.settings(raw2), r.text)).err.length === 0, "the renamed cartridge checks out");
  const back = D.withWords(raw2, { step: "Day", steps: "Days", group: "Week", groups: "Weeks" });
  ok(!("idLetters" in back), "changing back to words with the same letters needs no kept letters");
}

/* ---------- part 2: the page ---------- */
const file = process.argv[2];
if (!file) { console.log(results.join("\n")); console.log("(give Sacristan.html to run the page too)"); return; }
const { JSDOM } = require("jsdom");
const html = fs.readFileSync(file, "utf8");
class FFile { constructor(name) { this.kind = "file"; this.name = name; this.data = new Uint8Array(0); }
  async createWritable() { const f = this; let buf = []; return { async write(d) { buf.push(d); }, async abort() { buf = []; }, async close() {
    const parts = []; for (const d of buf) parts.push(typeof d === "string" ? new TextEncoder().encode(d) : ArrayBuffer.isView(d) ? new Uint8Array(d.buffer, d.byteOffset, d.byteLength) : d instanceof ArrayBuffer ? new Uint8Array(d) : new Uint8Array(await d.arrayBuffer()));
    const n = parts.reduce((a, p) => a + p.length, 0); const o = new Uint8Array(n); let k = 0; for (const p of parts) { o.set(p, k); k += p.length; } f.data = o; } }; }
  async getFile() { const d = this.data; return { arrayBuffer: async () => d.buffer.slice(d.byteOffset, d.byteOffset + d.byteLength), size: d.length }; } }
class FDir { constructor(name) { this.kind = "directory"; this.name = name; this.e = new Map(); }
  async getDirectoryHandle(n, o = {}) { if (!this.e.has(n)) { if (!o.create) throw Object.assign(new Error("NotFound " + n), { name: "NotFoundError" }); this.e.set(n, new FDir(n)); } const h = this.e.get(n); if (h.kind !== "directory") throw new Error("TypeMismatch"); return h; }
  async getFileHandle(n, o = {}) { if (!this.e.has(n)) { if (!o.create) throw Object.assign(new Error("NotFound " + n), { name: "NotFoundError" }); this.e.set(n, new FFile(n)); } const h = this.e.get(n); if (h.kind !== "file") throw new Error("TypeMismatch"); return h; }
  async removeEntry(n) { if (!this.e.has(n)) throw Object.assign(new Error("NotFound " + n), { name: "NotFoundError" }); const h = this.e.get(n); if (h.kind === "directory" && h.e.size) throw new Error("InvalidModification"); this.e.delete(n); }
  async *entries() { yield* [...this.e.entries()]; }
  async queryPermission() { return "granted"; } async requestPermission() { return "granted"; } }
function walk(d, p = "") { const out = {}; for (const [k, v] of d.e) { if (v.kind === "file") out[p + k] = v; else Object.assign(out, walk(v, p + k + "/")); } return out; }
const text = (f) => new TextDecoder().decode(f.data);
const library = new FDir("Cartridges"), sources = new FDir("Sources"), root = new FDir("A Short Pause");
library.e.set("Sources", sources); sources.e.set(root.name, root);
(function copyIn(from, to) { for (const n of fs.readdirSync(from)) { const f = from + "/" + n;
  if (fs.statSync(f).isDirectory()) { const d = new FDir(n); to.e.set(n, d); copyIn(f, d); } else { const x = new FFile(n); x.data = new Uint8Array(fs.readFileSync(f)); to.e.set(n, x); } } })(`${REPO}/cartridges/example`, root);
const put = async (p, data) => { const parts = p.split("/"), n = parts.pop(); let d = root; for (const x of parts) d = await d.getDirectoryHandle(x, { create: true }); const f = await d.getFileHandle(n, { create: true }); f.data = typeof data === "string" ? new TextEncoder().encode(data) : data; };
const get = (p) => walk(root)[p];
let pickFolder = library;
const kvStore = {};

const dom = new JSDOM(html, { runScripts: "dangerously", pretendToBeVisual: true, url: "https://studio.local/", beforeParse(w) {
  w.showDirectoryPicker = async () => pickFolder;
  w.navigator.mediaDevices = { getUserMedia: async () => { throw new Error("no mic in this test"); }, enumerateDevices: async () => [] };
  w.AudioContext = class { constructor() { this.state = "running"; this.currentTime = 0; } async resume() {} createBuffer(c, n, sr) { return { length: n, duration: n / sr, copyToChannel() {}, getChannelData: () => new Float32Array(n) }; } createBufferSource() { return { connect() {}, start() {}, stop() {} }; } };
  w.TextEncoder = TextEncoder; w.TextDecoder = TextDecoder; w.scrollTo = () => {}; w.URL.createObjectURL = () => "blob:x"; w.URL.revokeObjectURL = () => {};
} });
const w = dom.window, doc = w.document, $ = (id) => doc.getElementById(id);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(f, what, ms = 4000) { const t0 = Date.now(); while (!f()) { if (Date.now() - t0 > ms) throw new Error("timeout: " + what); await sleep(5); } }
const S = (expr) => w.eval(expr);
const click = (el) => el.dispatchEvent(new w.MouseEvent("click", { bubbles: true }));
const byText = (sel, re) => [...doc.querySelectorAll(sel)].find((x) => re.test(x.textContent));
const settle = async () => { await sleep(30); await until(() => !S("dv.busy"), "saved", 8000); await sleep(30); };

(async () => {
  await sleep(50);
  // made-up recordings: Day 1 finished, Day 2 recorded, as Sacristan writes them
  const data = C.build(cartOf("example"), scriptsOf("example")), [d0, d1, d2] = data.days;
  const VERSION = S("Finish.VERSION");
  for (const [d, fin] of [[d1, true], [d2, false]]) {
    const m = { id: d.id, day: d.n, title: d.title, theme: d.theme, stage: d.stage, stageName: d.stageName, folder: d.folder, scriptVersion: d.version, parts: {}, finishedAt: fin ? "2026-12-10T10:00:00Z" : null };
    for (const p of d.items.filter((x) => x.t === "part")) { const f = `${p.id}-T01.flac`; m.parts[p.id] = { takes: [{ n: 1, file: f, session: "S1", at: "2026-12-10T09:00:00Z" }], keep: f }; await put(`takes/${d.folder}/${f}`, new Uint8Array([1, 2, 3, p.p])); }
    if (fin) { m.finished = 1; m.qc = { finishVersion: VERSION, redo: [], warnings: [], recording: { seconds: 60 } }; await put(`Finished/${d.folder.split("/")[0]}/${d.name}.mp3`, new Uint8Array([9, 9, 9])); }
    await put(`takes/${d.folder}/manifest.json`, JSON.stringify(m, null, 2));
  }
  const before = text(get("Source/scripts.txt"));

  // open Sacristy: the cartridge opens on its own page, This cartridge
  $("startBtn").click(); await until(() => S("state.screen") === "director", "director"); await sleep(30);
  ok(!$("newBtn").classList.contains("hidden"), "Home offers + New cartridge");
  ok(!!doc.querySelector("#dvSheet .olp .olp-phone .ph-tabs") && doc.querySelectorAll("#dvSheet .olp-place").length >= 1 && doc.querySelectorAll("#dvSheet .olp-er").length >= 1, "the cartridge's page opens on This cartridge: the phone beside the path, and an empty place as a quiet line");
  ok(doc.querySelector("#director .trail b").textContent === "A Short Pause" && doc.querySelectorAll("#dvRail .srow:not(.plain)").length === 3, "the cartridge's page is named by the cartridge, and lists every day of it, by week");
  const dots = [...doc.querySelectorAll("#dvRail .srow:not(.plain) .dot")].map((x) => x.className.replace("dot", "").replace("d-", "").trim());
  ok(dots[1] === "fin" && dots[2] === "rec" && dots[0] === "", "each day shows where it stands: finished, recorded, not recorded (" + dots.join(",") + ")");
  ok(/1 not finished yet/.test($("dvState").textContent) && byText("#dvState button.primary", /^Finish Day 2$/) && byText("#dvState button", /^Record Day 0|^Record Intro|^Record/), "the top says what's left to do, with Record beside it: " + $("dvState").textContent);
  await S('saveReview(DAYS[1], {note:"Recheck join", issue:true})');
  ok(!S("reviewed(DAYS[1])") && JSON.parse(text(get("takes/" + d1.folder + "/manifest.json"))).review.note === "Recheck join", "a private flag persists");
  await S("saveReview(DAYS[1], {issue:false,approved:true})");
  ok(S("reviewed(DAYS[1])"), "approved after review");
  ok(!S("reviewed(DAYS[1], {...state.manifests[DAYS[1].id], finishedAt:'later'})"), "a new render requires new approval");
  const original = get("takes/" + d1.folder + "/manifest.json"), bytes = original.data;
  original.data = new TextEncoder().encode("{");
  let refused = false;
  try { await S("readJSON(manPath(DAYS[1]),null)"); } catch { refused = true; }
  original.data = bytes;
  ok(refused, "an unreadable manifest cannot become an empty one");
  const mp3 = get("Finished/" + d1.folder.split("/")[0] + "/" + d1.name + ".mp3"), audio = mp3.data;
  mp3.data = new Uint8Array();
  refused = false;
  try { await S("buildDisc()"); } catch(e) { refused = /finish again/.test(e.message); }
  mp3.data = audio;
  ok(refused, "a missing finished recording stops the pack");
  // Help, at the foot of the list: how this screen works and the questions, the days unchanged
  click([...doc.querySelectorAll("#dvRail .srow.plain")].find((r) => r.textContent === "Help")); await sleep(20);
  ok(doc.querySelector("#dvSheet h1").textContent === "Help" && byText("#dvSheet .sl .name", /The screen/) && doc.querySelectorAll("#dvSheet .hp-q").length >= 4 && !byText("#dvSheet .hp-q summary", /join this cartridge/), "Help says how this screen works, with the questions that fit it");
  ok(doc.querySelectorAll("#dvRail .srow:not(.plain)").length === 3 && !doc.querySelector("#dvRail .srow:not(.plain).on"), "the days stay listed, none lit while Help is open");

  // Day 2, part 2: new words
  click([...doc.querySelectorAll("#dvRail .srow:not(.plain)")][2]); await sleep(20);
  ok(doc.querySelector("#dvSheet h1").textContent.startsWith("Breathing") && byText("#dvSheet .sl .name", /What you read/) && byText("#dvSheet .sl .name", /What they get with it/) && byText("#dvSheet .headrow button", /Record/), "a day shows what it's for, what you read, what they get with it, and for you only, with Record at its top");
  const p2 = data.days[2].items.filter((x) => x.t === "part")[1];
  S(`dv.edit = ${JSON.stringify(p2.id)}; dvRender();`); await sleep(20);
  const ta = doc.querySelector("#dvSheet .part.editing textarea");
  ok(ta && /recorded/.test(doc.querySelector("#dvSheet .part.editing .ednote").textContent), "editing a recorded part says it will need recording again");
  ta.value = "Today, rest your attention on your breath. Just notice it, coming in and going out.\nWhen your mind wanders, and it will, come back to the next breath.\nTwo minutes. Begin.";
  ta.dispatchEvent(new w.Event("input"));
  ok(S("dvDirty()") && S("navBusy()").includes("Save"), "a changed recorded part is protected from Back");
  const leave = new w.Event("beforeunload", {cancelable:true});
  w.dispatchEvent(leave);
  ok(leave.defaultPrevented, "reload warns before abandoning edited words");
  ok(/Checks out · \d+ words/.test(doc.querySelector("#dvSheet .part.editing .edcheck").textContent), "the box checks as you type: " + doc.querySelector("#dvSheet .part.editing .edcheck").textContent);
  click(byText("#dvSheet .part.editing button", /^Save$/)); await settle();
  const after = text(get("Source/scripts.txt"));
  ok(diff(before, after) === 1, "saving changed one line of scripts.txt");
  ok(Object.keys(walk(root)).some((k) => k.startsWith("Source/Older versions/scripts ") && text(walk(root)[k]) === before), "the earlier scripts.txt is kept in Source › Older versions");
  const m2 = JSON.parse(text(get(`takes/${d2.folder}/manifest.json`)));
  ok(m2.parts[p2.id].keep === null && m2.parts[p2.id].changed && m2.parts[`${d2.id}-P01`].keep, "part 2 is to record again; part 1 keeps its take");
  ok(/1 part to record again/.test($("dvState").textContent) && byText("#dvState button", /Record it/), "the top bar says so, with Record it: " + $("dvState").textContent);
  ok(S("dayStatus(DAYS[2]).label") === "3 of 4 parts", "Days shows 3 of 4 parts, so recording picks up at part 2: " + S("dayStatus(DAYS[2]).label"));

  // an aim on the finished day: no recording changes, the cartridge needs updating
  click([...doc.querySelectorAll("#dvRail .srow:not(.plain)")][1]); await sleep(20);
  S(`dv.edit = "aim"; dvRender();`); await sleep(20);
  const at = doc.querySelector("#dvSheet .piece.editing textarea"); at.value = "Sit down, and stay for one whole minute."; at.dispatchEvent(new w.Event("input"));
  click(byText("#dvSheet .piece.editing button", /^Save$/)); await settle();
  const m1 = JSON.parse(text(get(`takes/${d1.folder}/manifest.json`)));
  ok(m1.finishedAt && S("dayStatus(DAYS[1]).label") === "Finished" && S("DISC.steps[1].aim") === "Sit down, and stay for one whole minute.", "a new aim keeps the finished day finished; the cartridge carries the new aim");

  // a check that fails: nothing written
  const now1 = text(get("Source/scripts.txt"));
  const why = await S(`dvApply((t) => Director.setSilence(t, 1, 2, 17))`);
  ok(why === "" && text(get("Source/scripts.txt")) !== now1 && S("DAYS[1].items[2].s") === 17, "a silence can be made longer: " + why);
  const r = await S(`dvApply((t) => { const d = Director.scan(t).days[1], L = Director.scan(t).lines.slice(); L.splice(d.items[2].lines[0] + 1, 0, "~ 0:05"); return { text: L.join("\\n"), follow: DAYS.map((_, i) => i) }; })`);
  ok(/two silences in a row/.test(r), "a change that breaks the check isn't saved, and says why: " + r);

  // move Day 2 earlier: it becomes Day 1, its takes and MP3 go with it
  const beforeMove = text(get("Source/scripts.txt"));
  S(`dv.di = 2; dvAsk({ kind: "move", from: 2, to: 1 })`); await sleep(20);
  ok(/renumbered/.test(doc.querySelector("#dvSheet .askbox").textContent), "moving says what renumbers: " + doc.querySelector("#dvSheet .askbox p").textContent);
  click(byText("#dvSheet .askbox button", /Move it/)); await settle();
  const mA = JSON.parse(text(get(`takes/${d1.folder}/manifest.json`))), mB = JSON.parse(text(get(`takes/${d2.folder}/manifest.json`)));
  ok(S("CART.stepIds[DAYS[1].id]") === d2.id && S("CART.stepIds[DAYS[2].id]") === d1.id, "published ids follow the lesson across the edit");
  ok(mA.theme === "Breathing" && mA.id === d1.id && mB.theme === "Arriving" && mB.id === d2.id, "the two days traded numbers, and each took its takes along");
  ok(Object.keys(mA.parts).every((k) => k.startsWith(d1.id)) && mA.parts[`${d1.id}-P01`].keep === `${d1.id}-P01-T01.flac` && get(`takes/${d1.folder}/${d1.id}-P01-T01.flac`).data[3] === 1, "the takes now carry their new day's numbers");
  ok(!Object.keys(walk(root)).some((k) => k.includes(".moving")) && get(`Finished/${d2.folder.split("/")[0]}/${d2.id}_Arriving.mp3`), "nothing left halfway, and the finished MP3 moved with its day");
  ok(mB.finishedAt === null && /finish again/i.test(S("dayStatus(DAYS[2]).label")) && !Object.values(mB.parts).some((p) => !p.keep), "the moved finished day is to finish again, with nothing to record again: " + S("dayStatus(DAYS[2]).label"));
  ok(diff(beforeMove, text(get("Source/scripts.txt"))) >= 2, "scripts.txt has the two days in their new order");

  // add a day to read after the last one
  // with a real click on the rail's link, as in Chrome: a page of its own, the new day lit where it will go
  click(byText("#dvRail a.add", /Add a day/)); await sleep(20);
  ok(doc.querySelector("#dvSheet h1").textContent === "A new day" && /as Day 3\./.test(doc.querySelector("#dvSheet .meta").textContent) && doc.querySelector("#dvRail .srow.on.dv-new") && !byText("#dvRail a.add", /Add a day/), "+ Add a day opens a page of its own, the new day lit in the rail where it goes: " + doc.querySelector("#dvSheet .meta").textContent);
  click(byText("#dvSheet button", /^Cancel$/)); await sleep(20);
  ok(S("DAYS.length") === 3 && !doc.querySelector("#dvRail .dv-new") && byText("#dvRail a.add", /Add a day/), "Cancel leaves it as it was");
  click(byText("#dvRail a.add", /Add a day/)); await sleep(20);
  click(byText("#dvSheet .dv-kind", /to read/)); await settle();
  ok(S("DAYS.length") === 4 && S("DAYS[3].parts") === 0 && S("DAYS[3].n") === 3 && S("DISC.steps[3].blocks.length") === 1 && !S("DISC.steps[3].audio"), "a day to read is added as Day 3, with its words on the step and nothing to record");
  ok(S("dvDay().id") === S("DAYS[3].id") && doc.querySelector("#dvSheet .read.editing textarea"), "it opens with its words ready to write");
  const rt = doc.querySelector("#dvSheet .read.editing textarea"); rt.value = "First paragraph to read.\n\nSecond paragraph, after a blank line."; rt.dispatchEvent(new w.Event("input"));
  click(byText("#dvSheet .read.editing button", /^Save$/)); await settle();
  ok(S("DISC.steps[3].blocks.length") === 2 && S("progress().total") === 3 && S("dayStatus(DAYS[3]).label") === "To read", "its paragraphs are on the step; Days counts only what there is to record");

  // a page of its own, opening when the recording ends, with a picture: written in the one page editor
  const addPic = async (name, bytes) => { const fi = doc.querySelector("#dvSheet .pe-addpic input"); Object.defineProperty(fi, "files", { value: [new File([bytes], name, { type: "image/png" })], configurable: true }); fi.dispatchEvent(new w.Event("change")); await sleep(80); };
  const peRows = () => [...doc.querySelectorAll("#dvSheet .pe-b")];
  const peType = (k, v) => { const ta = peRows()[k].querySelector("textarea"); ta.value = v; ta.dispatchEvent(new w.Event("input")); };
  const peAdd = (label) => click(byText("#dvSheet .pe-add button", new RegExp("^\\+ " + label + "$")));
  S(`dv.di = 1; dv.edit = "page+"; dvRender();`); await sleep(60);
  ok(doc.querySelector("#dvSheet .pe .phone") && peRows().length === 1, "a new page opens in the page editor, one paragraph to write and the phone beside it");
  doc.querySelector("#dvSheet .pe input.dv-input").value = "How to sit";
  const kind0 = peRows()[0].querySelector("select"); kind0.value = "h"; kind0.dispatchEvent(new w.Event("change"));
  peType(0, "Your back");
  peAdd("Paragraph"); peType(1, "Straight, not stiff.");
  peAdd("List"); peType(2, "Feet flat\nHands resting");
  await addPic("chair.png", new Uint8Array([137, 80, 78, 71]));
  const cap = peRows()[3].querySelector(".pe-pic input"); cap.value = "A plain chair"; cap.dispatchEvent(new w.Event("input"));
  ok(/Your back/.test(doc.querySelector("#dvSheet .phone").textContent) && /A plain chair/.test(doc.querySelector("#dvSheet .phone").textContent), "the phone shows the page as it's written, the picture's line under it");
  doc.querySelector("#dvSheet .pe .dv-check input").checked = true;
  click(byText("#dvSheet .pe .edrow button", /^Save$/)); await settle();
  const step3 = S("DISC.steps[1]"), pg = step3.panels.find((p) => p.id === "page-1"), q = step3.panels.find((p) => p.id === "after");
  ok(get("Source/pages/How to sit.md") && get("Source/pages/chair.png") && pg && pg.title === "How to sit" && pg.after && q && !q.after, "the page is saved in Source/pages with its picture, and opens when the recording ends; the questions stay a row");
  ok(pg.blocks.map((b) => b.t).join(",") === "h,p,ul,image" && pg.blocks[3].caption === "A plain chair", "it becomes Verger's own blocks, the picture with its line: " + pg.blocks.map((b) => b.t).join(","));
  ok(/!\[A plain chair\]\(chair\.png "A plain chair"\)/.test(text(get("Source/pages/How to sit.md"))), "and stays a plain Markdown file anyone can open: " + text(get("Source/pages/How to sit.md")).split("\n").pop());

  // a library page made from nothing: the cartridge gets its library file
  const hadLib = !!JSON.parse(text(get("cartridge.json"))).library;
  S(`dvGo({ lib: "+" })`); await sleep(60);
  doc.querySelector("#dvSheet .pe input.dv-input").value = "Grace before meals";
  const k1 = peRows()[0].querySelector("select"); k1.value = "prayer"; k1.dispatchEvent(new w.Event("change"));
  peType(0, "Bless us, O Lord, and these thy gifts.");
  await addPic("lamp.png", new Uint8Array([137, 80, 78, 71, 9]));
  click(byText("#dvSheet .pe .edrow button", /^Save$/)); await settle();
  const libPath = JSON.parse(text(get("cartridge.json"))).library, lib = libPath && JSON.parse(text(get(libPath)));
  const grace = lib && lib.find((x) => x.title === "Grace before meals");
  ok(grace && grace.id === "grace-before-meals" && grace.blocks.map((b) => b.t).join(",") === "prayer,image" && S("DISC.library").some((x) => x.id === "grace-before-meals"),
    `a library page written by hand is saved${hadLib ? "" : ", with a library file named in cartridge.json"}, and the rail lists it`);
  ok(byText("#dvRail .srow", /Grace before meals/), "its row is in the rail");
  S(`dvGo({ lib: "grace-before-meals" })`); await sleep(40);
  click(byText("#dvSheet button", /Edit this page/)); await sleep(60);
  ok(peRows().length === 2 && peRows()[0].querySelector("select").value === "prayer", "Edit this page opens it again, block by block");
  S(`dvGo({})`); await sleep(20);

  // the cartridge itself: whether listeners can drag the circle
  S(`dv.cartSheet = true; dv.edit = null; dvRender()`); await sleep(20);
  const seekRow = () => [...doc.querySelectorAll("#dvSheet .r")].find((r) => /Moving through/.test(r.textContent));
  ok(seekRow() && /Free to move/.test(seekRow().textContent), "an any-pace cartridge is free to move by default: " + (seekRow() && seekRow().querySelector(".v").textContent));
  S(`dv.edit = "seek"; dvRender()`); await sleep(20);
  const sel = seekRow().querySelector("select"); sel.value = "nowhere"; sel.dispatchEvent(new w.Event("change"));
  ok(/first listen can.t be dragged/.test(seekRow().querySelector(".tip").textContent), "the choice says what it means");
  click(byText("#dvSheet .r.open button", /^Save$/)); await settle();
  ok(JSON.parse(text(walk(root)["cartridge.json"])).seek === "nowhere" && /Heard straight through/.test(seekRow().textContent), "Heard straight through is written to cartridge.json");
  S(`dv.cartSheet = false; dv.edit = null; dvRender()`); await sleep(20);

  // update the cartridge: verger.json with the page's picture inside
  await until(() => byText("#dvState button", /Update the cartridge|Finish|Record/), "state button");
  await S("buildDisc()");
  const zip = walk(library)["A Short Pause.verger.zip"], zs = Buffer.from(zip.data).toString("latin1");
  ok(zs.includes("pages/chair.png") && zs.includes("pages/lamp.png") && zs.includes("verger.json"), "the packed cartridge carries the pictures on its pages, library pages too");
  ok(S("DISC.seek") === "nowhere", "and the cartridge tells Verger it's heard straight through");

  // Pictures on a course: one for each week, shown in the circle while each of its days plays
  ok(!zs.includes("pictures/"), "with no pictures chosen, the course packs as before");
  const prow = [...doc.querySelectorAll("#dvRail .srow")].find((r) => r.textContent === "Pictures");
  ok(!!prow, "the course's rail has a Pictures row");
  click(prow); await until(() => !!$("picCopy"), "the Pictures page");
  const weeks = S("DISC.groups.map((g) => g.title)");
  ok(weeks.length >= 1 && doc.querySelectorAll("#dvSheet .pic-card").length === weeks.length + 1 && /A picture for each week/i.test($("dvSheet").textContent) && !/top of its page/.test($("dvSheet").textContent), "a card for the cartridge and each week, and no page picture promised: " + weeks.join(", "));
  const sig0 = S("dvSig()");
  const pid = S("Pictures.idOf({ for: " + JSON.stringify(weeks[0]) + " })");
  await put("Source/pictures.tsv", S("Pictures.HEAD") + `${weeks[0]}\tStill Water\tFile:Still.jpg\tQuiet.\tA. Painter\t1880\tPublic domain\thttps://commons.wikimedia.org/wiki/File:Still.jpg\n`);
  await put(`Source/Pictures/${pid}.jpg`, new Uint8Array([1, 2, 3])); await put(`Source/Pictures/${pid}-square.jpg`, new Uint8Array([4, 5]));
  S("picReset(); dv.pics = true; dvRender()"); await until(() => doc.querySelector("#dvSheet .pic-card") && /1 of/.test($("dvSheet").textContent), "pictures read");
  await sleep(30);
  ok(S("dvSig()") !== sig0, "a new picture means the cartridge needs updating");
  await S("buildDisc()");
  const zp = walk(library)["A Short Pause.verger.zip"], zps = Buffer.from(zp.data).toString("latin1");
  ok(zps.includes(`pictures/${pid}.jpg`) && zps.includes(`pictures/${pid}-square.jpg`), "the packed course carries the week's picture and its square");
  ok(S("DISC.groups[0].picture") === undefined && S("DISC.steps.every((s) => !s.picture)"), "packing leaves the course's own data as it was");
  await put("Source/pictures.tsv", ""); S("picReset(); dv.pics = false; dvRender()"); await sleep(30);

  // remove the day to read; remove the recorded Day 3: its takes are set aside
  S(`dv.di = 3; dvAsk({ kind: "remove", di: 3 })`); await sleep(20); click(byText("#dvSheet .askbox button", /Remove it/)); await settle();
  ok(S("DAYS.length") === 3, "a day can be removed");
  // an edit that stops partway (the laptop sleeps mid-move): the cartridge won't open, Home offers Undo, and Undo puts
  // every file back exactly as it was. Removing Day 1 moves Day 2's recordings into Day 1's folder, so moves cross.
  const snap = () => Object.fromEntries(Object.entries(walk(root)).map(([k, f]) => [k, Buffer.from(f.data).toString("base64")]));
  const changed = (a, b) => Object.keys(b).filter((k) => !(k in a) && !k.startsWith("Source/Older versions/")).concat(Object.keys(a).filter((k) => b[k] !== a[k]));
  for (const [when, cut] of [["while moving recordings aside", "/\\.moving /.test(b)"], ["while putting them in place", "!/\\.moving /.test(b)"], ["after every file had moved", "false"]]) {
    const was = snap();
    S(`window.__n = 0; window.__one = dvMoveOne; dvMoveOne = async (a, b) => { if (${cut} && ++window.__n === 3) throw Error("power cut"); return window.__one(a, b); }`);
    if (cut === "false") S(`window.__reload = dvReload; dvReload = async () => { dvReload = window.__reload; throw Error("power cut"); }`);
    S(`dv.di = 1; dvGo({}); dvAsk({ kind: "remove", di: 1 })`); await sleep(20); click(byText("#dvSheet .askbox button", /Remove it/)); await settle();
    S(`dvMoveOne = window.__one`);
    const mark = get("pending-edit.json") && JSON.parse(text(get("pending-edit.json")));
    ok(mark && mark.moves.length >= 4 && mark.moves.some(([a]) => mark.moves.some(([, , b]) => b === a)) && changed(was, snap()).length > 0, `an edit stopped ${when} leaves its marker, with recordings half moved`);
    ok(await S(`openCartridge(state.root)`) === false && byText("#cartErr button", /^Undo the edit$/) && /stopped before it finished/.test($("cartErr").textContent), "the cartridge won't open, and says why, with Undo the edit");
    click(byText("#cartErr button", /^Undo the edit$/));
    await until(() => !get("pending-edit.json") && S("state.screen") === "director", "undone and open", 8000); await sleep(50);
    const left = changed(was, snap());
    ok(left.length === 0 && S("DAYS.length") === 3, `Undo puts every file back as it was before the edit${left.length ? ": " + left.join(", ") : ""}`);
  }
  await put("pending-edit.json", "{}");
  let older = "";
  try { await S("dvUndoStopped()"); } catch (e) { older = e.message; }
  ok(/can't be undone here/.test(older) && get("pending-edit.json"), "a marker from before Undo existed is left alone, and points to the backup");
  await S(`state.root.removeEntry("pending-edit.json")`);
  S(`dvGo({})`); await sleep(20);

  S(`dv.di = 2; dvAsk({ kind: "remove", di: 2 })`); await sleep(20); click(byText("#dvSheet .askbox button", /Remove it/)); await settle();
  const aside = Object.keys(walk(root)).filter((k) => k.startsWith("takes/Set aside/"));
  ok(S("DAYS.length") === 2 && aside.some((k) => k.endsWith("manifest.json")) && aside.filter((k) => k.endsWith(".flac")).length >= 2, "removing a recorded day sets its takes aside, nothing deleted: " + aside.length + " files");

  // bring in a scripts.txt edited elsewhere: a look first, then saved, recordings following their words
  click([...doc.querySelectorAll("#dvRail .srow.plain")].find((r) => r.textContent === "Write with AI or import")); await sleep(20);
  const railRows = [...doc.querySelectorAll("#dvRail .srow")].map((r) => r.textContent);
  ok(doc.querySelector("#dvSheet h1").textContent === "Write with AI or import" && railRows.slice(0, 3).join("|") === "This cartridge|Name and pace|Pictures" && railRows.slice(-2).join("|") === "Write with AI or import|Help" && doc.querySelector("#dvRail .srow.on").textContent === "Write with AI or import", "the rail runs in the same order as every cartridge: This cartridge, Name and pace, Pictures, the path, then Write with AI or import and Help: " + railRows.join(", "));
  ok(doc.querySelectorAll("#dvSheet .dv-slot").length === 2 && byText("#dvSheet .dv-slot button", /Choose scripts\.txt/) && byText("#dvSheet .dv-slot button", /Choose library\.json/) && byText("#dvSheet button", /See what it changes/).disabled, "it asks for each file by name, the library too now there is one, and waits for one before it looks");
  S(`dv.cartSheet = true; dv.bringSheet = false; dvRender()`); await sleep(20);
  ok(!byText("#dvSheet .sec .name", /Bring in a script/), "and isn't hidden inside Name and pace");
  S(`dv.cartSheet = false; dv.bringSheet = true; dvRender()`); await sleep(20);
  const nowB = text(get("Source/scripts.txt")), dB = S("DAYS[1]"), mB0 = JSON.parse(text(get(`takes/${dB.folder}/manifest.json`)));
  const brought = nowB.replace(/(=== DAY 1[^]*?)~ 2:00/, "$1~ 1:00\nIf you've wandered, come back.\n~ 0:57");
  ok(brought !== nowB, "a copy of scripts.txt with one new line in a long silence");
  await S(`dvBringFiles([{ name: "scripts.txt", text: ${JSON.stringify("")} }])`);
  ok(byText("#dvSheet .bringbox p", /can't come in/), "an empty file is turned away, and says why: " + doc.querySelector("#dvSheet .bringbox p").textContent);
  click(byText("#dvSheet .bringbox button", /Close/)); await sleep(20);
  await S(`dvBringFiles([{ name: "scripts.txt", text: ${JSON.stringify(brought)} }])`);
  const items = [...doc.querySelectorAll("#dvSheet .bringbox li")].map((x) => x.textContent);
  ok(items.length === 1 && /^Day 1: 2 parts to record/.test(items[0]), "the look first says what changes, step by step (the new part, and the one already waiting): " + items.join(" | "));
  ok(text(get("Source/scripts.txt")) === nowB, "nothing is written until Bring it in");
  click(byText("#dvSheet .bringbox button", /Bring it in/)); await settle();
  const mB1 = JSON.parse(text(get(`takes/${dB.folder}/manifest.json`)));
  ok(text(get("Source/scripts.txt")) === brought && Object.keys(walk(root)).some((k) => k.startsWith("Source/Older versions/scripts ") && text(walk(root)[k]) === nowB), "Bring it in saves the new file, and keeps the one before in Older versions");
  const keptB = Object.values(mB1.parts).filter((p) => p.keep).length, keptA = Object.values(mB0.parts).filter((p) => p.keep).length;
  ok(keptB === keptA && Object.keys(mB1.parts).length === Object.keys(mB0.parts).length && S("DAYS[1].parts") === Object.keys(mB0.parts).length + 1, "every take kept before is still kept, and the new part waits to be recorded");
  ok(!doc.querySelector("#dvSheet .bringbox"), "the look first closes once it's in");
  S(`dv.cartSheet = false; dv.bringSheet = false; dv.edit = null; dvRender()`); await sleep(20);

  // the library: each page in the rail opens, as the phone shows it, with the days that link to it
  S(`DISC.library = [{ id: "rosary", title: "The rosary", blocks: [{ t: "h", text: "How to pray it" }, { t: "ol", items: ["One", "Two"] }, { t: "prayer", text: "**V.** Pray for us.\\n**R.** Amen." }, { t: "link", text: "Back", to: "library:rosary" }] }]; W.library = "Prayers"; DAYS[1].guide = "rosary"; dvRender()`); await sleep(20);
  const libRow = [...doc.querySelectorAll("#dvRail .srow.plain")].find((r) => r.textContent === "The rosary");
  ok(libRow && byText("#dvRail h4", /^Prayerspages, any time$/), "the rail lists the library's pages under its own name");
  click(libRow); await sleep(20);
  ok(doc.querySelector("#dvSheet h1").textContent === "The rosary" && libRow.isConnected === false && doc.querySelector("#dvRail .srow.plain.on").textContent === "The rosary", "a page's row opens the page, and stays lit");
  ok(doc.querySelectorAll("#dvSheet .lib ol li").length === 2 && doc.querySelector("#dvSheet .lib p.prayer strong").textContent === "V." && doc.querySelector("#dvSheet .lib p.prayer br"), "the page reads as the phone shows it: lists, prayers, bold and line breaks");
  ok(/Linked from Day 1\./.test(doc.querySelector("#dvSheet .meta").textContent) && byText("#dvSheet button", /Edit this page/), "it says which days link to it, and it can be edited right there");
  click(byText("#dvSheet .meta a", /Day 1/)); await sleep(20);
  ok(S("dvDay().id") === S("DAYS[1].id") && !S("dv.lib") && doc.querySelector("#dvSheet h1").textContent.startsWith(S("DAYS[1].theme")), "a linked day opens from there");
  S(`DISC.library = null; DAYS[1].guide = ""; dvRender()`); await sleep(20);

  // a new week, from the rail: it asks its name first, then what kind its first day is
  const nBefore = S("DAYS.length");
  click(byText("#dvRail a.add", /New week/)); await sleep(20);
  ok(doc.querySelector("#dvSheet h1").textContent === "A new week" && doc.querySelector("#dvSheet input.dv-input") && byText("#dvRail .dv-newg", /Week 2/), "+ New week opens a page of its own, the new week lit in the rail");
  click(byText("#dvSheet .dv-kind", /to record/)); await sleep(30);
  ok(/name first/.test(doc.querySelector("#dvSheet .ederr").textContent) && S("DAYS.length") === nBefore, "it won't add one without a name: " + doc.querySelector("#dvSheet .ederr").textContent);
  const nm = doc.querySelector("#dvSheet input.dv-input"); nm.value = "Going on"; nm.dispatchEvent(new w.Event("input"));
  ok(doc.querySelector("#dvRail .dv-newg").textContent === "Week 2 · Going on", "the rail shows the name as it's typed");
  click(byText("#dvSheet .dv-kind", /to record/)); await settle();
  ok(S("DAYS.length") === nBefore + 1 && S("DATA.stages.length") === 2 && S("DATA.stages[1].name") === "Going on" && doc.querySelector("#dvSheet .part.editing textarea, #dvSheet .editing textarea"), "the week is made with its first day, open to write: " + S("DATA.stages.map((g) => g.name).join(', ')"));

  // a new cartridge from Home
  S(`show("home")`); $("newBtn").click(); await until(() => S("state.screen") === "newcart", "new cartridge form");
  ok(doc.querySelectorAll("#ncKinds button").length === 4 && doc.querySelector('#ncKinds button[data-k="scripts"]').getAttribute("aria-checked") === "true" && $("ncKind").classList.contains("hidden"),
    "New cartridge: four ways to start, as cards, the first chosen");
  doc.querySelector('#ncKinds button[data-k="workouts"]').click();
  ok($("ncKind").value === "workouts" && !$("ncWork").classList.contains("hidden") && /Cartridges/.test($("ncPhone").textContent) && !/Library/.test($("ncPhone").textContent),
    "a card chooses the kind, and the phone beside it shows that kind's tabs: " + $("ncPhone").querySelector(".ph-tabs").textContent);
  doc.querySelector('#ncKinds button[data-k="scripts"]').click();
  $("ncName").value = "Morning Walks"; $("ncStep").value = "Session"; $("ncGroup").value = "Week"; $("ncPace").value = "daily";
  $("ncPace").dispatchEvent(new w.Event("change"));
  ok(/MORNING WALKS|Morning Walks/.test($("ncPhone").textContent) && /Session 2\s*Opens tomorrow/.test($("ncPhone").textContent) && /Sessions/.test($("ncPhone").querySelector(".ph-tabs").textContent),
    "the phone shows its name, its word for each one, and one a day locks the next: " + $("ncPhone").textContent.replace(/\s+/g, " ").slice(0, 160));
  $("ncMake").click(); await until(() => S("state.screen") === "director", "new one open", 8000);
  const nw = walk(sources)["Morning Walks/cartridge.json"], ns = walk(sources)["Morning Walks/Source/scripts.txt"];
  ok(nw && ns && JSON.parse(text(nw)).words.step === "Session" && S("DATA.title") === "Morning Walks" && S("DAYS.length") === 1, "Start a new cartridge makes its folder in Sources and opens it, one session ready to write");
  ok(doc.querySelector("#dvSheet .piece.editing textarea"), "its first script is open to write");

  // the shelf it sits on, at the top of its page; no empty any-time place on a written cartridge
  await S("dvGo({ built: true })"); await sleep(30);
  ok(/On the shelf/.test(($("dvSheet").querySelector(".olp-shelf") || {}).textContent || "") && !byText("#dvSheet .olp-en", /shelf|collection/i),
    "a written cartridge's page shows the shelf it sits on in the Cartridges list, and no empty shelf place: " + (($("dvSheet").querySelector(".olp-shelf") || {}).textContent || "none"));
  // the words it uses can change after it's made: Name and pace › Words it uses
  await S("dvGo({ cartSheet: true })"); await sleep(30);
  const wordsRow = [...doc.querySelectorAll("#dvSheet .r")].find((r) => /^Words$/.test((r.querySelector(".k") || {}).textContent || ""));
  ok(wordsRow && /session, sessions/.test(wordsRow.textContent) && !/Fixed once/.test($("dvSheet").textContent), "Words it uses shows the words, with Edit, and no longer says they're fixed");
  click(wordsRow.querySelector(".e")); await sleep(30);
  const wi = [...doc.querySelectorAll("#dvSheet .dv-words input")];
  ok(wi.length === 4 && /Recordings stay where they are/.test($("dvSheet").querySelector(".rbox .ednote").textContent), "its editor has the four words, and says plainly what changing them does");
  wi[0].value = "Walk"; wi[0].dispatchEvent(new w.Event("input"));
  ok(wi[1].value === "Walks", "the plural follows the word as it's typed");
  const wid = S("DAYS.map((d) => d.id).join()");
  click(byText("#dvSheet .rbox button", /^Save$/)); await settle();
  const mwc = JSON.parse(text(walk(sources)["Morning Walks/cartridge.json"])), mws = text(walk(sources)["Morning Walks/Source/scripts.txt"]);
  ok(mwc.words.step === "Walk" && mwc.words.steps === "Walks" && mwc.idLetters && mwc.idLetters.step === "S" && /^=== WALK 1 \|/m.test(mws) && !/SESSION/.test(mws) && S("DAYS.map((d) => d.id).join()") === wid && S("DAYS[0].title") === "Walk 1",
    "saved: the headings read WALK, ids stay as they were, and the page reads Walk 1: " + S("DAYS.map((d) => d.id + ' ' + d.title).join()"));
  // the long course itself was never touched by any of this
  ok(fs.readFileSync(`${FIX}/course/Source/scripts.txt`, "utf8") === scriptsOf("course"), "the long course's own files are untouched");
  console.log(results.join("\n"));
  console.log(process.exitCode ? "SOME FAILED" : "ALL PASS");
  process.exit();
})().catch((e) => { console.log(results.join("\n")); console.log("ERROR", e); process.exit(1); });
