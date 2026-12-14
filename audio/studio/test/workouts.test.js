// A workout cartridge from a lifting program, with no recordings: node workouts.test.js
// Builds cartridges/example-workouts, runs Verger's cartridge check on it, and checks that the plain workouts file
// stands in when the program is gone and makes the same days.
const fs = require("fs"), path = require("path"), W = require("../workouts.js"), L = require("../../../verger/tools/liftoscript.js");
let fail = 0; const ok = (c, m) => { console.log((c ? "PASS " : "FAIL ") + m); if (!c) fail++; };
const dir = path.join(__dirname, "../../../cartridges/example-workouts");
const disk = (p) => { try { return fs.readFileSync(path.join(dir, p), "utf8"); } catch { return null; } };
const cj = JSON.parse(disk("cartridge.json"));
const vchk = path.join(process.env.VERGER || path.join(__dirname, "../../../verger"), "tools/check.js");
const check = fs.existsSync(vchk) ? require(vchk).check : null;
const canon = (x) => JSON.stringify(x, (k, v) => (v && typeof v === "object" && !Array.isArray(v) ? Object.fromEntries(Object.keys(v).sort().map((q) => [q, v[q]])) : v));
(async () => {
  const a = await W.build(cj, disk);
  if (a.warnings.length) console.log("  notes:\n   - " + a.warnings.join("\n   - "));
  ok(a.from === cj.workouts && !a.fellBack, "reads the program named in cartridge.json");
  ok(a.manifest.steps.length === 4 && a.manifest.groups.length === 2, `two weeks of two days: ${a.manifest.steps.map((s) => s.id).join(", ")}`);
  ok(a.manifest.steps.every((s) => s.id.startsWith("ew-")), "day ids start with the cartridge's code");
  const day1 = a.manifest.steps[0], work = day1.panels.find((p) => p.start);
  ok(work && work.guided.moves.length > 0 && work.guided.advance === "tap", `day 1 starts a walk-through of ${work && work.guided.moves.length} moves, tap to go on`);
  ok(day1.panels.some((p) => p.id.startsWith("page-") && /Breathing/.test(p.title)), "the Breathing page comes in from Source/pages");
  ok(work.guided.moves.some((m) => m.page && m.name === "Rest"), "rests after the bench press show that page");
  ok(/^\/\/\/ Made from program\.liftoscript/.test(a.plain || ""), "writes the plain workouts file from the program");
  ok(a.manifest.end && a.manifest.end.title === cj.end.title, "keeps the cartridge's closing page");
  ok(a.manifest.shelf === "Training", "carries its shelf to Verger");
  if (check) { const c = check(a.manifest, null); ok(c.errors.length === 0, "passes Verger's cartridge check" + (c.errors.length ? ": " + c.errors.slice(0, 5).join(" | ") : "")); }
  else console.log("note: verger/ is empty (git submodule update --init), so Verger's cartridge check was skipped");
  // the program is gone: the plain file stands in, and makes the same days
  const plainOnly = (p) => (p === cj.workouts ? null : p === W.PLAIN ? a.plain : disk(p));
  const b = await W.build(cj, plainOnly);
  ok(b.fellBack && b.from === W.PLAIN, "with the program gone, the plain workouts file stands in and Sacristan says so");
  const strip = (m) => Object.assign({}, m, { version: 0 });
  ok(canon(strip(b.manifest)) === canon(strip(a.manifest)), "the plain file makes the very same days");
  ok(b.plain === null, "nothing is written over the plain file when it is the source");
  // edited by hand: a fourth set and auto advance
  const edited = a.plain.replace("Bench Press / 3x8", "Bench Press / 4x8");
  const c2 = await W.build(Object.assign({}, cj, { workouts: W.PLAIN, advance: "auto" }), (p) => (p === W.PLAIN ? edited : disk(p)));
  const bench = c2.manifest.steps[0].panels.find((p) => p.start).guided;
  ok(bench.advance === "auto" && bench.moves.filter((m) => /Bench/.test(m.name)).length === 4, "a hand edit (4 sets, go on by itself) shows up in the days");
  // what can go wrong says so plainly
  const err = async (c, r) => { try { await W.build(c, r); return ""; } catch (e) { return e.message; } };
  ok(/no Source\/workouts\.txt/.test(await err(cj, () => null)), "no program and no plain file: says which files to add");
  ok(/no exercises/.test(await err(cj, (p) => (p === cj.workouts ? "# Week 1\n## Day 1\n" : null))), "a program with no exercises says so");
  ok(/advance/.test(await err(Object.assign({}, cj, { advance: "sometimes" }), disk)), "an unknown advance setting says what it can be");
  ok(W.outline(a.program)[0].exercises[0] === "Bench Press 3×", "the outline for the screen");
  console.log(fail ? `${fail} FAILED` : "ALL PASS"); process.exit(fail ? 1 : 0);
})();
