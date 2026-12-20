/* ---------- the director's view of a reading cartridge: its days, the lists that open its shelf, and itself ----------
   Same screen and look as a recorded cartridge's director's view (director-view.js), its own sheets. It changes
   Source/plan.tsv (the days: Readings.planText), Source/lists.tsv (Readings.listsText) and cartridge.json's "seek",
   keeps the earlier file in Source › Older versions, and never touches a recording. What's typed is checked against
   the recordings as it's typed, and a change that would leave the plan needing a fix isn't saved. */
const rdv = { view: "plan", tab: "books", per: 0, fresh: null, list: 0, edit: null, ask: null, busy: false, back: "", L: null, P: null,
  llm: { kind: "questions", scope: "per", want: "", answer: "" } };

async function openReadingsDirector() {
  if (!RD.r) { try { await rdResolve(); } catch (e) { toast(e.message || String(e)); return showReadings(); } }   // its files aren't all there: Finish says what's missing
  await rdCheckFiles();
  rdv.L = Readings.groupLists(RD.text.lists); rdv.P = Readings.parsePlan(RD.text.plan);
  rdv.list = Math.min(rdv.list, Math.max(0, rdv.L.sections.length - 1)); rdv.edit = null; rdv.ask = null;
  rdv.per = Math.min(rdv.per, Math.max(0, rdvPeriods().length - 1));
  rdv.view = "built";   // the cartridge's own page opens on its map (outline.js)
  show("director");
  rdvRender(false);
}
async function rdvLeave() {
  if (rdv.busy) return;
  await showReadings();
}
const rdvShelf = () => (RD.cart.readings && RD.cart.readings.shelfWord) || "Books";
function rdvRender(keepScroll = true) {
  const y = window.scrollY;
  rdvState(); rdvRail();
  if (rdv.view === "built") rdvBuiltSheet(); else if (rdv.view === "browse") rdvBrowse(); else if (rdv.view === "plan") rdvPlanSheet(); else if (rdv.view === "help") hpSheet(); else if (rdv.view === "cart") rdvCartSheet(); else if (rdv.view === "llm") rdvLlmSheet(); else if (rdv.view === "pics") picSheet(rdvPicCtx()); else rdvSheet();
  $("dvSheet").classList.toggle("settings", rdv.view === "cart");
  olGuide();
  if (keepScroll) window.scrollTo(0, y);
}

/* ---------- what an entry plays ---------- */
const rdvRefs = (s) => String(s).split(";").map((x) => x.trim()).filter(Boolean);
function rdvPlace(refs) {   // { ids, bad, miss, secs }
  const p = RD.r.place(refs), done = rdDone();
  return Object.assign(p, { secs: p.ids.reduce((a, id) => a + ((done[id] && done[id].seconds) || 0), 0) });
}
function rdvSays(refs) {   // one line: what it plays, or what's wrong
  if (!refs.length) return { cls: "bad", text: "Write the readings, like Emma 3 or Emma 1-2; Persuasion 4." };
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
// The one next step, on top: a fix the plan needs, then recordings not finished, then changes the phones don't have.
// What it says is kept for Home's card (outline.js).
async function rdvState() {
  const finish = async () => { if (rdv.busy || RD.running) return; await rdvLeave(); rdStart(); };
  const errs = (RD.r && RD.r.errors) || [];
  if (errs.length) return olBar(`${errs.length} ${errs.length === 1 ? "line of the plan needs" : "lines of the plan need"} a fix`, { buttons: [{ text: "Show them", go: () => { rdv.view = "plan"; rdv.edit = null; rdv.ask = null; rdvRender(false); } }], next: "Fix the plan" });
  const c = RD.log ? rdCounts() : null, counted = c ? `${fmtN(c.done.length)} of ${fmtN(c.all.length)} recordings finished` : "";
  if (c && c.left.length) return olBar(counted, { buttons: [{ text: "Finish and pack", go: finish }], next: `Finish ${fmtN(c.left.length)} ${c.left.length === 1 ? "recording" : "recordings"}` });
  const copy = await editionInfo(state.root);
  if (copy.current && copy.last.signature === rdMadeOf()) return olBar(`✓ ${counted} · ${copy.last.count} tracks in the cartridge`, { cls: "ok" });
  olBar(`${counted ? counted + " · " : ""}changes not in the cartridge yet`, { buttons: [{ text: "Update the cartridge", go: finish }], next: "Update the cartridge" });
}

// The Pictures page (pictures-studio.js) for this cartridge: one picture for each book, as the shelf names them.
function rdvPicCtx() {
  return { title: RD.cart.title, unit: "book", units: "books",
    label: name=>{const b=RD.r.books.find(x=>x.name===name);return RD.cart.readings.catalog?.books?.[b?.n]?.title || (RD.cart.readings.chapters && b===RD.r.books[0]?RD.cart.title:name);},
    names: () => RD.r.books.filter((b) => RD.r.recordings.some((x) => x.b === b)).map((b) => b.name),
    render: () => rdvRender(), saved: (t) => { RD.text.pictures = t; }, busy: (on) => { rdv.busy = on; } };
}

/* ---------- the rail: every list ---------- */
function rdvViews() {
  const ds = Readings.doorsOf(RD.cart);
  return ds.length === 2 ? ds : ["lists", "books"].map(id => ({ id, ...Readings.DOOR[id] }));
}
function rdvOpenBrowse(id) {
  rdv.tab = id;
  rdv.view = "browse";
  rdv.edit = rdv.ask = null;
  rdvRender(false);
  window.scrollTo(0, 0);
}
function rdvLayout() {
  rdv.view = "cart"; rdv.edit = "doors"; rdv.ask = null;
  rdvRender(false);
  $("dvSheet").querySelector(".rdv-layout")?.scrollIntoView?.({ block: "center" });
}
function rdvBrowse() {
  const sh = $("dvSheet"), views = rdvViews(), lists = rdv.tab === "lists";
  sh.replaceChildren(dvEl("h1", "", rdvShelf()));
  const bar = dvEl("div", "rdv-switch");
  for (const d of views) {
    const btn = dvEl("button", "", d.title);
    btn.setAttribute("aria-pressed", String(d.id === rdv.tab));
    btn.onclick = () => rdvOpenBrowse(d.id);
    bar.append(btn);
  }
  sh.append(bar);
  const groups = lists ? rdv.L.sections : Readings.bookSections(RD.cart, RD.r);
  const total = groups.reduce((n, g) => n + g.items.length, 0);
  sh.append(dvEl("p", "guide", lists
    ? "Choose a list to edit its readings. Changes here leave the daily plan and book order intact."
    : "Open a book to preview or edit chapters. The reading plan keeps its own order."));
  const tools = dvEl("div", "rdv-tools");
  const layout = dvEl("button", "btn", "Edit tab layout");
  layout.onclick = rdvLayout;
  if (lists) {
    tools.append(bookButton("Earlier versions",bookHistory));
    const add = dvEl("button", "btn primary", "New list");
    add.onclick = rdvNewList;
    tools.append(add);
  } else {
    tools.append(bookButton("+ New book", () => bookEditor(), true),bookButton("Earlier versions",bookHistory));
    const search = dvEl("input", "dv-input");
    search.type = "search"; search.placeholder = "Find a book"; search.setAttribute("aria-label", search.placeholder);
    tools.append(search);
    search.oninput = () => {
      const q = search.value.trim().toLowerCase();
      let found = 0;
      for (const section of sh.querySelectorAll(".rdv-section")) {
        let count = 0;
        for (const book of section.querySelectorAll("details")) {
          book.hidden = !book.dataset.title.includes(q);
          if (!book.hidden) count++;
        }
        section.hidden = !count; found += count;
      }
      empty.hidden = !!found;
    };
  }
  tools.append(layout); sh.append(tools);
  const empty = dvEl("p", "meta", lists ? "Create a list to group readings from different books." : total ? "No matching books." : "No book recordings found.");
  empty.hidden = lists ? !!groups.length : !!total; sh.append(empty);
  if (lists) {
    for (const [k, g] of groups.entries()) {
      const link = dvEl("button", "rdv-entry");
      link.append(dvEl("span", "", g.title || "New list"), dvEl("span", "", g.items.length + (g.items.length === 1 ? " reading ›" : " readings ›")));
      link.onclick = () => { rdv.list = k; rdv.view = "list"; rdvRender(false); window.scrollTo(0, 0); };
      sh.append(link);
    }
    return;
  }
  const tracks = new Map(RD.r.tracks.map(t => [t.id, t]));
  for (const group of groups) {
    const sec = dvEl("section", "rdv-section");
    sec.append(dvEl("h2", "", group.title || "Books"));
    for (const b of group.items) {
      const book = dvEl("details"), head = dvEl("summary", "rdv-entry");
      book.dataset.title = b.title.toLowerCase();
      const chapters = new Set(b.tracks.map(id => tracks.get(id).rec.ch)).size;
      head.append(dvEl("span", "", b.title), dvEl("span", "", chapters + (chapters === 1 ? " chapter" : " chapters")));
      book.append(head);
      const sourceBook = tracks.get(b.tracks[0]).b;
      const hidden = RD.cart.readings.catalog?.books?.[sourceBook.n]?.hidden;
      if (hidden) head.append(dvEl("span","meta","Off shelf"));
      book.append(bookButton("Edit book", () => bookEditor(sourceBook)));
      book.append(bookButton("Preview chapters", () => bookEditor(sourceBook,true)));
      if (b.note) book.append(dvEl("p", "meta", b.note));
      book.ontoggle = () => {
        if (!book.open || book.querySelector("ul")) return;
        const list = dvEl("ul");
        for (const id of b.tracks) list.append(dvEl("li", "", tracks.get(id).title));
        book.append(list);
      };
      sec.append(book);
    }
    sh.append(sec);
  }
}
function rdvNewList() {
  rdv.view = "list"; rdv.L.sections.push({ title: "", items: [] });
  rdv.list = rdv.L.sections.length - 1; rdv.edit = "name"; rdv.ask = null; rdvRender(false);
  window.scrollTo(0, 0);
}

function rdvRail() {
  const rail = $("dvRail"); rail.innerHTML = "";
  const go = (view, set) => () => { rdv.view = view; set(); rdv.edit = null; rdv.ask = null; rdvRender(false); window.scrollTo(0, 0); };
  olTop(rail, rdv.view, { built: go("built", () => {}), cart: go("cart", () => {}), pics: go("pics", () => { PIC.edit = null; }) });
  const browse = dvEl("div", "grp");
  browse.append(olHead(rdvShelf(), "listen in any order"));
  for (const d of rdvViews()) {
    const row = olRow(d.title, rdv.view === "browse" && rdv.tab === d.id, () => rdvOpenBrowse(d.id));
    row.append(dvEl("span", "lab", String(d.id === "lists" ? rdv.L.sections.length : new Set(RD.r.recordings.map(x => x.b)).size)));
    row.classList.add("rdv-link");
    browse.append(row);
  }
  rail.append(browse);
  const yr = dvEl("details", "grp rdv-fold");
  yr.open = rdv.view === "plan" || rdvPeriods().length <= 4;
  yr.append(dvEl("summary", "", "Reading plan · " + rdv.P.length + " " + (rdv.P.length === 1 ? T.step : T.steps)));
  rdvPeriods().forEach((p, k) => {
    const r = dvEl("div", "srow" + (rdv.view === "plan" && k === rdv.per ? " on" : "")), dot = rdvPerDot(p);
    r.append(dvEl("i", "dot" + (dot ? " d-" + dot : "")), dvEl("span", "lab", p.from > p.to ? "0" : `${p.from + 1}–${p.to + 1}`), dvEl("span", "th", p.name || `${W.group} ${k + 1}`));
    r.onclick = go("plan", () => (rdv.per = k));
    yr.append(r);
  });
  if (!rdv.P.length && !rdvPeriods().length) { const r = dvEl("div", "srow plain"); r.style.cursor = "default"; r.append(dvEl("i"), dvEl("span", "th", `No ${T.steps} yet`)); yr.append(r); }
  const addP = dvEl("a", "add", `+ New ${T.group}`);
  addP.onclick = () => { rdv.view = "plan"; rdv.fresh = { name: "" }; rdv.per = rdvPeriods().length; rdv.edit = "pname"; rdv.ask = null; rdvRender(false); };
  yr.append(addP); rail.append(yr);
  const box = dvEl("details", "grp rdv-fold");
  box.open = rdv.view === "list";
  box.append(dvEl("summary", "", "Edit lists"));
  rdv.L.sections.forEach((s, k) => {
    const r = dvEl("div", "srow" + (rdv.view === "list" && k === rdv.list ? " on" : ""));
    r.append(dvEl("i", "dot" + (rdvDot(s) ? " d-" + rdvDot(s) : "")), dvEl("span", "lab", String(s.items.length)), dvEl("span", "th", s.title || "New list"));
    r.onclick = go("list", () => (rdv.list = k));
    box.append(r);
  });
  const add = dvEl("a", "add", "+ New list");
  add.onclick = rdvNewList;
  box.append(add); rail.append(box);
  olFoot(rail, rdv.view === "llm" ? "bring" : rdv.view, { bring: go("llm", () => {}), help: go("help", () => {}) });
  const lg = dvEl("div", "legend");
  for (const [c, t] of [["fin", "Everything plays"], ["half", "Some not recorded yet"], ["redo", "Needs a fix"]]) { const s = dvEl("span"); s.append(dvEl("i", "dot d-" + c), document.createTextNode(t)); lg.append(s); }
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
    rdvLine(b, s.title, "Its heading on the shelf, like Favourites or Short ones." + (s.items.length ? "" : " A list is saved with its first entry."), async (v) => {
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
  rd.value = it.readings.join("; "); rd.placeholder = "Readings, like Emma 3 or Emma 1-2; Persuasion 4";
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

/* ---------- the days: one period at a time ---------- */
// The periods as the rail shows them, with a new one being named (rdv.fresh) at the end until its first day is saved.
function rdvPeriods() { const ps = Readings.periods(rdv.P); if (rdv.fresh) ps.push({ name: rdv.fresh.name, from: rdv.P.length, to: rdv.P.length - 1, fresh: true }); return ps; }
const rdvDayErr = (n) => RD.r.errors.filter((e) => e.startsWith(`Day ${n}:`)).map((e) => e.slice(`Day ${n}:`.length).trim());
function rdvPerDot(p) {
  if (p.from > p.to) return "";
  for (let k = p.from; k <= p.to; k++) if (rdvDayErr(k + 1).length) return "redo";
  return "fin";
}
function rdvDaySays(n) {   // a saved day: what it plays, from the resolved plan, or what needs a fix
  const err = rdvDayErr(n);
  if (err.length) return { cls: "bad", text: err.join(" ") };
  const d = RD.r.days[n - 1], done = rdDone(); if (!d) return { cls: "bad", text: "Not read yet." };
  const titles = d.tracks.map((id) => (RD.r.tracks.find((t) => t.id === id) || { title: id }).title), secs = d.tracks.reduce((a, id) => a + ((done[id] && done[id].seconds) || 0), 0);
  const plays = titles.length > 4 ? `${titles.slice(0, 3).join(", ")} and ${titles.length - 3} more` : titles.join(", ");
  return { cls: "ok", text: `Plays ${plays}${secs ? `, ${hm(secs)}` : ""}.` };
}
// The plan as it'd be after a change: read again with every recording first, and saved only if it needs no new fix.
async function rdvWritePlan(days) {
  if (rdv.busy) return "Still saving the last change.";
  const path = RD.cart.readings.plan, text = Readings.planText(days, Readings.planHead(RD.text.plan));
  if (text === RD.text.plan) return "";
  let trial;
  try { trial = Readings.resolve(RD.cart, Object.assign({}, RD.text, { plan: text }), RD.files); } catch (e) { return `That can't be read: ${e.message || e}`; }
  const fresh = trial.errors.filter((e) => !RD.r.errors.includes(e));
  if (fresh.length) return fresh.slice(0, 3).join(" ") + (fresh.length > 3 ? ` And ${fresh.length - 3} more.` : "");
  rdv.busy = true;
  try {
    let before = null; try { before = await rdText(path); } catch (e) { /* a new plan */ }
    if (before != null) await writeFile(`Source/Older versions/plan ${dvStamp()}.tsv`, before);
    await writeFile(path, text);
    RD.text.plan = text; RD.r = trial; rdv.P = Readings.parsePlan(text);
    toast("Saved. The earlier plan is kept in Source › Older versions.");
    return "";
  } catch (e) { return `Couldn't save: ${e.message || e}`; }
  finally { rdv.busy = false; }
}
const rdvPlanCopy = () => rdv.P.map((d) => ({ part: d.part, readings: d.readings.slice(), question: d.question }));

function rdvPlanSheet() {
  const sh = $("dvSheet"); sh.innerHTML = "";
  sh.append(bookButton("Earlier versions",bookHistory));
  const ps = rdvPeriods();
  if (!ps.length) {
    sh.append(dvEl("div", "eyebrow", `The ${T.steps}`));
    sh.append(dvEl("h1", "", `No ${T.steps} yet`));
    sh.append(dvEl("p", "meta", `Each ${T.step} plays its readings in order, then asks one question to carry. One ${T.step} opens at a time on the phone. ${W.groups} gather the ${T.steps} under a name, like Early World. Start with the first ${T.group}.`));
    const b = dvEl("button", "btn primary", `Start the first ${T.group}`); b.style.marginTop = "18px";
    b.onclick = () => { rdv.fresh = { name: "" }; rdv.per = 0; rdv.edit = "pname"; rdvRender(false); };
    sh.append(b);
    return;
  }
  const k = Math.min(rdv.per, ps.length - 1), p = ps[k], last = k === ps.length - 1;
  sh.append(dvEl("div", "eyebrow", `${W.group} ${k + 1} of ${ps.length}${p.from <= p.to ? ` · ${W.steps} ${p.from + 1} to ${p.to + 1}` : ""}`));
  // its name: every day in it carries the name, so renaming writes each of them
  const hr = dvEl("div", "headrow");
  if (rdv.edit === "pname") {
    const b = dvEl("div", "piece"); hr.append(b);
    rdvLine(b, p.name, `Its name over its ${T.steps}, like Early World.` + (p.fresh ? ` It's saved with its first ${T.step}.` : ` A name the same as the ${T.group} before it joins the two.`), async (v) => {
      v = v.trim().replace(/\s+/g, " ");
      if (!v) return "Give it a name.";
      if (p.fresh) { rdv.fresh.name = v; rdv.edit = "new"; return ""; }
      const next = rdvPlanCopy(); for (let i = p.from; i <= p.to; i++) next[i].part = v;
      const why = await rdvWritePlan(next); if (!why) { rdv.edit = null; rdv.per = Math.min(k, Readings.periods(rdv.P).length - 1); } return why;
    }, () => { if (p.fresh) { rdv.fresh = null; rdv.per = Math.max(0, k - 1); } rdv.edit = null; });
  } else { const h = dvEl("h1", "", p.name || `${W.group} ${k + 1}`); const e = dvEl("a", "rn", "Rename"); e.onclick = () => { rdv.edit = "pname"; rdv.ask = null; rdvRender(); }; h.append(e); hr.append(h); }
  sh.append(hr);
  const n = p.to - p.from + 1, fix = [...Array(Math.max(0, n)).keys()].filter((i) => rdvDayErr(p.from + i + 1).length).length;
  const secs = [...Array(Math.max(0, n)).keys()].reduce((a, i) => { const d = RD.r.days[p.from + i], done = rdDone(); return a + (d ? d.tracks.reduce((x, id) => x + ((done[id] && done[id].seconds) || 0), 0) : 0); }, 0);
  sh.append(dvEl("p", "meta", n > 0 ? `${n} ${n === 1 ? T.step : T.steps}${secs ? ` · about ${hm(secs)} in all` : ""} · ${fix ? `${fix} to fix` : "every one plays"}` : `No ${T.steps} yet`));
  if (rdv.ask && rdv.ask.split > p.from && rdv.ask.split <= p.to) sh.append(rdvAskSplit(p, rdv.ask.split));
  const sec = dvSection(sh, W.steps, true, `One a ${T.step}: its readings in order, then a question to carry`);
  const rows = dvRows(sec);
  for (let i = p.from; i <= p.to; i++) {
    const d = rdv.P[i], r = dvEl("div", "r");
    if (rdv.edit === i) { r.classList.add("open"); r.style.gridTemplateColumns = "1fr"; const b = dvEl("div", "rbox"); r.append(b); rdvDayEditor(b, i, p); rows.append(r); continue; }
    const says = rdvDaySays(i + 1);
    r.append(dvEl("div", "k", `${W.step} ${i + 1}`));
    const v = dvEl("div", "v"); v.append(document.createTextNode(d.readings.join("; ")));
    v.append(dvEl("div", "rdv-says rdv-" + says.cls, says.text));
    v.append(d.question ? dvEl("div", "rdv-q", d.question) : dvEl("div", "rdv-q none", "No question"));
    r.append(v);
    const e = dvEl("a", "e", "Edit"); e.onclick = () => { rdv.edit = i; rdv.ask = null; rdvRender(); }; r.append(e);
    rows.append(r);
  }
  if (rdv.edit === "new") { const r = dvEl("div", "r open"); r.style.gridTemplateColumns = "1fr"; const b = dvEl("div", "rbox"); r.append(b); rdvDayEditor(b, -1, p); rows.append(r); }
  else if (last && p.name) { const a = dvEl("a", "add", `+ Add ${W.step} ${rdv.P.length + 1}`); a.onclick = () => { rdv.edit = "new"; rdv.ask = null; rdvRender(); }; sec.append(a); }
  if (!last) sec.append(dvEl("p", "meta", `New ${T.steps} go at the end, after the last ${T.group}, so every phone keeps its place.`));
}
// One day: its readings, checked as they're typed, and its question. i = -1 for a new day at the end.
function rdvDayEditor(box, i, p) {
  const d = i >= 0 ? rdv.P[i] : { part: p.name, readings: [], question: "" }, n = i >= 0 ? i + 1 : rdv.P.length + 1;
  const rd = dvEl("input", "dv-input"), q = dvEl("input", "dv-input");
  rd.value = d.readings.join("; "); rd.placeholder = "Readings, like Emma 1-2; Persuasion 4";
  q.value = d.question; q.placeholder = "A question to carry, like What would you have done in their place?";
  const chk = dvEl("div", "rdv-says"), err = dvEl("div", "ederr hidden"), row = dvEl("div", "edrow");
  const paint = () => { const says = rdvSays(rdvRefs(rd.value)); chk.textContent = rd.value.trim() ? says.text : ""; chk.className = "rdv-says rdv-" + says.cls; err.classList.add("hidden"); };
  rd.oninput = paint; q.oninput = () => err.classList.add("hidden");
  const ok = dvEl("button", "btn primary", "Save"), no = dvEl("button", "btn", "Cancel");
  const fail = (why) => { err.textContent = why; err.classList.remove("hidden"); ok.disabled = false; ok.textContent = "Save"; };
  ok.onclick = async () => {
    const refs = rdvRefs(rd.value);
    if (!refs.length) return fail(`Write the ${T.step}'s readings, like Emma 1-2; Persuasion 4.`);
    const says = rdvSays(refs); if (says.cls === "bad") return fail(says.text);
    ok.disabled = true; ok.textContent = "Saving…";
    const next = rdvPlanCopy(), e = { part: i >= 0 ? d.part : p.name, readings: refs, question: q.value };
    if (i >= 0) next[i] = e; else next.push(e);
    const why = await rdvWritePlan(next);
    if (why) return fail(why);
    if (i < 0 && rdv.fresh) { rdv.fresh = null; rdv.per = Readings.periods(rdv.P).length - 1; }
    rdv.edit = i >= 0 ? null : "new"; rdvRender();   // after adding one, the next is ready to write
  };
  no.onclick = () => { rdv.edit = null; rdvRender(); };
  for (const el of [rd, q]) el.onkeydown = (e) => { if (e.key === "Escape") { e.preventDefault(); no.onclick(); } if (e.key === "Enter") { e.preventDefault(); ok.onclick(); } };
  row.append(ok, no);
  if (i > p.from) {   // split the period here: this day and the rest of the period start a new one
    const a = dvEl("a", "mlink", `Start a new ${T.group} here`);
    a.onclick = () => { rdv.ask = { split: i }; rdv.edit = null; rdvRender(); };
    row.append(a);
  }
  if(i>=0 && i<rdv.P.length-1) box.append(dvEl("p","meta","Change the readings here. Only the last day can be removed so later days keep their numbers."));
  if (i >= 0 && i === rdv.P.length - 1) {   // only the last day can go: the days after any other would change number
    const rm = dvEl("a", "rm", "Remove");
    rm.onclick = async () => { const next = rdvPlanCopy(); next.pop(); const why = await rdvWritePlan(next); if (why) return fail(why); rdv.edit = null; rdv.per = Math.min(rdv.per, Readings.periods(rdv.P).length - 1); rdvRender(); };
    row.append(rm);
  }
  row.append(Object.assign(dvEl("span", "tip"), { innerHTML: "<kbd>Enter</kbd> saves · <kbd>Esc</kbd> cancels" }));
  box.classList.add("editing");
  box.append(dvEl("div", "k", `${W.step} ${n}: readings`), rd, chk, dvEl("div", "k", "Question for afterwards (optional)"), q, err, row); paint();
  setTimeout(() => rd.focus(), 0);
}

function rdvAskSplit(p, at) {
  const box = dvEl("div", "askbox piece");
  box.append(dvEl("p", "", `${W.step} ${at + 1} to ${p.to + 1} become a new ${T.group}. What's it called?`));
  const b = dvEl("div"); box.append(b);
  rdvLine(b, "", `Its name over its ${T.steps}`, async (v) => {
    v = v.trim().replace(/\s+/g, " ");
    if (!v) return "Give it a name.";
    if (v === p.name) return `That's the name it has now. Give the new ${T.group} its own.`;
    const next = rdvPlanCopy(); for (let i = at; i <= p.to; i++) next[i].part = v;
    const why = await rdvWritePlan(next); if (why) return why;
    rdv.ask = null; rdv.edit = null; rdv.per = Readings.periods(rdv.P).findIndex((x) => x.from === at); return "";
  }, () => { rdv.ask = null; });
  return box;
}

/* ---------- the cartridge itself ---------- */
// This cartridge: the phone beside the plan, by period, and the lists on the shelf (outline.js). Each opens its own
// page, where what's typed is checked against the recordings.
// The phone on the cartridge page, as Verger itself (outline.js olVerger): the plan and the shelf as packing would make
// them, with each finished chapter's MP3 and the pictures read from the folder only when Verger asks for them.
async function rdvVerger() {
  // Every book and day shows, recorded or not; only finished pieces have sound, so the rest read "Not recorded yet".
  const done = rdDone(), all = Object.assign(Object.fromEntries(RD.r.tracks.map((t) => [t.id, { seconds: 0 }])), done);
  const man = JSON.parse(JSON.stringify(Readings.manifest(RD.cart, RD.r, all))), files = new Map(), byId = {};
  for (const rec of RD.r.recordings) if (rdIsDone(rec)) for (const p of RD.log.recordings[rec.key].pieces) byId[p.id] = p;
  const home = await rdOut();
  const rawOf = new Map(RD.r.tracks.filter((t) => t.rec && t.rec.pieces && t.rec.pieces.length === 1 && t.rec.file).map((t) => [t.id, t.rec.file]));
  for (const t of man.tracks) {   // finished: its MP3; recorded but not finished (and not split): the recording as it is
    const p = byId[t.id], f = rawOf.get(t.id);
    if (p) files.set(t.src, () => olFileAt(p.place.join("/"), home));
    else if (f) files.set(t.src, () => (f.handle ? f.handle.getFile() : olFileAt(f.path)));
  }
  await picPreview(man, files, bookPictures());
  return { manifest: man, files };
}
function rdvBuiltSheet() {
  const sh = $("dvSheet"), books = new Set(RD.r.recordings.map((x) => x.b)).size, L = rdv.L.sections, n = rdv.P.length, per = rdvPeriods();
  const CHIP = { bad: ["Needs a fix", "bad"], warn: ["Not recorded yet", "warn"], ok: null };
  const go = (view, set) => () => { rdv.view = view; set(); rdv.edit = null; rdv.ask = null; rdvRender(false); window.scrollTo(0, 0); };
  const at = rdv.P.findIndex((d) => rdvSays(d.readings).cls !== "ok");
  const days = per.filter((p) => !p.fresh).map((p, k) => ({
    title: p.name || `${W.group} ${k + 1}`, count: `${fmtN(p.to - p.from + 1)} ${p.to === p.from ? T.step : T.steps}`, open: at >= p.from && at <= p.to,
    items: rdv.P.slice(p.from, p.to + 1).map((d, j) => { const says = rdvSays(d.readings), c = CHIP[says.cls];
      const titles = RD.cart.readings.chapters && RD.r.days[p.from+j]?.tracks.map(id => RD.r.tracks.find(t => t.id === id)?.title);
      return { title: titles?.join(" · ") || d.readings.join("; ") || "No readings yet", sub: `${W.step} ${p.from + j + 1}${d.question ? ` · ${d.question}` : ""}`,
        chip: c ? { text: c[0], cls: c[1] } : null, open: go("plan", () => (rdv.per = k)) }; }),
  }));
  const lists = L.map((s2, k) => ({ title: s2.title || "New list", count: `${s2.items.length} ${s2.items.length === 1 ? "reading" : "readings"}`, open: k === 0,
    items: s2.items.map((it) => { const says = rdvSays(it.readings), c = CHIP[says.cls];
      return { title: it.title, sub: it.readings.join("; "), chip: c ? { text: c[0], cls: c[1] } : null, open: go("list", () => (rdv.list = k)) }; }) }));
  const shelf = rdvShelf(), ds = Readings.doorsOf(RD.cart), first = rdv.P[0];
  const tabs = ["Today", W.steps, shelf, "Cartridges"];
  const doorBar = L.length && ds.length > 1 ? `<div class="ph-doors">${ds.map((d, k) => `<span class="${k === 0 ? "on" : ""}">${phEsc(d.title)}</span>`).join("")}</div>` : "";
  const firstN = first ? first.readings.length : 0;
  const draw = (tab) => tab === "Today" ? olPhToday(RD.cart.title, `${W.step} 1`, first ? first.readings.join(", ") || "No readings yet" : "No readings yet", first && first.question ? first.question : `${fmtN(firstN)} ${firstN === 1 ? "reading" : "readings"} today`)
    : tab === W.steps ? olPhList(RD.cart.title, W.steps, per.filter((p) => !p.fresh).map((p, k) => ({ t: p.name || `${W.group} ${k + 1}`,
      rows: rdv.P.slice(p.from, p.to + 1).map((d, j) => [`${W.step} ${p.from + j + 1} · ${d.readings.join(", ")}`, k === 0 && j === 0 ? "Today" : "", k === 0 && j === 0 ? "on" : ""]) })))
    : tab === shelf ? olPhList(RD.cart.title, shelf, (ds.length > 1 && ds[0].id === "books" || !L.length)
        ? [{ t: "Every book", rows: Readings.bookSections(RD.cart,RD.r,new Set(RD.r.tracks.map(t=>t.id))).flatMap(s=>s.items.map(b=>[b.title,""])) }]
        : [{ t: "", rows: L.map((s2) => [s2.title || "New list", `${s2.items.length}`]) }], doorBar)
    : olPhCarts(RD.cart.title);
  olPage(sh, {
    kind: "Reading plan",
    title: RD.cart.title,
    line: `${fmtN(n)} ${n === 1 ? T.step : T.steps} in the plan. Browse ${fmtN(books)} books in any order on the ${shelf} tab.`,
    phone: { tabs, on: "Today", draw }, verger: rdvVerger,
    places: [
      { key: "path", name: "Reading plan", how: `One ${T.step} at a time`, groups: n ? days : null, empty: `No ${T.steps} yet.`,
        start: { text: `+ New ${T.group}`, go: () => { rdv.view = "plan"; rdv.fresh = { name: "" }; rdv.per = rdvPeriods().length; rdv.edit = "pname"; rdv.ask = null; rdvRender(false); } },
        adds: [{ text: `+ New ${T.group}`, go: () => { rdv.view = "plan"; rdv.fresh = { name: "" }; rdv.per = rdvPeriods().length; rdv.edit = "pname"; rdv.ask = null; rdvRender(false); } }],
        open: go("plan", () => (rdv.per = 0)) },
      { key: "shelf", name: rdvViews().find(d => d.id === "lists").title, how: shelf, groups: L.length ? lists : null, empty: "Group favorite readings into a list.",
        start: { text: "+ New list", go: rdvNewList },
        adds: [{ text: "+ New list", go: rdvNewList }, { text: "Edit tab layout", go: rdvLayout }],
        open: () => rdvOpenBrowse("lists") },
    ],
    help: go("help", () => {}),
    ref: {
      made: [
        [`Each ${T.step} gives the listener`, `Its readings, each one recording of yours, played in order, then a question to carry when it has one.`],
        ["How it's made", "From recordings you already have, one file a chapter. Nothing new to record: Finish cleans each one once, then packs."],
        ["A list on the shelf", "Names and readings, like Emma 3. Each entry plays the same recordings as the books."]],
      change: [
        [`Change a ${T.step}'s readings`, `Open its ${T.group} under Reading plan, then Edit beside the ${T.step}.`],
        [`Add a ${T.group}`, `+ New ${T.group} under Reading plan.`],
        ["Add a list to the shelf", "+ New list under Edit lists."],
        ["Questions or a whole plan from an LLM", "Bring in from outside. Every line is checked against your recordings first."],
        ["Rename it, or how it moves", "Name and pace, at the top of the list."],
        ["Send it to the phones", "Finish and pack, or Update the cartridge, on the top bar. Then AirDrop the .verger.zip."]] },
  });
  const nav = dvEl("div", "rdv-switch");
  for (const d of rdvViews()) {
    const btn = dvEl("button", "", d.title);
    btn.onclick = () => rdvOpenBrowse(d.id);
    nav.append(btn);
  }
  sh.querySelector(".olp-main").prepend(nav);
}
function rdvCartSheet() {
  const sh = $("dvSheet"); sh.innerHTML = "";
  sh.append(dvEl("div", "eyebrow", "Name and pace"));
  const hr = dvEl("div", "headrow"); hr.append(dvEl("h1", "", RD.cart.title)); sh.append(hr);
  bookSettings(sh);
  const books = new Set(RD.r.recordings.map((x) => x.b)).size;
  sh.append(dvEl("p", "meta", `${rdv.P.length} ${rdv.P.length === 1 ? T.step : T.steps}, ${RD.cart.pace === "daily" ? "one per day" : "any pace"} · ${rdv.L.sections.length} ${rdv.L.sections.length === 1 ? "list" : "lists"} and ${books} books on the ${rdvShelf()} tab`));
  const sec = dvSection(sh, "On the phone", true, "How a listener moves through it"), rows = dvRows(sec);
  rows.append(rdvShelfRow());
  const SEEK = [["shelf", `Allowed in ${rdvShelf()} and after the first listen in ${W.steps}`],
    ["nowhere", "Heard straight through everywhere (finished steps can still be moved around)"], ["anywhere", "Free to move everywhere"]];
  const now = ["anywhere", "shelf", "nowhere"].includes(RD.cart.seek) ? RD.cart.seek : "shelf";
  const r = dvEl("div", "r" + (rdv.edit === "seek" ? " open" : "")); r.append(dvEl("div", "k", "Seeking and skipping"));
  const v = dvEl("div", "v"); r.append(v);
  if (rdv.edit !== "seek") {
    v.append(document.createTextNode(SEEK.find((x) => x[0] === now)[1]));
    v.append(dvEl("div", "rdv-q", "Listeners can always go back 15 seconds."));
    const e = dvEl("a", "e", "Edit"); e.onclick = () => { rdv.edit = "seek"; rdvRender(); }; r.append(e);
  } else {
    const b = dvEl("div", "rbox editing"), sel = dvEl("select"), err = dvEl("div", "ederr hidden"), row = dvEl("div", "edrow");
    for (const [val, t] of SEEK) { const o = dvEl("option", "", t); o.value = val; o.selected = val === now; sel.append(o); }
    const ok = dvEl("button", "btn primary", "Save"), no = dvEl("button", "btn", "Cancel");
    ok.onclick = async () => {
      if (rdv.busy) return;
      rdv.busy = true;
      try {
        const raw = JSON.parse(await rdText("cartridge.json"));
        await writeFile(`Source/Older versions/cartridge ${dvStamp()}.json`, JSON.stringify(raw, null, 2) + "\n");
        raw.seek = sel.value; await writeFile("cartridge.json", JSON.stringify(raw, null, 2) + "\n");
        RD.cart.seek = sel.value; rdv.edit = null;
      } catch (e) { err.textContent = `Couldn't save: ${e.message || e}`; err.classList.remove("hidden"); return; }
      finally { rdv.busy = false; }
      rdvRender();
    };
    no.onclick = () => { rdv.edit = null; rdvRender(); };
    row.append(ok, no); b.append(sel, err, row); v.append(b);
  }
  rows.append(r);
  rows.append(rdvDoorsRow());
}

// Which shelf it sits on among the cartridges on a phone: the one shelf box every kind has (outline.js olShelfPick).
function rdvShelfRow() {
  const r = dvEl("div", "r" + (rdv.edit === "shelf" ? " open" : "")); r.append(dvEl("div", "k", "Cartridge shelf"));
  const v = dvEl("div", "v"); r.append(v);
  if (rdv.edit !== "shelf") {
    if (RD.cart.shelf) v.textContent = RD.cart.shelf; else v.append(dvEl("span", "none", "No category on the Cartridges tab"));
    const e = dvEl("a", "e", RD.cart.shelf ? "Edit" : "Add"); e.onclick = () => { rdv.edit = "shelf"; rdvRender(); }; r.append(e);
    return r;
  }
  const b = dvEl("div", "rbox"); v.append(b);
  olShelfEditor(b, RD.cart.shelf || "", async (name) => {
    if (rdv.busy) return "Still saving the last change.";
    rdv.busy = true;
    try {
      const raw = JSON.parse(await rdText("cartridge.json"));
      await writeFile(`Source/Older versions/cartridge ${dvStamp()}.json`, JSON.stringify(raw, null, 2) + "\n");
      if (name) raw.shelf = name; else delete raw.shelf;
      await writeFile("cartridge.json", JSON.stringify(raw, null, 2) + "\n");
      if (name) RD.cart.shelf = name; else delete RD.cart.shelf;
    } catch (e) { return `Couldn't save: ${e.message || e}`; }
    finally { rdv.busy = false; }
  }, () => { rdv.edit = null; rdvRender(); });
  return r;
}
/* The shelf's doors: the lists and every book behind a two-way switch (either first), or one plain list; each door's
   name and the words it counts its rows in. Kept in cartridge.json as readings.doors (Readings.doorsOf reads it). */
function rdvDoorsRow() {
  const ds = Readings.doorsOf(RD.cart), door = (id) => ds.find((d) => d.id === id) || Readings.DOOR[id];
  const now = !ds.length ? "one" : ds[0].id === "books" ? "books" : "lists";
  const WAYS = [["lists", "Show selected readings first"], ["books", "Show all books first"], ["one", "One list with readings and books together"]];
  const r = dvEl("div", "r" + (rdv.edit === "doors" ? " open" : "")); r.append(dvEl("div", "k", `The ${rdvShelf()} tab`));
  const v = dvEl("div", "v"); r.append(v);
  if (rdv.edit !== "doors") {
    v.append(document.createTextNode(now === "one" ? WAYS[2][1] : ds.map(d => d.title).join(" · ")));
    v.append(dvEl("div", "rdv-q", "Verger shows a switch when both views have content and remembers the last one used. The reading plan stays separate."));
    const e = dvEl("a", "e", "Edit"); e.onclick = () => { rdv.edit = "doors"; rdvRender(); }; r.append(e);
  } else {
    const b = dvEl("div", "rbox editing"), sel = dvEl("select"), err = dvEl("div", "ederr hidden"), row = dvEl("div", "edrow");
    for (const [val, t] of WAYS) { const o = dvEl("option", "", t); o.value = val; o.selected = val === now; sel.append(o); }
    const field = (label, val) => { const l = dvEl("label", "edlabel", label), i = dvEl("input", "dv-input"); i.value = val; l.append(i); return [l, i]; };
    sel.setAttribute("aria-label", "How to display readings and books");
    const F = {}, labels = [];
    for (const [id, who] of [["lists", "Selected readings"], ["books", "All books"]]) {
      const d = door(id), [lt, t] = field(who + " label", d.title), [li, i] = field("Singular", d.item), [lm, m] = field("Plural", d.items);
      const more = dvEl("details", "rdv-words");
      more.append(dvEl("summary", "", "Change counting words"), li, lm);
      F[id] = { t, i, m, more }; labels.push(lt, more);
    }
    const names = () => { for (const l of labels) l.classList.toggle("hidden", sel.value === "one"); };
    sel.onchange = names; names();
    const ok = dvEl("button", "btn primary", "Save"), no = dvEl("button", "btn", "Cancel");
    ok.onclick = async () => {
      if (rdv.busy) return;
      const val = (x) => x.value.trim().replace(/\s+/g, " "), say = (m) => { err.textContent = m; err.classList.remove("hidden"); };
      const W2 = {}; for (const id of ["lists", "books"]) W2[id] = { title: val(F[id].t), item: val(F[id].i), items: val(F[id].m) };
      if (sel.value !== "one") {
        if (!W2.lists.title || !W2.books.title) return say("Give each view a name.");
        if (W2.lists.title.toLowerCase() === W2.books.title.toLowerCase()) return say("Give the two views different names.");
        for (const id of ["lists", "books"]) if (!W2[id].item || !W2[id].items) {
          F[id].more.open = true;
          return say(`Enter both counting words for ${W2[id].title}.`);
        }
        for (const id of ["lists", "books"]) if (Object.values(W2[id]).some(x => x.length > 30)) {
          F[id].more.open = true;
          return say("Keep each name and word to 30 letters or fewer, so it fits on a phone.");
        }
      }
      rdv.busy = true;
      try {
        const raw = JSON.parse(await rdText("cartridge.json"));
        await writeFile(`Source/Older versions/cartridge ${dvStamp()}.json`, JSON.stringify(raw, null, 2) + "\n");
        const R = (raw.readings = raw.readings || {}), had = Array.isArray(R.doors) ? R.doors : [];
        const keep = (holds) => ({ ...(had.find((d) => d && d.holds === holds) || {}), holds, ...W2[holds] });
        R.doors = sel.value === "one" ? false : sel.value === "books" ? [keep("books"), keep("lists")] : [keep("lists"), keep("books")];
        await writeFile("cartridge.json", JSON.stringify(raw, null, 2) + "\n");
        RD.cart.readings = { ...(RD.cart.readings || {}), doors: R.doors }; rdv.edit = null;
      } catch (e) { err.textContent = `Couldn't save: ${e.message || e}`; err.classList.remove("hidden"); return; }
      finally { rdv.busy = false; }
      rdvRender();
    };
    no.onclick = () => { rdv.edit = null; rdvRender(); };
    row.append(ok, no); b.classList.add("rdv-layout");
    b.append(sel, ...labels, err, row); v.append(b);
  }
  return r;
}

/* ---------- asking an LLM: copy a prompt, paste the answer back, every line checked before it's saved ---------- */
function rdvLlmOpts() {
  const ps = Readings.periods(rdv.P), p = ps[Math.min(rdv.per, ps.length - 1)] || { from: 0, to: rdv.P.length - 1 };
  const [from, to] = rdv.llm.scope === "all" ? [1, rdv.P.length] : [p.from + 1, p.to + 1];
  return { title: RD.cart.title, step: T.step, steps: T.steps, recorded: Readings.recordedText(RD.r.recordings), plan: rdv.P, from, to,
    want: rdv.llm.want.trim(), shelfWord: rdvShelf(), lists: rdv.L.sections.filter((x) => x.items.length).map((x) => x.title) };
}
// What the answer would do: { cls, text, apply } where apply() saves it (or says why it can't).
function rdvLlmCheck() {
  const kind = rdv.llm.kind, raw = rdv.llm.answer;
  if (!raw.trim()) return { cls: "", text: "" };
  const a = Readings.readAnswer(kind, raw, rdvLlmOpts());
  if (a.problems.length) return { cls: "bad", text: a.problems.slice(0, 4).join(" ") + (a.problems.length > 4 ? ` And ${a.problems.length - 4} more.` : "") + " Ask the LLM to fix those lines, or fix them here." };
  if (kind === "list") {
    const bad = [], later = [];
    for (const sct of a.sections) for (const it of sct.items) { const says = rdvSays(it.readings); if (says.cls === "bad") bad.push(`${it.title}: ${says.text}`); else if (says.cls === "warn") later.push(it.title); }
    if (bad.length) return { cls: "bad", text: bad.slice(0, 3).join(" ") + (bad.length > 3 ? ` And ${bad.length - 3} more.` : "") };
    return { cls: later.length ? "warn" : "ok", text: `${a.summary} ` + (later.length ? `Not recorded yet: ${later.join(", ")}. ${later.length === 1 ? "It shows" : "They show"} once recorded.` : "Every reading plays."), apply: async () => {
      const next = rdvCopy().filter((x) => !a.sections.some((n) => n.title === x.title)).concat(a.sections);
      const why = await rdvWrite(next); if (why) return why;
      rdv.view = "list"; rdv.list = Math.max(0, rdv.L.sections.findIndex((x) => x.title === a.sections[0].title)); return "";
    } };
  }
  let trial;
  try { trial = Readings.resolve(RD.cart, Object.assign({}, RD.text, { plan: Readings.planText(a.plan, Readings.planHead(RD.text.plan)) }), RD.files); }
  catch (e) { return { cls: "bad", text: `That can't be read: ${e.message || e}` }; }
  const fresh = trial.errors.filter((e) => !RD.r.errors.includes(e));
  if (fresh.length) return { cls: "bad", text: fresh.slice(0, 3).join(" ") + (fresh.length > 3 ? ` And ${fresh.length - 3} more.` : "") };
  return { cls: "ok", text: `${a.summary} Every reading plays.`, apply: async () => { const why = await rdvWritePlan(a.plan); if (why) return why; rdv.view = "plan"; return ""; } };
}
function rdvLlmSheet() {
  const sh = $("dvSheet"); sh.innerHTML = "";
  sh.append(dvEl("div", "eyebrow", "Bring in from outside"));
  const hr = dvEl("div", "headrow"); hr.append(dvEl("h1", "", "Write it with an LLM")); sh.append(hr);
  sh.append(dvEl("p", "meta", "Copy the prompt into Claude or any LLM, then paste its answer here. Every line is checked against your recordings, and nothing is saved until you press Use it. The earlier file is kept in Source › Older versions."));
  const L = rdv.llm, sec = dvSection(sh, "The prompt", true, "What to ask for"), box = dvEl("div", "rbox editing rdv-llm"); sec.append(box);
  const kind = dvEl("select"); for (const [v, t] of [["questions", `Questions for the ${T.steps}`], ["plan", `The whole plan: every ${T.step}, its readings and parts`], ["list", `A list for the ${rdvShelf()} tab`]]) { const o = dvEl("option", "", t); o.value = v; o.selected = v === L.kind; kind.append(o); }
  kind.id = "rdvAskKind";
  const scope = dvEl("select"); scope.id = "rdvAskScope";
  const ps = Readings.periods(rdv.P), p = ps[Math.min(rdv.per, ps.length - 1)];
  if (p) { const o = dvEl("option", "", `${p.name || W.group}: ${W.steps} ${p.from + 1}–${p.to + 1}`); o.value = "per"; scope.append(o); }
  { const o = dvEl("option", "", `Every ${T.step}: 1–${rdv.P.length}`); o.value = "all"; scope.append(o); }
  scope.value = p && L.scope === "per" ? "per" : "all"; L.scope = scope.value;
  const want = dvEl("textarea"); want.id = "rdvAskWant"; want.rows = 2; want.value = L.want;
  want.placeholder = { questions: "Optional: what kind of question, like short ones a teenager would answer honestly", plan: `What to change, like spread it over 90 ${T.steps}, two chapters each ${T.step}`, list: "What the list is, like ten favourite chapters for a hard day" }[L.kind];
  const pre = dvEl("textarea"); pre.id = "rdvAskPrompt"; pre.rows = 8; pre.readOnly = true;
  const det = dvEl("details"); det.append(dvEl("summary", "", "See the prompt"), pre);
  const copy = dvEl("button", "btn primary", "Copy the prompt"); copy.id = "rdvAskCopy";
  const paintPrompt = () => { pre.value = Readings.askPrompt(L.kind, rdvLlmOpts()); };
  kind.onchange = () => { L.kind = kind.value; L.answer = ""; rdvRender(); };
  scope.onchange = () => { L.scope = scope.value; paintPrompt(); paintCheck(); };
  want.oninput = () => { L.want = want.value; paintPrompt(); };
  copy.onclick = async () => {
    paintPrompt();
    try { await navigator.clipboard.writeText(pre.value); toast("Copied. Paste it into Claude or any LLM, then paste its answer below."); }
    catch (e) { det.open = true; pre.focus(); pre.select(); toast("Press ⌘C to copy the prompt, then paste it into an LLM."); }
  };
  box.append(dvEl("div", "k", "What for"), kind);
  if (L.kind === "questions") box.append(dvEl("div", "k", `Which ${T.steps}`), scope);
  const crow = dvEl("div", "edrow"); crow.append(copy);
  box.append(dvEl("div", "k", "What you want"), want, crow, det);
  const sec2 = dvSection(sh, "The answer", true, "Pasted back and checked"), box2 = dvEl("div", "rbox editing rdv-llm"); sec2.append(box2);
  const ans = dvEl("textarea"); ans.id = "rdvAskAnswer"; ans.rows = 8; ans.value = L.answer; ans.placeholder = "Paste the LLM's whole answer here.";
  const chk = dvEl("div", "rdv-says"); chk.id = "rdvAskCheck";
  const err = dvEl("div", "ederr hidden"), row = dvEl("div", "edrow"), use = dvEl("button", "btn primary", "Use it"); use.id = "rdvAskUse";
  const paintCheck = () => { const c = rdvLlmCheck(); chk.textContent = c.text; chk.className = "rdv-says" + (c.cls ? " rdv-" + c.cls : ""); use.disabled = !c.apply; err.classList.add("hidden"); return c; };
  ans.oninput = () => { L.answer = ans.value; paintCheck(); };
  use.onclick = async () => {
    const c = paintCheck(); if (!c.apply || rdv.busy) return;
    use.disabled = true; use.textContent = "Saving…";
    const why = await c.apply();
    if (why) { err.textContent = why; err.classList.remove("hidden"); use.disabled = false; use.textContent = "Use it"; return; }
    L.answer = ""; rdv.edit = null; rdvRender(false); window.scrollTo(0, 0);
  };
  row.append(use); box2.append(ans, chk, err, row);
  paintPrompt(); paintCheck();
}
