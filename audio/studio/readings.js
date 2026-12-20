// Readings: a cartridge built from recordings made before Sacristan, one file a chapter (for example, a Bible read along a yearly plan).
// No scripts and no takes. Its folder holds cartridge.json with a "readings" section, the recordings in Chapters/
// (any folders inside), and in Source/ the list of books, the plan (which readings on which day, with a question for
// afterwards) and the chapters the plan reads over two days. Sacristan finishes each recording once and packs a
// cartridge with two doors: the plan, a day at a time, and every book on an open shelf.
// No browser APIs here, so it runs in Node too (test/readings.test.js).
const Readings = (() => {
  const lines = (t) => t.replace(/^﻿/, "").replace(/\r\n?/g, "\n").split("\n").filter((l) => l.trim() && !l.startsWith("#"));
  const cols = (l) => l.split("\t").map((x) => x.trim());
  const pad = (n, w) => String(n).padStart(w, "0");
  const norm = (s) => s.toLowerCase().replace(/\s+/g, " ").trim();
  const clockToS = (x) => { if (!x) return null; const m = String(x).trim().match(/^(?:(\d+):)?(\d+(?:\.\d+)?)$/); return m ? (+(m[1] || 0)) * 60 + +m[2] : null; };

  function parseBooks(text) {
    return lines(text).map((l, k) => {
      const [order, name, file, plan, section, chapters] = cols(l);
      return { n: +order || k + 1, name, file: file || name, plan: (plan || name).split("|").map((x) => x.trim()).filter(Boolean), section: section || "", chapters: +chapters || 1 };
    });
  }
  function parsePlan(text) {
    return lines(text).map((l) => { const [day, part, readings, question] = cols(l); return { day: +day, part: part || "", readings: (readings || "").split(";").map((x) => x.trim()).filter(Boolean), question: question || "" }; });
  }
  function parseSplits(text) {
    const m = {};
    for (const l of lines(text || "")) { const [rec, verses, at] = cols(l); m[norm(rec)] = { verses: +verses, at: clockToS(at) }; }
    return m;
  }

  // Source/lists.tsv (optional): the lists that open the shelf, one entry a line: list, title, readings (as in the
  // plan, ";" between them). An entry plays its chapters from the same recordings as the books and the year, so
  // what's heard is ticked everywhere. Sacristan's director's view writes this file; it can be written by hand too.
  const LISTS_HEAD = "# The lists that open the shelf, in this order: list, title, readings (as in the plan, \";\" between them).\n" +
    "# One entry a line, a tab between the columns. Sacristan's director's view keeps this file; lines starting with # are notes.\n";
  function parseLists(text) {
    return lines(text || "").map((l) => { const [section, title, readings] = cols(l); return { section: section || "List", title: title || "", readings: (readings || "").split(";").map((x) => x.trim()).filter(Boolean) }; })
      .filter((x) => x.title && x.readings.length);
  }
  // [{ title, items: [{ title, readings: [..] }] }] as lists.tsv: the notes at its top kept, a list's entries together.
  function listsText(sections, head = LISTS_HEAD) {
    const clean = (x) => String(x).replace(/[\t\r\n]+/g, " ").trim();
    return head + sections.flatMap((s) => s.items.map((it) => [clean(s.title), clean(it.title), it.readings.map(clean).join("; ")].join("\t"))).join("\n") + "\n";
  }
  // lists.tsv as lists in order, each with its entries: what the director's view shows and changes.
  function groupLists(text) {
    const head = (text || "").split(/\r?\n/).filter((l) => l.startsWith("#")).join("\n");
    const sections = [];
    for (const e of parseLists(text)) { let s = sections.find((x) => x.title === e.section); if (!s) sections.push((s = { title: e.section, items: [] })); s.items.push({ title: e.title, readings: e.readings }); }
    return { head: head ? head + "\n" : LISTS_HEAD, sections };
  }

  // Source/plan.tsv as the director's view writes it: the notes at its top kept, the days numbered 1, 2, 3 in order.
  const PLAN_HEAD = "# One line a day, in order: day, period, readings (as in the books list, \";\" between them), a question for afterwards.\n" +
    "# A tab between the columns. Sacristan's director's view keeps this file; lines starting with # are notes.\n";
  function planHead(text) { const h = (text || "").split(/\r?\n/).filter((l) => l.startsWith("#")).join("\n"); return h ? h + "\n" : PLAN_HEAD; }
  function planText(days, head = PLAN_HEAD) {
    const clean = (x) => String(x || "").replace(/[\t\r\n]+/g, " ").replace(/ {2,}/g, " ").trim();
    return head + days.map((d, k) => { const row = [k + 1, clean(d.part), d.readings.map(clean).filter(Boolean).join("; ")]; if (clean(d.question)) row.push(clean(d.question)); return row.join("\t"); }).join("\n") + "\n";
  }
  // The periods: runs of days with one name, in order. [{ name, from, to }] (indexes into the plan, to inclusive).
  function periods(plan) {
    const out = [];
    plan.forEach((d, k) => { const p = out[out.length - 1]; if (p && p.name === d.part && d.part) p.to = k; else out.push({ name: d.part, from: k, to: k }); });
    return out;
  }

  // Book names, longest first, so "1 John" is never read as "John".
  function namer(books) {
    const byPlan = [], byFile = [];
    for (const b of books) { for (const p of b.plan) byPlan.push([norm(p), b]); byFile.push([norm(b.file), b]); byFile.push([norm(b.name), b]); }
    byPlan.sort((x, y) => y[0].length - x[0].length); byFile.sort((x, y) => y[0].length - x[0].length);
    const find = (list, s) => { const t = norm(s); for (const [k, b] of list) if (t === k || t.startsWith(k + " ")) return [b, t.slice(k.length).trim()]; return [null, t]; };
    return { plan: (s) => find(byPlan, s), file: (s) => find(byFile, s) };
  }

  // A recording's file name (without .m4a): "Genesis 1", "Obadiah", "Proverbs 1_1-7", "Sirach 0_ The Prologue".
  // Its key: book order, chapter (0 for a prologue), and the verses when the file holds only part of a chapter.
  function fileKey(stem, nm) {
    const [b, rest] = nm.file(stem);
    if (!b) return null;
    if (!rest) return b.chapters === 1 || b.singleSource ? { b, ch: 1, part: "" } : null;
    const m = rest.match(/^(\d+)(?:\s*_\s*(.*))?$/);
    if (!m) return null;
    const ch = +m[1], sub = (m[2] || "").trim();
    if (ch === 0) return { b, ch: 0, part: "" };
    return { b, ch, part: /^\d+\s*-\s*\d+$/.test(sub) ? sub.replace(/\s+/g, "") : sub ? null : "" };
  }
  const keyOf = (b, ch, part) => `${b.n}|${ch}|${part || ""}`;

  // A plan's reading: "Genesis 1-2", "Psalm 119:1-88", "Luke 20-22:38", "Esther 15, 6-7", "Proverbs 3:1-4", "2 John".
  // Out: the chapters in order, each {b, ch, verses: [from, to] | null (whole chapter)}.
  function readingParts(ref, nm) {
    const [b, rest0] = nm.plan(ref);
    if (!b) return { error: `“${ref}”: not a book I know.` };
    const rest = rest0.replace(/\s+/g, "");
    if (!rest) return b.chapters === 1 || b.singleSource ? { b, items: [{ b, ch: 1, verses: null }] } : { error: `“${ref}”: which chapters?` };
    const items = [];
    for (const piece of rest.split(",")) {
      let m;
      if ((m = piece.match(/^(\d+):(\d+)-(\d+)$/))) items.push({ b, ch: +m[1], verses: [+m[2], +m[3]] });
      else if ((m = piece.match(/^(\d+):(\d+)-(\d+):(\d+)$/))) {
        items.push({ b, ch: +m[1], verses: [+m[2], null] });
        for (let c = +m[1] + 1; c < +m[3]; c++) items.push({ b, ch: c, verses: null });
        items.push({ b, ch: +m[3], verses: [1, +m[4]] });
      } else if ((m = piece.match(/^(\d+)-(\d+):(\d+)$/))) {
        for (let c = +m[1]; c < +m[2]; c++) items.push({ b, ch: c, verses: null });
        items.push({ b, ch: +m[2], verses: [1, +m[3]] });
      } else if ((m = piece.match(/^(\d+):(\d+)-(\d+)$/))) items.push({ b, ch: +m[1], verses: [+m[2], +m[3]] });
      else if ((m = piece.match(/^(\d+)-(\d+)$/))) { for (let c = +m[1]; c <= +m[2]; c++) items.push({ b, ch: c, verses: null }); }
      else if ((m = piece.match(/^(\d+)$/))) items.push({ b, ch: +m[1], verses: null });
      else return { error: `“${ref}”: I can't read “${piece}”.` };
    }
    // "Luke 22:39-24" reads from verse 39 to the end of 22, then 23 and 24
    const fix = [];
    for (const it of items) fix.push(it);
    return { b, items: fix };
  }
  // "Luke 22:39-24" is written chapter:verse-chapter; the pattern above reads it as one chapter's verses 39 to 24.
  function readingPartsFixed(ref, nm) {
    const m = ref.replace(/\s+/g, " ").match(/^(.*?)\s(\d+):(\d+)-(\d+)$/);
    if (m && +m[4] < +m[3]) {
      const [b] = nm.plan(m[1]);
      if (b) { const items = [{ b, ch: +m[2], verses: [+m[3], null] }]; for (let c = +m[2] + 1; c <= +m[4]; c++) items.push({ b, ch: c, verses: null }); return { b, items }; }
    }
    return readingParts(ref, nm);
  }

  const bookTitle = (b) => b.name === "Psalms" ? "Psalm" : b.name;
  const chapterTitle = (b, ch, part) => ch === 0 ? `${b.name}: The Prologue` : part ? `${bookTitle(b)} ${ch}:${part}` : b.chapters === 1 ? b.name : `${bookTitle(b)} ${ch}`;

  /* Everything that can be worked out without opening a recording.
     files: [{path, name, size, mtime}] for every audio file under the recordings folder.
     Out: recordings (one per source file, with the pieces it becomes), tracks (one per finished MP3, in Bible order),
     days (the plan, each with its tracks), and problems: what must be fixed (errors) and what's worth knowing (notes). */
  function resolve(cart, text, files) {
    const books = parseBooks(text.books), plan = parsePlan(text.plan), splits = parseSplits(text.splits);
    // Source names and numeric references never follow shelf edits. Explicit imports
    // are addressed by immutable path, never inferred from an incoming filename.
    const shelf = cart.readings?.catalog || {}, edits = shelf.books || {};
    const sourceNames = namer(books);
    if (shelf.audio?.length) for(const b of books) if(b.chapters===1)b.singleSource=true;
    for (const [number, edit] of Object.entries(edits)) {
      let b = books.find(x => x.n === +number);
      if (!b && edit.created) {
        b = { n:+number, name:edit.created, file:edit.created, plan:[edit.created], section:"", chapters:1 };
        books.push(b);
      }
      if (!b) throw Error("The source book list changed. Check book " + number + " before packing.");
      if (edit.section != null) b.section = edit.section;
      for(const name of [edit.title,...(edit.aliases||[])])if(name && !b.plan.includes(name))b.plan.push(name);
    }
    const nm = namer(books);
    const imports = new Map((shelf.audio || []).map(a => [a.path,a]));
    const replaced = new Set((shelf.audio || []).map(a => a.key));
    const code = cart.code, errors = [], notes = [], byKey = new Map(), recs = [], unused = [];
    for (const f of files) {
      const asset = imports.get(f.path);
      const index = cart.readings?.chapters?.findIndex(ch => ch.path === f.path) ?? -1;
      const stem = index >= 0 ? "Book " + (index+1) : f.name.replace(/\.[^.]+$/, ""), k = asset ? { b:books.find(b => b.n === asset.book), ch:asset.ch, part:asset.part } : fileKey(stem, sourceNames);
      if (asset && !k.b) throw Error("Missing book for " + asset.name);
      if (!k) { unused.push(f.path); continue; }
      const key = keyOf(k.b, k.ch, k.part);
      if (!asset && replaced.has(key)) continue;
      if (asset) {
        if (asset.key !== key) throw Error("Check chapter mapping for " + asset.name);
        imports.delete(f.path);
      }
      if (byKey.has(key)) {   // the same chapter twice: the newer file is the one the reader meant
        const o = byKey.get(key);
        notes.push(`Two recordings of ${chapterTitle(k.b, k.ch, k.part)}: ${o.file.path} and ${f.path}. Using ${(f.mtime || 0) > (o.file.mtime || 0) ? f.path : o.file.path}.`);
        if ((f.mtime || 0) <= (o.file.mtime || 0)) continue;
        recs.splice(recs.indexOf(o), 1);
      }
      const r = { key, b: k.b, ch: k.ch, part: k.part, file: f, pieces: null, splits: [] };
      byKey.set(key, r); recs.push(r);
    }
    for (const a of imports.values()) errors.push("Restore " + a.name + " at " + a.path + " or restore the previous book version.");
    for (const rec of recs) if (edits[rec.b.n]) rec.b.chapters = Math.max(rec.b.chapters,rec.ch);
    const sortKey = (r) => r.b.n * 1e6 + r.ch * 1e3 + (r.part ? +r.part.split("-")[0] : 0);
    recs.sort((x, y) => sortKey(x) - sortKey(y));
    // which recordings the plan cuts, and where (by verse)
    const cutAt = new Map();   // key -> [verse where the second part starts, ...]
    const daysRaw = [], planned = new Set();   // planned: every chapter some day reads
    for (const d of plan) {
      const items = [];
      for (const ref of d.readings) {
        const r = readingPartsFixed(ref, nm);
        if (r.error) { errors.push(`Day ${d.day}: ${r.error}`); continue; }
        for (const it of r.items) {
          planned.add(`${it.b.n}|${it.ch}`);
          const whole = byKey.get(keyOf(it.b, it.ch, ""));
          // a whole chapter recorded only in parts (Proverbs 1_1-7, 1_8-33): "Proverbs 1" plays every part
          const inParts = !it.verses && !whole && recs.some((x) => x.b === it.b && x.ch === it.ch && x.part);
          if ((it.verses || inParts) && !whole) {
            // recordings of part of a chapter (Proverbs 1:1-7 is its own file): each goes on the day whose verses it starts in,
            // so a recording split a little differently from the plan is still heard once, on the right day
            const lo = inParts ? 0 : it.verses[0], hi = inParts ? 999 : it.verses[1] ?? 999;
            const subs = recs.filter((x) => x.b === it.b && x.ch === it.ch && x.part).filter((x) => { const s = +x.part.split("-")[0]; return s >= lo && s <= hi; });
            subs.sort((x, y) => +x.part.split("-")[0] - +y.part.split("-")[0]);
            for (const x of subs) items.push({ rec: x });
            if (!subs.length && !recs.some((x) => x.b === it.b && x.ch === it.ch && x.part && +x.part.split("-")[0] < lo && +x.part.split("-")[1] >= lo))
              errors.push(`Day ${d.day}: no recording of ${chapterTitle(it.b, it.ch, `${lo}-${it.verses[1] ?? ""}`)}.`);
            continue;
          }
          if (!whole) { errors.push(`Day ${d.day}: no recording of ${chapterTitle(it.b, it.ch)} (${ref}).`); continue; }
          if (it.ch === 1 && it.b.n && byKey.has(keyOf(it.b, 0, "")) && !items.some((x) => x.rec === byKey.get(keyOf(it.b, 0, "")))) items.push({ rec: byKey.get(keyOf(it.b, 0, "")) });   // a book's prologue comes with its first chapter
          if (it.verses) {
            const at = it.verses[0] > 1 ? it.verses[0] : it.verses[1] != null ? it.verses[1] + 1 : null;
            if (at) { const l = cutAt.get(whole.key) || []; if (!l.includes(at)) l.push(at); cutAt.set(whole.key, l); }
            items.push({ rec: whole, from: it.verses[0] });
          } else items.push({ rec: whole });
        }
      }
      daysRaw.push({ d, items });
    }
    // the pieces each recording becomes
    for (const r of recs) {
      const at = (cutAt.get(r.key) || []).sort((x, y) => x - y), base = `${code}-${pad(r.b.n, 2)}-${pad(r.ch, 3)}${r.part ? "-" + r.part.replace("-", "_") : ""}`;
      if (!at.length) { r.pieces = [{ id: base, title: edits[r.b.n]?.titles?.[r.key] || (cart.readings?.chapters && r.b === books[0] && cart.readings.chapters[r.ch-1]?.title) || chapterTitle(r.b, r.ch, r.part), from: 1 }]; continue; }
      const sp = splits[norm(chapterTitle(r.b, r.ch))] || splits[norm(r.file.name.replace(/\.[^.]+$/, ""))];
      if (!sp || !sp.verses) { errors.push(`The plan reads ${chapterTitle(r.b, r.ch)} over two days, but Source/splits.tsv doesn't say how many verses it has.`); r.pieces = [{ id: base, title: chapterTitle(r.b, r.ch), from: 1 }]; continue; }
      const edges = [1, ...at, sp.verses + 1];
      r.pieces = edges.slice(0, -1).map((v, k) => ({ id: `${base}${"abcdefgh"[k]}`, title: `${bookTitle(r.b)} ${r.ch}:${v}-${edges[k + 1] - 1}`, from: v }));
      r.splits = at.map((v, k) => ({ at: (v - 1) / sp.verses, near: 0.04, verse: v, manualS: k === 0 ? sp.at : null }));
    }
    const pieceOf = (it) => { const ps = it.rec.pieces; if (it.from == null) return ps; return [ps.filter((p) => p.from <= it.from).pop()]; };
    const days = daysRaw.map(({ d, items }) => {
      const ids = [];
      for (const it of items) for (const p of pieceOf(it)) if (!ids.includes(p.id)) ids.push(p.id);
      return { day: d.day, part: d.part, readings: d.readings, question: d.question, tracks: ids };
    });
    // checks: every day once and in order, every recording heard somewhere
    plan.forEach((d, k) => { if (d.day !== k + 1) errors.push(`Source/plan.tsv: line ${k + 1} is day ${d.day}; the days must run 1, 2, 3 in order.`); });
    const heard = new Set(days.flatMap((d) => d.tracks)), tracks = recs.flatMap((r) => r.pieces.map((p) => ({ ...p, b: r.b, rec: r })));
    // the lists, each entry as the tracks that hold its chapters (and, for verses, the pieces those verses are in)
    const span = (t) => { const ps = t.rec.pieces, k = ps.findIndex((p) => p.id === t.id);
      if (ps.length > 1) return [t.from, k + 1 < ps.length ? ps[k + 1].from - 1 : Infinity];
      if (t.rec.part) { const [a, z] = t.rec.part.split("-").map(Number); return [a, z]; } return [1, Infinity]; };
    const place = (refs) => {   // { ids, bad, miss }: the tracks, the readings it can't read, the chapters not recorded
      const ids = [], bad = [], miss = [];
      for (const ref of refs) {
        const rp = readingPartsFixed(ref, nm);
        if (rp.error) { bad.push(rp.error); continue; }
        for (const it of rp.items) {
          const lo = it.verses ? it.verses[0] : 1, hi = it.verses && it.verses[1] != null ? it.verses[1] : Infinity;
          const got = tracks.filter((t) => t.b === it.b && t.rec.ch === it.ch).filter((t) => { const [a, z] = span(t); return a <= hi && z >= lo; });
          if (!got.length) miss.push(chapterTitle(it.b, it.ch));
          for (const t of got) if (!ids.includes(t.id)) ids.push(t.id);
        }
      }
      return { ids, bad, miss };
    };
    const lists = [], slugs = new Set();
    for (const st of parseLists(text.lists)) {
      const { ids, bad, miss } = place(st.readings);
      if (bad.length) { notes.push(`Source/lists.tsv, “${st.title}”: ${bad.join(" ")} Left out.`); continue; }
      let slug = st.title.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "entry", n = 2;
      while (slugs.has(slug)) slug = slug.replace(/-\d+$/, "") + "-" + n++;
      slugs.add(slug);
      lists.push({ id: `${code}-S-${slug}`, section: st.section, title: st.title, readings: st.readings, tracks: ids, missing: miss });
    }
    const notInPlan = tracks.filter((t) => !heard.has(t.id));
    if (notInPlan.length) notes.push(`Not in the plan, so only on the Books shelf: ${notInPlan.map((t) => t.title).join(", ")}.`);
    const counts = new Map(); for (const d of days) for (const t of d.tracks) counts.set(t, (counts.get(t) || 0) + 1);
    const twice = [...counts].filter(([, c]) => c > 1).map(([t]) => tracks.find((x) => x.id === t).title);
    if (twice.length) notes.push(`On more than one day: ${twice.join(", ")}.`);
    for (const b of books) {
      const have = new Set(recs.filter((r) => r.b === b && !r.part).map((r) => r.ch));
      const missing = [];
      if (!recs.some((r) => r.b === b && r.part)) for (let c = 1; c <= b.chapters; c++) if (!have.has(c)) missing.push(c);
      if (missing.length === b.chapters) errors.push(`No recordings of ${b.name}.`);
      else if (missing.length) {
        const unread = missing.filter((c) => !planned.has(`${b.n}|${c}`));
        notes.push(`${b.name} has no recording of chapter ${missing.join(", ")}${unread.length === missing.length ? `, and the plan doesn't read ${missing.length > 1 ? "them" : "it"}, so no day is missing anything` : ""}.`);
      }
    }
    if (unused.length) notes.push(`Not a chapter I can place, so left out: ${unused.join(", ")}.`);
    return { books, plan, days, recordings: recs, tracks, lists, errors, notes, place };
  }

  // The studio includes all source tracks. Packing passes the set of finished tracks.
  function bookSections(cart, r, have) {
    const bsecs = [];
    const catalog = cart.readings?.catalog || {};
    const rank = (order,key) => { const i = order?.indexOf(key) ?? -1; return i < 0 ? Infinity : i; };
    const ordered = r.books.slice().sort((a,b) => rank(catalog.order,a.n)-rank(catalog.order,b.n));
    for (const b of ordered) {
      const edit = catalog.books?.[b.n] || {};
      if (have && edit.hidden) continue;
      const ids = r.tracks.filter(t => t.b === b && (!have || have.has(t.id)))
        .sort((a,b) => rank(edit.order,a.rec.key)-rank(edit.order,b.rec.key)).map(t => t.id);
      if (!ids.length) continue;
      let s = bsecs.find((x) => x.title === b.section); if (!s) bsecs.push((s = { title: b.section, door: "books", items: [] }));
      const recorded = r.recordings.filter((x) => x.b === b && !x.part && x.ch > 0).map((x) => x.ch), skip = [];
      for (let c = 1; c <= b.chapters; c++) if (!recorded.includes(c) && !r.recordings.some((x) => x.b === b && x.part)) skip.push(c);
      s.items.push({ id: `${cart.code}-B${pad(b.n, 2)}`, title: edit.title || (cart.readings?.chapters && b === r.books[0] ? cart.title : b.name), tracks: ids, note: skip.length ? `Chapter ${skip.join(", ")} ${skip.length > 1 ? "aren't" : "isn't"} recorded.` : undefined });
    }
    return bsecs;
  }

  /* The cartridge Verger plays. done: {trackId: {seconds}} for every finished track (others are left out).
     The plan's days become steps, one a day, each playing its readings in order; the books become a shelf. */
  function manifest(cart, r, done = {}) {
    const R = cart.readings || {}, parts = [], partOf = new Map();   // a period is a run of days with one name
    for (const d of r.days) { if (!parts.length || parts[parts.length - 1] !== d.part || !d.part) parts.push(d.part); partOf.set(d, parts.length - 1); }
    const gid = (k) => "p" + pad(k + 1, 2);
    // a chapter recorded in more than one track carries its name as "unit" on each, so the shelf counts it once
    const chKey = (t) => `${t.b.n}|${t.rec.ch}`, perCh = new Map(); for (const t of r.tracks) perCh.set(chKey(t), (perCh.get(chKey(t)) || 0) + 1);
    const track = (t) => ({ id: t.id, src: `audio/${t.id}.mp3`, title: t.title, seconds: done[t.id] ? done[t.id].seconds : undefined,
      unit: perCh.get(chKey(t)) > 1 ? chapterTitle(t.b, t.rec.ch) : undefined });
    const tracks = r.tracks.filter((t) => done[t.id]).map(track);
    const have = new Set(tracks.map((t) => t.id));
    // The guided steps after a day come from the cartridge (readings.moves); this neutral set is only the fallback.
    const moves = R.moves || [["Recall", "Which word or line stays with you? Say it again, slowly."], ["Ponder", "Turn the question over. No need to answer quickly."], ["Rest", "Sit quietly for a moment."]];
    const steps = r.days.map((d) => {
      const ids = d.tracks.filter((t) => have.has(t)), secs = ids.reduce((s, t) => s + (done[t].seconds || 0), 0);
      return {
        id: `${cart.code}-D${pad(d.day, 3)}`, label: `${cart.words.step} ${d.day}`, short: String(d.day), title: R.chapters ? d.tracks.map(id => r.tracks.find(t => t.id === id)?.title).join(" · ") : d.readings.join(" · "), group: gid(partOf.get(d)),
        tracks: ids, minutes: secs ? Math.max(1, Math.round(secs / 60)) : undefined, carry: d.question || undefined,
        panels: d.question ? [{ id: "after", title: cart.afterPanel || "Afterwards", after: true, guided: { moves, dimLast: true, end: cart.readingPanel?.end || "Done" }, blocks: [{ t: "questions", items: [d.question] }] }] : undefined,
      };
    });
    const lsecs = [], bsecs = bookSections(cart, r, have);
    for (const st of r.lists || []) {
      const ids = st.tracks.filter((t) => have.has(t));
      if (!ids.length) continue;
      let s = lsecs.find((x) => x.title === st.section); if (!s) lsecs.push((s = { title: st.section, door: "lists", items: [] }));
      const gone = [...st.missing, ...st.tracks.filter((t) => !have.has(t)).map((t) => r.tracks.find((x) => x.id === t).title)];
      s.items.push({ id: st.id, title: st.title, tracks: ids, note: st.readings.join("; ") + (gone.length ? `. Not recorded yet: ${gone.join(", ")}.` : "") });
    }
    // with lists, the shelf stands behind two doors (cartridge.json readings.doors; see doorsOf); without, one plain list
    const ds = doorsOf(cart), both = lsecs.length && bsecs.length && ds.length === 2;
    const sections = both && ds[0].id === "books" ? [...bsecs, ...lsecs] : [...lsecs, ...bsecs], doors = both ? ds : undefined;
    if (!doors) for (const x of sections) delete x.door;
    return JSON.parse(JSON.stringify({
      verger: 1, id: cart.id, title: cart.title, pace: cart.pace || "daily", words: cart.words,
      groups: parts.map((p, k) => ({ id: gid(k), title: p || `${cart.words.group || "Part"} ${k + 1}` })), tracks, steps,
      collection: { word: R.shelfWord || "Books", title: R.shelfTitle || "Every book", unit: R.unit || "chapter", units: R.units || "chapters", doors, sections },
      end: cart.end, shelf: cart.shelf || undefined, seek: ["anywhere", "shelf", "nowhere"].includes(cart.seek) ? cart.seek : undefined,
    }));
  }

  /* The doors a reading cartridge's shelf stands behind, from cartridge.json "readings": { "doors": [...] }, in the order
     they show: each { "holds": "lists" | "books", "title", "item", "items" } (item and items: how its groups are counted).
     Left out: the lists (Selections), then every book (Every book). "doors": false keeps one plain list. */
  const DOOR = { lists: { title: "Selections", item: "reading", items: "readings" }, books: { title: "Every book", item: "book", items: "books" } };
  function doorsOf(cart) {
    const R = (cart && cart.readings) || {};
    if (R.doors === false) return [];
    const want = Array.isArray(R.doors) && R.doors.length ? R.doors : [{ holds: "lists" }, { holds: "books" }], out = [];
    for (const d of want) {
      if (!d || !DOOR[d.holds] || out.some((x) => x.id === d.holds)) continue;
      const w = (k) => (typeof d[k] === "string" && d[k].trim() ? d[k].trim() : DOOR[d.holds][k]);
      out.push({ id: d.holds, title: w("title"), item: w("item"), items: w("items") });
    }
    return out.length === 2 ? out : [];
  }

  /* ---------- a new reading cartridge, from the recordings' own names ----------
     "Genesis 1.m4a" is chapter 1 of Genesis, "Jude.m4a" a book of one chapter, "Sirach 0_ The Prologue.m4a" a
     prologue, "Proverbs 1_1-7.m4a" part of a chapter. Books come in the order their files sort in (folders too, so
     "01 Genesis/", "02 Exodus/" keep the Bible's order). A file named any other way isn't guessed at: it's listed. */
  const AUDIO = /\.(m4a|mp3|wav|aac|flac|aif|aiff|caf)$/i;
  function booksFromFiles(files) {
    const sorted = files.filter((f) => AUDIO.test(f.name)).slice().sort((a, b) => a.path.localeCompare(b.path, "en", { numeric: true }));
    const books = [], unplaced = [], byName = new Map();
    for (const f of sorted) {
      const stem = f.name.replace(/\.[^.]+$/, "").replace(/\s+/g, " ").trim();
      let name = null, ch = 1, whole = false, verses = null;
      const m = stem.match(/^(.*[^\d\s])\s+(\d+)(?:\s*_\s*(.*))?$/);
      if (m && !/^\d{2,}\b/.test(stem)) {
        name = m[1].trim(); ch = +m[2];
        if (/\d/.test(name.replace(/^\d /, ""))) name = null;   // "Psalm 3 take 2": a book's name has no number in it but its "1 " / "2 "
        if (m[3] && ch > 0) { const v = m[3].trim().match(/^(\d+)\s*-\s*(\d+)$/); if (v) verses = [+v[1], +v[2]]; else name = null; }   // after "_": verses (1-7), or a prologue's name on chapter 0
      } else if (/^(\d )?[^\d]/.test(stem) && !/\d/.test(stem.replace(/^\d /, ""))) { name = stem; whole = true; }   // "Jude", "1 John" style one-file books
      if (!name) { unplaced.push(f.path); continue; }
      const key = norm(name);
      let b = byName.get(key);
      if (!b) {
        const parts = f.path.split("/").slice(0, -1), shelf = parts.length >= 3 ? parts[parts.length - 2].replace(/^\d+[\s._-]+/, "") : "";
        byName.set(key, (b = { n: books.length + 1, name, file: name, plan: [name], section: shelf || "In order", chapters: 0, have: new Set(), whole: false, parts: {} }));
        books.push(b);
      } else if (whole !== b.whole && (whole || b.whole)) { unplaced.push(f.path); continue; }   // "Jude" beside "Jude 1": which is it?
      b.whole = whole; b.have.add(ch); b.chapters = Math.max(b.chapters, ch, 1);
      if (verses) { if (b.parts[ch] !== null) (b.parts[ch] = b.parts[ch] || []).push(verses); } else if (ch > 0) b.parts[ch] = null;   // a whole recording of the chapter wins
    }
    return { books, unplaced };
  }
  const BOOKS_HEAD = "# order\tbook\tfile (as the recordings are named)\tplan (names the plan may use, | between)\tsection on the shelf\tchapters\n";
  const booksText = (books) => BOOKS_HEAD + books.map((b) => [b.n, b.name, b.file, b.plan.join("|"), b.section, b.chapters].join("\t")).join("\n") + "\n";
  // A first plan to change in the director's view: so many recorded chapters a day, in book order, each book its own part.
  function starterPlan(books, perDay = 1) {
    const days = []; let cur = null;
    const say = (r) => {
      return r.b.whole ? r.b.name : r.a === r.z ? `${r.b.name} ${r.a}` : `${r.b.name} ${r.a}-${r.z}`;
    };
    const flush = () => { if (cur && cur.runs.length) days.push({ part: cur.part, readings: cur.runs.map(say), question: "" }); cur = null; };
    for (const b of books) {
      const chs = [...b.have].filter((c) => c > 0).sort((x, y) => x - y);
      for (const c of chs) {
        if (!cur) cur = { part: b.name, runs: [], n: 0 };
        const last = cur.runs[cur.runs.length - 1];
        if (last && last.b === b && last.z === c - 1) last.z = c; else cur.runs.push({ b, a: c, z: c });
        if (++cur.n >= perDay) flush();
      }
    }
    flush();
    return days;
  }
  function newCartridge({ title, narrator = "", step = "Day", perDay = 1, files }) {
    const t = String(title || "").replace(/\s+/g, " ").trim();
    if (!t) throw new Error("Give it a name.");
    const { books, unplaced } = booksFromFiles(files || []);
    if (!books.length) throw new Error("None of the recordings is named like a chapter yet: “Emma 1”, “Emma 2”, or a book of one file like “Afterword”.");
    const words = t.split(" ").filter((w) => /[A-Za-z0-9]/.test(w));
    let code = (words.length > 1 ? words.slice(0, 4).map((w) => w.replace(/[^A-Za-z0-9]/g, "")[0] || "").join("") : t.replace(/[^A-Za-z0-9]/g, "").slice(0, 3)).toUpperCase();
    if (code.length < 2) code = (code + "RD").slice(0, 2);
    const id = t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "readings";
    const plural = (w) => (/(s|x|ch|sh)$/i.test(w) ? w + "es" : /[^aeiou]y$/i.test(w) ? w.slice(0, -1) + "ies" : w + "s");
    const cart = { cartridge: 1, id, code, title: t, narrator, language: "en", genre: "Spoken Word", pace: "daily",
      readings: { recordings: "Chapters", books: "Source/books.tsv", plan: "Source/plan.tsv", lists: "Source/lists.tsv", shelfWord: "Books", shelfTitle: "Every book, any time" },
      words: { step, steps: plural(step), group: "Part", groups: "Parts" }, afterPanel: "Afterwards", kbps: 64 };
    const plan = starterPlan(books, Math.max(1, +perDay || 1));
    return { cart, json: JSON.stringify(cart, null, 2) + "\n", books: booksText(books), plan: planText(plan), days: plan.length, bookCount: books.length,
      chapters: books.reduce((a, b) => a + b.have.size, 0), unplaced, summary: books.map((b) => `${b.name} (${b.have.size})`) };
  }

  /* ---------- asking an LLM ----------
     A prompt that says exactly which recordings there are and the one shape to answer in, and the answer read back
     line by line. The director's view checks every line against the recordings before anything is saved. */
  function recordedText(recordings) {
    const by = new Map();
    for (const r of recordings) { if (!by.has(r.b)) by.set(r.b, new Set()); by.get(r.b).add(r.ch); }
    return [...by].sort((a, b) => a[0].n - b[0].n).map(([b, chs]) => {
      const name = b.plan[0] || b.name, c = [...chs].filter((x) => x > 0).sort((x, y) => x - y);
      if (b.chapters <= 1 && c.length <= 1) return name;
      const runs = []; for (const x of c) { const l = runs[runs.length - 1]; if (l && l[1] === x - 1) l[1] = x; else runs.push([x, x]); }
      return `${name} ${runs.map(([a, z]) => (a === z ? a : `${a}-${z}`)).join(", ")}`;
    }).join("\n");
  }
  function askPrompt(kind, o) {
    const step = o.step || "day", steps = o.steps || "days";
    const bk = String(o.recorded || "").split("\n")[0].replace(/\s*[:(\t].*$/, "").replace(/\s+\d.*$/, "").trim() || "Book";
    const head = `I'm making “${o.title}”, a set of readings I've recorded, for a phone player called Verger. It plays them one ${step} at a time, in order, and after each ${step}'s readings it can ask one question to sit with.\n\n` +
      `These are the only recordings there are (book, then chapters):\n${o.recorded}\n\n` +
      `Write readings the way my plan does: a chapter (“${bk} 3”), a run of chapters (“${bk} 1-3”), or verses (“${bk} 2:1-20”). Use only the books and chapters above, spelled as they are there. Put “; ” between two readings.\n\n`;
    const tail = "\n\nAnswer with only those lines, in one code block, a tab between the columns. No headings, no notes.";
    if (kind === "questions") {
      const days = o.plan.filter((d) => d.day >= o.from && d.day <= o.to);
      return head + `Write one question for each ${step} from ${o.from} to ${o.to}, for after its readings. ` +
        (o.want ? `What I want: ${o.want}` : "Make each one short and open, in plain words, something a listener can carry through the day. No yes-or-no questions.") +
        `\n\nThose ${steps} now (number, part, readings, the question there now if any):\n` + days.map((d) => [d.day, d.part, d.readings.join("; "), d.question].filter((x, k) => k < 3 || x).join("\t")).join("\n") +
        `\n\nAnswer with one line per ${step}: its number, a tab, the question.` + tail;
    }
    if (kind === "plan") {
      return head + `Write the whole plan again. ${o.want || "Keep it as it is, but tidy anything that reads oddly."}\n\n` +
        `The plan now (one line per ${step}: number, part, readings, question):\n` + o.plan.map((d) => [d.day, d.part, d.readings.join("; "), d.question].filter((x, k) => k < 3 || x).join("\t")).join("\n") +
        `\n\nAnswer with the whole plan, one line per ${step}: its number (1, 2, 3, none missing), a tab, the name of its part, a tab, its readings, and if it has one, a tab and its question. A part is a run of ${steps} under one name, like “Early World”.` + tail;
    }
    return head + `Make a list for the ${o.shelfWord || "Books"} tab, where any reading plays any time: ${o.want || "a short list of the best-loved passages, each with a plain title."}` +
      (o.lists && o.lists.length ? `\n\nThe lists there now: ${o.lists.join(", ")}. A list with one of these names replaces it.` : "") +
      `\n\nAnswer with one line per entry: the list's name, a tab, the entry's title (like “The Lost Son”), a tab, its readings.` + tail;
  }
  // The answer's lines as cells: the first code block if there is one; tabs, or a table's "|", between the cells.
  function answerRows(text) {
    const t = String(text || ""), fence = t.match(/```[^\n]*\n([\s\S]*?)```/);
    return (fence ? fence[1] : t).split(/\r?\n/).map((l) => l.trim()).filter((l) => l && !l.startsWith("#") && !/^\|?\s*:?-{3,}/.test(l))
      .map((l) => (l.includes("\t") ? l.split("\t") : l.includes("|") ? l.replace(/^\||\|$/g, "").split("|") : l.split(/\s{2,}/)).map((c) => c.trim().replace(/^\*\*(.*)\*\*$/, "$1")));
  }
  function readAnswer(kind, text, o) {
    const rows = answerRows(text), problems = [], dayNo = (c) => { const m = String(c).match(/^(?:day\s*)?(\d+)\.?$/i); return m ? +m[1] : null; };
    const body = rows.filter((r, k) => !(k === 0 && dayNo(r[0]) == null && kind !== "list" && /day|number|#/i.test(r[0])));
    if (kind === "questions") {
      const plan = o.plan.map((d) => Object.assign({}, d, { readings: d.readings.slice() }));
      let fresh = 0, replaced = 0; const seen = new Set();
      for (const r of body) {
        const n = dayNo(r[0]), q = r.slice(1).join(" ").trim();
        if (n == null || !q) { problems.push(`Can't read “${r.join(" ").slice(0, 60)}”: a line is the number, a tab, the question.`); continue; }
        if (!plan[n - 1]) { problems.push(`There's no ${o.step || "day"} ${n}.`); continue; }
        if (seen.has(n)) { problems.push(`${n} has two questions.`); continue; }
        seen.add(n); if (plan[n - 1].question) { if (plan[n - 1].question !== q) replaced++; } else fresh++;
        plan[n - 1].question = q;
      }
      if (!seen.size && !problems.length) problems.push("No lines read. Paste the LLM's whole answer.");
      return { problems, plan, count: seen.size, summary: `${seen.size} ${seen.size === 1 ? "question" : "questions"}: ${fresh} new, ${replaced} replacing the one there.` };
    }
    if (kind === "plan") {
      const plan = [];
      for (const r of body) {
        const n = dayNo(r[0]);
        if (n == null || r.length < 3) { problems.push(`Can't read “${r.join(" ").slice(0, 60)}”: a line is the number, the part, the readings, then the question if any.`); continue; }
        if (n !== plan.length + 1) { problems.push(`Number ${n} comes where ${plan.length + 1} should.`); continue; }
        plan.push({ day: n, part: r[1], readings: r[2].split(";").map((x) => x.trim()).filter(Boolean), question: r.slice(3).join(" ").trim() });
      }
      if (!plan.length && !problems.length) problems.push("No lines read. Paste the LLM's whole answer.");
      for (const d of plan) if (!d.readings.length) problems.push(`${d.day} has no readings.`);
      const parts = periods(plan).length, was = o.plan.length;
      return { problems, plan, count: plan.length, summary: `${plan.length} ${plan.length === 1 ? o.step || "day" : o.steps || "days"} in ${parts} ${parts === 1 ? "part" : "parts"}` + (plan.length === was ? "." : `, ${plan.length < was ? was - plan.length + " fewer" : plan.length - was + " more"} than now.`) };
    }
    const sections = [];
    for (const r of body) {
      if (r.length < 3 || !r[0] || !r[1] || !r[2]) { problems.push(`Can't read “${r.join(" ").slice(0, 60)}”: a line is the list's name, the title, the readings.`); continue; }
      let sct = sections.find((x) => x.title === r[0]); if (!sct) sections.push((sct = { title: r[0], items: [] }));
      sct.items.push({ title: r[1], readings: r.slice(2).join(";").split(";").map((x) => x.trim()).filter(Boolean) });
    }
    if (!sections.length && !problems.length) problems.push("No lines read. Paste the LLM's whole answer.");
    const n = sections.reduce((a, x) => a + x.items.length, 0), names = sections.map((x) => (o.lists || []).includes(x.title) ? `${x.title} (replacing the one there)` : x.title);
    return { problems, sections, count: n, summary: `${n} ${n === 1 ? "entry" : "entries"} in ${names.join(", ")}.` };
  }

  // The plain copy's day lists: one .m3u per day, pointing at the book folders beside it, for any player.
  function playlists(r, pathOf) {
    return r.days.map((d) => ({ name: `Day ${pad(d.day, 3)} - ${d.readings.join(", ").replace(/[\\/:*?"<>|]/g, "-")}.m3u`, text: "#EXTM3U\n" + d.tracks.map((t) => pathOf(t)).filter(Boolean).map((p) => "../" + p).join("\n") + "\n" }));
  }

  return { parseBooks, parsePlan, parseSplits, parseLists, listsText, groupLists, LISTS_HEAD, planText, planHead, periods, PLAN_HEAD, booksFromFiles, booksText, starterPlan, newCartridge, recordedText, askPrompt, answerRows, readAnswer, fileKey, readingParts: readingPartsFixed, resolve, manifest, bookSections, doorsOf, DOOR, playlists, namer, chapterTitle, clockToS };
})();
if (typeof module !== "undefined") module.exports = Readings;
