// node whole.test.js: the one cartridge file (whole.js): a Recordings start, filing, the check, and what Verger plays.
const W = require("../whole.js");
const path = require("path"), fs = require("fs");
const VERGER = process.env.VERGER || path.join(__dirname, "..", "..", "..", "verger");
const VC = require(path.join(VERGER, "tools", "check.js"));
let fail = 0; const ok = (c, m) => { console.log((c ? "PASS " : "FAIL ") + m); if (!c) fail++; };

// a new Recordings cartridge: an open shelf, nothing in it yet
const c0 = W.blank({ title: "Home life", shelf: "Family" });
ok(c0.cartridge === 2 && c0.id === "home-life" && c0.code === "HL" && c0.start === "recordings", "a new cartridge: version 2, id and code from its name");
ok(c0.collection.word === "Recordings" && c0.pace === "free" && !c0.steps.length, "it starts as an open shelf, any pace");
ok(!W.check(c0).errors.length && /Nothing to play yet/.test(W.check(c0).warnings.join(" ")), "empty but sound: one note that nothing plays yet");
let threw = ""; try { W.blank({ title: "  " }); } catch (e) { threw = e.message; } ok(/name/.test(threw), "a cartridge needs a name");

// names
ok(W.recordingName("2026-12-10", "First snow", "M4A") === "2026-12-10 First snow.m4a", "a recording is named by date, then title, its own kind of file kept");
ok(W.recordingName("", "What/now?", "mp3") === "What now.mp3", "names safe on any computer");
ok(JSON.stringify(W.fromName("2026-12-10 First snow.m4a")) === JSON.stringify({ date: "2026-12-10", title: "First snow" }), "a date at the start of a file name is read");
ok(W.fromName("20251224_183005 Carols.m4a").date === "2025-12-24" && W.fromName("20251224_183005 Carols.m4a").title === "Carols", "a phone's date and time stamp too");
ok(W.fromName("New Recording 12.m4a").date === "" && W.fromName("New Recording 12.m4a").title === "New Recording 12", "no date: the name is the title");

// filing: ids given once, sections by year newest first, items newest first
let c = c0, r;
r = W.file(c, { title: "First snow", date: "2026-12-10", ext: "m4a", from: "Inbox/First snow.m4a", filed: "2026-12-14T00:00:00Z" }); c = r.cart;
ok(r.rec.id === "r-0001" && r.rec.file === "Recordings/2026/2026-12-10 First snow.m4a" && r.item.id === "i-0001", "the first recording: r-0001, in Recordings/2026, with a shelf item");
ok(c0.recordings.length === 0, "filing never changes the cartridge it was given");
c = W.file(c, { title: "A bedtime story", date: "2025-08-02", ext: "m4a" }).cart;
c = W.file(c, { title: "Grace", date: "2026-11-26", ext: "mp3" }).cart;
c = W.file(c, { title: "Christmas morning", date: "2026-12-25", ext: "m4a", section: "Christmas" }).cart;
c = W.file(c, { title: "Grace", date: "2026-11-26", ext: "mp3" }).cart;
ok(c.collection.sections.map((s) => s.title).join(",") === "2026,2025,Christmas", "year sections newest first, a named section after them: " + c.collection.sections.map((s) => s.title).join(","));
ok(c.collection.sections[0].items.map((i) => i.title).join(",") === "First snow,Grace,Grace", "items newest first within a section");
ok(c.recordings.map((x) => x.id).join(",") === "r-0001,r-0002,r-0003,r-0004,r-0005", "ids in order, never reused");
ok(c.recordings[4].file === "Recordings/2026/2026-11-26 Grace 2.mp3", "two of the same name and date don't share a file: " + c.recordings[4].file);
threw = ""; try { W.file(c, { title: "X", date: "12/10/2026" }); } catch (e) { threw = e.message; } ok(/2026-12-10/.test(threw), "a date written another way is refused with an example");
// an id never comes back, even after its recording and item are gone
const gone = JSON.parse(JSON.stringify(c)); gone.recordings.pop(); gone.collection.sections[0].items.pop();
ok(W.file(gone, { title: "Later", date: "2026-12-30", ext: "m4a" }).rec.id === "r-0006", "a removed id is never given again");
ok(W.usedBy(c, "r-0002").length === 1 && W.usedBy(c, "r-0002")[0].section === "2025", "where a recording is heard");

// the check
ok(!W.check(c).errors.length, "the filed cartridge checks clean: " + W.check(c).errors.join(" "));
const bad = JSON.parse(JSON.stringify(c)); bad.collection.sections[0].items[0].tracks = ["r-0099"]; bad.code = "hl";
ok(W.check(bad).errors.some((e) => /r-0099/.test(e)) && W.check(bad).errors.some((e) => /short code/.test(e)), "a missing recording and a bad code are named");

// what Verger plays: finished recordings only
const done = { "r-0001": { seconds: 61.234 }, "r-0002": { seconds: 300 }, "r-0004": { seconds: 120 } };
const { manifest: m } = W.manifest(c, done, "2026-12-14");
ok(m.verger === 1 && m.id === "home-life" && m.version === "2026-12-14" && m.shelf === "Family" && Array.isArray(m.steps) && !m.steps.length, "a shelf alone: verger 1, no steps");
ok(m.tracks.map((t) => t.id).join(",") === "r-0001,r-0002,r-0004" && m.tracks[0].src === "audio/r-0001.mp3" && m.tracks[0].seconds === 61.23, "only finished recordings, as tracks");
ok(m.collection.sections.map((s) => `${s.title}:${s.items.length}`).join(",") === "2026:1,2025:1,Christmas:1", "items with nothing finished stay off the shelf");
ok(m.collection.sections[0].items[0].date === "2026-12-10", "an item keeps its date");
const vc = VC.check(m, new Set(m.tracks.map((t) => t.src)));
ok(!vc.errors.length && !vc.warnings.length, "Verger's own check passes it: " + vc.errors.concat(vc.warnings).join(" "));
const none = W.manifest(c, {}, "x").manifest;
ok(VC.check(none).errors.length > 0, "with nothing finished, Verger's check refuses it (so it's never packed)");

// a path as well: steps that play recordings, a group, a library page, a closing line
const p = JSON.parse(JSON.stringify(c));
p.words.step = "Evening"; p.words.steps = "Evenings";
p.groups = [{ id: "g-0001", title: "Advent" }];
p.steps = [{ id: "s-0001", title: "The first candle", group: "g-0001", aim: "Light one.", tracks: ["r-0001", "r-0002"] }, { id: "s-0002", title: "Waiting", group: "g-0001", tracks: ["r-0003"] }, { id: "s-0003", title: "Quiet", group: "g-0001", blocks: [{ t: "p", text: "No recording tonight." }] }];
p.library = [{ id: "p-0001", title: "The grace we say", cue: true, blocks: [{ t: "prayer", text: "Bless us, O Lord." }] }];
p.end = { title: "That's Advent.", text: "Every evening is still here." };
ok(!W.check(p).errors.length, "a path checks clean");
const mp = W.manifest(p, done, "v").manifest;
ok(mp.steps.map((s) => s.id).join(",") === "s-0001,s-0003" && mp.steps[0].tracks.join(",") === "r-0001,r-0002", "a step whose recordings aren't finished waits; a step with none (Done) stays");
ok(mp.words.step === "Evening" && mp.groups.length === 1 && mp.library.length === 1 && mp.end.title === "That's Advent.", "words, groups, library and the closing line go across");
const vp = VC.check(mp, new Set(mp.tracks.map((t) => t.src)));
ok(!vp.errors.length, "Verger's check passes the path too: " + vp.errors.join(" "));
// words on a page, both ways, and the questions afterwards
const md = "## Before you start\n\nSit down together.\n\n> Bless us, O Lord.\n\n- one\n- two\n\n? What did you hear?";
const bl = W.textBlocks(md);
ok(bl.map((b) => b.t).join(",") === "h,p,prayer,ul,questions", "page text becomes blocks: " + bl.map((b) => b.t).join(","));
ok(W.blocksText(bl) === md, "and back to the same text");
ok(W.blocksText([{ t: "passage", ref: "Ps 1", verses: [] }]) === null, "a block the text can't hold says so");
const st = { id: "s-0001", title: "x" };
W.setQuestions(st, ["What stayed with you?", " ", "Who will you tell?"]);
ok(W.questionsOf(st).join("|") === "What stayed with you?|Who will you tell?" && st.panels[0].after === true && st.panels[0].hint === "2 questions", "questions afterwards go on the step's closing page");
W.setQuestions(st, []); ok(!st.panels, "and come off it");
/* ---------- a recording still to be made (whole-voice.js reads it aloud) ---------- */
{
  let c = W.blank({ title: "Harbour" }), r;
  ({ cart: c, rec: r } = W.draft(c, { title: "Open water", date: "2026-12-10", words: "One.\n\nTwo.", place: { section: "" } }));
  ok(r.draft && !r.file && c.collection.sections[0].title === "2026" && c.collection.sections[0].items[0].tracks[0] === r.id, "a planned recording has its place before it has a file");
  ok(!W.check(c).errors.length && W.check(c).warnings.some((x) => /still to be recorded/.test(x)), "the check says it's waiting, and it's no error");
  ok(!W.manifest(c, {}).manifest.tracks.length && !W.manifest(c, {}).manifest.collection, "and it stays out of what's packed");
  c.collection.sections = [{ title: "Tales", door: "a", items: [] }, { title: "Tales", door: "b", items: [] }]; c.collection.doors = [{ id: "a", title: "A" }, { id: "b", title: "B" }];
  const two = W.draft(c, { title: "Second", place: { sectionAt: 1 } }).cart;
  ok(!two.collection.sections[0].items.length && two.collection.sections[1].items.length === 1, "it goes in the very section asked for, though another has the same name");
  const count = (p) => p.join(" ").split(/\s+/).length, long = W.parts("Out here the water has its own weather. ".repeat(40));
  ok(long.length === 3 && long.every((p) => count(p) <= 120 && count(p) > 90) && long.flat().join(" ").split(/\s+/).length === 320, "long words are cut into parts of about one length, and none is lost");
  ok(JSON.stringify(W.parts("Leader:\n> Lord, hear us.\n> Lord, stay.\n\nRoses are red\nViolets are blue")) === JSON.stringify([["Leader:", "> Lord, hear us.\n> Lord, stay.", "Roses are red\nViolets are blue"]]), "a verse keeps its lines, and lines said together stand apart: " + JSON.stringify(W.parts("Leader:\n> Lord, hear us.\n> Lord, stay.\n\nRoses are red\nViolets are blue")));
  c = W.blank({ title: "X" }); c.recordings = [{ id: "r-0001", title: "First snow", file: "Recordings/2026/2026-12-23 First snow.wav" }];
  ok(W.freeFile(c, "2026", "2026-12-23", "First snow", "flac") === "Recordings/2026/2026-12-23 First snow 2.flac", "a new file never shares a name with another recording, whatever its kind: the words beside it go by that name");
  c.recordings = [{ id: "t12", title: "From the Desk", file: "Recordings/a.webm" }]; ok(!W.check(c).errors.length, "ids from the earlier Desk are kept as they are");
}
process.exit(fail ? 1 : 0);
