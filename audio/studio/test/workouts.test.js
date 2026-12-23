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
  ok(W.outline(a.program)[0].exercises[0] === "Bench Press 3 × 8", "the outline for the screen");
  // "sessions": the program's days taken in turn, "perWeek" to a week
  const ab = "# Week 1\n## Day A\nSquat / 3x5 / 90s\n\n## Day B\nBench Press / 3x5 / 90s\n";
  const sc = { code: "AB", title: "A and B", workouts: "Source/program.liftoscript", sessions: 7, words: { step: "Session", steps: "Sessions" } };
  const s7 = await W.build(sc, (p) => (p === sc.workouts ? ab : null));
  const st = s7.manifest.steps, gs = s7.manifest.groups;
  ok(st.length === 7 && gs.length === 3, "7 sessions at 3 a week: 7 steps over 3 weeks");
  ok(st.map((x) => x.title).join() === "Day A,Day B,Day A,Day B,Day A,Day B,Day A", "A and B take turns, across the weeks too");
  ok(st[3].label === "Session 4" && st[3].group === gs[1].id && gs[1].title === "Day B, Day A, Day B", "labels count on through the weeks; a week is named by its days");
  ok(st[0].id === "ab-w01-d1" && st[6].id === "ab-w03-d1", "ids stay the same each time it is packed");
  const s7b = await W.build(sc, (p) => (p === sc.workouts ? ab.replace("3x5", "5x5") : null));
  ok(canon(s7b.manifest.steps.map((x) => x.id)) === canon(st.map((x) => x.id)), "a changed program keeps the same ids, so places are kept");
  ok(/Week 1/.test(s7.plain) && !/Week 3/.test(s7.plain), "the plain file stays the program itself, not the 7 sessions");
  const s4 = await W.build(Object.assign({}, sc, { sessions: 4, perWeek: 2 }), (p) => (p === sc.workouts ? ab : null));
  ok(s4.manifest.groups.length === 2 && s4.manifest.steps.length === 4, "perWeek sets the weeks");
  ok(/sessions/.test(await err(Object.assign({}, sc, { sessions: 0 }), () => ab)), "a wrong sessions number says what it should be");
  ok(/perWeek/.test(await err(Object.assign({}, sc, { perWeek: 9 }), () => ab)), "a wrong perWeek says what it should be");
  // a new workout cartridge from a pasted program (Sacristan's New cartridge page)
  const nc = W.newCartridge({ title: "Two Day Lift", program: ab, step: "Session", sessions: "12" });
  ok(nc.cart.code === "TDL" && nc.cart.sessions === 12 && nc.cart.perWeek === 3 && nc.cart.shelf === "Training" && /All 12 sessions are done/.test(nc.json), "a new cartridge: code, sessions, shelf and ending from a name and a paste");
  const ncb = await W.build(nc.cart, (p) => (p === nc.cart.workouts ? nc.program : null));
  ok(ncb.manifest.steps.length === 12 && ncb.manifest.groups.length === 4, "and it builds: 12 sessions over 4 weeks");
  ok(/no exercises Sacristan could read/.test((() => { try { W.newCartridge({ title: "X", program: "just words" }); } catch (e) { return e.message; } })()), "a paste with no exercises says what to fix");
  ok(/name/.test((() => { try { W.newCartridge({ title: " ", program: ab }); } catch (e) { return e.message; } })()), "no name says so");
  console.log(fail ? `${fail} FAILED` : "ALL PASS"); process.exit(fail ? 1 : 0);
})();
