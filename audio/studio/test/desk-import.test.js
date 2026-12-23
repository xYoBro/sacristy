// A work made in the earlier Desk, read as a cartridge (desk-import.js). The fixture was made by that Desk itself, as it
// was released (Sacristy decdfc0): one part imported, one recorded, one still to be read, and the cartridge it packed.
const fs = require("node:fs"), path = require("node:path"), { execFileSync } = require("node:child_process");
global.Whole = require("../whole.js");
const D = require("../desk-import.js"), dir = path.join(__dirname, "fixtures/desk");
let bad = 0; const ok = (x, name) => { console.log((x ? "PASS " : "FAIL ") + name); if (!x) bad++; };
const src = () => JSON.parse(fs.readFileSync(path.join(dir, "Sacristan.json"), "utf8"));
const packed = JSON.parse(execFileSync("unzip", ["-p", path.join(dir, "A winter walk.verger.zip"), "verger.json"]));
const { cart: c, files, texts, pictures, notes } = D.toWhole(src());
ok(!Whole.check(c).errors.length, "the cartridge checks clean: " + Whole.check(c).errors.join("; "));
const m = Whole.manifest(c, { t1: { seconds: 4 }, t5: { seconds: 3 } }).manifest;
ok(m.id === packed.id && m.pace === packed.pace, "the same cartridge id and pace as the one on phones");
ok(JSON.stringify(m.steps.map((s) => [s.id, s.title, s.tracks])) === JSON.stringify(packed.steps.map((s) => [s.id, s.title, s.tracks])), "the same steps, so days done stay done");
ok(JSON.stringify(m.tracks.map((t) => t.id)) === JSON.stringify(packed.tracks.map((t) => t.id)), "the same tracks, so what's been heard stays heard");
const shelf = (x) => JSON.stringify([x.doors, x.sections.map((s) => [s.door, s.title, s.items.map((i) => [i.id, i.title, i.tracks])])]);
ok(shelf(m.collection) === shelf(packed.collection), "the same doors, sections and books");
const takes = fs.readdirSync(dir).filter((n) => /^take-/.test(n)).sort();
ok(JSON.stringify(files.map((f) => f.from).sort()) === JSON.stringify(takes), "every take comes across once, kept or not");
ok(new Set(files.map((f) => f.to.toLowerCase())).size === files.length, "no two files share a name");
ok(files.some((f) => f.to === "Recordings/A morning/River.webm") && files.some((f) => f.to.startsWith("Recordings/Earlier takes/River · Second reading")), "a kept take is named for its part, the others go to Earlier takes");
const ice = c.recordings.find((r) => r.title === "Ice");
ok(ice.draft && ice.words === "The pond has gone still.\n\nListen." && c.steps.some((s) => s.tracks[0] === ice.id), "a part not read yet waits to be recorded, with its words and its place");
ok(texts.some((t) => t.to === "Recordings/A morning/River.txt" && t.text === "A river is flowing.\n"), "the words go beside the recording");
ok(notes.some((n) => /First snow/.test(n)), "words changed after the take are mentioned");
ok(pictures.length === 2 && pictures[0].for === "Cartridge" && pictures[0].drawn === 0 && pictures[1].for === "First snow" && pictures[1].licence === "MIT", "its cover and pictures, with their credit");
// names that clash, takes shared by parts, things out of the ordinary
const w = src(); w.items[2].title = "River"; w.items[2].group = "A morning"; w.items[2].takes = ["Second reading.wav"]; w.items[2].audio = "Second reading.wav"; w.items[0].title = " ";
const twin = D.toWhole(w);
ok(!Whole.check(twin.cart).errors.length && new Set(twin.cart.recordings.map((r) => r.file)).size === 3, "two parts with one name each keep a file of their own: " + Whole.check(twin.cart).errors);
ok(twin.files.filter((f) => f.to === twin.cart.recordings[2].file).length === 1, "a take kept by one part and only listed by another still reaches the part that keeps it");
for (const [name, change] of [["a newer version", (x) => (x.desk = 3)], ["a file name that leaves the folder", (x) => (x.assets["Voice 1"].file = "../take-1.wav")], ["a plan naming a part that isn't there", (x) => x.order.push(77)], ["a kept take that isn't listed", (x) => (x.items[1].audio = "gone")]]) {
  const x = src(); change(x); let no = ""; try { D.toWhole(x); } catch (e) { no = e.message; } ok(/isn't one this studio can read/.test(no), `${name} is turned away`);
}
process.exit(bad ? 1 : 0);
