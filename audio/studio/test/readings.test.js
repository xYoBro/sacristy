// The Bible cartridge's plan against the real file names (a real folder list, no audio): node readings.test.js [tree.txt]
const fs = require("fs"), path = require("path"), R = require("../readings.js");
let fail = 0; const ok = (c, m) => { console.log((c ? "PASS " : "FAIL ") + m); if (!c) fail++; };
const FIX = process.env.SACRISTY_FIXTURES || path.join(__dirname, "fixtures"), dir = path.join(FIX, "readings"), rd = (p) => fs.readFileSync(path.join(dir, p), "utf8");
if (!fs.existsSync(path.join(dir, "Source/plan.tsv")) || !(process.argv[2] || fs.existsSync(path.join(FIX, "readings-files.txt")))) {
  console.log("SKIP the full Bible plan check needs the private plan and file list ($SACRISTY_FIXTURES)"); process.exit(0); }
const cart = JSON.parse(rd("cartridge.json")), text = { books: rd("Source/books.tsv"), plan: rd("Source/plan.tsv"), splits: rd("Source/splits.tsv"), lists: fs.existsSync(path.join(dir, "Source/lists.tsv")) ? rd("Source/lists.tsv") : "" };
// the names as the move into Sacristy left them: two spellings fixed, the duplicate and the extras set aside
const tree = process.argv[2] || path.join(FIX, "readings-files.txt");
const names = fs.readFileSync(tree, "utf8").split("\n").map((l) => l.replace(/^[│├└─\s]+/, "").trim()).filter((n) => /\.(m4a|mp3)$/i.test(n))
  .map((n) => n.replace(/^Ezekial /, "Ezekiel ").replace(/^Obadaiah/, "Obadiah"))
  .filter((n) => !/^Day \d+ Journal|^\[BONUS|^1 Chronicles 1 1\./.test(n));
const files = names.map((n, i) => ({ path: `Chapters/x/${n}`, name: n, size: 1000 + i, mtime: 1 }));
const r = R.resolve(cart, text, files);
console.log("  notes:\n   - " + r.notes.join("\n   - "));
ok(r.errors.length === 0, `no errors${r.errors.length ? ": " + r.errors.slice(0, 8).join(" | ") : ""}`);
ok(r.days.length === 365 && r.days.every((d) => d.tracks.length >= 2), "365 days, each with at least two readings");
ok(r.recordings.length === files.length, `every recording placed (${r.recordings.length} of ${files.length})`);
const t = (day) => r.days[day - 1].tracks.map((id) => r.tracks.find((x) => x.id === id).title);
ok(t(1).join("|") === "Genesis 1|Genesis 2|Psalm 19", `day 1: ${t(1).join(", ")}`);
ok(t(6).includes("Proverbs 1:1-7"), `day 6 has its own Proverbs recording: ${t(6).join(", ")}`);
ok(t(44).includes("Psalm 119:1-88") && t(45).includes("Psalm 119:89-176"), `Psalm 119 over two days: ${t(44).slice(-1)} / ${t(45).slice(-1)}`);
ok(t(320).join("|").endsWith("Luke 20|Luke 21|Luke 22:1-38") || t(320).includes("Luke 22:1-38"), `day 320: ${t(320).join(", ")}`);
ok(t(321).slice(0, 3).join("|") === "Luke 22:39-71|Luke 23|Luke 24", `day 321: ${t(321).join(", ")}`);
ok(t(277).join("|").includes("Esther 15|Esther 6|Esther 7"), `day 277 keeps the plan's order: ${t(277).join(", ")}`);
ok(R.planText(R.parsePlan(text.plan), R.planHead(text.plan)) === text.plan, "the director's view writes the plan back byte for byte when nothing changed");
ok(R.periods(R.parsePlan(text.plan)).every((p, k, a) => !k || a[k - 1].to + 1 === p.from), "the periods run one after another over every day");
ok(t(282).includes("Sirach: The Prologue") && t(282).indexOf("Sirach: The Prologue") < t(282).indexOf("Sirach 1"), `Sirach's prologue before chapter 1: ${t(282).join(", ")}`);
ok(t(357).includes("2 John") && t(357).includes("3 John"), `day 357: ${t(357).join(", ")}`);
ok(t(257).includes("Obadiah"), `day 257: ${t(257).join(", ")}`);
ok(r.notes.some((n) => /Esther has no recording of chapter 5\b/.test(n)), "Esther 5 noted as not recorded");
const lev = r.recordings.find((x) => x.b.name === "Leviticus" && x.ch === 11);
ok(lev && /\.mp3$/.test(lev.file.name), "Leviticus 11 found as an MP3");
const done = Object.fromEntries(r.tracks.map((x) => [x.id, { seconds: 300 }]));
const m = R.manifest(cart, r, done);
ok(m.steps.length === 365 && m.groups.length === 15, `the year: ${m.steps.length} days in ${m.groups.length} periods`);
ok(m.steps.every((s) => s.tracks.every((id) => m.tracks.some((x) => x.id === id))), "every day's tracks are in the cartridge");
const bookSecs = m.collection.sections.filter((x) => !r.lists.some((st) => st.section === x.title));
ok(bookSecs.length === 6 && bookSecs.reduce((s, x) => s + x.items.length, 0) === 73, "the shelf: 73 books in 6 sections");
if (text.lists) {   // the lists (Source/lists.tsv): first on the shelf, every chapter found, from the same tracks
  const want = R.parseLists(text.lists).length, secs = m.collection.sections, stItems = secs.filter((x) => !bookSecs.includes(x)).flatMap((x) => x.items);
  ok(r.lists.length === want && stItems.length === want, `every story placed (${stItems.length} of ${want})`);
  ok(!bookSecs.includes(secs[0]), `the list comes first on the shelf: ${secs.map((x) => x.title).slice(0, 3).join(", ")}`);
  ok(r.lists.every((st) => !st.missing.length), "every story's chapters have recordings" + r.lists.filter((st) => st.missing.length).map((st) => ` | ${st.title}: ${st.missing.join(", ")}`).join(""));
  const pass = r.lists.find((st) => /Passion/.test(st.title)), tt = (id) => r.tracks.find((x) => x.id === id).title;
  if (pass) ok(pass.tracks.map(tt).join("|") === "Luke 22:1-38|Luke 22:39-71|Luke 23", `a story over a divided chapter plays both pieces: ${pass.tracks.map(tt).join(", ")}`);
  ok(stItems.every((it) => it.tracks.every((id) => m.tracks.some((x) => x.id === id))) && new Set(stItems.map((x) => x.id)).size === stItems.length, "story tracks are the book tracks (ticks shared), ids unique");
  const part = R.manifest(cart, r, Object.fromEntries(r.tracks.filter((x) => x.title !== "Luke 23").map((x) => [x.id, { seconds: 300 }])));
  const p2 = part.collection.sections.flatMap((x) => x.items).find((x) => /Passion/.test(x.title));
  ok(p2 && /Not recorded yet: Luke 23/.test(p2.note) && p2.tracks.length === 2, `a story missing a chapter says so: ${p2 && p2.note}`);
}
const est = m.collection.sections.flatMap((s) => s.items).find((b) => b.title === "Esther");
ok(est.note === "Chapter 5 isn't recorded.", `Esther says so: ${est.note}`);
ok(m.steps[0].panels[0].blocks[0].items[0] === m.steps[0].carry, "day 1's question is its afterwards and the line to carry");
{ // the one cartridge check, from the verger submodule (or VERGER=path)
  const vchk = path.join(process.env.VERGER || path.join(__dirname, "../../../verger"), "tools/check.js");
  if (fs.existsSync(vchk)) { const c = require(vchk).check(m, null); ok(c.errors.length === 0, "the year passes Verger's cartridge check" + (c.errors.length ? ": " + c.errors.slice(0, 5).join(" | ") : "")); }
  else console.log("  note: verger/ is empty (git submodule update --init), so Verger's cartridge check was skipped");
}
const some = R.manifest(cart, r, { [r.tracks[0].id]: { seconds: 200 } });
ok(some.tracks.length === 1 && some.steps[0].tracks.length === 1 && some.steps[1].tracks.length === 0, "only finished recordings go in");
const pl = R.playlists(r, (id) => `01 Genesis/${id}.mp3`);
ok(pl.length === 365 && pl[0].text.includes("../01 Genesis/BIB-01-001.mp3"), "a playlist a day for plain players");
// a new reading cartridge from the same recordings, named as they are: every chapter placed and a plan that plays
{ const all = fs.readFileSync(tree, "utf8").split("\n").map((l) => l.replace(/^[│├└─\s]+/, "").trim()).filter((n) => /\.(m4a|mp3)$/i.test(n));
  const fl = all.map((n, i) => ({ path: `Chapters/${n}`, name: n, size: 1000 + i, mtime: 1 }));
  const m = R.newCartridge({ title: "The Bible", files: fl, perDay: 3 });
  const nr = R.resolve(m.cart, { books: m.books, plan: m.plan, splits: "", lists: "" }, fl);
  ok(nr.errors.length === 0 && m.bookCount === 75 && m.days > 400, `made from the file names: ${m.bookCount} books, ${m.chapters} chapters, ${m.days} days${nr.errors.length ? "; " + nr.errors.slice(0, 3).join(" | ") : ""}`);
  ok(m.unplaced.every((p) => /Journal|^Chapters\/1 Chronicles 1 1\.|BONUS/.test(p)) && m.unplaced.length >= 2, "only the journals and the odd file are left out: " + m.unplaced.length);
  ok(/^\d+\tProverbs\tProverbs 1:1-33; Proverbs 2:1-22; Proverbs 3:1-35$/m.test(m.plan), "Proverbs, recorded in parts, is named by its verses");
}
process.exit(fail ? 1 : 0);
