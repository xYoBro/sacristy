// Workouts: a cartridge of training days made from a lifting program, with no recordings.
// cartridge.json names the one file that is the source:
//   "workouts": "Source/program.liftoscript"   a Liftosaur program (Source/workouts.txt is written again from it)
//   "workouts": "Source/workouts.txt"          the plain workouts file, edited by hand
// If the program file is gone, the plain file stands in for it, and Sacristan says so.
// The program becomes Verger steps through Verger's own converter (verger/tools/liftoscript.js, from the verger
// submodule), and "/// page: name.md" lines bring in pages from Source/pages through verger/tools/pages.js.
// No browser APIs here: read(path) is given in, so it runs in Node too (test/workouts.test.js).
const Workouts = (() => {
  const L = typeof VergerLiftoscript !== "undefined" ? VergerLiftoscript : require("../../verger/tools/liftoscript.js");
  const P = typeof VergerPages !== "undefined" ? VergerPages : require("../../verger/tools/pages.js");
  const PLAIN = "Source/workouts.txt";
  const fail = (msg) => { const e = new Error(msg); e.cartridge = true; throw e; };

  // cartridge.json with what a workout cartridge assumes when it doesn't say.
  function settings(c) {
    for (const k of ["code", "title", "workouts"]) if (!c[k]) fail(`cartridge.json: needs a "${k}".`);
    if (!/\.(liftoscript|txt)$/i.test(c.workouts)) fail(`cartridge.json: "workouts" names a .liftoscript program or ${PLAIN}.`);
    if (c.advance && !["tap", "auto"].includes(c.advance)) fail(`cartridge.json: "advance" is "tap" (wait for a tap after each rest) or "auto" (go on by itself).`);
    if (c.sessions != null && !(Number.isInteger(c.sessions) && c.sessions >= 1 && c.sessions <= 1000)) fail(`cartridge.json: "sessions" is how many workouts to write out, a whole number like 36.`);
    if (c.perWeek != null && !(Number.isInteger(c.perWeek) && c.perWeek >= 1 && c.perWeek <= 7)) fail(`cartridge.json: "perWeek" is how many workouts fall in a week, 1 to 7.`);
    return Object.assign({ pace: "free", advance: "tap", rest: 120, perWeek: 3 }, c, {
      id: c.id || c.code.toLowerCase(),
      words: Object.assign({ step: "Day", steps: "Days", group: "Week", groups: "Weeks" }, c.words || {}),
    });
  }

  // Everything Sacristan shows and packs. read(path) → the file's text, or null if it isn't there.
  async function build(cj, read) {
    const cart = settings(cj), warnings = [];
    let from = cart.workouts, text = await read(from), fellBack = false;
    if (text == null && from !== PLAIN) {
      text = await read(PLAIN);
      if (text == null) fail(`There's no ${from}, and no ${PLAIN} to stand in for it.`);
      fellBack = true; from = PLAIN;
    }
    if (text == null) fail(`There's no ${from}. Put the workouts there.`);
    const program = L.parse(text);
    warnings.push(...program.warnings);
    if (!program.weeks.some((w) => w.days.some((d) => d.exercises.length))) fail(`${from} has no exercises yet.`);
    const pageText = {};
    for (const wk of program.weeks) for (const d of wk.days) for (const ex of d.exercises) if (ex.page && !(ex.page in pageText)) pageText[ex.page] = await read("Source/pages/" + ex.page);
    const images = new Set();
    const pages = (name) => {
      if (pageText[name] == null) return null;
      const pg = P.fromFile("pages/" + name, pageText[name]);
      for (const w of pg.warnings || []) warnings.push(`${name}: ${w}`);
      for (const b of pg.blocks) if (b.t === "image" || b.t === "file") images.add(b.src);
      return pg;
    };
    // "sessions": the program's days taken in turn (A, B, A, B…) until there are that many, "perWeek" to a week.
    // Ids stay the same from one pack to the next, so packing again after the program changes keeps each place.
    let shaped = program;
    if (cart.sessions) {
      const days = program.weeks.flatMap((w) => w.days.filter((d) => d.exercises.length));
      const weeks = [];
      for (let n = 0; n < cart.sessions; n++) {
        const w = Math.floor(n / cart.perWeek);
        (weeks[w] = weeks[w] || { title: "", notes: [], days: [] }).days.push(JSON.parse(JSON.stringify(days[n % days.length])));
      }
      shaped = Object.assign({}, program, { weeks });
    }
    const made = L.toSteps(shaped, { prefix: cart.code.toLowerCase(), rest: cart.rest, advance: cart.advance, pages });
    warnings.push(...made.warnings);
    if (cart.sessions) {
      made.steps.forEach((st, i) => { st.label = `${cart.words.step} ${i + 1}`; });
      for (const g of made.groups) g.title = made.steps.filter((st) => st.group === g.id).map((st) => st.title).join(", ");
    }
    const manifest = { verger: 1, id: cart.id, title: cart.title, version: new Date().toISOString().slice(0, 10), pace: cart.pace, words: cart.words, groups: made.groups, steps: made.steps };
    for (const k of ["subtitle", "author", "end", "shelf"]) if (cart[k]) manifest[k] = cart[k];
    // the plain file: written again from the program, so it is always there to edit if the program goes away
    const plain = from === PLAIN ? null : L.toText(program, from.split("/").pop());
    return { cart, manifest, program, from, fellBack, plain, images: [...images], warnings };
  }

  // A line per day, for the screen: "Week 1 · Push: Bench Press, Plank".
  // "3 × 8", "3 × 8–12", or for a timed set "3 × 30 s"
  function setsLine(sets) {
    if (!sets.length) return "";
    const timed = sets.every((s) => s.seconds), n = [...new Set(sets.map((s) => (timed ? s.seconds : s.reps)).filter((x) => x != null))];
    return !n.length ? ` ${sets.length} sets` : ` ${sets.length} × ${n.length > 1 ? Math.min(...n) + "–" + Math.max(...n) : n[0]}${timed ? " s" : ""}`;
  }
  function outline(program) {
    const out = [];
    program.weeks.forEach((wk) => wk.days.forEach((d) => out.push({ week: wk.title, day: d.title, exercises: d.exercises.map((e) => e.name + setsLine(e.sets)) })));
    return out;
  }


  // A new workout cartridge from Sacristan's New cartridge page: a name and a pasted program (Liftoscript, or the
  // plain workouts file). → { cart, json, program, summary }. The caller writes cartridge.json and Source/program.liftoscript.
  function newCartridge({ title, program, step = "Day", group = "Week", advance = "tap", sessions = "", perWeek = 3, shelf = "Training" }) {
    const t = String(title || "").replace(/\s+/g, " ").trim();
    if (!t) fail("Give it a name.");
    const text = String(program || "").replace(/\r\n?/g, "\n").trim();
    if (!text) fail("Paste the program into the box.");
    const sum = summary(text);
    if (!sum.days.length) fail("That program has no exercises Sacristan could read. Check that each day starts with “## ” and each exercise has its sets, like “Squat / 3x5”.");
    const plural = (w) => (/(s|x|ch|sh)$/i.test(w) ? w + "es" : /[^aeiou]y$/i.test(w) ? w.slice(0, -1) + "ies" : w + "s");
    const words = t.split(" ").filter((w) => /[A-Za-z0-9]/.test(w));
    let code = words.length > 1 ? words.slice(0, 4).map((w) => w.replace(/[^A-Za-z0-9]/g, "")[0] || "").join("") : t.replace(/[^A-Za-z0-9]/g, "").slice(0, 3);
    code = ((code.length < 2 ? code + "W" : code) || "LIFT").toUpperCase();
    const id = t.toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "workouts";
    const cart = { cartridge: 1, id, code, title: t };
    if (String(shelf || "").trim()) cart.shelf = String(shelf).trim();
    Object.assign(cart, { pace: "free", workouts: "Source/program.liftoscript", advance: advance === "auto" ? "auto" : "tap", rest: 120,
      words: { step, steps: plural(step), group, groups: plural(group) } });
    const n = sessions === "" || sessions == null ? null : Number(sessions);
    if (n != null) {
      if (!Number.isInteger(n) || n < 1 || n > 1000) fail("Sessions is a whole number, like 36, or leave it empty.");
      cart.sessions = n; cart.perWeek = Number(perWeek) || 3;
    }
    const total = cart.sessions || sum.days.length;
    cart.end = { title: total === 1 ? "It's done." : `All ${total} ${cart.words.steps.toLowerCase()} are done.`, text: `Every ${cart.words.step.toLowerCase()} is still here.` };
    settings(cart);   // the same checks as opening it
    return { cart, json: JSON.stringify(cart, null, 2) + "\n", program: text + "\n", summary: sum };
  }

  // What a pasted program holds, for the New cartridge page: its days and what was left out.
  function summary(text) {
    let prog;
    try { prog = L.parse(String(text || "")); } catch (e) { return { days: [], warnings: [e.message] }; }
    const days = [];
    prog.weeks.forEach((wk) => wk.days.forEach((d) => { const ex = d.exercises.filter((e) => e.sets && e.sets.length); if (ex.length) days.push({ week: wk.title, day: d.title, exercises: ex.map((e) => e.name) }); }));
    return { days, weeks: prog.weeks.length, warnings: prog.warnings };
  }

  return { build, outline, settings, newCartridge, summary, PLAIN };
})();
if (typeof module !== "undefined") module.exports = Workouts;
