/* ---------- Two folders: Cartridges to share, the studio to work in ----------
   Cartridges is the folder the family has: READ ME FIRST.txt and the .verger.zip files, nothing else.
   The studio is the maker's own: Sources (every cartridge's working files) and Inbox (new recordings).
   Someone new presses once: Sacristan makes a Sacristy folder holding Studio and Cartridges, side by side.
   Sacristy is the one folder anyone ever picks. Studio and Cartridges are found inside it by what they hold, never by
   name, so a renamed one is still found, and Chrome asks once, for Sacristy, each time Sacristan opens.
   Before the two were split, Cartridges held both. Sacristan still opens it that way (state.out is then the same
   folder) and offers, on Home, to move the working files out. Files move only on that one press: each is copied,
   read back and compared byte for byte, and the old copies are cleared only once every one has arrived.
   The studio folder is known by the first line of its READ ME FIRST.txt (folder/Studio READ ME FIRST.txt). */
const STUDIO_README = /*STUDIO_README_TEXT*/null;
const FD_MARK = "SACRISTY STUDIO", FD = { home: "Sacristy", studio: "Studio", out: "Cartridges" };
state.out = null;   // where finished cartridges go: Cartridges, or before the split the same folder as state.lib
state.home = null;  // Sacristy, the folder that holds both

const fdEl = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
const fdText = async (h, name) => { try { return new TextDecoder().decode(new Uint8Array(await (await (await h.getFileHandle(name)).getFile()).arrayBuffer())); } catch (e) { return null; } };
async function fdIsStudio(h) { const t = h && await fdText(h, "READ ME FIRST.txt"); return !!t && t.startsWith(FD_MARK); }
async function fdWrite(h, name, text) { const w = await (await h.getFileHandle(name, { create: true })).createWritable(); await w.write(new TextEncoder().encode(text)); await w.close(); }
const fdSame = async (a, b) => { if (!a || !b) return false; if (a === b) return true; try { if (a.isSameEntry) return await a.isSameEntry(b); } catch (e) {} return false; };
const fdInside = async (outer, inner) => { try { return !!(outer.resolve && await outer.resolve(inner)); } catch (e) { return false; } };
const fdOk = async (h, ask) => { try { if ((await h.queryPermission({ mode: "readwrite" })) === "granted") return true; return !!ask && (await h.requestPermission({ mode: "readwrite" })) === "granted"; } catch (e) { return false; } };
const fdErr = (msg) => Object.assign(new Error(msg), { cartridge: true });
// The name a message uses for the folder that holds Sources and Inbox, and for the one that gets the cartridges.
const libName = () => (state.lib ? state.lib.name : FD.studio);
const outName = () => (state.out ? state.out.name : FD.out);
// A folder made for listening: a READ ME FIRST that isn't the studio's, or a .verger.zip at its top, and no Sources.
async function fdLooksLikeOut(h) {
  if (await hasDir(h, "Sources")) return false;
  for await (const [n, e] of h.entries()) if (e.kind === "file" && (/\.verger\.zip$/i.test(n) || n === "READ ME FIRST.txt")) return !(await fdIsStudio(h));
  return false;
}

// Set beside state.lib each time a studio is opened. Before the split it's the same folder. null: not known yet.
async function fdSetOut(lib, ask) {
  if (!lib) return (state.out = null);
  if (!(await fdIsStudio(lib))) return (state.out = lib);
  const known = await kv.get("out").catch(() => null);
  return (state.out = known && await fdOk(known, ask) ? known : null);
}
// Every place that knows the studio folder goes through here, so the Cartridges folder is never forgotten.
async function fdUseLib(lib, ask) {
  state.lib = lib; await kv.set("lib", lib); await fdSetOut(lib, ask);
  document.querySelectorAll(".libname").forEach((e) => (e.textContent = lib.name));   // the Inbox lines name the folder as it is
  return lib;
}
const fdLost = (name) => `Couldn't open your folders. If you moved or renamed one, press Open my folders and pick ${name || FD.home}.`;
// What Sacristy holds, found by what's in each folder: the studio by its READ ME, Cartridges by its READ ME or cartridges,
// and a Cartridges folder from before the split by the Sources in it.
async function fdScanHome(home) {
  const f = { studios: [], outs: [], olds: [] };
  for await (const [n, e] of home.entries()) {
    if (e.kind !== "directory" || n.startsWith(".")) continue;
    if (await fdIsStudio(e)) f.studios.push(e);
    else if (await hasDir(e, "Sources")) f.olds.push(e);
    else if (await fdLooksLikeOut(e)) f.outs.push(e);
  }
  return f;
}
// Sacristy, opened: { home, lib, out }, with due set when the one-time move is still to do. { why } when it can't be
// used as it is, null when it isn't a Sacristy folder at all. A studio with no Cartridges beside it gets one made.
async function fdFromHome(home) {
  const f = await fdScanHome(home);
  if (f.studios.length > 1) return { why: `${home.name} holds two studio folders, ${f.studios.map((d) => d.name).join(" and ")}. Keep one: in Finder, move the other out of ${home.name}, then press Open my folders again.` };
  if (f.olds.length + f.outs.length > 1) return { why: `${home.name} holds more than one ${FD.out} folder: ${[...f.olds, ...f.outs].map((d) => d.name).join(", ")}. Keep one: in Finder, move the others out of ${home.name}, then press Open my folders again.` };
  if (f.olds[0]) return { home, lib: f.olds[0], out: f.olds[0], due: true };
  if (!f.studios[0]) return null;
  const out = f.outs[0] || await home.getDirectoryHandle(FD.out, { create: true });
  return { home, lib: f.studios[0], out };
}
// Sacristan remembers Sacristy, and the two inside it as they were found this time.
async function fdUseHome(f) {
  state.home = f.home || null; await kv.set("home", f.home || null);
  if (!f.due) { state.out = f.out; await kv.set("out", f.out); refreshReadme(f.out, true).catch(() => {}); }
  await fdUseLib(f.lib, false);
  if (!f.due) state.out = f.out;
  return f.lib;
}
// The folder picked in Chrome's window. It's always Sacristy: Studio or Cartridges picked instead get a plain answer.
async function fdFromPicked(picked) {
  const home = state.home || await kv.get("home").catch(() => null), name = home ? home.name : FD.home;
  if (await SafeCopy.isCopy(picked)) return { why: `“${picked.name}” is a safe copy, kept as it is. To work from it, press Open existing…, then Bring back a safe copy.` };
  if (await fdIsStudio(picked)) return { why: `“${picked.name}” is the folder you work in. Pick ${name}, the folder it's in: Sacristan finds both folders there.` };
  // from before the split: it opens as it is, and Home says how to put it in a Sacristy folder for the move
  if (await hasDir(picked, "Sources")) return (await oldLayout(picked)) ? { why: `“${picked.name}” still has the old app folders in it. Run Tidy Cartridges once (it keeps every file), then open it here.` } : { home: null, lib: picked, out: picked, due: true };
  if (await fdLooksLikeOut(picked)) return { why: `“${picked.name}” is the folder you share, with the finished cartridges. Pick ${name}, the folder it's in: Sacristan finds both folders there.` };
  const f = await fdFromHome(picked);
  if (!f) return { why: `“${picked.name}” isn't a ${FD.home} folder: there's no ${FD.studio} or ${FD.out} in it. Pick the folder that holds them. New here? Press Set up Sacristy on Home.` };
  if (!f.why && await oldLayout(f.lib)) return { why: `“${f.lib.name}” still has the old app folders in it. Run Tidy Cartridges once (it keeps every file), then open it here.` };
  return f;
}
// The studio Sacristan already knows, if Chrome lets it in (ask: a press, so Chrome may ask). Through Sacristy when it's known.
async function fdKnown(ask) {
  if (state.lib && await fdOk(state.lib, false) && await hasDir(state.lib, "Sources")) return state.lib;
  const home = await kv.get("home").catch(() => null);
  if (home) { try { if (await fdOk(home, ask)) { const f = await fdFromHome(home); if (f && !f.why) return fdUseHome(f); } } catch (e) {} return null; }
  const lib = await kv.get("lib").catch(() => null);   // set up before Sacristy: the studio folder itself
  try { if (lib && await fdOk(lib, ask) && await hasDir(lib, "Sources") && !(await oldLayout(lib))) return fdUseLib(lib, ask); } catch (e) {}
  return null;
}
// The studio Sacristan knows, or Chrome's window to pick Sacristy. null when cancelled or the pick can't be used (said why).
async function fdLib(forNew = false) {
  const known = await fdKnown(true); if (known) return known;
  let picked; try { picked = await window.showDirectoryPicker({ id: "sacristan-library", mode: "readwrite" }); } catch (e) { return null; }
  if (forNew && await fdEmpty(picked)) {
    if (!window.confirm(`Create Studio for private work and Cartridges for finished ones inside “${picked.name}”?`)) {
      $("setupStatus").textContent = "Cancelled. No folders were created.";
      $("newBtn").focus();
      return null;
    }
    const made = await fdMakeHome(picked);
    if (made) await fdHome();
    return made?.studio || null;
  }
  const f = await fdFromPicked(picked); if (f.why) { toast(f.why); return null; }
  return fdUseHome(f);
}
// The folder a cartridge is packed into. Asked for once, by name, if Chrome has forgotten it. null with no studio open.
async function fdFin() {
  if (!state.lib) return null;
  if (state.out || await fdSetOut(state.lib, true)) return state.out;
  toast(`Choose your ${FD.out} folder: the one you share, where finished cartridges go.`);
  const h = await fdPickOut();
  if (!h) throw fdErr(`Choose your ${FD.out} folder first, the one you share. Nothing was packed.`);
  return h;
}
async function fdOutWhy(h, studio) {
  if (studio && await fdSame(h, studio)) return `That's ${studio.name}, your studio. ${FD.out} is the other folder, the one you share.`;
  if (await fdIsStudio(h)) return `“${h.name}” is a studio folder. Pick ${FD.out}, the folder you share.`;
  if (await hasDir(h, "Sources")) return `“${h.name}” holds working files (Sources). Pick ${FD.out}, the folder you share, or make a new one.`;
  if (studio && (await fdInside(studio, h) || await fdInside(h, studio))) return "Keep the two folders side by side, not one inside the other.";
  return "";
}
async function fdPickOut() {
  let h; try { h = await window.showDirectoryPicker({ id: "sacristan-cartridges", mode: "readwrite" }); } catch (e) { return null; }
  const why = await fdOutWhy(h, state.lib); if (why) { toast(why); return null; }
  state.out = h; await kv.set("out", h);
  refreshReadme(h, true).catch(() => {});
  return h;
}

/* ---------- the move: Sources and Inbox, from Cartridges to the studio ---------- */
// Every file and folder under Sources and Inbox. A file still only in iCloud (.name.icloud) can't be read yet.
async function fdSurvey(from) {
  const files = [], dirs = [], away = []; let bytes = 0;
  async function walk(d, p) {
    dirs.push(p);
    for await (const [n, e] of d.entries()) {
      if (n === ".DS_Store") continue;
      const m = /^\.(.+)\.icloud$/.exec(n);
      if (m && e.kind === "file") { away.push(p + m[1]); continue; }
      if (e.kind === "directory") await walk(e, `${p}${n}/`);
      else { const f = await e.getFile(); files.push({ path: p + n, h: e, size: f.size }); bytes += f.size; }
    }
  }
  for (const top of ["Sources", "Inbox"]) if (await hasDir(from, top)) await walk(await from.getDirectoryHandle(top), top + "/");
  return { files, dirs, away, bytes };
}
async function fdDirAt(root, path) { let d = root; for (const x of path.split("/").filter(Boolean)) d = await d.getDirectoryHandle(x, { create: true }); return d; }
const fdPart = async (f, o, n) => new Uint8Array(f.slice ? await f.slice(o, o + n).arrayBuffer() : (await f.arrayBuffer()).slice(o, o + n));
// Byte for byte, a few megabytes at a time, so a long recording never has to fit in memory at once.
async function fdBytesSame(a, b) {
  if (!a || !b || a.size !== b.size) return false;
  const CH = 8 << 20;
  for (let o = 0; o < a.size; o += CH) {
    const [x, y] = await Promise.all([fdPart(a, o, CH), fdPart(b, o, CH)]);
    if (x.length !== y.length) return false;
    const q = x.length >> 2, xa = new Int32Array(x.buffer, x.byteOffset, x.byteOffset % 4 ? 0 : q), ya = new Int32Array(y.buffer, y.byteOffset, y.byteOffset % 4 ? 0 : q);
    let i = 0; if (xa.length === q && ya.length === q) { for (; i < q; i++) if (xa[i] !== ya[i]) return false; i = q << 2; } else i = 0;
    for (; i < x.length; i++) if (x[i] !== y[i]) return false;
  }
  return true;
}
// One press. Copies every file, reads each back and compares it, then clears the old copies only if all arrived.
// A run that stopped part way can simply be run again: a file already there and the same is left as it is.
async function fdMove(from, to, progress = () => {}) {
  const s = await fdSurvey(from);
  if (s.away.length) return { away: s.away };
  for (const d of s.dirs) await fdDirAt(to, d);
  const bad = []; let done = 0, doneBytes = 0;
  for (const x of s.files) {
    progress({ done, of: s.files.length, bytes: doneBytes, total: s.bytes, path: x.path });
    try {
      const src = await x.h.getFile(), parts = x.path.split("/"), name = parts.pop();
      const dh = await (await fdDirAt(to, parts.join("/"))).getFileHandle(name, { create: true });
      let have = null; try { have = await dh.getFile(); } catch (e) {}
      if (!(await fdBytesSame(src, have))) { const w = await dh.createWritable(); await w.write(src); await w.close(); }
      if (!(await fdBytesSame(src, await dh.getFile()))) bad.push(x.path);
    } catch (e) { bad.push(`${x.path} (${sayWhy(e)})`); }
    done++; doneBytes += x.size;
  }
  progress({ done, of: s.files.length, bytes: doneBytes, total: s.bytes, path: "" });
  if (bad.length) return { bad, moved: s.files.length - bad.length };
  const left = [];
  for (const top of ["Sources", "Inbox"]) if (await hasDir(from, top)) { try { await from.removeEntry(top, { recursive: true }); } catch (e) { left.push(top); } }
  return { moved: s.files.length, bytes: s.bytes, left };
}
const fdSize = (b) => (b >= 1e9 ? `${(b / 1e9).toFixed(1)} GB` : b >= 1e6 ? `${Math.round(b / 1e6)} MB` : `${Math.max(1, Math.round(b / 1e3))} KB`);

/* ---------- Home: the folders card (new here, or the one-time move) ---------- */
// How to make a folder in Chrome's window, said for wherever the other folder is.
const fdHow = (near) => `In the window that opens, go to the folder that holds ${near}, press New Folder, name it, then press Open. When Chrome asks whether Sacristan may save there, say yes.`;
async function fdHome() {
  const box = $("fdBox"); if (!box) return;
  $("setupHome").classList.add("hidden"); orgStartMain(true);
  box.replaceChildren(); box.classList.add("hidden");
  SafeCopy.paint().catch(() => {});
  const home = state.home || await kv.get("home").catch(() => null), lib = state.lib || await kv.get("lib").catch(() => null);
  if (!home && !lib) return fdNewCard(box);
  $("homeIntro").textContent = "Your library";
  $("homeHow").textContent = state.lib ? "" : "Allow access to reopen your saved work.";
  // Chrome asks again for Sacristy each time Sacristan opens. A move still to do is shown anyway, one press from going on.
  if (!state.lib || !(await fdOk(state.lib, false))) { if (await kv.get("moveDue").catch(() => null) || (!home && !(await kv.get("out").catch(() => null)))) fdAskCard(box, home || lib); return; }
  if (await fdIsStudio(state.lib)) { if (!state.home && !(state.out || await fdSetOut(state.lib, false)) && !(await kv.get("out").catch(() => null))) fdOutCard(box, state.lib); return; }
  if (await hasDir(state.lib, "Sources")) fdMoveCard(box, state.lib);
}
function fdCard(box, title, tag) {
  const sec = fdEl("section", "rite fd"), head = fdEl("header");
  head.append(fdEl("p", "sc r", title), fdEl("span", "", tag)); sec.append(head); box.append(sec); box.classList.remove("hidden");
  return sec;
}
function fdStep(list, n, name, what) {
  const li = fdEl("li"), num = fdEl("span", "n", String(n)), body = fdEl("div"), b = fdEl("b", "", name);
  body.append(b, fdEl("p", "", what)); li.append(num, body); list.append(li);
  return body;
}
// New on this Mac: one press. The reader picks a place, Sacristan makes Sacristy › Studio and Cartridges there.
function fdNewCard(box) {
  $("homeIntro").textContent = "First, choose where your work lives";
  $("homeHow").textContent = "Pick a place to keep it, like Documents. Sacristan makes one folder there, called Sacristy. When Chrome asks, press Allow.";
  const sec = fdCard(box, "Where your work goes", "");
  if (typeof DeskImport !== "undefined") DeskImport.home(new Set()).catch(() => {});   // work from the earlier Desk is shown at once, so nobody thinks it's gone

  const ol = fdEl("ol", "fd-steps"); sec.append(ol);
  fdStep(ol, "", FD.studio, "Your work: scripts, recordings, everything in progress. Just for you.");
  fdStep(ol, "", FD.out, "The finished files you give away.");
  const b = $("setupHome"); b.classList.remove("hidden"); orgStartMain(false);
  const help = fdEl("details", "ol-more"); sec.append(help);
  help.append(fdEl("summary", "", "More about choosing a place"), fdEl("p", "small faint fd-how", `In the window that opens, pick a folder and press Open. iCloud Drive is a good place: your iPhone can reach it there. If the folder you pick has things in it, ${FD.home} is made inside it. When Chrome asks whether Sacristan may save there, say yes.`),
    fdEl("p", "small faint", `Already have your folders? Press Open my folders above and pick ${FD.home}.`));
  b.onclick = async () => {
    if (state.busy || state.setup) return;
    const setup = state.setup = { create: false };
    const status = $("setupStatus"), next = $("newBtn");
    const blocked = ["startBtn", "recoverOpen", "inboxBtn", "orgBtn"].map($).filter(el => el && !el.disabled);
    blocked.forEach(el => el.disabled = true);
    b.setAttribute("aria-disabled", "true");
    status.textContent = "";
    try {
      let picked;
      try { picked = await window.showDirectoryPicker({ id: "sacristan-library", mode: "readwrite" }); }
      catch (e) {
        status.textContent = e.name === "AbortError" ? "Setup cancelled. No folders were created." : "Couldn’t open the folder picker. Try setup again.";
        b.focus(); return;
      }
      status.textContent = "Making your folders…";
      // folders from before, picked here: they're opened, not refused
      const was = await hasFile(picked, "cartridge.json") ? { why: "" } : await fdFromPicked(picked);
      if (was.lib) {
        b.classList.add("hidden"); status.textContent = ""; $("homeIntro").textContent = "Your library"; $("homeHow").textContent = "";
        const lib = await fdUseHome(was); await openLib(lib);
        if (setup.create && state.screen === "home") { WH.afterNew = null; await openNewCartridge(); }
        return;
      }
      const made = await fdMakeHome(picked);
      if (!made) {
        status.textContent = $("toast").textContent || "Setup did not finish. Choose a folder again.";
        b.focus(); return;
      }
      b.classList.add("hidden");
      toast(`Made: ${made.home.name} › ${made.studio.name} and ${made.out.name}.`);
      $("homeIntro").textContent = "Your library";
      $("homeHow").textContent = "";
      status.textContent = "";
      openLib(made.studio).catch(() => {});
      if (state.screen !== "home") return;
      if (setup.create) {
        WH.afterNew = null;
        await openNewCartridge();
      } else if (document.activeElement === b || document.activeElement === document.body) next.focus();
    } finally {
      state.setup = null;
      blocked.forEach(el => el.disabled = false);
      b.removeAttribute("aria-disabled");
      next.removeAttribute("aria-busy");
      next.textContent = "+ New cartridge";
    }
  };
}
const fdEmpty = async (h, keep = []) => { for await (const [n] of h.entries()) if (!n.startsWith(".") && !keep.includes(n)) return false; return true; };
// The picked folder becomes Sacristy if it's empty; otherwise Sacristy is made inside it. Then Studio and Cartridges.
async function fdMakeHome(picked) {
  const no = (msg) => { toast(msg); return null; };
  try {
    if (await fdIsStudio(picked)) return no(`“${picked.name}” is already a studio. Press Open my folders and pick the folder it's in.`);
    if (await hasDir(picked, "Sources")) return no(`“${picked.name}” is a ${FD.out} folder from before. In Finder, put it in a new folder named ${FD.home}, then press Open my folders and pick ${FD.home}.`);
    const there = await fdFromHome(picked);
    if (there) return no(there.why || `“${picked.name}” already holds your folders. Press Open my folders and pick it.`);
    if (await fdLooksLikeOut(picked)) return no(`“${picked.name}” is a ${FD.out} folder. Pick the folder it's in, or an empty one.`);
    const home = (await fdEmpty(picked)) ? picked : await picked.getDirectoryHandle(FD.home, { create: true });
    if (!(await fdEmpty(home, [FD.studio, FD.out]))) return no(`“${picked.name}” already has a ${FD.home} folder with other things in it. Pick an empty folder instead.`);
    const studio = await home.getDirectoryHandle(FD.studio, { create: true });
    if (!(await fdIsStudio(studio)) && !(await fdEmpty(studio))) return no(`“${home.name} › ${studio.name}” already has things in it. Pick an empty folder instead.`);
    const out = await home.getDirectoryHandle(FD.out, { create: true });
    const why = await fdOutWhy(out, studio); if (why) return no(why);
    await studio.getDirectoryHandle("Sources", { create: true }); await whInboxDir(studio);
    if (!(await fdIsStudio(studio))) await fdWrite(studio, "READ ME FIRST.txt", STUDIO_README);
    await refreshReadme(out, true).catch(() => {});
    await fdUseHome({ home, lib: studio, out });
    return { home, studio, out };
  } catch (e) { return no(`Couldn't make the folders there: ${sayWhy(e)} Pick another place.`); }
}
// The studio is known, the Cartridges folder isn't yet.
function fdOutCard(box, lib) {
  const sec = fdCard(box, `One more: your ${FD.out} folder`, "Core");
  sec.append(fdEl("p", "fd-lead", `Finished cartridges go to a ${FD.out} folder, the one you share with family. Make it next to ${lib.name}, not inside it, or pick it if you have one.`));
  const b = fdEl("button", "btn primary", `Choose ${FD.out}`); sec.append(b, fdEl("p", "small faint fd-how", fdHow(lib.name)));
  b.onclick = async () => { if (await fdPickOut()) { toast(`${FD.out} is set. Finished cartridges go there.`); fdHome(); } };
}
// Before the split: one folder holds everything. The move, explained, then one press.
// The folder is known but Chrome hasn't let Sacristan back in since it opened: one press asks, then the right card shows.
function fdAskCard(box, h) {
  const sec = fdCard(box, "Your folders: one step left", "Core");
  sec.append(fdEl("p", "fd-lead", `Chrome asks again each time Sacristan opens. Let it back into ${h.name} to see what's left to set up.`));
  const b = fdEl("button", "btn primary", `Open ${h.name}`); sec.append(b);
  b.onclick = async () => {
    const lib = await fdKnown(true);
    if (!lib) { toast(fdLost(h.name)); return; }
    fdHome();
  };
}
function fdMoveCard(box, from) {
  const sec = fdCard(box, "Move your working files out of " + from.name, "One time");
  sec.append(fdEl("p", "fd-lead", `${from.name} holds your working files, Sources and Inbox, beside the cartridges your family sees. One press moves them into ${FD.studio}, a folder of their own beside ${from.name} that only you have. The cartridges and READ ME FIRST stay where they are, and its sharing doesn't change.`));
  if (!state.home) {   // opened from before Sacristy: Cartridges needs a Sacristy folder around it first
    sec.append(fdEl("p", "", `First, in Finder, put ${from.name} in a new folder named ${FD.home}. Its sharing stays as it is. Then press Open my folders and pick ${FD.home}.`));
    return;
  }
  const out = fdEl("div", "fd-out"); sec.append(out);
  kv.set("moveDue", from.name).catch(() => {});
  fdReady(out, from, () => fdStudioIn(state.home));
}
// The studio beside Cartridges, inside Sacristy: the one already there (a move that stopped part way), or a new Studio.
async function fdStudioIn(home) {
  for await (const [, e] of home.entries()) if (e.kind === "directory" && await fdIsStudio(e)) return e;
  const there = await hasDir(home, FD.studio);
  if (there && !(await fdEmpty(there))) throw fdErr(`${home.name} already has a folder named ${FD.studio} with other things in it. In Finder, rename that one, then press Move again.`);
  const h = await home.getDirectoryHandle(FD.studio, { create: true });
  await h.getDirectoryHandle("Sources", { create: true }); await whInboxDir(h);
  await fdWrite(h, "READ ME FIRST.txt", STUDIO_README);
  return h;
}
async function fdReady(out, from, getTo) {
  out.replaceChildren(fdEl("p", "small faint", "Counting the files…"));
  let s; try { s = await fdSurvey(from); } catch (e) { out.replaceChildren(fdEl("p", "result bad", `Couldn't read ${from.name}: ${sayWhy(e)}`)); return; }
  if (s.away.length) {
    const again = fdEl("button", "btn", "Check again");
    out.replaceChildren(fdEl("p", "result bad", `${fmtN(s.away.length)} ${s.away.length === 1 ? "file is" : "files are"} still only in iCloud, not on this Mac, so it can't be copied yet. In Finder, select ${from.name} › Sources and Inbox, right-click and choose Download Now. When the cloud icons are gone, press Check again.`), again);
    again.onclick = () => fdReady(out, from, getTo); return;
  }
  const go = fdEl("button", "btn primary", `Move ${fmtN(s.files.length)} files (${fdSize(s.bytes)})`);
  out.replaceChildren(go, fdEl("p", "small faint", `This Mac needs about ${fdSize(s.bytes)} free while it copies. Keep this tab open until it says Done.`));
  go.onclick = async () => {
    if (state.busy) return; state.busy = true;
    const bar = fdEl("div", "fd-bar"), fill = fdEl("i"), line = fdEl("p", "small faint");
    bar.append(fill); out.replaceChildren(bar, line);
    const guard = (e) => { e.preventDefault(); e.returnValue = ""; }; window.addEventListener("beforeunload", guard);
    let r, to;
    try { to = await getTo(); r = await fdMove(from, to, (p) => { fill.style.width = `${p.total ? Math.round((p.bytes / p.total) * 100) : 100}%`; line.textContent = p.path ? `${fmtN(p.done)} of ${fmtN(p.of)}: ${p.path}` : "Checking…"; }); }
    catch (e) { r = to ? { bad: [sayWhy(e)] } : { stop: sayWhy(e) }; }
    finally { window.removeEventListener("beforeunload", guard); state.busy = false; }
    if (r.stop) { const again = fdEl("button", "btn primary", "Try the move again"); out.replaceChildren(fdEl("p", "result bad", `${r.stop} Nothing was moved.`), again); again.onclick = () => fdReady(out, from, getTo); return; }
    if (r.away) return fdReady(out, from, getTo);
    if (r.bad) {
      const again = fdEl("button", "btn primary", "Try the move again");
      out.replaceChildren(fdEl("p", "result bad", `${fmtN(r.bad.length)} ${r.bad.length === 1 ? "file" : "files"} didn't arrive, so nothing was cleared from ${from.name}: ${r.bad.slice(0, 3).join("; ")}${r.bad.length > 3 ? "…" : ""}. Your files are all still there. Press Try the move again; files that arrived are left as they are.`), again);
      again.onclick = () => fdReady(out, from, getTo); return;
    }
    await kv.set("moveDue", null); await fdUseHome({ home: state.home, lib: to, out: from });
    const open = fdEl("button", "btn primary", `Open ${to.name}`);
    out.replaceChildren(fdEl("p", "result good", r.left.length
      ? `Done copying: all ${fmtN(r.moved)} files arrived in ${to.name}. ${r.left.join(" and ")} couldn't be cleared from ${from.name}; drag ${r.left.length > 1 ? "them" : "it"} to the Trash in Finder.`
      : `Done. All ${fmtN(r.moved)} files (${fdSize(r.bytes)}) are in ${to.name}, and ${from.name} now holds only the cartridges and READ ME FIRST.`), open);
    open.onclick = () => location.reload();
  };
}
