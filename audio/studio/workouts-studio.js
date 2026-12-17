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
  const box = $("wkDays"); box.innerHTML = "";
  let week = null;
  for (const d of Workouts.outline(r.program)) {
    if (d.week !== week && r.program.weeks.length > 1) { week = d.week; const h = document.createElement("div"); h.className = "label"; h.style.marginTop = box.children.length ? "14px" : "0"; h.textContent = week; box.append(h); }
    const p = document.createElement("p"); p.style.margin = "4px 0";
    const b = document.createElement("b"); b.textContent = d.day; p.append(b, document.createTextNode(d.exercises.length ? ": " + d.exercises.join(", ") : ": rest"));
    box.append(p);
  }
  const notes = r.warnings.slice();
  if (r.fellBack) notes.unshift(`${WK.cart.workouts.split("/").pop()} isn't there, so the plain workouts file is used. Edit that one now.`);
  wkNotes(notes);
  $("wkPack").disabled = false; $("wkOpenEdit").disabled = false;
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
      toast(file ? "Saved. The earlier version is kept in Source › Older versions." : `Saved as ${f}. Name it above an exercise to show it during the rests.`);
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
}
async function wkSave() {
  const path = $("wkArea").dataset.path;
  let text = $("wkArea").value.replace(/\r\n?/g, "\n");
  if (path === Workouts.PLAIN) text = text.replace(/^\/\/\/ Made from .*\n/, "");   // edited by hand: it is the source now
  const before = await wkText(path);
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
  $("wkPack").disabled = true; wkSay("Packing…");
  try {
    const r = await wkBuild(), man = JSON.parse(JSON.stringify(r.manifest)), pics = await picPack(man);
    const fin = state.lib || await dir("Finished");
    const fh = await fin.getFileHandle(DISC_NAME, { create: true }), w = await fh.createWritable(), entries = [];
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
    const where = state.lib ? "your Cartridges folder" : "the cartridge's Finished folder";
    wkSay(`Packed “${DISC_NAME}” in ${where}: ${man.steps.length} ${man.steps.length === 1 ? T.step : T.steps}${(man.pictures || []).length ? `, with ${man.pictures.length} ${man.pictures.length === 1 ? "picture" : "pictures"}` : ""}.` +
      (missing.length ? `\nThese pictures weren't in Source, so their pages show without them: ${missing.join(", ")}.` : "") +
      "\nAirDrop it to the phones, or open it in Verger.", missing.length ? "bad" : "good");
  } catch (e) { wkSay(e.message || String(e), "bad"); }
  $("wkPack").disabled = false;
}
