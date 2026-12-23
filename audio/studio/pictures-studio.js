/* ---------- Pictures: one picture for each book, by one artist, chosen with an LLM or by hand (pictures.js) ----------
   A page of the director's view. An LLM suggests a picture for each book with a line on why; each shows here straight
   from Wikimedia Commons, to keep or change one by one. Get the pictures fetches each (public domain only), evens out
   its tone so the set looks like one, and keeps it in Source › Pictures with a square copy for the player's ring.
   Packing puts them in the cartridge (picPack). Source/pictures.tsv holds the choices; the earlier file is kept in
   Source › Older versions. Nothing here touches a recording. */
const PIC = { path: "Source/pictures.tsv", dir: "Source/Pictures", text: "", rows: [], problems: [], have: new Set(), urls: new Map(),
  artist: "", want: "", answer: "", edit: null, busy: false, finding: null, stop: false, line: "", lineCls: "", ctx: null, loaded: false };
const PIC_TONE = { ink: [30, 24, 19], paper: [238, 229, 211] };   // engravings are evened out to one warm paper and ink

async function picLoad() {
  const root = state.root, text = await readFile(PIC.path).then((b) => new TextDecoder().decode(b), () => ""), have = new Set();
  try { for await (const [name] of (await root.getDirectoryHandle("Source").then((d) => d.getDirectoryHandle(PIC.dir.split("/")[1]))).entries()) have.add(name); } catch (e) {}
  if (state.root !== root) return;   // another cartridge was opened meanwhile
  const p = Pictures.parse(text); PIC.text = text; PIC.rows = p.rows; PIC.problems = p.problems; PIC.have = have;
  const a = PIC.rows.map((r) => r.artist).find(Boolean); if (a && !PIC.artist) PIC.artist = a;
  PIC.loaded = true;
}
// Another cartridge is opening: forget this one's pictures (openCartridge).
function picReset() {
  PIC.loaded = false; PIC.edit = null; PIC.line = ""; PIC.lineCls = ""; PIC.answer = ""; PIC.artist = ""; PIC.want = ""; PIC.rows = []; PIC.text = ""; PIC.have = new Set(); PIC.ctx = null;
  for (const u of PIC.urls.values()) URL.revokeObjectURL(u); PIC.urls.clear();
}
// What the pictures add to a cartridge's "is the phone's copy up to date" mark: nothing at all while it has none, so a
// cartridge without pictures is marked exactly as before.
const picSig = () => (PIC.text.trim() ? PIC.text + [...PIC.have].sort().join(",") : "");
async function picSigNow() { if (!PIC.loaded) { try { await picLoad(); } catch (e) {} } return picSig(); }
const picHas = (id) => PIC.have.has(`${id}.jpg`) && PIC.have.has(`${id}-square.jpg`);
async function picSave(rows) {
  const next = Pictures.text(Pictures.order(rows, PIC.ctx ? PIC.ctx.names() : []));
  if (next === PIC.text) return;
  if (PIC.text.trim()) await writeFile(`Source/Older versions/pictures ${dvStamp()}.tsv`, PIC.text);
  await writeFile(PIC.path, next);
  PIC.text = next; const p = Pictures.parse(next); PIC.rows = p.rows; PIC.problems = p.problems;
  if (PIC.ctx && PIC.ctx.saved) PIC.ctx.saved(next);
}
// AI help with pictures, for How this was made (madebyhand.js helpLines): which AI and how many it suggested, nothing more.
async function picHelped(helper, count) {
  try { const list = await readJSON("Source/helped.json", []); const next = Array.isArray(list) ? list : [];
    next.push({ what: "pictures", at: new Date().toISOString(), helper, suggested: count }); await writeJSON("Source/helped.json", next); } catch (e) { /* the pictures are fine without it */ }
}
async function picUrl(name) {   // a fetched picture, shown from its own file
  if (PIC.urls.has(name)) return PIC.urls.get(name);
  const u = URL.createObjectURL(new Blob([await readFile(`${PIC.dir}/${name}`)], { type: "image/jpeg" }));
  PIC.urls.set(name, u); return u;
}
function picForget(id) { for (const n of [`${id}.jpg`, `${id}-square.jpg`]) { const u = PIC.urls.get(n); if (u) URL.revokeObjectURL(u); PIC.urls.delete(n); } }

/* ---------- making a picture: one size, one tone ---------- */
const picBlob = (c, q) => new Promise((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error("The picture couldn't be made."))), "image/jpeg", q));
// A picture's bytes → { full, square } as JPEGs: at most 1400 px on its long side, and a 640 px square around focus.
// A picture with almost no colour (an engraving, an old print) is levelled and set in one warm ink and paper.
async function picOriginal(blob) {
  const name = Array.from(crypto.getRandomValues(new Uint32Array(4)), n => n.toString(16).padStart(8, "0")).join("") + ".image";
  await writeFile(`${PIC.dir}/Originals/${name}`, blob); PIC.have.add("Originals");
  return name;
}
async function picMake(blob, focus, zoom = 1, tone = "auto", preview) {
  let bmp;
  try { bmp = await createImageBitmap(blob); } catch (e) { throw new Error("That file isn't a picture this browser can open (a .jpg or .png works)."); }
  const k = Math.min(1, 1400 / Math.max(bmp.width, bmp.height)), w = Math.max(1, Math.round(bmp.width * k)), h = Math.max(1, Math.round(bmp.height * k));
  const c = document.createElement("canvas"); c.width = w; c.height = h;
  const g = c.getContext("2d", { willReadFrequently: true }); g.fillStyle = "#fff"; g.fillRect(0, 0, w, h); g.drawImage(bmp, 0, 0, w, h);
  const im = g.getImageData(0, 0, w, h), d = im.data;
  let sat = 0, n = 0;
  for (let i = 0; i < d.length; i += 4 * 31) { const mx = Math.max(d[i], d[i + 1], d[i + 2]), mn = Math.min(d[i], d[i + 1], d[i + 2]); sat += mx ? (mx - mn) / mx : 0; n++; }
  const mono = sat / Math.max(1, n) < 0.14;
  if (tone === "warm" || (tone !== "original" && mono)) {
    const hist = new Uint32Array(256), L = new Uint8Array(w * h);
    for (let i = 0, j = 0; i < d.length; i += 4, j++) { const l = (d[i] * 299 + d[i + 1] * 587 + d[i + 2] * 114) / 1000 | 0; L[j] = l; hist[l]++; }
    const at = (f) => { let s = 0; for (let v = 0; v < 256; v++) { s += hist[v]; if (s >= f * w * h) return v; } return 255; };
    const lo = at(0.004), hi = Math.max(lo + 16, at(0.996)), { ink, paper } = PIC_TONE;
    for (let i = 0, j = 0; i < d.length; i += 4, j++) {
      const v = Math.min(1, Math.max(0, (L[j] - lo) / (hi - lo)));
      d[i] = ink[0] + v * (paper[0] - ink[0]); d[i + 1] = ink[1] + v * (paper[1] - ink[1]); d[i + 2] = ink[2] + v * (paper[2] - ink[2]);
    }
    g.putImageData(im, 0, 0);
  }
  if (preview) return preview(c);
  const full = await picBlob(c, 0.84);
  const s = picSquare(c, focus, zoom);
  return { full, square: await picBlob(s, 0.86), mono, width: w, height: h, from: [bmp.width, bmp.height] };
}
function picSquare(c, focus, zoom) {
  const w = c.width, h = c.height;
  const [fx, fy] = focus || [50, 35], side = Math.min(w, h) / Math.max(1, Math.min(3, Number(zoom) || 1));
  const sx = Math.min(w - side, Math.max(0, (fx / 100) * w - side / 2)), sy = Math.min(h - side, Math.max(0, (fy / 100) * h - side / 2));
  const s = document.createElement("canvas"); s.width = s.height = Math.max(1, Math.round(Math.min(640, side)));
  s.getContext("2d").drawImage(c, sx, sy, side, side, 0, 0, s.width, s.height);
  return s;
}
async function picKeep(id, made) {
  await writeFile(`${PIC.dir}/${id}.jpg`, made.full); await writeFile(`${PIC.dir}/${id}-square.jpg`, made.square);
  PIC.have.add(`${id}.jpg`); PIC.have.add(`${id}-square.jpg`); picForget(id);
}

/* ---------- fetching from Wikimedia Commons, politely: one file at a time ---------- */
let picWait = (ms) => new Promise((r) => setTimeout(r, ms));
async function picGet(url, kind) {   // fetch with a pause and a few tries when Commons asks to slow down
  for (let tries = 0; ; tries++) {
    let r;
    try { r = await fetch(url, { mode: "cors", credentials: "omit" }); }
    catch (e) { if (tries < 2) { await picWait(3000); continue; } throw new Error("Wikimedia Commons couldn't be reached. Check the internet connection and press Get the pictures again."); }
    if (r.ok) return kind === "json" ? r.json() : r.blob();
    if ((r.status === 429 || r.status >= 500) && tries < 3) { await picWait(20000 * (tries + 1)); continue; }
    if (r.status === 429) throw Object.assign(new Error("Wikimedia Commons asks to slow down. Everything fetched so far is kept: press Get the pictures again in a few minutes."), { slow: true });
    throw Object.assign(new Error(`Wikimedia Commons answered ${r.status}.`), { status: r.status });
  }
}
// Every row with a Commons file and no picture yet (or all of them, again): look up its licence, fetch it, make it.
async function picFetch(say, again = false) {
  const todo = PIC.rows.filter((r) => Pictures.commonsName(r.file) && (again || !picHas(Pictures.idOf(r))));
  const rows = PIC.rows.map((r) => Object.assign({}, r)), byId = new Map(rows.map((r) => [Pictures.idOf(r), r]));
  const out = { got: 0, turned: [], missing: [], failed: [] };
  const info = new Map();
  for (let i = 0; i < todo.length; i += 40) {
    say(`Looking up ${todo.length} picture${todo.length > 1 ? "s" : ""} on Wikimedia Commons…`);
    const part = todo.slice(i, i + 40);
    for (const [k, v] of Pictures.readInfo(await picGet(Pictures.infoUrl(part.map((r) => r.file)), "json"))) info.set(k, v);
    if (i + 40 < todo.length) await picWait(1500);
  }
  try {
    for (const [n, r0] of todo.entries()) {
      if (PIC.stop) break;
      const r = byId.get(Pictures.idOf(r0)), name = Pictures.commonsName(r.file), it = info.get(name);
      say(`Fetching ${n + 1} of ${todo.length}: ${r.for}`, n / todo.length);
      if (!it || it.missing) { r.licence = ""; r.source = ""; out.missing.push(r.for); continue; }
      r.source = it.page; r.licence = it.licence;
      if (!r.artist && it.artist) r.artist = it.artist;
      if (!r.year && it.year) r.year = it.year;
      if (!it.free) { out.turned.push(`${r.for} (${it.licence || "no licence given"})`); continue; }
      let blob;
      try { blob = await picGet(it.thumb, "blob"); }
      catch (e) { if (e.slow) throw e; if (/\/1280px-/.test(it.thumb)) { try { blob = await picGet(it.thumb.replace("/1280px-", "/960px-"), "blob"); } catch (e2) { if (e2.slow) throw e2; } } }
      if (!blob) { out.failed.push(r.for); continue; }
      const made = await picMake(blob, Pictures.focusOf(r.focus), r.zoom, r.tone);
      r.original = await picOriginal(blob);
      await picKeep(Pictures.idOf(r), made);
      out.got++;
      await picWait(900);
    }
  } finally { await picSave(rows); }
  return out;
}

/* ---------- the pack: what goes in the cartridge ---------- */
// The manifest gets its pictures; returns the files to add: [{ src, data }] and anything worth saying.
async function picPack(man, rows = null) {
  if (!PIC.loaded) await picLoad();
  if (!PIC.rows.length) return { files: [], problems: [] };
  const a = Pictures.attach(man, rows || PIC.rows, picHas), files = [];
  for (const p of man.pictures || []) for (const [src, name] of [[p.src, `${p.id}.jpg`], [p.square, `${p.id}-square.jpg`]])
    files.push({ src, data: await readFile(`${PIC.dir}/${name}`) });
  return { files, problems: a.problems };
}

// The same pictures for the phone on the cartridge page (outline.js olVerger): into the manifest, their files read when asked.
async function picPreview(man, files, rows = null) {
  if (!PIC.loaded) { try { await picLoad(); } catch (e) { return; } }
  if (!PIC.rows.length) return;
  Pictures.attach(man, rows || PIC.rows, picHas);
  for (const p of man.pictures || []) { files.set(p.src, () => olFileAt(`${PIC.dir}/${p.id}.jpg`)); files.set(p.square, () => olFileAt(`${PIC.dir}/${p.id}-square.jpg`)); }
}
// And the pictures on its pages, kept in Source/pages.
function pagePreview(man, files) {
  const blocks = [...(man.library || []), ...(man.steps || []), ...(man.steps || []).flatMap((st) => st.panels || [])].flatMap((x) => x.blocks || []);
  for (const b of blocks) if ((b.t === "image" || b.t === "file") && /^pages\//.test(b.src || "")) files.set(b.src, () => olFileAt(`Source/${b.src}`));
}

/* ---------- the page ---------- */
function picSheet(ctx) {
  PIC.ctx = ctx;
  const sh = $("dvSheet"); sh.innerHTML = "";
  if (!PIC.loaded) { sh.append(dvEl("p", "meta", "Looking at the pictures…")); picLoad().then(() => ctx.render(), (e) => toast(sayWhy(e))); return; }
  const names = ctx.names(), rows = Pictures.order(PIC.rows, names), have = rows.filter((r) => picHas(Pictures.idOf(r))).length;
  const cover = rows.find((r) => Pictures.isCover(r.for)), books = rows.filter((r) => !Pictures.isCover(r.for));
  sh.append(dvEl("div", "eyebrow", "Pictures"));
  const hr = dvEl("div", "headrow"); hr.append(dvEl("h1", "", `A picture for each ${ctx.unit}`)); sh.append(hr);
  sh.append(dvEl("p", "meta", rows.length
    ? `${books.length} of ${names.length} ${ctx.units} have a picture${cover ? ", and the cartridge has its own" : ""}. ${have === rows.length ? "All are fetched." : `${have} fetched, ${rows.length - have} still to fetch.`}`
    : `None yet. Each ${ctx.unit} can have one picture, all by one artist: it shows inside the player's circle and on the lock screen while it plays${ctx.page === false ? "" : ", and at the top of its page"}.${ctx.cover ? " " + ctx.cover : ""} Without pictures the cartridge looks just as it does now.`));

  // What to do next, at the top once there are pictures: fetch them, then pack
  const go = dvEl("div", "row pic-go"), get = dvEl("button", "btn" + (have && have === rows.length ? "" : " primary"), have && have === rows.length ? "Fetch them all again" : "Get the pictures"); get.id = "picGet";
  const stop = dvEl("button", "btn hidden", "Stop"); stop.id = "picStop";
  const line = dvEl("div", "rdv-says" + (PIC.lineCls ? " rdv-" + PIC.lineCls : ""), PIC.line); line.id = "picLine";
  get.disabled = !rows.some((r) => Pictures.commonsName(r.file)) || PIC.busy;
  get.onclick = () => picRun(ctx, get, stop, line, have && have === rows.length);
  stop.onclick = () => { PIC.stop = true; stop.disabled = true; };
  go.append(get, stop);
  if (rows.length) {
    const nx = dvEl("div", "piece pic-next"), left = rows.length - have;
    nx.append(dvEl("div", "pic-next-h", left ? `Next: get the ${left === 1 ? "picture" : `${left} pictures`}` : "Pictures saved"),
      dvEl("p", "small", left ? "Sacristan fetches each one from Wikimedia Commons and keeps it in Source › Pictures. Keep this tab open while it works; it takes a few minutes." : (!state.whole && !state.readings && DAYS.some(d => d.parts && dvAgain(d).length)
        ? "Resolve the changed words and audio first. Finish will include these pictures in the ZIP."
        : "New pictures go in the next time you pack.")),
      go, line);
    sh.append(nx);
  }

  // 0. Find pictures for me: Claude, with the person's own key, chooses; they keep or change each before anything is fetched
  const s0 = dvSection(sh, rows.length ? "Find new pictures" : "Find pictures for me", false, "Claude suggests one for each, with why");
  s0.append(picFinder(ctx, rows.length));

  // 1. Ask an LLM (folded away once there are pictures: it's for asking again)
  const s1 = dvSection(sh, "Picture suggestions", false, rows.length ? "Ask again to change some" : "It suggests one for each, with why"), b1 = dvEl("div", "rbox editing rdv-llm pic-ask");
  { const fold = dvEl("details", "pic-fold"); fold.append(dvEl("summary", "", rows.length ? "Ask an LLM again" : "Ask an LLM"), b1); s1.append(fold); }
  const artist = dvEl("input", "dv-input"); artist.id = "picArtist"; artist.value = PIC.artist; artist.placeholder = "Optional: an artist, like John Tenniel's drawings for Alice (1865)";
  const want = dvEl("textarea"); want.id = "picWant"; want.rows = 2; want.value = PIC.want; want.placeholder = "Optional: anything else, like quiet scenes rather than battles";
  const pre = dvEl("textarea"); pre.id = "picPrompt"; pre.rows = 8; pre.readOnly = true;
  const det = dvEl("details"); det.append(dvEl("summary", "", "See the prompt"), pre);
  const copy = dvEl("button", "btn primary", "Copy the prompt"); copy.id = "picCopy";
  const opts = (only) => ({ title: ctx.title, unit: ctx.unit, units: ctx.units, what: ctx.what, page: ctx.page, brief: ctx.brief, names, artist: PIC.artist, want: PIC.want.trim(), rows: PIC.rows, only });
  const paintPrompt = () => { pre.value = Pictures.prompt(opts()); };
  artist.oninput = () => { PIC.artist = artist.value; paintPrompt(); };
  want.oninput = () => { PIC.want = want.value; paintPrompt(); };
  copy.onclick = () => picCopy(pre.value, det, pre);
  const crow = dvEl("div", "edrow"); crow.append(copy);
  b1.append(dvEl("div", "k", "Which artist"), artist, dvEl("div", "k", "What you want"), want, crow, det);
  const ans = dvEl("textarea"); ans.id = "picAnswer"; ans.rows = 6; ans.value = PIC.answer; ans.placeholder = "Paste the LLM's whole answer here.";
  const chk = dvEl("div", "rdv-says"); chk.id = "picCheck";
  const use = dvEl("button", "btn primary", "Use these"); use.id = "picUse";
  const urow = dvEl("div", "edrow"); urow.append(use);
  const paintCheck = () => {
    if (!PIC.answer.trim()) { chk.textContent = ""; chk.className = "rdv-says"; use.disabled = true; return null; }
    const a = Pictures.readAnswer(PIC.answer, names);
    const bad = a.problems.length && !a.rows.length;
    chk.textContent = (a.summary ? a.summary + " " : "") + (a.problems.length ? a.problems.slice(0, 4).join(" ") + (a.problems.length > 4 ? ` And ${a.problems.length - 4} more.` : "") : "Each shows below to keep or change before anything is fetched.");
    chk.className = "rdv-says " + (bad ? "rdv-bad" : a.problems.length ? "rdv-warn" : "rdv-ok"); use.disabled = !a.rows.length; return a;
  };
  ans.oninput = () => { PIC.answer = ans.value; paintCheck(); };
  use.onclick = async () => {
    const a = paintCheck(); if (!a || !a.rows.length || PIC.busy) return;
    PIC.busy = true; use.disabled = true;
    try { await picSave(Pictures.merge(PIC.rows, a.rows)); await picHelped("paste", a.rows.length); PIC.answer = ""; PIC.line = ""; }
    catch (e) { toast(`Couldn't save: ${sayWhy(e)}`); }
    finally { PIC.busy = false; }
    ctx.render();
    // The next step is now at the top: show it, not the bottom of the page.
    const top = $("dvSheet"); if (top && top.scrollIntoView) top.scrollIntoView({ block: "start" });
  };
  b1.append(dvEl("div", "k", "Its answer"), ans, chk, urow);
  paintPrompt(); paintCheck();

  // 2. The pictures, one card each
  const s2 = dvSection(sh, "The pictures", true, "Keep each, or change it"), grid = dvEl("div", "pic-grid"); grid.id = "picGrid"; s2.append(grid);
  const list = [...(cover ? [cover] : [{ for: "Cartridge", picture: "", file: "", why: "" }]), ...names.map((n) => books.find((r) => Pictures.slug(r.for) === Pictures.slug(n)) || { for: n, picture: "", file: "", why: "" }),
    ...books.filter((r) => !names.some((n) => Pictures.slug(n) === Pictures.slug(r.for)))];
  for (const r of list) grid.append(picCard(r, ctx, opts));
  if (!rows.length) s2.append(go, line);
  sh.insertBefore(s2, s0); // the cards come right after the next step; finding new ones and asking again after them
  s2.append(dvEl("p", "small faint", "Only pictures marked public domain (or CC0) on Wikimedia Commons are fetched; anything else is turned away and says why. Each is kept in Source › Pictures. Then pack the cartridge again to put them in it."));

  // 3. By hand (optional)
  const s3 = dvSection(sh, "By hand", false, "Without an LLM");
  const ol = dvEl("ol", "small pic-hand");
  for (const t of ["Open commons.wikimedia.org and search for the artist and the scene, like “Doré Daniel lions”.",
    "Open the picture's page. Under Licensing it must say public domain (or CC0). If it names an author to credit, choose another.",
    `Copy the page's address. Here, press Change (or Other ways) on the ${ctx.unit}, paste it, and press Save.`,
    "For a picture of your own, press Choose a photo.",
    `When every ${ctx.unit} has one, press Get the pictures, then pack the cartridge again.`]) ol.append(dvEl("li", "", t));
  s3.append(ol);
  // Your own photo needs none of this: everything that finds pictures for you is folded away under one line.
  const found = dvEl("details", "pic-fold pic-find"); found.open = !!(PIC.finding || PIC.busy || PIC.answer || PIC.findOpen); found.ontoggle = () => { PIC.findOpen = found.open; };
  found.append(dvEl("summary", "", "Help me find pictures (optional)"), s0, s1, s3); sh.append(found);
}

function picCopy(text, det, pre) {
  navigator.clipboard.writeText(text).then(() => toast("Copied. Paste it into Claude or any LLM, then paste its answer here."),
    () => { if (det) det.open = true; if (pre) { pre.focus(); pre.select(); } toast("Press ⌘C to copy the prompt, then paste it into an LLM."); });
}

function picCard(r, ctx, opts) {
  const id = Pictures.idOf(r), name = Pictures.commonsName(r.file), own = Pictures.isOwn(r.file), got = picHas(id), cover = Pictures.isCover(r.for);
  const card = dvEl("div", "pic-card" + (got ? " got" : "") + (!r.file ? " none" : "")); card.dataset.for = r.for;
  const fig = dvEl("div", "pic-img");
  if (got) { const img = dvEl("img"); img.alt = r.picture || r.for; picUrl(`${id}.jpg`).then((u) => (img.src = u), () => {}); fig.append(img); }
  else if (name) { const img = dvEl("img"); img.alt = r.picture || r.for; img.loading = "lazy"; img.referrerPolicy = "no-referrer"; img.src = Pictures.preview(name); img.onerror = () => { fig.classList.add("gone"); fig.textContent = "Not found on Commons"; }; fig.append(img); }
  else fig.append(dvEl("span", "", cover ? "The cartridge's own picture" : "No picture yet"));
  card.append(fig);
  const body = dvEl("div", "pic-body");
  body.append(dvEl("div", "pic-for", cover ? "Cartridge cover" : (ctx.label ? ctx.label(r.for) : r.for)));
  if (r.picture) body.append(dvEl("div", "pic-title", r.picture + (r.artist ? ` · ${r.artist}${r.year ? `, ${r.year}` : ""}` : "")));
  if (r.why) body.append(dvEl("div", "pic-why", r.why));
  const st = dvEl("div", "pic-st");
  if (got) st.append(dvEl("span", "ok", own ? "✓ Your own photo" : `✓ Ready${r.licence ? ` · ${r.licence}` : ""}`));
  else if (r.licence && !Pictures.freeLicence(r.licence)) st.append(dvEl("span", "bad", `Not free to use (${r.licence}): change it`));
  else if (r.file && r.source === "" && r.licence === "" && PIC.lastMissing && PIC.lastMissing.includes(r.for)) st.append(dvEl("span", "bad", "Not found on Commons: change it"));
  else if (r.file) st.append(dvEl("span", "", "Not fetched yet"));
  body.append(st);
  const acts = dvEl("div", "pic-acts");
  if (!r.file) { const own1 = dvEl("a", "e", "Choose a photo"); own1.href = "#"; own1.addEventListener("click", (e) => { e.preventDefault(); PIC.edit = id; PIC.pickNow = id; ctx.render(); }); acts.append(own1); }
  const ch = dvEl("a", "e", r.file ? "Change" : "Other ways"); ch.href = "#"; ch.addEventListener("click", e => e.preventDefault()); ch.onclick = () => { PIC.edit = id; ctx.render(); };
  acts.append(ch);
  if (r.source && /^https:\/\/commons\.wikimedia\.org\//.test(r.source)) { const a = dvEl("a", "e", "Its page"); a.href = r.source; a.target = "_blank"; a.rel = "noopener"; acts.append(a); }
  else if (name) { const a = dvEl("a", "e", "Its page"); a.href = Pictures.pageOf(name); a.target = "_blank"; a.rel = "noopener"; acts.append(a); }
  if (r.file) { const rm = dvEl("a", "e", "Remove"); rm.href = "#"; rm.addEventListener("click", e => e.preventDefault()); rm.onclick = () => picRemove(r, ctx); acts.append(rm); }
  body.append(acts);
  card.append(body);
  if (PIC.edit === id) card.append(picEditor(r, ctx, opts));
  return card;
}

function picEditor(r, ctx, opts) {
  const id = Pictures.idOf(r), box = dvEl("div", "rbox editing pic-ed");
  const file = dvEl("input", "dv-input"); file.value = Pictures.isOwn(r.file) ? "" : r.file.replace(/^File:/, ""); file.placeholder = "A Wikimedia Commons file name, or the link to its page";
  const why = dvEl("input", "dv-input"); why.value = r.why; why.placeholder = "Why it fits (one line)";
  const title = dvEl("input", "dv-input"); title.value = r.picture; title.placeholder = "The picture's own name";
  const chk = dvEl("div", "rdv-says"), err = dvEl("div", "ederr hidden");
  const paint = () => { const n = Pictures.commonsName(file.value); chk.textContent = !file.value.trim() ? "" : n ? `Commons file: ${n}` : "That isn't a Commons file name or link (it ends in .jpg, .png or .tif)."; chk.className = "rdv-says" + (file.value.trim() && !n ? " rdv-bad" : ""); };
  file.oninput = paint;
  const row = dvEl("div", "edrow"), ok = dvEl("button", "btn primary", "Save"), no = dvEl("button", "btn", "Cancel");
  ok.onclick = async () => {
    const n = Pictures.commonsName(file.value);
    if (!n) { err.textContent = "Paste a Wikimedia Commons file name or link first, or choose a picture from this Mac."; err.classList.remove("hidden"); return; }
    const next = PIC.rows.filter((x) => Pictures.idOf(x) !== id);
    const same = Pictures.commonsName(r.file) === n;
    next.push(Object.assign({}, same ? r : { for: r.for, artist: "", year: "", licence: "", source: "", focus: "" }, { for: r.for, file: `File:${n}`, why: why.value.trim(), picture: title.value.trim() }));
    if (!same) { picForget(id); PIC.have.delete(`${id}.jpg`); PIC.have.delete(`${id}-square.jpg`); }
    await picSave(next); PIC.edit = null; ctx.render();
  };
  no.onclick = () => { PIC.edit = null; ctx.render(); };
  const ask = dvEl("button", "btn", "Ask an LLM for another");
  ask.onclick = () => picCopy(Pictures.prompt(opts([Pictures.isCover(r.for) ? "Cartridge" : r.for])) + (r.file ? `\n\nNot this one: ${r.file}` : ""));
  const pick = dvEl("input"); pick.type = "file"; pick.accept = "image/*"; pick.className = "hidden";
  const mine = dvEl("button", "btn", "Choose a photo");
  mine.onclick = () => pick.click();
  if (PIC.pickNow === id) { PIC.pickNow = null; setTimeout(() => pick.click(), 0); }
  pick.onchange = async () => {
    const f = pick.files && pick.files[0]; if (!f) return;
    try {
      const made = await picMake(f, Pictures.focusOf(r.focus));
      const original = await picOriginal(f);
      await picKeep(id, made);
      const next = PIC.rows.filter((x) => Pictures.idOf(x) !== id);
      next.push({ for: r.for, picture: title.value.trim(), file: `Source/Pictures/${id}.jpg`, why: why.value.trim(), artist: "", year: "", licence: "Your own", source: "Chosen by hand", original, focus: r.focus || "" });
      await picSave(next); PIC.edit = id; ctx.render(); toast("Saved. It goes in the next time you pack.");
      // A phone shows a picture about 900 px tall at most; smaller ones look soft there.
      if (made.from && Math.max(...made.from) < 900) toast(`That picture is small (${made.from[0]} × ${made.from[1]}), so it will look soft on a phone. One 1,200 px or more on its long side looks sharp.`, 9000);
    } catch (e) { err.textContent = sayWhy(e); err.classList.remove("hidden"); }
  };
  row.append(ok, no);
  const more = dvEl("div", "edrow"); more.append(mine, pick, ask);
  box.append(dvEl("div", "k", "Where it comes from"), file, chk, dvEl("div", "k", "Its name"), title, dvEl("div", "k", "Why it fits"), why, err, row, more);
  box.prepend(more);
  if (picHas(id)) {
    const frame = dvEl("div", "pic-frame"), map = dvEl("div", "pic-map"), img = dvEl("img", "pic-focus"), dot = dvEl("span");
    img.alt = "Choose the centre of the player picture, or use the sliders below";
    img.draggable = false; map.append(img, dot);
    const strip = dvEl("div", "pic-strip"), player = dvEl("div", "pic-player");
    const views = ["Square cover", "Player with Play", "Shelf thumbnail"].map((name, i) => {
      const canvas = dvEl("canvas"); canvas.setAttribute("aria-label", name); canvas.setAttribute("role", "img");
      if (i === 1) { player.append(canvas); strip.append(player); } else strip.append(canvas);
      return canvas;
    });
    const save = dvEl("button", "btn primary", "Save framing"), reset = dvEl("button", "btn", "Reset framing");
    const tone = dvEl("select", "dv-input"), alt = dvEl("input", "dv-input");
    for (const [value, label] of [["auto","Automatic"],["original","Original colours"],["warm","Warm engraving"]]) {
      const o = dvEl("option", "", label); o.value = value; tone.append(o);
    }
    tone.value = r.tone || "auto"; alt.value = r.alt || ""; alt.placeholder = "Describe the scene for someone who cannot see it";
    const [fx,fy] = Pictures.focusOf(r.focus) || [50,35];
    const blends = dvEl("div","pic-blends");
    const headers = ["Light","Dark"].map(mode => {
      const figure = dvEl("figure"), photo = dvEl("img");
      photo.alt = mode+" header preview";
      figure.append(photo,dvEl("figcaption","",Pictures.isCover(r.for) ? (typeof DATA !== "undefined" && DATA?.title || "Cartridge cover") : r.for));
      blends.append(figure); return photo;
    });
    const field = (name, control) => { const label = dvEl("label", "k", name); label.append(control); frame.append(label); };
    const slider = (name, value, min=0, max=100) => {
      const s = dvEl("input"); s.type = "range"; s.min = min; s.max = max; s.value = value;
      s.oninput = () => draw(); field(name,s); return s;
    };
    frame.append(dvEl("p", "meta", "Choose the focus on the full picture. See how it fades into the page in light and dark mode."), map, blends, dvEl("p","meta","Zoom adjusts the square, player and shelf only."), strip);
    const x = slider("Horizontal",fx), y = slider("Vertical",fy), z = slider("Zoom (%)",100*(Number(r.zoom)||1),100,300);
    field("Colour",tone); field("Image description",alt);
    let source, full, version = 0;
    const focus = () => [+x.value,+y.value];
    function draw() {
      dot.style.left = x.value+"%"; dot.style.top = y.value+"%";
      for (const photo of headers) photo.style.objectPosition = x.value+"% "+y.value+"%";
      if (!full) return;
      const crop = picSquare(full, focus(), z.value/100);
      for (const v of views) { v.width = v.height = crop.width; v.getContext("2d").drawImage(crop,0,0); }
    }
    const fail = e => { err.textContent = sayWhy(e); err.classList.remove("hidden"); };
    async function render() {
      const current = ++version;
      try {
        await picMake(source,focus(),1,tone.value, canvas => {
          if (version !== current) return;
          full = canvas; img.src = canvas.toDataURL("image/jpeg",.88); for (const photo of headers) { photo.src = img.src; photo.classList.toggle("portrait",canvas.height > canvas.width); } draw();
        });
      } catch(e) { fail(e); }
    }
    tone.onchange = render;
    reset.onclick = () => { x.value = 50; y.value = 35; z.value = 100; tone.value = "auto"; draw(); render(); };
    img.onclick = e => {
      const b = img.getBoundingClientRect();
      x.value = Math.round(100*(e.clientX-b.left)/b.width); y.value = Math.round(100*(e.clientY-b.top)/b.height); draw();
    };
    img.onpointerdown = e => { img.setPointerCapture(e.pointerId); img.onclick(e); };
    img.onpointermove = e => { if (img.hasPointerCapture(e.pointerId)) img.onclick(e); };
    save.disabled = true;
    (async () => {
      const original = /^[a-f0-9]{32}\.image$/.test(r.original);
      source = new Blob([await readFile(`${PIC.dir}/${original ? "Originals/"+r.original : id+".jpg"}`)]);
      file.oninput(); draw(); await render();
    })().catch(fail);
    save.onclick = async () => {
      save.disabled = true;
      try {
        const data = { focus: `${x.value}% ${y.value}%`, zoom: z.value/100, tone: tone.value, alt: alt.value.trim(), picture:title.value.trim(), why:why.value.trim() };
        const made = await picMake(source,focus(),data.zoom,data.tone);
        if (!/^[a-f0-9]{32}\.image$/.test(r.original)) data.original = await picOriginal(source);
        await picKeep(id,made);
        await picSave(PIC.rows.map(a => Pictures.idOf(a) === id ? {...a,...data} : a));
        PIC.edit = null; ctx.render(); toast("Framing saved. Pack again to update Verger.");
      } catch(e) { fail(e); save.disabled = false; }
    };
    save.classList.add("pic-save"); frame.append(save, reset); box.prepend(frame);
    ok.textContent = "Replace from Commons";
    ok.disabled = true;
    file.oninput = () => {
      paint();
      const changed = file.value.trim() && Pictures.commonsName(file.value) !== Pictures.commonsName(r.file);
      ok.disabled = !changed; save.disabled = !!changed || !source;
    };
  }
  return box;
}

async function picRemove(r, ctx) {
  const id = Pictures.idOf(r);
  await picSave(PIC.rows.filter((x) => Pictures.idOf(x) !== id));
  picForget(id); ctx.render();   // its files stay in Source › Pictures, unused, until a picture for it is fetched again
}

async function picRun(ctx, get, stop, line, again) {
  if (PIC.busy) return;
  PIC.busy = true; PIC.stop = false; get.classList.add("hidden"); stop.classList.remove("hidden"); stop.disabled = false;
  if (ctx.busy) ctx.busy(true);
  const say = (t) => { line.textContent = t; line.className = "rdv-says"; };
  try {
    const out = await picFetch(say, again);
    PIC.lastMissing = out.missing;
    const bits = [`${out.got} picture${out.got === 1 ? "" : "s"} fetched.`];
    if (out.turned.length) bits.push(`Not free to use, so left out: ${out.turned.join(", ")}. Change ${out.turned.length > 1 ? "those" : "it"}.`);
    if (out.missing.length) bits.push(`Not found on Commons: ${out.missing.join(", ")}. Change ${out.missing.length > 1 ? "those" : "it"}.`);
    if (out.failed.length) bits.push(`Couldn't be fetched just now: ${out.failed.join(", ")}. Press Get the pictures again.`);
    if (PIC.stop) bits.push("Stopped; press Get the pictures to carry on.");
    else if (!out.turned.length && !out.missing.length && !out.failed.length) bits.push("Pack the cartridge again to put them in it.");
    PIC.line = bits.join(" "); PIC.lineCls = out.turned.length || out.missing.length || out.failed.length ? "warn" : "ok";
  } catch (e) { PIC.line = sayWhy(e); PIC.lineCls = "bad"; }
  finally { PIC.busy = false; if (ctx.busy) ctx.busy(false); }
  ctx.render();
}

/* ---------- Find pictures for me ----------
   Claude, by Anthropic, with the person's own key (the same one Organize my recordings uses, kept in this browser
   only), reads the cartridge's name and the names of its parts and suggests one public-domain Commons picture for
   each. Its answer goes through Pictures.readAnswer like a pasted one; nothing is fetched until Get the pictures, which
   still turns away anything that isn't public domain. Exactly what is sent shows before the press. */
const PIC_SCHEMA = { type: "object", additionalProperties: false, required: ["pictures"], properties: { pictures: { type: "array", items: {
  type: "object", additionalProperties: false, required: ["for", "picture", "file", "why", "artist", "year"],
  properties: { for: { type: "string" }, picture: { type: "string" }, file: { type: "string" }, why: { type: "string" }, artist: { type: "string" }, year: { type: "string" } } } } } };
// Claude's answer (JSON in that shape) as the tab-separated lines Pictures.readAnswer reads.
function picFromJson(raw) {
  let j; try { j = JSON.parse(String(raw || "").replace(/^```(?:json)?\s*|\s*```$/g, "")); } catch (e) { return ""; }
  const clean = (x) => String(x == null ? "" : x).replace(/[\t\r\n]+/g, " ").trim();
  return ((j && j.pictures) || []).map((r) => ["for", "picture", "file", "why", "artist", "year"].map((k) => clean(r[k])).join("\t")).join("\n");
}
const picFindText = (o) => Pictures.prompt(o).replace("Answer with only these lines, one a row, the parts separated by tabs:", "Answer in the JSON shape given, one entry a row, with these parts:");
function picFinder(ctx, has) {
  const box = dvEl("div", "rbox editing pic-find");
  const names = ctx.names(), opts = () => ({ title: ctx.title, unit: ctx.unit, units: ctx.units, what: ctx.what, page: ctx.page, brief: ctx.brief, names, artist: PIC.artist, want: PIC.want.trim(), rows: PIC.rows });
  box.append(dvEl("p", "small", `Claude, by Anthropic, suggests one picture for each ${ctx.unit} and one for the cartridge, all by one artist, from old public-domain art on Wikimedia Commons. You keep or change each one before anything is fetched.`));
  box.append(dvEl("p", "small warn", `This sends text to Anthropic (api.anthropic.com), using your own key: the cartridge's name and the names of its ${ctx.units}${ctx.brief && (ctx.brief.for || ctx.brief.why) ? ", who it's for and why (from its brief)" : ""}${PIC.artist || PIC.want.trim() ? ", and what you wrote about the artist and what you want" : ""}. No recordings, no pictures, nothing else.`));
  const det = dvEl("details", "small muted"), pre = dvEl("textarea"); pre.rows = 8; pre.readOnly = true; pre.className = "pic-find-text"; pre.value = picFindText(opts());
  det.append(dvEl("summary", "", "See exactly what would be sent"), pre); box.append(det);
  const keyRow = dvEl("div", "edrow pic-key");
  const paintKey = async () => {
    keyRow.innerHTML = ""; const key = (await kv.get("helperKey").catch(() => null)) || "";
    if (key) { keyRow.append(dvEl("span", "small muted", `Your Anthropic key is kept in this browser only (ending …${key.slice(-4)}). `)); const f = dvEl("a", "small", "Forget it"); f.onclick = async () => { await kv.set("helperKey", null).catch(() => {}); paintKey(); }; keyRow.append(f); return; }
    const i = dvEl("input", "dv-input"); i.type = "password"; i.autocomplete = "off"; i.placeholder = "Your Anthropic key, sk-ant-…"; i.setAttribute("aria-label", "Your Anthropic key");
    const k = dvEl("button", "btn small", "Keep it here"); k.onclick = async () => { const v = i.value.trim(); if (!/^sk-ant-/.test(v)) return toast("A key starts with sk-ant-."); await kv.set("helperKey", v).catch(() => {}); paintKey(); };
    keyRow.append(i, k, dvEl("p", "small faint", "Make one at console.anthropic.com under API keys. It stays in this browser and is never put in your folders or cartridges. Using it may cost a little on your Anthropic account. No key? Use Ask an LLM below with any AI you like, or choose by hand."));
  };
  paintKey(); box.append(keyRow);
  const row = dvEl("div", "edrow"), go = dvEl("button", "btn" + (has ? "" : " primary"), has ? "Find new pictures" : "Find pictures for me"), stop = dvEl("button", "btn hidden", "Stop");
  go.id = "picFind"; const say = dvEl("div", "rdv-says"); say.id = "picFindSays";
  row.append(go, stop); box.append(row, say);
  go.disabled = !names.length || PIC.busy;
  go.onclick = async () => {
    const key = (await kv.get("helperKey").catch(() => null)) || "";
    if (!key) { say.className = "rdv-says rdv-warn"; say.textContent = "Enter your Anthropic key first, above."; return; }
    if (PIC.busy) return;
    PIC.busy = true; go.disabled = true; stop.classList.remove("hidden"); stop.disabled = false;
    const ac = new AbortController(); PIC.finding = ac; stop.onclick = () => { ac.abort(); stop.disabled = true; };
    const text = picFindText(opts()), progress = (m) => { say.className = "rdv-says"; say.textContent = m; };
    try {
      const raw = await Helpers.askClaude(text, { key, schema: PIC_SCHEMA, signal: ac.signal, progress, waiting: "Waiting for Claude's suggestions. This can take a minute or two…",
        refused: "Claude declined to suggest pictures for these. Choose them by hand, or ask another AI below.", cutoff: "Claude's answer was cut off. Try again." });
      const a = Pictures.readAnswer(picFromJson(raw), names);
      if (!a.rows.length) throw new Error((a.problems[0] || "Claude's answer had no pictures in it.") + " Nothing was changed. Try again, or choose by hand.");
      await picSave(Pictures.merge(PIC.rows, a.rows));
      await picHelped("claude", a.rows.length);
      PIC.line = `${a.summary} Suggested by Claude. Look over each below: keep it, or press Change. Then press Get the pictures.` + (a.problems.length ? " " + a.problems.slice(0, 3).join(" ") : "");
      PIC.lineCls = a.problems.length ? "warn" : "ok";
      PIC.busy = false; ctx.render();
      const top = $("dvSheet"); if (top && top.scrollIntoView) top.scrollIntoView({ block: "start" });
      return;
    } catch (e) {
      say.className = "rdv-says " + (e.stopped ? "" : "rdv-bad"); say.textContent = e.stopped ? "Stopped. Nothing was changed." : (sayWhy(e));
    } finally { PIC.busy = false; PIC.finding = null; go.disabled = false; stop.classList.add("hidden"); }
  };
  return box;
}
