// Reads a cartridge folder: cartridge.json, its scripts, and its library and Bible text if it names them.
// The same rules as audio/pipeline/course_data.py and pack/build.py, in JavaScript, so Sacristan can open any
// cartridge folder without a build. test/cartridge.test.js checks that both give exactly the same result.
// No browser APIs here except in fromFolder, so it runs in Node too.
const Cartridge = (() => {
  // What a cartridge calls things when it doesn't say. ("Part" is taken: a part is one take in Sacristan.)
  const WORDS = { step: "Step", steps: "Steps", group: "Section", groups: "Sections", library: "Library" };
  const WPM = 130, PART_WORDS = 140;

  const fail = (msg) => { const e = new Error(msg); e.cartridge = true; throw e; };
  const slug = (s) => s.replace(/[^A-Za-z0-9 ]+/g, "").trim().replace(/\s+/g, "-");
  const titleCase = (s) => s.replace(/[A-Za-z]+/g, (w) => w[0].toUpperCase() + w.slice(1).toLowerCase());   // Python's str.title
  const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const pad = (n, w) => String(n).padStart(w, "0");
  const wordCount = (s) => s.split(/\s+/).filter(Boolean).length;
  const lines = (text) => text.replace(/^﻿/, "").replace(/\r\n?/g, "\n").split("\n");   // as Python reads text files

  // SHA-1, for each step's script version (the first 10 hex digits, as course_data.py makes it).
  function sha1(str) {
    const b = new TextEncoder().encode(str), n = b.length, words = new Uint32Array((((n + 8) >> 6) + 1) * 16);
    for (let i = 0; i < n; i++) words[i >> 2] |= b[i] << (24 - (i % 4) * 8);
    words[n >> 2] |= 0x80 << (24 - (n % 4) * 8);
    words[words.length - 1] = n * 8; words[words.length - 2] = Math.floor(n / 0x20000000);
    let h0 = 0x67452301, h1 = 0xefcdab89, h2 = 0x98badcfe, h3 = 0x10325476, h4 = 0xc3d2e1f0;
    const w = new Uint32Array(80), rol = (x, k) => (x << k) | (x >>> (32 - k));
    for (let o = 0; o < words.length; o += 16) {
      for (let t = 0; t < 16; t++) w[t] = words[o + t];
      for (let t = 16; t < 80; t++) w[t] = rol(w[t - 3] ^ w[t - 8] ^ w[t - 14] ^ w[t - 16], 1);
      let a = h0, bb = h1, c = h2, d = h3, e = h4;
      for (let t = 0; t < 80; t++) {
        const f = t < 20 ? (bb & c) | (~bb & d) : t < 40 ? bb ^ c ^ d : t < 60 ? (bb & c) | (bb & d) | (c & d) : bb ^ c ^ d;
        const k = t < 20 ? 0x5a827999 : t < 40 ? 0x6ed9eba1 : t < 60 ? 0x8f1bbcdc : 0xca62c1d6;
        const tmp = (rol(a, 5) + f + e + k + w[t]) >>> 0;
        e = d; d = c; c = rol(bb, 30) >>> 0; bb = a; a = tmp;
      }
      h0 = (h0 + a) >>> 0; h1 = (h1 + bb) >>> 0; h2 = (h2 + c) >>> 0; h3 = (h3 + d) >>> 0; h4 = (h4 + e) >>> 0;
    }
    return [h0, h1, h2, h3, h4].map((x) => x.toString(16).padStart(8, "0")).join("");
  }

  // cartridge.json with defaults filled in. File names stay as written (relative to the cartridge folder).
  function settings(c, name = "cartridge.json") {
    for (const k of ["code", "title"]) if (!c[k]) fail(`${name}: needs a "${k}".`);
    return Object.assign({}, c, {
      id: c.id || c.code.toLowerCase(),
      words: Object.assign({}, WORDS, c.words || {}),
      narrator: c.narrator ?? "", language: c.language ?? "en", genre: c.genre ?? "Spoken Word", pace: c.pace ?? "free",
      prayers: c.prayers ?? [], bellSeconds: c.bellSeconds ?? 6, kbps: c.kbps ?? 64,
    });
  }

  function markLine(text, prayers) {
    const spans = []; let pos = 0;
    for (const m of text.matchAll(/"[^"]+"/g)) {
      if (m.index > pos) spans.push(["t", text.slice(pos, m.index)]);
      spans.push(["q", m[0]]); pos = m.index + m[0].length;
    }
    if (pos < text.length) spans.push(["t", text.slice(pos)]);
    const kind = prayers.length && prayers.some((p) => text.startsWith(p)) ? "prayer" : spans.some((s) => s[0] === "q") ? "quote" : "say";
    return { text, kind, spans };
  }

  function parse(text, cart, name = "scripts.txt") {
    const code = cart.code, W = cart.words, days = []; let cur = null;
    const stepRe = new RegExp(`^${esc(W.step)}\\s+(\\d+)$`, "i");
    for (const line of lines(text)) {
      if (line.startsWith("=== ")) {
        const f = line.slice(4).split("|").map((x) => x.trim());
        if (f.length !== 4) fail(`${name}: a heading needs four fields, label | title | group | minutes: ${line}`);
        const [head, theme, group, target] = f;
        const num = head.match(stepRe), n = num ? parseInt(num[1], 10) : 0;
        const g = group.match(/^\S+ (\d+): (.+)/);
        if (!/^\s*\d+\s*$/.test(target)) fail(`${name}: the minutes in this heading aren't a number: ${line}`);
        cur = { n, id: "", label: head, title: n === 0 ? (cart.intro || titleCase(head)) : `${W.step} ${n}`,
          theme, stage: g ? parseInt(g[1], 10) : null, stageName: g ? g[2].trim() : "",
          target: parseInt(target, 10), aim: "", reflect: [], lectio: "", sources: "", guide: "", carry: "",
          notes: [], items: [], _text: [] };
        days.push(cur); continue;
      }
      if (cur === null || !line.trim()) continue;
      if (line.startsWith("@note ")) { cur.notes.push(line.slice(6).trim()); continue; }   // for the narrator; not in the version
      cur._text.push(line);
      if (line.startsWith("@")) {
        const sp = line.indexOf(" ");
        if (sp < 0) fail(`${name}: "${line}" needs words after it.`);
        const k = line.slice(1, sp), v = line.slice(sp + 1);
        if (k === "reflect") cur.reflect = v.split("|");
        else if (["aim", "lectio", "sources", "guide", "carry"].includes(k)) cur[k] = v;
        // A step to read, not hear: each @text line is a paragraph shown on the step (no recording).
        else if (k === "text") (cur.text = cur.text || []).push(v.trim());
        // A page of its own from Source/pages: @page Breathing.md, or @page Breathing.md | after (opens when the step ends).
        else if (k === "page") { const [file, how] = v.split("|").map((x) => x.trim()); (cur.pages = cur.pages || []).push({ file, after: how === "after" }); }
        continue;
      }
      if (line.startsWith("* bell")) cur.items.push({ t: "bell", s: cart.bellSeconds });
      else if (line.startsWith("~ ")) {
        const ms = line.slice(2).split(":");
        if (ms.length !== 2 || !/^\s*\d+\s*$/.test(ms[0]) || !/^\s*\d+\s*$/.test(ms[1])) fail(`${name}: a silence is written ~ m:ss: ${line}`);
        cur.items.push({ t: "sil", s: parseInt(ms[0], 10) * 60 + parseInt(ms[1], 10) });
      } else {
        if (!cur.items.length || cur.items[cur.items.length - 1].t !== "part") cur.items.push({ t: "part", lines: [] });
        cur.items[cur.items.length - 1].lines.push(markLine(line, cart.prayers));
      }
    }
    // a step with no group (an introduction) files with the group of the step after it
    for (let i = days.length - 1; i >= 0; i--) {
      if (days[i].stage === null) {
        const nxt = days.slice(i + 1).find((d) => d.stage !== null);
        [days[i].stage, days[i].stageName] = nxt ? [nxt.stage, nxt.stageName] : [1, W.group + " 1"];
      }
    }
    const width = Math.max(2, String(Math.max(0, ...days.map((d) => d.n))).length);
    // The letters in ids and folders (D for Day, S for Stage) come from the words the cartridge was made with. Once its
    // words change, cartridge.json keeps the old letters in idLetters, so recordings and phones' places don't move.
    const IL = cart.idLetters || {}, sl = (IL.step || W.step).slice(0, 1).toUpperCase(), gl = (IL.group || W.group).slice(0, 1).toUpperCase();
    for (const d of days) {
      d.id = `${code}-${sl}${pad(d.n, width)}`;
      let k = 0;
      for (const it of d.items) if (it.t === "part") { k++; it.p = k; it.id = `${d.id}-P${pad(k, 2)}`; it.words = it.lines.reduce((a, l) => a + wordCount(l.text), 0); }
      d.parts = k;
      d.folder = `${gl}${d.stage}_${slug(d.stageName)}/${sl}${pad(d.n, width)}`;
      d.name = `${d.id}_${slug(d.theme)}`;
      d.version = sha1(d._text.join("\n")).slice(0, 10);
      delete d._text;
    }
    return days;
  }

  // What Sacristan and the finishing code use: course_data.build in course_data.py.
  function build(cart, scriptsText) {
    const days = parse(scriptsText, cart, cart.scripts || "scripts.txt"), stages = new Map();
    for (const d of days) if (!stages.has(d.stage)) stages.set(d.stage, d.stageName);
    const pub = {}; for (const [k, v] of Object.entries(cart)) if (!k.startsWith("_") && !["scripts", "library", "bible"].includes(k)) pub[k] = v;
    return { course: cart.code, title: cart.title, cartridge: pub,
      stages: [...stages].sort((a, b) => a[0] - b[0]).map(([n, name]) => ({ n, name })), days };
  }

  // Lint before anything is recorded. Errors break the cartridge; warnings are worth a look. (course_data.check)
  function check(data) {
    const err = [], warn = [], ids = data.days.map((d) => d.id), intros = data.days.filter((d) => d.n === 0);
    if (new Set(ids).size !== ids.length && intros.length <= 1)
      err.push("Two steps have the same number: " + [...new Set(ids.filter((i) => ids.indexOf(i) !== ids.lastIndexOf(i)))].sort().join(", "));
    if (intros.length > 1) {
      const step = data.cartridge.words.step;
      err.push(`Only one heading can be the introduction, but these don't read "${step.toUpperCase()} n": ` + intros.map((d) => d.label).join(", ") + `. Headings use the cartridge's word for a step (words.step is "${step}").`);
    }
    if (!data.days.length) err.push("No steps found. Each one starts with a heading line (see cartridges/README.md).");
    for (const d of data.days) {
      const where = `${d.id} (${d.theme})`;
      if (!d.items.length && d.text) continue;   // a step to read: nothing to record, nothing to time
      if (!d.items.length) { err.push(`${where}: no script under the heading.`); continue; }
      if (!d.items.some((it) => it.t === "part")) err.push(`${where}: nothing to say.`);
      for (let i = 0; i + 1 < d.items.length; i++) if (d.items[i].t === "sil" && d.items[i + 1].t === "sil") { err.push(`${where}: two silences in a row; join them.`); break; }
      if (/^What this .+ is for, in a sentence\.$/.test(d.aim)) d.aim = "";   // the starting line of a new step, never changed: nobody should read it on a phone
      const words = d.items.reduce((a, it) => a + (it.t === "part" ? it.words : 0), 0);
      const est = (words / WPM * 60 + d.items.reduce((a, it) => a + (it.t !== "part" ? it.s : 0), 0)) / 60;
      if (d.target && !(0.8 <= est / d.target && est / d.target <= 1.2)) warn.push(`${where}: runs about ${est.toFixed(1)} min at ${WPM} words a minute; the heading says ${d.target}.`);
      for (const p of d.pages || []) if (!p.file) err.push(`${where}: @page needs a file name from Source/pages.`);
      if ((d.pages || []).filter((p) => p.after).length > 1) err.push(`${where}: only one page can open when it ends.`);
      for (const it of d.items) if (it.t === "part" && it.words > PART_WORDS) warn.push(`${where}: part ${it.p} is ${it.words} words. Break it with a short silence (~ 0:03) so it can be read in one take.`);
    }
    return { err, warn };
  }

  function report(data, { err, warn }) {
    const mins = data.days.reduce((a, d) => a + d.target, 0);
    const out = [`${data.title}: ${data.days.length} steps, ${data.days.reduce((a, d) => a + d.parts, 0)} parts to record, about ${Math.floor(mins / 60)} h ${mins % 60} min in all.`];
    if (err.length) out.push("Must fix:", ...err.map((p) => " - " + p));
    if (warn.length) out.push("Worth a look:", ...warn.map((p) => " - " + p));
    if (!err.length) out.push("Ready to record.");
    return out.join("\n");
  }

  /* ---------- the packed cartridge's manifest (pack/build.py) ---------- */
  const BOOK_ALIASES = { Psalm: "Psalms" };
  function bible(text) {   // book, abbreviation, book number, chapter, verse, text
    const verses = new Map(), last = new Map();
    for (const line of lines(text)) {
      if (!line) continue;
      const f = line.split("\t");
      if (f.length !== 6) fail(`Bible text: each line needs six tab-separated fields: ${line.slice(0, 60)}`);
      const [book, , , ch, v, t] = f;
      verses.set(`${book}|${+ch}|${+v}`, t);
      const k = `${book}|${+ch}`; last.set(k, Math.max(last.get(k) || 0, +v));
    }
    return { verses, last };
  }
  function versesOf(drb, b, ranges) {
    const out = [];
    ranges.forEach(([c, a, z], i) => {
      if (i) out.push(null);   // a gap between ranges
      for (let v = a; v <= z; v++) { const t = drb.verses.get(`${b}|${c}|${v}`); if (t === undefined) fail(`missing ${b} ${c}:${v}`); out.push([v, t]); }
    });
    return out;
  }
  // 'Romans 8:14–16, 26–27' -> passages with verse text; notes kept apart.
  function parseLectio(ref, drb) {
    const passages = [], notes = []; let book = null;
    for (let seg of ref.split(";").map((s) => s.trim())) {
      for (const m of seg.matchAll(/\(([^)]*)\)/g)) notes.push(m[1]);
      seg = seg.replace(/\s*\([^)]*\)/g, "").trim();
      const mb = seg.match(/^((?:[123] )?[A-Z][A-Za-z ]*?) (\d.*)$/);
      let rest, inherited = false;
      if (mb) { book = mb[1]; rest = mb[2]; }
      else if (/^\d/.test(seg) && book) { rest = seg; inherited = true; }
      else { if (seg) notes.push(seg); continue; }
      const b = BOOK_ALIASES[book] || book;
      const lastV = (ch) => drb.last.get(`${b}|${ch}`) || fail(`no text for ${b} ${ch}`);
      const span = rest.match(/^(\d+)(?::(\d+))?\s*[–-]\s*(\d+):(\d+)$/) || rest.match(/^(\d+)()\s*[–-]\s*(\d+)()$/);
      if (span) {   // across chapters: "1–3" or "5:1–7:29". Each chapter becomes its own passage.
        const c1 = +span[1], v1 = span[2] ? +span[2] : 1, c2 = +span[3], v2 = span[4];
        for (let ch = c1; ch <= c2; ch++) {
          const a = ch === c1 ? v1 : 1, z = ch === c2 && v2 ? +v2 : lastV(ch), whole = a === 1 && z === lastV(ch);
          passages.push({ ref: whole ? `${book} ${ch}` : `${book} ${ch}:${a}–${z}`, verses: versesOf(drb, b, [[ch, a, z]]) });
        }
        continue;
      }
      let ranges, label;
      if (!rest.includes(":")) { const ch = parseInt(rest, 10); ranges = [[ch, 1, lastV(ch)]]; label = `${book} ${ch}`; }
      else {
        const i = rest.indexOf(":"), ch = parseInt(rest.slice(0, i), 10); ranges = [];
        for (let part of rest.slice(i + 1).split(",")) {
          part = part.trim();
          if (/[–-]/.test(part)) { const [a, z] = part.split(/[–-]/); ranges.push([ch, parseInt(a, 10), parseInt(z, 10)]); }
          else ranges.push([ch, parseInt(part, 10), parseInt(part, 10)]);
        }
        label = inherited ? rest : `${book} ${rest}`;
      }
      passages.push({ ref: label, verses: versesOf(drb, b, ranges) });
    }
    return { passages, notes };
  }
  const cap = (s) => s.slice(0, 1).toUpperCase() + s.slice(1);

  // verger.json for a cartridge, without recordings (Finish adds each step's recording facts).
  // pages: { file name in Source/pages: { title, blocks } }, converted by Verger's pages.js (see load).
  function manifest(cart, data, library, drb, today = new Date().toISOString().slice(0, 10), pages = {}) {
    const W = cart.words, rp = cart.readingPanel || {}, lib = library || [];
    const byTitle = new Map(lib.map((p) => [p.title.toLowerCase(), p])), byId = new Map(lib.map((p) => [p.id, p]));
    const steps = data.days.map((d) => {
      const panels = [];
      if (d.lectio && drb) {
        const { passages, notes } = parseLectio(d.lectio, drb), ref = passages.map((p) => p.ref).join("; ");
        const blocks = notes.map((n) => ({ t: "note", text: cap(n) + "." })), one = passages.length === 1;
        for (const p of passages) blocks.push({ t: "passage", ref: one ? "" : p.ref, verses: p.verses });
        const panel = { id: "lectio", title: rp.title ?? "Reading", hint: ref, heading: ref, blocks };
        if (rp.moves) panel.guided = { moves: rp.moves, dimLast: true, end: rp.end ?? "Done" };
        panels.push(panel);
      }
      const own = (d.pages || []).map((p, i) => { const g = pages[p.file]; if (!g) fail(`${d.id}: @page ${p.file} isn't in Source/pages.`); return { p, g, i }; });
      const afterPage = own.some((x) => x.p.after);
      if (d.reflect.length) {
        const q = { id: "after", title: cart.afterPanel ?? "Afterwards", hint: `${d.reflect.length} ${d.reflect.length === 1 ? "question" : "questions"}`, after: true,
          blocks: [{ t: "questions", items: d.reflect.map((r) => r.trim()) }] };
        if (afterPage) delete q.after;   // the page marked "after" opens when it ends; the questions stay a row
        panels.push(q);
      }
      for (const { p, g, i } of own) {
        const panel = { id: `page-${i + 1}`, title: g.title, blocks: g.blocks };
        if (p.after) panel.after = true;
        panels.push(panel);
      }
      const step = { id: d.id, label: d.title, short: String(d.n), title: d.theme, group: d.n === 0 ? null : String(d.stage),
        aim: d.aim, audio: `audio/${d.id}.mp3`, minutes: d.target, panels, v: d.version };
      if (d.text && !d.parts) {   // a step to read: its words on the step, Done instead of Play
        delete step.audio; step.blocks = d.text.map((t) => ({ t: "p", text: t }));
        if (!d.target) delete step.minutes;
      }
      if (d.carry) step.carry = d.carry;
      if (d.guide) {   // one page, or several: @guide Rosary|Confession
        step.links = [];
        for (const want of d.guide.split("|").map((x) => x.trim()).filter(Boolean)) {
          const g = byId.get(want) || byTitle.get(want.toLowerCase());
          if (!g) fail(`${d.id}: @guide ${want} is not a library page`);
          step.links.push({ text: g.title, to: "library:" + g.id });
        }
      }
      return step;
    });
    const words = {}; for (const k of ["step", "steps", "group", "library"]) if (k in W) words[k] = W[k];
    if (W.libraryTitle) words.libraryTitle = W.libraryTitle;
    const meta = {}; for (const k of ["code", "narrator", "language", "genre"]) if (cart[k]) meta[k] = cart[k];
    const man = { verger: 1, id: cart.id, title: cart.title, version: today, pace: cart.pace, words,
      groups: data.stages.map((s, _, all) => ({ id: String(s.n), title: all.length === 1 && s.name === "First section" ? cart.title : s.name })), steps, meta };
    if (lib.length) man.library = lib;
    if (cart.end) man.end = cart.end;
    if (cart.shelf) man.shelf = cart.shelf;   // the kind of cartridge, for Verger's shelves
    if (["anywhere", "shelf", "nowhere"].includes(cart.seek)) man.seek = cart.seek;   // whether a listener can drag the ring and skip ahead
    return man;
  }

  // Everything from the parts of a cartridge folder: text of cartridge.json, then a reader for the files it names.
  async function load(cartText, readText) {
    let raw;
    try { raw = JSON.parse(cartText.replace(/^﻿/, "")); } catch (e) { fail(`cartridge.json isn't valid JSON: ${e.message}`); }
    const cart = settings(raw);
    if (!cart.scripts) fail('cartridge.json: needs "scripts", the name of the scripts file.');
    const need = async (k) => { try { return await readText(cart[k]); } catch (e) { fail(`cartridge.json names "${cart[k]}" for ${k}, but it isn't in the folder.`); } };
    const data = build(cart, await need("scripts"));
    const result = check(data);
    if (result.err.length) return { data, disc: null, check: result, report: report(data, result) };
    let library = null, drb = null;
    if (cart.library) { const t = await need("library"); try { library = JSON.parse(t.replace(/^﻿/, "")); } catch (e) { fail(`${cart.library} isn't valid JSON: ${e.message}`); } }
    if (cart.bible) drb = bible(await need("bible"));
    // Pages of the cartridge's own (@page), read from Source/pages and turned into Verger blocks by pages.js.
    const pages = {}, files = [...new Set(data.days.flatMap((d) => (d.pages || []).map((p) => p.file)))];
    if (files.length) {
      const P = typeof VergerPages !== "undefined" ? VergerPages : require("../../verger/tools/pages.js");
      for (const f of files) {
        const isText = P.accepts(f) && !/\.(jpe?g|png|webp|gif)$/i.test(f);
        let text = "";
        if (isText) { try { text = await readText(`Source/pages/${f}`); } catch (e) { fail(`@page ${f}: there's no Source/pages/${f} in the folder.`); } }
        try { pages[f] = P.fromFile(`pages/${f}`, text); } catch (e) { fail(`@page ${e.message}`); }
      }
    }
    return { data, disc: manifest(cart, data, library, drb, undefined, pages), check: result, report: report(data, result), pages };
  }

  // In the page: a folder handle (File System Access API).
  async function fromFolder(root) {
    const readText = async (path) => {
      const parts = path.split("/").filter((p) => p && p !== "."), name = parts.pop(); let d = root;
      for (const p of parts) d = await d.getDirectoryHandle(p);
      const f = await (await d.getFileHandle(name)).getFile();
      return new TextDecoder("utf-8").decode(await f.arrayBuffer());
    };
    let cartText;
    try { cartText = await readText("cartridge.json"); } catch (e) { fail(`“${root.name}” has no cartridge.json. Choose the cartridge's own folder, the one with cartridge.json in it.`); }
    return load(cartText, readText);
  }

  return { WORDS, slug, sha1, settings, parse, build, check, report, bible, parseLectio, manifest, load, fromFolder };
})();
if (typeof module !== "undefined") module.exports = Cartridge;
