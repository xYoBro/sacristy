/* ---------- the cartridge's own page: one outline for every kind ----------
   Opening a cartridge opens its page. Every kind (a course of scripts, a reading plan, a one-file cartridge) lays the
   page out the same way, in the order the phone shows it:
     How it's built · Name and pace · Pictures
     The path (in order) · The shelf (any time) · The library (pages)
     Bring in from outside · Help
   A kind shows only the parts it has. The top bar holds the one next step (olBar), and what it says is kept for the
   cartridge's card on Home (olKeep), so Home can say where each cartridge stands without opening it. */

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
  g.append(olRow("How it's built", at === "built", go.built),
    olRow("Name and pace", at === "cart", go.cart),
    olRow("Pictures", at === "pics", go.pics));
  rail.append(g);
}
// The foot of every rail: material made somewhere else, and Help.
function olFoot(rail, at, go) {
  const g = dvEl("div", "grp"); g.style.marginTop = "26px";
  if (go.bring) g.append(olRow("Bring in from outside", at === "bring", go.bring));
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
  olKeep(line, next);
}
// What the bar says, kept by cartridge folder for Home.
function olKeep(line, next) {
  if (!state.root) return;
  kv.set(`summary:${state.root.name}`, { title: navTitle(), line, next, at: Date.now() }).catch(() => {});
}

/* ---------- How it's built: the map of this cartridge ----------
   m = { kind, path, shelf, library, made: [[what, how]], change: [[I want to, where]] }
   path, shelf, library: { count, what, go } or null when this cartridge has none (shown quiet, so the map is always
   the same three boxes). */
function olBuilt(sh, m) {
  sh.innerHTML = "";
  sh.append(dvEl("div", "eyebrow", m.kind));
  sh.append(dvEl("h1", "", "How it's built"));
  sh.append(dvEl("p", "meta", "Every cartridge has the same three places on the phone. This is what's in each one here. Press a place to open it."));
  const map = dvEl("div", "ol-map");
  for (const [key, name, how] of [["path", "The path", "In order"], ["shelf", "The shelf", "Any time"], ["library", "The library", "Pages"]]) {
    const p = m[key], box = dvEl(p && p.go ? "button" : "div", "ol-box" + (p ? "" : " none"));
    box.append(dvEl("span", "ol-k", name), dvEl("span", "ol-how", how));
    box.append(dvEl("span", "ol-n", p ? p.count : "Not used"));
    box.append(dvEl("span", "ol-w", p ? p.what : { path: "Nothing plays in order here.", shelf: "Nothing on a shelf here.", library: "No pages to come back to." }[key]));
    if (p && p.go) { box.onclick = p.go; box.append(dvEl("span", "ol-go", "Open ›")); }
    map.append(box);
  }
  sh.append(map);
  if (m.made && m.made.length) {
    const s = dvSection(sh, "What each one is made of", true);
    const rows = dvRows(s);
    for (const [k, v] of m.made) { const r = dvEl("div", "r"); r.append(dvEl("div", "k", k), dvEl("div", "v", v)); rows.append(r); }
  }
  if (m.change && m.change.length) {
    const s = dvSection(sh, "How to change it", false, "Where each change is made");
    const rows = dvRows(s);
    for (const [k, v] of m.change) { const r = dvEl("div", "r"); r.append(dvEl("div", "k", k), dvEl("div", "v", v)); rows.append(r); }
  }
}

/* ---------- Home: the studio's cartridges, by shelf, and the one picked ----------
   Each row is a .hm-card: its title (b), where it stands, and an Open button. A press on the row picks it and shows it
   on the right, with its next step and one big Open; a double press, Enter, or the row's own Open opens its page.
   ↑ and ↓ move between rows. Shelves fold, and stay folded on this Mac. Where it stands is what its page said last
   time it was open on this Mac (olKeep), so a cartridge not opened here yet says so instead of guessing. */
const OL_SHELVES = ["Faith", "Training", "Family", "Stories"];   // Verger's own order (whole.js); any other shelf after them
const olKindOf = (cj) => !cj ? "Cartridge" : cj.cartridge === 2 ? "Recordings" : cj.workouts ? "Training program"
  : cj.readings ? "A book already recorded" : "Written, then read aloud";
async function olReadCj(h) {
  try { return JSON.parse(new TextDecoder().decode(new Uint8Array(await (await (await h.getFileHandle("cartridge.json")).getFile()).arrayBuffer()))); }
  catch (e) { return null; }
}
let olCardsAt = 0, olRows = [], olOpen = null;
async function olHomeCards(carts, open) {
  const box = $("cartPick"), me = ++olCardsAt;   // built whole, then shown at once: a second call (Home shown again) wins
  const got = (p) => p.catch(() => null);
  const rows = await Promise.all(carts.map(async (c) => {
    const [s, cj] = await Promise.all([got(kv.get(`summary:${c.name}`)), olReadCj(c)]);
    return { c, s, cj, title: (s && s.title) || c.name, shelf: (cj && String(cj.shelf || "").replace(/\s+/g, " ").trim()) || "", kind: olKindOf(cj) };
  }));
  const [folded, picked, last, home] = await Promise.all([got(kv.get("hmFold")), got(kv.get("hmSel")), got(kv.get("cart")), got(kv.get("home"))]);
  if (me !== olCardsAt) return;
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
      const card = dvEl("div", "hm-card"); card.tabIndex = -1; card.setAttribute("role", "option");
      const dot = dvEl("i", "hm-dot" + (r.s ? (r.s.next ? " go" : " ok") : ""));
      const t = dvEl("div", "hm-t"); t.append(dvEl("b", "", r.title), dvEl("span", "hm-line", r.s ? r.s.line : "Not opened on this Mac yet"));
      const b = dvEl("button", "hm-open", "Open"); b.type = "button"; b.title = `Open ${r.title}`;
      b.onclick = (e) => { e.stopPropagation(); open(r.c); };
      card.onclick = () => olPick(r);
      card.ondblclick = () => open(r.c);
      card.append(dot, t, b); r.card = card; r.sec = sec; list.append(card);
    }
    sec.append(head, list); all.push(sec);
  }
  olRows = shelves.flatMap((n) => rows.filter((r) => r.shelf === n).sort((x, y) => x.title.localeCompare(y.title)));
  olOpen = open;
  const f = $("hmFolder");
  if (home && home.name) { f.replaceChildren("Folder ", dvEl("b", "", home.name)); f.classList.remove("hidden"); } else f.classList.add("hidden");
  box.replaceChildren(...all); box.classList.remove("hidden");
  olPick(olRows.find((r) => r.c.name === picked) || olRows.find((r) => r.c.name === last) || olRows[0], true);
}
// The picked cartridge, on the right: what it is, where it stands, its next step, and Open.
function olPick(r, quiet) {
  if (!r) return;
  for (const x of olRows) x.card.classList.toggle("on", x === r);
  if (r.sec.classList.contains("folded")) r.sec.querySelector(".hm-sh").click();
  if (!quiet) { kv.set("hmSel", r.c.name).catch(() => {}); r.card.focus({ preventScroll: true }); }
  if (r.card.scrollIntoView) r.card.scrollIntoView({ block: "nearest" });
  const d = $("hmDetail"); d.innerHTML = "";
  d.append(dvEl("p", "hm-eb", `${r.shelf || "No shelf"} · ${r.kind}`), dvEl("h2", "", r.title));
  const brief = (r.cj && r.cj.brief) || {};
  for (const [k, v] of [["For", brief.for], ["Why", brief.why]]) if (String(v || "").trim()) {
    const p = dvEl("p", "hm-brief"); p.append(dvEl("b", "", k), String(v).trim()); d.append(p);
  }
  const now = dvEl("div", "hm-now");
  now.append(dvEl("p", "hm-k", "Where it stands"), dvEl("p", "hm-v", r.s ? r.s.line : "Not opened on this Mac yet. Open it to see where it stands."));
  if (r.s && r.s.next) now.append(dvEl("p", "hm-k", "Next"), dvEl("p", "hm-v next", r.s.next));
  const go = dvEl("div", "hm-go"), b = dvEl("button", "btn primary", "Open");
  b.type = "button"; b.onclick = () => olOpen && olOpen(r.c);
  const key = dvEl("span", "hm-key"); key.append("or press ", dvEl("kbd", "", "Enter"));
  go.append(b, key); now.append(go); d.append(now);
  if (r.s && r.s.at) d.append(dvEl("p", "hm-when", "Last open on this Mac " + new Date(r.s.at).toLocaleDateString(undefined, { month: "long", day: "numeric", year: "numeric" })));
}
// ↑ ↓ between rows, Enter to open, on Home only. Space is left alone: it's the recording key elsewhere.
document.addEventListener("keydown", (e) => {
  if (state.screen !== "home" || $("cartPick").classList.contains("hidden") || !olRows.length) return;
  if (e.metaKey || e.ctrlKey || e.altKey || ($("hmRite") && $("hmRite").open)) return;
  const t = e.target, tag = t && t.tagName;
  if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || (tag === "BUTTON" && e.key === "Enter")) return;
  const shown = olRows.filter((r) => !r.sec.classList.contains("folded")), at = olRows.findIndex((r) => r.card.classList.contains("on"));
  if (e.key === "ArrowDown" || e.key === "ArrowUp") {
    e.preventDefault(); if (!shown.length) return;
    const k = shown.indexOf(olRows[at]), n = k < 0 ? 0 : Math.max(0, Math.min(shown.length - 1, k + (e.key === "ArrowDown" ? 1 : -1)));
    olPick(shown[n]);
  } else if (e.key === "Enter" && at >= 0 && olOpen) { e.preventDefault(); olOpen(olRows[at].c); }
});
