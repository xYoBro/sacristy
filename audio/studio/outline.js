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

/* ---------- Home: one card for each cartridge ---------- */
let olCardsAt = 0;
async function olHomeCards(carts, open) {
  const box = $("cartPick"), me = ++olCardsAt, all = [];   // built whole, then shown at once: a second call (Home shown again) wins
  for (const c of carts) {
    const s = await kv.get(`summary:${c.name}`).catch(() => null);
    const card = dvEl("div", "hm-card");
    const t = dvEl("div", "hm-t"); t.append(dvEl("b", "", (s && s.title) || c.name));
    t.append(dvEl("span", "hm-line", s ? s.line : "Not opened on this Mac yet"));
    if (s && s.next) t.append(dvEl("span", "hm-next", "Next: " + s.next));
    const b = dvEl("button", "btn", "Open");
    b.onclick = () => open(c); card.onclick = (e) => { if (e.target !== b) open(c); };
    card.append(t, b); all.push(card);
  }
  if (me !== olCardsAt) return;
  box.replaceChildren(...all); box.classList.remove("hidden");
}
