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
  function outline(program) {
    const out = [];
    program.weeks.forEach((wk) => wk.days.forEach((d) => out.push({ week: wk.title, day: d.title, exercises: d.exercises.map((e) => `${e.name} ${e.sets.length}×`) })));
    return out;
  }

  return { build, outline, settings, PLAIN };
})();
if (typeof module !== "undefined") module.exports = Workouts;
