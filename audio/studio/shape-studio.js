/* ---------- Shape, in the director's view: the maker's checklist, and an LLM's first shape ----------
   A one-file cartridge's director's view opens on a short checklist (Shape.checklist): Brief › Path › Around each
   step › Shelf › Check › Finish and pack, one line lit at a time, its next step one press away. "Shape it with an LLM"
   copies a prompt (shape.js: how Verger works, the patterns, the cartridge now, each recording's opening words), takes
   the LLM's whole answer back and shows what would change. Nothing changes until Use it, which saves it like any
   edit (checked, the earlier file kept in Source › Older versions). Every part can then be changed by hand. */
const SH = { answer: {}, res: null, prompt: "" };
const shKey = () => `shape:answer:${WH.cart.id}`;

/* ---------- the checklist, at the top of every place ---------- */
async function shChecklist(sh) {
  const box = dvEl("div", "piece sh-list"); sh.prepend(box);
  const paint = (packed) => {
    box.innerHTML = "";
    const L = Shape.checklist(WH.cart, packed), lit = L.find((x) => x.lit);
    const head = dvEl("div", "sh-steps");
    L.forEach((x, k) => {
      if (k) head.append(dvEl("span", "sh-sep", "›"));
      const a = dvEl("a", "sh-step" + (x.done ? " done" : "") + (x.lit ? " lit" : ""), (x.done ? "✓ " : "") + x.label);
      if (x.place) a.onclick = () => shGo(x.place); else a.onclick = () => shPack();
      head.append(a);
    });
    box.append(head);
    if (!lit) { box.append(dvEl("p", "sh-says", "Made and packed. Change anything here, then pack it again.")); return; }
    box.append(dvEl("p", "sh-says", `Next: ${lit.label}${lit.note ? ` (${lit.note})` : ""}. ${lit.says}`));
    if (lit.ex) box.append(dvEl("p", "sh-ex", `Like: ${lit.ex}`));
    const row = dvEl("div", "edrow");
    const go = (t, fn, cls = "btn") => { const b = dvEl("button", cls, t); b.onclick = fn; row.append(b); };
    const fresh = !(WH.cart.steps || []).length && !Shape.checklist(WH.cart, packed)[0].done;
    if (lit.key === "pack") go("Finish and pack", shPack, "btn primary");
    else if (lit.key === "brief" || fresh) { go("Shape it with an LLM", shOpen, "btn primary"); go(lit.key === "brief" ? "Write the brief yourself" : `Open ${lit.label.toLowerCase()}`, () => shGo(lit.place, lit.key === "brief" ? "brief-for" : null)); }
    else { go(lit.key === "check" ? "See what to fix" : lit.key === "shelf" && lit.place === "recordings" ? "Give each a place" : `Open ${lit.label.toLowerCase()}`, () => shGo(lit.place), "btn primary"); go("Shape it with an LLM", shOpen); }
    box.append(row);
  };
  paint(false);
  try { const p = await whUpToDate(); if (p && box.isConnected) paint(true); } catch (e) {}
}
function shGo(place, edit) { whv.place = place; whv.edit = edit || null; whv.ask = null; whvRender(false); window.scrollTo(0, 0); }
async function shPack() { if (whv.busy || WH.running) return; await whvLeave(); whStart(); }

/* ---------- the shape panel ---------- */
function shOpen() { whv.place = "shape"; whv.edit = null; whv.ask = null; whvRender(false); window.scrollTo(0, 0); }
// Each filed recording, for the prompt: its id, date, length if known, and its opening words from the .txt beside it.
async function shRecs() {
  const recs = WH.cart.recordings || [], each = Math.max(25, Math.min(160, Math.floor(9000 / Math.max(1, recs.length))));
  const out = [];
  for (const r of recs) {
    let lines = [];
    try { lines = Listen.read(new TextDecoder().decode(await readFile(String(r.file).replace(/\.[^./]+$/, ".txt")))); } catch (e) {}
    const words = lines.map((l) => l.text).join(" ").split(/\s+/).filter(Boolean);
    const e = WH.log && WH.log.recordings && WH.log.recordings[r.id], last = lines.filter((l) => l.t != null).pop();
    const seconds = e && !e.error && e.pieces ? e.pieces[0].seconds : last ? last.t : null;
    out.push({ id: r.id, title: r.title, date: r.date || "", seconds, words: words.slice(0, each).join(" ") + (words.length > each ? " …" : "") });
  }
  return out;
}
async function whvShape(sh) {
  const c = WH.cart, have = (c.recordings || []).length;
  const intro = dvEl("p", "meta", have ? "An LLM sets out a first shape: its name and brief, how it's gone through, and where each recording goes, each with a title. Copy the prompt into Claude or any LLM, then paste its whole answer below. You see every change before anything is saved, and you can change any of it afterwards." : "File recordings into it first: the LLM shapes the cartridge around them.");
  sh.append(intro);
  if (!have) return;
  const s1 = dvSection(sh, "1 · The prompt", true, "Holds the cartridge now and each recording's opening words");
  const copy = dvEl("button", "btn primary", "Copy the prompt"), seeIt = dvEl("details", "small muted"), pre = dvEl("textarea", "dv-input");
  pre.rows = 8; pre.readOnly = true; seeIt.append(dvEl("summary", "", "See the prompt"), pre);
  copy.onclick = async () => {
    copy.disabled = true; copy.textContent = "Writing it…";
    try { SH.prompt = Shape.prompt(WH.cart, await shRecs()); pre.value = SH.prompt;
      try { await navigator.clipboard.writeText(SH.prompt); toast("Copied. Paste it into the LLM, then paste its whole answer below."); } catch (e) { seeIt.open = true; pre.select(); toast("Couldn't copy by itself: the prompt is open below. Select it all and copy."); } }
    finally { copy.disabled = false; copy.textContent = "Copy the prompt"; }
  };
  const r1 = dvEl("div", "edrow"); r1.append(copy); s1.append(r1, seeIt);
  const s2 = dvSection(sh, "2 · Its answer", true, "Paste the whole answer");
  const ta = dvEl("textarea", "dv-input sh-answer"); ta.rows = 8; ta.placeholder = "Paste the LLM's whole answer here. Sacristan checks every line before anything changes.";
  if (SH.answer[c.id] == null) SH.answer[c.id] = (await kv.get(shKey()).catch(() => "")) || "";
  ta.value = SH.answer[c.id];
  s2.append(ta);
  const out = dvEl("div", "sh-out"); s2.append(out);
  const paint = () => {
    out.innerHTML = "";
    const t = ta.value; SH.answer[c.id] = t;
    if (!t.trim()) { SH.res = null; return; }
    const r = SH.res = Shape.check(t, WH.cart);
    const list = (title, items, cls) => { if (!items.length) return; out.append(dvEl("div", "edlabel " + (cls || ""), title)); const ul = dvEl("ul", "sh-ul " + (cls || "")); for (const x of items) ul.append(dvEl("li", "", x)); out.append(ul); };
    list(r.next ? "What changes" : "What it would change", r.changes);
    list("Can't be used yet", r.problems, "bad");
    list("Worth knowing", r.warnings, "warn");
    if (r.next) {
      const d = dvEl("details", "small muted"), pre2 = dvEl("textarea", "dv-input"); pre2.rows = 10; pre2.readOnly = true; pre2.value = Shape.asLines(r.next).join("\n");
      d.append(dvEl("summary", "", "See the whole new shape"), pre2); out.append(d);
    } else out.append(dvEl("p", "muted small", "Ask the LLM again with what's wrong above, or change the answer here."));
    const row = dvEl("div", "edrow"), use = dvEl("button", "btn primary", "Use it"), clear = dvEl("button", "btn", "Start over");
    use.disabled = !r.next;
    use.onclick = async () => {
      if (!SH.res || !SH.res.next) return;
      use.disabled = true; use.textContent = "Saving…";
      const why = await whvSave(SH.res.next);
      if (why) { toast(why); use.disabled = false; use.textContent = "Use it"; return; }
      SH.answer[c.id] = ""; await kv.set(shKey(), "").catch(() => {});
      whv.place = "what"; whvRender(false); window.scrollTo(0, 0);
      toast("Shaped. Change anything by hand; the earlier version is kept in Source › Older versions.");
    };
    clear.onclick = async () => { ta.value = ""; SH.answer[c.id] = ""; await kv.set(shKey(), "").catch(() => {}); paint(); };
    row.append(use, clear); out.append(row);
  };
  ta.oninput = () => { clearTimeout(ta._t); ta._t = setTimeout(() => { paint(); kv.set(shKey(), ta.value).catch(() => {}); }, 250); };
  paint();
  const how = dvEl("details", "small muted sh-how");
  how.append(dvEl("summary", "", "Optional: how shaping works"),
    dvEl("p", "", "The answer sets out the whole path and the whole shelf. A step or item that plays the same recordings as before, or has the same title, keeps its place on the phones. What the answer leaves out around a step (an aim, a page, questions) stays as you wrote it, and so does a brief you've already written and any library page it doesn't name."),
    dvEl("p", "", "Nothing here needs an LLM: every place in the director's view can be filled in by hand, and the checklist at the top says what's next."));
  sh.append(how);
}
