/* ---------- the director's view of a reading cartridge: the lists that open its shelf ----------
   Same screen and look as a recorded cartridge's director's view (director-view.js), its own sheet. It changes one
   file, Source/lists.tsv (Readings.listsText), keeps the earlier one in Source › Older versions, and never touches a
   recording. Each entry is checked against the recordings as it's typed: what it plays, or why it can't. */
const rdv = { list: 0, edit: null, ask: null, busy: false, back: "", L: null };

async function openReadingsDirector() {
  if (!RD.r) { try { await rdResolve(); } catch (e) { toast(e.message || String(e)); return; } }
  rdv.L = Readings.groupLists(RD.text.lists);
  rdv.list = Math.min(rdv.list, Math.max(0, rdv.L.sections.length - 1)); rdv.edit = null; rdv.ask = null;
  if (!rdv.back) rdv.back = $("dvBack").textContent;
  $("dvBack").textContent = "← " + RD.cart.title;
  $("dvTitle").textContent = RD.cart.title;
  show("director");
  rdvRender(false);
}
async function rdvLeave() {
  if (rdv.busy) return;
  $("dvBack").textContent = rdv.back;
  await showReadings();
}
const rdvShelf = () => (RD.cart.readings && RD.cart.readings.shelfWord) || "Books";
function rdvRender(keepScroll = true) {
  const y = window.scrollY;
  rdvState(); rdvRail(); rdvSheet();
  if (keepScroll) window.scrollTo(0, y);
}

/* ---------- what an entry plays ---------- */
const rdvRefs = (s) => String(s).split(";").map((x) => x.trim()).filter(Boolean);
function rdvPlace(refs) {   // { ids, bad, miss, secs }
  const p = RD.r.place(refs), done = rdDone();
  return Object.assign(p, { secs: p.ids.reduce((a, id) => a + ((done[id] && done[id].seconds) || 0), 0) });
}
function rdvSays(refs) {   // one line: what it plays, or what's wrong
  if (!refs.length) return { cls: "bad", text: "Write the readings, like Luke 15 or Psalm 23; Psalm 103." };
  const p = rdvPlace(refs);
  if (p.bad.length) return { cls: "bad", text: p.bad.join(" ") };
  const titles = p.ids.map((id) => RD.r.tracks.find((t) => t.id === id).title);
  const plays = titles.length > 4 ? `${titles.slice(0, 3).join(", ")} and ${titles.length - 3} more` : titles.join(", ");
  if (p.miss.length && !p.ids.length) return { cls: "warn", text: `Not recorded yet: ${p.miss.join(", ")}. It shows once it is.` };
  return { cls: p.miss.length ? "warn" : "ok", text: `Plays ${plays}${p.secs ? `, ${hm(p.secs)}` : ""}.${p.miss.length ? ` Not recorded yet: ${p.miss.join(", ")}.` : ""}` };
}
function rdvDot(s) {
  if (!s.items.length) return "";
  const says = s.items.map((it) => rdvSays(it.readings).cls);
  return says.includes("bad") ? "redo" : says.includes("warn") ? "half" : "fin";
}

/* ---------- writing ---------- */
// The lists as they'd be after a change, written: the old file kept first, then everything read again.
async function rdvWrite(sections) {
  if (rdv.busy) return "Still saving the last change.";
  rdv.busy = true;
  try {
    const path = rdListsPath(), text = Readings.listsText(sections.filter((s) => s.items.length), rdv.L.head);
    let before = null; try { before = await rdText(path); } catch (e) { /* the first list */ }
    if (before === text) return "";
    if (before != null) await writeFile(`Source/Older versions/lists ${dvStamp()}.tsv`, before);
    await writeFile(path, text);
    RD.text.lists = text;
    RD.r = Readings.resolve(RD.cart, RD.text, RD.files);
    const fresh = rdv.L.sections.filter((s) => !s.items.length);   // a new list keeps its name until its first entry
    rdv.L = Readings.groupLists(text);
    for (const s of fresh) if (!rdv.L.sections.some((x) => x.title === s.title)) rdv.L.sections.push(s);
    toast("Saved. The earlier list is kept in Source › Older versions.");
    return "";
  } catch (e) { return `Couldn't save: ${e.message || e}`; }
  finally { rdv.busy = false; }
}
const rdvCopy = () => rdv.L.sections.map((s) => ({ title: s.title, items: s.items.map((it) => ({ title: it.title, readings: it.readings.slice() })) }));

/* ---------- the top bar: is the cartridge up to date ---------- */
async function rdvState() {
  const st = $("dvState"); st.innerHTML = "";
  const packed = RD.packed || await kv.get(`rdpacked:${state.root.name}`).catch(() => null);
  if (packed === rdMadeOf()) { st.append(dvEl("span", "ok", "✓ In the cartridge")); return; }
  st.append(dvEl("span", "", "Changes not in the cartridge yet"));
  const b = dvEl("button", "btn primary", "Update the cartridge");
  b.onclick = async () => { if (rdv.busy || RD.running) return; await rdvLeave(); rdStart(); };
  st.append(b);
}

/* ---------- the rail: every list ---------- */
function rdvRail() {
  const rail = $("dvRail"); rail.innerHTML = "";
  const box = dvEl("div", "grp"); box.append(dvEl("h4", "", `Lists on the ${rdvShelf()} tab`));
  rdv.L.sections.forEach((s, k) => {
    const r = dvEl("div", "srow" + (k === rdv.list ? " on" : ""));
    r.append(dvEl("i", "dot" + (rdvDot(s) ? " d-" + rdvDot(s) : "")), dvEl("span", "lab", String(s.items.length)), dvEl("span", "th", s.title || "New list"));
    r.onclick = () => { rdv.list = k; rdv.edit = null; rdv.ask = null; rdvRender(false); window.scrollTo(0, 0); };
    box.append(r);
  });
  const add = dvEl("a", "add", "+ New list");
  add.onclick = () => { rdv.L.sections.push({ title: "", items: [] }); rdv.list = rdv.L.sections.length - 1; rdv.edit = "name"; rdv.ask = null; rdvRender(false); };
  box.append(add); rail.append(box);
  const bk = dvEl("div", "grp"); bk.style.marginTop = "26px"; bk.append(dvEl("h4", "", `After them, every book`));
  const books = new Set(RD.r.recordings.map((x) => x.b)).size;
  const r = dvEl("div", "srow plain"); r.style.cursor = "default"; r.append(dvEl("i"), dvEl("span", "th", `${books} books, from your recordings`)); bk.append(r);
  rail.append(bk);
  const lg = dvEl("div", "legend");
  for (const [c, t] of [["fin", "Every entry plays"], ["half", "Some not recorded yet"], ["redo", "Needs a fix"]]) { const s = dvEl("span"); s.append(dvEl("i", "dot d-" + c), document.createTextNode(t)); lg.append(s); }
  rail.append(lg);
}

/* ---------- the sheet: one list ---------- */
function rdvSheet() {
  const sh = $("dvSheet"); sh.innerHTML = "";
  const S = rdv.L.sections;
  if (!S.length) {
    sh.append(dvEl("div", "eyebrow", `Lists on the ${rdvShelf()} tab`));
    sh.append(dvEl("h1", "", "No lists yet"));
    const p = dvEl("p", "meta", `A list opens the ${rdvShelf()} tab, before the books: favourite passages, stories, anything worth going straight to. Each entry plays the same recordings as the books and the ${T.steps}, so what's heard is ticked everywhere.`);
    sh.append(p);
    const b = dvEl("button", "btn primary", "Start a list"); b.style.marginTop = "18px";
    b.onclick = () => { S.push({ title: "", items: [] }); rdv.list = 0; rdv.edit = "name"; rdvRender(false); };
    sh.append(b);
    return;
  }
  const k = Math.min(rdv.list, S.length - 1), s = S[k];
  sh.append(dvEl("div", "eyebrow", `List ${k + 1} of ${S.length} · on the ${rdvShelf()} tab, before the books`));
  // the name
  const hr = dvEl("div", "headrow");
  if (rdv.edit === "name") {
    const b = dvEl("div", "piece"); hr.append(b);
    rdvLine(b, s.title, "Its heading on the shelf, like Wisdom or Parables of Jesus." + (s.items.length ? "" : " A list is saved with its first entry."), async (v) => {
      v = v.trim().replace(/\s+/g, " ");
      if (!v) return "Give it a name.";
      if (S.some((x, j) => j !== k && x.title === v)) return `There's already a list called ${v}.`;
      if (!s.items.length) { s.title = v; rdv.edit = "new"; return ""; }
      const next = rdvCopy(); next[k].title = v; const why = await rdvWrite(next); if (!why) rdv.edit = null; return why;
    }, () => { if (!s.title && !s.items.length) { S.splice(k, 1); rdv.list = Math.max(0, k - 1); } rdv.edit = null; });
  } else { const h = dvEl("h1", "", s.title || "New list"); const e = dvEl("a", "rn", "Rename"); e.onclick = () => { rdv.edit = "name"; rdv.ask = null; rdvRender(); }; h.append(e); hr.append(h); }
  sh.append(hr);
  // what it adds up to, and moving or removing the whole list
  const meta = dvEl("p", "meta"), secs = s.items.reduce((a, it) => a + rdvPlace(it.readings).secs, 0);
  const needs = s.items.filter((it) => rdvSays(it.readings).cls !== "ok").length;
  meta.append(`${s.items.length} ${s.items.length === 1 ? "entry" : "entries"}${secs ? ` · about ${hm(secs)} in all` : ""}${s.items.length ? ` · ${needs ? `${needs} to look at` : "every entry plays"}` : ""}`);
  const act = (text, fn) => { const a = dvEl("a", "mlink", text); a.onclick = fn; meta.append(" · ", a); };
  const moveList = (to) => { const next = rdvCopy(); next.splice(to, 0, next.splice(k, 1)[0]); rdvWrite(next).then((why) => { if (why) toast(why); else rdv.list = to; rdvRender(false); }); };
  if (s.items.length && k > 0) act("Move up", () => moveList(k - 1));
  if (s.items.length && k < S.length - 1 && S[k + 1].items.length) act("Move down", () => moveList(k + 1));
  act("Remove list", () => { rdv.ask = "remove"; rdv.edit = null; rdvRender(); });
  sh.append(meta);
  if (rdv.ask === "remove") sh.append(rdvAskRemove(s, k));
  // the entries
  const sec = dvSection(sh, "Entries", true, `In this order on the shelf. Each plays its chapters from your recordings`);
  const rows = dvRows(sec);
  s.items.forEach((it, j) => {
    const r = dvEl("div", "r");
    if (rdv.edit === j) { r.classList.add("open"); r.style.gridTemplateColumns = "1fr"; const b = dvEl("div", "rbox"); r.append(b); rdvEntryEditor(b, s, k, j); rows.append(r); return; }
    const says = rdvSays(it.readings);
    r.append(dvEl("div", "k", it.title));
    const v = dvEl("div", "v"); v.append(document.createTextNode(it.readings.join("; ")));
    const line = dvEl("div", "rdv-says rdv-" + says.cls, says.text); v.append(line); r.append(v);
    const e = dvEl("a", "e", "Edit"); e.onclick = () => { rdv.edit = j; rdv.ask = null; rdvRender(); }; r.append(e);
    rows.append(r);
  });
  if (rdv.edit === "new") { const r = dvEl("div", "r open"); r.style.gridTemplateColumns = "1fr"; const b = dvEl("div", "rbox"); r.append(b); rdvEntryEditor(b, s, k, -1); rows.append(r); }
  else if (s.title) { const a = dvEl("a", "add", "+ Add an entry"); a.onclick = () => { rdv.edit = "new"; rdv.ask = null; rdvRender(); }; sec.append(a); }
  if (!s.items.length && rdv.edit !== "new") { const r = dvEl("div", "r"); r.append(dvEl("span", "none", "No entries yet.")); rows.append(r); }
}
// A one-line editor in place (dvEditor belongs to the recorded cartridge's view): save(value) returns a reason it can't, or "".
function rdvLine(box, value, tip, save, cancel) {
  const inp = dvEl("input", "dv-input"), err = dvEl("div", "ederr hidden"), row = dvEl("div", "edrow");
  inp.value = value;
  const ok = dvEl("button", "btn primary", "Save"), no = dvEl("button", "btn", "Cancel");
  ok.onclick = async () => {
    ok.disabled = true; ok.textContent = "Saving…";
    const why = await save(inp.value);
    if (why) { err.textContent = why; err.classList.remove("hidden"); ok.disabled = false; ok.textContent = "Save"; return; }
    rdvRender();
  };
  no.onclick = () => { cancel(); rdvRender(); };
  inp.oninput = () => err.classList.add("hidden");
  inp.onkeydown = (e) => { if (e.key === "Escape") { e.preventDefault(); no.onclick(); } if (e.key === "Enter") { e.preventDefault(); ok.onclick(); } };
  row.append(ok, no, Object.assign(dvEl("span", "tip"), { textContent: tip }));
  box.classList.add("editing"); box.append(inp, err, row);
  setTimeout(() => inp.focus(), 0);
}
function rdvAskRemove(s, k) {
  const box = dvEl("div", "askbox"), row = dvEl("div", "edrow"), err = dvEl("div", "ederr hidden");
  box.append(dvEl("p", "", s.items.length ? `Remove ${s.title} and its ${s.items.length} ${s.items.length === 1 ? "entry" : "entries"} from the shelf? The recordings stay, and the earlier list is kept in Source › Older versions.` : `Remove this new list?`));
  const y = dvEl("button", "btn dv-redb", "Remove it"), no = dvEl("button", "btn", "Cancel");
  y.onclick = async () => {
    if (!s.items.length) { rdv.L.sections.splice(k, 1); rdv.ask = null; rdv.list = Math.max(0, k - 1); rdvRender(false); return; }
    const next = rdvCopy(); next.splice(k, 1);
    const why = await rdvWrite(next);
    if (why) { err.textContent = why; err.classList.remove("hidden"); return; }
    rdv.ask = null; rdv.list = Math.max(0, k - 1); rdvRender(false);
  };
  no.onclick = () => { rdv.ask = null; rdvRender(); };
  row.append(y, no); box.append(row, err);
  return box;
}
// One entry: its title and its readings, checked against the recordings as they're typed.
function rdvEntryEditor(box, s, k, j) {
  const it = j >= 0 ? s.items[j] : { title: "", readings: [] };
  const t = dvEl("input", "dv-input"), rd = dvEl("input", "dv-input");
  t.value = it.title; t.placeholder = "Title, like The Prodigal Son";
  rd.value = it.readings.join("; "); rd.placeholder = "Readings, like Luke 15 or Psalm 23; Psalm 103";
  const lt = dvEl("div", "k", "Title"), lr = dvEl("div", "k", "Readings");
  const chk = dvEl("div", "rdv-says"), err = dvEl("div", "ederr hidden"), row = dvEl("div", "edrow");
  const paint = () => { const says = rdvSays(rdvRefs(rd.value)); chk.textContent = rd.value.trim() ? says.text : ""; chk.className = "rdv-says rdv-" + says.cls; err.classList.add("hidden"); };
  rd.oninput = paint; t.oninput = () => err.classList.add("hidden");
  const ok = dvEl("button", "btn primary", "Save"), no = dvEl("button", "btn", "Cancel");
  const fail = (why) => { err.textContent = why; err.classList.remove("hidden"); ok.disabled = false; ok.textContent = "Save"; };
  ok.onclick = async () => {
    const title = t.value.trim().replace(/\s+/g, " "), refs = rdvRefs(rd.value);
    if (!title) return fail("Give it a title.");
    if (s.items.some((x, i) => i !== j && x.title === title)) return fail(`${s.title} already has ${title}.`);
    const says = rdvSays(refs);
    if (says.cls === "bad") return fail(says.text);
    ok.disabled = true; ok.textContent = "Saving…";
    const next = rdvCopy(), e = { title, readings: refs };
    if (!next[k]) next[k] = { title: s.title, items: [] };
    if (j >= 0) next[k].items[j] = e; else next[k].items.push(e);
    const why = await rdvWrite(next);
    if (why) return fail(why);
    rdv.edit = j >= 0 ? null : "new"; rdvRender();   // after adding one, the next is ready to write
  };
  no.onclick = () => { rdv.edit = null; rdvRender(); };
  for (const el of [t, rd]) el.onkeydown = (e) => { if (e.key === "Escape") { e.preventDefault(); no.onclick(); } if (e.key === "Enter") { e.preventDefault(); ok.onclick(); } };
  row.append(ok, no);
  if (j >= 0) {
    const move = (to) => { const next = rdvCopy(); next[k].items.splice(to, 0, next[k].items.splice(j, 1)[0]); rdvWrite(next).then((why) => { if (why) return fail(why); rdv.edit = to; rdvRender(); }); };
    if (j > 0) { const a = dvEl("a", "mlink", "Move up"); a.onclick = () => move(j - 1); row.append(a); }
    if (j < s.items.length - 1) { const a = dvEl("a", "mlink", "Move down"); a.onclick = () => move(j + 1); row.append(a); }
    const rm = dvEl("a", "rm", "Remove");
    rm.onclick = async () => { const next = rdvCopy(); next[k].items.splice(j, 1); const why = await rdvWrite(next); if (why) return fail(why); rdv.edit = null; rdvRender(); };
    row.append(rm);
  }
  row.append(Object.assign(dvEl("span", "tip"), { innerHTML: "<kbd>Enter</kbd> saves · <kbd>Esc</kbd> cancels" }));
  box.classList.add("editing");
  box.append(lt, t, lr, rd, chk, err, row); paint();
  setTimeout(() => (j >= 0 ? rd : t).focus(), 0);
}

$("rdDirector").onclick = () => { if (!RD.running) openReadingsDirector(); };
