/* ---------- work made in the earlier Desk ----------
   For a few days in December 2026 the Desk was an app of its own, with its own folder for each work: a Sacristan.json
   beside its takes and pictures. This copies one of those folders into Studio › Sources as an ordinary cartridge.
   Every take comes across, kept or not; each is read back and compared before the cartridge is written. The ids are
   the ones that Desk packed with, so a phone that has the cartridge keeps its place. The Desk folder is only read. */
const DeskImport = (() => {
  const FILE = "Sacristan.json", TAKE = /^take-[a-f0-9-]+\.[a-z0-9]+$/, PICTURE = /^image-[a-f0-9-]+\.(jpg|png|webp)$/;
  const idOf = (w) => "desk-" + w.uid;
  const nodes = (w) => (w.tree || []).flatMap((d) => d.children).flatMap((s) => s.children);
  const members = (n, w) => (n.group ? w.items.filter((x) => x.group === n.name).map((x) => x.id) : n.children);
  const titleOf = (x) => Whole.clean(x.title) || "Untitled";
  const name = (x, none) => Whole.safe(x).replace(/^\.+/, "").slice(0, 90).trim() || none;   // short enough for any disk
  // Is this a Desk source, whole and sound? Throws what's wrong.
  function check(w) {
    const no = () => { throw new Error("This Sacristan.json isn't one this studio can read. Nothing was changed."); };
    if (!w || w.desk !== 2 || !/^[a-f0-9-]{36}$/.test(w.uid || "") || !Array.isArray(w.items) || !w.items.length || !Array.isArray(w.order) || !w.assets) no();
    const ids = new Set();
    for (const x of w.items) { if (!Number.isSafeInteger(x.id) || ids.has(x.id) || typeof x.title !== "string" || !Array.isArray(x.takes)) no(); ids.add(x.id); if (x.audio && !Object.hasOwn(w.assets, x.audio)) no(); }
    if (!w.order.every((id) => ids.has(id))) no();
    for (const n of nodes(w)) if (!members(n, w).every((id) => ids.has(id))) no();
    for (const a of Object.values(w.assets)) if (!a || !TAKE.test(a.file || "")) no();
    return w;
  }
  /* The Desk source as a cartridge: { cart, files: [{from,to}] to copy, texts: [{to,text}], pictures: [{for,from|drawn,source,licence}], notes: [] } */
  function toWhole(w) {
    check(w);
    const files = [], texts = [], notes = [], placed = new Set(), lost = new Set();
    const ext = (label) => /\.([a-z0-9]+)$/.exec(w.assets[label].file)[1];
    const c = Whole.blank({ title: Whole.clean(w.title) || "Untitled", narrator: "" });
    c.id = idOf(w); c.pace = w.daily ? "daily" : "free"; c.seek = w.daily ? "shelf" : "anywhere"; c.shelf = "";   // as Verger read the ones that Desk packed
    c.words = Object.assign(c.words || {}, w.daily ? { step: "Day", steps: "Days" } : { step: "Reading", steps: "Readings" });
    const names = new Set(), free = (folder, title, e) => { let k = 1, p; do p = `Recordings/${folder}/${name(title, "Untitled")}${k > 1 ? " " + k : ""}.${e}`; while (k++ && (names.has(p.toLowerCase()) || names.has(p.toLowerCase().replace(/\.[^.]+$/, "")))); names.add(p.toLowerCase()); names.add(p.toLowerCase().replace(/\.[^.]+$/, "")); return p; };
    c.recordings = w.items.map((x) => {
      const r = { id: "t" + x.id, title: titleOf(x), date: "" }, folder = name(x.group || "", "Recordings"), words = String(x.body || "").trim();
      for (const label of new Set(x.takes)) {
        if (!Object.hasOwn(w.assets, label)) { lost.add(label); continue; }
        if (label === x.audio) continue;
        if (!placed.has(label)) { placed.add(label); files.push({ from: w.assets[label].file, to: free("Earlier takes", `${titleOf(x)} · ${label.replace(/\.[a-z0-9]+$/i, "")}`, ext(label)) }); }
      }
      if (x.audio) {
        placed.add(x.audio); r.file = free(folder, titleOf(x), ext(x.audio)); r.how = "desk";
        r.from = w.assets[x.audio].kind === "mic" ? "Recorded in the earlier Desk" : x.audio;
        if (w.assets[x.audio].created) r.filed = new Date(w.assets[x.audio].created).toISOString().slice(0, 19) + "Z";
        files.push({ from: w.assets[x.audio].file, to: r.file, kept: titleOf(x) });
        if (words) texts.push({ to: r.file.replace(/\.[^.]+$/, "") + ".txt", text: words + "\n" });
        if (x.redo) notes.push(`The words of “${titleOf(x)}” changed after it was read. Listen to it before you pack.`);
      } else { r.draft = true; if (words) r.words = words; }
      return r;
    });
    // takes no part points at any more are kept too
    for (const label of Object.keys(w.assets)) if (!placed.has(label)) files.push({ from: w.assets[label].file, to: free("Earlier takes", label.replace(/\.[a-z0-9]+$/i, ""), ext(label)) });
    if (lost.size) notes.push(`${lost.size} earlier ${lost.size === 1 ? "take was" : "takes were"} listed but not in the folder.`);
    const by = new Map(w.items.map((x) => [x.id, x]));
    c.steps = w.order.map((id) => ({ id: "s" + id, title: titleOf(by.get(id)), tracks: ["t" + id] }));
    const doors = (w.tree || []).filter((d) => d.children.some((s) => s.children.length)).map((d) => ({ id: "d" + d.id, title: Whole.clean(d.name) || "Untitled" }));
    c.collection = { word: "Books", title: "Books", unit: "chapter", units: "chapters", sections: [] };
    for (const d of w.tree || []) for (const s of d.children) {
      const items = s.children.map((n) => ({ id: "b" + n.id, title: Whole.clean(n.name) || "Untitled", tracks: members(n, w).map((id) => "t" + id) })).filter((it) => it.tracks.length);
      if (items.length) c.collection.sections.push({ title: Whole.clean(s.name) || "Books", ...(doors.length > 1 ? { door: "d" + d.id } : {}), items });
    }
    if (doors.length > 1) c.collection.doors = doors;
    const top = Math.max(w.counter || 0, ...w.items.map((x) => x.id), 0) + 1;
    c.next = Object.assign({}, c.next, { r: top, i: top, s: top });
    // pictures go by name: the cover, a book's, a reading's own
    const pictures = [], add = (name, ref, key) => {
      if (ref == null) return;
      const drawn = Number.isInteger(ref);
      if (!drawn && !PICTURE.test(ref)) { notes.push(`The picture for “${name}” couldn't be read.`); return; }
      if (pictures.some((p) => p.for.toLowerCase() === name.toLowerCase())) { notes.push(`More than one part is called “${name}”, so only the first one's picture shows. The others are in Source › Desk.`); return; }
      const credit = drawn ? { source: "Drawn by Sacristan", licence: "Free to use in your cartridges" } : (w.credits || {})[key] || {};
      pictures.push({ for: name, ...(drawn ? { drawn: ref } : { from: ref }), source: credit.source || "", licence: credit.licence || "" });
    };
    add("Cartridge", w.n, "cover");
    for (const n of nodes(w)) add(Whole.clean(n.name) || "Untitled", (w.photos || {})[n.id], n.id);
    const heard = new Set(w.order);
    for (const x of w.items) { const ref = (w.photos || {})[x.id]; if (ref == null) continue; if (heard.has(x.id)) add(titleOf(x), ref, x.id); else notes.push(`“${titleOf(x)}” shows its book's picture now. Its own is kept in Source › Desk.`); }
    if (w.sound) notes.push("The sound settings made in the Desk aren't carried over. Finish now cleans and levels every recording the same way.");
    return { cart: c, files, texts, pictures, notes };
  }

  /* ---------- copying one in ---------- */
  const readText = async (d, name) => (await (await d.getFileHandle(name)).getFile()).text();
  async function read(folder) { return check(JSON.parse(await readText(folder, FILE))); }
  // The covers the Desk drew, so a cartridge that used one keeps it.
  function drawn(n) {
    const [bg, sun, mid, front] = SH_COVERS[n % 3];
    return `<svg xmlns="http://www.w3.org/2000/svg" width="900" height="1206" viewBox="0 0 100 134"><rect width="100" height="134" fill="${bg}"/><circle cx="${n % 2 ? 41 : 64}" cy="43" r="19" fill="${sun}"/><path d="M0 85 L30 56 58 74 84 61 100 72V134H0" fill="${mid}"/><path d="M0 72Q40 100 100 76V134H0" fill="${front}"/><g fill="${sun}">${Array.from({ length: 18 }, (_, i) => `<circle cx="${9 + (i * 23) % 85}" cy="${6 + (i * i * 7) % 44}" r=".7"/>`).join("")}</g><g stroke="${sun}" opacity=".65" fill="none">${Array.from({ length: 7 }, (_, i) => `<path d="M${53 - i * 3} ${91 + i * 5}q10 -2 ${18 + i * 2} 0"/>`).join("")}</g></svg>`;
  }
  async function drawnBlob(n) {
    const url = URL.createObjectURL(new Blob([drawn(n)], { type: "image/svg+xml" })), im = new Image();
    try { im.src = url; await im.decode(); const c = document.createElement("canvas"); c.width = 900; c.height = 1206; c.getContext("2d").drawImage(im, 0, 0, 900, 1206); return await picBlob(c, 0.92); } finally { URL.revokeObjectURL(url); }
  }
  async function bring(folder, lib, say = () => {}, stopped = () => false) {
    const w = await read(folder), sources = await lib.getDirectoryHandle("Sources", { create: true });
    const codes = new Set();
    for (const c of await cartridgesIn(sources)) { const j = await olReadCj(c); if (j && j.id === idOf(w)) return { h: c, title: j.title, already: true, notes: [] }; if (j) codes.add(j.code); }
    const plan = toWhole(w), c = plan.cart; let code = c.code, k = 2; while (codes.has(code)) code = (c.code + k++).slice(-6); c.code = code;
    const wrong = Whole.check(c).errors; if (wrong.length) throw new Error(`It can't be brought in as it is. ${wrong[0]}`);
    let name = plainName(c.title); for (k = 2; await hasDir(sources, name); k++) name = `${plainName(c.title)} ${k}`;
    const h = await sources.getDirectoryHandle(name, { create: true });
    const at = async (path) => { const p = path.split("/"), n = p.pop(); let d = h; for (const x of p) d = await d.getDirectoryHandle(x, { create: true }); return [d, n]; };
    const put = async (path, file) => { const [d, n] = await at(path); await whCopy(file, d, n); };
    const text = (s) => new File([s], "text.txt");
    let whole = false;
    try {
      const gone = [];
      for (const [i, f] of plan.files.entries()) {
        if (stopped()) throw new Error("Stopped. Nothing was brought in, and the Desk folder is unchanged.");
        say(`Copying ${i + 1} of ${plan.files.length} recordings and takes…`);
        let src; try { src = await (await folder.getFileHandle(f.from)).getFile(); } catch (e) {
          if (f.kept) throw new Error(`A recording is missing from the Desk folder: ${f.from}, kept for “${f.kept}”. Nothing was brought in.`);
          gone.push(f.to.split("/").pop()); continue;   // an earlier take no part uses: the work is whole without it
        }
        await put(f.to, src);
      }
      if (gone.length) plan.notes.push(`${gone.length === 1 ? "An earlier take wasn't" : `${gone.length} earlier takes weren't`} in the Desk folder: ${gone.join(", ")}.`);
      for (const t of plan.texts) await put(t.to, text(t.text));
      say("Bringing in the pictures…");
      await put("Source/Desk/" + FILE, await (await folder.getFileHandle(FILE)).getFile());
      for await (const [n, e] of folder.entries()) if (e.kind === "file" && PICTURE.test(n)) await put("Source/Desk/" + n, await e.getFile());
      const rows = [];
      for (const p of plan.pictures) {
        try {
          const blob = p.from ? await (await folder.getFileHandle(p.from)).getFile() : await drawnBlob(p.drawn), row = { for: p.for, picture: p.from ? "" : "A bay at evening", file: "own:" + (p.from || "drawn"), source: p.source, licence: p.licence, tone: "original", focus: "50% 50%" }, made = await picMake(blob, [50, 50], 1, "original"), id = Pictures.idOf(row);
          if (rows.some((r) => Pictures.idOf(r) === id)) continue;
          await put(`${PIC.dir}/${id}.jpg`, new File([made.full], "p.jpg")); await put(`${PIC.dir}/${id}-square.jpg`, new File([made.square], "p.jpg")); rows.push(row);
        } catch (e) { plan.notes.push(`The picture for “${p.for}” couldn't be opened. It's kept in Source › Desk.`); }
      }
      if (rows.length) await put(PIC.path, text(Pictures.text(rows)));
      if (plan.notes.length) await put("Source/Desk/What changed.txt", text(plan.notes.join("\n") + "\n"));
      const why = await whWrite(c, h); if (why) throw new Error(why);
      whole = true;
    } finally { if (!whole) await sources.removeEntry(name, { recursive: true }).catch(() => {}); }   // only the folder made just now
    return { h, title: c.title, already: false, notes: plan.notes, count: c.recordings.length };
  }

  /* ---------- Home: the works that Desk last opened in this browser ---------- */
  async function recents() {
    try { if (indexedDB.databases && !(await indexedDB.databases()).some((d) => d.name === "sacristan-desk")) return []; } catch (e) { return []; }
    const db = await new Promise((ok) => { const q = indexedDB.open("sacristan-desk"); q.onsuccess = () => ok(q.result); q.onerror = () => ok(null); q.onupgradeneeded = () => q.transaction.abort(); });
    if (!db) return [];
    try { if (!db.objectStoreNames.contains("recent")) return []; return await new Promise((ok) => { const q = db.transaction("recent").objectStore("recent").getAll(); q.onsuccess = () => ok(q.result.filter((r) => r && r.dir && r.uid).sort((a, b) => b.at - a.at)); q.onerror = () => ok([]); }); } finally { db.close(); }
  }
  async function home(have) {   // have: the ids already in the library
    const box = $("deskWorks"), list = (await recents()).filter((r) => !have.has("desk-" + r.uid));
    box.replaceChildren(); box.classList.toggle("hidden", !list.length); if (!list.length) return;
    box.append(dvEl("div", "label", "Made in the earlier Desk"), dvEl("p", "meta", (state.lib ? "" : "Your work is safe, in the folders you gave it. Set up Sacristy above first. Then ") + (state.lib ? "Bring" : "bring") + " each one in to keep working on it. Its takes and its place on phones come with it. The old folder stays as it is."));
    for (const r of list) {
      const row = dvEl("div", "vo-row"), t = dvEl("div", "vo-t"), b = dvEl("button", "btn", "Bring it in"); b.disabled = !state.lib;
      t.append(dvEl("b", "", r.title || r.dir.name), dvEl("span", "", r.dir.name)); b.setAttribute("aria-label", `Bring in ${r.title || r.dir.name}`);
      b.onclick = async () => { try { if ((await r.dir.requestPermission({ mode: "read" })) !== "granted") return toast("Allow the folder to be read, then try again."); await take(r.dir); } catch (e) { toast(e.name === "NotFoundError" ? "That folder has moved. Use Open existing… and choose it." : sayWhy(e)); } };
      row.append(t, b); box.append(row);
    }
  }
  // Bring one in with a progress panel, then open it.
  async function take(folder) {
    if (state.busy) return; if (!state.lib) throw new Error("Open your Sacristy folder first, or make one. Then bring this in.");
    const box = dvEl("dialog", "take-panel vo-form"), line = dvEl("p", "meta", "Reading it…"), stop = dvEl("button", "btn", "Stop"); let halt = false;
    line.setAttribute("role", "status"); stop.onclick = () => { halt = true; stop.disabled = true; }; box.oncancel = (e) => { e.preventDefault(); halt = true; };
    box.append(dvEl("h2", "", "Bringing it in"), line, stop); document.body.append(box); box.showModal(); state.busy = true;
    let got; try { got = await bring(folder, state.lib, (s) => (line.textContent = s), () => halt); } finally { state.busy = false; box.close(); box.remove(); }
    if (await openCartridge(got.h)) { await openCartPage(); toast(got.already ? `“${got.title}” was brought in before. This is that copy.` : [`“${got.title}” is here, with all its takes.`, ...got.notes].join(" ")); }
  }
  const isDesk = (folder) => hasFile(folder, FILE);
  return { check, toWhole, bring, take, home, isDesk, recents, idOf };
})();
if (typeof module !== "undefined") module.exports = DeskImport;
