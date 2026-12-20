/* ---------- workouts: a cartridge of training days made from a lifting program, with no recordings ----------
   cartridge.json "workouts" names the source: a Liftosaur program (Source/<name>.liftoscript) or the plain
   Source/workouts.txt. Sacristan shows the days, lets the source be edited here, and packs the cartridge for Verger.
   While the program is the source, Source/workouts.txt is written again from it each time, so a plain copy is always
   there to edit by hand if the program ever goes away. The logic is in workouts.js (tested in Node). */
const WK = { cart: null, r: null };
const wkText = async (path) => { try { return new TextDecoder().decode(await readFile(path)); } catch (e) { return null; } };
const wkSay = (text, cls) => { const b = $("wkRes"); b.textContent = text; b.className = "result " + (cls || ""); b.classList.toggle("hidden", !text); };

// Called by openCartridge when cartridge.json has a "workouts" line.
async function openWorkouts(h, cj) {
  if (!cj.code || !/^[A-Z0-9]{2,6}$/.test(cj.code)) throw Object.assign(new Error(`“${h.name}” › cartridge.json needs a short code, like "LIFT".`), { cartridge: true });
  WK.cart = Workouts.settings(cj);
  state.root = h; state.workouts = true;
  DATA = { title: cj.title }; CART = WK.cart; W = WK.cart.words; T = Object.fromEntries(Object.entries(W).map(([k, v]) => [k, v.toLowerCase()]));
  DISC_NAME = cartFile(cj);
  document.title = `Sacristan · ${cj.title}`; $("cartTitle").textContent = cj.title;
  if (state.lib) await kv.set("cart", h.name); else await kv.set("root", h);
  return true;
}

// Read the source, work out the days, and keep the plain copy current.
async function wkBuild() {
  WK.r = await Workouts.build(WK.cart, wkText);
  if (WK.r.plain != null && (await wkText(Workouts.PLAIN)) !== WK.r.plain) await writeFile(Workouts.PLAIN, WK.r.plain);
  return WK.r;
}

async function showWorkouts() {
  show("workouts");
  $("wkTitle").textContent = WK.cart.title;
  $("wkEdit").classList.add("hidden"); $("wkPage").classList.add("hidden"); $("wkMain").classList.remove("hidden"); wkSay(""); navPaint();
  $("wkNewPage").onclick = () => wkPageEdit(null);
  $("wkPack").disabled = true;
  $("wkPack").onclick = wkPack; $("wkOpenEdit").onclick = wkOpenEdit; $("wkPics").onclick = wkPictures;
  $("wkSave").onclick = wkSave; $("wkCancel").onclick = showWorkouts;
  try { await wkBuild(); } catch (e) { $("wkSub").textContent = ""; $("wkDays").innerHTML = ""; wkNotes([]); wkSay(e.message || String(e), "bad"); $("wkOpenEdit").disabled = false; wkPagesList(); return; }
  wkPagesList();
  const r = WK.r, m = r.manifest, weeks = new Set(m.steps.map((s) => s.group)).size || 1;
  $("wkSub").textContent = `${m.steps.length} ${m.steps.length === 1 ? T.step : T.steps} over ${weeks} ${weeks === 1 ? T.group : T.groups}, from ${r.from.split("/").pop()}. After each rest: ${WK.cart.advance === "auto" ? "it goes on by itself" : "a tap goes on"}.`;
  wkDaysPaint(r);
  const notes = r.warnings.slice();
  if (r.fellBack) notes.unshift(`${WK.cart.workouts.split("/").pop()} isn't there, so the plain workouts file is used. Edit that one now.`);
  wkNotes(notes);
  $("wkPack").disabled = false; $("wkOpenEdit").disabled = false;
}
// The days, as the cartridge page shows the other kinds (outline.js): the phone beside the list, by week.
function wkDaysPaint(r) {
  const box = $("wkDays"); box.innerHTML = ""; showEdition(box); box.className = "olp";
  box.append(dvEl("p", "olp-about", OL_KINDS.workouts.page));
  const days = Workouts.outline(r.program), weeks = [];
  for (const d of days) { let g = weeks[weeks.length - 1]; if (!g || g.title !== d.week) weeks.push((g = { title: d.week, items: [] })); g.items.push(d); }
  const many = r.program.weeks.length > 1, ex = (d) => (d.exercises.length ? d.exercises.join(", ") : "Rest");
  const groups = weeks.map((g, k) => ({ title: many ? g.title : "", count: `${g.items.length} ${g.items.length === 1 ? T.step : T.steps}`, open: k === 0,
    items: g.items.map((d) => ({ title: d.day, sub: ex(d), open: wkOpenEdit })) }));
  const first = days[0], tabs = ["Today", W.steps, "Cartridges"];
  const draw = (tab) => tab === "Today" ? olPhToday(WK.cart.title, first ? `${W.step} 1` : "", first ? first.day : "No days yet", first ? ex(first) : "")
    : tab === W.steps ? olPhList(WK.cart.title, W.steps, weeks.map((g, k) => ({ t: many ? g.title : "", rows: g.items.map((d, j) => [d.day, k === 0 && j === 0 ? "Today" : "", k === 0 && j === 0 ? "on" : ""]) })))
    : olPhCarts(WK.cart.title);
  const grid = dvEl("div", "olp-grid"), side = dvEl("div", "olp-side"), main = dvEl("div", "olp-main");
  const ph = dvEl("div", "phone olp-phone"), at = { tab: "Today" };
  const paint = () => {
    phoneDraw(ph, draw(at.tab), tabs, at.tab);
    ph.querySelectorAll(".ph-tabs span").forEach((sp, k) => { sp.tabIndex = 0; sp.setAttribute("role", "tab"); sp.onclick = () => { at.tab = tabs[k]; paint(); }; sp.onkeydown = (e) => { if (e.key === "Enter") sp.onclick(); }; });
  };
  paint();
  const cap = dvEl("p", "olp-cap", "What the phone will show, from what's here now. Press a tab to see that screen.");
  side.append(ph, cap);
  // the phone as Verger itself (outline.js olVerger): the workouts as packed, their pictures read only when asked for
  if (r.manifest) olVerger(side, ph, cap, async () => {
    const man = JSON.parse(JSON.stringify(r.manifest)), files = new Map();
    for (const src of r.images || []) files.set(src, () => olFileAt("Source/" + src));
    await picPreview(man, files);
    return { manifest: man, files };
  });
  const card = dvEl("div", "olp-card");
  card.append(olPlace({ key: "path", name: "The path", how: `In order, one a ${T.step}`, groups, adds: [{ text: "Edit the workouts", go: wkOpenEdit }] }));
  main.append(card, wkShelfRow()); grid.append(side, main); box.append(grid);
}
// Which shelf it sits on among the cartridges on a phone: the one shelf row every kind has (outline.js olShelfRow).
function wkShelfRow() {
  return olShelfRow({ value: WK.cart.shelf || "", done: () => showWorkouts(), save: async (name) => {
    try {
      const cj = await readJSON("cartridge.json", null); if (!cj) return "Couldn't read cartridge.json.";
      if (name) cj.shelf = name; else delete cj.shelf;
      await writeJSON("cartridge.json", cj);
      if (name) WK.cart.shelf = name; else delete WK.cart.shelf;
      toast("Saved. Pack for Verger to send it to the phones.");
    } catch (e) { return `Couldn't save: ${e.message || e}`; }
  } });
}
// Pages shown during rests (Source/pages/*.md), each written in the one page editor (page-editor.js).
async function wkPageFiles() {
  const out = [];
  try { let d = await state.root.getDirectoryHandle("Source"); d = await d.getDirectoryHandle("pages"); for await (const [n, h] of d.entries()) if (h.kind === "file" && /\.(md|markdown)$/i.test(n)) out.push(n); } catch (e) {}
  return out.sort((a, b) => a.localeCompare(b));
}
async function wkPagesList() {
  const box = $("wkPages"); box.innerHTML = "";
  const files = await wkPageFiles(), used = {};
  if (WK.r) for (const wk of WK.r.program.weeks) for (const d of wk.days) for (const ex of d.exercises) if (ex.page) (used[ex.page] = used[ex.page] || new Set()).add(ex.name || ex.title || "");
  if (!files.length) { box.append(dvEl("p", "small muted", "None yet. A page can hold how to do a lift, a breathing pattern, pictures of the form.")); return; }
  for (const f of files) {
    const r = dvEl("div", "wk-pg"), u = used[f] ? [...used[f]].filter(Boolean) : [];
    let title = VergerPages.titleOf(f); try { title = VergerPages.fromFile("pages/" + f, (await wkText("Source/pages/" + f)) || "").title || title; } catch (e) {}
    r.append(dvEl("b", "", title), dvEl("span", "", u.length ? `During the rests of ${u.slice(0, 3).join(", ")}${u.length > 3 ? ` and ${u.length - 3} more` : ""}` : "Not shown yet: no exercise names it"));
    const e = dvEl("a", "", "Edit"); e.onclick = () => wkPageEdit(f); r.append(e); box.append(r);
  }
}
async function wkPageEdit(file) {
  let name = "", blocks = [{ t: "p", text: "" }];
  if (file) { const raw = await wkText("Source/pages/" + file); const g = VergerPages.fromFile("pages/" + file, raw || ""); name = g.title || VergerPages.titleOf(file); blocks = g.blocks; }
  $("wkMain").classList.add("hidden"); const box = $("wkPage"); box.classList.remove("hidden"); box.innerHTML = ""; wkSay("");
  const ed = dvEl("div", "card"); box.append(ed);
  pageEditor(ed, { name, blocks, nameLabel: "Its name. The file in Source › pages is named after it",
    cancel: () => showWorkouts(),
    save: async ({ name: title, blocks: bl }) => {
      const f = file || `${plainName(title) || "Page"}.md`;
      if (!file && (await wkPageFiles()).includes(f)) return `There's already a page called ${title}.`;
      const old = file ? await wkText("Source/pages/" + file) : null;
      if (old != null) await writeFile(`Source/Older versions/${f.replace(/(\.[^.]+)$/, ` ${new Date().toISOString().slice(0, 16).replace("T", " ").replace(":", ".")}$1`)}`, old);
      await writeFile("Source/pages/" + f, `# ${title}\n\n${peMarkdown(bl)}\n`);
      toast(file ? "Saved. The earlier version is kept in Source › Older versions." : `Page saved. Choose it in Edit the workouts › Pages during rests.`);
      showWorkouts(); return "";
    } });
  window.scrollTo(0, 0); navPaint();
}
function wkNotes(list) {
  $("wkNoteList").innerHTML = "";
  for (const n of list) { const li = document.createElement("li"); li.textContent = n; $("wkNoteList").append(li); }
  $("wkNotes").classList.toggle("hidden", !list.length);
}

// Edit the source by hand: the program while there is one, otherwise the plain file.
async function wkOpenEdit() {
  const path = WK.r ? WK.r.from : WK.cart.workouts;
  const text = (await wkText(path)) ?? (await wkText(Workouts.PLAIN)) ?? "# Week 1\n## Day 1\n";
  $("wkEditName").textContent = path.split("/").pop();
  $("wkArea").value = text; $("wkArea").dataset.path = path;
  $("wkMain").classList.add("hidden"); $("wkEdit").classList.remove("hidden"); wkSay("");
  $("wkArea").focus(); navPaint();
  $("restChoices")?.remove(); $("wkArea").oninput = null;
  const pages = [];
  for (const file of await wkPageFiles()) {
    const page = VergerPages.fromFile("pages/" + file,await wkText("Source/pages/" + file));
    pages.push([file,page.title || VergerPages.titleOf(file)]);
  }
  if (!pages.length) return;
  const area = $("wkArea"), box = dvEl("div","edition-note");
  $("restChoices")?.remove(); box.id = "restChoices"; area.before(box);
  function paint() {
    box.replaceChildren(dvEl("h3","","Pages during rests"));
    const lines = area.value.split("\n");
    let day = "", directive = -1;
    lines.forEach((raw,i) => {
      const line = raw.trim();
      if (!line || line.startsWith("#")) { directive = -1; if (line.startsWith("## ")) day = line.slice(3); return; }
      if (/^\/\/\/\s*page:/i.test(line)) { directive = i; return; }
      if (line.startsWith("//")) return;
      const at = directive; directive = -1;
      const current = at < 0 ? "" : lines[at].split(":").slice(1).join(":").trim();
      const label = dvEl("label","edlabel",day + " · " + line.split("/")[0].trim() + " · Rest page");
      const select = dvEl("select","dv-input"); select.add(new Option("No page",""));
      for (const [value,title] of pages) select.add(new Option(title,value));
      if (current && !pages.some(([f]) => f === current)) select.add(new Option("Missing page · " + current,current));
      select.value = current;
      select.onchange = () => {
        if (at >= 0) lines.splice(at,1);
        if (select.value) lines.splice(i - (at >= 0 ? 1 : 0),0,"/// page: " + select.value);
        area.value = lines.join("\n"); paint();
      };
      label.append(select); box.append(label);
    });
  }
  area.oninput = paint; paint();
}
async function wkSave() {
  const path = $("wkArea").dataset.path;
  let text = $("wkArea").value.replace(/\r\n?/g, "\n");
  if (path === Workouts.PLAIN) text = text.replace(/^\/\/\/ Made from .*\n/, "");   // edited by hand: it is the source now
  const before = await wkText(path);
  if (before && before !== text) await writeFile("Source/Older versions/workouts " + dvStamp() + ".txt",before);
  await writeFile(path, text);
  try { await Workouts.build(Object.assign({}, WK.cart, { workouts: path }), wkText); }
  catch (e) { wkSay(`Saved, but it needs a fix before it can be packed: ${e.message}`, "bad"); return; }
  if (path === Workouts.PLAIN && WK.cart.workouts !== path) {   // the program went away: the plain file is the source from now on
    const cj = await readJSON("cartridge.json", null);
    if (cj) { cj.workouts = path; await writeJSON("cartridge.json", cj); WK.cart.workouts = path; }
  }
  await showWorkouts();
  toast(before === text ? "Nothing changed." : "Saved. Pack for Verger to send it to the phones.");
}

/* ---------- Pictures: one for each workout, shown on every day that does it, and one for the cartridge ----------
   The same page as every other cartridge's (pictures-studio.js), on the director's screen with a short list beside it. */
function wkPicCtx() {
  return { title: WK.cart.title, unit: "workout", units: "workouts", what: "a training program", page: false,
    cover: "The cartridge's own picture shows wherever a workout has none.",
    names: () => (WK.r ? Pictures.names(WK.r.manifest, { steps: true }) : []), render: () => wkPicRender(), saved: () => {}, busy: () => {} };
}
async function wkPictures() {
  if (!WK.r) { try { await wkBuild(); } catch (e) { wkSay(e.message || String(e), "bad"); return; } }
  if (!PIC.loaded) { try { await picLoad(); } catch (e) {} }
  PIC.edit = null; show("director"); wkPicRender(); window.scrollTo(0, 0);
}
function wkPicRender() {
  const st = $("dvState"); st.innerHTML = "";
  st.append(dvEl("span", "", "Pack for Verger to put the pictures in the cartridge"));
  const b = dvEl("button", "btn primary", "Pack for Verger");
  b.onclick = async () => { if (PIC.busy) return; await showWorkouts(); wkPack(); };
  st.append(b);
  const rail = $("dvRail"); rail.innerHTML = "";
  const box = dvEl("div", "grp"); box.style.marginTop = "0"; box.append(dvEl("h4", "", "The cartridge"));
  const back = dvEl("div", "srow plain"); back.append(dvEl("i"), dvEl("span", "th", "The workouts")); back.onclick = () => navCart();
  const here = dvEl("div", "srow plain on"); here.append(dvEl("i"), dvEl("span", "th", "Pictures"));
  box.append(back, here); rail.append(box);
  picSheet(wkPicCtx());
}

// One zip: verger.json and the pictures its pages show, then the cartridge's own pictures (pictures-studio.js).
async function wkPack() {
  if (state.busy) return;
  state.busy = true; $("wkPack").disabled = true; wkSay("Packing…");
  try {
    const r = await wkBuild(), man = JSON.parse(JSON.stringify(r.manifest)), pics = await picPack(man);
    const fin = (await fdFin()) || await dir("Finished");
    man.exportedAt = new Date().toISOString();
    const w = await beginEdition(fin,{count:man.steps.length,unit:"days"}), entries = [];
    let off = 0;
    const put = async (bytes) => { await w.write(bytes); off += bytes.length; };
    const add = async (name, data, size, crc, meth) => { entries.push({ name, crc, csize: data.length, size, method: meth, off }); await put(Finish.zipLocal(name, crc, data.length, size, meth)); await put(data); };
    const missing = [];
    try {
      const json = new TextEncoder().encode(JSON.stringify(man));
      let body = json, method = 0;
      if (window.CompressionStream) { body = new Uint8Array(await new Response(new Blob([json]).stream().pipeThrough(new CompressionStream("deflate-raw"))).arrayBuffer()); method = 8; }
      await add("verger.json", body, json.length, Finish.crcEnd(Finish.crc32(json)), method);
      for (const src of r.images) {
        let data; try { data = await readFile("Source/" + src); } catch (e) { missing.push(src); continue; }
        await add(src, data, data.length, Finish.crcEnd(Finish.crc32(data)), 0);
      }
      for (const f of pics.files) await add(f.src, f.data, f.data.length, Finish.crcEnd(Finish.crc32(f.data)), 0);
      for (const part of Finish.zipCentral(entries, off)) await w.write(part);
      await w.close();
    } catch (e) { try { await w.abort(); } catch (e2) {} throw e; }
    try { DISC_TIDIED = await tidyCartridges(fin, WK.cart, DISC_NAME); } catch (e) {}
    const where = state.lib ? outName() : "the cartridge's Finished folder";
    wkSay(`Packed “${DISC_NAME}” in ${where}: ${man.steps.length} ${man.steps.length === 1 ? T.step : T.steps}${(man.pictures || []).length ? `, with ${man.pictures.length} ${man.pictures.length === 1 ? "picture" : "pictures"}` : ""}.` +
      (missing.length ? `\nThese pictures weren't in Source, so their pages show without them: ${missing.join(", ")}.` : "") +
      "\nAirDrop it to the phones, or open it in Verger.", missing.length ? "bad" : "good");
  } catch (e) { wkSay(e.message || String(e), "bad"); }
  state.busy = false; $("wkPack").disabled = false;
  showEdition($("wkDays"));
}
