// Desk opens cartridges made in Classic Studio (make/classic.js): it finds them in a Sacristy folder by what the
// folders hold, joins each source folder to its listening copy by id, and reads what to show from verger.json.
// Usage: node tools/classic.test.js   (from the repo root; needs python3 for the packed fixtures)
const fs = require("fs"), path = require("path"), os = require("os"), vm = require("vm"), { execFileSync } = require("child_process");
const R = path.join(__dirname, "..");
let pass = 0, fail = 0;
const ok = (c, m) => { console.log((c ? "PASS " : "FAIL ") + m); c ? pass++ : fail++; };

// Desk's own ZIP reader, as the page loads it.
const ctx = { Blob, Response, DecompressionStream, TextDecoder, DataView, Uint8Array, Uint32Array, Error, Object, String, Math };
vm.createContext(ctx);
vm.runInContext(fs.readFileSync(path.join(R, "make/read-zip.js"), "utf8") + ";this.readZip=readZip;this.entryBlob=entryBlob", ctx);
global.readZip = ctx.readZip; global.entryBlob = ctx.entryBlob;
const Classic = require("../make/classic.js");

// Folders in memory, shaped like the browser's directory handles.
class FFile { constructor(name, data, t = 0) { this.kind = "file"; this.name = name; this.data = data; this.t = t; }
  async getFile() { const f = new File([this.data], this.name, { lastModified: this.t }); return f; } }
class FDir { constructor(name, e = {}) { this.kind = "directory"; this.name = name; this.e = new Map(Object.entries(e)); for (const [n, h] of this.e) h.name = n; }
  async getDirectoryHandle(n) { const h = this.e.get(n); if (!h || h.kind !== "directory") throw Object.assign(Error(n), { name: "NotFoundError" }); return h; }
  async getFileHandle(n) { const h = this.e.get(n); if (!h || h.kind !== "file") throw Object.assign(Error(n), { name: "NotFoundError" }); return h; }
  async *entries() { yield* this.e.entries(); } }
const txt = (s) => new TextEncoder().encode(s);

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "classic-"));
const packed = (cart) => { const out = path.join(tmp, path.basename(path.dirname(cart)) + ".zip");
  execFileSync("python3", [path.join(R, "pack/build.py"), "--cartridge", cart, "--audio", path.join(tmp, "none"), "--qc", path.join(tmp, "none"), "--out", out], { stdio: "ignore" });
  return fs.readFileSync(out); };
// A recorded book with a year's plan and a shelf behind two doors, as the readings kind packs one.
const zipOf = (manifest) => { const out = path.join(tmp, manifest.id + ".zip");
  execFileSync("python3", ["-I", "-c", "import sys,zipfile\nwith zipfile.ZipFile(sys.argv[1],'w') as z: z.writestr('verger.json',sys.stdin.read())", out], { input: JSON.stringify(manifest) });
  return fs.readFileSync(out); };
const book = {
  verger: 1, id: "readings", title: "A Year of Books", pace: "daily", shelf: "Stories",
  words: { step: "Day", steps: "Days", group: "Period", groups: "Periods" },
  groups: [{ id: "p1", title: "Beginnings" }, { id: "p2", title: "Middles" }],
  tracks: [{ id: "A-1", src: "audio/A-1.mp3", title: "A 1", seconds: 600 }, { id: "A-2", src: "audio/A-2.mp3", title: "A 2", seconds: 300 }, { id: "B-1", src: "audio/B-1.mp3", title: "B 1", seconds: 60 }],
  steps: [{ id: "d1", title: "First", tracks: ["A-1", "A-2"] }, { id: "d2", title: "Second", tracks: ["B-1"], group: "p2" }, { id: "d3", title: "Third", tracks: ["A-2"] }],
  collection: { word: "Books", title: "Every book, any time", doors: [{ id: "sel", title: "Selections" }, { id: "all", title: "Every book" }],
    sections: [{ title: "Short", door: "sel", items: [{ id: "s1", title: "Quick ones", tracks: ["B-1"] }] }, { title: "Old", door: "all", items: [{ id: "A", title: "Book A", tracks: ["A-1", "A-2"] }] }, { title: "Strays", items: [{ id: "B", title: "Book B", tracks: ["B-1"] }] }] },
  library: [{ id: "how", title: "How to read" }]
};
const desk = { verger: 1, id: "desk-1", title: "Desk work", steps: [], tracks: [], deskLayout: { version: 1 } };

(async () => {
  ok(Classic.kindOf({ scripts: "Source/scripts.txt" }) === "scripts" && Classic.kindOf({ readings: {} }) === "readings" &&
     Classic.kindOf({ workouts: "x" }) === "workouts" && Classic.kindOf({ cartridge: 2 }) === "recordings" && Classic.kindOf({}) === null,
     "each of Classic Studio's four kinds is told by its cartridge.json");

  const course = fs.readFileSync(path.join(R, "audio/studio/test/fixtures/course/cartridge.json"));
  const studioReadme = fs.readFileSync(path.join(R, "folder/Studio READ ME FIRST.txt"));
  const older = zipOf({ ...book, title: "A Year of Books (old copy)" });
  const home = new FDir("Sacristy", {
    "My work": new FDir("", { // the studio, renamed: found by its READ ME FIRST, not its name
      "READ ME FIRST.txt": new FFile("", studioReadme),
      Sources: new FDir("", {
        "A Test Course": new FDir("", { "cartridge.json": new FFile("", course) }),
        "A Year of Books": new FDir("", { "cartridge.json": new FFile("", txt(JSON.stringify({ id: "readings", title: "A Year of Books", readings: {} }))) }),
        "Not packed": new FDir("", { "cartridge.json": new FFile("", txt(JSON.stringify({ id: "later", title: "Not packed", workouts: "p" }))) }),
        Loose: new FDir("", { "notes.txt": new FFile("", txt("no cartridge here")) })
      }),
      Inbox: new FDir("", {})
    }),
    "For the family": new FDir("", {
      "READ ME FIRST.txt": new FFile("", txt("These are cartridges.")),
      "A Test Course.verger.zip": new FFile("", packed(path.join(R, "audio/studio/test/fixtures/course/cartridge.json")), 2),
      "A Year of Books (old).verger.zip": new FFile("", older, 1),
      "A Year of Books.verger.zip": new FFile("", zipOf(book), 5),
      "Desk work.verger.zip": new FFile("", zipOf(desk), 3),
      "broken.verger.zip": new FFile("", txt("not a zip"), 4)
    })
  });

  const where = await Classic.place(home);
  ok(where.is === "home" && where.studio && where.studio.name === "My work" && where.out && where.out.name === "For the family",
     "the Sacristy folder: Studio and Cartridges found by what they hold, whatever they're called");
  ok((await Classic.place(home.e.get("My work"))).is === "studio", "the Studio folder on its own");
  ok((await Classic.place(home.e.get("For the family"))).is === "out", "the Cartridges folder on its own");
  ok((await Classic.place(home.e.get("My work").e.get("Sources").e.get("A Test Course"))).is === "cartridge", "one cartridge's own folder");
  ok((await Classic.place(new FDir("Empty", { "x.txt": new FFile("", txt("x")) }))).is === null, "a folder that holds none of these");

  const found = await Classic.list(where), by = Object.fromEntries(found.map((c) => [c.id, c]));
  ok(found.map((c) => c.title).join("|") === "A Test Course|A Year of Books|Not packed", "lists each cartridge once, by title; leaves out a Desk copy, a broken file and a folder with no cartridge.json");
  ok(by.course.kind === "scripts" && by.course.source && by.course.zip && by.course.zip.name === "A Test Course.verger.zip", "a course: its source folder joined to its listening copy by id");
  ok(by.readings.zip.name === "A Year of Books.verger.zip", "two copies of one cartridge: the newer one is shown");
  ok(by.later.kind === "workouts" && by.later.zip === null, "a cartridge not packed yet is listed, with no copy");
  ok((await Classic.list({ studio: null, out: home.e.get("For the family") })).length === 2, "from Cartridges alone: every Classic copy");

  const { m: cm } = await Classic.manifest(by.course.zip), c = Classic.outline(cm);
  ok(c.title === "A Test Course" && c.pace === "daily" && c.count === cm.steps.length && c.step === "Day" && c.groups === "Stages", "a course in its own words: Days, in Stages");
  ok(c.groupsList.reduce((n, g) => n + g.steps.length, 0) === cm.steps.length, "every day sits in one stage");
  ok(c.library.length === cm.library.length && c.libraryWord === "Pages", "its pages, by title");
  ok(c.groupsList.some((g) => g.steps.some((s) => s.pages.length)), "a day's own pages are named on its row");

  const { m: bm } = await Classic.manifest(by.readings.zip), b = Classic.outline(bm);
  ok(b.groupsList.map((g) => g.title + ":" + g.steps.map((s) => s.title).join(",")).join("|") === "Middles:First,Second,Third",
     "a day with no period joins the period after it, the last one when none follows, as Verger places it");
  const first = b.groupsList[0].steps[0];
  ok(first.recordings === 2 && first.minutes === 15, "a day of two chapters: how many and how long, from the tracks");
  ok(b.shelf.map((d) => d.title + "=" + d.sections.map((s) => s.title).join(",")).join("|") === "Selections=Short,Strays|Every book=Old",
     "the shelf by door; a section that names no door stands behind the first");
  const { entries: be } = await Classic.manifest(by.readings.zip);
  ok(Classic.outline(bm, be).recordings === 0 && Classic.outline(bm, be).groupsList[0].steps[0].recordings === 2, "the copy's own count holds only recordings it carries");
  ok(b.items === 3 && b.shelfWord === "Books" && b.shelfTitle === "Every book, any time" && b.recordings === 3, "shelf counts and words");

  let refused = 0;
  for (const bad of [txt("nope"), zipOf({ id: "x" })]) { try { await Classic.manifest(new File([bad], "x.zip")); } catch (e) { refused++; } }
  ok(refused === 2, "a file that isn't a cartridge is refused plainly");
  ok(Classic.isDesk(desk) && !Classic.isDesk(book), "a Desk copy is told from one made in Classic Studio");

  fs.rmSync(tmp, { recursive: true, force: true });
  console.log(`${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.log("FAIL " + e.stack); process.exit(1); });
