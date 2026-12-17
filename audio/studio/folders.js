/* ---------- Two folders: Cartridges to share, the studio to work in ----------
   Cartridges is the folder the family has: READ ME FIRST.txt and the .verger.zip files, nothing else.
   The studio is the maker's own: Sources (every cartridge's working files) and Inbox (new recordings).
   Someone new presses once: Sacristan makes a Sacristy folder holding Studio and Cartridges, side by side.
   Any name works after that: every message uses the folders' own names.
   Before the two were split, Cartridges held both. Sacristan still opens it that way (state.out is then the same
   folder) and offers, on Home, to move the working files out. Files move only on that one press: each is copied,
   read back and compared byte for byte, and the old copies are cleared only once every one has arrived.
   The studio folder is known by the first line of its READ ME FIRST.txt (folder/Studio READ ME FIRST.txt). */
const STUDIO_README = /*STUDIO_README_TEXT*/null;
const FD_MARK = "SACRISTY STUDIO", FD = { home: "Sacristy", studio: "Studio", out: "Cartridges" };
state.out = null;   // where finished cartridges go: Cartridges, or before the split the same folder as state.lib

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
async function fdStudioWhy(h, out) {
  if (out && await fdSame(h, out)) return `That's ${out.name}. The studio is a folder of its own: make a new one beside it.`;
  if (await fdIsStudio(h)) return "";   // the studio already: fine to choose again
  if (await hasDir(h, "Sources")) return `“${h.name}” already holds Sources, so it's a ${FD.out} folder from before. Open it with Open my folders, then move its working files from Home.`;
  for await (const [n] of h.entries()) if (!n.startsWith(".")) return `“${h.name}” already has things in it. Make a new, empty folder for the studio.`;
  if (out && (await fdInside(out, h) || await fdInside(h, out))) return "Keep the two folders side by side, not one inside the other.";
  return "";
}
async function fdPickOut() {
  let h; try { h = await window.showDirectoryPicker({ id: "sacristan-cartridges", mode: "readwrite" }); } catch (e) { return null; }
  const why = await fdOutWhy(h, state.lib); if (why) { toast(why); return null; }
  state.out = h; await kv.set("out", h);
  refreshReadme(h, true).catch(() => {});
  return h;
}
async function fdPickStudio(out) {
  let h; try { h = await window.showDirectoryPicker({ id: "sacristan-library", mode: "readwrite" }); } catch (e) { return null; }
  const why = await fdStudioWhy(h, out); if (why) { toast(why); return null; }
  await h.getDirectoryHandle("Sources", { create: true }); await whInboxDir(h);
  if (!(await fdIsStudio(h))) await fdWrite(h, "READ ME FIRST.txt", STUDIO_README);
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
    } catch (e) { bad.push(`${x.path} (${e.message || e})`); }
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
  box.replaceChildren(); box.classList.add("hidden");
  const lib = state.lib || await kv.get("lib").catch(() => null);
  if (!lib) return fdNewCard(box);
  // Chrome asks again for the folder each time Sacristan opens. A move still to do is shown anyway, one press from going on.
  if (!(await fdOk(lib, false))) { if (await kv.get("moveDue").catch(() => null) || !(await kv.get("out").catch(() => null))) fdAskCard(box, lib); return; }
  if (await fdIsStudio(lib)) { if (!(state.out || await fdSetOut(lib, false)) && !(await kv.get("out").catch(() => null))) fdOutCard(box, lib); return; }
  if (await hasDir(lib, "Sources")) fdMoveCard(box, lib);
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
  const sec = fdCard(box, "Start here: your folders", "Core");
  sec.append(fdEl("p", "fd-lead", `Sacristan keeps your work in one folder, ${FD.home}, with two folders inside. Choose where it goes, and Sacristan makes all three.`));
  const ol = fdEl("ol", "fd-steps"); sec.append(ol);
  fdStep(ol, "", FD.studio, "Yours alone: every cartridge's recordings, scripts and pages, and the Inbox for new recordings.");
  fdStep(ol, "", FD.out, "The one you share with family: only the finished cartridges and a READ ME.");
  const b = fdEl("button", "btn primary", "Choose where"); sec.append(b);
  sec.append(fdEl("p", "small faint fd-how", `In the window that opens, pick a folder and press Open. iCloud Drive is a good place: your iPhone can reach it there. If the folder you pick has things in it, ${FD.home} is made inside it. When Chrome asks whether Sacristan may save there, say yes.`),
    fdEl("p", "small faint", "Already have your folders? Press Open my folders above."));
  b.onclick = async () => {
    let picked; try { picked = await window.showDirectoryPicker({ id: "sacristan-library", mode: "readwrite" }); } catch (e) { return; }
    const made = await fdMakeHome(picked); if (!made) return;
    b.replaceWith(fdEl("p", "fd-done", `Made: ${made.home.name} › ${made.studio.name} and ${made.out.name}`));
    toast("Your folders are ready. Start with + New cartridge.");
    setTimeout(() => fdHome(), 1200);
  };
}
const fdEmpty = async (h, keep = []) => { for await (const [n] of h.entries()) if (!n.startsWith(".") && !keep.includes(n)) return false; return true; };
// The picked folder becomes Sacristy if it's empty; otherwise Sacristy is made inside it. Then Studio and Cartridges.
async function fdMakeHome(picked) {
  const no = (msg) => { toast(msg); return null; };
  try {
    if (await fdIsStudio(picked) || await hasDir(picked, "Sources")) return no(`“${picked.name}” is already a studio folder. Press Open my folders and pick it.`);
    if (await fdLooksLikeOut(picked)) return no(`“${picked.name}” is a ${FD.out} folder. Pick the folder it's in, or an empty one.`);
    const home = (await fdEmpty(picked)) ? picked : await picked.getDirectoryHandle(FD.home, { create: true });
    if (!(await fdEmpty(home, [FD.studio, FD.out]))) return no(`“${picked.name}” already has a ${FD.home} folder with other things in it. Pick an empty folder instead.`);
    const studio = await home.getDirectoryHandle(FD.studio, { create: true });
    if (!(await fdIsStudio(studio)) && !(await fdEmpty(studio))) return no(`“${home.name} › ${studio.name}” already has things in it. Pick an empty folder instead.`);
    const out = await home.getDirectoryHandle(FD.out, { create: true });
    const why = await fdOutWhy(out, studio); if (why) return no(why);
    await studio.getDirectoryHandle("Sources", { create: true }); await whInboxDir(studio);
    if (!(await fdIsStudio(studio))) await fdWrite(studio, "READ ME FIRST.txt", STUDIO_README);
    await fdUseLib(studio, false);
    state.out = out; await kv.set("out", out);
    await refreshReadme(out, true).catch(() => {});
    return { home, studio, out };
  } catch (e) { return no(`Couldn't make the folders there: ${e.message || e}. Pick another place.`); }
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
function fdAskCard(box, lib) {
  const sec = fdCard(box, "Your folders: one step left", "Core");
  sec.append(fdEl("p", "fd-lead", `Chrome asks again each time Sacristan opens. Let it back into ${lib.name} to see what's left to set up.`));
  const b = fdEl("button", "btn primary", `Open ${lib.name}`); sec.append(b);
  b.onclick = async () => {
    let ok = false; try { ok = await fdOk(lib, true) && (await hasDir(lib, "Sources") || await fdIsStudio(lib)); } catch (e) {}
    if (!ok) { toast(`Couldn't open ${lib.name}. If you moved or renamed it, press Open my folders and pick it in its new place.`); return; }
    await fdUseLib(lib, false); fdHome();
  };
}
function fdMoveCard(box, from) {
  const sec = fdCard(box, "Move your working files out of " + from.name, "One time");
  sec.append(fdEl("p", "fd-lead", `${from.name} holds your working files, Sources and Inbox, beside the cartridges your family sees. Move them into a studio folder of their own, that only you have. The cartridges and READ ME FIRST stay where they are, and its sharing doesn't change.`));
  const ol = fdEl("ol", "fd-steps"); sec.append(ol);
  const s1 = fdStep(ol, 1, "Choose a studio folder", `A new, empty folder next to ${from.name}, not inside it. Any name works: ${FD.studio} is a good one. ` + fdHow(from.name));
  const s2 = fdStep(ol, 2, "Move the files", "Each file is copied, read back and compared. Only when every one has arrived are the old copies cleared.");
  const b1 = fdEl("button", "btn primary", "Choose the studio folder"), out = fdEl("div", "fd-out"); s1.append(b1); s2.append(out);
  kv.set("moveDue", from.name).catch(() => {});
  b1.onclick = async () => {
    const to = await fdPickStudio(from); if (!to) return;
    b1.replaceWith(fdEl("p", "fd-done", `Studio folder: ${to.name}`));
    await fdReady(out, from, to);
  };
}
async function fdReady(out, from, to) {
  out.replaceChildren(fdEl("p", "small faint", "Counting the files…"));
  let s; try { s = await fdSurvey(from); } catch (e) { out.replaceChildren(fdEl("p", "result bad", `Couldn't read ${from.name}: ${e.message || e}`)); return; }
  if (s.away.length) {
    const again = fdEl("button", "btn", "Check again");
    out.replaceChildren(fdEl("p", "result bad", `${fmtN(s.away.length)} ${s.away.length === 1 ? "file is" : "files are"} still only in iCloud, not on this Mac, so it can't be copied yet. In Finder, select ${from.name} › Sources and Inbox, right-click and choose Download Now. When the cloud icons are gone, press Check again.`), again);
    again.onclick = () => fdReady(out, from, to); return;
  }
  const go = fdEl("button", "btn primary", `Move ${fmtN(s.files.length)} files (${fdSize(s.bytes)})`);
  out.replaceChildren(go, fdEl("p", "small faint", `This Mac needs about ${fdSize(s.bytes)} free while it copies. Keep this tab open until it says Done.`));
  go.onclick = async () => {
    if (state.busy) return; state.busy = true;
    const bar = fdEl("div", "fd-bar"), fill = fdEl("i"), line = fdEl("p", "small faint");
    bar.append(fill); out.replaceChildren(bar, line);
    const guard = (e) => { e.preventDefault(); e.returnValue = ""; }; window.addEventListener("beforeunload", guard);
    let r;
    try { r = await fdMove(from, to, (p) => { fill.style.width = `${p.total ? Math.round((p.bytes / p.total) * 100) : 100}%`; line.textContent = p.path ? `${fmtN(p.done)} of ${fmtN(p.of)}: ${p.path}` : "Checking…"; }); }
    catch (e) { r = { bad: [e.message || String(e)] }; }
    finally { window.removeEventListener("beforeunload", guard); state.busy = false; }
    if (r.away) return fdReady(out, from, to);
    if (r.bad) {
      const again = fdEl("button", "btn primary", "Try the move again");
      out.replaceChildren(fdEl("p", "result bad", `${fmtN(r.bad.length)} ${r.bad.length === 1 ? "file" : "files"} didn't arrive, so nothing was cleared from ${from.name}: ${r.bad.slice(0, 3).join("; ")}${r.bad.length > 3 ? "…" : ""}. Your files are all still there. Press Try the move again; files that arrived are left as they are.`), again);
      again.onclick = () => fdReady(out, from, to); return;
    }
    await kv.set("lib", to); await kv.set("out", from); await kv.set("moveDue", null); state.lib = to; state.out = from;
    await refreshReadme(from, true).catch(() => {});
    const open = fdEl("button", "btn primary", `Open ${to.name}`);
    out.replaceChildren(fdEl("p", "result good", r.left.length
      ? `Done copying: all ${fmtN(r.moved)} files arrived in ${to.name}. ${r.left.join(" and ")} couldn't be cleared from ${from.name}; drag ${r.left.length > 1 ? "them" : "it"} to the Trash in Finder.`
      : `Done. All ${fmtN(r.moved)} files (${fdSize(r.bytes)}) are in ${to.name}, and ${from.name} now holds only the cartridges and READ ME FIRST.`), open);
    open.onclick = () => location.reload();
  };
}
