/* ---------- Shape: an LLM sets out a one-file cartridge's shape, checked here, and the maker's checklist ----------
   Sacristan writes a prompt (how Verger works, the usual patterns, the cartridge as it is now, and each filed
   recording's id, date and opening words). The maker pastes it into any LLM and pastes the whole answer back. The
   answer comes in one fixed shape, the same lines the prompt shows the cartridge in:

     CARTRIDGE Home life                    its name
     SHELF Family
     BRIEF The kids | To hear our family as it was | An open collection, by year
     PACE free                              free or daily
     MOVING anywhere                        anywhere, shelf or nowhere
     WORDS Evening | Evenings | Week | Recordings | Library
     END That's the whole course. | Every evening is still here.

     PART Week 1                            the steps after it are in it
     STEP The first candle | r-0001 r-0002  plays these in a row; "| Done" plays nothing
     AIM …   READ …   ASK …   CARRY …   LINK <library page>
     PAGE Reading | 3 lines                 a page of the step; TEXT lines, MOVE <name> | <line>

     DOOR Selections | reading | readings   two or more ways into a big collection
     SECTION 2026 | Selections
     ITEM First snow | r-0003 | 2026-12-10 | a note
     START HERE First snow

     LIBRARY Grace before meals             TEXT lines; FIRST LETTERS
     NAME r-0001 | First snow               a recording's own title, to correct it

   Everything is checked before anything changes: ids a phone keeps its place by are kept (a step or item that plays
   the same recordings, or has the same title, keeps its id), and nothing hand-written is lost (the brief, an aim, a
   page or questions the answer doesn't mention stay as they were). Then Whole.check. No browser APIs: runs in Node. */
const Shape = (() => {
  const W = () => (typeof Whole !== "undefined" ? Whole : require("./whole.js"));
  const clean = (v) => String(v == null ? "" : v).replace(/\s+/g, " ").trim();
  const key = (v) => clean(v).normalize("NFC").replace(/[“”"'‘’`*_]/g, "").toLowerCase();
  const copy = (x) => JSON.parse(JSON.stringify(x));
  const len = (s) => { const m = Math.max(1, Math.round(s / 60)); return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, "0")} min`; };
  const PACES = { free: "free", any: "free", daily: "daily", "one a day": "daily" };
  const SEEKS = ["anywhere", "shelf", "nowhere"];
  const KEYS = ["START HERE", "FIRST LETTERS", "CARTRIDGE", "SHELF", "BRIEF", "PACE", "MOVING", "WORDS", "END", "PART", "STEP", "AIM", "READ",
    "PAGE", "TEXT", "MOVE", "ASK", "CARRY", "LINK", "DOOR", "SECTION", "ITEM", "LIBRARY", "NAME"];

  /* ---------- the cartridge as lines: shown in the prompt, and the shape an answer comes back in ---------- */
  const md = (blocks) => { const t = W().blocksText(blocks); return t == null ? [] : t.split("\n").filter((l) => l.trim()); };
  function asLines(c, preview = false) {
    const out = [], w = c.words || {}, b = c.brief || {}, recs = new Set((c.recordings || []).map((r) => r.id));
    const plays = (ids) => ((ids || []).filter((id) => recs.has(id)).join(" ") || "Done");
    out.push(`CARTRIDGE ${c.title}`, `SHELF ${c.shelf || "none"}`, `BRIEF ${clean(b.for) || "?"} | ${clean(b.why) || "?"} | ${clean(b.way) || "?"}`,
      `PACE ${c.pace || "free"}`, `MOVING ${c.seek || "anywhere"}`,
      `WORDS ${w.step || "Step"} | ${w.steps || "Steps"} | ${w.group || "Part"} | ${(c.collection && c.collection.word) || "Recordings"} | ${w.library || "Library"}`);
    if (c.end && (c.end.title || c.end.text)) out.push(`END ${c.end.title || ""} | ${c.end.text || ""}`);
    if (preview) {
      const fields = [["For",b.for],["Why",b.why],["Way through",b.way]].filter(([,v]) => clean(v) && clean(v) !== "?");
      out.splice(2,1,...fields.map(([label,value]) => label + " · " + clean(value)));
    }
    const gname = new Map((c.groups || []).map((g) => [g.id, g.title])); let g = null;
    const lib = new Map((c.library || []).map((p) => [p.id, p.title]));
    for (const s of c.steps || []) {
      if (s.group && s.group !== g) { g = s.group; out.push("", `PART ${gname.get(g) || "?"}`); }
      out.push(`STEP ${s.title} | ${plays(s.tracks)}`);
      if (s.aim) out.push(`AIM ${s.aim}`);
      for (const l of md(s.blocks)) out.push(`READ ${l}`);
      for (const p of (s.panels || []).filter((x) => !x.after)) {
        out.push(`PAGE ${p.title}${p.hint ? ` | ${p.hint}` : ""}`);
        for (const l of md(p.blocks)) out.push(`TEXT ${l}`);
        for (const m of (p.guided && p.guided.moves) || []) if (Array.isArray(m)) out.push(`MOVE ${m[0]} | ${m[1] || ""}`);
      }
      for (const q of W().questionsOf(s)) out.push(`ASK ${q}`);
      if (s.carry) out.push(`CARRY ${s.carry}`);
      for (const l of s.links || []) if (/^library:/.test(l.to) && lib.has(l.to.slice(8))) out.push(`LINK ${lib.get(l.to.slice(8))}`);
    }
    const col = c.collection || {}, doors = new Map((col.doors || []).map((d) => [d.id, d.title]));
    if ((col.doors || []).length) out.push("");
    for (const d of col.doors || []) out.push(`DOOR ${d.title} | ${d.item || "item"} | ${d.items || "items"}`);
    for (const sec of col.sections || []) {
      out.push("", `SECTION ${sec.title}${sec.door && doors.has(sec.door) ? ` | ${doors.get(sec.door)}` : ""}`);
      for (const it of sec.items || []) out.push(`ITEM ${it.title} | ${plays(it.tracks)} | ${it.date || "none"}${it.note ? ` | ${it.note}` : ""}`);
    }
    for (const p of c.library || []) {
      out.push("", `LIBRARY ${p.title}`);
      for (const l of md(p.blocks)) out.push(`TEXT ${l}`);
      if (p.cue) out.push("FIRST LETTERS");
    }
    return out;
  }

  /* ---------- the prompt ---------- */
  // recs: [{ id, title, date, seconds, words }] for every filed recording; words: its opening, as plain text, or "".
  function prompt(c, recs) {
    const n = (recs || []).length, has = (c.steps || []).length || ((c.collection && c.collection.sections) || []).some((s) => (s.items || []).length);
    let s = "I'm making a cartridge for a phone player called Verger: one thing a listener opens and is walked through, like a course, a book, " +
      "or a collection of family recordings. Its recordings are already made and filed. Please set out its shape: its name and brief, how it's gone " +
      "through, and where each recording goes, each with a plain title.\n\n";
    s += "How a cartridge works\n" +
      "- The path: steps in order, in parts if it helps (weeks, stages, campaigns). Pace free opens every step and shows the next; pace daily opens each the morning after the one before. A step plays one or more recordings in a row, or plays nothing and has a Done button.\n" +
      "- Around a step (all optional): an aim (one or two sentences on what it's for), words to read on it, pages (a reading, or a walk-through in moves like Read, Stay, Rest), questions afterwards, a line to sit with until tomorrow on a daily path, and links to library pages.\n" +
      "- The collection: sections of items that play any time, on their own tab, never locked. The first item of the first section is shown as Start here, so put the best way in first. A big collection can have two or more ways in (say, chosen ones and everything). On the phone a long collection (more than 12 items in two or more sections) folds to one row per section, so give each section a clear heading.\n" +
      "- The library: pages to come back to, like a poem, the rules of a game or a how-to.\n" +
      "- A cartridge can be a collection alone, a path alone, or a path with a collection beside it. Every recording should be on one or the other, or both.\n\n";
    s += "Patterns (start from the nearest and change only what the recordings ask for)\n" +
      "- Archive: a collection alone, in sections by year or occasion, each item a date and a title. Family recordings, game nights.\n" +
      "- Series: pace free, a step per talk or session in order, an aim and a question or two afterwards. Talks, a class, a campaign heard in order.\n" +
      "- Book: pace free, parts as groups, a step per chapter, little around each.\n" +
      "- Daily course: pace daily, parts as stages, a recording a day, questions afterwards, a line to carry, library pages.\n" +
      "- Path and collection: a short path through the best ones, and every recording in the collection.\n" +
      "Simpler is better: add a path, pages or questions only where the recordings call for them, and don't invent facts their words don't show.\n\n";
    s += "The cartridge now\n" + asLines(c).join("\n") + "\n" + (has ? "" : "(Nothing on the path or in the collection yet.)\n");
    s += `\nThe recordings (${n}), each by its id\n`;
    for (const r of recs || []) {
      s += `RECORDING ${r.id} | ${r.date || "no date"}${r.seconds ? ` | ${len(r.seconds)}` : ""} | ${r.title}\n`;
      s += r.words ? `  Its opening words (names may be spelled wrong): ${clean(r.words)}\n` : "  No words written down: go by its title and date.\n";
    }
    s += "\nHow to answer\nAnswer with only these lines, in plain text, nothing else. Your answer sets out the whole path and the whole collection, so include every step and item that should stay. Name recordings by their ids, exactly as above.\n\n" +
      "CARTRIDGE <its name>\nSHELF <the shelf it sits on in the phone's Cartridges list: keep the one above, or a word or two like Family, Stories or Training>\nBRIEF <who it's for> | <why they'd open it> | <the way through> (keep the brief above if it's written; fill in any ?)\n" +
      "PACE <free or daily>\nMOVING <anywhere, shelf or nowhere> (whether the listener can skip around in a recording: anywhere, only in the collection, or nowhere)\n" +
      "WORDS <one step> | <several steps> | <one part> | <the collection's tab> | <the library's tab> (like Session | Sessions | Campaign | Recordings | Library)\n" +
      "END <a line for when every step is done> | <a line under it> (only with a path)\n\n" +
      "The path (leave it out for a collection alone):\nPART <title> (the steps after it are in this part)\nSTEP <title> | <recording ids, in the order they play, or Done>\n" +
      "AIM <one or two sentences>\nREAD <a line shown on the step> (repeat for more)\nPAGE <title> | <a few words shown beside it>\nTEXT <a line of that page> (repeat)\n" +
      "MOVE <name> | <one line> (a guided move through that page; repeat)\nASK <a question afterwards> (repeat)\nCARRY <the line to sit with until tomorrow> (pace daily only)\nLINK <a library page's title>\n\n" +
      "The collection (leave it out for a path alone):\nDOOR <a way in's title> | <one item> | <several items> (only for two or more ways in; DOOR is just the keyword)\nSECTION <heading> | <the title of its way in, if there are ways in>\n" +
      "ITEM <title> | <recording ids> | <date like 2026-12-10, 2026-12, 2026 or none> | <a short note, or leave this out>\nSTART HERE <an item's title>\n\n" +
      "The library (optional; pages you don't name stay as they are):\nLIBRARY <page title>\nTEXT <a line> (repeat)\nFIRST LETTERS (only for a text to learn by heart)\n\n" +
      "To correct a recording's own title (optional):\nNAME <recording id> | <title>\n\n" +
      "In READ and TEXT lines, start a line with - for a list, > for a text set apart (a poem, a pledge, lines to learn by heart), ? for a question, ## for a heading.\n" +
      "Titles: plain and short, the way you'd say it, with no dates in them (dates are kept apart). Write for the listeners in the brief.\n";
    return s;
  }

  /* ---------- reading an answer ---------- */
  const STRIP = (l) => l.replace(/^\s*(?:[-*•]\s+(?=[A-Z]{3,}\b)|\d+[.)]\s+(?=[A-Z]{3,}\b))?/, "").replace(/^\*\*([A-Z ]+?)\*\*/, "$1").replace(/^`+|`+$/g, "").trim();
  function lines(text) {
    const out = []; let skipped = 0;
    for (const raw of String(text || "").replace(/\r\n?/g, "\n").split("\n")) {
      const l = STRIP(raw); if (!l || /^```/.test(l)) continue;
      const k = KEYS.find((x) => l === x || l.startsWith(x + " ") || l.startsWith(x + ":"));
      if (!k) { skipped++; continue; }
      out.push([k, clean(l.slice(k.length).replace(/^:\s*/, ""))]);
    }
    return { out, skipped };
  }
  const bars = (v) => String(v).split("|").map(clean);
  // a line of words, joined to the next the way the page's Markdown reads it: a list, a prayer or questions run on
  const kind = (l) => (/^[-*+]\s/.test(l) ? "ul" : /^\d+[.)]\s/.test(l) ? "ol" : /^>/.test(l) ? "q" : /^\?\s/.test(l) ? "ask" : "p");
  function text(ls) { let s = ""; ls.forEach((l, i) => { s += i === 0 ? l : (kind(l) !== "p" && kind(l) === kind(ls[i - 1]) ? "\n" : "\n\n") + l; }); return s; }

  // Reads an answer against the cartridge c. Returns { next, changes, problems, warnings, skipped }. next is null when
  // a problem stops it being used.
  function check(answer, c) {
    const { out: L, skipped } = lines(answer), problems = [], warnings = [], changes = [];
    if (!L.length) return { next: null, changes, problems: ["Nothing in the answer is in the shape asked for (lines that start CARTRIDGE, STEP, SECTION, ITEM…)."], warnings, skipped };
    const n = copy(c), Wh = W();
    const recs = new Map((c.recordings || []).map((r) => [r.id, r]));
    const byTitle = new Map(); for (const r of c.recordings || []) { for (const k of [key(r.title), key(String(r.file).split("/").pop().replace(/\.[^.]+$/, ""))]) if (!byTitle.has(k)) byTitle.set(k, r.id); }
    const ids = (v, who) => {
      const t = clean(v); if (!t || /^(done|none|nothing|-)$/i.test(t)) return [];
      const toks = t.split(/[\s,;]+/).filter(Boolean);
      if (toks.every((x) => /^r-\d+$/i.test(x))) {
        const got = toks.map((x) => "r-" + x.slice(2).padStart(4, "0"));
        const bad = got.filter((x) => !recs.has(x)); if (bad.length) problems.push(`${who} plays ${bad.join(", ")}, which ${bad.length === 1 ? "isn't a recording" : "aren't recordings"} in this cartridge.`);
        return got.filter((x) => recs.has(x));
      }
      const r = byTitle.get(key(t)); if (r) return [r];
      problems.push(`${who}: “${t}” isn't a recording's id (like r-0001).`); return [];
    };
    const old = { steps: c.steps || [], groups: c.groups || [], lib: c.library || [], doors: (c.collection && c.collection.doors) || [],
      items: ((c.collection && c.collection.sections) || []).flatMap((s) => s.items || []) };
    const sameSet = (a, b) => a.length && a.length === b.length && [...a].sort().join() === [...b].sort().join();
    const used = new Set(), match = (list, x, byTracks) => {
      let o = byTracks && x.tracks && x.tracks.length ? list.find((y) => !used.has(y.id) && sameSet(y.tracks || [], x.tracks)) : null;
      if (!o) o = list.find((y) => !used.has(y.id) && key(y.title) === key(x.title));
      if (o) used.add(o.id); return o || null;
    };
    // what the answer says, in order
    const A = { steps: [], groups: [], sections: [], doors: [], lib: [], names: [], start: "", top: {} };
    let step = null, page = null, lib = null, item = null, group = null, sec = null, last = null;
    const placeholder = v => /^(?:[?]+|<[^<>]+>)$/.test(clean(v));
    const seen = new Set();
    for (const [k, v] of L) {
      if (["CARTRIDGE","SHELF","BRIEF","PACE","MOVING","WORDS","END","START HERE","NAME"].includes(k)) {
        const [id, title] = bars(v);
        const target = k === "NAME" ? "NAME " + id.toLowerCase().replace(/^r-0*(\d+)$/,(_,n)=>"r-"+n.padStart(4,"0")) : k;
        if (seen.has(target)) problems.push(target + " appears twice. Keep just one instruction.");
        seen.add(target);
        if (k === "NAME" && (!title || !id)) problems.push(target + " needs a recording ID and title. Fill it in or remove the line.");
        if (k === "START HERE" && !v) problems.push("Choose a starting item or remove the empty START HERE line.");
      }
      if (["CARTRIDGE","SECTION","STEP","ITEM","PART","DOOR","LIBRARY","PAGE","NAME","SHELF"].includes(k)) {
        const label = bars(v)[k === "NAME" ? 1 : 0];
        if (placeholder(label)) problems.push(k + " needs a real name. Replace “" + label + "” in the answer.");
      }
      if (["CARTRIDGE", "SHELF", "BRIEF", "PACE", "MOVING", "WORDS", "END"].includes(k)) { A.top[k] = v; continue; }
      if (k === "PART") { group = { title: v }; A.groups.push(group); step = page = lib = null; last = "step"; continue; }
      if (k === "STEP") { const [t, p] = bars(v); step = { title: t, plays: p == null ? "" : p, group, read: [], pages: [], asks: [], links: [] }; A.steps.push(step); page = lib = null; last = "step"; continue; }
      if (k === "SECTION") { const [t, d] = bars(v); sec = { title: t, door: d || "", items: [] }; A.sections.push(sec); step = page = lib = null; last = "shelf"; continue; }
      if (k === "DOOR") { const [t, a, b] = bars(v); A.doors.push({ title: t, item: a || "item", items: b || "" }); continue; }
      if (k === "ITEM") {
        const [t, p, d, ...note] = bars(v);
        if (!sec) { sec = { title: "", door: "", items: [] }; A.sections.push(sec); }
        item = { title: t, plays: p || "", date: d == null ? null : d, note: note.length ? note.join(" | ") : null }; sec.items.push(item); step = page = lib = null; last = "shelf"; continue;
      }
      if (k === "START HERE") { A.start = v; continue; }
      if (k === "LIBRARY") { lib = { title: v, text: [], cue: false }; A.lib.push(lib); step = page = null; last = "lib"; continue; }
      if (k === "FIRST LETTERS") { if (lib) lib.cue = true; else warnings.push("FIRST LETTERS needs a LIBRARY page above it, so it's skipped."); continue; }
      if (k === "NAME") { const [id, t] = bars(v); A.names.push({ id, title: t }); continue; }
      if (k === "TEXT") { if (last === "lib" && lib) lib.text.push(v); else if (page) page.text.push(v); else warnings.push(`A TEXT line has no PAGE or LIBRARY above it, so it's skipped: “${v.slice(0, 40)}”.`); continue; }
      if (!step) { warnings.push(`${k} needs a STEP above it, so it's skipped.`); continue; }
      if (k === "AIM") step.aim = v;
      else if (k === "READ") step.read.push(v);
      else if (k === "PAGE") { const [t, h] = bars(v); page = { title: t, hint: h || "", text: [], moves: [] }; step.pages.push(page); last = "page"; }
      else if (k === "MOVE") { if (page) { const [nm, ...rest] = bars(v); page.moves.push([nm, rest.join(" | ")]); } else warnings.push("A MOVE line needs a PAGE above it, so it's skipped."); }
      else if (k === "ASK") step.asks.push(v);
      else if (k === "CARRY") step.carry = v;
      else if (k === "LINK") step.links.push(v);
    }

    /* what it is */
    const T = A.top;
    if (T.CARTRIDGE != null) { const t = clean(T.CARTRIDGE); if (t && t !== c.title) { n.title = t; changes.push(`Name: ${c.title} → ${t}.`); } }
    if (T.SHELF != null) {
      const t = clean(T.SHELF), had = [c.shelf, ...Wh.SHELVES].filter(Boolean);
      const sh = /^none$/i.test(t) ? "" : had.find((x) => key(x).replace(/\s/g, "") === key(t).replace(/\s/g, "")) || t;
      if (sh !== (c.shelf || "")) { n.shelf = sh; changes.push(`Shelf: ${sh || "none"}${sh && !had.includes(sh) ? " (a new shelf)" : ""}.`); }
    }
    if (T.BRIEF != null) {
      const [f, y, ...w] = bars(T.BRIEF), got = { for: f, why: y, way: w.join(" | ") }, b = Object.assign({ for: "", why: "", way: "" }, c.brief), filled = [];
      const labels = {for:"Audience", why:"Purpose", way:"Way through"};
      for (const x of Object.keys(labels)) {
        const v = clean(got[x]);
        if (!clean(b[x]) && v && !placeholder(v)) { b[x] = v; filled.push(labels[x] + " · " + v); }
      }
      if (filled.length) {
        n.brief = b;
        changes.push("Brief — " + filled.join(". "));
      }
    }
    if (T.PACE != null) { const p = PACES[key(T.PACE)]; if (!p) problems.push(`PACE can be free or daily, not “${T.PACE}”.`); else if (p !== (c.pace || "free")) { n.pace = p; changes.push(p === "daily" ? "Pace: one a day, each opening the morning after the one before." : "Pace: any pace, every one open."); } }
    if (T.MOVING != null) { const m = SEEKS.find((x) => x === key(T.MOVING)); if (!m) problems.push(`MOVING can be anywhere, shelf or nowhere, not “${T.MOVING}”.`); else if (m !== (c.seek || "anywhere")) { n.seek = m; changes.push(`Moving through: ${{ anywhere: "anywhere", shelf: "only in the collection", nowhere: "nowhere, everything heard straight through" }[m]}.`); } }
    if (T.WORDS != null) {
      const [a, b, g, sh, lb] = bars(T.WORDS), w0 = c.words || {}, cl = (x, d) => clean(x) || d;
      const w = Object.assign({}, w0, { step: cl(a, w0.step || "Step") }); w.steps = cl(b, Wh.plural(w.step)); w.group = cl(g, w0.group || "Part"); w.groups = Wh.plural(w.group); w.library = cl(lb, w0.library || "Library");
      n.words = w; n.collection = Object.assign({ word: "Recordings", sections: [] }, n.collection, { word: cl(sh, (c.collection && c.collection.word) || "Recordings") });
      const was = `${w0.step || "Step"}/${w0.group || "Part"}/${(c.collection && c.collection.word) || "Recordings"}/${w0.library || "Library"}`, now = `${w.step}/${w.group}/${n.collection.word}/${w.library}`;
      if (was !== now) changes.push(`Words: a ${w.step.toLowerCase()} on the path, a ${w.group.toLowerCase()} of them, the ${n.collection.word} tab, the ${w.library} tab.`);
    }
    if (T.END != null) { const [t, x] = bars(T.END); n.end = { title: clean(t), text: clean(x) }; }

    /* the library first, so steps can link to it: pages named replace their text; the rest stay */
    n.library = copy(old.lib);
    for (const p of A.lib) {
      if (!clean(p.title)) { problems.push("A LIBRARY page needs a title."); continue; }
      const blocks = Wh.textBlocks(text(p.text)); let pg = n.library.find((x) => key(x.title) === key(p.title));
      if (!blocks.length && !pg) { problems.push(`The library page ${p.title} has no TEXT lines.`); continue; }
      if (!pg) { pg = { id: Wh.newId(n, "p"), title: clean(p.title) }; n.library.push(pg); changes.push(`Library: a new page, ${pg.title}.`); }
      else if (blocks.length) changes.push(`Library: ${pg.title} is rewritten.`);
      if (blocks.length) pg.blocks = blocks;
      if (p.cue) pg.cue = true;
    }
    const libId = new Map(n.library.map((p) => [key(p.title), p.id]));

    /* the path: rebuilt in the answer's order; a step keeps its id, and whatever around it the answer doesn't mention */
    const path = A.steps.length > 0, hadPath = old.steps.length > 0;
    if (path || !hadPath) {
      const groups = [];
      for (const g of A.groups) { if (!clean(g.title)) { problems.push(`A ${(n.words && n.words.group) || "part"} needs a title.`); continue; }
        const o = old.groups.find((x) => key(x.title) === key(g.title) && !groups.some((y) => y.id === x.id));
        g.id = o ? o.id : Wh.newId(n, "g"); groups.push({ id: g.id, title: clean(g.title) }); }
      const steps = [];
      for (const a of A.steps) {
        if (!clean(a.title)) { problems.push(`A ${(n.words && n.words.step) || "step"} needs a title.`); continue; }
        const tracks = ids(a.plays, a.title), o = match(old.steps, { title: a.title, tracks }, true);
        const s = o ? copy(o) : { id: Wh.newId(n, "s") };
        s.title = clean(a.title);
        if (a.group && a.group.id) s.group = a.group.id; else delete s.group;
        if (tracks.length) s.tracks = tracks; else delete s.tracks;
        if (a.aim != null && clean(a.aim)) s.aim = clean(a.aim);
        if (a.read.length) { const bl = Wh.textBlocks(text(a.read)); if (bl.length) s.blocks = bl; }
        if (a.pages.length) {
          const after = (s.panels || []).filter((p) => p.after), keep = (s.panels || []).filter((p) => !p.after);
          const pages = a.pages.map((p, i) => {
            const o2 = keep.find((x) => key(x.title) === key(p.title)), pg = o2 ? copy(o2) : { id: `page-${i + 1}` };
            pg.title = clean(p.title) || `Page ${i + 1}`;
            if (clean(p.hint)) pg.hint = clean(p.hint);
            const bl = Wh.textBlocks(text(p.text)); if (bl.length) pg.blocks = bl; else if (!pg.blocks) pg.blocks = [];
            if (p.moves.length) pg.guided = Object.assign({}, pg.guided || {}, { moves: p.moves.filter((m) => clean(m[0])).map((m) => [clean(m[0]), clean(m[1])]) });
            return pg;
          });
          const seen = new Set(); for (const p of pages) { let id = p.id, k = 2; while (seen.has(id) || id === "after") id = `${p.id}-${k++}`; p.id = id; seen.add(id); }
          s.panels = pages.concat(after);
        }
        if (a.asks.length) Wh.setQuestions(s, a.asks);
        if (a.carry != null && clean(a.carry)) s.carry = clean(a.carry);
        if (a.links.length) {
          const links = [];
          for (const t of a.links) { const id = libId.get(key(t)); if (id) links.push({ text: n.library.find((p) => p.id === id).title, to: "library:" + id }); else warnings.push(`${s.title} links to “${t}”, which isn't a library page, so that link is left out.`); }
          const rest = (s.links || []).filter((l) => !/^library:/.test(l.to));
          s.links = rest.concat(links); if (!s.links.length) delete s.links;
        }
        steps.push(s);
      }
      n.groups = groups.filter((g) => steps.some((s) => s.group === g.id));
      if (groups.length > n.groups.length) warnings.push(`${groups.length - n.groups.length === 1 ? "A part has" : "Some parts have"} no steps in it, so ${groups.length - n.groups.length === 1 ? "it's" : "they're"} left out.`);
      n.steps = steps;
      const gone = old.steps.filter((s) => !used.has(s.id));
      if (steps.length) changes.push(`The path: ${steps.length} ${steps.length === 1 ? (n.words.step || "step").toLowerCase() : (n.words.steps || "steps").toLowerCase()}${n.groups.length ? ` in ${n.groups.length} ${n.groups.length === 1 ? (n.words.group || "part").toLowerCase() : Wh.plural((n.words.group || "part").toLowerCase())}` : ""}.`);
      else if (!hadPath) { /* still a shelf alone */ }
      if (gone.length) warnings.push(`${gone.length === 1 ? `${gone[0].title} isn't` : `${gone.length} ${(n.words.steps || "steps").toLowerCase()} aren't`} in the answer, so ${gone.length === 1 ? "it's" : "they're"} taken off the path. If the cartridge is already on a phone, the place in ${gone.length === 1 ? "it" : "them"} is dropped.`);
    } else {
      n.steps = []; n.groups = [];
      changes.push("No path: the answer makes it a collection alone.");
      warnings.push(`The path's ${old.steps.length} ${old.steps.length === 1 ? "step is" : "steps are"} taken off. If the cartridge is already on a phone, the place in ${old.steps.length === 1 ? "it" : "them"} is dropped.`);
    }

    /* the shelf */
    const shelfGiven = A.sections.length > 0, hadShelf = old.items.length > 0;
    if (shelfGiven || !hadShelf) {
      const doors = A.doors.filter((d) => clean(d.title)).map((d, i) => { const o = old.doors.find((x) => key(x.title) === key(d.title)); return { id: o ? o.id : `d-${i + 1}-${Wh.idFor(d.title)}`.slice(0, 30), title: clean(d.title), item: clean(d.item) || "item", items: clean(d.items) || Wh.plural(clean(d.item) || "item") }; });
      if (doors.length === 1) warnings.push("A single door is left out. Remove the DOOR line and its section references for one open collection, or add a second door with its own section.");
      const useDoors = doors.length > 1 ? doors : [], doorId = new Map(useDoors.map((d) => [key(d.title), d.id]));
      const sections = [], titles = new Set();
      for (const a of A.sections) {
        let t = clean(a.title) || (A.sections.length === 1 ? "" : null);
        if (t == null) { problems.push("A SECTION needs a heading."); continue; }
        if (titles.has(key(t))) { problems.push(`Two sections are called ${t}.`); continue; }
        titles.add(key(t));
        const s = { title: t, items: [] };
        if (a.door) { const d = doorId.get(key(a.door)); if (d) s.door = d; else if (useDoors.length) warnings.push(`${t} names the way in “${a.door}”, which isn't one, so it goes under the first.`); }
        for (const x of a.items) {
          if (!clean(x.title)) { problems.push(`An item in ${t || "the collection"} needs a title.`); continue; }
          const tracks = ids(x.plays, x.title);
          if (!tracks.length) { problems.push(`${x.title} plays nothing: give it a recording's id.`); continue; }
          const o = match(old.items, { title: x.title, tracks }, true), it = o ? copy(o) : { id: Wh.newId(n, "i") };
          it.title = clean(x.title); it.tracks = tracks;
          const d = x.date == null ? null : clean(x.date);
          if (d && !/^(none|no date|-|\?)$/i.test(d)) { if (Wh.DATE.test(d)) it.date = d; else warnings.push(`${it.title}: “${d}” isn't a date like 2026-12-10, so its date stays ${it.date || "empty"}.`); }
          else if (d != null) delete it.date;
          else if (!o) { const r = recs.get(tracks[0]); if (r && r.date) it.date = r.date; }
          if (x.note != null) { if (clean(x.note) && !/^none$/i.test(clean(x.note))) it.note = clean(x.note); else delete it.note; }
          s.items.push(it);
        }
        sections.push(s);
      }
      if (A.start) {
        let at = null; sections.forEach((s, i) => s.items.forEach((it, j) => { if (!at && key(it.title) === key(A.start)) at = [i, j]; }));
        if (!at) warnings.push(`START HERE names “${A.start}”, which isn't an item, so the first item stays Start here.`);
        else { const [i, j] = at, s = sections[i]; s.items.unshift(s.items.splice(j, 1)[0]); sections.unshift(sections.splice(i, 1)[0]); }
      }
      const kept = sections.filter((s) => s.items.length);
      if (kept.length < sections.length) warnings.push(`${sections.length - kept.length === 1 ? "A section has" : "Some sections have"} no items, so ${sections.length - kept.length === 1 ? "it's" : "they're"} left out.`);
      n.collection = Object.assign({ word: "Recordings", title: "", unit: "recording", units: "recordings" }, n.collection, { doors: useDoors.filter((d) => kept.some((s) => (s.door || useDoors[0].id) === d.id)), sections: kept });
      if (n.collection.doors.length < 2) { n.collection.doors = []; for (const s of kept) delete s.door; }
      const items = kept.reduce((a, s) => a + s.items.length, 0);
      if (items) changes.push(`The collection: ${items} ${items === 1 ? "item" : "items"} in ${kept.length} ${kept.length === 1 ? "section" : "sections"} (${kept.map((x) => x.title).join(", ")})${n.collection.doors.length ? `, under ${n.collection.doors.length} ways in (${n.collection.doors.map((d) => d.title).join(", ")})` : ""}. Start here: ${kept[0].items[0].title}.`);
      const goneI = old.items.filter((it) => !used.has(it.id));
      if (goneI.length) warnings.push(`${goneI.length === 1 ? `${goneI[0].title} isn't` : `${goneI.length} collection items aren't`} in the answer, so ${goneI.length === 1 ? "it comes" : "they come"} out of the collection. If the cartridge is already on a phone, the place in ${goneI.length === 1 ? "it" : "them"} is dropped.`);
    } else {
      n.collection = Object.assign({}, n.collection, { doors: [], sections: [] });
      changes.push("No collection: the answer makes it a path alone.");
      warnings.push(`The collection's ${old.items.length} ${old.items.length === 1 ? "item comes" : "items come"} off. If the cartridge is already on a phone, the place in ${old.items.length === 1 ? "it" : "them"} is dropped.`);
    }

    /* recordings' own titles */
    for (const x of A.names) {
      const id = /^r-\d+$/i.test(clean(x.id)) ? "r-" + clean(x.id).slice(2).padStart(4, "0") : "", r = id && n.recordings.find((q) => q.id === id);
      if (!r) { warnings.push(`NAME ${x.id}: there's no recording ${x.id}, so it's skipped.`); continue; }
      const t = clean(x.title); if (!t || t === r.title) continue;
      changes.push(`${r.title} is renamed ${t}. Its title is in its MP3, so it's finished again.`); r.title = t;
    }
    if (skipped) warnings.push(`${skipped} ${skipped === 1 ? "line that isn't" : "lines that aren't"} part of the shape ${skipped === 1 ? "was" : "were"} skipped.`);
    if (n.pace === "daily" && !(n.steps || []).length) warnings.push("Pace one a day locks the path, but there's no path: it changes nothing on a collection alone.");
    const chk = Wh.check(n);
    problems.push(...chk.errors);
    for (const w of chk.warnings) if (!warnings.includes(w)) warnings.push(w);
    if (!changes.length && !problems.length) changes.push("Nothing changes: the answer sets out the cartridge as it is.");
    return { next: problems.length ? null : n, changes, problems, warnings, skipped };
  }

  /* ---------- the maker's checklist: one line lit at a time ---------- */
  // packed: true when the cartridge on the phone is up to date. Each line: { key, label, done, place, says, ex }.
  function checklist(c, packed) {
    const Wh = W(), b = c.brief || {}, steps = c.steps || [], items = ((c.collection && c.collection.sections) || []).flatMap((s) => s.items || []);
    const recs = c.recordings || [], unplaced = recs.filter((r) => !Wh.usedBy(c, r.id).length), chk = Wh.check(c), w = c.words || {};
    const noAim = steps.filter((s) => !clean(s.aim));
    const L = [
      { key: "brief", label: "Brief", place: "what", done: !!(clean(b.for) && clean(b.why) && clean(b.way)),
        says: "Who it's for, why they'd open it, and the way through. Sorting goes by it, so later recordings land in the right cartridge.",
        ex: "For the kids · to hear our family as it was · an open collection, by year." },
      { key: "path", label: "Path", place: "path", done: steps.length > 0 || items.length > 0, note: steps.length ? `${steps.length} ${steps.length === 1 ? (w.step || "step").toLowerCase() : (w.steps || "steps").toLowerCase()}` : items.length ? "none: a collection alone" : "",
        says: "Steps heard in order, at any pace or one a day. Leave it empty for a collection alone.",
        ex: "Session 1: Arrival, Session 2: The derelict, in order." },
      { key: "around", label: "Around each step", place: "path", done: !noAim.length, note: steps.length ? (noAim.length ? `${noAim.length} without an aim` : "each has an aim") : "no steps",
        says: "An aim on every step; words to read, pages, questions afterwards or a line to carry where they help.",
        ex: "Aim: Hear how the campaign began. Afterwards: Who would you have trusted?" },
      { key: "shelf", label: "Collection", place: unplaced.length ? "recordings" : "shelf", done: recs.length > 0 && !unplaced.length, note: !recs.length ? "nothing filed yet" : unplaced.length ? `${unplaced.length} ${unplaced.length === 1 ? "recording has" : "recordings have"} no place` : "every recording has a place",
        says: "Every recording on the path or in the collection. The first item of the first section is Start here.",
        ex: "2026 › First snow (Start here), Carols at Grandma's." },
      { key: "check", label: "Check", place: "what", done: recs.length > 0 && !chk.errors.length, note: chk.errors.length ? chk.errors[0] : "",
        says: "Nothing that would stop it being packed.", ex: "" },
      { key: "pack", label: "Finish and pack", place: "", done: !!packed,
        says: "Cleans and levels each new recording, then packs the cartridge to AirDrop to the phones.", ex: "" },
    ];
    const lit = L.find((x) => !x.done);
    for (const x of L) x.lit = x === lit;
    return L;
  }
  return { asLines, prompt, lines, check, checklist, text };
})();
if (typeof module !== "undefined") module.exports = Shape;
