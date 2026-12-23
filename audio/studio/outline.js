/* ---------- the cartridge's own page: one outline for every kind ----------
   Opening a cartridge opens its page. Every kind (a course of scripts, a reading plan, a one-file cartridge) lays the
   page out the same way, in the order the phone shows it:
     This cartridge · Name and pace · Pictures
     The path (in order) · The collection (any time) · The library (pages)
     Bring in from outside · Help
   A kind shows only the parts it has. Home reads the saved source, finished files and export receipt without opening the editor. */

// A heading in the rail: the place's name, and a quiet word on how the phone plays it.
function olHead(name, how) {
  const h = dvEl("h4", "ol-h", name);
  if (how) h.append(dvEl("span", "ol-how", how));
  return h;
}
// A plain row in the rail: a name, lit when it's the page shown.
function olRow(name, on, go, cls) {
  const r = dvEl("div", "srow plain" + (on ? " on" : "") + (cls ? " " + cls : ""));
  r.append(dvEl("i"), dvEl("span", "th", name)); r.onclick = go; return r;
}
// The top of every rail: the map, then the cartridge's name and pace, then its pictures.
function olTop(rail, at, go) {
  const g = dvEl("div", "grp"); g.style.marginTop = "0";
  g.append(olRow("This cartridge", at === "built", go.built),
    olRow("Name and pace", at === "cart", go.cart),
    olRow("Pictures", at === "pics", go.pics));
  rail.append(g);
}
// The foot of every rail: material made somewhere else, and Help.
function olFoot(rail, at, go) {
  const g = dvEl("div", "grp"); g.style.marginTop = "26px";
  if (go.bring) g.append(olRow(go.label || "Bring in from outside", at === "bring", go.bring));
  g.append(hpRow(at === "help", go.help));
  rail.append(g);
}

// The top bar: where the cartridge stands, and its one next step (the first button is it, in red).
// buttons: [{ text, go, quiet }]. next: the words for Home's card, like "Record Day 13".
function olBar(line, { cls = "", buttons = [], next = "" } = {}) {

  const st = $("dvState"); st.innerHTML = "";
  st.append(dvEl("span", cls, line));
  buttons.forEach((b, k) => {
    const el = dvEl("button", "btn" + (k === 0 && !b.quiet ? " primary" : "") + (b.red ? " dv-redb" : ""), b.text);
    el.onclick = b.go; st.append(el);
  });
  queueMicrotask(() => { if (state.root) showEdition($("dvSheet")); });
}
/* ---------- This cartridge: the phone beside the material, every piece of it to press ----------
   Opening a cartridge opens this page. On the left, the phone, drawn from what's here now (phone.js): its tabs can be
   pressed, and nothing on it changes the cartridge. On the right, each place on the phone that holds something, in the
   phone's order, as a list to work in: ▶ to hear a piece, its title (and date, where it has one) fixed in place, and
   its own page one press away. A place that holds nothing is one quiet line with the way to start it. The top bar gives the next step. What each piece is made of and where each change is made is on Help (olRef).
   m = { kind, title, line, phone: { tabs, on, draw(tab) }, places: [P], notes: [[text, link, go]], ref: { made, change } }
   P = { key, name, how, groups: [G] | null, empty, start: { text, go } | null, adds: [{ text, go }], open }
   G = { title, rename(v) -> why | "", count, items: [R], open }   (a group with no title is a plain run of items)
   R = { title, sub, date, setTitle(v), setDate(v), chip: { text, cls }, play() -> url | null, open } */
const OL_FOLD = 14;                      // more items than this, in two or more groups: each group folds to one row
const olOpenGrp = new Map();             // the groups opened here, by cartridge and place, while Sacristan is open
let olRefNow = null, olAu = null;
function olPage(sh, m) {
  sh.innerHTML = "";
  olRefNow = { root: state.root && state.root.name, ref: m.ref || null };
  const pg = dvEl("div", "olp");
  pg.append(dvEl("div", "eyebrow", m.kind), dvEl("h1", "", m.title));
  if (m.line) pg.append(dvEl("p", "meta", m.line));
  if (m.about) pg.append(dvEl("p", "olp-about", m.about));
  if (m.shelf) pg.append(olShelfRow(m.shelf));
  const grid = dvEl("div", "olp-grid"), side = dvEl("div", "olp-side"), main = dvEl("div", "olp-main");
  // the phone: what a listener sees, from what's here now; a tab pressed shows that screen
  const ph = dvEl("div", "phone olp-phone"), at = { tab: m.phone.on };
  const paint = () => {
    phoneDraw(ph, m.phone.draw(at.tab), m.phone.tabs, at.tab);
    ph.querySelectorAll(".ph-tabs span").forEach((sp, k) => { sp.tabIndex = 0; sp.setAttribute("role", "tab"); sp.onclick = () => { at.tab = m.phone.tabs[k]; paint(); }; sp.onkeydown = (e) => { if (e.key === "Enter") sp.onclick(); }; });
  };
  paint();
  const cap = dvEl("p", "olp-cap", "Preview the listener’s view. Choose a tab to explore.");
  side.append(ph, cap);
  if (m.verger) olVerger(side, ph, cap, m.verger);
  // the places, as lists to work in; empty ones as quiet lines at the foot
  const full = m.places.filter((p) => p.groups && p.groups.some((g) => g.items.length || g.title)), empty = m.places.filter((p) => !full.includes(p));
  const card = dvEl("div", "olp-card");
  for (const p of full) card.append(olPlace(p));
  if (empty.length) {
    const q = dvEl("div", "olp-empty");
    for (const p of empty) {
      const r = dvEl("div", "olp-er");
      r.append(dvEl("span", "olp-en", p.name), dvEl("span", "olp-how", p.how), dvEl("span", "olp-ew", p.empty));
      if (p.start) { const a = dvEl("a", "olp-add", p.start.text); a.onclick = p.start.go; r.append(a); } else r.append(dvEl("span"));
      q.append(r);
    }
    if (full.length || m.compactEmpty) {
      const more = dvEl("details", "ol-more");
      more.append(dvEl("summary", "", "Add to this cartridge · " + empty.map(p => p.name).join(", ")), q);
      card.append(more);
    } else card.append(q);
  }
  main.append(card);
  for (const [text, link, go] of m.notes || []) {
    const n = dvEl("p", "olp-note", text + " "); if (link) { const a = dvEl("a", "", link); a.onclick = go; n.append(a); } main.append(n);
  }

  const help = dvEl("p", "olp-help", "Need help editing? ");
  const ha = dvEl("a", "", "Help"); ha.onclick = m.help; help.append(ha); main.append(help);
  grid.append(side, main); pg.append(grid); sh.append(pg);
}
/* The phone, as Verger itself: Verger's own page in a preview (verger/index.html?preview), given this cartridge as
   it stands, with its finished recordings and pictures read from the folder as Verger asks for them. Nothing is packed
   and nothing is kept. Until Verger says it's ready (and wherever it can't open, like a page opened from a file),
   the drawn phone stays. build() gives { manifest, files: Map of name → a File, or a function that finds one }. */
const OLV = { hash: new Map() };
async function olFileAt(path, base) {
  try { const parts = path.split("/").filter(Boolean), name = parts.pop(); let d = base || state.root; for (const x of parts) d = await d.getDirectoryHandle(x); return await (await d.getFileHandle(name)).getFile(); }
  catch (e) { return null; }
}
function olVerger(side, ph, cap, build, step = null, section = null) {
  if (!/^https?:$/.test(location.protocol) || !state.root) return;
  for (const old of document.querySelectorAll(".olp-vg")) old.remove();   // one live preview at a time
  ph.classList.add("olp-as-vg"); cap.classList.add("olp-steady");   // the sketch holds the phone's own room, so nothing moves when it arrives
  const key = state.root.name, wrap = dvEl("div", "phone olp-phone olp-vg hidden"), fr = document.createElement("iframe");
  let files = new Map();
  window.vergerPreview = {
    step, section, theme: "light",
    disc: async () => { const r = await build(); files = r.files || new Map(); return r.manifest; },
    names: () => [...files.keys()],
    media: async (name) => { const f = files.get(name); if (!f) return null; try { return typeof f === "function" ? await f() : f; } catch (e) { return null; } },
    ready: () => { if (!wrap.isConnected) return; wrap.classList.remove("hidden"); ph.classList.add("hidden"); cap.textContent = "This is Verger, playing what’s here now. Trying it changes nothing."; },
    failed: () => wrap.remove(),
    hash: (h) => { if (step == null) OLV.hash.set(key, h); },
  };
  fr.title = "Verger, as the phone will show it";
  const tools = dvEl("div", "row"), theme = dvEl("button","btn small","Dark preview"), size = dvEl("button","btn small","Small phone");
  fr.style.colorScheme = "light";
  theme.onclick = () => {
    const dark = fr.style.colorScheme === "light"; fr.style.colorScheme = dark ? "dark" : "light";
    window.vergerPreview.theme = fr.style.colorScheme;
    const night = fr.contentDocument?.getElementById("night");
    if (night) night.media = dark ? "all" : "not all";
    theme.textContent = dark ? "Light preview" : "Dark preview";
  };
  size.onclick = () => {
    const small = fr.style.width !== "320px";
    fr.style.width = small ? "320px" : ""; fr.style.height = small ? "568px" : "";
    fr.style.transform = small ? "scale(.9375)" : ""; wrap.style.height = small ? "553px" : "";
    size.textContent = small ? "Standard phone" : "Small phone";
  };
  tools.append(theme,size); side.insertBefore(tools,cap);
  fr.src = `../verger/index.html?preview${section!=null ? "#/c" : step == null ? OLV.hash.get(key) || "" : "#/step/"+step}`;
  wrap.append(fr); side.insertBefore(wrap, cap);
}
// One place: its name and how the phone plays it, then its groups, each a heading (renamed in place) and its items.
function olPlace(p) {
  const box = dvEl("section", "olp-place");
  const hd = dvEl("div", "olp-ph");
  const nm = dvEl(p.open ? "a" : "span", "olp-pn", p.name); if (p.open) nm.onclick = p.open;
  hd.append(nm, dvEl("span", "olp-how", p.how));
  const ad = dvEl("span", "olp-adds"); for (const x of p.adds || []) { const a = dvEl("a", "olp-add", x.text); a.onclick = x.go; ad.append(a); } hd.append(ad);
  box.append(hd);
  const n = p.groups.reduce((a, g) => a + g.items.length, 0), fold = n > OL_FOLD && p.groups.filter((g) => g.title).length > 1;
  const key = `${state.root && state.root.name}|${p.key}`;
  if (!olOpenGrp.has(key)) olOpenGrp.set(key, new Set(p.groups.map((g, k) => (g.open ? k : -1)).filter((k) => k >= 0)));
  const opened = olOpenGrp.get(key);
  p.groups.forEach((g, k) => {
    const gr = dvEl("div", "olp-g");
    if (g.title) {
      const gh = dvEl("div", "olp-gh");
      if (fold) {
        const t = dvEl("button", "olp-fold", ""); t.type = "button"; t.setAttribute("aria-expanded", String(opened.has(k)));
        t.append(dvEl("span", "olp-ar", opened.has(k) ? "▾" : "▸"), dvEl("span", "olp-gt", g.title), dvEl("span", "olp-gc", g.count || `${g.items.length}`));
        t.onclick = () => { if (opened.has(k)) opened.delete(k); else opened.add(k); box.replaceWith(olPlace(p)); };
        gh.append(t);
      } else gh.append(dvEl("span", "olp-gt", g.title));
      if (g.rename) olInline(gh, g.title, g.rename, "rename", "olp-rn");
      gr.append(gh);
    }
    if (!fold || !g.title || opened.has(k)) {
      const list = dvEl("div", "olp-items");
      for (const it of g.items) list.append(olItem(it));
      if (!g.items.length) list.append(dvEl("p", "olp-none", "Nothing here yet."));
      gr.append(list);
    }
    box.append(gr);
  });
  return box;
}
// One item: ▶, its title and what it is, its date, where it stands, and ⋯ for its own page.
function olItem(it) {
  const r = dvEl("div", "olp-r");
  if (it.play) {
    const b = dvEl("button", "olp-play", ""); b.type = "button"; b.setAttribute("aria-label", `Hear ${it.title}`);
    b.onclick = () => olHear(b, it); r.append(b);
  } else r.append(dvEl("span", "olp-noplay"));
  const t = dvEl("div", "olp-t");
  const tt = dvEl("div", "olp-tt");
  if (it.setTitle) olInline(tt, it.title, it.setTitle, null, "olp-title"); else tt.append(dvEl("span", "olp-title", it.title));
  t.append(tt); if (it.sub) t.append(dvEl("span", "olp-sub", it.sub));
  r.append(t);
  const d = dvEl("div", "olp-d");
  if (it.setDate) olInline(d, it.date || "", it.setDate, null, "olp-date", "No date"); else if (it.date) d.append(dvEl("span", "olp-date ro", it.date));
  r.append(d);
  r.append(it.chip ? dvEl("span", "olp-chip " + (it.chip.cls || ""), it.chip.text) : dvEl("span"));
  if (it.open) { const o = dvEl("button", "olp-more", "⋯"); o.type = "button"; o.title = "Its own page"; o.setAttribute("aria-label", `Open ${it.title}`); o.onclick = it.open; r.append(o); } else r.append(dvEl("span"));
  return r;
}
// Text fixed in place: press it, change it, Enter saves (or Escape leaves it). save(v) returns why it can't, or "".
// With a word (like "rename"), the text stays as it is and the word beside it opens the field.
function olInline(box, value, save, word, cls, blank) {
  const show = () => {
    box.querySelectorAll(".olp-in, .olp-err").forEach((x) => x.remove());
    const el = dvEl("button", word ? "olp-rn" : cls + " olp-fix", word ? "✎ " + word : value || blank || "");
    el.type = "button";
    if (!word) { el.title = "Press to change"; if (!value) el.classList.add("blank"); }
    el.onclick = edit; box.append(el);
  };
  const edit = () => {
    box.querySelectorAll(".olp-fix, .olp-rn").forEach((x) => x.remove());
    const i = dvEl("input", "olp-in " + cls); i.value = value; i.setAttribute("aria-label", word ? "New name" : "Change it");
    const err = dvEl("span", "olp-err");
    let done = false;
    const leave = () => { if (done) return; done = true; i.remove(); err.remove(); show(); };
    i.onkeydown = async (e) => {
      if (e.key === "Escape") { e.preventDefault(); leave(); }
      if (e.key !== "Enter") return;
      e.preventDefault();
      if (i.value.trim() === String(value).trim()) return leave();
      i.disabled = true; const why = await save(i.value);
      if (why) { i.disabled = false; err.textContent = why; i.focus(); return; }
      done = true;   // a saved change paints the page again
    };
    i.onblur = () => setTimeout(() => { if (!i.disabled && !err.textContent) leave(); }, 120);
    box.append(i, err); i.focus(); i.select();
  };
  show();
}
// ▶ on an item: one plays at a time, and a second press stops it.
async function olHear(b, it) {
  if (olAu) { const was = olAu._btn; olAu.pause(); URL.revokeObjectURL(olAu.src); olAu = null; if (was) was.classList.remove("on"); if (was === b) return; }
  let url = null;
  try { url = await it.play(); } catch (e) { toast(`${it.title} won't play here.`); return; }
  if (!url) return;   // it plays in its own player
  const a = new Audio(url); a._btn = b; olAu = a; b.classList.add("on");
  a.onended = () => { b.classList.remove("on"); if (olAu === a) olAu = null; };
  a.play().catch(() => { b.classList.remove("on"); olAu = null; toast("Chrome can't play this one here. It's probably Apple Lossless, as Voice Memos saves; Finish and pack still reads it."); });
}

// What each piece is made of and where each change is made, for Help, while it's this cartridge's.
const olRef = () => (olRefNow && state.root && olRefNow.root === state.root.name ? olRefNow.ref : null);
// The phone's screens, in Verger's words: a step to play today, and a list of headings and rows (a few of each).
const OL_MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
function olDay(d) {   // a date as Verger writes it under a shelf item: "December 12", "March 2025", "2024"
  const m = /^(\d{4})(?:-(\d{2})(?:-(\d{2}))?)?$/.exec(String(d || "").trim()); if (!m) return d || "";
  return m[3] ? `${OL_MONTHS[+m[2] - 1]} ${+m[3]}` : m[2] ? `${OL_MONTHS[+m[2] - 1]} ${m[1]}` : m[1];
}
function olPhToday(eyebrow, no, name, aim, more) {
  return `<div class="ph-eb">${phEsc(eyebrow)}</div>${no ? `<div class="ph-no">${phEsc(no)}</div>` : ""}<div class="ph-h">${phEsc(name)}</div>` +
    (aim ? `<p class="ph-p">${phEsc(aim)}</p>` : "") + `<div class="ph-play"></div>${more || ""}`;
}
function olPhList(eyebrow, head, groups, lead) {   // groups: [{ t, rows: [[left, right, cls]] }]; at most 4 groups, 6 rows each
  const g = groups.slice(0, 4).map((x) => `${x.t ? `<div class="ph-g">${phEsc(x.t)}</div>` : ""}${phRows(x.rows.slice(0, 6))}${x.rows.length > 6 ? `<p class="ph-cap">and ${fmtN(x.rows.length - 6)} more</p>` : ""}`).join("");
  return `<div class="ph-eb">${phEsc(eyebrow)}</div><div class="ph-h">${phEsc(head)}</div>${lead || ""}${g || `<p class="ph-p">Nothing here yet.</p>`}` +
    (groups.length > 4 ? `<p class="ph-cap">and ${fmtN(groups.length - 4)} more</p>` : "");
}
const olPhCarts = (title) => `<div class="ph-eb">On this phone</div><div class="ph-h">Cartridges</div>${phRows([[title, "Open", "on"]])}`;

// A recording on disk, ready to hear.
async function olFileUrl(path) { return URL.createObjectURL(new Blob([await readFile(path)])); }

/* ---------- Home: the studio's cartridges, by shelf, and the one picked ----------
   Each row is a .hm-card: its title (b), where it stands, and an Open button. A press on the row picks it and shows it
   on the right, with its next step and one big Open; a double press, Enter, or the row's own Open opens its page.
   ↑ and ↓ move between rows. Shelves fold, and stay folded on this Mac. Where it stands is what its page said last
   time it was open on this Mac (olKeep), so a cartridge not opened here yet says so instead of guessing. */
const OL_SHELVES = ["Family", "Stories", "Training", "Faith"];   // the studio's order (whole.js); any other shelf after them
/* One shelf box, on every kind's page and on New cartridge. The list holds the four starters, then any other shelf a
   cartridge here sits on (read when Home last showed), so a shelf nothing sits on any more goes away by itself. A new
   name that differs from one there only in capitals or spaces joins that one. Past six, a quiet line suggests one you
   have, because a phone reads best with a few. */
let OL_INUSE = [];   // the shelves of the cartridges at Home, as olHomeCards read them
const OL_NEW = "\u0001new";
const olShelfTidy = (s) => String(s == null ? "" : s).replace(/\s+/g, " ").trim();
const olShelfKey = (s) => olShelfTidy(s).toLowerCase().replace(/\s/g, "");
function olShelves(also) {
  const out = [];
  for (const s of [...OL_SHELVES, ...OL_INUSE, also]) { const t = olShelfTidy(s); if (t && !out.some((x) => olShelfKey(x) === olShelfKey(t))) out.push(t); }
  return out;
}
// A typed name, as it will be saved: one there already if it matches apart from capitals and spaces.
function olShelfName(typed) { const t = olShelfTidy(typed); return t ? olShelves().find((x) => olShelfKey(x) === olShelfKey(t)) || t : ""; }
// The box itself: .value is the shelf to save ("" for none). Its select and its field send change and input as usual.
function olShelfPick(value, { none = true } = {}) {
  const box = dvEl("div", "ol-shelf"), sel = dvEl("select", "dv-input"), inp = dvEl("input", "dv-input hidden"), hint = dvEl("small", "ol-shelf-h muted hidden");
  const list = olShelves(value), now = olShelfName(value);
  for (const s of list) sel.append(new Option(s, s));
  if (none) sel.append(new Option("None", ""));
  sel.append(new Option("New shelf…", OL_NEW));
  sel.value = now || (none ? "" : list[0]);
  inp.placeholder = "Its name, a word or two"; inp.maxLength = 40;
  const paint = () => {
    const isNew = sel.value === OL_NEW, t = olShelfTidy(inp.value), hit = t && list.find((x) => olShelfKey(x) === olShelfKey(t));
    inp.classList.toggle("hidden", !isNew);
    hint.textContent = !isNew ? "" : hit ? `That's your ${hit} shelf, so it goes there.`
      : list.length >= 6 ? `There are ${list.length} shelves already. A phone reads best with a few, so one of them may fit.` : "";
    hint.classList.toggle("hidden", !hint.textContent);
  };
  sel.addEventListener("change", () => { paint(); if (sel.value === OL_NEW) setTimeout(() => inp.focus(), 0); });
  inp.addEventListener("input", paint);
  Object.defineProperty(box, "value", { get: () => (sel.value === OL_NEW ? olShelfName(inp.value) : sel.value) });
  box.pick = sel; box.field = inp;
  box.append(sel, inp, hint); paint();
  return box;
}
/* Which shelf a cartridge sits on in the phone's Cartridges list (Family, Faith…), at the top of its page with Edit beside
   it. Only this is called a shelf: the any-time list inside a cartridge is its collection. s = { value, save(name) -> why
   or "", done() }: done redraws the page. */
function olShelfRow(s, editing) {
  const r = dvEl("div", "olp-shelf");
  r.append(dvEl("span", "k", "On the shelf"));
  if (!editing) {
    r.append(s.value ? dvEl("b", "", s.value) : dvEl("span", "none", "None"), dvEl("span", "w", "in the phone's Cartridges list"));
    const e = dvEl("a", "e", s.value ? "Edit" : "Add"); e.tabIndex = 0; e.onclick = () => r.replaceWith(olShelfRow(s, true));
    e.onkeydown = (ev) => { if (ev.key === "Enter") e.onclick(); }; r.append(e);
    return r;
  }
  const b = dvEl("div", "rbox"); r.append(b);
  olShelfEditor(b, s.value, s.save, (cancel) => (cancel ? r.replaceWith(olShelfRow(s)) : s.done()));
  return r;
}
// A shelf just given to a cartridge is offered on the next page too, before Home reads them again.
function olShelfUsed(name) { if (name && !OL_INUSE.some((x) => olShelfKey(x) === olShelfKey(name))) OL_INUSE.push(name); }
// The box with Save and Cancel, for a row that is being edited. save(name) answers why it can't, or nothing.
function olShelfEditor(box, value, save, done) {
  const pick = olShelfPick(value), err = dvEl("div", "ederr hidden"), row = dvEl("div", "edrow");
  const ok = dvEl("button", "btn primary", "Save"), no = dvEl("button", "btn", "Cancel");
  const tip = dvEl("span", "tip", "Phones holding many cartridges group them by shelf.");
  ok.onclick = async () => {
    if (pick.pick.value === OL_NEW && !pick.value) { err.textContent = "Give the new shelf a name."; err.classList.remove("hidden"); return; }
    ok.disabled = true; ok.textContent = "Saving…";
    const why = await save(pick.value);
    if (why) { err.textContent = why; err.classList.remove("hidden"); ok.disabled = false; ok.textContent = "Save"; return; }
    olShelfUsed(pick.value); done();
  };
  no.onclick = () => done(true);
  pick.field.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); ok.onclick(); } if (e.key === "Escape") no.onclick(); });
  row.append(ok, no, tip);
  box.classList.add("editing"); box.append(pick, err, row);
  setTimeout(() => pick.pick.focus(), 0);
}
/* What each kind is, and what its page shows, in one place: New cartridge says it when a kind is chosen, and the top
   of the page says it again, so two cartridges that look different are never a surprise. A book already recorded
   keeps its own page and only gets the New cartridge line. */
const OL_KINDS = {
  scripts: { choose: "You write each part here, then record it with the space bar. Its page lists the parts in the order they're heard.",
    page: "A written cartridge: each part is written here and recorded with the space bar. This page follows the phone: the path first, in the order it's heard, then any pages in the library." },
  readings: { choose: "Your chapter files become a reading plan. Its page is built around books, with the plan of what's heard each day and lists of favorite readings, so it looks different from the other kinds." },
  recordings: { choose: "Speak or read new recordings here, and bring in ones you already have. Its page lays them out as the phone does: a path to hear in order, a collection to play any time, and a library of pages.",
    page: "A collection: recordings you make here or bring in from files. This page follows the phone: the path (in order), the collection (any time) and the library (pages)." },
  workouts: { choose: "Start with one exercise or paste a training program.",
    page: "Workouts with sets and timed rests." },
};
const olKindOf = (cj) => !cj ? "Cartridge" : cj.importedEdition ? "Imported readings" : cj.cartridge === 2 ? "Collection" : cj.workouts ? "Training program"
  : cj.readings ? "A book already recorded" : "Script";
async function olReadCj(h) {
  try { return JSON.parse(new TextDecoder().decode(new Uint8Array(await (await (await h.getFileHandle("cartridge.json")).getFile()).arrayBuffer()))); }
  catch (e) { return null; }
}
let olCardsAt = 0, olRows = [], olOpen = null;
function olCover(r) {
  const art = dvEl("span", "hm-art");
  art.append(shDrawnCover(r.title));   // until (and unless) it has a picture of its own
  art.setAttribute("aria-hidden","true");
  (async () => {
    const list = await olFileAt("Source/pictures.tsv",r.c);
    if (!list) return;
    const cover = Pictures.parse(await list.text()).rows.find(row => Pictures.isCover(row.for));
    if (!cover) return;
    const file = await olFileAt("Source/Pictures/cartridge-square.jpg",r.c);
    if (!file) return;
    const image = dvEl("img"); image.alt = "";
    const url = URL.createObjectURL(file);
    try { image.src = url; await image.decode(); art.replaceChildren(image); }
    finally { URL.revokeObjectURL(url); }
  })().catch(() => {});
  return art;
}
async function olHomeCards(carts, open) {
  const box = $("cartPick"), me = ++olCardsAt;   // built whole, then shown at once: a second call (Home shown again) wins
  const got = (p) => p.catch(() => null);
  const rows = await Promise.all(carts.map(async (c) => {
    const cj = await olReadCj(c);
    const s = cj && await got(workSummary(c,cj));
    return { c, s, cj, title: cj?.title || c.name, shelf: (cj && String(cj.shelf || "").replace(/\s+/g, " ").trim()) || "", kind: olKindOf(cj) };
  }));
  const [folded, picked, last, home] = await Promise.all([got(kv.get("hmFold")), got(kv.get("hmSel")), got(kv.get("cart")), got(kv.get("home"))]);
  if (me !== olCardsAt) return;
  const current = rows.find(r => r.c.name === last);
  if (!state.root && current) {
    $("resumeBtn").textContent = `Continue “${current.title}”`;
    $("cartTitle").textContent = current.title;
  }
  OL_INUSE = [...new Set(rows.map((r) => r.shelf).filter(Boolean))];
  const fold = new Set(Array.isArray(folded) ? folded : []);
  const order = (n) => (n === "" ? 1e3 : OL_SHELVES.includes(n) ? OL_SHELVES.indexOf(n) : 100);
  const shelves = [...new Set(rows.map((r) => r.shelf))].sort((x, y) => order(x) - order(y) || x.localeCompare(y));
  const all = [];
  for (const name of shelves) {
    const mine = rows.filter((r) => r.shelf === name).sort((x, y) => x.title.localeCompare(y.title));
    const sec = dvEl("section", "hm-shelf" + (fold.has(name) ? " folded" : ""));
    const head = dvEl("button", "hm-sh"); head.type = "button";
    const ar = dvEl("span", "hm-ar", fold.has(name) ? "▸" : "▾");
    head.append(ar, dvEl("span", "hm-shn", name || (shelves.length > 1 ? "No shelf" : "Cartridges")), dvEl("span", "hm-shc", String(mine.length)));
    head.setAttribute("aria-expanded", String(!fold.has(name)));
    head.onclick = () => {
      const shut = sec.classList.toggle("folded");
      ar.textContent = shut ? "▸" : "▾"; head.setAttribute("aria-expanded", String(!shut));
      if (shut) fold.add(name); else fold.delete(name);
      kv.set("hmFold", [...fold]).catch(() => {});
    };
    const list = dvEl("div", "hm-list");
    for (const r of mine) {
      const card = dvEl("div", "hm-card"); card.dataset.folder = r.c.name; card.tabIndex = -1; card.setAttribute("role", "option");
      const dot = dvEl("i", "hm-dot" + (r.s ? (r.s.next ? " go" : " ok") : ""));
      const t = dvEl("div", "hm-t"); t.append(dvEl("b", "", r.title), dvEl("span", "hm-line", [r.kind, r.s ? r.s.line : "Check source"].filter(Boolean).join(" · ")));
      if (r.c.name !== r.title) t.append(dvEl("span","hm-line","Folder · " + r.c.name));
      const b = dvEl("button", "hm-open", "Open"); b.type = "button"; b.title = `Open ${r.title}`; b.setAttribute("aria-label",b.title);
      b.onclick = (e) => { e.stopPropagation(); open(r.c); };
      card.onclick = () => { olPick(r); open(r.c); };
      card.append(dot, olCover(r), t); if (r.s?.copy) card.append(standingEl(r.s.copy, r.s.waits)); card.append(b); r.card = card; r.sec = sec; list.append(card);
    }
    sec.append(head, list); all.push(sec);
  }
  olRows = shelves.flatMap((n) => rows.filter((r) => r.shelf === n).sort((x, y) => x.title.localeCompare(y.title)));
  olOpen = open;
  const f = $("hmFolder");
  if (home && home.name) { f.replaceChildren("Folder ", dvEl("b", "", home.name)); f.classList.remove("hidden"); } else f.classList.add("hidden");
  box.replaceChildren(...all); box.classList.remove("hidden");
  DeskImport.home(new Set(rows.map((r) => r.cj && r.cj.id))).catch(() => {});   // works made in the earlier Desk, not brought in yet
  olPick(olRows.find((r) => r.c.name === picked) || olRows.find((r) => r.c.name === last) || olRows[0], true);
}
// The picture beside it: the cartridge's own cover, or the bay every Sacristy page opens on.
function olArch(r) {
  const box = $("hmArch"), bay = dvEl("img"); bay.src = "../coast.svg"; bay.alt = "";
  box.replaceChildren(bay);
  (async () => {
    const list = await olFileAt("Source/pictures.tsv", r.c); if (!list) return;
    const cover = Pictures.parse(await list.text()).rows.find((row) => Pictures.isCover(row.for)); if (!cover) return;
    const file = await olFileAt("Source/Pictures/cartridge.jpg", r.c); if (!file) return;
    const img = dvEl("img"), url = URL.createObjectURL(file); img.alt = "";
    img.style.objectPosition = (Pictures.focusOf(cover.focus) || [50, 35]).map((v) => v + "%").join(" ");
    try { img.src = url; await img.decode(); if (r.card && r.card.classList.contains("on")) box.replaceChildren(img); } finally { URL.revokeObjectURL(url); }
  })().catch(() => {});
}
// The picked cartridge, on top: what it is, where it stands, its next step, and Open.
function olPick(r, quiet) {
  if (!r) return;
  for (const x of olRows) x.card.classList.toggle("on", x === r);
  if (r.sec.classList.contains("folded")) r.sec.querySelector(".hm-sh").click();
  if (!quiet) { kv.set("hmSel", r.c.name).catch(() => {}); r.card.focus({ preventScroll: true }); }
  if (r.card.scrollIntoView) r.card.scrollIntoView({ block: "nearest" });
  const d = $("hmDetail"); d.innerHTML = "";
  olArch(r);
  d.append(dvEl("p", "hm-eb", `On your desk · ${r.kind}`), dvEl("h2", "", r.cj?.title || r.title));
  const brief = (r.cj && r.cj.brief) || {};
  for (const [k, v] of [["For", brief.for], ["Why", brief.why]]) if (String(v || "").trim()) {
    const p = dvEl("p", "hm-brief"); p.append(dvEl("b", "", k), String(v).trim()); d.append(p);
  }
  const now = dvEl("div", "hm-now");
  if (r.s?.copy) now.append(standingEl(r.s.copy, r.s.waits));
  if (!r.s || r.s.line) now.append(dvEl("p", "hm-v", r.s ? r.s.line : "Could not check saved files. Open this cartridge to inspect them."));
  if (r.s && r.s.next) now.append(dvEl("p", "hm-v next", "Next: " + r.s.next));
  if (r.s?.copy) {
    const { last, current, present } = r.s.copy, when = last ? "Last packed " + new Date(last.at).toLocaleString([], { dateStyle: "medium", timeStyle: "short" }) : "";
    if (last) now.append(dvEl("p","edition-note",current && present ? when : standing(r.s.copy).why + " " + when + "."));
  }
  const go = dvEl("div", "hm-go"), b = dvEl("button", "btn primary", "Continue");
  b.type = "button"; b.setAttribute("aria-label", `Continue ${r.title}`); b.onclick = () => olOpen && olOpen(r.c);
  go.append(b);
  if (r.s?.resume) {
    const edit = dvEl("button","btn","Resume editing · " + r.s.resume.title);
    edit.onclick = () => { r.c.resume = r.s.resume.id; olOpen(r.c); };
    go.append(edit);
  }
  now.append(go); d.append(now);
  if (r.s && r.s.at) d.append(dvEl("p", "hm-when", "Last open on this Mac " + new Date(r.s.at).toLocaleDateString(undefined, { month: "long", day: "numeric", year: "numeric" })));
}
// ↑ ↓ between rows, Enter to open, on Home only. Space is left alone: it's the recording key elsewhere.
document.addEventListener("keydown", (e) => {
  if (state.screen !== "home" || $("cartPick").classList.contains("hidden") || !olRows.length) return;
  if (e.metaKey || e.ctrlKey || e.altKey || ($("hmRite") && $("hmRite").open)) return;
  if (document.querySelector("dialog[open]")) return;
  const t = e.target, tag = t && t.tagName;
  if (["INPUT","TEXTAREA","SELECT","A","SUMMARY","BUTTON"].includes(tag) && !t.classList.contains("hm-card")) return;
  const shown = olRows.filter((r) => !r.sec.classList.contains("folded")), at = olRows.findIndex((r) => r.card.classList.contains("on"));
  if (e.key === "ArrowDown" || e.key === "ArrowUp") {
    e.preventDefault(); if (!shown.length) return;
    const k = shown.indexOf(olRows[at]), n = k < 0 ? 0 : Math.max(0, Math.min(shown.length - 1, k + (e.key === "ArrowDown" ? 1 : -1)));
    olPick(shown[n]);
  } else if (e.key === "Enter" && at >= 0 && olOpen) { e.preventDefault(); olOpen(olRows[at].c); }
});


// Keep each topic open across inline edits, scoped to this cartridge.
let olFolder, olTopics = new Map();
function olTopic(section, key, hint, expanded = false) {
  if (olFolder !== state.root) { olFolder = state.root; olTopics.clear(); }
  const panel = dvEl("details", "ol-topic"), summary = dvEl("summary");
  const heading = section.querySelector(".sl");
  summary.append(heading);
  if (hint) summary.append(dvEl("span", "topic-hint", hint));
  panel.append(summary, ...Array.from(section.childNodes));
  panel.open = !!panel.querySelector(".rbox, .editing") || (olTopics.get(key) ?? expanded);
  panel.ontoggle = () => { if (panel.isConnected) olTopics.set(key, panel.open); };
  section.classList.add("topic");
  section.append(panel);
}

function olGuide() {
  const rail = $("dvRail"), sheet = $("dvSheet");
  $("olMenu").setAttribute("aria-expanded", "false");
  for (const row of rail.querySelectorAll(".srow")) {
    if (row.classList.contains("on")) row.setAttribute("aria-current", "page");
  }
  for (const link of $("director").querySelectorAll(".srow, a:not([href]), .more .menu div:not(.sep)")) {
    if (!link.onclick || link.onkeydown) continue;
    link.tabIndex = 0;
    link.setAttribute("role", "button");
    link.onkeydown = e => {
      if (e.target === link && (e.key === "Enter" || e.key === " ")) {
        e.preventDefault(); link.click();
      }
    };
    const label = link.closest(".r")?.querySelector(".k");
    if (label && link.matches(".e")) link.setAttribute("aria-label", link.textContent + " " + label.textContent);
  }
  const input = sheet.querySelector(".rbox input:not([type=hidden]), .rbox select, .rbox textarea");
  if (input && sheet.classList.contains("settings")) input.focus({preventScroll:true});
}
$("director").addEventListener("keydown", e => {
  const toggle = $("olMenu");
  if (e.key !== "Escape" || e.defaultPrevented || toggle.getAttribute("aria-expanded") !== "true" ||
      e.target.closest("dialog, input, textarea, select, [contenteditable=true]")) return;
  e.preventDefault();
  e.stopPropagation();
  toggle.setAttribute("aria-expanded", "false");
  toggle.focus();
});
$("olMenu").onclick = e => {
  const button = e.currentTarget;
  button.setAttribute("aria-expanded", String(button.getAttribute("aria-expanded") !== "true"));
};
