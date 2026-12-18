/* ---------- Sort: where each recording in the Inbox goes, asked of an LLM and checked here ----------
   Sacristan writes a prompt (the join rule, every cartridge's brief, and each recording's words), the maker pastes it
   into any LLM and pastes the whole answer back. The answer comes in one fixed shape:

     CARTRIDGE Game nights                     a new cartridge, or one of yours that has no brief yet
     SHELF Stories                             (new ones only)
     BRIEF The kids and friends | To hear their games again | An open shelf, by campaign

     FILE 2026-12-10 Game night.m4a            one block per recording, its file name as given
     TO Game nights › Bug Hunt                 cartridge › section
     TITLE Session 4: The derelict
     DATE 2026-12-10                           (optional)
     WHY Same players and campaign.

   A recording that holds several things gets PART lines in place of TO and TITLE, from 0:00:00 to the end, no gaps:
     PART 0:00:00 1:18:40 | Game nights › Bug Hunt | Session 4: The derelict
     PART 1:31:05 end | leave out
   MIXED <what's in it> asks for its whole words (a second prompt, for that one recording); KEEP <why> leaves it.
   Every line is checked against the Inbox and the cartridges before anything moves, and each recording's card says
   what's wrong in plain words. Nothing here touches a file: the page does that (sort-studio.js).
   Also here: where to cut (the longest pause near a time) and the words of each piece. Runs in Node too. */
const Sort = (() => {
  const clean = (v) => String(v == null ? "" : v).replace(/\s+/g, " ").trim();
  const key = (v) => clean(v).normalize("NFC").replace(/[“”"'‘’`*_]/g, "").toLowerCase();
  const pad = (n) => String(n).padStart(2, "0");
  function clock(s) { s = Math.max(0, Math.round(s)); return `${Math.floor(s / 3600)}:${pad(Math.floor(s / 60) % 60)}:${pad(s % 60)}`; }
  function length(s) { const m = Math.max(1, Math.round(s / 60)); return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${pad(m % 60)} min`; }
  // "1:18:40", "18:40", "0:05", "75s"; "end" is Infinity. null if it isn't a time.
  function time(v) {
    const t = clean(v).toLowerCase();
    if (/^(end|the end)$/.test(t)) return Infinity;
    let m = /^(\d+):(\d{1,2}):(\d{1,2}(?:\.\d+)?)$/.exec(t); if (m) return +m[1] * 3600 + +m[2] * 60 + +m[3];
    m = /^(\d+):(\d{1,2}(?:\.\d+)?)$/.exec(t); if (m) return +m[1] * 60 + +m[2];
    m = /^(\d+(?:\.\d+)?)\s*s?$/.exec(t); if (m) return +m[1];
    return null;
  }
  const SHELVES = ["Family", "Stories", "Training", "Faith"];
  const DATE = /^\d{4}(-(0[1-9]|1[0-2])(-(0[1-9]|[12]\d|3[01]))?)?$/;

  /* ---------- the words an LLM gets ---------- */
  // A long recording's words would fill the prompt: all of them up to `budget` words, or else its opening and then a
  // few lines every ten minutes, so the LLM still sees it change subject. Split gets every word (wordsAll).
  function wordsFor(lines, budget = 1500) {
    const ls = (lines || []).filter((l) => clean(l.text));
    const count = (a) => a.reduce((n, l) => n + l.text.split(/\s+/).length, 0);
    const line = (l) => (l.t == null ? l.text : `[${clock(l.t)}] ${l.text}`);
    if (count(ls) <= budget || ls.every((l) => l.t == null)) return { text: ls.map(line).join("\n"), all: true };
    const out = []; let n = 0, k = 0;
    for (; k < ls.length && n < budget * 0.4; k++) { out.push(ls[k]); n += ls[k].text.split(/\s+/).length; }
    const opened = out.length ? out[out.length - 1].t || 0 : 0;
    for (let mark = Math.ceil((opened + 1) / 600) * 600; ; mark += 600) {
      const at = ls.findIndex((l) => l.t != null && l.t >= mark);
      if (at < 0) break;
      out.push(null, ...ls.slice(at, at + 3));
    }
    return { text: out.map((l) => (l ? line(l) : "  …")).join("\n"), all: false };
  }

  /* ---------- the prompt ---------- */
  // recs: [{ name (as listed), date, seconds, lines }]; carts: [{ title, made: "recordings" | "other", shelf, brief,
  // way, sections: [{ title, latest: [titles] }] }]
  function rule() {
    return "The rule for joining a cartridge\n" +
      "A recording joins one of my cartridges only if all three are true:\n" +
      "1. Same listeners, same reason: who it's for, and why they'd open it, match the cartridge's brief.\n" +
      "2. Same way through: it fits how the cartridge is gone through (one a day in order, at their own pace in order, or an open shelf in any order).\n" +
      "3. Same name: the cartridge's title would still say what it holds.\n" +
      "If any is no, it goes in a new cartridge. When unsure, a new one: two cartridges side by side are easy, and splitting one later costs the listeners their place.\n";
  }
  function cartLines(carts) {
    const mine = carts.filter((c) => c.made === "recordings"), other = carts.filter((c) => c.made !== "recordings");
    let s = "The cartridges I have\n";
    if (!mine.length) s += "None that take recordings yet, so each recording starts a new one (or joins one you start for another recording here).\n";
    for (const c of mine) {
      const b = c.brief || {}, has = clean(b.for) || clean(b.why) || clean(b.way);
      s += `CARTRIDGE ${c.title}\n  Shelf: ${c.shelf || "none"}. Way through: ${c.way || "an open shelf, any order"}.\n`;
      s += has ? `  Brief: ${clean(b.for) || "?"} | ${clean(b.why) || "?"} | ${clean(b.way) || "?"}\n` : "  Brief: none yet. Write one for it (see How to answer) from what it holds.\n";
      const secs = (c.sections || []).slice(0, 12);
      if (secs.length) s += `  Sections: ${secs.map((x) => `${x.title}${(x.latest || []).length ? ` (latest: ${x.latest.slice(0, 3).join("; ")})` : ""}`).join(", ")}\n`;
    }
    if (other.length) s += `Made another way, and not open to new recordings: ${other.map((c) => c.title).join(", ")}.\n`;
    return s;
  }
  const HOW_CART = "For each cartridge you file into that is new, or one of mine above with no brief yet, one block:\n" +
    "CARTRIDGE <its title>\nSHELF <a shelf one of the cartridges above sits on, or Family, Stories, Training or Faith> (new ones only)\nBRIEF <who it's for> | <why they'd open it> | <the way through>\n";
  const HOW_NAMES = "Sections: on a shelf by year, the year it was recorded; otherwise a short heading, like a campaign or an occasion. " +
    "Titles: plain and short, the way you'd say it, with no date in them (the date is kept apart). " +
    "Name new cartridges for what they hold, like Home life or Game nights.\n";
  function prompt({ recs, carts }) {
    let s = "I'm filing new recordings into cartridges for a phone player called Verger. A cartridge is one thing a listener opens: " +
      "a course, a book read aloud, or a shelf of family recordings. Please say where each recording below goes, and give each a title.\n\n";
    s += rule() + "A recording that holds several different things (a game, then a story at dinner, then a talk) is split by time, each part placed on its own; " +
      "a stretch that's worth nobody's time can be left out.\n\n";
    s += cartLines(carts) + "\nThe recordings\n";
    for (const r of recs) {
      s += `\nRECORDING ${r.name}\n  Recorded ${r.date || "on an unknown day"}${r.seconds ? `, ${length(r.seconds)} long` : ""}.\n`;
      const w = wordsFor(r.lines);
      if (!w.text) s += "  No words written down: place it by its name alone, or say KEEP.\n";
      else s += `  Its words${w.all ? "" : ", in part: the opening, then a few lines every ten minutes"} (times from its start; names may be spelled wrong):\n` + w.text.split("\n").map((l) => "  " + l).join("\n") + "\n";
    }
    s += "\nHow to answer\nAnswer with only these blocks, in plain text, nothing else. Keep each file name exactly as given.\n\n" + HOW_CART +
      "\nFor each recording, one block:\nFILE <its file name>\nTO <cartridge title> › <section>\nTITLE <what it is>\n" +
      "DATE <yyyy-mm-dd> (only if its words show a better date than the one above)\nWHY <one short line: how it meets the rule, or which part fails>\n\n" +
      "A recording that holds several things gets PART lines in place of TO and TITLE, covering it from 0:00:00 to the end with no gaps or overlaps:\n" +
      "PART 0:00:00 1:18:40 | Game nights › Bug Hunt | Session 4: The derelict\nPART 1:18:40 1:31:05 | Home life › 2026 | Stories at dinner\nPART 1:31:05 end | leave out\n" +
      "Cut only where the words show the subject changes. If it holds several things but the words here are too few to place the cuts, write MIXED <what's in it> in place of TO and TITLE, and I'll send all its words.\n" +
      "If you can't tell where one goes, write KEEP <why> in place of TO and TITLE, and it stays where it is.\n\n" + HOW_NAMES;
    return s;
  }
  // The second prompt, for one mixed recording: all its words, answered with PART lines.
  function splitPrompt({ rec, carts, what }) {
    let s = `I'm filing a long recording into cartridges for a phone player called Verger. It holds several things${what ? ` (${clean(what)})` : ""}, ` +
      "so it's to be split by time, each part placed on its own; a stretch worth nobody's time can be left out.\n\n";
    s += rule() + "\n" + cartLines(carts) + `\nThe recording\nRECORDING ${rec.name}\n  Recorded ${rec.date || "on an unknown day"}${rec.seconds ? `, ${length(rec.seconds)} long` : ""}.\n`;
    const ls = (rec.lines || []).filter((l) => clean(l.text));
    s += "  All its words (times from its start; names may be spelled wrong):\n" + ls.map((l) => "  " + (l.t == null ? l.text : `[${clock(l.t)}] ${l.text}`)).join("\n") + "\n";
    s += "\nHow to answer\nAnswer with only these blocks, in plain text, nothing else.\n\n" + HOW_CART +
      `\nThen one block for the recording:\nFILE ${rec.name}\nPART <from> <to> | <cartridge title> › <section> | <title>\n(one PART line for each part, or PART <from> <to> | leave out)\n` +
      "DATE <yyyy-mm-dd> (only if its words show a better date)\nWHY <one short line>\n\n" +
      "The parts run from 0:00:00 to end with no gaps or overlaps. Cut only where the subject changes; each cut is moved to the nearest pause.\n\n" + HOW_NAMES;
    return s;
  }

  /* ---------- reading an answer back ---------- */
  const STRIP = (l) => l.replace(/^\s*(?:[-*•]\s+|\d+[.)]\s+)?/, "").replace(/^\*\*(.+?)\*\*/, "$1").replace(/^`+|`+$/g, "").trim();
  function blocks(text) {
    const out = []; let cur = null;
    for (const raw of String(text || "").replace(/\r\n?/g, "\n").split("\n")) {
      const l = STRIP(raw); if (!l || /^```/.test(l)) continue;
      const m = /^([A-Z]+)\b[:\s]*(.*)$/.exec(l);
      if (!m) { if (cur) cur.extra.push(l); continue; }
      const [, word, rest] = m;
      if (word === "CARTRIDGE" || word === "FILE") { cur = { kind: word, name: clean(rest).replace(/^["“'`]+|["”'`]+$/g, ""), lines: [], extra: [] }; out.push(cur); }
      else if (cur) cur.lines.push([word, clean(rest)]);
    }
    return out;
  }
  const place = (s) => { const m = /^(.+?)\s*(?:›|>|»|\/)\s*(.+)$/.exec(clean(s)); return m ? { cart: clean(m[1]), section: clean(m[2]) } : { cart: clean(s), section: "" }; };
  const yearOf = (d) => (DATE.test(d || "") ? d.slice(0, 4) : "");

  // recs: [{ id, name, path, date, seconds }]; carts as for prompt. Returns { cards, carts: { new: [], briefs: [] }, notes }.
  // Each card: { rec, kind: "whole" | "split" | "mixed" | "keep" | "bad" | "none", to, title, date, why, what, parts, problems }.
  function check(text, { recs, carts }) {
    const B = blocks(text), notes = [];
    const mine = new Map(carts.filter((c) => c.made === "recordings").map((c) => [key(c.title), c]));
    const other = new Map(carts.filter((c) => c.made !== "recordings").map((c) => [key(c.title), c]));
    const made = new Map(), briefs = [];
    for (const b of B.filter((x) => x.kind === "CARTRIDGE")) {
      const get = (w) => (b.lines.find(([x]) => x === w) || [])[1];
      const br = get("BRIEF"), parts = br ? br.split("|").map(clean) : [], brief = { for: parts[0] || "", why: parts[1] || "", way: parts.slice(2).join(" | ") || "" };
      const k = key(b.name);
      if (!k) continue;
      if (other.has(k)) { notes.push(`${other.get(k).title} is made another way, so it takes no new recordings.`); continue; }
      if (mine.has(k)) {
        const c = mine.get(k), had = c.brief && (clean(c.brief.for) || clean(c.brief.why) || clean(c.brief.way));
        if (!had && br) briefs.push({ title: c.title, brief });
        continue;
      }
      const shelf = clean(get("SHELF")), known = [...SHELVES, ...carts.map((c) => clean(c.shelf)).filter(Boolean)];
      const sh = /^none$/i.test(shelf) ? "" : known.find((x) => x.toLowerCase().replace(/\s/g, "") === shelf.toLowerCase().replace(/\s/g, "")) || shelf;
      made.set(k, { title: clean(b.name), shelf: shelf ? sh : "Family", brief, guessedShelf: !shelf });
    }
    // where a place points: one of mine, a new one in this answer, or nowhere it can go
    const where = (p, date) => {
      const k = key(p.cart);
      if (!k) return { problem: "It doesn't say which cartridge." };
      if (other.has(k)) return { problem: `${other.get(k).title} is made another way and doesn't take new recordings.` };
      const sec = p.section || yearOf(date) || "Undated";
      if (mine.has(k)) return { cart: mine.get(k).title, section: sec, isNew: false };
      if (made.has(k)) return { cart: made.get(k).title, section: sec, isNew: true };
      return { problem: `“${p.cart}” isn't one of your cartridges, and the answer doesn't describe it as a new one (a CARTRIDGE block with its brief).` };
    };
    const byName = new Map(); for (const r of recs) { byName.set(key(r.path), r); if (!byName.has(key(r.name))) byName.set(key(r.name), r); }
    const cards = new Map(), stray = [];
    for (const b of B.filter((x) => x.kind === "FILE")) {
      const r = byName.get(key(b.name)) || byName.get(key(b.name.split("/").pop()));
      if (!r) { stray.push(b.name); continue; }
      if (cards.has(r.id)) { cards.get(r.id).problems.push("The answer names it twice; the first is used."); continue; }
      const get = (w) => (b.lines.find(([x]) => x === w) || [])[1];
      const card = { rec: r, kind: "bad", why: get("WHY") || "", problems: [], date: r.date || "" };
      cards.set(r.id, card);
      const d = clean(get("DATE"));
      if (d) { if (DATE.test(d)) card.date = d; else card.problems.push(`Its date “${d}” isn't written like 2026-12-10, so the date from its file is kept.`); }
      const P = b.lines.filter(([x]) => x === "PART");
      if (get("KEEP") != null) { card.kind = "keep"; card.why = get("KEEP") || card.why; continue; }
      if (get("MIXED") != null && !P.length) { card.kind = "mixed"; card.what = get("MIXED"); continue; }
      if (P.length) {
        const parts = [], bad = [];
        for (const [, v] of P) {
          const [span, pl, ...rest] = v.split("|").map(clean), m = /^(\S+)\s*(?:to|–|—|-)?\s*(\S+)$/.exec(span || "");
          const from = m ? time(m[1]) : null, to = m ? time(m[2]) : null;
          if (from == null || to == null) { bad.push(`“PART ${v}”: its times can't be read. Write them like 0:00:00 1:18:40, or end.`); continue; }
          const leave = /^leave(\s+it)?\s+out$/i.test(pl || "");
          const part = { from, to, leave, title: clean(rest.join(" | ")) };
          if (!leave) { const w = where(place(pl || ""), card.date); if (w.problem) bad.push(`${clock(from)}: ${w.problem}`); else Object.assign(part, w); if (!part.title) bad.push(`${clock(from)}: the part needs a title.`); }
          parts.push(part);
        }
        parts.sort((a, b) => a.from - b.from);
        const end = r.seconds || Infinity;
        if (parts.length && parts[0].from > 1) bad.push(`Nothing covers the start, 0:00:00 to ${clock(parts[0].from)}. Leave it out if it isn't wanted.`);
        if (parts.length) parts[0].from = 0;
        for (let i = 0; i < parts.length; i++) {
          const p = parts[i], next = parts[i + 1];
          if (p.to !== Infinity && p.to <= p.from) bad.push(`${clock(p.from)}: a part has to end after it starts.`);
          if (isFinite(end) && p.from >= end - 1) bad.push(`${clock(p.from)} is past the end of the recording (${clock(end)}).`);
          if (next) {
            if (Math.abs(next.from - p.to) <= 1) next.from = p.to;
            else if (next.from > p.to) bad.push(`Nothing covers ${clock(p.to)} to ${clock(next.from)}. Leave it out if it isn't wanted.`);
            else bad.push(`Two parts overlap at ${clock(next.from)}.`);
          } else if (p.to !== Infinity) {
            if (isFinite(end) && Math.abs(end - p.to) <= 2) p.to = Infinity;
            else if (isFinite(end) && p.to > end) p.to = Infinity;
            else bad.push(`Nothing covers ${clock(p.to)} to the end. Leave it out if it isn't wanted.`);
          }
        }
        card.parts = parts;
        if (!bad.length && parts.every((p) => p.leave)) bad.push("Every part is left out. Say KEEP instead, or delete it yourself.");
        if (bad.length) { card.problems.push(...bad); continue; }
        if (parts.length === 1) { const p = parts[0]; Object.assign(card, { kind: "whole", to: { cart: p.cart, section: p.section, isNew: p.isNew }, title: p.title }); delete card.parts; continue; }
        card.kind = "split"; continue;
      }
      const to = get("TO"), title = clean(get("TITLE"));
      if (!to) { card.problems.push("It doesn't say where it goes (a TO line)."); continue; }
      const w = where(place(to), card.date);
      if (w.problem) { card.problems.push(w.problem); continue; }
      if (!title) { card.problems.push("It needs a title (a TITLE line)."); continue; }
      Object.assign(card, { kind: "whole", to: w, title });
    }
    const out = recs.map((r) => cards.get(r.id) || { rec: r, kind: "none", problems: [], why: "" });
    if (stray.length) notes.push(`${stray.length === 1 ? `“${stray[0]}” isn't` : `${stray.length} recordings named in the answer aren't`} in the Inbox now${stray.length === 1 ? "" : ` (${stray.slice(0, 3).map((n) => `“${n}”`).join(", ")}${stray.length > 3 ? ", …" : ""})`}, so ${stray.length === 1 ? "it's" : "they're"} skipped.`);
    // a new cartridge nothing goes into isn't made
    const used = new Set(out.flatMap((c) => (c.kind === "whole" && c.to.isNew ? [key(c.to.cart)] : c.kind === "split" ? c.parts.filter((p) => !p.leave && p.isNew).map((p) => key(p.cart)) : [])));
    const fresh = [...made.entries()].filter(([k]) => used.has(k)).map(([, v]) => v);
    for (const c of fresh) if (!clean(c.brief.for) && !clean(c.brief.why)) notes.push(`The new cartridge ${c.title} has no brief, so later sorting has less to go on. Add one on its page.`);
    return { cards: out, carts: { new: fresh, briefs }, notes };
  }

  /* ---------- where to cut: the longest pause near a time ---------- */
  // mono: Float32Array at sr. Looks `near` seconds either side of t for the longest stretch well below the voice, and
  // returns its middle: { at (seconds), pause (seconds of quiet), found }. Voice and room are judged on the whole recording.
  function levels(mono, sr) {
    const f = Math.max(1, Math.round(sr * 0.01)), n = Math.floor(mono.length / f), d = new Float32Array(n);
    for (let k = 0; k < n; k++) { let s = 0; for (let i = k * f, e = i + f; i < e; i++) s += mono[i] * mono[i]; d[k] = s > 0 ? 10 * Math.log10(s / f) : -120; }
    const step = Math.max(1, Math.floor(n / 20000)), smp = []; for (let k = 0; k < n; k += step) smp.push(d[k]); smp.sort((a, b) => a - b);
    const at = (q) => smp[Math.min(smp.length - 1, Math.floor(q * (smp.length - 1)))] ?? -120;
    return { d, f, gate: Math.max(at(0.1) + 10, at(0.95) - 35) };
  }
  function snap(L, sr, t, near = 4) {
    const { d, f, gate } = L, c = Math.round((t * sr) / f), lo = Math.max(0, c - Math.round((near * sr) / f)), hi = Math.min(d.length - 1, c + Math.round((near * sr) / f));
    let best = null, run = 0;
    for (let k = lo; k <= hi; k++) {
      run = d[k] <= gate ? run + 1 : 0;
      if (run && (!best || run > best.len || (run === best.len && Math.abs(k - run / 2 - c) < Math.abs(best.end - best.len / 2 - c)))) best = { end: k, len: run };
    }
    if (!best || best.len < 15) return { at: t, pause: best ? (best.len * f) / sr : 0, found: false };
    return { at: ((best.end - Math.floor(best.len / 2)) * f) / sr, pause: (best.len * f) / sr, found: true };
  }

  /* ---------- the pieces: each stretch exact, and laid end to end, the original ---------- */
  const toInt = (x) => { const q = new Int32Array(x.length); for (let i = 0; i < q.length; i++) q[i] = Math.round(Math.max(-1, Math.min(1, x[i])) * 8388607); return q; };
  // chans: one Float32Array per channel; cuts: sample offsets, inside (0, length). bounds: [0, ...cuts, length].
  const bounds = (chans, cuts) => { const len = chans[0].length; return [0, ...cuts.filter((x) => x > 0 && x < len).sort((a, b) => a - b), len]; };
  // One piece, samples a to b of every channel, as Int32Arrays (24-bit). One at a time keeps a long recording in memory once.
  const piece = (chans, a, b) => chans.map((c) => toInt(c.subarray(a, b)));
  function pieces(chans, cuts) { const at = bounds(chans, cuts), out = []; for (let k = 0; k + 1 < at.length; k++) out.push(piece(chans, at[k], at[k + 1])); return out; }
  // Does one piece, as read back, match samples a to b of the original? back: [Float32Array per channel], values as a
  // decoder gives them (the 24-bit integer over 2^23). k: its number, for the message. Returns "" or what's wrong.
  function sameAt(chans, a, b, back, k) {
    const n = b - a;
    if (back.length !== chans.length) return `Piece ${k} read back with ${back.length} channels, not ${chans.length}.`;
    for (let c = 0; c < chans.length; c++) {
      const x = back[c], o = chans[c];
      if (x.length !== n) return `Piece ${k} read back ${x.length} samples long, not ${n}.`;
      for (let i = 0; i < n; i++) { const want = Math.round(Math.max(-1, Math.min(1, o[a + i])) * 8388607); if (Math.abs(Math.round(x[i] * 8388608) - want) > 1) return `Piece ${k} differs from the original, ${a + i} samples in.`; }
    }
    return "";
  }
  // All the pieces, read back, laid end to end: the original sample for sample? Returns "" or what's wrong.
  function same(chans, cuts, back) {
    const at = bounds(chans, cuts);
    if (back.length !== at.length - 1) return `There should be ${at.length - 1} pieces, but ${back.length} read back.`;
    for (let k = 0; k < back.length; k++) { const w = sameAt(chans, at[k], at[k + 1], back[k], k + 1); if (w) return w; }
    return "";
  }
  // The words of each piece: the lines inside it, timed from its own start. Lines with no time go with the first.
  function wordsOf(lines, from, to, first) {
    return (lines || []).filter((l) => (l.t == null ? first : l.t >= from - 0.05 && l.t < to - 0.05)).map((l) => (l.t == null ? l : { t: Math.max(0, l.t - from), text: l.text }));
  }
  // The sample rate a file was made at, read from its header (WAV, FLAC, MP4/M4A, MP3), or null.
  function rateOf(u8) {
    const s4 = (o) => String.fromCharCode(u8[o], u8[o + 1], u8[o + 2], u8[o + 3]);
    const u32 = (o) => ((u8[o] << 24) >>> 0) + (u8[o + 1] << 16) + (u8[o + 2] << 8) + u8[o + 3];
    if (u8.length < 42) return null;
    if (s4(0) === "RIFF" && s4(8) === "WAVE") { for (let o = 12; o + 16 < u8.length; ) { const sz = u8[o + 4] | (u8[o + 5] << 8) | (u8[o + 6] << 16) | (u8[o + 7] << 24); if (s4(o) === "fmt ") return u8[o + 12] | (u8[o + 13] << 8) | (u8[o + 14] << 16) | (u8[o + 15] << 24); o += 8 + sz + (sz & 1); } return null; }
    if (s4(0) === "fLaC") return (u8[18] << 12) | (u8[19] << 4) | (u8[20] >> 4);
    if (s4(4) === "ftyp" || s4(4) === "moov" || s4(4) === "wide" || s4(4) === "mdat") {
      for (let o = 0; o + 36 < u8.length; o++) if (u8[o] === 0x6d && s4(o) === "mp4a" || u8[o] === 0x61 && s4(o) === "alac") { const r = u32(o + 28) >>> 16; if (r >= 8000 && r <= 192000) return r; }
      return null;
    }
    let o = 0; if (s4(0).slice(0, 3) === "ID3") o = 10 + (((u8[6] & 127) << 21) | ((u8[7] & 127) << 14) | ((u8[8] & 127) << 7) | (u8[9] & 127));
    for (let k = o; k + 4 < Math.min(u8.length, o + 65536); k++) if (u8[k] === 0xff && (u8[k + 1] & 0xe0) === 0xe0) {
      const ver = (u8[k + 1] >> 3) & 3, ri = (u8[k + 2] >> 2) & 3; if (ver === 1 || ri === 3) continue;
      return [[11025, 12000, 8000], null, [22050, 24000, 16000], [44100, 48000, 32000]][ver][ri];
    }
    return null;
  }
  return { clock, length, time, wordsFor, prompt, splitPrompt, blocks, check, levels, snap, bounds, piece, pieces, sameAt, same, wordsOf, rateOf, key, SHELVES };
})();
if (typeof module !== "undefined") module.exports = Sort;
