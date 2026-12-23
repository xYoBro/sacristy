/* ---------- the shell every screen shares: the header, Desk or Record, and covers ----------
   Desk is where a cartridge is planned, written and arranged. Record is where it's read aloud and finished.
   nav.js names the way here (the trail); this paints the rest of the same header, so it is the same on every screen. */
const SH_GLYPH = {
  desk: "M3 4h18v16H3z M9 4v16 M12 9h6 M12 13h4",
  record: "M9 6a3 3 0 0 1 6 0v6a3 3 0 0 1-6 0z M5 11v1a7 7 0 0 0 14 0v-1 M12 19v3 M9 22h6",
  finish: "M2 10v4 M7 6v12 M12 2v20 M17 6v12 M22 10v4",
  guide: "M12 6Q8 3 2 5v14q6-2 10 1 4-3 10-1V5q-6-2-10 1v14",
  edit: "M3 21l1-5L17 3a2.8 2.8 0 0 1 4 4L8 20z M14 6l4 4",
};
const SH_MARK = '<svg viewBox="0 0 26 30" aria-hidden="true"><path d="M1 4q6 -2 11 2v22q-5 -4 -11 -2zM14 6q5 -4 11 -2v22q-6 -2 -11 2z"/></svg>';
const shGlyph = (k, size = 19) => `<svg aria-hidden="true" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="${SH_GLYPH[k]}"/></svg>`;

// The two halves of the open cartridge, or null where there is only one (a training program has nothing to record).
function shHalves() {
  if (!navOpen() || state.workouts) return null;
  if (state.whole) return WH.cart.importedEdition ? null : { name: "Record", glyph: "record", go: () => showWhole() };
  if (state.readings) return { name: "Finish", glyph: "finish", go: () => showReadings() };
  return { name: "Record", glyph: "record", go: () => openLibrary() };
}
const SH_RECORD = new Set(["library", "setup", "record", "done", "readings", "whole"]);
const SH_DESK = new Set(["director"]);

function shPaint() {
  const el = state.screen && $(state.screen), trail = el && el.querySelector(".trail");
  if (!trail) return;
  let box = trail.parentElement;
  if (box.classList.contains("bar")) { const hd = document.createElement("div"); hd.className = "hd"; trail.replaceWith(hd); hd.append(trail); box = hd; }
  const home = trail.querySelector(".home"); if (home && !home.querySelector("svg")) home.insertAdjacentHTML("afterbegin", SH_MARK);
  for (const old of box.querySelectorAll(":scope > .switcher, :scope > .hd-right")) old.remove();
  const sw = Object.assign(document.createElement("div"), { className: "switcher none" }), half = SH_DESK.has(state.screen) || SH_RECORD.has(state.screen) ? shHalves() : null;
  if (half) {
    sw.className = "switcher"; sw.setAttribute("role", "group"); sw.setAttribute("aria-label", "Desk or " + half.name);
    const add = (name, glyph, on, go) => {
      const b = document.createElement("button"); b.type = "button"; b.innerHTML = shGlyph(glyph); b.append(name);
      if (on) b.setAttribute("aria-current", "page");
      b.onclick = () => { if (!on) go(); };
      sw.append(b);
    };
    const desk = SH_DESK.has(state.screen);
    add("Desk", "desk", desk, navCart);
    add(half.name, half.glyph, !desk, () => navGo("record", half.go));
  }
  const right = document.createElement("div"); right.className = "hd-right";
  const help = document.createElement("button"); help.type = "button"; help.className = "hd-help"; help.innerHTML = shGlyph("guide"); help.append("Guide");
  help.onclick = () => $("quickHelp").showModal();
  right.append(help); box.append(sw, right);
  if (state.screen === "director") shTitle();
}
// The cartridge's cover and name, over its pages. ✎ goes to the page where its name is changed.
function shTitle() {
  const name = $("dvName"), t = navTitle();
  const edit = document.createElement("button"); edit.type = "button"; edit.innerHTML = shGlyph("edit", 17); edit.title = "Change its name"; edit.setAttribute("aria-label", "Change its name");
  edit.onclick = () => { const row = [...$("dvRail").querySelectorAll(".srow")].find((r) => /^Name and pace/.test(r.textContent.trim())); if (row) row.click(); };
  name.replaceChildren(document.createTextNode(t), edit); if (standNow?.root === state.root) showStanding(standNow.copy);
  const c = $("dvCover"), key = state.root.name + "|" + t;
  if (c.dataset.key === key && !(typeof PIC !== "undefined" && PIC.changed)) return;
  c.dataset.key = key; c.replaceChildren(olCover({ title: t, c: state.root }));
}

// A cover drawn for a cartridge with no picture of its own: the same hills, in colours that go with its name.
const SH_COVERS = [["#233944", "#f6d6a0", "#667f7e", "#142732"], ["#bf6445", "#ffdc9f", "#edaf72", "#793b31"], ["#58694e", "#f6e2ae", "#a5ab7c", "#283f36"], ["#4d4a63", "#f0cfae", "#8a86a0", "#2a2840"], ["#7a4a3d", "#f4d9a8", "#c08e6c", "#3f2722"]];
function shDrawnCover(title) {
  let h = 0; for (const ch of String(title)) h = (h * 31 + ch.codePointAt(0)) >>> 0;
  const [bg, sun, mid, front] = SH_COVERS[h % SH_COVERS.length], x = 34 + (h >> 4) % 34;
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 100 134"); svg.setAttribute("preserveAspectRatio", "xMidYMid slice"); svg.setAttribute("aria-hidden", "true");
  svg.innerHTML = `<rect width="100" height="134" fill="${bg}"/><circle cx="${x}" cy="43" r="19" fill="${sun}"/><path d="M0 85 L30 56 58 74 84 61 100 72V134H0" fill="${mid}"/><path d="M0 72Q40 100 100 76V134H0" fill="${front}"/><path d="M4 0V134" stroke="#000" opacity=".16" stroke-width="3"/>`;
  return svg;
}
