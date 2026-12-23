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

   A recording still to be made has no file yet: { "id": "r-0002", "title": "Open water", "draft": true, "words": "…" }.
   It has its place already (a step or an item names it), and it stays out of the cartridge until it's recorded in
   Sacristan (whole-voice.js) or given a file. Its words, once recorded, go in a .txt beside the recording.

   Older cartridges (a course's scripts.txt, a readings plan, a lifting program) keep their own files and screens.
   No browser APIs here: it runs in Node too (test/whole.test.js). The page does the files (whole-studio.js). */
const Whole = (() => {
  const VERSION = 2;
  const pad = (n, w = 4) => String(n).padStart(w, "0");
  const copy = (x) => JSON.parse(JSON.stringify(x));
  const clean = (v) => String(v == null ? "" : v).replace(/\s+/g, " ").trim();
  const SHELVES = ["Family", "Stories", "Training", "Faith"];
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
      shelf: clean(shelf), pace: "free", seek: "anywhere",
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

  // A name for a recording's file that no other recording in this cartridge uses.
  function freeFile(c, folder, date, title, ext) {
    // by its name alone, whatever kind of file: the words beside a recording go by that name too
    const bare = (x) => String(x || "").toLowerCase().replace(/\.[^./]+$/, ""), taken = new Set((c.recordings || []).map((r) => bare(r.file)));
    let name = recordingName(date, title, ext), k = 2;
    while (taken.has(bare(`Recordings/${folder}/${name}`))) name = recordingName(date, `${title} ${k++}`, ext);
    return `Recordings/${folder}/${name}`;
  }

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
    rec.file = freeFile(c, safe(sec) || "Undated", d, t, ext);
    if (from) rec.from = from;
    rec.filed = filed || new Date().toISOString().slice(0, 19) + "Z";
    c.recordings = (c.recordings || []).concat(rec);
    return { cart: c, rec, item: shelve(c, rec, sec, note) };
  }
  // A new item for a recording in a section of the collection (made if it isn't there), newest first.
  function shelve(c, rec, sec, note, place) {   // place: the section itself, when it's known
    const t = rec.title, d = rec.date || "";
    c.collection = c.collection || { word: "Recordings", title: "", unit: "recording", units: "recordings", sections: [] };
    const S = c.collection.sections = c.collection.sections || [];
    let s = place || S.find((x) => x.title === sec);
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
    return item;
  }

  /* ---------- a recording still to be made ---------- */
  // place: where it will be heard: { section: "2026" } a new item there (or { sectionAt: 0 }, the first section, whatever it's called), { item: "i-0003" } after what that item plays,
  // { step: "" } a new step on the path, or { step: "s-0002" } after what that step plays. No words: speak freely.
  function draft(c0, { title, date, words, place } = {}) {
    const c = copy(c0), t = clean(title), d = clean(date), at = place || {};
    if (!t) throw new Error("Give the recording a title.");
    if (d && !DATE.test(d)) throw new Error(`Write the date like 2026-12-10, not “${d}”.`);
    const rec = { id: newId(c, "r"), title: t, date: d, draft: true };
    const w = String(words || "").replace(/\r\n?/g, "\n").trim(); if (w) rec.words = w;
    c.recordings = (c.recordings || []).concat(rec);
    if (at.step != null) {
      const s = (c.steps || []).find((x) => x.id === at.step);
      if (s) s.tracks = (s.tracks || []).concat(rec.id);
      else c.steps = (c.steps || []).concat({ id: newId(c, "s"), title: t, tracks: [rec.id] });
    } else if (at.item) {
      const it = ((c.collection && c.collection.sections) || []).flatMap((s) => s.items || []).find((x) => x.id === at.item);
      if (!it) throw new Error("That item isn't in the collection any more.");
      it.tracks = (it.tracks || []).concat(rec.id);
    } else if (at.sectionAt != null) {
      const s = ((c.collection && c.collection.sections) || [])[at.sectionAt]; if (!s) throw new Error("That section isn't in the collection any more.");
      s.items = s.items || []; shelve(c, rec, s.title, "", s);
    } else if (at.section != null) shelve(c, rec, clean(at.section) || yearOf(d) || "Undated");
    return { cart: c, rec };
  }
  /* The words, cut into parts to read one at a time: at blank lines, and never past a breath's worth (LONG words), so a
     stumble costs one part, not the chapter. A line starting with > or in quotes keeps its own look. */
  const PART_WORDS = 120;
  function parts(words) {
    // a paragraph keeps its lines (a verse), and lines starting with > stand on their own, as a prayer does in a script
    const paras = String(words || "").replace(/\r\n?/g, "\n").split(/\n\s*\n/).map((x) => x.split("\n").map((l) => l.trim()).filter(Boolean)).filter((x) => x.length)
      .flatMap((ls) => ls.reduce((a, l) => { const p = /^>/.test(l), q = a[a.length - 1]; if (q && /^>/.test(q[0]) === p) q.push(l); else a.push([l]); return a; }, []));
    const out = []; let cur = [], n = 0;
    const count = (x) => x.join(" ").split(/\s+/).filter(Boolean).length;
    const flush = () => { if (cur.length) out.push(cur); cur = []; n = 0; };
    for (const p of paras) {
      for (const piece of count(p) <= PART_WORDS ? [p] : split(p)) { const k = count(piece); if (n && n + k > PART_WORDS) flush(); cur.push(piece.join("\n")); n += k; }
    }
    flush();
    return out;
  }
  // A paragraph longer than a part, cut into pieces of about the same length, at the ends of sentences (or, with none, at the nearest comma or word).
  function split(lines) {
    const bits = lines.join(" ").match(/[^.!?…]+(?:[.!?…]+["”’)]*|$)\s*/g) || [lines.join(" ")], out = []; let cur = "";
    const n = (x) => x.split(/\s+/).filter(Boolean).length;
    const all = n(lines.join(" ")), goal = all / Math.ceil(all / PART_WORDS);
    for (const b0 of bits) for (const b of n(b0) <= PART_WORDS ? [b0] : chunk(b0)) { if (cur && (n(cur) + n(b) > PART_WORDS || n(cur) >= goal - n(b) / 2)) { out.push([cur.trim()]); cur = ""; } cur += b; }
    if (cur.trim()) out.push([cur.trim()]);
    return out;
  }
  function chunk(b) { const w = b.split(/\s+/).filter(Boolean), out = []; while (w.length) { let k = Math.min(PART_WORDS, w.length); if (k < w.length) for (let i = k; i > k / 2; i--) if (/[,;:]$/.test(w[i - 1])) { k = i; break; } out.push(w.splice(0, k).join(" ") + " "); } return out; }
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
    if (c.shelf != null && typeof c.shelf !== "string") errors.push("Its shelf should be a name, like Family.");
    const recs = new Map(), files = new Set();
    for (const r of c.recordings || []) {
      if (!/^(r-|t)\d+$/.test(r.id || "") || recs.has(r.id)) errors.push(`Two recordings share the id ${r.id || "(none)"}.`);
      recs.set(r.id, r);
      if (!r.file) { if (!r.draft) errors.push(`${r.id} has no file.`); }
      else if (files.has(r.file.toLowerCase())) errors.push(`Two recordings use the same file: ${r.file}.`);
      if (r.file) files.add(r.file.toLowerCase());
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
      if (!clean(sec.title) && (col.sections || []).length > 1) warnings.push("A collection section has no heading.");
      for (const it of sec.items || []) {
        seen(it.id, "collection items"); plays(it.tracks, it.title || it.id);
        if (!clean(it.title)) errors.push("A collection item needs a title.");
        if (!(it.tracks || []).length) warnings.push(`${it.title} plays nothing yet, so it stays out of the collection.`);
        if (it.date && !DATE.test(it.date)) errors.push(`${it.title}: write its date like 2026-12-10.`);
      }
    }
    const items = (col.sections || []).flatMap((s) => s.items || []);
    if (!(c.steps || []).length && !items.length) warnings.push("Nothing to play yet: file a recording, or add a step or a collection item.");
    const waits = (c.recordings || []).filter((r) => r.draft);
    if (waits.length) warnings.push(waits.length === 1 ? `${waits[0].title} is still to be recorded, so it isn't packed.` : `${waits.length} recordings are still to be made, so they aren't packed.`);
    const unused = (c.recordings || []).filter((r) => !r.draft && !usedBy(c, r.id).length);
    if (unused.length) warnings.push(`${unused.length === 1 ? `${unused[0].title} (${unused[0].id}) isn't` : `${unused.length} recordings aren't`} on the path or in the collection yet, so ${unused.length === 1 ? "it isn't" : "they aren't"} packed.`);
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
      // a way in with nothing behind it isn't shown, and one way in alone is no choice
      const doors = (col.doors || []).filter((d) => sections.some((s) => (s.door || col.doors[0].id) === d.id));
      if (doors.length > 1) col.doors = doors; else delete col.doors;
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
      else if (b.t === "image") out.push(`![${b.alt || ""}](${b.src}${b.caption ? ` "${String(b.caption).replace(/"/g, "”")}"` : ""})`);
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
  // [key, name, its one guide line: what the place is for, with an example woven in]
  const PLACES = [
    ["what", "What it is", "Choose how listeners find and play this cartridge."],
    ["path", "The path", "Arrange steps in order. Skip this if listeners can choose any recording."],
    ["shelf", "The collection", "Group recordings into sections listeners can play any time, on their own tab."],
    ["library", "The library", "Pages to come back to on their own tab, like the grace before meals."],
    ["recordings", "Recordings", "Every recording filed into this cartridge, and where each is heard."],
  ];
  return { VERSION, SHELVES, DATE, is, blank, newId, draft, parts, freeFile, safe, recordingName, fromName, isoDay, yearOf, file, usedBy, check, manifest, PLACES, plural, codeFor, idFor, textBlocks, blocksText, questionsOf, setQuestions, clean };
})();
if (typeof module !== "undefined") module.exports = Whole;
