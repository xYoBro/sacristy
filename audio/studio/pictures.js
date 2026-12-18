// Pictures: one picture for each book (or section, or day) of a cartridge, all by one artist, and one for the
// cartridge itself. Verger shows the one now playing inside the player's ring and on the lock screen, and a book's
// picture at the top of its page (verger/FORMAT.md, Pictures).
// A cartridge keeps its choices in Source/pictures.tsv, one row a picture:
//   for       what it's for: a book's name as the shelf shows it, a group's or a day's title, or "Cartridge"
//   picture   the picture's own name, like "The Creation of Light"
//   file      where it comes from: a Wikimedia Commons file name (File:… or a link to its page), or a picture
//             file in Source/Pictures chosen by hand
//   why       one line on why this picture fits
//   artist, year, licence, source   filled in when the picture is fetched (or by hand)
//   focus     where to centre the square crop, as "x% y%" (left out: the middle, a little above centre)
// The fetched pictures are kept in Source/Pictures as <id>.jpg and <id>-square.jpg; packing adds them as
// pictures/<id>.jpg. Only a picture whose licence says public domain (or CC0) is fetched from Commons.
// No browser APIs here, so it runs in Node too (test/pictures.test.js).
const Pictures = (() => {
  const COLS = ["for", "picture", "file", "why", "artist", "year", "licence", "source", "focus", "zoom", "tone", "original", "alt"];
  const HEAD = "# One picture for each part of the cartridge, all by one artist. The Pictures page in the director's view keeps this file.\n" +
    "# for\tpicture\tfile\twhy\tartist\tyear\tlicence\tsource\tfocus\tzoom\ttone\toriginal\talt\n";
  const norm = (s) => String(s || "").toLowerCase().replace(/[’']/g, "'").replace(/\s+/g, " ").trim();
  const COVER = /^(the )?cartridge$|^cover$/;
  const isCover = (f) => COVER.test(norm(f));
  const slug = (s) => norm(s).normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/&/g, " and ").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 48) || "picture";
  const idOf = (row) => (isCover(row.for) ? "cartridge" : slug(row.for));
  // A Commons file name from whatever was pasted: "File:Name.jpg", "Name.jpg", a link to its page or to the file itself.
  function commonsName(x) {
    let s = String(x || "").trim().replace(/^<|>$/g, "");
    if (!s) return "";
    const m = s.match(/commons\.(?:m\.)?wikimedia\.org\/wiki\/(?:File|Image):([^?#]+)/i) || s.match(/upload\.wikimedia\.org\/.+\/(?:\d+px-)?([^/?#]+\.(?:jpe?g|png|tiff?|gif|webp))$/i);
    if (m) { try { s = decodeURIComponent(m[1]); } catch (e) { s = m[1]; } }
    else if (/^https?:/i.test(s)) return "";
    s = s.replace(/^(?:File|Image)\s*:\s*/i, "").replace(/_/g, " ").replace(/\s+/g, " ").trim();
    return /\.(jpe?g|png|tiff?|gif|webp)$/i.test(s) ? s : "";
  }
  const isOwn = (file) => /^Source\/Pictures\//.test(String(file || "")) || /^own:/i.test(String(file || ""));
  // Licences a fetched picture may carry. Anything else (CC BY, CC BY-SA, "fair use"…) is turned away, because it
  // either isn't free to use or asks for a credit Verger can't promise to show.
  const FREE = /^(public domain|pd(\b|-)|cc0|cc-zero|public domain mark|pdm|no restrictions)/i;
  const freeLicence = (s) => FREE.test(String(s || "").trim());
  const focusOf = (s) => { const m = String(s || "").match(/^\s*(\d{1,3})\s*%?\s+(\d{1,3})\s*%?\s*$/); return m && +m[1] <= 100 && +m[2] <= 100 ? [+m[1], +m[2]] : null; };

  /* ---------- the file ---------- */
  function parse(text) {
    const rows = [], problems = [];
    for (const raw of String(text || "").replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n").split("\n")) {
      if (!raw.trim() || raw.startsWith("#")) continue;
      const c = raw.split("\t").map((x) => x.trim());
      const row = {}; COLS.forEach((k, i) => (row[k] = c[i] || ""));
      if (norm(row.for) === "for" && norm(row.picture) === "picture") continue;   // a header line without its #
      if (!row.for) { problems.push(`A row has no “for”: ${raw.slice(0, 60)}`); continue; }
      rows.push(row);
    }
    const seen = new Map();
    for (const r of rows) { const id = idOf(r); if (seen.has(id)) problems.push(`“${r.for}” has two pictures; only the first is used.`); else seen.set(id, r); }
    return { rows: rows.filter((r, i) => rows.findIndex((x) => idOf(x) === idOf(r)) === i), problems };
  }
  const text = (rows) => HEAD + rows.map((r) => COLS.map((k) => String(r[k] == null ? "" : r[k]).replace(/[\t\n\r]+/g, " ").trim()).join("\t").replace(/\t+$/, "")).join("\n") + (rows.length ? "\n" : "");

  /* ---------- what a cartridge can have pictures for ---------- */
  // The names a picture can be for, in the shelf's order: { name, kind: "item"|"group"|"step", door }.
  function targets(man) {
    const out = [], seen = new Set();
    const add = (name, kind, door) => { const k = norm(name); if (!name || seen.has(k)) return; seen.add(k); out.push({ name, kind, door }); };
    const c = man.collection;
    if (c) {
      const books = (c.sections || []).filter((s) => s.door === "books"), rest = (c.sections || []).filter((s) => s.door !== "books");
      for (const s of [...books, ...rest]) for (const it of s.items || []) add(it.title, "item", s.door);
    }
    for (const g of man.groups || []) add(g.title, "group");
    for (const s of man.steps || []) add(s.title || s.label, "step");
    return out;
  }

  // What a cartridge's pictures are for, one name each, in order: its groups (a course's stages, a cartridge's parts)
  // and its shelf's items; with neither, its steps. steps: true asks for the steps' names alone, each name once (a
  // workout cartridge: one picture for each workout, shown on every day that does it).
  function names(man, opts = {}) {
    const out = [], add = (n) => { if (n && !out.some((x) => norm(x) === norm(n))) out.push(n); };
    if (!opts.steps) {
      for (const g of man.groups || []) add(g.title);
      const c = man.collection;
      if (c) { const secs = c.sections || []; for (const s of [...secs.filter((x) => x.door === "books"), ...secs.filter((x) => x.door !== "books")]) for (const it of s.items || []) add(it.title); }
      if (out.length) return out;
    }
    for (const s of man.steps || []) add(s.title || s.label);
    return out;
  }

  // Put the pictures into a manifest (verger.json). have(id) says whether Source/Pictures holds that picture's files.
  // A picture for a book also goes on each of its chapters, so a day of the year shows the book being read.
  function attach(man, rows, have = () => true) {
    const pics = [], problems = [], byName = new Map();
    const c = man.collection, items = [];
    if (c) {   // books first, so a chapter takes its book's picture before a list's
      const books = (c.sections || []).filter((s) => s.door === "books"), rest = (c.sections || []).filter((s) => s.door !== "books");
      for (const s of [...books, ...rest]) for (const it of s.items || []) items.push(it);
    }
    for (const it of items) if (!byName.has(norm(it.title))) byName.set(norm(it.title), { kind: "item", o: it });
    for (const g of man.groups || []) if (!byName.has(norm(g.title))) byName.set(norm(g.title), { kind: "group", o: g });
    // a name that several steps share (a workout's "Push" in every week) gives each of them the picture
    for (const s of man.steps || []) for (const k of [s.title, s.label]) {
      if (!k) continue;
      const at = byName.get(norm(k));
      if (!at) byName.set(norm(k), { kind: "step", o: s, all: [s] }); else if (at.kind === "step" && !at.all.includes(s)) at.all.push(s);
    }
    const trackById = new Map((man.tracks || []).map((t) => [t.id, t]));
    for (const r of rows) {
      const id = idOf(r);
      if (!have(id)) continue;
      const cover = isCover(r.for), hit = cover ? null : byName.get(norm(r.for));
      if (!cover && !hit) { problems.push(`Nothing in the cartridge is called “${r.for}”, so its picture is left out.`); continue; }
      const p = { id, src: `pictures/${id}.jpg`, square: `pictures/${id}-square.jpg`, title: r.picture || undefined, artist: r.artist || undefined,
        year: r.year || undefined, alt: r.alt || (r.picture ? `${r.picture}${r.artist ? `, by ${r.artist}` : ""}` : undefined), focus: focusOf(r.focus) || undefined,
        source: r.source || (isOwn(r.file) ? "Chosen by hand" : undefined), licence: r.licence || undefined };
      pics.push(p);
      if (cover) { man.cover = id; continue; }
      for (const o of hit.all || [hit.o]) o.picture = id;
      if (hit.kind === "item") for (const t of hit.o.tracks || []) { const tr = trackById.get(t); if (tr && !tr.picture) tr.picture = id; }
    }
    if (pics.length) man.pictures = JSON.parse(JSON.stringify(pics));
    return { manifest: man, problems, count: pics.length };
  }

  /* ---------- asking an LLM ---------- */
  // opts: { title, unit, units, what, page, names: [names in order], artist, want, rows: the pictures already chosen, only: [names],
  //        brief: { for, why } from the cartridge, when it has one }
  // what: what the cartridge is ("a set of recordings"); page: false when nothing it names has a page of its own.
  function prompt(opts) {
    const only = opts.only && opts.only.length ? opts.only : null, names = only || opts.names;
    const artist = (opts.artist || "").trim();
    // Who it's for and why, from the cartridge's own brief when it has one, so the tone comes from the maker, not from us.
    const b = opts.brief || {}, bf = (b.for || "").trim(), bw = (b.why || "").trim();
    const end = (t) => t.replace(/[.!?]+$/, "") + ".";
    const about = [bf && `Who it's for: ${end(bf)}`, bw && `Why they'll listen: ${end(bw)}`].filter(Boolean).join(" ");
    const kept = (opts.rows || []).filter((r) => commonsName(r.file) && !(only || []).some((n) => norm(n) === norm(r.for)));
    const lines = [
      `I'm making “${opts.title}”, ${opts.what || "a set of recordings"} to listen to on a phone, one ${opts.unit || "book"} at a time. Each ${opts.unit || "book"} needs one picture. It fills the whole phone screen behind the player${opts.page === false ? "" : " and behind its page"}, so the phone crops it to a tall shape, and a small square of it shows on the lock screen. Choose pictures whose main subject sits near the middle and still reads when the edges are cut away.`,
      ...(about ? [about] : []),
      "The pictures should be beautiful and calm, suit the people who will listen, and feel like one set.",
      "",
      artist ? `Use only works by ${artist}, from one series if you can, so every picture matches.` : "Choose one artist, or one series of works, for the whole set and keep to it, so every picture matches. Name the artist in every row.",
      "Rules:",
      "- Only pictures that are truly in the public domain (the artist died more than 100 years ago, or the file is marked CC0), and only files on Wikimedia Commons.",
      "- Give each file name exactly as Wikimedia Commons spells it, with its ending (.jpg, .png, .tif). Don't guess at a name: if you aren't sure one exists, choose another you are sure of.",
      "- Choose the scene that best carries the heart of each one (what it is about, not only its most famous story), and avoid gore or frightening scenes.",
      "- No picture twice." + (kept.length ? " These are already used, so don't use them again: " + kept.map((r) => r.file).join("; ") + "." : ""),
      "- One line of why for each: what the picture shows and why it fits, in plain words.",
      ...(opts.want ? ["", `Also: ${opts.want}`] : []),
      "",
      "Answer with only these lines, one a row, the parts separated by tabs:",
      "for\tpicture\tfile\twhy\tartist\tyear",
      "Write “for” exactly as listed below. The picture is the work's own title, the file is the Commons file name, the year is when it was made.",
      ...(only ? [] : ["Add one more row whose “for” is Cartridge: the one picture for the whole set, shown as its cover."]),
      "",
      `${only ? "Choose a picture for" : "The " + (opts.units || "books") + ", in order"}:`,
      ...names.map((n) => n),
    ];
    return lines.join("\n");
  }

  // The LLM's answer, however it came back (tabs, pipes, a markdown table, inside a code block). names: what it may
  // be for. Returns { rows, problems, summary }.
  function readAnswer(raw, names = [], opts = {}) {
    const problems = [], rows = [];
    const want = new Map(names.map((n) => [norm(n), n]));
    for (let l of String(raw || "").replace(/\r\n?/g, "\n").split("\n")) {
      l = l.trim();
      if (!l || /^```/.test(l) || /^\|?\s*:?-{3,}/.test(l)) continue;
      let c = l.includes("\t") ? l.split("\t") : l.includes("|") ? l.replace(/^\||\|$/g, "").split("|") : null;
      if (!c || c.length < 3) continue;
      c = c.map((x) => x.trim().replace(/^\*\*|\*\*$/g, "").replace(/^`|`$/g, "").trim());
      if (norm(c[0]) === "for") continue;
      const f = c[0], cover = isCover(f), known = want.get(norm(f));
      if (!cover && !known) { problems.push(`“${f}” isn't one of the names asked for.`); continue; }
      const file = commonsName(c[2]);
      if (!file) { problems.push(`${f}: “${c[2]}” isn't a Wikimedia Commons file name.`); continue; }
      rows.push({ for: cover ? "Cartridge" : known, picture: c[1] || "", file: `File:${file}`, why: c[3] || "", artist: c[4] || "", year: (c[5] || "").replace(/[^\d–-]/g, "") });
    }
    const files = new Map();
    for (const r of rows) { const k = norm(r.file); if (files.has(k)) problems.push(`${r.for} uses the same picture as ${files.get(k)}.`); else files.set(k, r.for); }
    const got = new Set(rows.map((r) => norm(r.for)));
    const missing = names.filter((n) => !got.has(norm(n)));
    const artists = new Set(rows.map((r) => norm(r.artist)).filter(Boolean));
    if (artists.size > 1 && !opts.mixed) problems.push(`The pictures are by ${artists.size} artists (${[...artists].join(", ")}); ask for one artist throughout.`);
    if (!rows.length && !problems.length) problems.push("No rows could be read. Paste the LLM's whole answer.");
    const summary = rows.length ? `${rows.length} picture${rows.length > 1 ? "s" : ""}${missing.length ? `; none yet for ${missing.length <= 4 ? missing.join(", ") : missing.length + " more"}` : ""}.` : "";
    return { rows, problems, missing, summary };
  }

  // Rows from an answer laid over the rows kept: the answer's rows replace those for the same thing; fetched
  // details (licence, source) of a row stay only if its file stayed the same.
  function merge(kept, fresh) {
    const out = kept.slice(), at = new Map(out.map((r, i) => [idOf(r), i]));
    for (const r of fresh) {
      const i = at.get(idOf(r));
      if (i == null) { at.set(idOf(r), out.length); out.push(r); continue; }
      const old = out[i];
      out[i] = norm(old.file) === norm(r.file) ? Object.assign({}, old, { why: r.why || old.why, picture: r.picture || old.picture }) : Object.assign({}, r, { focus: "" });
    }
    return out;
  }
  // Rows in the order of names, the cover first, anything else after.
  function order(rows, names) {
    const pos = new Map(names.map((n, i) => [norm(n), i + 1]));
    return rows.slice().sort((a, b) => (isCover(a.for) ? 0 : pos.get(norm(a.for)) || 1e6) - (isCover(b.for) ? 0 : pos.get(norm(b.for)) || 1e6));
  }

  /* ---------- Wikimedia Commons ---------- */
  // One request for up to 40 files: its thumbnail address at width w, its licence, artist, date and page.
  const API = "https://commons.wikimedia.org/w/api.php";
  function infoUrl(files, w = 1280) {
    const titles = files.map((f) => "File:" + commonsName(f)).join("|");
    return `${API}?action=query&format=json&formatversion=2&origin=*&prop=imageinfo&iiprop=url|extmetadata|size&iiextmetadatafilter=LicenseShortName|Artist|DateTimeOriginal|ObjectName|Copyrighted&iiurlwidth=${w}&titles=${encodeURIComponent(titles)}`;
  }
  const strip = (h) => String(h || "").replace(/<[^>]*>/g, " ").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#0?39;/g, "'").replace(/\s+/g, " ").trim();
  // The API's answer → Map(Commons name → { thumb, page, licence, free, artist, year, missing })
  function readInfo(json) {
    const out = new Map(), q = (json && json.query) || {}, alias = new Map();
    for (const n of q.normalized || []) alias.set(n.to, n.from);
    for (const p of q.pages || []) {
      const name = String(p.title || "").replace(/^File:/, ""), from = alias.get(p.title);
      const key = from ? commonsName(from) : name;
      if (p.missing || !p.imageinfo || !p.imageinfo.length) { out.set(key, { missing: true }); continue; }
      const ii = p.imageinfo[0], md = ii.extmetadata || {}, v = (k) => strip(md[k] && md[k].value);
      const licence = v("LicenseShortName"), year = (v("DateTimeOriginal").match(/\b(1\d{3}|20\d{2})\b/) || [])[1] || "";
      out.set(key, { thumb: ii.thumburl || ii.url, page: ii.descriptionurl || `https://commons.wikimedia.org/wiki/File:${encodeURIComponent(name.replace(/ /g, "_"))}`,
        licence, free: freeLicence(licence) && v("Copyrighted").toLowerCase() !== "true", artist: v("Artist").replace(/\s*\(.*$/, ""), year, width: ii.width, height: ii.height });
    }
    return out;
  }
  // A small picture straight from Commons, for looking before anything is fetched (an <img>, no permission needed).
  const preview = (file, w = 330) => `https://commons.wikimedia.org/wiki/Special:FilePath/${encodeURIComponent(commonsName(file).replace(/ /g, "_"))}?width=${w}`;
  const pageOf = (file) => `https://commons.wikimedia.org/wiki/File:${encodeURIComponent(commonsName(file).replace(/ /g, "_"))}`;

  return { COLS, HEAD, parse, text, slug, idOf, isCover, commonsName, isOwn, freeLicence, focusOf, targets, names, attach, prompt, readAnswer, merge, order, infoUrl, readInfo, preview, pageOf };
})();
if (typeof module !== "undefined") module.exports = Pictures;
