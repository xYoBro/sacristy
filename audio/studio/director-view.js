/* ---------- the director's view: see a cartridge and change it ---------- */
// Everything here only adds to Sacristan. Recording, Finish and the Bible screen are untouched: the view changes
// scripts.txt (a line at a time, Director in director.js), keeps the earlier file in Source › Older versions,
// and carries recordings along when steps move. Nothing here deletes a recording.
const dv = { bringPick: null, di: 0, edit: null, menu: false, ask: null, err: "", built: false, cartSheet: false, pics: false, help: false, lib: null, bringSheet: false, busy: false, warn: [], bring: null };
// Where the sheet is: one place at a time. dvGo opens one, from the rail, and closes whatever was open before.
const DV_CLOSED = () => ({ built: false, cartSheet: false, pics: false, help: false, lib: null, bringSheet: false, edit: null, menu: false, ask: null, err: "" });
function dvGo(o) { Object.assign(dv, DV_CLOSED(), o); if (o.pics && typeof PIC !== "undefined") PIC.edit = null; dvRender(false); window.scrollTo(0, 0); }
const dvAdding = () => dv.ask && dv.ask.kind === "add";
// What the sheet shows now, so the rail can light the row that opened it.
const dvPlace = () => dv.built ? "built" : dv.help ? "help" : dv.pics ? "pics" : dv.lib ? "lib" : dv.bringSheet ? "bring" : dvAdding() ? "add" : dv.cartSheet ? "cart" : "step";
const dvEl = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
const dvClock = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
const dvStamp = () => new Date().toISOString().slice(0, 23).replace("T", " ").replace(/:/g, ".");
const dvText = async (path) => new TextDecoder().decode(await readFile(path));
const dvWords = (s) => String(s).split(/\s+/).filter(Boolean).length;

/* ---------- reading, checking and writing ---------- */
// The cartridge as it would be with some files changed (over: { path: text }), read and checked like a fresh open.
async function dvLoad(over = {}) {
  const cj = "cartridge.json" in over ? over["cartridge.json"] : await dvText("cartridge.json");
  return Cartridge.load(cj, async (p) => (p in over ? over[p] : dvText(p)));
}
async function dvManifests() {
  const out = {};
  for (const d of DAYS) { const m = state.manifests[d.id] || await readJSON(manPath(d), null); if (m) out[d.id] = state.manifests[d.id] = m; }
  return out;
}
// Moves one file, never over another: a move where the disk allows it, else a copy read back before the old one goes.
const dvSplit = (p) => { const i = p.lastIndexOf("/"); return i < 0 ? ["", p] : [p.slice(0, i), p.slice(i + 1)]; };
async function dvMoveOne(from, to) {
  const [fd, fn] = dvSplit(from), [td, tn] = dvSplit(to);
  const src = await (await dir(fd, false)).getFileHandle(fn), dst = await dir(td);
  if (await hasFile(dst, tn)) throw Error("A file already exists at " + to + ". Check the archive.");
  if (src.move) { try { await src.move(dst, tn); return; } catch (e) { /* not on this disk: copy */ } }
  const data = new Uint8Array(await (await src.getFile()).arrayBuffer());
  await writeFile(to, data);
  const copy = await readFile(to);
  if (copy.length !== data.length || copy.some((v, i) => v !== data[i])) throw new Error(`Couldn't copy ${fn}.`);
  await (await dir(fd, false)).removeEntry(fn);
}
// Each move as [from, the spare name it waits at, to]: the same list moves the files and, if an edit stops, undoes them.
const dvMoves = (pairs) => pairs.filter(([a, b]) => a !== b).map(([a, b], k) => { const [td, tn] = dvSplit(b); return [a, `${td}/.moving ${k + 1} ${tn}`, b]; });
// Moves files, two steps: every file goes to a spare name first, then to where it belongs, so no move lands on a file
// another move is about to take away. Each copy is read back before the old one goes. halfway() runs between the two.
async function dvMoveFiles(pairs, halfway) {
  const moves = dvMoves(pairs);
  for (const [a, t] of moves) await dvMoveOne(a, t);
  if (halfway) await halfway();
  for (const [, t, b] of moves) await dvMoveOne(t, b);
}
async function dvFiles(path) {
  const out = [];
  try { for await (const [n, h] of (await dir(path, false)).entries()) if (h.kind === "file") out.push(n); } catch (e) { if (!missingFile(e)) throw e; }
  return out;
}
async function dvDropEmpty(path) {
  const parts = path.split("/"), name = parts.pop();
  try { const p = await dir(parts.join("/"), false), h = await p.getDirectoryHandle(name); for await (const _ of h.entries()) return; await p.removeEntry(name); } catch (e) {}
}
// What a change means for recordings (Director.plan), carried out: folders follow their steps, renamed parts keep
// their takes, removed steps and parts go to Set aside.
async function dvCarryList(plan, stamp) {
  const pairs = [], emptied = new Set(), folders = new Set();
  for (const d of plan.removed) {
    const to = `takes/Set aside/${stamp} ${d.id} ${Cartridge.slug(d.theme)}`;
    for (const f of await dvFiles(`takes/${d.folder}`)) pairs.push([`takes/${d.folder}/${f}`, `${to}/${f}`]);
    emptied.add(d.folder); folders.add(`takes/${d.folder}`); folders.add(to);
  }
  for (const c of plan.changes) {
    const ren = new Map(c.files || []);
    for (const f of await dvFiles(`takes/${c.from}`)) pairs.push([`takes/${c.from}/${f}`, `takes/${c.to}/${ren.get(f) || f}`]);
    if (c.from !== c.to) emptied.add(c.from);
    folders.add(`takes/${c.from}`); folders.add(`takes/${c.to}`);
    if (c.mp3) { try { await readFile(c.mp3[0]); pairs.push(c.mp3); } catch (e) { if (!missingFile(e)) throw e; } }
  }
  return { pairs, emptied, folders };
}
async function dvCarry(plan, carry, halfway) {
  await dvMoveFiles(carry.pairs, halfway);
  for (const c of plan.changes) if (c.manifest) await writeJSON(`takes/${c.to}/manifest.json`, c.manifest);
  for (const f of carry.emptied) { if (plan.changes.some((c) => c.to === f)) continue; await dvDropEmpty(`takes/${f}`); await dvDropEmpty(`takes/${f.split("/")[0]}`); }
}
// Read a file's text, or null when there's none.
async function dvTextOrNull(p) { try { return await dvText(p); } catch (e) { if (missingFile(e)) return null; throw e; } }
async function dvAt(p) { const [d, n] = dvSplit(p); try { return await hasFile(await dir(d, false), n); } catch (e) { return false; } }
async function dvRemove(p) { const [d, n] = dvSplit(p); try { await (await dir(d, false)).removeEntry(n); } catch (e) { if (!missingFile(e)) throw e; } }
const DV_META = ["manifest.json", "manifest.json.previous"];
const STOPPED_EDIT = "An edit stopped before it finished. Open this cartridge again from Home to undo it.";
// An edit that stopped before it finished (the laptop slept, the tab closed): pending-edit.json still holds what it
// was doing, so Undo puts every recording back where it was, and the script, settings and take lists as they were.
// It can run again if it stops too. Only the copies in Source › Older versions stay, as they always do.
async function dvUndoStopped() {
  let m;
  try { m = JSON.parse(await dvText("pending-edit.json")); } catch (e) { m = null; }
  if (!m || m.version !== 2 || !Array.isArray(m.moves))
    throw Error("This edit can't be undone here: it was saved before Sacristan could undo one. Restore the last verified backup, as docs/RECOVERY.md says.");
  const lost = (p) => Error(`Couldn't find ${p}, so nothing more was changed. Restore the last verified backup, as docs/RECOVERY.md says.`);
  if (m.moved) {   // the second step had begun: every file back to its spare name first
    for (const [, t, b] of m.moves) {
      if (await dvAt(t)) { if (await dvAt(b)) await dvRemove(b); }   // a copy to b that never finished
      else if (await dvAt(b)) await dvMoveOne(b, t);
      else throw lost(b);
    }
  }
  for (const [a, t] of m.moves) {
    if (await dvAt(t)) {
      if (await dvAt(a)) {
        if (!m.moved) { await dvRemove(t); continue; }   // the copy to the spare name never finished: a is the file
        if (DV_META.includes(dvSplit(a)[1])) await dvRemove(a);   // a take list written after the moves: put back below
        else throw Error(`A file already exists at ${a}. Restore the last verified backup, as docs/RECOVERY.md says.`);
      }
      await dvMoveOne(t, a);
    } else if (!(await dvAt(a))) throw lost(a);
  }
  for (const [p, text] of Object.entries(m.meta || {})) text == null ? await dvRemove(p) : await writeFile(p, text);
  for (const [p, text] of Object.entries(m.extraBefore || {})) text == null ? await dvRemove(p) : await writeFile(p, text);
  await writeFile(m.scripts, m.before);
  for (const [, , b] of m.moves) { const [d] = dvSplit(b); await dvDropEmpty(d); await dvDropEmpty(dvSplit(d)[0]); }
  await state.root.removeEntry("pending-edit.json");
}
// The button on Home when a cartridge won't open because an edit stopped: undo it, then open the cartridge.
function dvUndoButton(h) {
  const b = document.createElement("button");
  b.className = "primary"; b.style.marginTop = "12px"; b.textContent = "Undo the edit";
  b.onclick = async () => {
    if (state.busy) return; state.busy = true; b.disabled = true; b.textContent = "Undoing…";
    const was = state.root; state.root = h;
    try { await dvUndoStopped(); }
    catch (e) { state.root = was; state.busy = false; b.remove(); $("cartErr").textContent = e.message; return; }
    state.busy = false;
    toast("The edit is undone. Everything is as it was before it.");
    if (await openCartridge(h)) await openCartPage();
  };
  return b;
}
// The cartridge again, after a change: what Sacristan reads when it opens a folder.
async function dvReload() {
  const r = await Cartridge.fromFolder(state.root);
  DATA = r.data; DISC = r.disc; CART = DATA.cartridge; W = CART.words; DAYS = DATA.days;
  T = Object.fromEntries(Object.entries(W).map(([k, v]) => [k, v.toLowerCase()]));
  CFG = { narrator: CART.narrator, album: DATA.title, year: String(new Date().getFullYear()), kbps: CART.kbps };
  DISC_NAME = cartFile({ title: DATA.title, code: CART.code });
  document.title = `Sacristan · ${DATA.title}`;
  dv.warn = r.check.warn;
  state.manifests = {};
  await dvManifests();
}
// One change to scripts.txt, start to end: checked before anything is written, the old file kept, recordings carried.
// make(text, cart) returns { text, follow } (see director.js). Returns a reason it can't, or "".
function applyStepIds(man) {
  const seen = new Set();
  for (const step of man.steps) {
    step.id = CART.stepIds?.[step.id] || step.id;
    if (seen.has(step.id) || !/^[a-z0-9._-]+$/i.test(step.id)) throw Error("Check step identities in cartridge.json");
    seen.add(step.id);
    if (step.audio) step.audio = "audio/" + step.id + ".mp3";
  }
}
async function dvApply(make, extra = {}) {
  if (dv.busy) return "Still saving the last change.";
  dv.busy = true;
  try {
    const cart = Cartridge.settings(JSON.parse(await dvText("cartridge.json"))), sp = cart.scripts, before = await dvText(sp);
    let r;
    try { r = make(before, cart); } catch (e) { return e.message; }
    const over = Object.assign({ [sp]: r.text }, extra);
    if (r.text === before && !Object.keys(extra).length) return "";
    let res;
    try { res = await dvLoad(over); } catch (e) { return e.message; }
    if (res.check.err.length) return res.check.err.join(" ");
    const stamp = dvStamp(), plan = Director.plan(DAYS, res.data.days, r.follow, await dvManifests());
    const ids = Director.stepIds(DAYS, res.data.days, r.follow, cart.stepIds);
    if (JSON.stringify(ids) !== JSON.stringify(cart.stepIds || {})) {
      const config = JSON.parse(extra["cartridge.json"] || await dvText("cartridge.json"));
      extra = { ...extra, "cartridge.json": JSON.stringify({ ...config, stepIds: ids }, null, 2) };
    }
    if (await hasFile(state.root, "pending-edit.json")) return STOPPED_EDIT;
    if (r.text !== before) await writeFile(`Source/Older versions/scripts ${stamp}.txt`, before);
    // everything Undo needs, written before anything changes (dvUndoStopped)
    const carry = await dvCarryList(plan, stamp), meta = {}, extraBefore = {};
    for (const f of carry.folders) for (const n of DV_META) meta[`${f}/${n}`] = await dvTextOrNull(`${f}/${n}`);
    for (const p of Object.keys(extra)) extraBefore[p] = await dvTextOrNull(p);
    const mark = { version: 2, stamp, follow: r.follow, scripts: sp, before, intended: r.text, extra, extraBefore, meta, moves: dvMoves(carry.pairs) };
    await writeJSON("pending-edit.json", mark);
    for (const [p, t] of Object.entries(extra)) {
      try { await writeFile(`Source/Older versions/${p.split("/").pop().replace(/(\.[^.]+)$/, ` ${stamp}$1`)}`, await dvText(p)); } catch (e) { /* a new file */ }
      await writeFile(p, t);
    }
    await dvCarry(plan, carry, () => writeJSON("pending-edit.json", { ...mark, moved: true }));
    if (r.text !== before) await writeFile(sp, r.text);
    await dvReload();
    await state.root.removeEntry("pending-edit.json");
    dv.saved = plan;
    return "";
  } catch (e) { return `Couldn't save: ${e.message || e}`; }
  finally { dv.busy = false; }
}

/* ---------- what each piece is ---------- */
const dvDay = () => DAYS[Math.min(dv.di, DAYS.length - 1)];
function dvPart(d, p) {
  const m = state.manifests[d.id], e = m && m.parts[p.id];
  if (e && e.keep) return m.finishedAt ? { cls: "sent", label: "Finished" } : { cls: "done", label: "Recorded" };
  if (e && e.changed) return { cls: "redo", label: "Record again" };
  return { cls: "", label: d.parts ? "Not recorded" : "" };
}
const dvAgain = (d) => partsOf(d).filter((p) => dvPart(d, p).cls === "redo");
function dvDot(d) {
  if (!d.parts) return "read";
  if (dvAgain(d).length) return "redo";
  const s = dayStatus(d);
  if (s.cls === "sent") return "fin";
  if (s.cls === "redo") return "redo";
  if (s.cls === "part") return "half";
  if (s.cls === "done") return s.label === "Recorded" ? "rec" : "again";
  return "";
}
async function dvPackedSig() { return kv.get(`packed:${state.root.name}`).catch(() => null); }
// What's in the cartridge: its steps and, once it has any, its pictures (with none, the mark is exactly as before).
const dvSig = () => Cartridge.sha1(JSON.stringify(DISC) + JSON.stringify(releaseSteps()) + picSig());

/* ---------- the screen ---------- */
async function openDirector(d) {
  if (state.readings) return openReadingsDirector();   // a reading cartridge has its own sheet (readings-director.js)
  if (state.whole) return openWholeDirector();         // a one-file cartridge: the five places (whole-director.js)
  if (state.workouts) return;
  closeReview && state.review && closeReview();
  if (d) dv.di = Math.max(0, DAYS.indexOf(d));
  Object.assign(dv, DV_CLOSED(), { built: !d });   // the cartridge's own page opens on its map; a step asked for opens that step
  if (!dv.warn.length) { try { dv.warn = (await Cartridge.fromFolder(state.root)).check.warn; } catch (e) {} }
  try { await dvManifests(); } catch (error) { toast(error.message); return; }
  if (!PIC.loaded) { try { await picLoad(); } catch (e) {} }
  show("director");
  await dvRender();
}
async function dvRender(keepScroll = true) {
  const y = window.scrollY;
  dvState(); dvRail();
  ({ built: dvBuiltSheet, help: () => hpSheet(), pics: () => picSheet(dvPicCtx()), lib: dvLibSheet, bring: dvBringSheet, add: dvAddSheet, cart: dvCartSheet, step: dvSheet })[dvPlace()]();
  $("dvSheet").classList.toggle("settings", dvPlace() === "cart");
  olGuide();
  if (dv.built) showRelease($("dvSheet"), await dvPackedSig());
  if (keepScroll) window.scrollTo(0, y);
}
// The next step to record: a half-done step first, else the first not started (the same as the Record list's).
const dvNextRec = () => DAYS.find((x) => dayStatus(x).cls === "part") || DAYS.find((x) => x.parts && !["done", "sent", "redo"].includes(dayStatus(x).cls));
// The one next step, on top: a part to record again, then steps recorded and not finished, then the next to record,
// then changes the phones don't have yet. What it says is kept for Home's card (outline.js).
async function dvState() {
  const rec = DAYS.filter((d) => d.parts), got = rec.filter((d) => ["done", "sent", "redo"].includes(dayStatus(d).cls)).length;
  const nx = dvNextRec(), recNx = nx ? { text: `Record ${nx.title}`, go: () => openDay(nx), quiet: true } : null;
  const counted = rec.length ? `${got} of ${rec.length} recorded` : `${DAYS.length} ${DAYS.length === 1 ? T.step : T.steps} to read`;
  const again = DAYS.flatMap((d) => dvAgain(d).map((p) => [d, p]));
  if (again.length) {
    const [d, p] = again[0];
    return olBar(`${again.length} ${again.length === 1 ? "part" : "parts"} to record again`, { buttons: [{ text: "Record it", red: true, go: () => openDay(d, partsOf(d).indexOf(p)) }], next: `Record ${d.title} part ${p.p} again` });
  }
  const ready = DAYS.filter((d) => dayStatus(d).cls === "done");
  if (ready.length) return olBar(`${counted} · ${ready.length} not finished yet`, { buttons: [{ text: `Finish ${ready.length === 1 ? ready[0].title : `${ready.length} ${T.steps}`}`, go: packAll }].concat(recNx ? [recNx] : []), next: `Finish ${ready.length} ${ready.length === 1 ? T.step : T.steps}` });
  const finished = DAYS.some((d) => ["sent", "redo"].includes(dayStatus(d).cls)), packed = await dvPackedSig();
  const reads = DAYS.some((d) => !d.parts), stale = (finished || reads) && packed !== dvSig();
  const update = { text: "Update the cartridge", quiet: !!nx, go: async (e) => {
    const b = e.currentTarget; if (state.busy) return; state.busy = true; b.disabled = true; b.textContent = "Updating…";
    try { await buildDisc(); toast(`${DISC_NAME} is up to date in ${outName()}.`); }
    catch (x) { toast(`Couldn't update it: ${x.message || x}`); }
    state.busy = false; dvRender();
  } };
  if (nx) return olBar(`${counted} · next is ${nx.title}, ${nx.theme}`, { buttons: [{ text: `Record ${nx.title}`, go: () => openDay(nx) }].concat(stale ? [update] : []), next: `Record ${nx.title} · ${nx.theme}` });
  if (stale) return olBar(`${counted} · changes not in the cartridge yet`, { buttons: [update], next: "Update the cartridge" });
  const needsReview = rec.filter(d => !reviewed(d));
  if (needsReview.length) return olBar(needsReview.length + " to review · draft cartridge", { buttons: [{ text: "Review", go: () => { dv.di = DAYS.indexOf(needsReview[0]); dvGo({}); } }] });
  olBar(rec.length ? `✓ Every ${T.step} recorded and in the cartridge` : "✓ In the cartridge", { cls: "ok" });
}
function dvRail() {
  const rail = $("dvRail"), top = rail.scrollTop, at = dvPlace(); rail.innerHTML = "";
  const row = olRow;
  // the same outline as every cartridge (outline.js): the map, its name and pace, its pictures; then the path, the
  // library, and the door for a script edited elsewhere
  olTop(rail, at, { built: () => dvGo({ built: true }), cart: () => dvGo({ cartSheet: true }), pics: () => dvGo({ pics: true }) });
  const path = dvEl("div", "grp ol-place"); path.style.marginTop = "26px";
  path.append(olHead("The path", CART.pace === "daily" ? `in order, one a ${T.step === "day" ? "day" : "day"}` : "in order"));
  rail.append(path);
  const adding = dvAdding() ? dv.ask : null, lit = (r) => { r.classList.add("on", "dv-new"); return r; };
  const newRow = () => { const r = dvEl("div", "srow"); r.append(dvEl("i", "dot"), dvEl("span", "lab", "New"), dvEl("span", "th", `A new ${T.step}`)); return lit(r); };
  for (const g of DATA.stages) {
    const box = dvEl("div", "grp"); box.style.marginTop = "10px"; box.append(dvEl("h4", "", `${W.group} ${g.n} · ${g.name}`));
    for (const d of DAYS.filter((x) => x.stage === g.n)) {
      const r = dvEl("div", "srow" + (at === "step" && d === dvDay() ? " on" : ""));
      r.append(dvEl("i", "dot" + (dvDot(d) ? " d-" + dvDot(d) : "")), dvEl("span", "lab", d.n === 0 ? "Intro" : d.title), dvEl("span", "th", d.theme));
      r.onclick = () => { dv.di = DAYS.indexOf(d); dv.bring = null; dvGo({}); };
      box.append(r);
    }
    // adding here: the new step stands lit where it will go, and the sheet asks what kind it is
    if (adding && adding.group.n === g.n) box.append(newRow());
    else {
      const add = dvEl("a", "add", `+ Add a ${T.step} to ${W.group} ${g.n}`);
      add.onclick = () => dvAsk({ kind: "add", at: DAYS.indexOf(DAYS.filter((x) => x.stage === g.n).pop()) + 1, group: g });
      box.append(add);
    }
    rail.append(box);
  }
  if (adding && !DATA.stages.some((g) => g.n === adding.group.n)) {
    const box = dvEl("div", "grp"); box.append(dvEl("h4", "dv-newg", `${W.group} ${adding.group.n} · ${adding.group.name || `A new ${T.group}`}`), newRow()); rail.append(box);
  } else {
    const ng = dvEl("a", "add", `+ New ${T.group}`); ng.style.marginTop = "-8px";
    ng.onclick = () => { const n = Math.max(...DATA.stages.map((s) => s.n)) + 1; dvAsk({ kind: "add", at: DAYS.length, group: { n, name: "" }, fresh: true }); };
    rail.append(ng);
  }
  // the library: pages the listener opens any time, on their own tab; each opens here
  {
    const lib = dvEl("div", "grp"); lib.style.marginTop = "26px"; lib.append(olHead(W.library === "Library" ? "The library" : W.library, "pages, any time"));
    for (const p of DISC.library || []) lib.append(row(p.title, at === "lib" && dv.lib === p.id, () => dvGo({ lib: p.id })));
    if (dv.lib === "+") lib.append(row("A new page", true, () => {}));
    else { const ad = dvEl("a", "add", "+ Add a page"); ad.onclick = () => dvGo({ lib: "+" }); lib.append(ad); }
    rail.append(lib);
  }
  olFoot(rail, at, { bring: () => dvGo({ bringSheet: true }), help: () => dvGo({ help: true }) });
  const lg = dvEl("div", "legend");
  for (const [c, t] of [["fin", "Finished"], ["rec", "Recorded"], ["again", "Finish again"], ["half", "Partly recorded"], ["", "Not recorded"], ["redo", "Record again"], ["read", "To read"]]) {
    if (c === "read" && !DAYS.some((d) => !d.parts)) continue;
    const s = dvEl("span"); s.append(dvEl("i", "dot" + (c ? " d-" + c : "")), document.createTextNode(t)); lg.append(s);
  }
  rail.append(lg);
  rail.scrollTop = top;
  const on = rail.querySelector(".srow.on"); if (on && on.scrollIntoView && (on.offsetTop < rail.scrollTop || on.offsetTop > rail.scrollTop + rail.clientHeight - 40)) on.scrollIntoView({ block: "nearest" });
}

// The Pictures page (pictures-studio.js) for a course: one picture for each of its parts (a stage), shown on every
// step in it, and one for the cartridge.
function dvPicCtx() {
  return { title: DATA.title, unit: T.group, units: T.groups, what: "a course of recordings", page: false,
    cover: `The cartridge's own picture shows on the first page and wherever a ${T.group} has none.`,
    names: () => Pictures.names(DISC), render: () => dvRender(), saved: () => {}, busy: (on) => { dv.busy = on; } };
}

/* ---------- small pieces of the sheet ---------- */
function dvSection(sh, name, core, why) {
  const s = dvEl("section", "sec"), l = dvEl("div", "sl");
  l.append(dvEl("span", "name", name), dvEl("span", "tag" + (core ? " core" : ""), core ? "Core" : "Optional"));
  if (why) l.append(dvEl("span", "why", why));
  s.append(l); sh.append(s); return s;
}
// An edit box in place: its words, a live check, Save and Cancel. save(value) returns a reason it can't, or "".
function dvEditor(box, { value, rows = 3, note, live, save, tip, input }) {
  const ta = input ? dvEl("input", "dv-input") : dvEl("textarea");
  ta.value = value; if (!input) ta.rows = Math.max(rows, String(value).split("\n").length);
  const n = note ? dvEl("div", "ednote", note) : null, chk = dvEl("div", "edcheck"), err = dvEl("div", "ederr hidden");
  const row = dvEl("div", "edrow"), ok = dvEl("button", "btn primary", "Save"), no = dvEl("button", "btn", "Cancel");
  const paint = () => { const t = live ? live(ta.value) : ""; chk.textContent = t; chk.classList.toggle("hidden", !t); };
  ta.oninput = () => { if (!input) ta.rows = Math.max(rows, ta.value.split("\n").length); paint(); err.classList.add("hidden"); };
  ta.onkeydown = (e) => {
    if (e.key === "Escape") { e.preventDefault(); no.onclick(); }
    if (e.key === "Enter" && (e.metaKey || e.ctrlKey || input)) { e.preventDefault(); ok.onclick(); }
  };
  ok.onclick = async () => {
    ok.disabled = true; ok.textContent = "Saving…";
    const why = await save(ta.value);
    if (why) { err.textContent = why; err.classList.remove("hidden"); ok.disabled = false; ok.textContent = "Save"; return; }
    dv.edit = null; dvRender();
  };
  no.onclick = () => { dv.edit = null; dvRender(); };
  row.append(ok, no);
  if (tip) { const t = dvEl("span", "tip"); t.innerHTML = tip; row.append(t); }
  box.classList.add("editing"); box.append(ta);
  if (n) box.append(n);
  box.append(chk, err, row); paint();
  setTimeout(() => { ta.focus(); if (!input) ta.setSelectionRange(ta.value.length, ta.value.length); }, 0);
}
const dvEditLink = (text, key) => { const a = dvEl("a", "edit", text); a.onclick = () => { dv.edit = key; dv.menu = false; dv.ask = null; dvRender(); }; return a; };
function dvRows(sec) { const rows = dvEl("div", "rows"); sec.append(rows); return rows; }
// One row of Around it or For you only: what it is, what it says now, and Edit (or Add when it's empty).
function dvRow(rows, key, label, shown, editor, cls) {
  const r = dvEl("div", "r" + (cls ? " " + cls : ""));
  r.append(dvEl("div", "k", label));
  const v = dvEl("div", "v"); r.append(v);
  if (dv.edit === key) { r.classList.add("open"); const b = dvEl("div", "rbox"); v.append(b); editor(b); }
  else {
    if (shown == null || shown === "") v.append(dvEl("span", "none", "None")); else if (typeof shown === "string") v.textContent = shown; else v.append(shown);
    const e = dvEditLink(shown == null || shown === "" ? "Add" : "Edit", key); e.className = "e"; r.append(e);
  }
  rows.append(r);
}
async function dvSave(make, extra) { const why = await dvApply(make, extra); if (!why) toast("Saved. The earlier version is kept in Source › Older versions."); return why; }
const dvList = (t) => t.split("\n").map((x) => x.trim()).filter(Boolean);
const dvParas = (t) => t.replace(/\r\n?/g, "\n").split(/\n\s*\n/).map((p) => p.replace(/\s*\n\s*/g, " ").trim()).filter(Boolean);
function dvReadTime(words) { const s = Math.round(words / 130 * 60); return s < 60 ? `about ${Math.max(5, Math.round(s / 5) * 5)} seconds` : `about ${(s / 60).toFixed(1)} minutes`; }

/* ---------- a step ---------- */
function dvSheet() {
  const sh = $("dvSheet"), d = dvDay(), di = DAYS.indexOf(d); sh.innerHTML = "";
  const m = state.manifests[d.id], st = d.parts ? dayStatus(d) : { label: "To read, nothing to record" };
  sh.append(dvEl("div", "eyebrow", `${d.title} · ${W.group} ${d.stage}: ${d.stageName}`));
  const hr = dvEl("div", "headrow");
  if (dv.edit === "theme") { const b = dvEl("div", "piece"); dvEditor(b, { value: d.theme, input: true, save: (v) => v.trim() ? dvSave((t) => Director.setHeading(t, di, { theme: v })) : "Give it a name." }); hr.append(b); }
  else { const h = dvEl("h1", "", d.theme); const e = dvEditLink("Rename", "theme"); e.className = "rn"; h.append(e); hr.append(h); }
  // Record, on the step itself: the mic checks come first when today's aren't done (openDay)
  if (d.parts && dv.edit !== "theme") {
    const cls = st.cls, b = dvEl("button", "btn" + (["sent", "redo"].includes(cls) ? "" : " primary") + " dv-rec",
      cls === "part" ? "Carry on recording" : ["sent", "redo", "done"].includes(cls) ? "Record again" : `Record ${d.title}`);
    b.onclick = () => openDay(d); hr.append(b);
  }
  hr.append(dvMenu(d, di)); sh.append(hr);
  if (dv.ask) sh.append(dvAskBox());
  // meta: minutes, reading pace, where it stands
  const meta = dvEl("p", "meta");
  if (d.parts) {
    const words = d.items.reduce((a, it) => a + (it.t === "part" ? it.words : 0), 0);
    const est = (words / 130 * 60 + d.items.reduce((a, it) => a + (it.t !== "part" ? it.s : 0), 0)) / 60;
    if (dv.edit === "minutes") {
      meta.append("Minutes planned: ");
      const b = dvEl("span", "inl"); meta.append(b);
      dvEditor(b, { value: String(d.target), input: true, save: (v) => (/^\d+$/.test(v.trim()) ? dvSave((t) => Director.setHeading(t, di, { minutes: v.trim() })) : "A whole number of minutes.") });
    } else { const a = dvEl("a", "mlink", `${d.target} ${d.target === 1 ? "minute" : "minutes"} planned`); a.onclick = () => { dv.edit = "minutes"; dvRender(); }; meta.append(a); }
    meta.append(` · about ${est < 1 ? Math.max(5, Math.round(est * 12) * 5) + " seconds" : est.toFixed(1) + " minutes"} as written · ${st.label}`);
    if (m && m.finished) { const a = dvEl("a", "mlink", "▶ Hear it finished"); a.onclick = () => hearFinished(d); meta.append(" · ", a); }
  } else meta.append(st.label);
  sh.append(meta);
  if (/^https?:$/.test(location.protocol)) {
    const preview = dvEl("details","piece"), ph = dvEl("p","meta","Loading preview…"), cap = dvEl("p","meta");
    preview.append(dvEl("summary","","Preview this step in Verger"),ph,cap); sh.append(preview);
    preview.ontoggle = () => {
      if (preview.open && !preview.querySelector("iframe")) olVerger(preview,ph,cap,dvVerger,DISC.steps.findIndex(s => s.id === d.id));
    };
  }
  reviewPanel(sh, d, m);
  const warns = dv.warn.filter((w) => w.startsWith(d.id + " ")).map((w) => w.slice(w.indexOf(":") + 2));
  if (warns.length) sh.append(dvEl("p", "dv-warn", "Worth a look: " + warns.join(" ")));

  // What it's for
  const s1 = dvSection(sh, "What it's for", true, d.parts ? "Shown above Play, and written into the MP3" : "Shown above the words");
  const aim = dvEl("div", "piece");
  if (dv.edit === "aim") dvEditor(aim, { value: d.aim, rows: 2, save: (v) => dvSave((t) => Director.setField(t, di, "aim", v)) });
  else { aim.append(dvEl("div", "aim", d.aim || "Nothing yet. One or two sentences: what this is for.")); if (!d.aim) aim.firstChild.classList.add("none"); aim.append(dvEditLink("Edit", "aim")); }
  s1.append(aim);

  if (d.parts) dvRecording(sh, d, di); else dvReading(sh, d, di);
  dvAround(sh, d, di);
  dvYours(sh, d, di);
}
function dvRecording(sh, d, di) {
  const s2 = dvSection(sh, "What you read", true, "Read aloud in this order. Each part is one take.");
  if (dv.edit === "script") {
    const box = dvEl("div", "piece"); s2.append(box);
    const text = d.items.map((it) => (it.t === "bell" ? "* bell" : it.t === "sil" ? `~ ${dvClock(it.s)}` : Director.partText(it))).join("\n");
    const anyKept = partsOf(d).some((p) => dvPart(d, p).cls === "sent" || dvPart(d, p).cls === "done");
    dvEditor(box, { value: text, rows: 8,
      note: anyKept ? "Parts whose words don't change keep their recordings, wherever they move. A part with new words is marked to record again." : "",
      tip: "<kbd>* bell</kbd> a bell · <kbd>~ 0:05</kbd> a pause, which also starts a new part",
      save: (v) => dvSave((t) => dvSetScript(t, di, v)) });
    return;
  }
  const tl = dvEl("div", "tl");
  d.items.forEach((it, idx) => {
    if (it.t === "bell") { const mk = dvEl("div", "mark"); mk.append(dvEl("i", "", "◦"), document.createTextNode(`Bell · ${it.s} s`)); tl.append(mk); return; }
    if (it.t === "sil") {
      const mk = dvEl("div", "mark"); mk.append(dvEl("i", "", "·"));
      if (dv.edit === "sil" + idx) {
        mk.append("Silence ");
        const b = dvEl("span", "inl"); mk.append(b);
        dvEditor(b, { value: dvClock(it.s), input: true, save: (v) => { const x = v.trim().match(/^(\d+):(\d{1,2})$|^(\d+)$/); if (!x) return "Write it as m:ss, like 0:30."; const s = x[3] ? +x[3] : +x[1] * 60 + +x[2]; return dvSave((t) => Director.setSilence(t, di, idx, s)); } });
      } else { mk.append(document.createTextNode(`Silence · ${dvClock(it.s)}`)); const e = dvEditLink("Change", "sil" + idx); mk.append(e); }
      tl.append(mk); return;
    }
    const ps = dvPart(d, it), card = dvEl("div", "part" + (ps.cls === "redo" ? " redo" : ""));
    const h = dvEl("div", "ph"); h.append(dvEl("span", "pn", `Part ${it.p}`), dvEl("span", "chip " + ps.cls, ps.label));
    const e = state.manifests[d.id] && state.manifests[d.id].parts[it.id];
    if (e && e.keep) { const b = dvEl("button", "hear"); b.title = "Hear the take you kept"; b.append(dvEl("i")); b.onclick = () => dvHearTake(d, it, e.keep); h.append(b); }
    const wc = dvEl("span", "wc", `${it.words} words`); h.append(wc);
    card.append(h);
    if (dv.edit === it.id) {
      dvEditor(card, { value: Director.partText(it), rows: 3,
        note: ps.cls === "sent" || ps.cls === "done" ? "This part is recorded. Changing its words marks it to record again. Its other parts keep their recordings." : "",
        live: (v) => { const n = dvWords(v); wc.textContent = `${n} words`; return n ? `${n > 140 ? "Long for one take. A pause (~ 0:03) splits it." : "✓ Checks out"} · ${n} words, ${dvReadTime(n)} to read` : "An empty part is taken out."; },
        tip: "A line like <kbd>~ 0:05</kbd> adds a pause and splits the part",
        save: (v) => dvSave((t) => Director.setPart(t, di, it.p, v)) });
    } else {
      h.append(dvEditLink("Edit", it.id));
      if (ps.cls === "redo") { const b = dvEl("button", "btn dv-redb small", "Record it"); b.onclick = () => openDay(d, it.p - 1); h.append(b); }
      for (const l of it.lines) { const p = dvEl("p", l.kind === "prayer" ? "prayer" : ""); for (const [k, t] of l.spans) p.append(dvEl(k === "q" ? "q" : "span", "", t)); card.append(p); }
    }
    tl.append(card);
  });
  s2.append(tl);
  const all = dvEl("a", "add", "Change the whole script: bells, pauses and parts"); all.onclick = () => { dv.edit = "script"; dvRender(); }; s2.append(all);
}
// The whole script of one step in one box: the lines between its first bell, pause or word and its last.
function dvSetScript(text, di, typed) {
  const doc = Director.scan(text), d = doc.days[di], L = doc.lines.slice();
  const now = Director.scriptLines(typed);
  if (!now.some((l) => !l.startsWith("* bell") && !l.startsWith("~ "))) throw new Error("There's nothing to read aloud. Use a day to read for words only.");
  if (!d.items.length) return { text, follow: doc.days.map((_, i) => i) };
  const a = d.items[0].lines[0], z = d.items[d.items.length - 1].lines.slice(-1)[0], keep = [];
  const inItems = new Set(d.items.flatMap((it) => it.lines));
  for (let i = a; i <= z; i++) if (!inItems.has(i) && L[i].trim()) keep.push(L[i]);
  L.splice(a, z - a + 1, ...keep, ...now);
  return { text: doc.bom + L.join(doc.eol), follow: doc.days.map((_, i) => i) };
}
function dvReading(sh, d, di) {
  const s = dvSection(sh, "What they read", true, "Words only, nothing to record. The listener reads them, then taps Done.");
  const box = dvEl("div", "piece read");
  if (dv.edit === "text") dvEditor(box, { value: (d.text || []).join("\n\n"), rows: 8, tip: "A blank line starts a new paragraph",
    live: (v) => { const n = dvWords(v); return n ? `${n} words, ${dvReadTime(n * 0.8)} to read` : ""; },
    save: (v) => (dvParas(v).length ? dvSave((t) => Director.setList(t, di, "text", dvParas(v))) : "Write something to read, or remove this one.") });
  else { for (const p of d.text || []) box.append(dvEl("p", "", p)); box.append(dvEditLink("Edit", "text")); }
  s.append(box);
}
function dvAround(sh, d, di) {
  const s3 = dvSection(sh, "What they get with it", false, "Shown beside the " + (d.parts ? "recording" : "words")), rows = dvRows(s3);
  const after = CART.afterPanel || "Afterwards";
  const ol = d.reflect.length ? dvEl("ol") : null; for (const q of d.reflect) ol.append(dvEl("li", "", q.trim()));
  dvRow(rows, "reflect", `${after}: questions`, ol, (b) => dvEditor(b, { value: d.reflect.map((q) => q.trim()).join("\n"), rows: 3, tip: "One question a line",
    save: (v) => dvSave((t) => Director.setField(t, di, "reflect", dvList(v))) }));
  if (CART.pace === "daily" || d.carry) dvRow(rows, "carry", "Carry into the day", d.carry, (b) => dvEditor(b, { value: d.carry, input: true, save: (v) => dvSave((t) => Director.setField(t, di, "carry", v)) }));
  if (DISC.library && DISC.library.length) {
    const titles = DISC.library.map((p) => p.title);
    dvRow(rows, "guide", `${W.library} to link`, d.guide ? dvEl("span", "lnk", d.guide.split("|").map((x) => x.trim()).join(", ")) : null,
      (b) => dvEditor(b, { value: d.guide.split("|").map((x) => x.trim()).filter(Boolean).join("\n"), rows: 2, tip: `One a line: ${titles.join(", ")}`,
        save: (v) => { const bad = dvList(v).filter((x) => !DISC.library.some((p) => p.id === x || p.title.toLowerCase() === x.toLowerCase())); return bad.length ? `Not in ${W.library}: ${bad.join(", ")}.` : dvSave((t) => Director.setField(t, di, "guide", dvList(v).join("|"))); } }));
  }
  if (CART.bible) dvRow(rows, "lectio", CART.readingPanel && CART.readingPanel.title || "Reading", d.lectio, (b) => dvEditor(b, { value: d.lectio, input: true, tip: "Like Romans 8:14–16",
    save: (v) => dvSave((t) => Director.setField(t, di, "lectio", v)) }));
  // pages of its own
  (d.pages || []).forEach((p, k) => {
    const pd = DISC.steps.find((x) => x.id === d.id), panel = pd && pd.panels.find((x) => x.id === `page-${k + 1}`);
    const shown = dvEl("span"); shown.append(dvEl("span", "", panel ? panel.title : p.file));
    if (p.after) shown.append(dvEl("span", "small faint", d.parts ? " · opens when the recording ends" : " · opens on Done"));
    dvRow(rows, "page" + k, "Page", shown, (b) => dvPageEditor(b, d, di, k));
  });
  const add = dvEl("a", "add", "+ Add a page"); add.onclick = () => { dv.edit = "page+"; dvRender(); };
  if (dv.edit === "page+") { const b = dvEl("div", "piece"); s3.append(b); dvPageEditor(b, d, di, -1); }
  else s3.append(add);
}
function dvYours(sh, d, di) {
  const s4 = dvSection(sh, "For you only", false, "Never shown to the listener"), rows = dvRows(s4);
  dvRow(rows, "notes", "Reading note", d.notes.join(" "), (b) => dvEditor(b, { value: d.notes.join("\n"), rows: 2, tip: "Shown to you while you record",
    save: (v) => dvSave((t) => Director.setList(t, di, "note", dvList(v))) }), "note");
  dvRow(rows, "sources", "Sources", d.sources, (b) => dvEditor(b, { value: d.sources, input: true, save: (v) => dvSave((t) => Director.setField(t, di, "sources", v)) }));
}

/* ---------- pages of its own (Source/pages, turned into Verger blocks when it's packed), written in pageEditor ---------- */
async function dvPageEditor(box, d, di, k) {
  const p = k >= 0 ? d.pages[k] : null;
  let name = "", blocks = [{ t: "p", text: "" }];
  if (p) {
    name = VergerPages.titleOf(p.file);
    try { const raw = /\.(jpe?g|png|webp|gif)$/i.test(p.file) ? "" : await dvText(`Source/pages/${p.file}`); const g = VergerPages.fromFile("pages/" + p.file, raw); name = g.title || name; blocks = g.blocks; }
    catch (e) { /* a missing file: start it again */ }
  }
  const afterBox = dvEl("label", "dv-check"), cb = dvEl("input"); cb.type = "checkbox"; cb.checked = !!(p && p.after);
  afterBox.append(cb, document.createTextNode(d.parts ? " Open it by itself when the recording ends" : " Open it by itself when Done is tapped"));
  const after = [];
  if (p) { const rm = dvEl("a", "rm", "Take it off this " + T.step); rm.onclick = async () => { const why = await dvSave((t) => Director.setList(t, di, "page", d.pages.filter((_, j) => j !== k).map((x) => x.file + (x.after ? " | after" : "")))); if (!why) { dv.edit = null; dvRender(); } }; after.push(rm); }
  pageEditor(box, { name, blocks, nameLabel: "Its name, as the row on the phone shows it", extra: [afterBox], after,
    cancel: () => { dv.edit = null; dvRender(); },
    save: async ({ name: title, blocks: bl }) => {
      // a page kept as Markdown; one that was a picture or plain text becomes a Markdown page of its own
      const file = p && /\.(md|markdown)$/i.test(p.file) ? p.file : `${plainName(title) || "Page"}.md`;
      if ((!p || file !== p.file) && (d.pages || []).some((x) => x.file === file)) return "This " + T.step + " already has a page with that name.";
      const list = (d.pages || []).map((x) => ({ file: x.file, after: x.after }));
      if (p) list[k] = { file, after: cb.checked }; else list.push({ file, after: cb.checked });
      if (cb.checked) list.forEach((x) => { if (x.file !== file) x.after = false; });
      const why = await dvSave((t) => Director.setList(t, di, "page", list.map((x) => x.file + (x.after ? " | after" : ""))), { [`Source/pages/${file}`]: `# ${title}\n\n${peMarkdown(bl)}\n` });
      if (!why) { dv.edit = null; dvRender(); }
      return why;
    } });
}

/* ---------- library pages (the library file, Source/library.json), written in pageEditor ---------- */
// The library file is named in cartridge.json itself (the cartridge settings Sacristan reads leave it out).
async function dvLibPages() { const cj = JSON.parse(await dvText("cartridge.json")); if (!cj.library) return []; return JSON.parse((await dvText(cj.library)).replace(/^\uFEFF/, "")); }
// Saves every library page at once; a cartridge with none yet gets Source/library.json, named in cartridge.json.
async function dvLibSave(pages) {
  const cj = JSON.parse(await dvText("cartridge.json")), path = cj.library || "Source/library.json", extra = { [path]: JSON.stringify(pages, null, 1) + "\n" };
  if (!cj.library) { cj.library = path; extra["cartridge.json"] = JSON.stringify(cj, null, 2) + "\n"; }
  return dvSave((t) => ({ text: t, follow: DAYS.map((_, i) => i) }), extra);
}
const dvLibLinks = (pg) => DAYS.filter((d) => (d.guide || "").split("|").map((x) => x.trim().toLowerCase()).some((x) => x && pg && (x === pg.id.toLowerCase() || x === pg.title.toLowerCase())));
function dvLibEditor(box, pg) {
  const L = W.library || "Library", others = (DISC.library || []).filter((x) => !pg || x.id !== pg.id);
  const cueBox = dvEl("label", "dv-check"), cue = dvEl("input"); cue.type = "checkbox"; cue.checked = !!(pg && pg.cue);
  cueBox.append(cue, document.createTextNode(" Offer First letters: each set-apart passage shown by the first letter of each word, to learn it by heart"));
  const shortL = dvEl("label", "edlabel"), short = dvEl("input", "dv-input"); short.value = (pg && pg.short) || ""; short.placeholder = "Optional";
  shortL.append(document.createTextNode("A short name, for where the full one won't fit"), short);
  const after = [], linked = dvLibLinks(pg);
  if (pg) {
    const rm = dvEl("a", "rm", `Take this page out of ${L}`);
    rm.onclick = async () => {
      if (linked.length) { toast(`${linked.map((d) => d.title).join(", ")} ${linked.length === 1 ? "links" : "link"} to this page. Take the link off ${linked.length === 1 ? "that " + T.step : "those " + T.steps} first.`); return; }
      if ((DISC.library || []).some((x) => x.id !== pg.id && (x.blocks || []).some((b) => b.t === "link" && b.to === "library:" + pg.id))) { toast(`Another ${L.toLowerCase()} page links to this one. Take that link out first.`); return; }
      const why = await dvLibSave((await dvLibPages()).filter((x) => x.id !== pg.id));
      if (why) toast(why); else dvGo({});
    };
    after.push(rm);
  }
  pageEditor(box, { name: pg ? pg.title : "", blocks: pg ? pg.blocks : [{ t: "p", text: "" }], full: true, nameLabel: "Its name, as the " + L + " tab shows it",
    links: others.map((x) => ["library:" + x.id, x.title]), extra: [shortL, cueBox], after,
    cancel: () => { dv.edit = null; if (!pg) dvGo({}); else dvRender(); },
    save: async ({ name, blocks }) => {
      const pages = await dvLibPages(), shortV = short.value.replace(/\s+/g, " ").trim();
      let at = pg ? pages.findIndex((x) => x.id === pg.id) : -1, id = pg ? pg.id : "";
      if (!pg) { const base = name.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40) || "page"; id = base; let n = 2; while (pages.some((x) => x.id === id)) id = `${base}-${n++}`; }
      if (pages.some((x, j) => j !== at && x.title.toLowerCase() === name.toLowerCase())) return `${L} already has a page called ${name}.`;
      const page = Object.assign({}, at >= 0 ? pages[at] : {}, { id, title: name, blocks });
      if (shortV) page.short = shortV; else delete page.short;
      if (cue.checked) page.cue = true; else delete page.cue;
      if (at >= 0) pages[at] = page; else pages.push(page);
      const why = await dvLibSave(pages);
      if (!why) dvGo({ lib: id });
      return why;
    } });
}
/* ---------- move, add, remove ---------- */
function dvMenu(d, di) {
  const more = dvEl("div", "more"), a = dvEl("a", "", "Move or remove ▾"); more.append(a);
  a.onclick = () => { dv.menu = !dv.menu; dv.ask = null; dvRender(); };
  if (!dv.menu) return more;
  const m = dvEl("div", "menu");
  const it = (t, s, cls, go) => { const x = dvEl("div", cls || "", t); if (s) x.append(dvEl("small", "", s)); x.onclick = () => { dv.menu = false; go(); }; m.append(x); };
  const num = (k) => { const x = DAYS[k]; return x ? x.title : ""; };
  if (di > 0) it("Move earlier", d.n > 0 && DAYS[di - 1].n > 0 ? `Becomes ${W.step} ${d.n - 1}` : "", "", () => dvAsk({ kind: "move", from: di, to: di - 1 }));
  if (di < DAYS.length - 1) it("Move later", d.n > 0 ? `Becomes ${W.step} ${d.n + 1}` : `Swaps with ${num(di + 1)}`, "", () => dvAsk({ kind: "move", from: di, to: di + 1 }));
  m.append(dvEl("div", "sep"));
  it(`Add a ${T.step} after this one`, "", "", () => dvAsk({ kind: "add", at: di + 1, group: { n: d.stage, name: d.stageName } }));
  it(`Add a ${T.step} before this one`, "", "", () => dvAsk({ kind: "add", at: di, group: { n: d.stage, name: d.stageName } }));
  m.append(dvEl("div", "sep"));
  if (DAYS.length > 1) it(`Remove this ${T.step}`, d.parts ? "Its recordings are set aside, not deleted" : "", "del", () => dvAsk({ kind: "remove", di }));
  more.append(m);
  return more;
}
// What a move or removal does to numbering and to recordings, said before it's done.
function dvShift(fromIdx) {
  const later = DAYS.slice(fromIdx).filter((x) => x.n > 0), done = later.filter((x) => state.manifests[x.id] && state.manifests[x.id].finished);
  if (!later.length) return "";
  const span = later.length === 1 ? later[0].title : `${later[0].title} to ${later[later.length - 1].title}`;
  return `${span} ${later.length === 1 ? "is" : "are"} renumbered.` + (done.length ? ` ${done.length === 1 ? "One finished " + T.step + " needs" : done.length + " finished " + T.steps + " need"} Finish again; nothing to record again. Each listener’s place follows the original step.` : "");
}
// Move and remove ask in a box under the step's name, beside the menu that asked. Adding opens a page of its own,
// with the new step lit in the rail where it will go.
function dvAsk(a) {
  if (a.kind === "add") return dvGo({ ask: a });
  Object.assign(dv, { ask: a, help: false, pics: false, lib: null, bringSheet: false, cartSheet: false, menu: false, edit: null });
  dvRender().then(() => { const b = document.querySelector("#dvSheet .askbox"); if (b && b.scrollIntoView) b.scrollIntoView({ block: "center", behavior: "smooth" }); });
}
// The page for a new step: where it goes, a name for a new group, and whether it's recorded or read.
function dvAddSheet() {
  const sh = $("dvSheet"), a = dv.ask, g = a.group, fresh = a.fresh; sh.innerHTML = "";
  const prev = DAYS[a.at - 1], n = prev ? prev.n + 1 : 1;
  sh.append(dvEl("div", "eyebrow", fresh ? `${W.group} ${g.n}, after ${W.group} ${g.n - 1}` : `${W.group} ${g.n}: ${g.name}`));
  const hr = dvEl("div", "headrow"); hr.append(dvEl("h1", "", fresh ? `A new ${T.group}` : `A new ${T.step}`)); sh.append(hr);
  sh.append(dvEl("p", "meta", `It goes after ${prev ? `${prev.title}, ${prev.theme}` : "the start"}, as ${W.step} ${n}.` + (a.at < DAYS.length ? " " + dvShift(a.at) : "")));
  const err = dvEl("div", "ederr hidden"), say = (t) => { err.textContent = t; err.classList.remove("hidden"); };
  let name = null;
  if (fresh) {
    const s = dvSection(sh, "Its name", true), b = dvEl("div", "piece");
    name = dvEl("input", "dv-input"); name.placeholder = `Like ${DATA.stages[0] ? DATA.stages[0].name : "Beginning"}`; name.value = g.name || "";
    name.oninput = () => { g.name = name.value; err.classList.add("hidden"); const h = document.querySelector("#dvRail .dv-newg"); if (h) h.textContent = `${W.group} ${g.n} · ${name.value.trim() || `A new ${T.group}`}`; };
    b.append(name); s.append(b); setTimeout(() => name.focus(), 0);
  }
  const s2 = dvSection(sh, fresh ? `Its first ${T.step}` : `What kind of ${T.step}`, true), rows = dvEl("div", "dv-kinds");
  const kind = (title, says, primary, read) => {
    const c = dvEl("button", "dv-kind" + (primary ? " primary" : "")); c.append(dvEl("span", "k", title), dvEl("span", "s", says));
    c.onclick = async () => {
      const gname = fresh ? (name.value || "").trim() : g.name;
      if (!gname) { say(`Give the ${T.group} a name first.`); name.focus(); return; }
      c.disabled = true;
      const why = await dvApply((t, cart) => Director.insertDay(t, cart, a.at, Director.newDayLines(cart, { group: `${W.group} ${g.n}: ${gname}`, read, minutes: read ? 0 : 2 })));
      if (why) { say(why); c.disabled = false; return; }
      dv.di = a.at; dvGo({ edit: read ? "text" : "script" });
    };
    rows.append(c);
  };
  kind(`A ${T.step} to record`, "Parts you read aloud, with bells and silences between them.", true, false);
  kind(`A ${T.step} to read`, "Words on the screen. The listener reads them and taps Done. Nothing to record.", false, true);
  s2.append(rows, err);
  const no = dvEl("button", "btn", "Cancel"); no.onclick = () => dvGo({}); const row = dvEl("div", "edrow"); row.append(no); sh.append(row);
}
/* ---------- a page of the library ---------- */
// Read here as the phone shows it, with the steps that link to it. Its words live in the library file; to change
// them, bring in an edited copy (Bring in a script).
function dvLibBlock(box, b) {
  // the page's own marks, as Verger reads them: **bold**, *italic*, a line break inside a block
  const md = (t) => { const e = dvEl("span"); String(t).split("\n").forEach((ln, i) => { if (i) e.append(dvEl("br")); ln.split(/(\*\*[^*]+\*\*|\*[^*]+\*)/).forEach((x) => e.append(/^\*\*.+\*\*$/.test(x) ? dvEl("strong", "", x.slice(2, -2)) : /^\*.+\*$/.test(x) ? dvEl("em", "", x.slice(1, -1)) : document.createTextNode(x))); }); return e; };
  const p = (cls, t) => { const e = dvEl("p", cls); e.append(md(t)); box.append(e); };
  const list = (tag, items) => { const l = dvEl(tag); for (const x of items) { const li = dvEl("li"); li.append(md(x)); l.append(li); } box.append(l); };
  if (b.t === "h") box.append(dvEl("h3", "", b.text));
  else if (b.t === "prayer") p("prayer", b.text);
  else if (b.t === "lead") p("lead", b.text);
  else if (b.t === "note" || b.t === "source") p(b.t === "note" ? "lib-note" : "lib-source", b.text);
  else if (b.t === "ul" || b.t === "ol") list(b.t, b.items || []);
  else if (b.t === "facts") { const dl = dvEl("dl"); for (const [k, v] of b.items || []) { dl.append(dvEl("dt", "", k)); const dd = dvEl("dd"); dd.append(md(v)); dl.append(dd); } box.append(dl); }
  else if (b.t === "link") { const to = String(b.to || "").replace(/^library:/, ""), pg = DISC.library.find((x) => x.id === to); const e = dvEl("p", "lib-link"); const a = dvEl("a", "mlink", `→ ${b.text}`); if (pg) a.onclick = () => dvGo({ lib: pg.id }); e.append(a); box.append(e); }
  else if (b.t === "weekday") for (const set of b.sets || []) { box.append(dvEl("h3", "", `${set.title} · ${set.when || ""}`)); list("ol", set.items || []); }
  else if (b.text) p("", b.text);
  else if (b.items) list("ul", b.items.map((x) => (Array.isArray(x) ? x.join(": ") : String(x))));
}
function dvLibSheet() {
  const L = W.library || "Library", sh = $("dvSheet"), fresh = dv.lib === "+", pg = fresh ? null : (DISC.library || []).find((x) => x.id === dv.lib); sh.innerHTML = "";
  if (!pg && !fresh) { dv.lib = null; return dvSheet(); }
  sh.append(dvEl("div", "eyebrow", L));
  const hr = dvEl("div", "headrow"); hr.append(dvEl("h1", "", pg ? pg.title : `A new page for ${L}`)); sh.append(hr);
  const links = dvLibLinks(pg);
  const meta = dvEl("p", "meta"); meta.append(`A page on the ${L} tab, open any time, never locked. `);
  if (links.length) { meta.append("Linked from "); links.forEach((d, i) => { const a = dvEl("a", "mlink", d.n === 0 ? d.theme : d.title); a.onclick = () => { dv.di = DAYS.indexOf(d); dvGo({}); }; meta.append(i ? ", " : "", a); }); meta.append("."); }
  else if (pg) meta.append(`No ${T.step} links to it yet. A ${T.step} links to it from its own page, under What they get with it.`);
  sh.append(meta);
  if (fresh || dv.edit === "lib") { const b = dvEl("div", "piece"); sh.append(b); dvLibEditor(b, pg); return; }
  const s = dvSection(sh, "What the listener reads", true), box = dvEl("div", "piece read lib"); for (const b of pg.blocks || []) dvLibBlock(box, b); s.append(box);
  const ed = dvEl("button", "btn primary", "Edit this page"); ed.onclick = () => { dv.edit = "lib"; dvRender(); };
  const er = dvEl("div", "edrow"); er.append(ed); s.append(er);
}
function dvAskBox() {
  const a = dv.ask, box = dvEl("div", "askbox"), d = dvDay(), row = dvEl("div", "edrow"), err = dvEl("div", "ederr hidden");
  const go = async (make, after) => {
    const why = await dvApply(make);
    if (why) { err.textContent = why; err.classList.remove("hidden"); return; }
    dv.ask = null; if (after) after(); dvRender(false);
  };
  const no = dvEl("button", "btn", "Cancel"); no.onclick = () => { dv.ask = null; dvRender(); };
  if (a.kind === "move") {
    const lo = Math.min(a.from, a.to), target = DAYS[a.to];
    const cross = target.stage !== d.stage;
    box.append(dvEl("p", "", `Move ${d.theme} ${a.to < a.from ? "earlier" : "later"}${cross ? `, into ${W.group} ${target.stage}: ${target.stageName}` : ""}? ` + dvShift(lo)));
    const y = dvEl("button", "btn primary", "Move it");
    y.onclick = () => go((t, cart) => {
      let r = Director.moveDay(t, cart, a.from, a.to);
      if (cross) { const g = Director.heading(Director.scan(r.text).lines[Director.scan(r.text).days[a.to].head]).group, tg = Director.heading(Director.scan(t).lines[Director.scan(t).days[a.to].head]).group; if (g !== tg) { const r2 = Director.setHeading(r.text, a.to, { group: tg }); r = { text: r2.text, follow: r.follow }; } }
      return r;
    }, () => { dv.di = a.to; });
    row.append(y, no);
  } else if (a.kind === "remove") {
    box.append(dvEl("p", "", `Remove ${d.title}, ${d.theme}?` + (d.parts && state.manifests[d.id] ? " Its recordings go to takes › Set aside, nothing is deleted." : "") + " " + dvShift(a.di + 1)));
    const y = dvEl("button", "btn dv-redb", "Remove it");
    y.onclick = () => go((t, cart) => Director.removeDay(t, cart, a.di), () => { dv.di = Math.max(0, a.di - 1); });
    row.append(y, no);
  } else if (a.kind === "add") {
    const g = a.group, groupField = g.n === undefined ? g.name : `${W.group} ${g.n}: ${g.name}`;
    box.append(dvEl("p", "", `A new ${T.step} in ${W.group} ${g.n}: ${g.name}. ` + (a.at < DAYS.length ? dvShift(a.at) : "")));
    const rec = dvEl("button", "btn primary", `A ${T.step} to record`), read = dvEl("button", "btn", `A ${T.step} to read`);
    const add = (isRead) => go((t, cart) => Director.insertDay(t, cart, a.at, Director.newDayLines(cart, { group: groupField, read: isRead, minutes: isRead ? 0 : 2 })), () => { dv.di = a.at; dv.edit = isRead ? "text" : "script"; });
    rec.onclick = () => add(false); read.onclick = () => add(true);
    row.append(rec, read, no);
  }
  box.append(row, err);
  return box;
}

/* ---------- the cartridge itself ---------- */
// This cartridge: the phone beside every step, by part (outline.js). A step's name is fixed in place here, saved the
// same way as on its own page; ▶ plays a finished step, as its own page's Hear it finished does.
// The phone on the cartridge page, as Verger itself (outline.js olVerger): the cartridge as packing would make it, with
// each finished day's MP3 and the pictures read from the folder only when Verger asks for them.
async function dvVerger() {
  const man = JSON.parse(JSON.stringify(DISC)), files = new Map();
  for (const st of man.steps) {
    const d = DAYS.find((x) => x.id === st.id); if (!d) continue;
    const f = await olFileAt(`Finished/${d.folder.split("/")[0]}/${d.name}.mp3`);
    if (f && state.manifests[d.id]?.finishedAt) files.set(`audio/${CART.stepIds?.[st.id] || st.id}.mp3`, f);
  }
  pagePreview(man, files); await picPreview(man, files); applyStepIds(man);
  return { manifest: man, files };
}
function dvBuiltSheet() {
  const sh = $("dvSheet"), lib = DISC.library || [], rec = DAYS.filter((d) => d.parts).length, after = CART.afterPanel || "Afterwards";
  const daily = CART.pace === "daily", libName = W.library === "Library" ? "the library" : `${W.library} (the library)`;
  const nx = dvNextRec();
  const CHIP = { fin: ["Finished", "ok"], rec: ["Not finished", "warn"], again: ["Finish again", "warn"], half: ["Partly recorded", "warn"], "": ["Not recorded", ""], redo: ["Record again", "bad"], read: ["To read", ""] };
  const groups = DATA.stages.map((g) => ({
    title: `${W.group} ${g.n} · ${g.name}`,
    count: `${DAYS.filter((x) => x.stage === g.n).length} ${T.steps}`,
    open: nx ? nx.stage === g.n : g === DATA.stages[0],
    items: DAYS.filter((x) => x.stage === g.n).map((d) => {
      const di = DAYS.indexOf(d), m = state.manifests[d.id], [ct, cc] = reviewed(d) ? ["Approved", "ok"] : m?.review?.issue ? ["Flagged", "bad"] : CHIP[dvDot(d)] || CHIP[""];
      return { title: d.theme, sub: `${d.n === 0 ? "Intro" : d.title}${d.parts ? ` · ${d.parts} ${d.parts === 1 ? "part" : "parts"}` : ""}${d.aim ? ` · ${d.aim}` : ""}`,
        setTitle: (v) => v.trim() ? dvSave((t) => Director.setHeading(t, di, { theme: v })).then((why) => { if (!why) dvRender(); return why; }) : "Give it a name.",
        chip: { text: ct, cls: cc }, play: m && m.finishedAt ? async () => { await hearFinished(d); return null; } : null,
        open: () => { dv.di = di; dv.bring = null; dvGo({}); } };
    }),
  }));
  const libG = [{ title: "", items: lib.map((pg) => ({ title: pg.title, sub: pg.cue ? "With First letters, to learn it by heart" : "", open: () => dvGo({ lib: pg.id }) })) }];
  const first = DAYS[0], tabs = ["Today", W.steps].concat(lib.length ? [W.library] : []).concat(["Cartridges"]);
  const draw = (tab) => tab === "Today" ? olPhToday(DATA.title, first.n === 0 ? "" : first.title, first.theme, first.aim || "")
    : tab === W.steps ? olPhList(DATA.title, W.steps, DATA.stages.map((g, k) => ({ t: `${W.group} ${g.n} · ${g.name}`,
      rows: DAYS.filter((x) => x.stage === g.n).map((d, j) => [d.n === 0 ? d.theme : `${d.title} · ${d.theme}`, k === 0 && j === 0 ? "Today" : daily ? "Opens later" : "", k === 0 && j === 0 ? "on" : ""]) })))
    : tab === W.library ? olPhList(DATA.title, W.library, [{ t: "", rows: lib.map((x) => [x.title, ""]) }])
    : olPhCarts(DATA.title);
  const last = DATA.stages[DATA.stages.length - 1];
  olPage(sh, {
    kind: "Written, then read aloud",
    title: DATA.title, about: OL_KINDS.scripts.page,
    shelf: { value: CART.shelf || "", save: (v) => dvCartJSON((c) => { if (v) c.shelf = v; else delete c.shelf; }), done: () => dvRender() },
    line: `${fmtN(DAYS.length)} ${DAYS.length === 1 ? T.step : T.steps} in ${DATA.stages.length} ${DATA.stages.length === 1 ? T.group : T.groups}. ` +
      (daily ? "Heard in order: one opens each day, and the next stays locked until tomorrow." : "Heard in order, all open.") + courseSummary(),
    phone: { tabs, on: "Today", draw }, verger: dvVerger,
    places: [
      { key: "path", name: "The path", how: daily ? "In order, one a day" : "In order", groups, empty: "Nothing plays in order.",
        adds: last ? [{ text: `+ Add a ${T.step}`, go: () => dvAsk({ kind: "add", at: DAYS.indexOf(DAYS.filter((x) => x.stage === last.n).pop()) + 1, group: last }) }] : [],
        open: () => { dv.di = 0; dvGo({}); } },
      { key: "library", name: W.library === "Library" ? "The library" : W.library, how: "Pages", groups: lib.length ? libG : null, empty: "No pages to come back to.",
        start: { text: "+ Add a page", go: () => dvGo({ lib: "+" }) }, adds: [{ text: "+ Add a page", go: () => dvGo({ lib: "+" }) }], open: () => dvGo({ lib: lib[0].id }) },
    ],
    help: () => dvGo({ help: true }),
    ref: {
      made: [
        [`Each ${T.step} gives the listener`, `Its name and what it's for, then the recording. After it: ${after.toLowerCase()} questions${daily ? ", a line to carry into the day" : ""}, and any pages of its own.`],
        ["How it's made", rec ? `Words you read aloud, in short parts. Press Record, read a part with Space, keep it with →. Finish cleans the parts and joins them.` : "Words to read."],
        ["Words only", `A ${T.step} can be words to read instead, with nothing to record. It shows a square dot in the list.`],
        ["Only for you", "Reading notes and sources. Never shown to the listener."]],
      change: [
        ["Record", `Record at the top of the page, or on any ${T.step}'s own page.`],
        ["Change the words", `Open the ${T.step} in the list, then Edit beside the part.`],
        [`Add a ${T.step}`, `+ Add a ${T.step} under its ${T.group} in the list, or + New ${T.group} below them.`],
        [`Move or remove a ${T.step}`, `Open it, then Move or remove at its top right.`]]
        .concat(lib.length ? [[`Change a page of ${libName}`, `Open it in the list, under ${W.library}.`]] : [])
        .concat([["Rename it, or change its pace", "Name and pace, at the top of the list."],
        ["Use a script made elsewhere", "Bring in from outside. You see every change before it's saved."],
        ["Send it to the phones", "Finish, then Update the cartridge: each shows on the top bar when it's due. Then AirDrop the .verger.zip."]]) },
  });
}
// A change to cartridge.json alone, saved like any edit (the earlier version kept in Source › Older versions).
async function dvCartJSON(change) {
  const raw = JSON.parse(await dvText("cartridge.json")); change(raw);
  return dvSave((t) => ({ text: t, follow: DAYS.map((_, i) => i) }), { "cartridge.json": JSON.stringify(raw, null, 2) + "\n" });
}
function dvCartSheet() {
  const sh = $("dvSheet"); sh.innerHTML = "";
  sh.append(dvEl("div", "eyebrow", "Name and pace"));
  const hr = dvEl("div", "headrow"); hr.append(dvEl("h1", "", DATA.title)); sh.append(hr);
  const total = DAYS.length, rec = DAYS.filter((d) => d.parts).length;
  sh.append(dvEl("p", "meta", `${total} ${total === 1 ? T.step : T.steps}${rec < total ? ` (${total - rec} to read)` : ""} in ${DATA.stages.length} ${DATA.stages.length === 1 ? T.group : T.groups} · ${CART.pace === "daily" ? `one a ${T.step === "day" ? "day" : "day, each opening the morning after the one before"}` : "any pace, all open"}`));
  const cj = dvCartJSON;
  const s1 = dvSection(sh, "Name and pace", true, "Shown on every phone"), rows = dvRows(s1);
  dvRow(rows, "title", "Name", DATA.title, (b) => dvEditor(b, { value: DATA.title, input: true, note: "Phones keep their place: the cartridge's id stays the same. The next update writes it under the new name.", save: (v) => (v.trim() ? cj((c) => (c.title = v.trim())) : "Give it a name.") }));
  dvRow(rows, "pace", "Pace", CART.pace === "daily" ? `One a ${T.step === "day" ? "day" : "day"}: each opens the morning after the one before` : "Any pace: every one is open", (b) => {
    const sel = dvEl("select"); for (const [v, t] of [["daily", "One a day"], ["free", "Any pace"]]) { const o = dvEl("option", "", t); o.value = v; o.selected = CART.pace === v; sel.append(o); }
    const row = dvEl("div", "edrow"), ok = dvEl("button", "btn primary", "Save"), no = dvEl("button", "btn", "Cancel"), err = dvEl("div", "ederr hidden");
    ok.onclick = async () => { const why = await cj((c) => (c.pace = sel.value)); if (why) { err.textContent = why; err.classList.remove("hidden"); } else { dv.edit = null; dvRender(); } };
    no.onclick = () => { dv.edit = null; dvRender(); };
    row.append(ok, no); b.append(sel, err, row);
  });
  // Verger's default for a cartridge without a shelf: a daily one is heard straight through, a free one can be dragged.
  const seekNow = ["anywhere", "shelf", "nowhere"].includes(CART.seek) ? CART.seek : CART.pace === "daily" ? "nowhere" : "anywhere";
  const SEEK = [["nowhere", "Heard straight through", "the first listen can't be dragged or skipped ahead (going back 15 seconds still works); once a step is finished, it can be moved around freely"], ["anywhere", "Free to move", "drag around the circle to go back and forward"]];
  const seekSays = (v) => { const o = SEEK.find((x) => x[0] === (v === "shelf" ? "nowhere" : v)); return `${o[1]}: ${o[2]}`; };
  dvRow(rows, "seek", "Moving through", seekSays(seekNow), (b) => {
    const sel = dvEl("select"); for (const [v, t] of SEEK) { const o = dvEl("option", "", t); o.value = v; o.selected = (seekNow === "shelf" ? "nowhere" : seekNow) === v; sel.append(o); }
    const tip = dvEl("span", "tip", seekSays(sel.value)); tip.style.cssText = "display:block;margin:8px 0 0;margin-left:0"; sel.onchange = () => (tip.textContent = seekSays(sel.value));
    const row = dvEl("div", "edrow"), ok = dvEl("button", "btn primary", "Save"), no = dvEl("button", "btn", "Cancel"), err = dvEl("div", "ederr hidden");
    ok.onclick = async () => { const why = await cj((c) => (c.seek = sel.value)); if (why) { err.textContent = why; err.classList.remove("hidden"); } else { dv.edit = null; dvRender(); } };
    no.onclick = () => { dv.edit = null; dvRender(); };
    row.append(ok, no); b.append(sel, tip, err, row);
  });
  dvRow(rows, "shelf", "Shelf", CART.shelf || "", (b) => olShelfEditor(b, CART.shelf || "",
    (v) => cj((c) => { if (v) c.shelf = v; else delete c.shelf; }), () => { dv.edit = null; dvRender(); }));
  dvRow(rows, "narrator", "Read by", CART.narrator, (b) => dvEditor(b, { value: CART.narrator || "", input: true, tip: "Written into each MP3", save: (v) => cj((c) => (c.narrator = v.trim())) }));
  const end = CART.end || {};
  dvRow(rows, "endT", "When it's all done", end.title ? `${end.title} ${end.text || ""}` : "", (b) => dvEditor(b, { value: [end.title || "", end.text || ""].join("\n").trim(), rows: 2, tip: "First line big, the rest under it",
    save: (v) => { const [t1, ...rest] = dvList(v); return cj((c) => { if (t1) c.end = { title: t1, text: rest.join(" ") }; else delete c.end; }); } }));
  const s2 = dvSection(sh, W.groups, true, `Each ${T.group}'s name`), gr = dvRows(s2);
  for (const g of DATA.stages) {
    dvRow(gr, "g" + g.n, `${W.group} ${g.n}`, g.name, (b) => dvEditor(b, { value: g.name, input: true,
      note: DAYS.some((d) => d.stage === g.n && state.manifests[d.id] && state.manifests[d.id].finished) ? `Its finished ${T.steps} need Finish again, for the new name in their MP3s. Nothing to record again.` : "",
      save: (v) => (v.trim() ? dvSave((t) => { let r = { text: t, follow: DAYS.map((_, i) => i) }; DAYS.forEach((d, i) => { if (d.stage === g.n && d.n !== 0) r = { text: Director.setHeading(r.text, i, { group: `${W.group} ${g.n}: ${v.trim()}` }).text, follow: r.follow }; }); return r; }) : "Give it a name.") }));
  }
  const s3 = dvSection(sh, "Words it uses", false, "What the phone and every heading call a step and a group"), wr = dvRows(s3);
  const libOn = !!(W.library && DISC.library);
  dvRow(wr, "words", "Words", `A ${T.step}, ${T.steps} · a ${T.group}, ${T.groups}` + (libOn ? ` · ${W.library}` : ""), (b) => dvWordsEditor(b, libOn));
  olTopic(s2, "groups", "Rename the groups that organize your " + T.steps + ".");
  olTopic(s3, "terms", `What it calls a ${T.step} and a ${T.group}. You can change them.`);
}

// The words, changed: every heading takes them (DAY 5 to WEEK 5) and cartridge.json keeps the letters its ids were made
// with (Director.withWords), so recordings stay put and phones keep their place. Nothing to record again.
function dvWordsEditor(b, libOn) {
  const F = [["step", `One ${T.step}`, "Day"], ["steps", "Several", "Days"], ["group", `One ${T.group}`, "Week"], ["groups", "Several", "Weeks"]]
    .concat(libOn ? [["library", "The library's tab", "Library"]] : []);
  const grid = dvEl("div", "dv-words"), ins = {};
  for (const [k, label, ph] of F) {
    const l = dvEl("label", "", label), i = dvEl("input", "dv-input"); i.value = W[k] || ""; i.placeholder = ph; i.maxLength = 30;
    l.append(i); grid.append(l); ins[k] = i;
  }
  const fin = DAYS.some((d) => state.manifests[d.id] && state.manifests[d.id].finished);
  const says = dvEl("div", "ednote"), err = dvEl("div", "ederr hidden");
  const paint = () => {
    const st = ins.step.value.trim() || W.step, gp = ins.group.value.trim() || W.group, n = (DAYS.find((d) => d.n > 0) || { n: 1 }).n;
    says.textContent = `The phone and the headings change: ${W.step} ${n} reads ${st} ${n}, ${W.group} 1 reads ${gp} 1. One ${T.step} and one ${T.group} are one word each. ` +
      "Recordings stay where they are and phones keep their place." + (fin ? ` Finished ${T.steps} need Finish again, for the new words in their MP3s. Nothing to record again.` : "");
  };
  const auto = (one, many) => ins[one].addEventListener("input", () => { if (!ins[many].dataset.typed) ins[many].value = ins[one].value.trim() ? ins[one].value.trim() + "s" : ""; paint(); });
  auto("step", "steps"); auto("group", "groups");
  for (const k of ["steps", "groups"]) ins[k].addEventListener("input", () => (ins[k].dataset.typed = "1"));
  const row = dvEl("div", "edrow"), ok = dvEl("button", "btn primary", "Save"), no = dvEl("button", "btn", "Cancel");
  const fail = (why) => { err.textContent = why; err.classList.remove("hidden"); ok.disabled = false; ok.textContent = "Save"; };
  ok.onclick = async () => {
    const c = Director.wordsCheck(Object.fromEntries(Object.entries(ins).map(([k, i]) => [k, i.value])));
    if (c.why) return fail(c.why);
    ok.disabled = true; ok.textContent = "Saving…";
    const raw = JSON.parse(await dvText("cartridge.json"));
    const why = await dvSave((t, cart) => Director.renameWords(t, cart, c.words), { "cartridge.json": JSON.stringify(Director.withWords(raw, c.words), null, 2) + "\n" });
    if (why) return fail(why);
    dv.edit = null; dvRender();
  };
  no.onclick = () => { dv.edit = null; dvRender(); };
  for (const i of Object.values(ins)) i.addEventListener("keydown", (e) => { if (e.key === "Enter") ok.onclick(); if (e.key === "Escape") no.onclick(); });
  row.append(ok, no); paint();
  b.append(grid, says, err, row);
  setTimeout(() => ins.step.focus(), 0);
}

/* ---------- bringing in a script edited elsewhere ---------- */
// A scripts.txt edited outside Sacristan (and the library file, if chosen with it), brought in whole: read and checked
// like a fresh open, shown step by step before anything is saved, then saved like any other change, so recorded takes
// stay with their words (Director.bringIn). files: [{ name, text }].
async function dvBringFiles(files) {
  dv.bring = await dvBringRead(files);
  await dvRender();
}
async function dvBringRead(files) {
  const cart = Cartridge.settings(JSON.parse(await dvText("cartridge.json"))), over = {};
  for (const f of files) {
    if (/\.json$/i.test(f.name)) {
      if (!cart.library) return { err: "This cartridge has no library file to replace." };
      let pages; try { pages = JSON.parse(f.text); } catch (e) { pages = null; }
      if (!Array.isArray(pages)) return { err: `${f.name} isn't a library file.` };
      over[cart.library] = f.text;
    } else if (/\.txt$/i.test(f.name)) over[cart.scripts] = f.text;
    else return { err: `${f.name} isn't a scripts.txt or a library file.` };
  }
  if (!Object.keys(over).length) return { err: "Choose a scripts.txt or a library file." };
  let res; try { res = await dvLoad(over); } catch (e) { return { err: e.message }; }
  if (res.check.err.length) return { err: res.check.err.join(" ") };
  const b = Director.bringIn(DAYS, res.data.days, await dvManifests());
  let lib = null;
  if (cart.library in over) {
    let was = []; try { was = JSON.parse(await dvText(cart.library)); } catch (e) {}
    const now = JSON.parse(over[cart.library]), byId = new Map(was.map((p) => [p.id, p]));
    lib = { added: now.filter((p) => !byId.has(p.id)).map((p) => p.title),
      changed: now.filter((p) => byId.has(p.id) && JSON.stringify(byId.get(p.id)) !== JSON.stringify(p)).map((p) => p.title),
      gone: was.filter((p) => !now.some((q) => q.id === p.id)).map((p) => p.title) };
  }
  return { over, sp: cart.scripts, rows: b.rows, follow: b.follow, lib };
}
// "Days 11 to 30, 61": step numbers as runs.
function dvRuns(steps) {
  const named = steps.filter((d) => d.n === 0).map((d) => d.title), ns = steps.filter((d) => d.n > 0).map((d) => d.n).sort((a, b) => a - b), runs = [];
  for (const n of ns) { const r = runs[runs.length - 1]; if (r && n === r[1] + 1) r[1] = n; else runs.push([n, n]); }
  const nums = runs.map(([a, b]) => (a === b ? `${a}` : `${a} to ${b}`)).join(", ");
  return [...named, nums && `${ns.length === 1 ? W.step : W.steps} ${nums}`].filter(Boolean).join(", ");
}
// What bringing the file in would do, in plain lines.
function dvBringLines(b) {
  const out = [], rows = b.rows, part = (n) => `${n} ${n === 1 ? "part" : "parts"}`;
  for (const r of rows.filter((x) => x.kind === "changed" && x.recorded)) {
    const d = r.step;
    if (!r.sound) { out.push(`${d.title}: only the words around the recording. Nothing to record.`); continue; }
    let t = r.toRecord ? `${d.title}: ${part(r.toRecord)} to record` : `${d.title}: nothing to record, then Finish again`;
    if (r.again) t += ` (${r.again} of them ${r.again === 1 ? "has" : "have"} new words)`;
    if (r.aside) t += `. ${part(r.aside)} you recorded ${r.aside === 1 ? "is" : "are"} no longer in it and ${r.aside === 1 ? "goes" : "go"} to Set aside`;
    out.push(t + ".");
  }
  const fresh = rows.filter((x) => x.kind === "changed" && !x.recorded).map((x) => x.step);
  if (fresh.length) out.push(`New words, not recorded yet: ${dvRuns(fresh)}.`);
  const added = rows.filter((x) => x.kind === "new").map((x) => x.step);
  if (added.length) out.push(`New: ${dvRuns(added)}.`);
  for (const r of rows.filter((x) => x.kind === "gone")) out.push(`${r.step.title}, ${r.step.theme}, isn't in the new file.` + (r.recorded ? " Its recordings go to takes › Set aside, nothing is deleted." : ""));
  if (b.lib) {
    const L = W.library || "Library";
    if (b.lib.added.length) out.push(`${L}, new: ${b.lib.added.join(", ")}.`);
    if (b.lib.changed.length) out.push(`${L}, changed: ${b.lib.changed.join(", ")}.`);
    if (b.lib.gone.length) out.push(`${L}, no longer in it: ${b.lib.gone.join(", ")}.`);
  }
  return out;
}
// Its own page, near the top of the rail: the way in for a script (and the library) edited outside Sacristan.
function dvBringSheet() {
  const sh = $("dvSheet"); sh.innerHTML = "";
  const hr = dvEl("div", "headrow"); hr.append(dvEl("h1", "", "Bring in from outside")); sh.append(hr);
  sh.append(dvEl("p", "guide", "For a script edited outside Sacristan, by hand or by an LLM. You see what it changes first, and nothing is saved until Bring it in."));
  dvBringSection(sh);
}
function dvBringSection(sh) {
  const b = dv.bring;
  if (!b) {
    // one slot for each file, each taking one file: the script, and the library's pages if the cartridge has them.
    // A file chosen in the wrong slot goes where its kind belongs.
    const got = dv.bringPick || (dv.bringPick = {}), L = (W.library || "library").toLowerCase();
    const slots = [["script", "The script", "scripts.txt", ".txt", "Every step: its words, parts, bells and silences."]];
    if (DISC.library) slots.push(["lib", `The ${L} pages`, (CART.library || "library.json").split("/").pop(), ".json", `Only if you changed the ${L} pages too.`]);
    const s = dvSection(sh, slots.length > 1 ? "The files" : "The file", true), list = dvEl("div", "dv-slots");
    for (const [key, name, file, ext, says] of slots) {
      const card = dvEl("div", "dv-slot" + (got[key] ? " got" : "")), txt = dvEl("div", "t");
      txt.append(dvEl("span", "k", name), dvEl("span", "s", got[key] ? `Chosen: ${got[key].name}` : `${file} · ${says}`));
      const pick = dvEl("input"); pick.type = "file"; pick.accept = ext; pick.className = "hidden";
      pick.onchange = async () => { const f = pick.files[0]; if (!f) return; const k = /\.json$/i.test(f.name) ? "lib" : /\.txt$/i.test(f.name) ? "script" : key; got[k] = { name: f.name, text: await f.text() }; dvRender(); };
      const go = dvEl("button", "btn", got[key] ? "Change" : `Choose ${file}…`); go.onclick = () => pick.click();
      card.append(txt, go, pick);
      if (got[key]) { const x = dvEl("a", "mlink", "Remove"); x.onclick = () => { delete got[key]; dvRender(); }; card.append(x); }
      list.append(card);
    }
    s.append(list);
    const row = dvEl("div", "edrow"), see = dvEl("button", "btn primary", "See what it changes");
    see.disabled = !Object.keys(got).length;
    see.onclick = async () => { const fs = Object.values(got); dv.bringPick = null; await dvBringFiles(fs); };
    row.append(see); s.append(row, dvEl("p", "muted", "Recordings stay with their words. The files in it now are kept in Source › Older versions."));
    return;
  }
  const s = dvSection(sh, "What it changes", true);
  const box = dvEl("div", "askbox bringbox"), row = dvEl("div", "edrow"), err = dvEl("div", "ederr hidden");
  const no = dvEl("button", "btn", b.err ? "Close" : "Cancel"); no.onclick = () => { dv.bring = null; dvRender(); };
  if (b.err) { box.append(dvEl("p", "", `That file can't come in: ${b.err}`)); row.append(no); box.append(row); s.append(box); return; }
  const lines = dvBringLines(b);
  if (!lines.length) { box.append(dvEl("p", "", "That file is the same as the one already in this cartridge. Nothing to bring in.")); row.append(no); box.append(row); s.append(box); return; }
  box.append(dvEl("p", "", "Bringing this in would change:"));
  const ul = dvEl("ul"); for (const t of lines) ul.append(dvEl("li", "", t)); box.append(ul);
  box.append(dvEl("p", "muted", `If a ${T.step} you didn't change shows here, cancel: the file may be older than the one in this cartridge. The one in it now is kept in Source › Older versions either way.`));
  const y = dvEl("button", "btn primary", "Bring it in");
  y.onclick = async () => {
    y.disabled = true; y.textContent = "Bringing it in…";
    const extra = {}; for (const [p, t] of Object.entries(b.over)) if (p !== b.sp) extra[p] = t;
    const why = await dvApply((t) => ({ text: b.sp in b.over ? b.over[b.sp] : t, follow: b.follow }), extra);
    if (why) { err.textContent = why; err.classList.remove("hidden"); y.disabled = false; y.textContent = "Bring it in"; return; }
    dv.bring = null; toast("Brought in. The earlier version is kept in Source › Older versions."); dvRender();
  };
  row.append(y, no); box.append(row, err); s.append(box);
}

/* ---------- hearing a take ---------- */
async function dvHearTake(d, p, file) {
  if (!eng.ctx) { eng.ctx = new AudioContext(); eng.ctx.resume().catch(() => {}); }
  try { const buf = await packagedBuffer(d, file); scrubSet(finScrub, buf); $("finT").textContent = `${d.title} · Part ${p.p}, the take you kept`; $("fin").classList.remove("hidden"); scrubSeek(finScrub, 0, true); }
  catch (e) { toast("That take won't play."); }
}

/* ---------- a new cartridge ---------- */
async function openNewCartridge() {
  $("ncErr").classList.add("hidden"); $("ncName").value = ""; $("ncProg").value = ""; $("ncSess").value = "";
  nc.files = null; nc.from = ""; $("ncRdSum").textContent = "";
  nc.shelfSet = false;
  ncKindShown(); ncProgSum(); show("newcart"); setTimeout(() => $("ncName").focus(), 0);
}
// New cartridge's shelf box (outline.js olShelfPick), made fresh each time so it lists the shelves in use now.
// The shelf chosen, on a new written or reading cartridge (recordings and workouts take it as they're made).
function ncShelfOn(made) { const v = $("ncShelf").value; if (v) made.cart.shelf = v; else delete made.cart.shelf; made.json = JSON.stringify(made.cart, null, 2) + "\n"; olShelfUsed(v); }
// It starts on the shelf the kind most often sits on, until it's changed by hand.
const NC_SHELF = { recordings: "Family", workouts: "Training", readings: "Stories", scripts: "" };
function ncShelfMount() {
  const host = $("ncShelf"), start = NC_SHELF[$("ncKind").value] ?? "";
  host.replaceChildren(olShelfPick(start));
  if (!Object.getOwnPropertyDescriptor(host, "value")) {
    Object.defineProperty(host, "value", { get: () => (host.firstChild ? host.firstChild.value : "") });
    host.addEventListener("change", () => (nc.shelfSet = true)); host.addEventListener("input", () => (nc.shelfSet = true));
  }
}
// Workouts: the program is pasted here, and what Sacristan reads in it shows under the box as it is typed.
function ncKindShown() {
  const kind = $("ncKind").value, work = kind === "workouts", rdg = kind === "readings", rec = kind === "recordings";
  $("ncKindSays").textContent = (OL_KINDS[kind] || {}).choose || "";
  $("ncRead").classList.toggle("hidden", work || rdg || rec); $("ncWork").classList.toggle("hidden", !work); $("ncRdg").classList.toggle("hidden", !rdg); $("ncRec").classList.toggle("hidden", !rec);
  $("ncSub").textContent = rec
    ? "Name your collection. You’ll add recordings from the Inbox next."
    : work ? "Name your program, then paste the workouts below."
    : rdg ? "Choose a folder. Sacristan uses the filenames to identify books and chapters."
    : "Name your project and check the labels below before you start writing.";
  if (!nc.shelfSet) ncShelfMount();
  if (typeof ncKindCards === "function") { ncKindCards(); ncPreview(); }
}
function ncProgSum() {
  const text = $("ncProg").value.trim(), box = $("ncProgSum");
  if (!text) { box.textContent = ""; return; }
  const s = Workouts.summary(text);
  const lines = s.days.length
    ? [`Read ${s.days.length} ${s.days.length === 1 ? "day" : "days"}: ` + s.days.map((d) => `${d.day} (${d.exercises.length} ${d.exercises.length === 1 ? "exercise" : "exercises"})`).join(", ") + "."]
    : ["No exercises read yet. Each exercise needs its sets, like “Squat / 3x5”."];
  for (const w of s.warnings.slice(0, 5)) lines.push("• " + w);
  if (s.warnings.length > 5) lines.push(`• and ${s.warnings.length - 5} more`);
  box.textContent = lines.join("\n");
}
$("ncKind").onchange = ncKindShown;
// Readings: the recordings are already made. Only their names are read here; nothing is opened or changed.
const nc = { files: null, from: "" };
async function ncReadFolder(h) {
  const files = []; let away = 0;
  async function walk(d, p) {
    for await (const [name, e] of d.entries()) {
      if (/^\..+\.icloud$/.test(name)) { away++; continue; }
      if (name.startsWith(".")) continue;
      if (e.kind === "directory") await walk(e, `${p}${name}/`);
      else if (RD_AUDIO.test(name)) { const f = await e.getFile(); files.push({ path: "Chapters/" + p + name, rel: p + name, name, size: f.size, mtime: f.lastModified, handle: e }); }
    }
  }
  await walk(h, "");
  return { files, away };
}
function ncRdSummary() {
  const box = $("ncRdSum");
  if (!nc.files) { box.textContent = ""; return; }
  const { books, unplaced } = Readings.booksFromFiles(nc.files);
  const chapters = books.reduce((a, b) => a + b.have.size, 0), per = +$("ncPerDay").value || 1;
  const days = books.length ? Readings.starterPlan(books, per).length : 0;
  const lines = [books.length
    ? `From “${nc.from}”: ${fmtN(books.length)} ${books.length === 1 ? "book" : "books"}, ${fmtN(chapters)} ${chapters === 1 ? "chapter" : "chapters"}, ${fmtN(days)} ${days === 1 ? "day" : "days"} at ${per} a day. First ${books.slice(0, 3).map((b) => b.name).join(", ")}${books.length > 3 ? ", …" : "."}`
    : `Nothing in “${nc.from}” is named like a chapter yet: “Emma 1”, “Emma 2”, or a book of one file like “Afterword”.`];
  if (unplaced.length) {
    lines.push(`${fmtN(unplaced.length)} ${unplaced.length === 1 ? "file isn't" : "files aren't"} named like a chapter, so ${unplaced.length === 1 ? "it stays" : "they stay"} out: ` + unplaced.slice(0, 6).map((p) => p.replace(/^Chapters\//, "")).join(", ") + (unplaced.length > 6 ? `, and ${fmtN(unplaced.length - 6)} more.` : "."));
    lines.push("To bring one in, rename it like the others and choose the folder again.");
  }
  box.textContent = lines.join("\n");
}
$("ncPerDay").onchange = ncRdSummary;
$("ncPick").onclick = async () => {
  let h; try { h = await window.showDirectoryPicker({ id: "sacristan-recordings", mode: "read" }); } catch (e) { return; }
  $("ncRdSum").textContent = "Reading the file names…";
  const { files, away } = await ncReadFolder(h);
  if (away) { nc.files = null; $("ncRdSum").textContent = `${fmtN(away)} ${away === 1 ? "recording is" : "recordings are"} still only in iCloud, not on this Mac. In Finder, right-click “${h.name}” and choose Download Now. When it's done, choose the folder again.`; return; }
  nc.files = files; nc.from = h.name;
  if (!$("ncName").value.trim()) $("ncName").value = h.name.replace(/^\d+[\s._-]+/, "");
  ncRdSummary(); if (typeof ncPreview === "function") ncPreview();
};
$("ncProg").oninput = ncProgSum;
async function makeNewCartridge() {
  const say = (m) => { $("ncErr").textContent = m; $("ncErr").classList.remove("hidden"); };
  if (!state.lib) return say("Open your folders first, from Home.");
  if ($("ncKind").value === "workouts") return makeNewWorkouts(say);
  if ($("ncKind").value === "readings") return makeNewReadings(say);
  if ($("ncKind").value === "recordings") return makeNewRecordings(say);   // whole-studio.js
  let made;
  try { made = Director.newCartridge({ title: $("ncName").value, step: $("ncStep").value, group: $("ncGroup").value, pace: $("ncPace").value, narrator: $("ncNarr").value.trim() }); }
  catch (e) { return say(e.message); }
  ncShelfOn(made);
  const name = plainName(made.cart.title);
  const sources = await state.lib.getDirectoryHandle("Sources", { create: true });
  if (await hasDir(sources, name)) return say(`${libName()} › Sources already has “${name}”. Pick another name.`);
  // the same code as a cartridge already there would mix their files: give this one its own
  const codes = new Set(); for (const c of await cartridgesIn(sources)) { try { codes.add(JSON.parse(new TextDecoder().decode(await (await (await c.getFileHandle("cartridge.json")).getFile()).arrayBuffer())).code); } catch (e) {} }
  let code = made.cart.code, k = 2; while (codes.has(code)) code = made.cart.code + k++;
  if (code !== made.cart.code) { made.cart.code = code; made.json = JSON.stringify(made.cart, null, 2) + "\n"; }
  const h = await sources.getDirectoryHandle(name, { create: true });
  const put = async (d, n, text) => { const w = await (await d.getFileHandle(n, { create: true })).createWritable(); await w.write(text); await w.close(); };
  await put(h, "cartridge.json", made.json);
  await put(await h.getDirectoryHandle("Source", { create: true }), "scripts.txt", made.scripts);
  if (!(await openCartridge(h))) return say("It was made, but couldn't be opened. Open it from Home.");
  dv.warn = [];
  await openDirector(DAYS[0]);
  dv.edit = "script"; dvRender(false);
  toast(`Made “${made.cart.title}” in ${libName()} › Sources. Write its first ${T.step} here.`);
}
async function makeNewWorkouts(say) {
  let made;
  try { made = Workouts.newCartridge({ title: $("ncName").value, program: $("ncProg").value, step: $("ncWStep").value, advance: $("ncAdv").value,
    sessions: $("ncSess").value.trim(), perWeek: $("ncPer").value, shelf: $("ncShelf").value }); }
  catch (e) { return say(e.message); }
  const name = plainName(made.cart.title);
  const sources = await state.lib.getDirectoryHandle("Sources", { create: true });
  if (await hasDir(sources, name)) return say(`${libName()} › Sources already has “${name}”. Pick another name.`);
  const codes = new Set(); for (const c of await cartridgesIn(sources)) { try { codes.add(JSON.parse(new TextDecoder().decode(await (await (await c.getFileHandle("cartridge.json")).getFile()).arrayBuffer())).code); } catch (e) {} }
  let code = made.cart.code, k = 2; while (codes.has(code)) code = made.cart.code + k++;
  if (code !== made.cart.code) { made.cart.code = code; made.json = JSON.stringify(made.cart, null, 2) + "\n"; }
  const h = await sources.getDirectoryHandle(name, { create: true });
  const put = async (d, n, text) => { const w = await (await d.getFileHandle(n, { create: true })).createWritable(); await w.write(text); await w.close(); };
  await put(h, "cartridge.json", made.json);
  await put(await h.getDirectoryHandle("Source", { create: true }), "program.liftoscript", made.program);
  if (!(await openCartridge(h))) return say("It was made, but couldn't be opened. Open it from Home.");
  await showWorkouts();
  toast(`Made “${made.cart.title}” in ${libName()} › Sources. Look over the days, then Pack for Verger.`);
}
async function makeNewReadings(say) {
  if (!nc.files) return say("Choose the folder with the recordings first.");
  let made;
  try { made = Readings.newCartridge({ title: $("ncName").value, narrator: $("ncRNarr").value.trim(), step: $("ncRStep").value, perDay: $("ncPerDay").value, files: nc.files }); }
  catch (e) { return say(e.message); }
  ncShelfOn(made);
  const name = plainName(made.cart.title);
  const sources = await state.lib.getDirectoryHandle("Sources", { create: true });
  if (await hasDir(sources, name)) return say(`${libName()} › Sources already has “${name}”. Pick another name.`);
  const codes = new Set(); for (const c of await cartridgesIn(sources)) { try { codes.add(JSON.parse(new TextDecoder().decode(await (await (await c.getFileHandle("cartridge.json")).getFile()).arrayBuffer())).code); } catch (e) {} }
  let code = made.cart.code, k = 2; while (codes.has(code)) code = made.cart.code + k++;
  if (code !== made.cart.code) { made.cart.code = code; made.json = JSON.stringify(made.cart, null, 2) + "\n"; }
  const left = new Set(made.unplaced), copy = nc.files.filter((f) => !left.has(f.path));
  const h = await sources.getDirectoryHandle(name, { create: true }), ch = await h.getDirectoryHandle("Chapters", { create: true });
  const put = async (d, n, data) => { const w = await (await d.getFileHandle(n, { create: true })).createWritable(); await w.write(data); await w.close(); };
  // copied first; cartridge.json goes in last, so a copy cut short never opens as a cartridge
  for (let i = 0; i < copy.length; i++) {
    const f = copy[i], parts = f.rel.split("/"), file = parts.pop();
    if (i % 10 === 0) $("ncRdSum").textContent = `Copying the recordings: ${fmtN(i)} of ${fmtN(copy.length)}…`;
    let d = ch; for (const p of parts) d = await d.getDirectoryHandle(p, { create: true });
    try { await put(d, file, await f.handle.getFile()); }
    catch (e) { ncRdSummary(); return say(`Couldn't copy “${f.rel}”: ${e.message || e}. What was copied is in ${libName()} › Sources › ${name}. Remove that folder, then try again.`); }
  }
  const src = await h.getDirectoryHandle("Source", { create: true });
  await put(src, "books.tsv", made.books);
  await put(src, "plan.tsv", made.plan);
  await put(h, "cartridge.json", made.json);
  ncRdSummary();
  if (!(await openCartridge(h))) return say("It was made, but couldn't be opened. Open it from Home.");
  await openCartPage();
  toast(`Made “${made.cart.title}” in ${libName()} › Sources: ${fmtN(made.bookCount)} books, ${fmtN(made.days)} ${T.steps}. Change the plan here, then Finish and pack.`);
}
$("libDirector").onclick = () => openDirector();
$("ncMake").onclick = async () => { if (state.busy) return; state.busy = true; try { await makeNewCartridge(); } catch (e) { $("ncErr").textContent = `Couldn't make it: ${e.message || e}`; $("ncErr").classList.remove("hidden"); } finally { state.busy = false; } };
$("skipDirector").onclick = () => { eng.close(); state.session = null; state.pending = null; openDirector(); };
$("newBtn").onclick = async () => {
  if (state.busy) return;
  const lib = await fdLib(); if (!lib) return;   // the studio, through Sacristy (folders.js)
  WH.afterNew = null; openNewCartridge();
};
