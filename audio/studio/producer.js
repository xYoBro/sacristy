/* ---------- the producer: a suggested way to arrange recordings (producer.js) ----------
   Organize my recordings turns a pile of recordings into a draft: a name for the whole, sections, a listening
   order, a title and date for each, and what is still unsure. The person reads it, changes anything, and only
   then does Sacristan file a thing. This file is pure (no page, no folder, no network): it makes drafts, edits
   them, reads a helper's answer and says in plain words what applying a draft will do. It runs in Node too
   (test/producer.test.js). The page (organize-studio.js) does the files; producer-ai.js asks the helpers.

   A source is one recording waiting to be arranged, named by a key that never changes while it waits (its place
   in the Inbox): { key, name, title, date, dateFrom: "name" | "file" | "", seconds, words, batch, size }.
   A draft names sources only by key, so nothing in it can point at a file that isn't one of them:
     { v: 1, by, made, title, for, about, view, browse, basis,
       sections: [ { id, title, note, pin, items: [ { src, title, date, note, why: [..], pin } ] } ],
       unsure: [ { src, title, date, why } ], out: [ { src, title, date, why } ], flags: [ { src, text } ], pin }
   pin marks what the person changed by hand ({ title: true, place: true, ... }): asking again keeps it.
   view: "timeline" (by date), "chapters" (in order, like a book), "series" (a guided path, one after another)
   or "browse" (sections to dip into). browse: true keeps the shelf beside a guided path, from the same audio.

   A helper (on this computer, Chrome's own model, or one the person connects) never sees a file or a path: it
   gets short ids (S1, S2, ...) and only the words listed in what() below. Its answer is checked line by line in
   readAnswer(): an unknown or repeated id, a view that isn't one of the four, a section without a title, or
   anything not JSON is refused; titles are cleaned and cut to length; a date it can't support is kept as the
   name says. Whatever it doesn't place waits in "Not sure yet". Nothing is ever dropped. */
const Producer = (() => {
  "use strict";
  const VIEWS = ["timeline", "chapters", "series", "browse"];
  const VIEW_WORDS = {
    timeline: "By date: the newest or the oldest first, grouped by year or month",
    chapters: "In order, like the chapters of a book",
    series: "A guided series: one after another, in the order you set",
    browse: "Browse freely: sections to dip into, in any order",
  };
  const DATE = /^\d{4}(-(0[1-9]|1[0-2])(-(0[1-9]|[12]\d|3[01]))?)?$/;
  const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
  const clean = (v) => String(v == null ? "" : v).normalize("NFC").replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim();
  const copy = (x) => JSON.parse(JSON.stringify(x));
  const MAX_TITLE = 90, MAX_NOTE = 400, MAX_WORDS = 900;
  const cut = (t, n) => (t.length > n ? t.slice(0, n - 1).replace(/\s+\S*$/, "") + "…" : t);
  const plural = (n, one, many) => `${n.toLocaleString("en-US")} ${n === 1 ? one : many}`;

  /* ---------- sources ---------- */
  // What a file's name says: a date at its start, and the rest as a title (the same rule as Whole.fromName).
  function fromName(name) {
    const base = String(name).replace(/\.[^.]+$/, "");
    const m = /^(\d{4})[-_. ]?(\d{2})[-_. ]?(\d{2})(?:[ _T-]+\d{1,2}[.:-]?\d{2}(?:[.:-]?\d{2})?)?[\s_-]*(.*)$/.exec(base);
    if (m && DATE.test(`${m[1]}-${m[2]}-${m[3]}`)) return { date: `${m[1]}-${m[2]}-${m[3]}`, title: clean(m[4].replace(/_/g, " ")) };
    return { date: "", title: clean(base.replace(/_/g, " ")) };
  }
  // A name that says nothing about what's in it: "New Recording 12", "Audio 3", "IMG_0042", "0012".
  const GENERIC = /^(new recording|recording|audio( recording)?|voice( memo)?|memo|track|untitled|img|rec|record|sound|clip|file|mic|zoom\d*|dsc|dji|vid|aud)?[\s_-]*\d*$/i;
  const generic = (t) => clean(t).length < 3 || GENERIC.test(clean(t));
  // A plain title from the first words of a transcript: up to seven words, no trailing punctuation.
  function titleFromWords(words) {
    const w = clean(words).replace(/^[^A-Za-z0-9\u00C0-\uFFFF]+/, "").split(/(?<=[.!?])\s/)[0].split(" ").slice(0, 7).join(" ").replace(/[,;:.!?…-]+$/, "");
    return w ? cut(w.charAt(0).toUpperCase() + w.slice(1), MAX_TITLE) : "";
  }
  // Tidy what the page knows about each recording into sources: a key each (kept), title and date from its name,
  // the file's date only as a fallback (and marked so), and at most MAX_WORDS characters of its words.
  function sources(list) {
    const seen = new Set();
    return list.map((x) => {
      const key = String(x.key || ""); if (!key || seen.has(key)) throw new Error(`Two recordings share the key ${key || "(none)"}.`); seen.add(key);
      const n = fromName(x.name || key.split("/").pop());
      const date = clean(x.date) || n.date || "", dateFrom = x.dateFrom || (n.date ? "name" : date ? "file" : "");
      return { key, name: String(x.name || ""), title: clean(x.title) || n.title || "Untitled", date: DATE.test(date) ? date : "", dateFrom: DATE.test(date) ? dateFrom : "",
        seconds: +x.seconds || 0, words: clean(x.words).slice(0, 20000), batch: clean(x.batch), size: +x.size || 0 };
    });
  }
  // A fingerprint of what the draft was made from: if a recording leaves or arrives, the draft is out of date.
  const basisOf = (src) => src.map((s) => `${s.key}:${s.size}`).sort().join("|");

  /* ---------- reading order from names ---------- */
  const FIRST = /\b(prologue|preface|foreword|introduction|intro|opening|prelude)\b/i, LAST = /\b(epilogue|afterword|conclusion|closing|postscript|coda|outro)\b/i;
  const WORDNUM = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19, twenty: 20 };
  // The number a name gives itself: "Chapter 3", "Part two", "03 The well", "Ep. 12". null if none.
  function numberOf(t) {
    const s = clean(t), m = /\b(?:chapter|ch|part|pt|section|track|episode|ep|lesson|session|day|book)\.?\s*(\d{1,4}|[a-z]+)\b/i.exec(s);
    if (m) { const v = /^\d+$/.test(m[1]) ? +m[1] : WORDNUM[m[1].toLowerCase()]; if (v != null) return v; }
    const lead = /^(\d{1,3})(?:[\s._)-]|$)/.exec(s); if (lead) return +lead[1];
    return null;
  }
  const orderKey = (t) => (FIRST.test(t) ? -1 : LAST.test(t) ? 1e6 : numberOf(t));

  /* ---------- the helper on this computer: rules, no AI ---------- */
  // Arranges by what the names, dates and words already say. It never invents a person, place or date.
  function local(srcList, intent = {}) {
    const src = sources(srcList), why = {}, flags = [], unsure = [];
    const say = (k, t) => { (why[k] = why[k] || []).push(t); };
    // titles
    const titles = {};
    for (const s of src) {
      let t = s.title;
      if (generic(t) && s.words) { const w = titleFromWords(s.words); if (w) { t = w; say(s.key, "Named from its first words"); flags.push({ src: s.key, text: `“${s.title}” says little, so this title comes from its first words. Check it.` }); } }
      else if (generic(t)) flags.push({ src: s.key, text: `“${s.title}” says little about what's in it. Give it a better title.` });
      titles[s.key] = t;
    }
    // second copies: the same title and length, the same size and length, or the same words
    const firsts = new Map(), copies = new Set();
    for (const s of src) {
      const sig = [`t:${titles[s.key].toLowerCase()}|${Math.round(s.seconds)}`, s.size && s.seconds ? `z:${s.size}|${Math.round(s.seconds)}` : "", s.words.length > 40 ? `w:${s.words.toLowerCase()}` : ""].filter(Boolean);
      const hit = sig.map((g) => firsts.get(g)).find(Boolean);
      if (hit && Math.round(s.seconds) === Math.round(hit.seconds)) { copies.add(s.key); unsure.push({ src: s.key, title: titles[s.key], date: s.date, why: `Looks like a second copy of “${titles[hit.key]}”. Keep both, or leave this one out.` }); continue; }
      for (const g of sig) if (!firsts.has(g)) firsts.set(g, s);
    }
    const live = src.filter((s) => !copies.has(s.key));
    const numbered = live.filter((s) => orderKey(titles[s.key]) != null), dated = live.filter((s) => s.dateFrom === "name");
    const batches = [...new Set(live.map((s) => s.batch).filter(Boolean))];
    let view, sections = [];
    const item = (s) => ({ src: s.key, title: titles[s.key], date: s.date, note: "", why: why[s.key] || [], pin: {} });
    if (live.length >= 2 && numbered.length >= Math.max(2, Math.ceil(live.length * 0.6))) {
      view = "chapters";
      const ord = live.map((s, i) => ({ s, i, k: orderKey(titles[s.key]) })).sort((a, b) => (a.k == null) - (b.k == null) || (a.k ?? 0) - (b.k ?? 0) || a.i - b.i);
      for (const o of ord) { if (o.k == null) { unsure.push({ src: o.s.key, title: titles[o.s.key], date: o.s.date, why: "Its name has no number, so its place in the order isn't clear." }); continue; }
        say(o.s.key, FIRST.test(titles[o.s.key]) ? "Comes first: it's an opening" : LAST.test(titles[o.s.key]) ? "Comes last: it's a closing" : `Number ${o.k} in its name`); }
      const ks = ord.filter((o) => o.k != null).map((o) => o.k), dup = ks.find((k, i) => k >= 0 && k < 1e6 && ks.indexOf(k) !== i);
      if (dup != null) flags.push({ src: "", text: `Two recordings carry the number ${dup}. Check which comes first, or whether one is a second take.` });
      sections = [{ id: "d-1", title: batches.length === 1 && !generic(batches[0]) ? batches[0] : "Chapters", note: "", pin: {}, items: ord.filter((o) => o.k != null).map((o) => item(o.s)) }];
    } else if (live.length >= 2 && dated.length >= Math.ceil(live.length / 2)) {
      view = "timeline";
      for (const s of live) if (s.dateFrom !== "name") unsure.push({ src: s.key, title: titles[s.key], date: s.date,
        why: s.date ? `Its name has no date. The file says ${s.date}, but that may be when it was copied, not when it was made.` : "It has no date, so its place in time isn't clear." });
      const ds = dated.slice().sort((a, b) => a.date.localeCompare(b.date) || a.key.localeCompare(b.key));
      const years = [...new Set(ds.map((s) => s.date.slice(0, 4)))];
      const byMonth = years.length === 1 && ds.length > 8;
      const groups = new Map();
      for (const s of ds) { const g = byMonth && s.date.length >= 7 ? `${MONTHS[+s.date.slice(5, 7) - 1]} ${s.date.slice(0, 4)}` : s.date.slice(0, 4); if (!groups.has(g)) groups.set(g, []); groups.get(g).push(s); say(s.key, "Dated by its name"); }
      let k = 0; for (const [g, list] of groups) sections.push({ id: `d-${++k}`, title: g, note: "", pin: {}, items: list.map(item) });
    } else {
      view = "browse";
      const groups = new Map();
      for (const s of live) { const g = s.batch && !generic(s.batch) ? s.batch : ""; if (!groups.has(g)) groups.set(g, []); groups.get(g).push(s); if (g) say(s.key, `Came in together in “${g}”`); }
      let k = 0; for (const [g, list] of groups) sections.push({ id: `d-${++k}`, title: g || (groups.size > 1 ? "Other recordings" : "Recordings"), note: "", pin: {},
        items: list.slice().sort((a, b) => (a.date || "9").localeCompare(b.date || "9") || a.key.localeCompare(b.key)).map(item) });
    }
    for (const s of live) if (s.dateFrom === "file" && view !== "timeline") flags.push({ src: s.key, text: `The date ${s.date} comes from the file, which may be when it was copied, not when it was made.` });
    const who = clean(intent.for), title = clean(intent.title) || (batches.length === 1 && !generic(batches[0]) ? batches[0] : who ? `For ${who}` : "My recordings");
    return { v: 1, by: "local", made: new Date().toISOString(), title: cut(title, MAX_TITLE), for: who, about: aboutOf(view, sections, sections.reduce((a, s) => a + s.items.length, 0)), view, browse: true,
      basis: basisOf(src), sections: sections.filter((s) => s.items.length), unsure, out: [], flags, pin: {} };
  }
  function aboutOf(view, sections, n) {
    const secs = sections.filter((s) => s.items.length);
    if (view === "chapters") return `${plural(n, "recording", "recordings")} heard in order, like the chapters of a book.`;
    if (view === "series") return `${plural(n, "recording", "recordings")} heard one after another, in the order set here.`;
    if (view === "timeline") return `${plural(n, "recording", "recordings")} arranged by date${secs.length > 1 ? `, from ${secs[0].title} to ${secs[secs.length - 1].title}` : ""}.`;
    return `${plural(n, "recording", "recordings")} to dip into, in ${plural(secs.length, "section", "sections")}.`;
  }

  /* ---------- asking a helper ---------- */
  // What a helper is told, and nothing else: for each recording, its short id, the title and date its name gives,
  // its length, the folder it came in, and the start of its words. intent: who it's for and why, if given.
  // budget: the most characters of words to show in all (a small on-device model has little room): each recording's
  // share shrinks to fit, and with very many recordings their words are left out and only names and dates go.
  function what(srcList, intent = {}, only, budget = 120000) {
    const src = sources(srcList), keep = only ? new Set(only) : null, ids = {};
    const lines = [], n = keep ? keep.size : src.length, each = Math.max(0, Math.min(MAX_WORDS, Math.floor(budget / Math.max(1, n)) - 160));
    src.forEach((s, i) => { ids[`S${i + 1}`] = s.key; if (keep && !keep.has(s.key)) return;
      const len = s.seconds ? (s.seconds < 90 ? `${Math.round(s.seconds)} s` : `${Math.round(s.seconds / 60)} min`) : "length unknown";
      lines.push(`S${i + 1} | name: ${JSON.stringify(s.title)} | date: ${s.date ? `${s.date} (${s.dateFrom === "name" ? "from its name" : "the file's date, may be when it was copied"})` : "none"} | ${len}${s.batch ? ` | came in the folder ${JSON.stringify(s.batch)}` : ""}` +
        `${s.words && each >= 40 ? ` | its first words: ${JSON.stringify(cut(s.words, each))}` : s.words ? "" : " | no words written down"}`); });
    return { lines, ids, intent: { for: clean(intent.for), why: clean(intent.why) } };
  }
  const SCHEMA = {
    type: "object", additionalProperties: false, required: ["title", "about", "view", "browse", "sections", "unsure", "leave_out"],
    properties: {
      title: { type: "string" }, about: { type: "string" }, view: { type: "string", enum: VIEWS }, browse: { type: "boolean" },
      sections: { type: "array", items: { type: "object", additionalProperties: false, required: ["title", "note", "items"], properties: {
        title: { type: "string" }, note: { type: "string" },
        items: { type: "array", items: { type: "object", additionalProperties: false, required: ["id", "title", "date", "why"], properties: {
          id: { type: "string" }, title: { type: "string" }, date: { type: "string" }, why: { type: "string" } } } } } } },
      unsure: { type: "array", items: { type: "object", additionalProperties: false, required: ["id", "why"], properties: { id: { type: "string" }, why: { type: "string" } } } },
      leave_out: { type: "array", items: { type: "object", additionalProperties: false, required: ["id", "why"], properties: { id: { type: "string" }, why: { type: "string" } } } },
    },
  };
  // The whole request, as plain text: the same text the person sees before anything leaves this computer.
  function prompt(srcList, intent = {}, { only, section, budget } = {}) {
    const w = what(srcList, intent, only, budget);
    const head = only
      ? `Suggest again how to arrange only these ${w.lines.length} recordings, which are one section${section ? ` now called ${JSON.stringify(section)}` : ""} of a larger collection. Put them all in one section.`
      : `Suggest how to arrange these ${w.lines.length} recordings into one collection someone will listen to.`;
    return [
      "You help an ordinary person turn their own recordings into something meaningful to listen to, in an app called Verger. They are not an audio producer.",
      head,
      w.intent.for ? `Who it is for: ${w.intent.for}` : "Who it is for: not said.",
      w.intent.why ? `What it is for: ${w.intent.why}` : "",
      "",
      "Recordings:",
      ...w.lines,
      "",
      "Answer with JSON only, nothing before or after it, in this shape:",
      '{"title": "a short warm name for the whole", "about": "one plain sentence for the listener", "view": "timeline | chapters | series | browse", "browse": true,',
      ' "sections": [{"title": "...", "note": "", "items": [{"id": "S1", "title": "...", "date": "YYYY-MM-DD or YYYY-MM or YYYY or empty", "why": "a few words: what in the name, date or words led here"}]}],',
      ' "unsure": [{"id": "S2", "why": "what is unclear"}], "leave_out": [{"id": "S3", "why": "only an exact second copy or an empty recording"}]}',
      "",
      "Rules:",
      "- Use each id exactly once, in a section, in unsure or in leave_out. Use only the ids listed. Order items as they should be heard.",
      "- view: timeline for things that belong to dates, chapters for a book or numbered parts, series for a guided order, browse for a collection to dip into. browse true keeps a collection to browse beside a guided order.",
      "- Titles: short and plain, at most 80 characters, from what the name or words say. Keep a good title the name already has.",
      "- Never invent a name, a person, a place, a speaker or a date that the material doesn't state. If a date or who is speaking is unclear, leave the date empty or put the recording in unsure and say why.",
      "- Section titles: plain words a family member would use. No more sections than help.",
      "- Leave something out only if it is clearly a second copy or empty; the person decides.",
    ].filter((l) => l !== "").join("\n").replace(/\nRecordings:/, "\n\nRecordings:");
  }

  // Read a helper's answer against the sources. Returns { draft, problems, warnings }: problems mean it is refused
  // whole and nothing changes. only: the keys that were asked about (one section asked again).
  function readAnswer(text, srcList, { only, by = "pasted", intent = {} } = {}) {
    const src = sources(srcList), w = what(srcList, intent, only), problems = [], warnings = [];
    const asked = new Set(only || src.map((s) => s.key)), byKey = new Map(src.map((s) => [s.key, s]));
    let a; const t = String(text || ""), i = t.indexOf("{"), j = t.lastIndexOf("}");
    if (i < 0 || j < i) return { draft: null, problems: ["The answer has no JSON in it. Ask again, or arrange them yourself."], warnings };
    try { a = JSON.parse(t.slice(i, j + 1)); } catch (e) { return { draft: null, problems: ["The answer isn't complete JSON, so none of it is used. Ask again."], warnings }; }
    if (!a || typeof a !== "object" || Array.isArray(a)) return { draft: null, problems: ["The answer isn't in the shape asked for."], warnings };
    for (const k of Object.keys(a)) if (!SCHEMA.properties[k]) warnings.push(`The answer has a part called “${k}”, which isn't used.`);
    if (a.view != null && !VIEWS.includes(a.view)) problems.push(`The answer asks for a way through called “${a.view}”, which isn't one of the four.`);
    if (a.sections != null && !Array.isArray(a.sections)) problems.push("Its sections aren't a list.");
    const place = new Map(), take = (id, where) => {
      if (typeof id !== "string" || !Object.prototype.hasOwnProperty.call(w.ids, id)) { problems.push(`It names a recording that wasn't asked about: ${JSON.stringify(id)}.`); return null; }
      const key = w.ids[id];
      if (!asked.has(key)) { problems.push(`It names ${id}, which wasn't part of this question.`); return null; }
      if (place.has(key)) { problems.push(`It puts ${id} in two places (${place.get(key)} and ${where}).`); return null; }
      place.set(key, where); return byKey.get(key);
    };
    const title = (v, fb) => { const c = clean(v).replace(/[\\/]+/g, " ").replace(/\.{2,}/g, "."); if (c.length > MAX_TITLE) warnings.push(`A title was cut to ${MAX_TITLE} characters: ${cut(c, 40)}`); return cut(c, MAX_TITLE) || fb; };
    const sections = [], flags = [];
    (Array.isArray(a.sections) ? a.sections : []).slice(0, 60).forEach((s, k) => {
      if (!s || typeof s !== "object") { problems.push(`Section ${k + 1} isn't in the shape asked for.`); return; }
      const st = title(s.title, ""); if (!st && !only) problems.push(`Section ${k + 1} has no title.`);
      const items = [];
      for (const it of Array.isArray(s.items) ? s.items : []) {
        if (!it || typeof it !== "object") { problems.push(`An item in “${st}” isn't in the shape asked for.`); continue; }
        const so = take(it.id, `“${st}”`); if (!so) continue;
        let d = clean(it.date);
        if (d && !DATE.test(d)) { warnings.push(`${it.id}: “${d}” isn't a date Sacristan can use, so it keeps ${so.date || "no date"}.`); d = so.date; }
        if (d && so.dateFrom === "name" && d !== so.date && !so.date.startsWith(d)) flags.push({ src: so.key, text: `The helper dated this ${d}, but its name says ${so.date}. Check which is right.` });
        if (d && d !== so.date && so.dateFrom !== "name") flags.push({ src: so.key, text: `The helper dated this ${d} from its words. Check it.` });
        const nt = title(it.title, so.title);
        items.push({ src: so.key, title: nt, date: d, note: "", why: clean(it.why) ? [cut(clean(it.why), 160)] : [], pin: {} });
      }
      sections.push({ id: `d-${k + 1}`, title: st, note: cut(clean(s.note), MAX_NOTE), pin: {}, items });
    });
    const unsure = [], out = [];
    for (const u of Array.isArray(a.unsure) ? a.unsure : []) { const so = u && take(u.id, "unsure"); if (so) unsure.push({ src: so.key, title: so.title, date: so.date, why: cut(clean(u.why), 200) || "The helper wasn't sure." }); }
    for (const u of Array.isArray(a.leave_out) ? a.leave_out : []) { const so = u && take(u.id, "leave out"); if (so) out.push({ src: so.key, title: so.title, date: so.date, why: cut(clean(u.why), 200) || "The helper suggests leaving it out." }); }
    if (problems.length) return { draft: null, problems: [...new Set(problems)], warnings };
    for (const k of asked) if (!place.has(k)) { const so = byKey.get(k); unsure.push({ src: k, title: so.title, date: so.date, why: "The helper didn't place this one." }); }
    if (!sections.some((s) => s.items.length) && !only) warnings.push("The helper didn't arrange any recordings, so they all wait in Not sure yet.");
    const view = VIEWS.includes(a.view) ? a.view : "browse";
    return { draft: { v: 1, by, made: new Date().toISOString(), title: title(a.title, clean(intent.title) || "My recordings"), for: clean(intent.for),
      about: cut(clean(a.about), MAX_NOTE) || aboutOf(view, sections, place.size), view, browse: a.browse !== false, basis: basisOf(src),
      sections: sections.filter((s) => s.items.length || !only), unsure, out, flags, pin: {} }, problems, warnings };
  }

  /* ---------- the person's changes ---------- */
  // Each returns a new draft and marks what was changed by hand, so asking again keeps it.
  const findItem = (d, src) => { for (const s of d.sections) { const i = s.items.findIndex((x) => x.src === src); if (i >= 0) return { list: s.items, i, sec: s }; }
    for (const k of ["unsure", "out"]) { const i = d[k].findIndex((x) => x.src === src); if (i >= 0) return { list: d[k], i, sec: k }; } return null; };
  const sec = (d, id) => d.sections.find((s) => s.id === id);
  const freshId = (d) => { let n = d.sections.length + 1; while (d.sections.some((s) => s.id === `d-${n}`)) n++; return `d-${n}`; };
  const edit = {
    title(d0, v) { const d = copy(d0); d.title = cut(clean(v), MAX_TITLE) || d.title; d.pin.title = true; return d; },
    about(d0, v) { const d = copy(d0); d.about = cut(clean(v), MAX_NOTE); d.pin.about = true; return d; },
    for(d0, v) { const d = copy(d0); d.for = cut(clean(v), MAX_TITLE); return d; },
    view(d0, v, browse) { if (!VIEWS.includes(v)) throw new Error(`There's no way through called ${v}.`); const d = copy(d0); d.view = v; if (browse != null) d.browse = !!browse; d.pin.view = true; if (!d.pin.about) d.about = aboutOf(v, d.sections, d.sections.reduce((a, s) => a + s.items.length, 0)); return d; },
    section(d0, id, { title, note }) { const d = copy(d0), s = sec(d, id); if (!s) throw new Error("That section isn't there any more.");
      if (title != null) { const t = cut(clean(title), MAX_TITLE); if (!t) throw new Error("Give the section a title."); s.title = t; s.pin.title = true; }
      if (note != null) { s.note = cut(clean(note), MAX_NOTE); s.pin.note = true; } return d; },
    item(d0, src, { title, date, note }) { const d = copy(d0), f = findItem(d, src); if (!f) throw new Error("That recording isn't in the draft any more."); const it = f.list[f.i];
      if (title != null) { const t = cut(clean(title), MAX_TITLE); if (!t) throw new Error("Give the recording a title."); it.title = t; (it.pin = it.pin || {}).title = true; }
      if (date != null) { const v = clean(date); if (v && !DATE.test(v)) throw new Error(`Write the date like 2026-12-10, or 2026-12, or 2026. Not “${v}”.`); it.date = v; (it.pin = it.pin || {}).date = true; }
      if (note != null) { it.note = cut(clean(note), MAX_NOTE); (it.pin = it.pin || {}).note = true; } return d; },
    // to: a section id, "unsure" or "out"; at: where in it (default: the end)
    move(d0, src, to, at) { const d = copy(d0), f = findItem(d, src); if (!f) throw new Error("That recording isn't in the draft any more.");
      const [it] = f.list.splice(f.i, 1), dest = to === "unsure" || to === "out" ? d[to] : (sec(d, to) || {}).items;
      if (!dest) throw new Error("That section isn't there any more.");
      const entry = to === "unsure" || to === "out" ? { src: it.src, title: it.title, date: it.date, why: to === "out" ? "You chose to leave it out." : "You set it aside for now.", pin: Object.assign({}, it.pin, { place: true }) }
        : { src: it.src, title: it.title, date: it.date || "", note: it.note || "", why: it.why && it.why.length && f.sec !== "unsure" && f.sec !== "out" ? it.why : ["Placed by you"], pin: Object.assign({}, it.pin, { place: true }) };
      dest.splice(at == null ? dest.length : Math.max(0, Math.min(at, dest.length)), 0, entry); return d; },
    nudge(d0, src, by) { const d = copy(d0), f = findItem(d, src); if (!f) return d; const j = f.i + by; if (j < 0 || j >= f.list.length) return d;
      const [it] = f.list.splice(f.i, 1); f.list.splice(j, 0, it); for (const x of f.list) (x.pin = x.pin || {}).place = true; return d; },
    nudgeSection(d0, id, by) { const d = copy(d0), i = d.sections.findIndex((s) => s.id === id), j = i + by; if (i < 0 || j < 0 || j >= d.sections.length) return d;
      const [s] = d.sections.splice(i, 1); d.sections.splice(j, 0, s); d.pin.order = true; return d; },
    addSection(d0, title) { const d = copy(d0), t = cut(clean(title), MAX_TITLE) || "New section"; const s = { id: freshId(d), title: t, note: "", pin: { title: true }, items: [] }; d.sections.push(s); return { draft: d, id: s.id }; },
    mergeNext(d0, id) { const d = copy(d0), i = d.sections.findIndex((s) => s.id === id); if (i < 0 || i >= d.sections.length - 1) return d;
      const [next] = d.sections.splice(i + 1, 1); for (const it of next.items) (it.pin = it.pin || {}).place = true; d.sections[i].items.push(...next.items); d.sections[i].pin.items = true; return d; },
    // a new section starting at this recording, holding it and everything after it in its section
    splitAt(d0, src, title) { const d = copy(d0), f = findItem(d, src); if (!f || typeof f.sec !== "object" || f.i === 0) return d;
      const moved = f.sec.items.splice(f.i); for (const it of moved) (it.pin = it.pin || {}).place = true;
      const s = { id: freshId(d), title: cut(clean(title), MAX_TITLE) || `${f.sec.title} (continued)`, note: "", pin: { title: !!clean(title) }, items: moved };
      d.sections.splice(d.sections.indexOf(f.sec) + 1, 0, s); return d; },
    removeSection(d0, id) { const d = copy(d0), s = sec(d, id); if (!s) return d; if (s.items.length) throw new Error("Move its recordings first. A section with recordings in it isn't removed."); d.sections = d.sections.filter((x) => x !== s); return d; },
  };

  /* ---------- asking again, keeping what was changed by hand ---------- */
  // fresh: a new draft for the same sources. With sectionId, fresh answered for that section's recordings only, and
  // only that section changes: its recordings that weren't changed by hand get fresh's titles, dates and order.
  function regenerate(old, fresh, sectionId) {
    if (sectionId) {
      const d = copy(old), s = sec(d, sectionId); if (!s) throw new Error("That section isn't there any more.");
      const proposed = fresh.sections.flatMap((x) => x.items), byFresh = new Map(proposed.map((x) => [x.src, x]));
      const kept = s.items.filter((x) => x.pin && (x.pin.place || x.pin.title || x.pin.date)), free = s.items.filter((x) => !kept.includes(x));
      const freeKeys = new Set(free.map((x) => x.src)), order = proposed.filter((x) => freeKeys.has(x.src));
      for (const x of free) if (!byFresh.has(x.src)) order.push(x);   // anything fresh didn't place stays, at the end
      const merged = order.map((x) => { const o = free.find((y) => y.src === x.src) || x; return Object.assign({}, o, { title: o.pin && o.pin.title ? o.title : x.title, date: o.pin && o.pin.date ? o.date : x.date, why: x.why && x.why.length ? x.why : o.why }); });
      const out = []; let fi = 0;   // pinned recordings keep their positions; the rest fill around them
      for (const x of s.items) out.push(kept.includes(x) ? x : merged[fi++]);
      while (fi < merged.length) out.push(merged[fi++]);
      s.items = out.filter(Boolean);
      if (!s.pin.title && fresh.sections.length === 1 && clean(fresh.sections[0].title)) s.title = fresh.sections[0].title;
      d.flags = old.flags.filter((f) => !freeKeys.has(f.src)).concat(fresh.flags.filter((f) => freeKeys.has(f.src)));
      d.by = fresh.by; return d;
    }
    const d = copy(fresh), pinned = [];
    for (const s of old.sections) s.items.forEach((it, i) => { if (it.pin && Object.keys(it.pin).length) pinned.push({ it, sec: s, i }); });
    for (const k of ["unsure", "out"]) for (const it of old[k]) if (it.pin && it.pin.place) pinned.push({ it, sec: k });
    for (const p of pinned) {
      const f = findItem(d, p.it.src); if (!f) continue;
      const cur = f.list[f.i];
      if (p.it.pin.title) cur.title = p.it.title;
      if (p.it.pin.date) cur.date = p.it.date;
      if (p.it.pin.note) cur.note = p.it.note;
      if (!p.it.pin.place) { cur.pin = Object.assign({}, p.it.pin); continue; }
      f.list.splice(f.i, 1);
      if (p.sec === "unsure" || p.sec === "out") { d[p.sec].push(Object.assign({}, cur, { why: p.it.why, pin: p.it.pin })); continue; }
      let to = d.sections.find((s) => s.title === p.sec.title);
      if (!to) { to = { id: freshId(d), title: p.sec.title, note: p.sec.note, pin: Object.assign({}, p.sec.pin), items: [] }; d.sections.push(to); }
      const entry = Object.assign({}, cur, { why: cur.why, pin: Object.assign({}, p.it.pin) }); delete entry.reason;
      to.items.splice(Math.min(p.i, to.items.length), 0, { src: entry.src, title: entry.title, date: entry.date || "", note: entry.note || "", why: entry.why || [], pin: entry.pin });
    }
    // sections renamed by hand keep their names on the fresh section that holds most of the same recordings
    for (const s of old.sections) if (s.pin.title || s.pin.note) {
      const keys = new Set(s.items.map((x) => x.src));
      let best = null, n = 0; for (const t of d.sections) { const m = t.items.filter((x) => keys.has(x.src)).length; if (m > n) { best = t; n = m; } }
      if (best) { if (s.pin.title) { best.title = s.title; best.pin.title = true; } if (s.pin.note) { best.note = s.note; best.pin.note = true; } }
    }
    if (old.pin.title) { d.title = old.title; d.pin.title = true; }
    if (old.pin.about) { d.about = old.about; d.pin.about = true; }
    if (old.pin.view) { d.view = old.view; d.browse = old.browse; d.pin.view = true; }
    d.for = old.for || d.for;
    d.sections = d.sections.filter((s) => s.items.length || s.pin.title);
    return d;
  }

  /* ---------- keeping a draft true to the Inbox ---------- */
  // Recordings that left the Inbox since the draft was made come out of it; new ones wait in Not sure yet.
  function refresh(d0, srcList) {
    const src = sources(srcList), keys = new Set(src.map((s) => s.key)), d = copy(d0), gone = [], added = [];
    for (const s of d.sections) s.items = s.items.filter((x) => (keys.has(x.src) ? true : (gone.push(x.title), false)));
    for (const k of ["unsure", "out"]) d[k] = d[k].filter((x) => (keys.has(x.src) ? true : (gone.push(x.title), false)));
    const placed = new Set([...d.sections.flatMap((s) => s.items.map((x) => x.src)), ...d.unsure.map((x) => x.src), ...d.out.map((x) => x.src)]);
    for (const s of src) if (!placed.has(s.key)) { added.push(s.title); d.unsure.push({ src: s.key, title: s.title, date: s.date, why: "New since the suggestion was made." }); }
    d.flags = d.flags.filter((f) => !f.src || keys.has(f.src));
    d.basis = basisOf(src);
    return { draft: d, gone, added };
  }
  const stale = (d, srcList) => !!d && d.basis !== basisOf(sources(srcList));

  /* ---------- in plain words: what applying it does ---------- */
  function review(d, srcList, { shelf = "", into = "" } = {}) {
    const src = sources(srcList), byKey = new Map(src.map((s) => [s.key, s])), lines = [], renames = [];
    const placed = d.sections.flatMap((s) => s.items), n = placed.length, secs = d.sections.filter((s) => s.items.length);
    lines.push(into ? `Adds to “${into}”.` : `Makes a new cartridge called “${d.title}”${shelf ? ` on the ${shelf} shelf` : ""}.`);
    if (n) lines.push(`Files ${plural(n, "recording", "recordings")} into ${plural(secs.length, "section", "sections")}: ${secs.map((s) => `${s.title} (${s.items.length})`).join(", ")}.`);
    lines.push(`Listeners get it ${d.view === "chapters" ? "in order, like the chapters of a book" : d.view === "series" ? "as a guided series, one after another" : d.view === "timeline" ? "by date" : "to browse freely"}${(d.view === "chapters" || d.view === "series") && d.browse ? ", and can also browse every recording freely" : ""}.`);
    for (const it of placed) { const s = byKey.get(it.src); if (s && clean(s.title) !== clean(it.title)) renames.push({ src: it.src, from: s.name || s.title, to: it.title }); }
    if (renames.length) lines.push(`Gives ${plural(renames.length, "recording a new title", "recordings new titles")}. The files in the cartridge are named from the new titles; each original keeps its own name in Inbox › Filed.`);
    if (d.unsure.length) lines.push(`Leaves ${plural(d.unsure.length, "recording", "recordings")} in your Inbox for later: ${d.unsure.map((x) => x.title).join(", ")}.`);
    if (d.out.length) lines.push(`Leaves out ${plural(d.out.length, "recording", "recordings")}. ${d.out.length === 1 ? "It stays" : "They stay"} in your Inbox, untouched: ${d.out.map((x) => x.title).join(", ")}.`);
    lines.push("Nothing is deleted. Each recording is copied into the cartridge, the copy is checked, and only then is the original moved to Inbox › Filed.");
    return { lines, renames, count: n };
  }

  /* ---------- the cartridge it becomes ---------- */
  // After every placed recording has been filed (map: source key -> recording id), set the shelf and the path from
  // the draft. Items made while filing keep their ids; anything already in the cartridge stays where it was.
  function toCartridge(c0, d, map) {
    const c = copy(c0), mine = new Set(Object.values(map)), itemOf = new Map();
    for (const s of (c.collection && c.collection.sections) || []) for (const it of s.items || []) if ((it.tracks || []).length === 1 && mine.has(it.tracks[0])) itemOf.set(it.tracks[0], it);
    const next = (kind) => { const pre = { i: "i-", s: "s-", g: "g-" }[kind]; c.next = c.next || {}; const used = new Set([...(c.steps || []).map((x) => x.id), ...(c.groups || []).map((x) => x.id),
      ...((c.collection && c.collection.sections) || []).flatMap((s) => (s.items || []).map((x) => x.id))]); let n = Math.max(1, c.next[kind] || 1), id; while (used.has((id = pre + String(n).padStart(4, "0")))) n++; c.next[kind] = n + 1; return id; };
    const sections = [];
    for (const s of d.sections) {
      const items = [];
      for (const it of s.items) { const rid = map[it.src]; if (!rid) continue;
        const o = itemOf.get(rid) || { id: next("i"), tracks: [rid] };
        const x = { id: o.id, title: it.title, tracks: [rid] }; if (it.date) x.date = it.date; if (clean(it.note)) x.note = clean(it.note); items.push(x); }
      if (items.length) { const sx = { title: s.title, items }; if (clean(s.note)) sx.note = clean(s.note); sections.push(sx); }
    }
    // what was there before and isn't part of this: kept, after the new sections (merged into one of the same name)
    for (const s of (c.collection && c.collection.sections) || []) {
      const rest = (s.items || []).filter((it) => !((it.tracks || []).length === 1 && mine.has(it.tracks[0])));
      if (!rest.length) continue;
      const same = sections.find((x) => x.title === s.title); if (same) same.items.push(...rest); else sections.push(Object.assign({}, s, { items: rest }));
    }
    for (const r of c.recordings || []) { const k = Object.keys(map).find((x) => map[x] === r.id); if (!k) continue;
      const it = d.sections.flatMap((s) => s.items).find((x) => x.src === k); if (it) { r.title = it.title; if (it.date) r.date = it.date; } }
    c.collection = Object.assign({ word: "Recordings", title: "", unit: "recording", units: "recordings", doors: [] }, c.collection || {});
    const guided = d.view === "chapters" || d.view === "series";
    c.collection.sections = guided && !d.browse ? sections.filter((s) => s.items.some((it) => !mine.has(it.tracks[0]))) : sections;
    if (guided) {
      const steps = c.steps || [], groups = c.groups || [], many = d.sections.filter((s) => s.items.some((it) => map[it.src])).length > 1;
      for (const s of d.sections) {
        const list = s.items.filter((it) => map[it.src]); if (!list.length) continue;
        let gid = ""; if (many) { gid = next("g"); groups.push({ id: gid, title: s.title }); }
        for (const it of list) { const st = { id: next("s"), title: it.title, tracks: [map[it.src]] }; if (gid) st.group = gid; steps.push(st); }
      }
      c.steps = steps; c.groups = groups;
      c.words = Object.assign({}, c.words, d.view === "chapters" ? { step: "Chapter", steps: "Chapters", group: "Part", groups: "Parts" } : { step: "Part", steps: "Parts", group: "Section", groups: "Sections" });
      c.seek = c.seek || "anywhere"; c.pace = c.pace || "free";
    }
    if (clean(d.title) && !(c.recordings || []).some((r) => !mine.has(r.id))) c.title = clean(d.title);
    c.brief = Object.assign({ for: "", why: "", way: "" }, c.brief || {});
    if (clean(d.for) && !c.brief.for) c.brief.for = clean(d.for);
    if (clean(d.about) && !c.brief.why) c.brief.why = clean(d.about);
    if (!c.brief.way) c.brief.way = VIEW_WORDS[d.view];
    return c;
  }

  /* ---------- the record of help ---------- */
  // What a helper suggested and what the person kept, for the cartridge's Source folder: counts and kinds only,
  // never the words, names or file paths that went in.
  function helpRecord(d, firstDraft, { provider = "", model = "", at = new Date().toISOString() } = {}) {
    const items = d.sections.flatMap((s) => s.items), first = new Map((firstDraft ? firstDraft.sections.flatMap((s) => s.items) : []).map((x) => [x.src, x]));
    let kept = 0, changed = 0; for (const it of items) { const f = first.get(it.src); if (!f) continue; if (f.title === it.title && !(it.pin && (it.pin.place || it.pin.title || it.pin.date))) kept++; else changed++; }
    return { what: "organized", at, helper: provider || (firstDraft ? firstDraft.by : "hand"), model: model || "", suggested: first.size, accepted: kept, edited: changed,
      byHand: items.filter((it) => !first.has(it.src)).length, view: d.view, sections: d.sections.filter((s) => s.items.length).length };
  }

  return { VIEWS, VIEW_WORDS, SCHEMA, sources, fromName, generic, titleFromWords, numberOf, local, what, prompt, readAnswer, edit, regenerate, refresh, stale, review, toCartridge, helpRecord, basisOf, clean };
})();
if (typeof module !== "undefined") module.exports = Producer;
