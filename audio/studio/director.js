// The director's view: changes to a cartridge's scripts.txt, made one line at a time.
// Every change edits only the lines it is about, so the rest of the file stays byte for byte as it was,
// and a recorded part is only marked to record again when its own words change.
// No browser APIs here: it runs in Node too (test/director.test.js). The page does the files (sacristan.src.html).
const Director = (() => {
  const C = typeof Cartridge !== "undefined" ? Cartridge : require("./cartridge.js");
  const FIELDS = ["aim", "reflect", "lectio", "sources", "guide", "carry"];
  const pad = (n, w) => String(n).padStart(w, "0");

  /* ---------- where everything is, by line ---------- */
  // The same reading as Cartridge.parse, keeping line numbers: for each step its heading, its @ fields and its items.
  function scan(text) {
    const bom = text.startsWith("﻿") ? "﻿" : "", body = text.slice(bom.length);
    const eol = body.includes("\r\n") ? "\r\n" : "\n", lines = body.split(/\r\n|\n/), days = [];
    let cur = null;
    lines.forEach((line, i) => {
      if (line.startsWith("=== ")) {
        if (cur) cur.end = i;
        cur = { head: i, end: lines.length, fields: {}, lists: { text: [], page: [], note: [] }, items: [] };
        days.push(cur); return;
      }
      if (!cur || !line.trim()) return;
      if (line.startsWith("@note ")) { cur.lists.note.push(i); return; }
      if (line.startsWith("@")) {
        const k = line.slice(1, line.indexOf(" ") < 0 ? undefined : line.indexOf(" "));
        if (cur.lists[k]) cur.lists[k].push(i); else cur.fields[k] = i;
        return;
      }
      if (line.startsWith("* bell")) cur.items.push({ t: "bell", lines: [i] });
      else if (line.startsWith("~ ")) cur.items.push({ t: "sil", lines: [i] });
      else {
        const last = cur.items[cur.items.length - 1];
        if (last && last.t === "part") last.lines.push(i); else cur.items.push({ t: "part", lines: [i] });
      }
    });
    return { bom, eol, lines, days };
  }
  const join = (doc, L) => doc.bom + L.join(doc.eol);
  const same = (doc) => doc.days.map((_, i) => i);   // which old step each step is now (nothing moved)

  // Where a new @ line goes: after the @ lines already under the heading, before the script.
  function fieldSpot(d) {
    const at = [...Object.values(d.fields), ...d.lists.text, ...d.lists.page, ...d.lists.note];
    const first = d.items.length ? d.items[0].lines[0] : d.end;
    const before = at.filter((i) => i < first);
    return before.length ? Math.max(...before) + 1 : d.head + 1;
  }

  /* ---------- the heading ---------- */
  function heading(line) {
    const [label, theme, group, minutes] = line.slice(4).split("|").map((x) => x.trim());
    return { label, theme, group, minutes };
  }
  const headLine = (h) => `=== ${h.label} | ${h.theme} | ${h.group} | ${h.minutes}`;
  // theme, group ("Week 2: Settling", or "Orientation" for an introduction) and minutes, any of them
  function setHeading(text, di, change) {
    const doc = scan(text), L = doc.lines.slice(), d = doc.days[di];
    const h = Object.assign(heading(L[d.head]), change), clean = (v) => String(v).replace(/\|/g, "/").replace(/\s+/g, " ").trim();
    for (const k of ["theme", "group", "minutes"]) h[k] = clean(h[k]);
    const line = headLine(h);
    if (line !== L[d.head]) L[d.head] = line;
    return { text: join(doc, L), follow: same(doc) };
  }

  /* ---------- the words it uses ---------- */
  // The words a written cartridge uses, changed (Day/Days and Stage/Stages to Week/Weeks and Part/Parts, say). Each
  // step's heading takes the new step word (DAY 5 to WEEK 5, in the same capitals) and each group field the new group
  // word (Stage 2: Silence to Part 2: Silence); nothing else in the file moves. The ids and take folders keep the first
  // letters of the words it was made with (cartridge.json idLetters), so recordings stay put and phones keep their place.
  const WORD_RE = /^[\p{L}\p{N}'’-]+$/u;
  function wordsCheck(next) {
    const t = (v) => String(v == null ? "" : v).replace(/\s+/g, " ").trim();
    const n = { step: t(next.step), steps: t(next.steps), group: t(next.group), groups: t(next.groups), library: t(next.library) };
    if (!n.step || !n.group) return { why: "Give a word for one step and one group." };
    if (!WORD_RE.test(n.step) || !WORD_RE.test(n.group)) return { why: "One step and one group are one word each, like Week or Part: every heading starts with them." };
    if (n.step.toLowerCase() === n.group.toLowerCase()) return { why: "A step and a group need different words." };
    for (const k of Object.keys(n)) if (n[k].includes("|")) return { why: "Leave out the | sign: headings use it." };
    if (!n.steps) n.steps = n.step + "s";
    if (!n.groups) n.groups = n.group + "s";
    return { words: n };
  }
  // cartridge.json with the new words: the letters its ids were made with are kept when the new words would change them.
  function withWords(raw, words) {
    const W = C.settings(raw).words, IL = raw.idLetters || {}, up = (s) => String(s).slice(0, 1).toUpperCase();
    const keep = { step: up(IL.step || W.step), group: up(IL.group || W.group) };
    const out = JSON.parse(JSON.stringify(raw));
    out.words = Object.assign({}, raw.words || {}, { step: words.step, steps: words.steps, group: words.group, groups: words.groups });
    if (words.library) out.words.library = words.library;
    if (keep.step === up(words.step) && keep.group === up(words.group)) delete out.idLetters; else out.idLetters = keep;
    return out;
  }
  function renameWords(text, cart, words) {
    const W = C.settings(cart).words, doc = scan(text), L = doc.lines.slice();
    const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const stepRe = new RegExp(`^(${esc(W.step)})(\\s+\\d+)$`, "i"), groupRe = /^(\S+)( \d+: )/;
    const cased = (old, w) => (old === old.toUpperCase() && old !== old.toLowerCase() ? w.toUpperCase() : old === old.toLowerCase() ? w.toLowerCase() : w);
    for (const d of doc.days) {
      const h = heading(L[d.head]); let m;
      if (words.step !== W.step && (m = h.label.match(stepRe))) h.label = cased(m[1], words.step) + m[2];
      if (words.group !== W.group && (m = h.group.match(groupRe))) h.group = cased(m[1], words.group) + h.group.slice(m[1].length);
      const line = headLine(h);
      if (line !== L[d.head]) L[d.head] = line;
    }
    return { text: join(doc, L), follow: same(doc) };
  }

  /* ---------- the @ lines ---------- */
  // aim, reflect (a list joined with |), lectio, sources, guide, carry. An empty value takes the line out.
  function setField(text, di, key, value) {
    if (!FIELDS.includes(key)) throw new Error(`Not a field: ${key}`);
    const doc = scan(text), L = doc.lines.slice(), d = doc.days[di];
    const v = (Array.isArray(value) ? value.map((x) => x.trim()).filter(Boolean).join("|") : String(value || "")).replace(/\s*\n\s*/g, " ").trim();
    const line = v ? `@${key} ${v}` : null, at = d.fields[key];
    if (at != null) { if (line === null) L.splice(at, 1); else if (L[at] !== line) L[at] = line; }
    else if (line !== null) L.splice(fieldSpot(d), 0, line);
    return { text: join(doc, L), follow: same(doc) };
  }
  // text (paragraphs to read), page (file names, "Name.md | after"), note (for the reader only): all the lines at once.
  function setList(text, di, key, values) {
    const doc = scan(text), L = doc.lines.slice(), d = doc.days[di], had = d.lists[key];
    const want = values.map((x) => String(x).replace(/\s*\n\s*/g, " ").trim()).filter(Boolean).map((v) => `@${key} ${v}`);
    if (had.length === want.length && had.every((i, k) => L[i] === want[k])) return { text, follow: same(doc) };
    const spot = had.length ? had[0] : fieldSpot(d);
    for (const i of had.slice().sort((a, b) => b - a)) L.splice(i, 1);
    L.splice(spot - had.filter((i) => i < spot).length, 0, ...want);
    return { text: join(doc, L), follow: same(doc) };
  }

  /* ---------- the script ---------- */
  // Lines typed into a part's box: each line is one line of the script. A line like "~ 0:05" or "* bell" splits it.
  function scriptLines(typed) {
    const out = String(typed).replace(/\r\n?/g, "\n").split("\n").map((l) => l.replace(/\s+$/, "").replace(/^\s+/, "")).filter(Boolean);
    for (const l of out) {
      if (l.startsWith("===")) throw new Error("A line can't start with === here: that starts a new step.");
      if (l.startsWith("@")) throw new Error("A line can't start with @ here: those lines live under What it's for and Around it.");
    }
    return out;
  }
  // Part k (from 1) of step di gets new words.
  function setPart(text, di, k, typed) {
    const doc = scan(text), L = doc.lines.slice(), d = doc.days[di];
    const part = d.items.filter((it) => it.t === "part")[k - 1];
    if (!part) throw new Error(`There's no part ${k}.`);
    const a = part.lines[0], z = part.lines[part.lines.length - 1];
    const keep = []; for (let i = a; i <= z; i++) if (!part.lines.includes(i) && L[i].trim()) keep.push(L[i]);   // an @ line in the middle stays
    const now = scriptLines(typed);
    if (!keep.length && now.length === part.lines.length && now.every((l, i) => l === L[part.lines[i]])) return { text, follow: same(doc) };
    L.splice(a, z - a + 1, ...keep, ...now);
    return { text: join(doc, L), follow: same(doc) };
  }
  // A silence (item index in the step's items) gets a new length, in seconds.
  function setSilence(text, di, itemIdx, seconds) {
    const doc = scan(text), L = doc.lines.slice(), it = doc.days[di].items[itemIdx];
    if (!it || it.t !== "sil") throw new Error("That isn't a silence.");
    const s = Math.max(1, Math.round(seconds));
    L[it.lines[0]] = `~ ${Math.floor(s / 60)}:${pad(s % 60, 2)}`;
    return { text: join(doc, L), follow: same(doc) };
  }

  /* ---------- reshaping ---------- */
  // Numbered steps are numbered in the order they come, 1, 2, 3…: only headings whose number changes are touched.
  function renumber(text, cart) {
    const W = C.settings(cart).words, doc = scan(text), L = doc.lines.slice();
    const re = new RegExp(`^(${W.step.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\s+)(\\d+)$`, "i");
    let k = 0;
    for (const d of doc.days) {
      const h = heading(L[d.head]), m = h.label.match(re);
      if (!m) continue;
      k++;
      if (+m[2] !== k) { h.label = m[1] + k; L[d.head] = headLine(h); }
    }
    return join(doc, L);
  }
  // A step's lines with one blank line after them (the file's own spacing between steps).
  function block(L, d) {
    const out = L.slice(d.head, d.end);
    while (out.length && !out[out.length - 1].trim()) out.pop();
    out.push("");
    return out;
  }
  // The file ends as it did: the same number of blank lines after the last step.
  const tail = (lines) => { let n = 0; while (n < lines.length && !lines[lines.length - 1 - n].trim()) n++; return n; };
  function tidyEnd(L, n) { while (L.length && !L[L.length - 1].trim()) L.pop(); for (let i = 0; i < n; i++) L.push(""); }
  const endsWithNewline = (doc) => Math.max(tail(doc.lines), doc.lines[doc.lines.length - 1] === "" ? 1 : 0);

  function removeDay(text, cart, di) {
    const doc = scan(text), L = doc.lines.slice(), d = doc.days[di];
    L.splice(d.head, d.end - d.head);
    tidyEnd(L, endsWithNewline(doc));
    const follow = same(doc); follow.splice(di, 1);
    return { text: renumber(join(doc, L), cart), follow };
  }
  // A new step goes before step `at` (at the end when at is the number of steps). lines: its heading and script.
  function insertDay(text, cart, at, lines) {
    const doc = scan(text), L = doc.lines.slice(), add = lines.slice();
    if (add[add.length - 1] !== "") add.push("");
    let spot;
    if (at < doc.days.length) spot = doc.days[at].head;
    else { while (L.length && !L[L.length - 1].trim()) L.pop(); L.push(""); spot = L.length; }
    L.splice(spot, 0, ...add);
    tidyEnd(L, Math.max(endsWithNewline(doc), at >= doc.days.length ? 1 : 0));
    const follow = same(doc); follow.splice(at, 0, null);
    return { text: renumber(join(doc, L), cart), follow };
  }
  // Step `from` moves to position `to` (counted after it's taken out).
  function moveDay(text, cart, from, to) {
    const doc = scan(text), L = doc.lines.slice(), d = doc.days[from], bl = block(L, d);
    L.splice(d.head, d.end - d.head);
    const rest = scan(join(doc, L));
    let spot;
    if (to < rest.days.length) spot = rest.days[to].head;
    else { while (L.length && !L[L.length - 1].trim()) L.pop(); L.push(""); spot = L.length; }
    L.splice(spot, 0, ...bl);
    tidyEnd(L, endsWithNewline(doc));
    const follow = same(doc); follow.splice(from, 1); follow.splice(to, 0, from);
    return { text: renumber(join(doc, L), cart), follow };
  }
  // Compose: follow maps of two changes in a row.
  const chain = (f1, f2) => f2.map((i) => (i == null ? null : f1[i]));

  /* ---------- new steps and new cartridges ---------- */
  function newDayLines(cart, { group, theme, minutes = 5, read = false }) {
    const W = C.settings(cart).words;
    if (read) return [`=== ${W.step.toUpperCase()} 999 | ${theme || "New " + W.step.toLowerCase()} | ${group} | ${minutes}`,
      "@aim What this " + W.step.toLowerCase() + " is for, in a sentence.", "@text The words to read go here. Each @text line is a paragraph."];
    return [`=== ${W.step.toUpperCase()} 999 | ${theme || "New " + W.step.toLowerCase()} | ${group} | ${minutes}`,
      "@aim What this " + W.step.toLowerCase() + " is for, in a sentence.", "* bell", "The words to read aloud go here.", "* bell"];
  }
  // cartridge.json and scripts.txt for a new cartridge with one step ready to change.
  function newCartridge({ title, step = "Day", group = "Section", pace = "free", narrator = "" }) {
    const t = String(title).replace(/\s+/g, " ").trim();
    if (!t) throw new Error("Give it a name.");
    if (/^parts?$/i.test(step) || /^parts?$/i.test(group)) throw new Error("“Part” is taken: a part is one take in Sacristan. Pick another word.");
    const plural = (w) => (/(s|x|ch|sh)$/i.test(w) ? w + "es" : /[^aeiou]y$/i.test(w) ? w.slice(0, -1) + "ies" : w + "s");
    const words = t.split(" ").filter((w) => /[A-Za-z0-9]/.test(w));
    let code = words.length > 1 ? words.slice(0, 4).map((w) => w.replace(/[^A-Za-z0-9]/g, "")[0] || "").join("") : t.replace(/[^A-Za-z0-9]/g, "").slice(0, 3);
    code = (code || "NEW").toUpperCase();
    const id = C.slug(t).toLowerCase() || "cartridge";
    const cart = { cartridge: 1, id, code, title: t, narrator, language: "en", genre: "Spoken Word", pace: pace === "daily" ? "daily" : "free",
      scripts: "Source/scripts.txt", words: { step, steps: plural(step), group, groups: plural(group) }, afterPanel: "Afterwards", bellSeconds: 6, kbps: 64 };
    const lines = newDayLines(cart, { group: `${group} 1: First ${group.toLowerCase()}`, theme: "Beginning", minutes: 2 });
    lines[0] = lines[0].replace(" 999 ", " 1 ");
    return { cart, json: JSON.stringify(cart, null, 2) + "\n", scripts: lines.join("\n") + "\n" };
  }

  /* ---------- what a change means for the recordings ---------- */
  const partText = (p) => p.lines.map((l) => l.text).join("\n");
  const audioShape = (d) => JSON.stringify(d.items.map((it) => (it.t === "part" ? ["p", partText(it)] : [it.t, it.s])));
  // For each step after a change: which old step it was, how its recorded parts carry over, and what it needs.
  // oldDays, newDays: Cartridge data days. follow[newIndex] = old index or null (new).
  // manifests: { old step id: takes manifest }. Returns one entry per step whose recordings or state change.
  function plan(oldDays, newDays, follow, manifests, now = new Date().toISOString()) {
    const out = [], used = new Set();
    newDays.forEach((nd, ni) => {
      const oi = follow[ni];
      if (oi == null) return;
      used.add(oi);
      const od = oldDays[oi], m = manifests[od.id];
      if (!m) { if (od.folder !== nd.folder) out.push({ old: od, now: nd, from: od.folder, to: nd.folder, manifest: null, files: [] }); return; }
      const moved = od.folder !== nd.folder || od.id !== nd.id, shape = audioShape(od) !== audioShape(nd);
      if (!moved && !shape && od.theme === nd.theme && od.title === nd.title) return;
      const m2 = JSON.parse(JSON.stringify(m));
      Object.assign(m2, { id: nd.id, day: nd.n, title: nd.title, theme: nd.theme, stage: nd.stage, stageName: nd.stageName, folder: nd.folder });
      const files = [], again = [];
      // parts: the same words keep their takes, wherever the part now sits
      const oldParts = od.items.filter((i) => i.t === "part"), newParts = nd.items.filter((i) => i.t === "part");
      const taken = new Set(), match = new Array(newParts.length).fill(-1);
      newParts.forEach((np, k) => { if (oldParts[k] && partText(oldParts[k]) === partText(np) && m.parts[oldParts[k].id]) { match[k] = k; taken.add(k); } });
      newParts.forEach((np, k) => {
        if (match[k] >= 0) return;
        const j = oldParts.findIndex((op, x) => !taken.has(x) && partText(op) === partText(np) && m.parts[op.id]);
        if (j >= 0) { match[k] = j; taken.add(j); }
      });
      // between two parts that kept their takes, as many changed parts as recorded parts left there: paired in order,
      // each kept beside its old take and marked to record again (parts added or taken out nearby don't shift them)
      for (let k = 0; k < newParts.length;) {
        if (match[k] >= 0) { k++; continue; }
        let e = k; while (e < newParts.length && match[e] < 0) e++;
        const lo = k > 0 ? match[k - 1] : -1, hi = e < newParts.length ? match[e] : oldParts.length, olds = [];
        for (let x = lo + 1; x < hi; x++) if (!taken.has(x) && m.parts[oldParts[x].id]) olds.push(x);
        if (lo < hi && olds.length === e - k) olds.forEach((x, i) => { match[k + i] = x; taken.add(x); again.push(k + i); });
        k = e;
      }
      // a part whose words changed, where a recorded part was before: its takes stay with it, marked to record again
      newParts.forEach((np, k) => {
        if (match[k] >= 0 || !oldParts[k] || taken.has(k) || !m.parts[oldParts[k].id]) return;
        match[k] = k; taken.add(k); again.push(k);
      });
      m2.parts = {};
      const rename = (file, oldPid, newPid) => (oldPid === newPid ? file : file.replace(oldPid, newPid));
      newParts.forEach((np, k) => {
        if (match[k] < 0) return;
        const op = oldParts[match[k]], e = JSON.parse(JSON.stringify(m.parts[op.id]));
        for (const t of e.takes) { const f2 = rename(t.file, op.id, np.id); if (f2 !== t.file) files.push([t.file, f2]); if (e.keep === t.file) e.keep = f2; t.file = f2; }
        if (again.includes(k)) {
          for (const take of e.takes) take.beforeWordChange = true;
          e.keep = null; e.changed = now;
        }
        m2.parts[np.id] = e;
      });
      // recorded parts with no place now: set aside, never deleted
      oldParts.forEach((op, x) => {
        if (taken.has(x) || !m.parts[op.id]) return;
        const e = JSON.parse(JSON.stringify(m.parts[op.id]));
        for (const t of e.takes) { const f2 = `aside ${now.slice(0, 10)} ${t.file}`; files.push([t.file, f2]); if (e.keep === t.file) e.keep = f2; t.file = f2; }
        (m2.setAside = m2.setAside || []).push(Object.assign({ was: op.id, words: partText(op), at: now }, e));
      });
      // a finished step whose sound or numbering changed is finished again (nothing to record unless words changed)
      // Finish writes the heading into the ID3 tags and uses it in the filename.
      // Preserve the selected take, but regenerate the output even for a title-only edit.
      if ((shape || moved || od.theme !== nd.theme || od.title !== nd.title) && m2.finishedAt) m2.finishedAt = null;
      out.push({ old: od, now: nd, from: od.folder, to: nd.folder, manifest: m2, files, again: again.map((k) => newParts[k].id),
        mp3: moved && m.finished ? [`Finished/${od.folder.split("/")[0]}/${od.name}.mp3`, `Finished/${nd.folder.split("/")[0]}/${nd.name}.mp3`] : null });
    });
    const removed = oldDays.filter((_, i) => !used.has(i));
    return { changes: out, removed };
  }
  // A whole scripts.txt brought in from elsewhere (an edited copy): each step follows the old step with the same id,
  // and recordings carry over as plan() says. rows says, step by step, what the new file changes, for a look first.
  // row.kind: "new" | "changed" | "gone"; for a recorded step, toRecord counts its parts with no kept take afterwards,
  // again those whose words changed, aside the recorded parts with no place now. sound false: only the words around it.
  function bringIn(oldDays, newDays, manifests, now = new Date().toISOString()) {
    const byId = new Map(oldDays.map((d, i) => [d.id, i]));
    const follow = newDays.map((d) => (byId.has(d.id) ? byId.get(d.id) : null));
    const pl = plan(oldDays, newDays, follow, manifests, now), rows = [];
    newDays.forEach((nd, ni) => {
      const oi = follow[ni];
      if (oi == null) { rows.push({ step: nd, kind: "new", recorded: false }); return; }
      const od = oldDays[oi];
      if (od.version === nd.version && od.theme === nd.theme && od.title === nd.title) return;
      const m = manifests[od.id], c = pl.changes.find((x) => x.now === nd);
      const row = { step: nd, kind: "changed", recorded: !!m, sound: audioShape(od) !== audioShape(nd) };
      if (m) {
        const m2 = (c && c.manifest) || m;
        row.toRecord = nd.items.filter((i) => i.t === "part" && !(m2.parts[i.id] && m2.parts[i.id].keep)).length;
        row.again = c ? (c.again || []).length : 0;
        row.aside = (m2.setAside || []).length - (m.setAside || []).length;
      }
      rows.push(row);
    });
    for (const d of pl.removed) rows.push({ step: d, kind: "gone", recorded: !!manifests[d.id] });
    return { follow, plan: pl, rows };
  }
  // Order the folder moves so none lands on a folder still in use; a ring of moves goes through a spare name.
  function moveOrder(moves, exists) {
    const todo = moves.filter((m) => m.from !== m.to).map((m) => Object.assign({}, m)), done = [], busy = new Set(exists);
    for (const m of todo) busy.add(m.from);
    let spare = 0;
    while (todo.length) {
      const free = todo.findIndex((m) => !busy.has(m.to));
      if (free >= 0) { const m = todo.splice(free, 1)[0]; done.push(m); busy.delete(m.from); busy.add(m.to); continue; }
      const m = todo[0], tmp = `.moving/${++spare}`;   // a ring: step aside first
      done.push(Object.assign({}, m, { to: tmp, final: m.to })); busy.delete(m.from); busy.add(tmp); m.from = tmp;
    }
    return done;
  }

  // Keep recorder paths numbered while the public identity follows the lesson.
  function stepIds(oldDays, newDays, follow, previous = {}) {
    const ids = {};
    newDays.forEach((d, i) => {
      const old = oldDays[follow[i]];
      const id = old ? previous[old.id] || old.id : "step-" + crypto.randomUUID();
      if (id !== d.id) ids[d.id] = id;
    });
    return ids;
  }

  return { stepIds, scan, heading, setHeading, wordsCheck, withWords, renameWords, setField, setList, setPart, setSilence, renumber, removeDay, insertDay, moveDay, chain,
    newDayLines, newCartridge, plan, bringIn, moveOrder, partText, audioShape, scriptLines, FIELDS };
})();
if (typeof module !== "undefined") module.exports = Director;
