// The Pictures page of a reading cartridge's director's view, in jsdom: an LLM's answer pasted, the pictures fetched
// from a stand-in Wikimedia Commons, and packed into the cartridge. Usage as readings-studio.test.js.
// Usage (needs jsdom): cp ../lib.js . && SACRISTY_LAME_STUB=1 python3 ../build.py /tmp/S.html && node readings-studio.test.js /tmp/S.html
// Stand-in audio only: made-up voices in a made-up room, written as WAV under .m4a names. The stand-in encoder
// writes the samples as bytes after the ID3 tag, so the read-back here decodes those.
const fs = require("fs"), zlib = require("zlib");
const { JSDOM } = require("jsdom");
const [, , file] = process.argv;
const html = fs.readFileSync(file, "utf8");
const Lib = (() => { const src = fs.readFileSync(__dirname + "/lib.js", "utf8"); const m = { exports: {} }; new Function("module", src)(m); return m.exports; })();
const results = []; const ok = (c, msg) => { results.push((c ? "PASS " : "FAIL ") + msg); if (process.env.SAY) console.error(results[results.length - 1]); if (!c) process.exitCode = 1; };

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

/* ---------- a stand-in Wikimedia Commons ---------- */
const COMMONS = {
  "001.The Creation of Light.jpg": { licence: "Public domain", artist: "Gustave Doré", date: "1866" },
  "074.David Shows Saul How He Spared His Life.jpg": { licence: "CC BY-SA 4.0", artist: "Someone" },
  "087.King Solomon in Old Age.jpg": { licence: "Public domain", artist: "Gustave Doré", date: "1866" },
  "109.Ezra Reads the Law to the People.jpg": { licence: "Public domain", artist: "Gustave Doré", date: "1866" },
};
const asked = [], toClaude = []; let clip = "", claudeSays = null;
async function fakeFetch(url, init) {
  asked.push(String(url));
  const u = new URL(url);
  if (u.hostname === "api.anthropic.com") {   // a stand-in Claude: nothing leaves this test
    toClaude.push({ headers: init.headers, body: JSON.parse(init.body) });
    return { ok: true, status: 200, json: async () => ({ stop_reason: "end_turn", content: [{ type: "text", text: JSON.stringify(claudeSays) }] }) };
  }
  if (u.hostname === "commons.wikimedia.org" && u.pathname === "/w/api.php") {
    if (u.searchParams.get("origin") !== "*") return { ok: false, status: 403 };
    const pages = u.searchParams.get("titles").split("|").map((t) => {
      const n = t.replace(/^File:/, ""), f = COMMONS[n];
      if (!f) return { title: t, missing: true };
      return { title: t, imageinfo: [{ thumburl: `https://upload.wikimedia.org/thumb/1280px-${encodeURIComponent(n)}`, url: "x", descriptionurl: `https://commons.wikimedia.org/wiki/File:${encodeURIComponent(n.replace(/ /g, "_"))}`,
        extmetadata: { LicenseShortName: { value: f.licence }, Artist: { value: `<a href="x">${f.artist}</a>` }, DateTimeOriginal: { value: f.date || "" } } }] };
    });
    return { ok: true, status: 200, json: async () => ({ query: { pages } }) };
  }
  if (u.hostname === "upload.wikimedia.org") return { ok: true, status: 200, blob: async () => new Blob([new TextEncoder().encode("picture:" + decodeURIComponent(u.pathname))]) };
  return { ok: false, status: 404 };
}

/* ---------- page ---------- */
const dom = new JSDOM(html, { runScripts: "dangerously", pretendToBeVisual: true, url: "https://studio.local/", beforeParse(w) {
  w.showDirectoryPicker = async () => library;
  w.AudioContext = FakeCtx; w.OfflineAudioContext = FakeCtx; w.Blob = Blob; w.Response = Response; w.TextEncoder = TextEncoder; w.TextDecoder = TextDecoder;
  w.navigator.mediaDevices = { getUserMedia: async () => { throw new Error("no mic needed here"); }, enumerateDevices: async () => [] };
  Object.defineProperty(w.navigator, "clipboard", { value: { writeText: async (t) => { clip = t; } } });
  w.scrollTo = () => {}; w.URL.createObjectURL = () => "blob:x"; w.URL.revokeObjectURL = () => {};
  w.fetch = fakeFetch;
} });
const w = dom.window, doc = w.document, $ = (id) => doc.getElementById(id);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(f, what, ms = 120000) { const t0 = Date.now(); while (!f()) { if (Date.now() - t0 > ms) throw new Error("timeout: " + what); await sleep(20); } }
const S = (expr) => w.eval(expr);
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
const text = (p) => { const f = walk(library)[p]; return f ? new TextDecoder().decode(f.data) : null; };
const B = "Sources/Bible readings/";

(async () => {
  // jsdom has no canvas: making a picture is stood in for, and records what it was given
  S("picWait = () => Promise.resolve()");   // the polite pauses between pictures, made short
  S(`window.__made = []; picMake = async (blob, focus) => { const t = new TextDecoder().decode(new Uint8Array(await blob.arrayBuffer())); __made.push([t, focus]); return { full: new Blob(["full " + t]), square: new Blob(["square " + t + " " + JSON.stringify(focus)]), mono: true }; };`);
  await until(() => $("startBtn") && !$("startBtn").classList.contains("hidden"), "home");
  await sleep(200);
  $("startBtn").click();
  try { await until(() => !$("cartPick").classList.contains("hidden") || S("state.screen") === "director", "choice", 20000); }
  catch (e) { console.error("screen:", S("state.screen"), "| visible:", [...doc.querySelectorAll("section,div[id]")].filter((x) => !x.closest(".hidden") && x.id).map((x) => x.id).slice(0, 30).join(" "), "| msg:", (doc.body.textContent || "").replace(/\s+/g, " ").slice(0, 400)); throw e; }
  if (S("state.screen") !== "director") [...$("cartPick").querySelectorAll(".hm-card")].find((c) => c.querySelector("b").textContent === "Bible readings").querySelector("button").click();
  await until(() => S("state.screen") === "director", "the Bible's page");
  await S("showReadings()");
  await until(() => S("state.screen") === "readings" && !$("rdGo").disabled, "readings screen");
  $("rdGo").click();
  await until(() => !S("RD.running") && !$("rdRes").classList.contains("hidden"), "finish and pack");
  let z = unzip(walk(library)["The Bible.verger.zip"].data), man = JSON.parse(new TextDecoder().decode(z["verger.json"]));
  ok(!man.pictures && !man.cover && !Object.keys(z).some((k) => k.startsWith("pictures/")), "with no pictures chosen, the cartridge has none and is packed as before");

  const sheet = () => $("dvSheet"), rail = () => $("dvRail");
  const btn = (root, t) => [...root.querySelectorAll("button")].find((b) => b.textContent === t);
  const link = (root, t) => [...root.querySelectorAll("a")].find((a) => a.textContent === t);
  const type = (el, v) => { el.value = v; el.dispatchEvent(new w.Event("input")); };
  const card = (f) => [...sheet().querySelectorAll(".pic-card")].find((c) => c.dataset.for === f);
  $("rdDirector").click(); await sleep(40);
  ok(/^✓/.test($("dvState").textContent), "the cartridge starts up to date");
  const row = [...rail().querySelectorAll(".srow")].find((r) => r.textContent === "Pictures");
  ok(!!row, "the rail has a Pictures row");
  row.click(); await until(() => !!$("picCopy"), "the Pictures page");
  ok(/A picture for each book/.test(sheet().textContent) && /None yet/.test(sheet().textContent) && /looks just as it does now/.test(sheet().textContent), "it starts with none, and says the cartridge looks as before without them");
  ok(sheet().querySelectorAll(".pic-card").length === 4 && !!card("Cartridge") && !!card("Genesis") && !!card("Psalms") && !!card("Proverbs"), "a card for the cartridge and each book");
  ok($("picGet").disabled, "nothing to fetch yet");
  type($("picArtist"), "Gustave Doré");
  $("picCopy").click(); await sleep(20);
  ok(/Gustave Doré/.test(clip) && /public domain/.test(clip) && /\nGenesis\nPsalms\nProverbs$/.test(clip) && /Cartridge/.test(clip), "Copy the prompt: the artist, the rule, every book and the cover");
  type($("picAnswer"), "for\tpicture\tfile\twhy\tartist\tyear\n" +
    "Genesis\tThe Creation of Light\tFile:001.The Creation of Light.jpg\tThe first words: let there be light.\tGustave Doré\t1866\n" +
    "Psalms\tDavid Spares Saul\tFile:074.David Shows Saul How He Spared His Life.jpg\tDavid, who wrote the psalms.\tGustave Doré\t1866\n" +
    "Proverbs\tKing Solomon in Old Age\tFile:Not On Commons.jpg\tThe wise king.\tGustave Doré\t1866\n" +
    "Cartridge\tEzra Reads the Law\tFile:109.Ezra Reads the Law to the People.jpg\tThe word read aloud.\tGustave Doré\t1866\n");
  ok(/rdv-ok/.test($("picCheck").className) && /4 pictures/.test($("picCheck").textContent) && !$("picUse").disabled, "the answer is read and checked: " + $("picCheck").textContent);
  $("picUse").click(); await until(() => !!text(B + "Source/pictures.tsv"), "pictures.tsv");
  const tsv = text(B + "Source/pictures.tsv");
  ok(/^# One picture/.test(tsv) && /\nCartridge\tEzra Reads the Law\tFile:109/.test(tsv) && tsv.indexOf("Cartridge") < tsv.indexOf("\nGenesis") && tsv.indexOf("\nGenesis") < tsv.indexOf("\nPsalms"), "Use these writes Source/pictures.tsv, the cover first, then the books in order");
  await sleep(30);
  ok(/changes not in the cartridge yet/.test($("dvState").textContent), "the top bar says the cartridge needs updating: " + $("dvState").textContent);
  ok(/Not fetched yet/.test(card("Genesis").textContent) && /let there be light/.test(card("Genesis").textContent) && card("Genesis").querySelector("img").src.startsWith("https://commons.wikimedia.org/wiki/Special:FilePath/001.The_Creation_of_Light.jpg"), "each card shows its picture straight from Commons, with why, before anything is fetched");
  ok(!$("picGet").disabled, "Get the pictures is ready");
  {
    const sh = $("dvSheet"), next = sh.querySelector(".pic-next"), grid = $("picGrid"), fold = sh.querySelector(".pic-fold");
    ok(next && next.contains($("picGet")) && /Next: get the 4 pictures/.test(next.textContent), "once the picks are in, the next step and Get the pictures sit at the top: " + (next && next.textContent));
    ok(!!(next.compareDocumentPosition(grid) & 4) && !!(grid.compareDocumentPosition(fold) & 4), "then the cards, then asking an LLM again");
    ok(fold && !fold.open && fold.contains($("picAnswer")), "the LLM box is folded away, to ask again");
  }
  $("picGet").click(); await until(() => !S("PIC.busy") && /fetched/.test($("picLine").textContent), "fetching");
  const all = walk(library), files = Object.keys(all).filter((k) => k.startsWith(B + "Source/Pictures/")).map((k) => k.slice((B + "Source/Pictures/").length)).sort();
  ok(files.filter(f => /^Originals\/[a-f0-9]{32}\.image$/.test(f)).length === 2, "private originals retained for reframing");
  ok(files.filter(f => !f.startsWith("Originals/")).join() === "cartridge-square.jpg,cartridge.jpg,genesis-square.jpg,genesis.jpg", "the two free pictures are kept, each with its square: " + files.join(", "));
  ok(/2 pictures fetched/.test($("picLine").textContent) && /Not free to use, so left out: Psalms \(CC BY-SA 4.0\)/.test($("picLine").textContent) && /Not found on Commons: Proverbs/.test($("picLine").textContent), "it says what was fetched, what wasn't free to use and what wasn't found: " + $("picLine").textContent);
  ok(asked.filter((u) => u.includes("/w/api.php")).length === 1 && asked.every((u) => !u.includes("api.php") || u.includes("origin=*")), "one lookup for every picture, asked the way a web page may");
  ok(S("__made").every(([t, f]) => t.includes("1280px-") && f === null), "each fetched at its large size, centred by default");
  const tsv2 = text(B + "Source/pictures.tsv");
  ok(/Genesis\tThe Creation of Light\tFile:001\.The Creation of Light\.jpg\tThe first words: let there be light\.\tGustave Doré\t1866\tPublic domain\thttps:\/\/commons\.wikimedia\.org\/wiki\/File:001/.test(tsv2), "its licence and page are written beside it");
  ok(/Psalms\t.*\tCC BY-SA 4\.0\t/.test(tsv2), "the one not free to use keeps its licence, so it says why");
  ok(Object.keys(all).some((k) => /Source\/Older versions\/pictures .*\.tsv$/.test(k)), "the earlier file is kept in Source › Older versions");
  ok(/Not free to use \(CC BY-SA 4\.0\): change it/.test(card("Psalms").textContent) && /✓ Fetched · Public domain/.test(card("Genesis").textContent) && /Not found on Commons/.test(card("Proverbs").textContent), "each card says where it stands");

  // change one by hand: a link to a Commons page
  link(card("Proverbs"), "Change").click(); await sleep(20);
  const ed = card("Proverbs").querySelector(".pic-ed"), ins = ed.querySelectorAll("input.dv-input");
  type(ins[0], "https://commons.wikimedia.org/wiki/File:087.King_Solomon_in_Old_Age.jpg");
  ok(/Commons file: 087\.King Solomon in Old Age\.jpg/.test(ed.textContent), "a pasted link is read as its file name");
  btn(ed, "Save").click(); await until(() => /File:087\.King Solomon in Old Age\.jpg/.test(text(B + "Source/pictures.tsv")), "changed");
  btn(card("Psalms").querySelector(".pic-acts") ? sheet() : sheet(), "Get the pictures") || 0;
  link(card("Psalms"), "Remove").click(); await until(() => !/\nPsalms\t/.test(text(B + "Source/pictures.tsv")), "removed");
  ok(!/\nPsalms\t/.test(text(B + "Source/pictures.tsv")) && /No picture yet/.test(card("Psalms").textContent), "Remove takes a picture out");
  $("picGet").click(); await until(() => !S("PIC.busy") && /fetched/.test($("picLine").textContent), "fetching again");
  ok(/1 picture fetched/.test($("picLine").textContent) && !!walk(library)[B + "Source/Pictures/proverbs.jpg"] && /Pack the cartridge again/.test($("picLine").textContent), "only the new one is fetched: " + $("picLine").textContent);

  // the circle's centre: click the picture
  link(card("Genesis"), "Change").click(); await sleep(20);
  const fimg = card("Genesis").querySelector("img.pic-focus");
  fimg.getBoundingClientRect = () => ({ left: 0, top: 0, width: 200, height: 100 });
  fimg.dispatchEvent(new w.MouseEvent("click", { clientX: 50, clientY: 75, bubbles: true }));
  ok(!/25% 75%/.test(text(B + "Source/pictures.tsv")), "preview does not save until confirmed");
  card("Genesis").querySelector(".pic-save").click();
  await until(() => /\t25% 75%\t1\tauto\t[a-f0-9]+\.image/.test(text(B + "Source/pictures.tsv")), "focus");
  ok(/square .*\[25,75\]/.test(text(B + "Source/Pictures/genesis-square.jpg")), "clicking the picture centres the circle there and makes the square again");

  // pack: the pictures go in the cartridge, and Verger's own check finds nothing wrong
  btn($("dvState"), "Update the cartridge").click(); await sleep(40);
  await until(() => !S("RD.running") && /is ready/.test($("rdRes").textContent), "update the cartridge");
  ok(/with 3 pictures/.test($("rdLine").textContent), "the screen says the pictures are in: " + $("rdLine").textContent);
  z = unzip(walk(library)["The Bible.verger.zip"].data); man = JSON.parse(new TextDecoder().decode(z["verger.json"]));
  ok(man.cover === "cartridge" && man.pictures.map((p) => p.id).sort().join() === "cartridge,genesis,proverbs", "verger.json has the cover and the two books: " + (man.pictures || []).map((p) => p.id));
  const gen = man.collection.sections.flatMap((s) => s.items).find((i) => i.title === "Genesis"), g1 = man.tracks.find((t) => t.title === "Genesis 1");
  ok(gen.picture === "genesis" && g1.picture === "genesis" && !man.tracks.find((t) => t.title === "Psalm 2").picture, "Genesis and its chapters carry its picture; Psalms has none");
  const gp = man.pictures.find((p) => p.id === "genesis");
  ok(gp.licence === "Public domain" && /^https:\/\/commons\.wikimedia\.org\/wiki\/File:001/.test(gp.source) && gp.artist === "Gustave Doré" && gp.year === "1866" && gp.focus.join() === "25,75", "each picture carries its licence, source, artist, year and focus");
  ok(new TextDecoder().decode(z["pictures/genesis.jpg"]) === new TextDecoder().decode(walk(library)[B + "Source/Pictures/genesis.jpg"].data) && !!z["pictures/genesis-square.jpg"], "the zip carries the very same files");
  const vcheck = require(process.env.VERGER ? require("path").join(process.env.VERGER, "tools", "check.js") : "../../../verger/tools/check.js");
  const res = vcheck.check(man, new Set(Object.keys(z)));
  ok(!res.errors.length && !res.warnings.some((x) => /picture/i.test(x)), "Verger's own check finds nothing wrong: " + res.errors.concat(res.warnings).join(" | "));
  $("rdDirector").click(); await sleep(40);
  ok(/^✓/.test($("dvState").textContent), "and the top bar agrees");

  // How this was made: the recordings came from files, so it says they're unverified at capture, and tells the pasted picture help
  const how = z["How this was made.txt"] ? new TextDecoder().decode(z["How this was made.txt"]) : "";
  ok(/brought into Sacristan from files/.test(how) && /unverified at capture/.test(how) && /4 suggestions in all \(an AI the maker chose/.test(how) && !/sk-ant|Source\/|\.m4a/.test(how),
    "the cartridge says how it was made, with the AI help the maker accepted:\n" + how);

  // Find pictures for me: Claude, with the person's own key; what would be sent is shown first, and is only names
  [...rail().querySelectorAll(".srow")].find((r) => r.textContent === "Pictures").click(); await until(() => !!$("picFind"), "the Pictures page again");
  ok($("picFind").textContent === "Find new pictures" && /sends text to Anthropic \(api\.anthropic\.com\)/.test(sheet().textContent) && /No recordings, no pictures/.test(sheet().textContent), "Find new pictures says plainly what goes where before anything is sent");
  const shown = sheet().querySelector(".pic-find-text").value;
  ok(/Genesis\nPsalms\nProverbs/.test(shown) && !/m4a|Chapters\/|Sources|sk-ant/.test(shown), "what would be sent is shown in full: names, never a path or a key");
  $("picFind").click(); await until(() => /key first/.test($("picFindSays").textContent), "asks for a key");
  ok(toClaude.length === 0, "with no key, nothing is sent");
  S(`window.__kv = {}; kv.get = async (k) => (k in __kv ? __kv[k] : null); kv.set = async (k, v) => { __kv[k] = v; };`);   // jsdom has no IndexedDB
  { const kr = sheet().querySelector(".pic-key"); type(kr.querySelector("input"), "sk-ant-test-0000"); btn(kr, "Keep it here").click(); await until(() => /ending …0000/.test(kr.textContent), "the key kept"); }
  ok(S("__kv.helperKey") === "sk-ant-test-0000" && !Object.keys(walk(library)).some((k) => new TextDecoder().decode(walk(library)[k].data.subarray(0, 4000)).includes("sk-ant-test")), "the key is kept in this browser only, never in the folders");
  claudeSays = { pictures: [{ for: "Psalms", picture: "King Solomon in Old Age", file: "File:087.King Solomon in Old Age.jpg", why: "A king who sang.", artist: "Gustave Doré", year: "1866" },
    { for: "Not a book", picture: "x", file: "File:x.jpg", why: "", artist: "", year: "" }] };
  $("picFind").click(); await until(() => /Suggested by Claude/.test(($("picLine") || {}).textContent || "") || /rdv-bad/.test($("picFindSays").className), "Claude's suggestions");
  ok(/Suggested by Claude/.test($("picLine").textContent), "Claude's suggestions are in: " + $("picLine").textContent + " " + $("picFindSays").textContent);
  ok(toClaude.length === 1 && toClaude[0].body.messages[0].content === shown && toClaude[0].headers["x-api-key"] === "sk-ant-test-0000" && toClaude[0].body.output_config.format.type === "json_schema",
    "exactly the shown text is sent, with the person's own key, asking for a fixed shape");
  ok(/\nPsalms\tKing Solomon in Old Age\tFile:087/.test(text(B + "Source/pictures.tsv")) && !/Not a book/.test(text(B + "Source/pictures.tsv")) && /Genesis\tThe Creation of Light/.test(text(B + "Source/pictures.tsv")),
    "the suggestion is checked like a pasted answer, joins the picks, and nothing else changes");
  ok(/Not fetched yet/.test(card("Psalms").textContent) && !walk(library)[B + "Source/Pictures/psalms.jpg"], "nothing is fetched until Get the pictures: " + $("picLine").textContent);
  const helped = JSON.parse(text(B + "Source/helped.json"));
  ok(helped.length === 2 && helped[0].helper === "paste" && helped[1].helper === "claude" && helped[1].suggested === 1 && !JSON.stringify(helped).includes("King"), "the help is noted for How this was made: who and how many, nothing more");
  console.log(results.join("\n"));
  w.close();
})().catch((e) => { console.log(results.join("\n")); console.log("FAIL " + (e.stack || e)); process.exit(1); });
