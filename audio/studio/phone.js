/* ---------- a phone, drawn in Verger's look (phone.js) ----------
   A sketch of what the listener sees, beside the thing being made: New cartridge draws one, and so does
   the page editor. It is drawn from plain values, never from the cartridge on disk, so it can't change anything. */
const phEsc = (t) => String(t == null ? "" : t).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const phPlural = (w) => /s$/i.test(w) ? w : /y$/i.test(w) && !/[aeiou]y$/i.test(w) ? w.slice(0, -1) + "ies" : w + "s";
function phoneDraw(box, inner, tabs, on) {
  box.innerHTML = `<div class="ph-in">${inner}</div><div class="ph-tabs">${tabs.map((t) => `<span class="${t === on ? "on" : ""}">${phEsc(t)}</span>`).join("")}</div>`;
}
const phRows = (rows) => rows.map(([a, b, cls]) => `<div class="ph-r ${cls || ""}"><span>${phEsc(a)}</span><i>${phEsc(b || "")}</i></div>`).join("");

// New cartridge: the kind and the words chosen so far, as the phone would show them.
function ncPreview() {
  const box = $("ncPhone"); if (!box) return;
  const kind = $("ncKind").value, name = $("ncName").value.trim() || "Its name";
  if (kind === "readings") {
    const step = $("ncRStep").value, per = +$("ncPerDay").value || 1;
    let first = per === 1 ? "Emma 1" : `Emma 1-${per}`, shelfRows = [["Emma", "Start here"], ["Persuasion", ""], ["Afterword", ""]];
    if (nc.files) { try { const { books } = Readings.booksFromFiles(nc.files); const p = books.length && Readings.starterPlan(books, per)[0]; if (p) first = p.readings.join(", "); if (books.length) shelfRows = books.slice(0, 3).map((b, k) => [b.name, k ? "" : "Start here"]); } catch (e) {} }
    if (nc.custom) { first = nc.order.slice(0,per).map(f => f.caption).join(" · "); shelfRows = [[name,"Start here"]]; }
    return phoneDraw(box, `<div class="ph-eb">${phEsc(name)}</div><div class="ph-no">${phEsc(step)} 1</div><div class="ph-h">${phEsc(first)}</div>
      <p class="ph-p">${fmtN(per)} ${per === 1 ? "chapter" : "chapters"} today</p><div class="ph-play"></div>
      <div class="ph-g">Or any book, any time</div>${phRows(shelfRows)}`, ["Today", phPlural(step), "Books", "Cartridges"], "Today");
  }
  if (kind === "recordings") {
    const shelf = $("ncShelf").value, y = new Date().getFullYear();
    return phoneDraw(box, `<div class="ph-eb">${phEsc(shelf || "Cartridges")}</div><div class="ph-h">${phEsc(name)}</div>
      <p class="ph-p">Any recording, any time, newest first.</p>
      <div class="ph-g">${y}</div>${phRows([["A recording's title", "Dec 12"], ["Another one", "Nov 3"]])}
      <div class="ph-g">${y - 1}</div>${phRows([["An older one", "Jul 4"]])}`, [name, "Cartridges"], name);
  }
  if (kind === "workouts") {
    const step = $("ncWStep").value, auto = $("ncAdv").value === "auto";
    let ex = [["Squat", "3 × 5 · rest 2:00"], ["Pull Up", "3 × 8 · rest 1:30"]], day = "Day A";
    try { const t = $("ncProg").value.trim(); if (t) { const s = Workouts.summary(t); if (s.days.length) { day = s.days[0].day; ex = s.days[0].exercises.slice(0, 4).map((e) => [String(e), ""]); } } } catch (e) {}
    return phoneDraw(box, `<div class="ph-eb">${phEsc(name)}</div><div class="ph-no">${phEsc(step)} 1</div><div class="ph-h">${phEsc(day)}</div>
      ${phRows(ex)}<div class="ph-play"></div><p class="ph-p">${auto ? "After each rest it goes on by itself." : "After each rest, a tap starts the next set."}</p>`, ["Today", phPlural(step), "Cartridges"], "Today");
  }
  const step = $("ncStep").value, group = $("ncGroup").value, daily = $("ncPace").value === "daily";
  const lock = daily ? "Opens tomorrow" : "";
  return phoneDraw(box, `<div class="ph-eb">${phEsc(name)}</div><div class="ph-no">${phEsc(step)} 1</div><div class="ph-h">The first one's name</div>
    <p class="ph-p">What it's for, in a line.</p><div class="ph-play"></div>
    <div class="ph-g">${phEsc(group)} 1</div>${phRows([[`${step} 1`, "Today", "on"], [`${step} 2`, lock], [`${step} 3`, lock]])}`,
    ["Today", phPlural(step), "Library", "Cartridges"], "Today");
}
// The four ways to start: a card each. The hidden list keeps the choice, so everything that reads it still works.
function ncShowDefaults() {
  $("ncDefaults").textContent = [$("ncStep").value, $("ncGroup").value, $("ncPace").value === "daily" ? "One a day" : "Any pace", $("ncNarr").value.trim()].filter(Boolean).join(" · ");
}
$("ncRead").addEventListener("input", ncShowDefaults);
function ncKindCards() {
  ncShowDefaults();
  const k = $("ncKind").value;
  for (const b of $("ncKinds").querySelectorAll("button")) b.setAttribute("aria-checked", String(b.dataset.k === k));
}
$("ncKinds").addEventListener("click", (e) => {
  const b = e.target.closest("button[data-k]"); if (!b) return;
  $("ncKind").value = b.dataset.k; ncKindShown();
});
for (const id of ["ncName", "ncStep", "ncGroup", "ncPace", "ncRStep", "ncPerDay", "ncShelf", "ncWStep", "ncAdv", "ncProg"]) $(id).addEventListener("input", () => ncPreview());
for (const id of ["ncStep", "ncGroup", "ncPace", "ncRStep", "ncPerDay", "ncShelf", "ncWStep", "ncAdv"]) $(id).addEventListener("change", () => ncPreview());
