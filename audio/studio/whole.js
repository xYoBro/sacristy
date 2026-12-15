/* ---------- the one cartridge file: cartridge.json, version 2 ----------
   One file holds the whole cartridge: everything Verger plays (FORMAT.md: words, groups, steps, library, collection,
   end), at the top level as in verger.json, plus what only the maker sees: the brief, and every recording with its
   file, date and title. Steps and shelf items name recordings by id ("r-0001"); ids are given once, kept for good and
   never reused, so filing more only adds and a phone never loses its place.

     { "cartridge": 2, "id": "home-life", "code": "HL", "title": "Home life", "shelf": "Family", "pace": "free",
       "brief": { "for": "", "why": "", "way": "" },
       "words": {...}, "groups": [], "steps": [], "library": [],
       "collection": { "word": "Recordings", "sections": [ { "title": "2026", "items": [ { "id": "i-0001",
         "title": "First snow", "date": "2026-12-10", "tracks": ["r-0001"] } ] } ] },
       "recordings": [ { "id": "r-0001", "file": "Recordings/2026/2026-12-10 First snow.m4a", "title": "First snow",
         "date": "2026-12-10", "from": "Inbox/First snow.m4a", "filed": "2026-12-14T21:30:00Z" } ],
       "next": { "r": 2, "i": 2, "s": 1, "g": 1, "p": 1 } }

   Older cartridges (a course's scripts.txt, the Bible's plan, a lifting program) keep their own files and screens.
   No browser APIs here: it runs in Node too (test/whole.test.js). The page does the files (whole-studio.js). */
const Whole = (() => {
  const VERSION = 2;
  const pad = (n, w = 4) => String(n).padStart(w, "0");
  const copy = (x) => JSON.parse(JSON.stringify(x));
  const clean = (v) => String(v == null ? "" : v).replace(/\s+/g, " ").trim();
  const SHELVES = ["Faith", "Training", "Family", "Stories"];
  const DATE = /^\d{4}(-(0[1-9]|1[0-2])(-(0[1-9]|[12]\d|3[01]))?)?$/;
  const plural = (w) => (/(s|x|ch|sh)$/i.test(w) ? w + "es" : /[^aeiou]y$/i.test(w) ? w.slice(0, -1) + "ies" : w + "s");
  const is = (c) => !!(c && c.cartridge === VERSION);

  /* ---------- a new cartridge ---------- */
  function codeFor(t) {
    const words = t.split(" ").filter((w) => /[A-Za-z0-9]/.test(w));
    let code = (words.length > 1 ? words.slice(0, 4).map((w) => w.replace(/[^A-Za-z0-9]/g, "")[0] || "").join("") : t.replace(/[^A-Za-z0-9]/g, "").slice(0, 3)).toUpperCase();
    return code.length < 2 ? (code + "RC").slice(0, 2) : code;
  }
  const idFor = (t) => t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "cartridge";
  // Recordings: what's already said and isn't a book (family audio, game nights, talks). It starts as an open shelf,
  // in sections by year, newest first, each recording named by its date and title.
  function blank({ title, shelf = "Family", narrator = "" } = {}) {
    const t = clean(title);
    if (!t) throw new Error("Give it a name.");
    return { cartridge: VERSION, id: idFor(t), code: codeFor(t), title: t, start: "recordings",
      narrator: clean(narrator), language: "en", genre: "Spoken Word", kbps: 64,
      shelf: SHELVES.includes(shelf) ? shelf : "", pace: "free", seek: "anywhere",
      brief: { for: "", why: "", way: "" },
      words: { step: "Step", steps: "Steps", group: "Part", groups: "Parts", library: "Library", libraryTitle: "" },
      groups: [], steps: [], library: [],
      collection: { word: "Recordings", title: "", unit: "recording", units: "recordings", doors: [], sections: [] },
      end: { title: "", text: "" },
      recordings: [], next: { r: 1, i: 1, s: 1, g: 1, p: 1 } };
  }
  // The next id of a kind (r recording, i shelf item, s step, g group, p library page): never one used before.
  function newId(c, kind) {
    c.next = c.next || {};
    const prefix = { r: "r-", i: "i-", s: "s-", g: "g-", p: "p-" }[kind];
    const used = new Set(allIds(c));
    let n = Math.max(1, c.next[kind] || 1), id;
    while (used.has((id = prefix + pad(n)))) n++;
    c.next[kind] = n + 1;
    return id;
  }
  function allIds(c) {
    return [...(c.recordings || []).map((r) => r.id), ...(c.steps || []).map((s) => s.id), ...(c.groups || []).map((g) => g.id), ...(c.library || []).map((p) => p.id),
      ...((c.collection && c.collection.sections) || []).flatMap((s) => (s.items || []).map((it) => it.id))];
  }

  /* ---------- names and dates ---------- */
  const safe = (x) => String(x).normalize("NFC").replace(/[\\/:*?"<>|\u0000-\u001f]/g, " ").replace(/\s+/g, " ").trim().replace(/[. ]+$/, "");
  // "2026-12-10 First snow.m4a": date first, so a folder sorts by time.
  function recordingName(date, title, ext) {
    const e = String(ext || "").replace(/^\./, "").toLowerCase(), t = safe(title).slice(0, 90) || "Untitled";
    return `${date ? date + " " : ""}${t}${e ? "." + e : ""}`;
  }
  // What a file's name says: a date at its start (2026-12-10, 2026_12_10, 20261210) and the rest as a title.
  function fromName(name) {
    const base = String(name).replace(/\.[^.]+$/, ""), m = /^(\d{4})[-_. ]?(\d{2})[-_. ]?(\d{2})(?:[ _T-]+\d{1,2}[.:-]?\d{2}(?:[.:-]?\d{2})?)?[\s_-]*(.*)$/.exec(base);
    if (m && DATE.test(`${m[1]}-${m[2]}-${m[3]}`)) return { date: `${m[1]}-${m[2]}-${m[3]}`, title: clean(m[4].replace(/_/g, " ")) };
    return { date: "", title: clean(base.replace(/_/g, " ")) };
  }
  const isoDay = (ms) => { const d = new Date(ms); return `${d.getFullYear()}-${pad(d.getMonth() + 1, 2)}-${pad(d.getDate(), 2)}`; };
  const yearOf = (date) => (DATE.test(date || "") ? date.slice(0, 4) : "");

  /* ---------- filing a recording ---------- */
  // Adds a recording, with a new item for it on the shelf: in the section given (made if it isn't there; by default
  // the recording's year), newest first. Returns the new cartridge, the recording, and where its file goes.
  // ext: the file's own extension, kept (the recording is copied as it is, never changed).
  function file(c0, { title, date, section, ext, from, filed, note }) {
    const c = copy(c0), t = clean(title), d = clean(date);
    if (!t) throw new Error("Give the recording a title.");
    if (d && !DATE.test(d)) throw new Error(`Write the date like 2026-12-10, not “${d}”.`);
    const sec = clean(section) || yearOf(d) || "Undated";
    const rec = { id: newId(c, "r"), file: "", title: t, date: d };
    const folder = safe(sec) || "Undated";
    let name = recordingName(d, t, ext), k = 2;
    const taken = new Set((c.recordings || []).map((r) => r.file.toLowerCase()));
    while (taken.has(`recordings/${folder}/${name}`.toLowerCase())) name = recordingName(d, `${t} ${k++}`, ext);
    rec.file = `Recordings/${folder}/${name}`;
    if (from) rec.from = from;
    rec.filed = filed || new Date().toISOString().slice(0, 19) + "Z";
    c.recordings = (c.recordings || []).concat(rec);
    c.collection = c.collection || { word: "Recordings", title: "", unit: "recording", units: "recordings", sections: [] };
    const S = c.collection.sections = c.collection.sections || [];
    let s = S.find((x) => x.title === sec);
    if (!s) {
      s = { title: sec, items: [] };
      // sections named by year stay newest first; any other name goes after them
      const at = /^\d{4}$/.test(sec) ? S.findIndex((x) => !/^\d{4}$/.test(x.title) || x.title < sec) : -1;
      if (at < 0) S.push(s); else S.splice(at, 0, s);
    }
    const item = { id: newId(c, "i"), title: t, tracks: [rec.id] };
    if (d) item.date = d;
    if (clean(note)) item.note = clean(note);
    const at = d ? s.items.findIndex((x) => !x.date || x.date < d) : -1;
    if (at < 0) s.items.push(item); else s.items.splice(at, 0, item);
    return { cart: c, rec, item };
  }
  // Every place a recording is heard: steps and shelf items, in words.
  function usedBy(c, rid) {
    const out = [];
    for (const s of c.steps || []) if ((s.tracks || []).includes(rid)) out.push({ kind: "step", id: s.id, title: s.title });
    for (const sec of (c.collection && c.collection.sections) || []) for (const it of sec.items || []) if ((it.tracks || []).includes(rid)) out.push({ kind: "item", id: it.id, title: it.title, section: sec.title });
    return out;
  }

  /* ---------- the check: what would stop it being packed, in plain words ---------- */
  function check(c) {
    const errors = [], warnings = [];
    if (!is(c)) return { errors: ["This isn't a version 2 cartridge file."], warnings };
    if (!clean(c.title)) errors.push("It needs a name.");
    if (!/^[a-z0-9][a-z0-9._-]*$/i.test(c.id || "")) errors.push("Its id can hold only letters, digits, dots, dashes and underscores.");
    if (!/^[A-Z0-9]{2,6}$/.test(c.code || "")) errors.push("Its short code should be 2 to 6 capital letters or digits, like HL.");
    if (c.pace && !["free", "daily"].includes(c.pace)) errors.push(`Its pace can be free or daily, not ${c.pace}.`);
    if (c.seek && !["anywhere", "shelf", "nowhere"].includes(c.seek)) errors.push(`Moving through can be anywhere, shelf or nowhere, not ${c.seek}.`);
    if (c.shelf && !SHELVES.includes(c.shelf)) warnings.push(`The shelf “${c.shelf}” isn't one of ${SHELVES.join(", ")}; it shows under Other.`);
    const recs = new Map(), files = new Set();
    for (const r of c.recordings || []) {
      if (!/^r-\d+$/.test(r.id || "") || recs.has(r.id)) errors.push(`Two recordings share the id ${r.id || "(none)"}.`);
      recs.set(r.id, r);
      if (!r.file) errors.push(`${r.id} has no file.`);
      else if (files.has(r.file.toLowerCase())) errors.push(`Two recordings use the same file: ${r.file}.`);
      files.add(String(r.file).toLowerCase());
      if (!clean(r.title)) errors.push(`${r.id} has no title.`);
      if (r.date && !DATE.test(r.date)) errors.push(`${r.title || r.id}: write its date like 2026-12-10.`);
    }
    const ids = new Set(), seen = (id, what) => { if (!id || ids.has(id)) errors.push(`Two ${what} share the id ${id || "(none)"}.`); ids.add(id); };
    const plays = (list, who) => { for (const id of list || []) if (!recs.has(id)) errors.push(`${who} plays a recording that isn't in the cartridge: ${id}.`); };
    const groups = new Set((c.groups || []).map((g) => g.id));
    for (const g of c.groups || []) { seen(g.id, "parts"); if (!clean(g.title)) errors.push(`A ${(c.words && c.words.group) || "part"} needs a title.`); }
    for (const s of c.steps || []) {
      seen(s.id, "steps"); plays(s.tracks, s.title || s.id);
      if (!clean(s.title)) errors.push(`A ${(c.words && c.words.step) || "step"} needs a title.`);
      if (s.group && !groups.has(s.group)) errors.push(`${s.title}: its ${(c.words && c.words.group) || "part"} isn't there.`);
    }
    for (const p of c.library || []) { seen(p.id, "library pages"); if (!clean(p.title)) errors.push("A library page needs a title."); }
    const col = c.collection || { sections: [] };
    for (const sec of col.sections || []) {
      if (!clean(sec.title) && (col.sections || []).length > 1) warnings.push("A shelf section has no heading.");
      for (const it of sec.items || []) {
        seen(it.id, "shelf items"); plays(it.tracks, it.title || it.id);
        if (!clean(it.title)) errors.push("A shelf item needs a title.");
        if (!(it.tracks || []).length) warnings.push(`${it.title} plays nothing yet, so it stays off the shelf.`);
        if (it.date && !DATE.test(it.date)) errors.push(`${it.title}: write its date like 2026-12-10.`);
      }
    }
    const items = (col.sections || []).flatMap((s) => s.items || []);
    if (!(c.steps || []).length && !items.length) warnings.push("Nothing to play yet: file a recording, or add a step or a shelf item.");
    const unused = (c.recordings || []).filter((r) => !usedBy(c, r.id).length);
    if (unused.length) warnings.push(`${unused.length === 1 ? `${unused[0].title} isn't` : `${unused.length} recordings aren't`} on the path or the shelf yet, so ${unused.length === 1 ? "it isn't" : "they aren't"} packed.`);
    return { errors, warnings };
  }

  /* ---------- what Verger plays (verger.json) ----------
     done: { recordingId: { seconds } } for each finished recording. Only finished recordings are packed: a step or
     item keeps the ones that are, an item or step with none left stays out until they are, and so does an empty section. */
  function manifest(c, done, version) {
    const fin = (id) => !!(done && done[id]), keep = (list) => (list || []).filter(fin);
    const m = { verger: 1, id: c.id, title: c.title, version: version || new Date().toISOString().slice(0, 10), pace: c.pace || "free" };
    if (c.seek) m.seek = c.seek;
    if (c.shelf) m.shelf = c.shelf;
    const w = Object.assign({}, c.words || {}); delete w.groups;
    m.words = w;
    const steps = [], left = [];
    for (const s0 of c.steps || []) {
      const s = copy(s0);
      if ((s0.tracks || []).length) { s.tracks = keep(s0.tracks); if (!s.tracks.length) { left.push(s0.title); continue; } }
      else delete s.tracks;
      steps.push(s);
    }
    const usedGroups = new Set(steps.map((s) => s.group).filter(Boolean));
    m.groups = (c.groups || []).filter((g) => usedGroups.has(g.id)).map((g) => ({ id: g.id, title: g.title }));
    m.steps = steps;
    m.library = copy(c.library || []);
    const heard = new Set(steps.flatMap((s) => s.tracks || []));
    if (c.collection) {
      const col = copy(c.collection), sections = [];
      for (const sec of col.sections || []) {
        const items = (sec.items || []).map((it) => Object.assign(it, { tracks: keep(it.tracks) })).filter((it) => it.tracks.length);
        if (items.length) { sec.items = items; sections.push(sec); for (const it of items) for (const id of it.tracks) heard.add(id); }
      }
      if (!(col.doors || []).length) delete col.doors;
      if (sections.length) { col.sections = sections; m.collection = col; }
    }
    const recs = new Map((c.recordings || []).map((r) => [r.id, r]));
    m.tracks = [...heard].sort().map((id) => ({ id, src: `audio/${id}.mp3`, title: recs.get(id).title, seconds: Math.round(done[id].seconds * 100) / 100 }));
    if (c.end && (clean(c.end.title) || clean(c.end.text))) m.end = { title: clean(c.end.title), text: c.end.text || "" };
    return { manifest: m, left };
  }

  /* ---------- words on a page: the same small Markdown as a course's pages (verger/tools/pages.js), both ways ---------- */
  const pages = () => (typeof VergerPages !== "undefined" ? VergerPages : require("../../verger/tools/pages.js"));
  function textBlocks(text) {
    const t = String(text || "").replace(/\r\n?/g, "\n").trim();
    return t ? pages().fromMarkdown(t).blocks : [];
  }
  // Back to the text it's written in, for the editor. null when a block can't be written that way (made elsewhere).
  function blocksText(blocks) {
    const out = [];
    for (const b of blocks || []) {
      if (b.t === "p" || b.t === "lead" || b.t === "note" || b.t === "source") out.push(b.text);
      else if (b.t === "h") out.push("## " + b.text);
      else if (b.t === "prayer") out.push(String(b.text).split("\n").map((l) => "> " + l).join("\n"));
      else if (b.t === "ul") out.push(b.items.map((x) => "- " + x).join("\n"));
      else if (b.t === "ol") out.push(b.items.map((x, k) => `${k + 1}. ${x}`).join("\n"));
      else if (b.t === "questions") out.push(b.items.map((x) => "? " + x).join("\n"));
      else if (b.t === "link") out.push(`[${b.text}](${b.to})`);
      else if (b.t === "image") out.push(`![${b.alt || ""}](${b.src})`);
      else return null;
    }
    return out.join("\n\n");
  }
  // The questions afterwards: a step's closing page (FORMAT.md, panels with after: true).
  const afterOf = (s) => ((s && s.panels) || []).find((p) => p.after);
  function questionsOf(s) { const a = afterOf(s); return a ? (a.blocks || []).filter((b) => b.t === "questions").flatMap((b) => b.items) : []; }
  function setQuestions(s, list) {
    const items = (list || []).map(clean).filter(Boolean), rest = (s.panels || []).filter((p) => !p.after);
    s.panels = items.length ? rest.concat({ id: "after", title: "Afterwards", hint: `${items.length} ${items.length === 1 ? "question" : "questions"}`, after: true, blocks: [{ t: "questions", items }] }) : rest;
    if (!s.panels.length) delete s.panels;
    return s;
  }

  /* ---------- for the outline: which places hold what, and the words the cartridge uses ---------- */
  // [key, name, what it's for, one example]
  const PLACES = [
    ["what", "What it is", "Its name, who it's for, the shelf it sits on, its pace and the words it uses.", "Game nights, on the Stories shelf, for the kids and friends, any pace."],
    ["path", "The path", "Steps in order, one at a time, in parts if you like. Leave it empty for a shelf alone.", "Bug Hunt › Session 1: Arrival, with an aim and a question afterwards."],
    ["shelf", "The shelf", "Sections and items that play any time, never locked.", "2026 › First snow, Carols at Grandma's."],
    ["library", "The library", "Pages to come back to, like a prayer or a how-to.", "Grace before meals, with First letters to learn it by heart."],
    ["recordings", "Recordings", "Every recording in the cartridge, and where each is heard.", ""],
  ];
  return { VERSION, SHELVES, DATE, is, blank, newId, recordingName, fromName, isoDay, yearOf, file, usedBy, check, manifest, PLACES, plural, codeFor, idFor, textBlocks, blocksText, questionsOf, setQuestions, clean };
})();
if (typeof module !== "undefined") module.exports = Whole;
