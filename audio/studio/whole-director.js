/* ---------- the director's view of a one-file cartridge: the same five places for every cartridge ----------
   What it is · The path · The collection · The library · Recordings (Whole.PLACES). Each edit changes cartridge.json, is
   checked before it's saved (Whole.check: a change that would stop the cartridge being packed isn't saved), and keeps
   the earlier file in Source › Older versions. A filed recording is never changed or removed here.
   Each zone has one job: the top bar says where the phones stand, the rail is the map (with one red Next line), and
   the sheet shows one place: its name, one guide line, its parts. Everything else lives on the Help page
   (director-help.js). */
const whv = { place: "what", edit: null, ask: null, back: "", busy: false, anchor: "" };
const whvCopy = () => JSON.parse(JSON.stringify(WH.cart));
const whvRec = (id) => (WH.cart.recordings || []).find((r) => r.id === id);
const whvSecs = () => ((WH.cart.collection && WH.cart.collection.sections) || []);

async function checkImported(){
  const root=state.root, cart=WH.cart, files={}, check={pending:true};
  WH.check=check;
  whvState();
  try{
    for(const r of cart.recordings){
      if(WH.check!==check||state.root!==root||state.screen!=="director")return;
      files[r.id]=await whFileOf(r,root);
    }
    if(WH.check!==check||root!==state.root||state.screen!=="director")return;
    WH.files=files;
    WH.log={finished:1,recordings:{}};
    check.pending=false;
    if(whv.place==="built" && !whv.edit && !$("dvSheet").contains(document.activeElement))whvRender();
    else whvState();
  }catch(e){
    if(WH.check!==check||root!==state.root||state.screen!=="director")return;
    check.pending=false;check.failed=true;whvState();
  }
}
async function openWholeDirector() {
  if(WH.cart.importedEdition){
    whv.edit=null;whv.ask=null;whv.place="built";
    show("director");
    WH.check={pending:true};whvRender(false);
    return checkImported();
  }

  if (!WH.log) { const root = state.root; try { await whLoad(); } catch (e) {} if (state.root !== root) return; }
  whv.edit = null; whv.ask = null; whv.place = "built";   // the cartridge's own page opens on its map (outline.js)
  show("director");
  whvRender(false);
}
async function whvLeave() {
  if (whv.busy) return;
  await showWhole();
}
function whvRender(keepScroll = true) {
  const y = window.scrollY;
  $("dvSheet").classList.remove("starter"); whvState(); whvRail(); whvSheet();
  $("dvSheet").classList.toggle("settings", whv.place === "what");
  olGuide();
  if (keepScroll) window.scrollTo(0, y);
}
// Saves a changed copy of the cartridge; the screen shows what's saved. Returns why it can't, or "".
async function whvSave(next) {
  if (whv.busy || state.busy && next.importedEdition) return "Still saving the last change.";
  if (whv.bringing) return "Recordings are still coming in. Save again when they're here.";
  whv.busy = true;
  try { const why = await whWrite(next); if (!why) { navPaint(); toast("Saved."); } return why; }
  catch (e) { return `Couldn't save: ${sayWhy(e)}`; }
  finally { whv.busy = false; }
}

/* ---------- the top bar: what would stop it being packed, or whether the phone's copy is up to date ---------- */
// The one next step, on top: a fix it needs, then recordings to file, then recordings not finished, then changes the
// phones don't have. What it says is kept for Home's card (outline.js).
async function whvState() {
  if(WH.cart.importedEdition){
    const retry={text:"Check again",go:checkImported};
    if(WH.check?.pending || !WH.check)return olBar("Checking imported audio…",{buttons:[{text:"Cancel check",quiet:true,go:()=>{WH.check={cancelled:true};whvState();}}]});
    if(WH.check.cancelled || WH.check.failed)return olBar(WH.check.cancelled?"Audio check cancelled.":"Could not check imported audio. Check folder access.",{buttons:[retry]});
    const missing=WH.cart.recordings.filter(r=>!whIsDone(r));
    return olBar(missing.length?"Missing imported audio: "+missing[0].title+" · Restore "+missing[0].file+" in this source or recover a new copy from the ZIP.":fmtN(WH.cart.recordings.length)+" imported tracks · original audio retained",
      {buttons:missing.length?[retry]:[{text:"Pack the cartridge",go:Recovery.pack}]});
  }
  const chk = Whole.check(WH.cart), finish = async () => { if (whv.busy || WH.running) return; await whvLeave(); whStart(); };
  if (chk.errors.length) return olBar(`${chk.errors.length} ${chk.errors.length === 1 ? "thing" : "things"} to fix: ${chk.errors[0]}`, { next: "Fix what the top bar names" });
  if (!(WH.cart.recordings || []).length) return olBar("Nothing recorded yet", { buttons: [{ text: "Record something new", go: () => voForm() }, { text: "Bring in audio files", quiet: true, go: () => whBring() }, { text: "Open the Inbox", quiet: true, go: () => { WH.back = "whole"; openInbox(); } }], next: "Record, or file recordings from the Inbox" });
  const c = WH.log ? whCounts() : null, counted = c && c.all.length ? `${fmtN(c.done.length)} of ${fmtRecs(c.all.length)} finished` : "";
  const wait = (WH.cart.recordings || []).find((r) => r.draft);
  if (wait) {
    const n = WH.cart.recordings.filter((r) => r.draft).length, more = c && c.left.length ? [{ text: "Finish and pack", go: finish }] : c && c.all.length && !(await whUpToDate()) ? [{ text: "Update the cartridge", go: finish }] : [];
    return olBar([counted, `${fmtN(n)} still to record`].filter(Boolean).join(" · "), { buttons: [{ text: `Record ${wait.title}`, go: () => voOpen(wait.id) }, ...more], next: `Record · ${wait.title}` });
  }
  if (c && c.left.length) return olBar(counted, { buttons: [{ text: "Finish and pack", go: finish }], next: `Finish ${fmtN(c.left.length)} ${c.left.length === 1 ? "recording" : "recordings"}` });
  if (await whUpToDate()) return olBar(`✓ ${counted} · ${Whole.manifest(WH.cart, whDone()).manifest.tracks.length} in the cartridge`, { cls: "ok" });
  olBar(`${counted ? counted + " · " : ""}changes not in the cartridge yet`, { buttons: [{ text: "Update the cartridge", go: finish }], next: "Update the cartridge" });
}

/* ---------- the rail: the five places, always in this order, then Shape and Help ---------- */
// Where the maker's checklist says to go next, as one short red line under that row of the rail. Checking and
// packing are the top bar's, so they get no line here.
function whvNext() {
  if(WH.cart.importedEdition)return null;
  const c = WH.cart, L = Shape.checklist(c, false), lit = L.find((x) => x.lit);
  if (!lit) return null;
  const items = whvSecs().reduce((a, s) => a + (s.items || []).length, 0);
  if (lit.key === "brief") return { at: "what", text: "Next: the brief" };
  if (lit.key === "path" && !(c.steps || []).length && !items) return { at: "shape", text: "Next: a first shape" };
  if (lit.key === "path" || lit.key === "around") return { at: "path", text: `Next: ${lit.note || "the path"}` };
  if (lit.key === "shelf") return (c.recordings || []).length ? { at: "recordings", text: `Next: ${lit.note}` } : { at: "recordings", text: "Next: file recordings" };
  return null;
}
function whvRail() {
  const rail = $("dvRail"); rail.innerHTML = "";
  const c = WH.cart, items = whvSecs().reduce((a, s) => a + (s.items || []).length, 0), next = whvNext();
  const count = { what: "", path: (c.steps || []).length, shelf: items, library: (c.library || []).length, recordings: (c.recordings || []).length };
  const mark = (r, key) => { if (count.recordings && next && next.at === key) r.append(dvEl("span", "next", next.text)); };
  const go = (key) => () => { whv.place = key; whv.edit = null; whv.ask = null; if (key === "pics") PIC.edit = null; whvRender(false); window.scrollTo(0, 0); };
  // the same outline as every cartridge (outline.js): the map, its name and pace, its pictures; the three places on
  // the phone; what's filed in it; then material made elsewhere, and Help
  olTop(rail, whv.place === "what" ? "cart" : whv.place, { built: go("built"), cart: go("what"), pics: go("pics") });
  if (next && next.at === "what") mark(rail.querySelectorAll(".srow")[1], "what");
  const HOW = { path: "in order", shelf: (c.collection?.word||"Recordings")+" in Verger · any time", library: "pages" };
  const box = dvEl("div", "grp"); box.style.marginTop = "26px"; box.append(olHead("Listener view"));
  for (const [key, name] of Whole.PLACES) {
    if (key === "what") continue;
    if (key === "recordings") { rail.append(box); const g = dvEl("div", "grp"); g.style.marginTop = "26px"; g.append(olHead("Source files")); rail.append(g); }
    const r = dvEl("div", "srow counted" + (whv.place === key ? " on" : ""));
    r.append(dvEl("i", "dot" + (count[key] ? " d-fin" : "")), dvEl("span", "lab", String(count[key])), dvEl("span", "th", name + (HOW[key] ? ` · ${HOW[key]}` : "")));
    mark(r, key);
    r.onclick = go(key);
    (key === "recordings" ? rail.lastChild : box).append(r);
  }
  olFoot(rail, whv.place === "shape" ? "bring" : whv.place, { label:"Organize with AI", bring: c.importedEdition ? null : () => shOpen(), help: () => whvHelp() });
  if (next && next.at === "shape") mark(rail.querySelector(".grp:last-child .srow"), "shape");
}
// Help, at the part about anchor (a place's key, "shape", "order" or "faq").
function whvHelp(anchor) { whv.place = "help"; whv.anchor = anchor ? "hp-" + anchor : ""; whv.edit = null; whv.ask = null; whvRender(false); if (!anchor) window.scrollTo(0, 0); }
// The one guide line under a place's name: what it's for, and where to read more.
function whvGuide(sh, text, anchor) {
  const p = dvEl("p", "guide", text + " ");
  p.append(whvLink("More in Help", () => whvHelp(anchor)));
  sh.append(p);
}
function whvSheet() {
  const sh = $("dvSheet"); sh.innerHTML = "";
  if(WH.cart.importedEdition){Recovery.release();if(whv.place==="pics")return Recovery.pictures(sh);}
  if (whv.place === "help") { const a = whv.anchor; whv.anchor = ""; hpSheet(a); return; }
  if (whv.place === "shape") { sh.append(dvEl("h1", "", "Organize with AI")); whvShape(sh); return; }
  if (whv.place === "pics") { picSheet(whvPicCtx()); return; }
  if (whv.place === "built") { whvBuiltSheet(sh); return; }
  const [, name0, guide] = Whole.PLACES.find((p) => p[0] === whv.place), name = whv.place === "what" ? "Name and pace" : name0;
  sh.append(dvEl("h1", "", name));
  whvGuide(sh, guide, whv.place);
  ({ what: whvWhat, path: whvPath, shelf: whvShelf, library: whvLibrary, recordings: whvRecordings })[whv.place](sh);
}

// This cartridge: the phone beside every piece of it (outline.js). Titles, dates and headings are fixed in place
// here, saved the same way as on their own place's page.
// The phone on the cartridge page, as Verger itself (outline.js olVerger): what packing would make now, with each
// finished recording and the pictures read from the folder only when Verger asks for them.
async function whvVerger() {
  if(WH.cart.importedEdition)return Recovery.phone(WH.cart);
  // Not finished yet plays as it was filed, so the shelf shows whole; finished plays its MP3.
  const done = whDone(), all = Object.assign(Object.fromEntries((WH.cart.recordings || []).map((r) => [r.id, { seconds: 0 }])), done);
  const { manifest } = Whole.manifest(WH.cart, all), man = JSON.parse(JSON.stringify(manifest)), files = new Map();
  const home = await dir(whMP3s(), false).catch(() => null);
  for (const t of man.tracks) {
    const e = done[t.id] && WH.log && WH.log.recordings[t.id], p = e && e.pieces && e.pieces[0], r = whvRec(t.id);
    if (p && home) files.set(t.src, () => olFileAt(p.place.join("/"), home));
    else if (r && r.file) files.set(t.src, () => olFileAt(r.file));
  }
  pagePreview(man, files); await picPreview(man, files);
  return { manifest: man, files };
}
// Each time Organize my recordings arranged this cartridge, in plain words: who suggested, and what the maker kept,
// changed or placed. Counts only: no names, no words sent, nothing that leaves with the cartridge.
function whvArranged(list) {
  const who = { claude: "Claude suggested", chrome: "Chrome's built-in model suggested", local: "Sacristan suggested", paste: "An answer you pasted suggested", hand: "You arranged" };
  const n = (k, one, many) => `${fmtN(k)} ${k === 1 ? one : many}`;
  return list.slice(-5).map((x) => {
    const day = olDay(String(x.at || "").slice(0, 10)), lead = who[x.helper] || "Arranged";
    if (x.helper === "hand" || !x.suggested) return `${day}: you arranged ${n(x.byHand || 0, "recording", "recordings")} yourself.`;
    const parts = [`${n(x.accepted || 0, "kept as suggested", "kept as suggested")}`, x.edited ? `${fmtN(x.edited)} changed by you` : "", x.byHand ? `${fmtN(x.byHand)} placed by you` : ""].filter(Boolean);
    return `${day}: ${lead.replace(/ suggested$/, "")} suggested places for ${n(x.suggested, "recording", "recordings")}; ${parts.join(", ")}.`;
  }).join(" ") + (list.length > 5 ? ` (${fmtN(list.length - 5)} earlier.)` : "");
}
function whvBuiltSheet(sh) {
  const c = WH.cart, secs = whvSecs(), steps = c.steps || [], groups = c.groups || [], lib = c.library || [];
  const w = Object.assign({ step: "Step", steps: "Steps", group: "Part", groups: "Parts", library: "Library" }, c.words || {}), lw = (x) => x.toLowerCase();
  const go = (key, edit) => () => { whv.place = key; whv.edit = edit || null; whv.ask = null; whvRender(false); window.scrollTo(0, 0); };
  const recs = c.recordings || [], word = (c.collection && c.collection.word) || "Recordings";
  const fin = (ids) => !WH.log ? null : (ids || []).every((id) => { const r = whvRec(id); return r && whIsDone(r); });
  const chipOf = (ids) => (ids || []).some((id) => (whvRec(id) || {}).draft) ? { text: ids.every((id) => (whvRec(id) || {}).draft) ? "To record" : "Partly recorded", cls: "warn" } : c.importedEdition && ids?.length && fin(ids) ? {text:"Imported",cls:"ok"} : !(ids || []).length ? { text: "Plays nothing", cls: "bad" } : fin(ids) === false ? { text: "Not finished", cls: "warn" } : fin(ids) ? { text: "Finished", cls: "ok" } : null;
  const hear = (ids) => (ids || []).length && !(whvRec(ids[0]) || {}).draft ? async () => { const x = WH.files && WH.files[ids[0]]; if (x && x.f) return URL.createObjectURL(x.f); const r = whvRec(ids[0]); return olFileUrl(r.file); } : null;
  const filedOn = (id) => { const r = whvRec(id); return r && r.filed ? `${r.how === "voice" ? "Recorded" : r.how === "desk" ? "From Desk" : "Brought in"} ${olDay(r.filed.slice(0, 10)).replace(/ \d{4}$/, "")}` : ""; };
  const save = (change) => { const n = whvCopy(); const why = change(n); return why || whvSave(n).then((x) => { if (!x) whvRender(); return x; }); };
  const title = (pick) => (v) => { const t = Whole.clean(v); if (!t) return "Give it a title."; return save((n) => { pick(n).title = t; }); };
  const date = (pick) => (v) => { const d = Whole.clean(v); if (d && !Whole.DATE.test(d)) return "Write it like 2026-12-10, 2026-12 or 2026."; return save((n) => { const x = pick(n); if (d) x.date = d; else delete x.date; }); };
  const shelfG = secs.map((sc, k) => ({
    title: sc.title || "",
    count: `${(sc.items || []).length} ${(sc.items || []).length === 1 ? "item" : "items"}`,
    open: k === 0,
    rename: sc.title ? (v) => { const t = Whole.clean(v); if (!t) return "Give it a heading."; if (secs.some((x, j) => j !== k && x.title === t)) return `There's already a section called ${t}.`; return save((n) => { n.collection.sections[k].title = t; }); } : null,
    items: (sc.items || []).map((it, j) => ({
      title: it.title, date: it.date || "",
      sub: [(it.tracks || []).length > 1 ? `${it.tracks.length} recordings` : (it.tracks || []).length && (whvRec(it.tracks[0]) || {}).title !== it.title ? `Plays ${whvPlays(it.tracks)}` : "", (it.tracks || []).length ? filedOn(it.tracks[0]) : "", it.note ? `Note: ${it.note}` : ""].filter(Boolean).join(" · "),
      setTitle: title((n) => n.collection.sections[k].items[j]), setDate: date((n) => n.collection.sections[k].items[j]),
      chip: chipOf(it.tracks), play: hear(it.tracks), open: go("shelf", it.id),
    })),
  }));
  const gname = (id) => (groups.find((g) => g.id === id) || {}).title;
  const pathG = (groups.length ? groups.map((g) => ({ id: g.id, title: g.title })) : []).concat(steps.some((s) => !s.group || !gname(s.group)) ? [{ id: null, title: groups.length ? "Not in a part" : "" }] : [])
    .map((g, k) => ({ title: g.title, open: k === 0,
      rename: g.id ? (v) => { const t = Whole.clean(v); if (!t) return "Give it a title."; return save((n) => { n.groups.find((x) => x.id === g.id).title = t; }); } : null,
      items: steps.map((st, i) => [st, i]).filter(([st]) => (g.id ? st.group === g.id : !st.group || !gname(st.group))).map(([st, i]) => ({
        title: st.title, sub: `${w.step} ${i + 1}${st.aim ? ` · ${st.aim}` : ""}`,
        setTitle: title((n) => n.steps[i]), chip: (st.tracks || []).length ? chipOf(st.tracks) : { text: "Done button", cls: "" },
        play: hear(st.tracks), open: go("path", st.id) })) }));
  const libG = [{ title: "", items: lib.map((pg, k) => ({ title: pg.title, sub: pg.cue ? "With First letters, to learn it by heart" : "", setTitle: title((n) => n.library[k]), open: go("library", pg.id) })) }];
  // the phone: Verger's own tabs for this cartridge, each drawn from what's here now
  const shelfOnly = !steps.length, tabs = (shelfOnly ? [] : ["Today", w.steps]).concat(secs.some((x) => (x.items || []).length) || shelfOnly ? [word] : []).concat(lib.length ? [w.library] : []).concat(["Cartridges"]);
  const pg = (st, i) => olPhToday(c.title, `${w.step} ${i + 1}`, st.title, st.aim || "");
  const draw = (tab) => tab === "Today" ? pg(steps[0], 0)
    : tab === w.steps ? olPhList(c.title, w.steps, pathG.map((g) => ({ t: g.title, rows: g.items.map((x, k) => [x.title, k === 0 && g === pathG[0] ? "Today" : c.pace === "daily" ? "Opens later" : "", k === 0 && g === pathG[0] ? "on" : ""]) })))
    : tab === word ? olPhList(c.title, word, secs.filter((x) => (x.items || []).length).map((x) => ({ t: x.title, rows: x.items.map((it) => [it.title, it.date ? olDay(it.date) : ""]) })),
      `<p class="ph-p">${fmtN(secs.reduce((a, x) => a + (x.items || []).length, 0))} ${secs.reduce((a, x) => a + (x.items || []).length, 0) === 1 ? lw(word).replace(/s$/, "") : lw(word)}</p>`)
    : tab === w.library ? olPhList(c.title, w.library, [{ t: "", rows: lib.map((x) => [x.title, ""]) }])
    : olPhCarts(c.title);
  const unused = recs.filter((r) => !Whole.usedBy(c, r.id).length);
  olPage(sh, {
    kind: c.importedEdition?"Imported readings":"Recordings",
    title: c.title, shelf: { value: c.shelf || "", save: (v) => { const n = whvCopy(); n.shelf = v; return whvSave(n); }, done: () => whvRender() }, compactEmpty: !recs.length, about: c.importedEdition?"Imported audio is preserved as packed.":OL_KINDS.recordings.page,
    line: !recs.length ? "Record something new, or bring in audio files you already have." : steps.length ? (c.pace === "daily" ? `Heard in order, one ${lw(w.step)} a day${secs.length ? ", with a collection beside it" : ""}.` : `Heard in order, at any pace${secs.length ? ", with a collection beside it" : ""}.`)
      : "Listeners can play these in any order. Finish and pack creates the file to share in Verger.",
    phone: { tabs, on: tabs[0], draw }, verger: whvVerger,
    places: [
      { key: "path", name: "The path", how: "In order", groups: steps.length ? pathG : null, empty: "Nothing plays in order.", start: { text: "+ Start a path", go: go("path", "new-step") },
        adds: [{ text: `+ Add a ${lw(w.step)}`, go: go("path", "new-step") }], open: go("path") },
      { key: "shelf", name: "The collection", how: "Any time", groups: secs.length ? shelfG : null, empty: "Nothing in a collection.", start: { text: "+ Add a section", go: go("shelf", "new-sec") },
        adds: [...(c.importedEdition ? [] : [{ text: "Record something new", go: () => voForm() }, { text: "Bring in audio files", go: () => whBring() }]), { text: "+ Add a section", go: go("shelf", "new-sec") }, { text: (c.collection && (c.collection.doors || []).length) ? "Edit the ways in" : "+ Add ways in", go: go("shelf", "doors") }], open: go("shelf") },
      { key: "library", name: "The library", how: "Pages", groups: lib.length ? libG : null, empty: "No pages to come back to.", start: { text: "+ Add a page", go: go("library", "new-page") },
        adds: [{ text: "+ Add a page", go: go("library", "new-page") }], open: go("library") },
    ],
    notes: [
      unused.length && !c.importedEdition ? [`${fmtN(unused.length)} ${unused.length === 1 ? "recording isn't" : "recordings aren't"} on the path or in the collection, so ${unused.length === 1 ? "it isn't" : "they aren't"} packed.`, "Recordings", go("recordings")] : null].filter(Boolean),
    help: () => whvHelp(),
    ref: {
      made: [
        ["Each one gives the listener", "Its title and date, its picture, and the recording, with any words or questions written for it."],
        ["How it's made", c.importedEdition?"Imported audio stays byte-for-byte as packed. The source is in Studio › Sources.":`From recordings you already have. Put them in ${libName()} › Inbox, file each one here, then Finish cleans them once and packs. ${fmtN(recs.length)} filed so far.`]]
        .concat((WH.organized || []).length ? [["How it was arranged", whvArranged(WH.organized)]] : []),
      change: [
        c.importedEdition?["Choose recordings","Edit a reading in The path or a book in The collection."]:["Add recordings", "Record something new, or Bring in audio files, in The collection. For a pile of loose files, use the Inbox on Home."],
        ["Put them in order", "The path. Leave it empty for a collection alone."],
        ["Group them to play any time", "The collection: sections and items."],
        ["A page to come back to", "The library."],
        ["Arrange new recordings with help", "Organize my recordings, on Home. What it suggests stays a draft until you choose Make it."],
        c.importedEdition?["Change illustrations","Pictures, at the top of the list."]:["Organize with AI", "Review an optional proposal before applying it."],
        ["Rename it, or how it opens", "Name and pace, at the top of the list."],
        ["Send it to the phones", c.importedEdition?"Pack the cartridge writes a new file in Cartridges.":"Finish and pack, or Update the cartridge, on the top bar. Then AirDrop the .verger.zip."]] },
  });
}

// The Pictures page (pictures-studio.js): one picture for each part of the path and each item on the shelf (or, with
// neither, each step), and one for the cartridge. Its names are the cartridge's own, so a picture follows its title.
function whvPicCtx() {
  const c = WH.cart, parts = (c.groups || []).length, items = whvSecs().some((s) => (s.items || []).length);
  const w = Object.assign({ step: "Step", steps: "Steps", group: "Part", groups: "Parts" }, c.words || {});
  const [unit, units] = parts && items ? ["part", "parts"] : parts ? [w.group.toLowerCase(), w.groups.toLowerCase()] : items ? ["recording", "recordings"] : [w.step.toLowerCase(), w.steps.toLowerCase()];
  return { title: c.title, unit, units, what: "a set of recordings", page: items, brief: c.brief,
    cover: "The cartridge's own picture shows wherever nothing has one of its own.",
    names: () => Pictures.names(WH.cart), render: () => whvRender(), saved: () => {}, busy: (on) => { whv.busy = on; } };
}

/* ---------- small editors ---------- */
// A form in place: labelled fields, Save and Cancel. save(values) returns why it can't, or "".
// A field: { key, label, value, kind: "input" | "text" | "select" | "check" | "recs", options, tip, rows, placeholder }
function whvForm(box, fields, save, extra) {
  const els = {}, err = dvEl("div", "ederr hidden"), row = dvEl("div", "edrow");
  for (const f of fields) {
    const l = dvEl(f.kind === "recs" ? "div" : "label", "edlabel"); l.append(document.createTextNode(f.label));
    let el;
    if (f.kind === "select") { el = dvEl("select", "dv-input"); for (const [v, t] of f.options) el.append(new Option(t, v, false, v === f.value)); el.value = f.value; }
    else if (f.kind === "check") { el = dvEl("input"); el.type = "checkbox"; el.checked = !!f.value; l.className = "dv-check"; l.textContent = ""; l.append(el, document.createTextNode(" " + f.label)); }
    else if (f.kind === "text") { el = dvEl("textarea", "dv-input"); el.rows = Math.max(f.rows || 3, String(f.value || "").split("\n").length); el.value = f.value || ""; el.oninput = () => { el.rows = Math.max(f.rows || 3, el.value.split("\n").length); }; }
    else if (f.kind === "recs") { el = whvRecPicker(f.value || []); }
    else if (f.kind === "picks") { el = dvEl("div", "whv-list"); const got = new Set(f.value || []);
      for (const [v, t] of f.options) { const l = dvEl("label", "whv-rec"), cb = dvEl("input"); cb.type = "checkbox"; cb.checked = got.has(v); cb.dataset.v = v; l.append(cb, document.createTextNode(" " + t)); el.append(l); }
      el.value = () => [...el.querySelectorAll("input")].filter((x) => x.checked).map((x) => x.dataset.v); }
    else { el = dvEl("input", "dv-input"); el.value = f.value || ""; }
    if (f.placeholder && "placeholder" in el) el.placeholder = f.placeholder;
    if (f.kind !== "check") l.append(el);
    if (f.tip) l.append(dvEl("small", "muted", f.tip));
    box.append(l); els[f.key] = el;
  }
  const ok = dvEl("button", "btn primary", "Save"), no = dvEl("button", "btn", "Cancel");
  ok.onclick = async () => {
    const v = {};
    for (const f of fields) { const el = els[f.key]; v[f.key] = f.kind === "check" ? el.checked : f.kind === "recs" || f.kind === "picks" ? el.value() : el.value; }
    ok.disabled = true; ok.textContent = "Saving…";
    const why = await save(v);
    if (why) { err.textContent = why; err.classList.remove("hidden"); ok.disabled = false; ok.textContent = "Save"; return; }
    whv.edit = null; whvRender();
  };
  no.onclick = () => { whv.edit = null; whvRender(); };
  for (const el of Object.values(els)) if (el.tagName === "INPUT" && el.type !== "checkbox") el.onkeydown = (e) => { if (e.key === "Enter") { e.preventDefault(); ok.onclick(); } if (e.key === "Escape") { e.preventDefault(); no.onclick(); } };
  row.append(ok, no);
  if (extra) for (const x of extra) row.append(x);
  box.classList.add("editing"); box.append(err, row);
  setTimeout(() => { const first = Object.values(els)[0]; if (first && first.focus) first.focus(); }, 0);
}
// Which recordings something plays, in order: ticked ones, in the order they're listed (oldest filed first).
function whvRecPicker(chosen) {
  const box = dvEl("div", "whv-recs"), find = dvEl("input", "dv-input"), list = dvEl("div", "whv-list"), picked = new Set(chosen);
  find.placeholder = "Find a recording by its title or date";
  const recs = WH.cart.recordings || [];
  const order=chosen.slice(), sequence=dvEl("div","whv-sequence");
  function redraw(){
    sequence.replaceChildren();
    order.forEach((id,i)=>{
      const r=whvRec(id),line=dvEl("div","rdv-says",(i+1)+". "+r.title+" ");
      for(const [label,move] of [["Earlier",-1],["Later",1]]){
        if(!order[i+move])continue;
        const b=dvEl("button","btn small",label);b.type="button";
        b.onclick=()=>{order.splice(i+move,0,order.splice(i,1)[0]);redraw();};line.append(b);
      }
      sequence.append(line);
    });
  }
  box.append(sequence);redraw();
  const paint = () => {
    list.innerHTML = "";
    const q = find.value.trim().toLowerCase();
    for (const r of recs) {
      if (q && !`${r.title} ${r.date || ""}`.toLowerCase().includes(q) && !picked.has(r.id)) continue;
      const l = dvEl("label", "whv-rec"), cb = dvEl("input"); cb.type = "checkbox"; cb.checked = picked.has(r.id);
      cb.onchange = () => {
        if(cb.checked){picked.add(r.id);order.push(r.id);}
        else{picked.delete(r.id);for(let i=order.length-1;i>=0;i--)if(order[i]===r.id)order.splice(i,1);}
        redraw();
      };
      l.append(cb, document.createTextNode(` ${r.date ? r.date + " · " : ""}${r.title} · ${r.draft ? "Still to record" : `${r.file.split("/").pop()} · ${whIsDone(r) ? "Finished" : "Not finished"}`}`));
      list.append(l);
    }
    if (!recs.length) list.append(dvEl("span", "none", "Nothing recorded in this cartridge yet."));
  };
  find.oninput = paint; paint();
  if (recs.length > 8) box.append(find);
  box.append(list);
  box.value = () => order.slice();
  return box;
}
const whvPlays = (ids) => { const t = (ids || []).map((id) => (whvRec(id) || { title: id }).title); return t.length ? (t.length > 3 ? `${t.slice(0, 3).join(", ")} and ${t.length - 3} more` : t.join(", ")) : ""; };
// One row: a label, what it says now, and Edit (or Add when empty). The form opens in place.
function whvRow(rows, key, label, shown, form) {
  const r = dvEl("div", "r");
  r.append(dvEl("div", "k", label));
  const v = dvEl("div", "v"); r.append(v);
  if (whv.edit === key) { const b = dvEl("div", "rbox"); v.append(b); form(b); }
  else {
    if (shown == null || shown === "") v.append(dvEl("span", "none", "None")); else if (typeof shown === "string") v.textContent = shown; else v.append(shown);
    const e = dvEl("a", "e", shown == null || shown === "" ? "Add" : "Edit"); e.onclick = () => { whv.edit = key; whv.ask = null; whvRender(); }; r.append(e);
  }
  rows.append(r);
}
const whvAdd = (sec, text, key) => { const a = dvEl("a", "add", text); a.onclick = () => { whv.edit = key; whv.ask = null; whvRender(); }; sec.append(a); return a; };
const whvAddGo = (sec, text, go) => { const a = dvEl("a", "add", text); a.onclick = go; sec.append(a); return a; };
const whvMove = (list, from, to) => { list.splice(to, 0, list.splice(from, 1)[0]); };
function whvMoves(out, list, k, save) {   // adds Move up / Move down links to the list out
  if (k > 0) { const a = dvEl("a", "mlink", "Move up"); a.onclick = () => save(k - 1); out.push(a); }
  if (k < list.length - 1) { const a = dvEl("a", "mlink", "Move down"); a.onclick = () => save(k + 1); out.push(a); }
}
const whvLink = (text, fn, cls = "mlink") => { const a = dvEl("a", cls, text); a.onclick = fn; return a; };
const whvDo = async (next, after) => { const why = await whvSave(next); if (why) toast(why); else if (after) after(); whvRender(); };

/* ---------- What it is ---------- */
const WHV_PACE = [["free", "All steps available immediately"], ["daily", "One step per day"]];
const WHV_SEEK = [["anywhere", "Allowed everywhere"], ["shelf", "Allowed only in the collection"], ["nowhere", "Play straight through everywhere"]];
function whvWhat(sh) {
  const undo=shapeUndo.get(state.root);
  if(undo && undo.after===WH.cart){
    const button=dvEl("button","btn","Undo organization");
    button.onclick=async()=>{
      if(undo.after!==WH.cart||whv.busy)return;
      const why=await whvSave(undo.before);if(why)return toast(why);
      shapeUndo.delete(state.root);whvRender();toast("Previous organization restored.");
    };
    sh.append(button);
  }
  const c = WH.cart, b = c.brief || {}, w = c.words || {};
  const s1 = dvSection(sh, "Listener settings", true), r1 = dvRows(s1);
  whvRow(r1, "title", "Name", c.title, (box) => whvForm(box, [{ key: "v", label: "Its name, on the phone and on the cartridge's file", value: c.title }], (v) => {
    const t = Whole.clean(v.v); if (!t) return "Give it a name."; const n = whvCopy(); n.title = t; return whvSave(n); }));
  whvRow(r1, "shelf", "Shelf", c.shelf || "", (box) => olShelfEditor(box, c.shelf || "", (v) => {
    const n = whvCopy(); n.shelf = v; return whvSave(n); }, () => { whv.edit = null; whvRender(); }));
  whvRow(r1, "pace", "Path pace", (WHV_PACE.find((p) => p[0] === (c.pace || "free")) || WHV_PACE[0])[1], (box) => whvForm(box, [{ key: "v", label: "How the path opens. The collection is never locked.", kind: "select", value: c.pace || "free", options: WHV_PACE }], (v) => {
    const n = whvCopy(); n.pace = v.v; return whvSave(n); }));
  whvRow(r1, "seek", "Seeking and skipping", (WHV_SEEK.find((p) => p[0] === (c.seek || "anywhere")) || WHV_SEEK[0])[1], (box) => whvForm(box, [{ key: "v", label: "Whether the listener can drag around the ring and skip", kind: "select", value: c.seek || "anywhere", options: WHV_SEEK }], (v) => {
    const n = whvCopy(); n.seek = v.v; return whvSave(n); }));
  const words = `${w.step || "Step"}, ${w.steps || "Steps"} · ${w.group || "Part"} · ${w.library || "Library"} · ${(c.collection && c.collection.word) || "Recordings"}`;
  const labels = dvSection(sh, "Labels and closing message", false), labelRows = dvRows(labels);
  whvRow(labelRows, "words", "Words it uses", words, (box) => whvForm(box, [
    { key: "step", label: "One step on the path is called a", value: w.step || "Step", placeholder: "Evening" },
    { key: "steps", label: "Several are", value: w.steps || "Steps" },
    { key: "group", label: "A part of the path is called a", value: w.group || "Part", placeholder: "Week" },
    { key: "shelf", label: "The collection's tab is called", value: (c.collection && c.collection.word) || "Recordings", placeholder: "Recordings" },
    { key: "library", label: "The library's tab is called", value: w.library || "Library" },
  ], (v) => {
    const n = whvCopy(), cl = (x, d) => Whole.clean(x) || d;
    n.words = Object.assign({}, n.words, { step: cl(v.step, "Step"), steps: cl(v.steps, Whole.plural(cl(v.step, "Step"))), group: cl(v.group, "Part"), groups: Whole.plural(cl(v.group, "Part")), library: cl(v.library, "Library") });
    n.collection = Object.assign({ sections: [] }, n.collection, { word: cl(v.shelf, "Recordings") });
    return whvSave(n);
  }));
  const end = c.end && (c.end.title || c.end.text) ? `${c.end.title || ""}${c.end.text ? ` ${c.end.text}` : ""}`.trim() : "";
  whvRow(labelRows, "end", "The closing line", end, (box) => whvForm(box, [
    { key: "t", label: `What Today shows when every ${T.step} is done`, value: (c.end && c.end.title) || "", placeholder: "That's the last one." },
    { key: "x", label: "A line under it", value: (c.end && c.end.text) || "", placeholder: `Every ${T.step} is still here.` },
  ], (v) => { const n = whvCopy(); n.end = { title: Whole.clean(v.t), text: Whole.clean(v.x) }; return whvSave(n); }));
  const s2 = dvSection(sh, "The brief", true), r2 = dvRows(s2);
  const brief = (key, label, tip, ph) => whvRow(r2, "brief-" + key, label, b[key] || "", (box) => whvForm(box, [{ key: "v", label: tip, value: b[key] || "", placeholder: ph }], (v) => {
    const n = whvCopy(); n.brief = Object.assign({ for: "", why: "", way: "" }, n.brief, { [key]: Whole.clean(v.v) }); return whvSave(n); }));
  brief("for", "For", "Who listens to it", "The kids");
  brief("why", "Why", "Why they'd open it", "To hear our family as it was, year by year");
  brief("way", "Way through", "How they go through it", "An open collection, any order");
  const s3 = dvSection(sh, "MP3 details", false), r3 = dvRows(s3);
  whvRow(r3, "narr", "Recorded by", c.narrator || "", (box) => whvForm(box, [{ key: "v", label: "Written into each MP3 as its artist", value: c.narrator || "" }], (v) => {
    const n = whvCopy(); n.narrator = Whole.clean(v.v); return whvSave(n); }));
  const code = dvEl("div", "r"); code.append(dvEl("div", "k", "Short code"), dvEl("div", "v", `${c.code} · id ${c.id}`)); r3.append(code);
  olTopic(labels, "labels", "Choose tab names and the message after the last step.");
  olTopic(s2, "brief", "Who this is for and how to sort recordings. Hidden from listeners.", whvNext()?.at === "what");
  olTopic(s3, "mp3", "Recording credit and cartridge identifiers.");
}

/* ---------- The path: parts, then steps ---------- */
function whvPath(sh) {
  const c = WH.cart, steps = c.steps || [], groups = c.groups || [];
  const sec = dvSection(sh, `${W.steps || "Steps"}`, true);
  const rows = dvRows(sec);
  const gname = (id) => (groups.find((g) => g.id === id) || {}).title;
  steps.forEach((s, k) => {
    const r = dvEl("div", "r");
    r.append(dvEl("div", "k", `${k + 1}${s.group ? " · " + (gname(s.group) || "") : ""}`));
    const v = dvEl("div", "v"); r.append(v);
    if (whv.edit === s.id) { const b = dvEl("div", "rbox"); v.append(b); whvStepForm(b, s, k); rows.append(r); return; }
    const pk = String(whv.edit || "").startsWith(`pg:${s.id}:`) ? whv.edit.split(":")[2] : null;
    if (pk != null) { const b = dvEl("div", "rbox"); v.append(b); whvStepPageForm(b, k, pk === "new" ? -1 : +pk); rows.append(r); return; }
    v.append(dvEl("b", "", s.title));
    if(c.importedEdition&&s.tracks?.length)v.append(importedAudio(whvRec(s.tracks[0])));
    const plays = whvPlays(s.tracks), q = Whole.questionsOf(s), libs = (s.links || []).filter((l) => /^library:/.test(l.to));
    v.append(dvEl("div", "rdv-says", [plays ? `Plays ${plays}.` : "No recording: a Done button.", s.aim ? `Aim: ${s.aim}` : "", q.length ? `${q.length} ${q.length === 1 ? "question" : "questions"} afterwards.` : "", libs.length ? `Points to ${libs.map((l) => l.text).join(", ")}.` : ""].filter(Boolean).join(" ")));
    const pages = (s.panels || []).filter((p) => !p.after), pl = dvEl("div", "rdv-says");
    pl.append(document.createTextNode(pages.length ? "Pages: " : ""));
    pages.forEach((p, i) => { if (i) pl.append(", "); pl.append(whvLink(p.title + (p.guided ? " (guided)" : ""), () => { whv.edit = `pg:${s.id}:${i}`; whv.ask = null; whvRender(); })); });
    pl.append(pages.length ? " · " : "", whvLink("+ Add a page", () => { whv.edit = `pg:${s.id}:new`; whv.ask = null; whvRender(); }));
    v.append(pl);
    const e = dvEl("a", "e", "Edit"); e.onclick = () => { whv.edit = s.id; whv.ask = null; whvRender(); }; r.append(e);
    rows.append(r);
  });
  if (whv.edit === "new-step") { const r = dvEl("div", "r"); r.style.gridTemplateColumns = "1fr"; const b = dvEl("div", "rbox"); r.append(b); whvStepForm(b, null, steps.length); rows.append(r); }
  else if (!steps.length) { const r = dvEl("div", "r"); r.append(dvEl("span", "none", `No ${T.steps} yet, so it's a collection alone.`)); rows.append(r); }
  if (whv.edit !== "new-step") whvAdd(sec, `+ Add a ${T.step}`, "new-step");
  // parts of the path
  const s2 = dvSection(sh, W.groups || Whole.plural(W.group || "Part"), false), r2 = dvRows(s2);
  groups.forEach((g, k) => {
    whvRow(r2, g.id, `${W.group} ${k + 1}`, `${g.title} · ${steps.filter((s) => s.group === g.id).length} ${T.steps}`, (box) => whvForm(box, [{ key: "v", label: "Its title", value: g.title }], (v) => {
      const t = Whole.clean(v.v); if (!t) return "Give it a title."; const n = whvCopy(); n.groups[k].title = t; return whvSave(n); },
      [whvLink("Remove", () => { const n = whvCopy(); n.groups.splice(k, 1); for (const s of n.steps || []) if (s.group === g.id) delete s.group; whvDo(n, () => (whv.edit = null)); }, "rm")]));
  });
  if (whv.edit === "new-group") { const r = dvEl("div", "r"); r.style.gridTemplateColumns = "1fr"; const b = dvEl("div", "rbox"); r.append(b); r2.append(r);
    whvForm(b, [{ key: "v", label: `A new ${T.group}: its title`, value: "", placeholder: "Week one" }], (v) => { const t = Whole.clean(v.v); if (!t) return "Give it a title."; const n = whvCopy(); n.groups = (n.groups || []).concat({ id: Whole.newId(n, "g"), title: t }); return whvSave(n); }); }
  else if (!groups.length) { const r = dvEl("div", "r"); r.append(dvEl("span", "none", "None.")); r2.append(r); }
  if (whv.edit !== "new-group") whvAdd(s2, `+ Add a ${T.group}`, "new-group");
}
function whvStepForm(box, s, k) {
  const c = WH.cart, b = s ? Whole.blocksText(s.blocks) : "";
  const fields = [
    { key: "title", label: "Its title", value: s ? s.title : "", placeholder: "The first candle" },
    { key: "group", label: `Its ${T.group}`, kind: "select", value: (s && s.group) || "", options: [["", "None"]].concat((c.groups || []).map((g) => [g.id, g.title])) },
    { key: "aim", label: "Its aim: one or two sentences on what it's for", value: (s && s.aim) || "" },
    { key: "tracks", label: "What it plays, one after another (none: a Done button)", kind: "recs", value: (s && s.tracks) || [] },
  ];
  if (b !== null) fields.push({ key: "read", label: "Words to read on it (optional)", kind: "text", rows: 3, value: b || "", tip: "## a heading · - a list · > set apart · ? a question · a blank line starts a paragraph" });
  fields.push({ key: "qs", label: "Questions afterwards, one a line (optional)", kind: "text", rows: 2, value: s ? Whole.questionsOf(s).join("\n") : "" });
  if (c.pace === "daily") fields.push({ key: "carry", label: "The line to sit with until tomorrow (optional)", value: (s && s.carry) || "" });
  if ((c.library || []).length) fields.push({ key: "links", label: "Library pages it points to (optional)", kind: "picks", value: ((s && s.links) || []).filter((l) => /^library:/.test(l.to)).map((l) => l.to.slice(8)), options: c.library.map((p) => [p.id, p.title]) });
  const extra = [];
  if (s) {
    whvMoves(extra, c.steps, k, (to) => { const n = whvCopy(); whvMove(n.steps, k, to); whvDo(n); });
    extra.push(whvLink("Remove", () => { const n = whvCopy(); n.steps.splice(k, 1); whvDo(n, () => (whv.edit = null)); }, "rm"));
  }
  whvForm(box, fields, (v) => {
    const t = Whole.clean(v.title); if (!t) return `Give the ${T.step} a title.`;
    const n = whvCopy(), st = s ? n.steps[k] : { id: Whole.newId(n, "s") };
    st.title = t;
    if (v.group) st.group = v.group; else delete st.group;
    if (Whole.clean(v.aim)) st.aim = Whole.clean(v.aim); else delete st.aim;
    if (v.tracks.length) st.tracks = v.tracks; else delete st.tracks;
    if(c.importedEdition&&JSON.stringify(s?.tracks||[])!==JSON.stringify(v.tracks)){
      const secs=v.tracks.reduce((total,id)=>total+(whvRec(id)?.track?.seconds||0),0);
      if(secs)st.minutes=Math.max(1,Math.round(secs/60));else delete st.minutes;
    }
    if ("read" in v && v.read !== b) { const bl = Whole.textBlocks(v.read); if (bl.length) st.blocks = bl; else delete st.blocks; }
    if (!s || v.qs !== Whole.questionsOf(s).join("\n")) {
      const after=st.panels?.find(p=>p.after);
      if(c.importedEdition&&after){
        const items=v.qs.split("\n").map(Whole.clean).filter(Boolean);
        const qs=after.blocks?.filter(b=>b.t==="questions")||[];
        if(qs.length!==1||!items.length)return "Keep the guided after-page intact. Change the question text without removing its last question.";
        qs[0].items=items;
      }else Whole.setQuestions(st,String(v.qs||"").split("\n"));
    }
    if ("carry" in v) { if (Whole.clean(v.carry)) st.carry = Whole.clean(v.carry); else delete st.carry; }
    if ("links" in v && JSON.stringify(v.links)!==JSON.stringify(fields.find(f=>f.key==="links").value)) { const rest = (st.links || []).filter((l) => !/^library:/.test(l.to)), lib = new Map((n.library || []).map((p) => [p.id, p.title]));
      st.links = rest.concat(v.links.filter((id) => lib.has(id)).map((id) => ({ text: lib.get(id), to: "library:" + id }))); if (!st.links.length) delete st.links; }
    if (!s) n.steps = (n.steps || []).concat(st);
    return whvSave(n);
  }, extra);
}

// A page of a step (a panel): words to read, and if it helps, a walk-through in moves (Read, Stay, Rest).
function whvStepPageForm(box, k, i) {
  const c = WH.cart, st = c.steps[k], pages = (st.panels || []).filter((p) => !p.after), p = i >= 0 ? pages[i] : null;
  const moves = (p && p.guided && p.guided.moves) || [];
  box.append(dvEl("div", "k", `A page of ${st.title}`));
  if (moves.some((m) => !Array.isArray(m))) { box.append(dvEl("p", "muted", "This page holds something the editor can't show (a workout, or made by hand in cartridge.json). Change it there.")); const b = dvEl("button", "btn", "Back"); b.onclick = () => { whv.edit = null; whvRender(); }; box.append(b); return; }
  const after = [];
  const save = (fn, then) => { const n = whvCopy(), s2 = n.steps[k], pg = (s2.panels || []).filter((x) => !x.after), af = (s2.panels || []).filter((x) => x.after); fn(pg); s2.panels = pg.concat(af); if (!s2.panels.length) delete s2.panels; whvDo(n, then); };
  if (p) {
    whvMoves(after, pages, i, (to) => save((pg) => whvMove(pg, i, to), () => (whv.edit = `pg:${st.id}:${to}`)));
    after.push(whvLink("Remove", () => save((pg) => pg.splice(i, 1), () => (whv.edit = null)), "rm"));
  }
  // the walk-through, if it helps: optional, under the page
  const field = (label, el) => { const l = dvEl("label", "edlabel"); l.append(document.createTextNode(label), el); return l; };
  const hint = Object.assign(dvEl("input", "dv-input"), { value: (p && p.hint) || "", placeholder: "3 lines" });
  const mv = Object.assign(dvEl("textarea", "dv-input"), { rows: 3, value: moves.map((m) => `${m[0]} | ${m[1] || ""}`).join("\n"), placeholder: "Read | Once, slowly.\nNotice | Which word stays with you?\nRest | Let it sit." });
  const dimL = dvEl("label", "dv-check"), dim = dvEl("input"); dim.type = "checkbox"; dim.checked = !!(p && p.guided && p.guided.dimLast); dimL.append(dim, document.createTextNode(" Fade the words on the last move (for a rest or a quiet move)"));
  const end = Object.assign(dvEl("input", "dv-input"), { value: (p && p.guided && p.guided.end) || "", placeholder: "Done" });
  const opt = dvEl("details", "opt"); opt.open = moves.length > 0 || !!(p && p.hint);
  opt.append(dvEl("summary", "", "Optional: a few words on its row, and a walk-through in moves"),
    field("A few words at the right of its row", hint), field("Walk through it in moves: one a line, as Name | one line", mv), dimL, field("With moves: what the last button says", end));
  const pe = dvEl("div"); box.append(pe);
  pageEditor(pe, { name: p ? p.title : "", blocks: p ? p.blocks || [] : [{ t: "p", text: "" }], nameLabel: "Its name, as a row under the step's main action",
    links: (c.library || []).map((x) => ["library:" + x.id, x.title]), extra: [opt], after,
    cancel: () => { whv.edit = null; whvRender(); },
    save: async ({ name, blocks }) => {
      const m2 = String(mv.value || "").split("\n").map((l) => l.split("|").map(Whole.clean)).filter((x) => x[0]).map((x) => [x[0], x.slice(1).join(" | ")]);
      const n = whvCopy(), s2 = n.steps[k], pg = (s2.panels || []).filter((x) => !x.after), af = (s2.panels || []).filter((x) => x.after);
      const x = p ? pg[i] : { id: "" };
      if (!p) { const ids = new Set((s2.panels || []).map((q) => q.id)); let q = pg.length + 1; while (ids.has(`page-${q}`)) q++; x.id = `page-${q}`; pg.push(x); }
      x.title = name; if (Whole.clean(hint.value)) x.hint = Whole.clean(hint.value); else delete x.hint;
      x.blocks = blocks;
      if (m2.length) { x.guided = Object.assign({}, x.guided, { moves: m2 }); if (dim.checked) x.guided.dimLast = true; else delete x.guided.dimLast; if (Whole.clean(end.value)) x.guided.end = Whole.clean(end.value); else delete x.guided.end; }
      else delete x.guided;
      s2.panels = pg.concat(af);
      const why = await whvSave(n); if (!why) { whv.edit = null; whvRender(); } return why;
    } });
}

/* ---------- The collection: sections and items (the key stays "shelf") ---------- */
function whvShelf(sh) {
  const find=dvEl("input","dv-input"), count=dvEl("p","meta");
  find.type="search";find.placeholder="Find a title or section";find.setAttribute("aria-label",find.placeholder);
  count.role="status";
  if(whv.searchRoot!==state.root){whv.searchRoot=state.root;whv.query="";}
  if(whv.edit)whv.query="";
  find.value=whv.query||"";
  function filterShelf(){
    const q=find.value.trim().toLocaleLowerCase();
    whv.query=find.value;
    let n=0;
    for(const row of sh.querySelectorAll("[data-shelf-id]")){
      const match=!q||row.dataset.terms.includes(q);
      row.style.display=match?"":"none";
      if(match)n++;
    }
    for(const sec of sh.querySelectorAll("[data-shelf-section]"))
      sec.style.display=q&&![...sec.querySelectorAll("[data-shelf-id]")].some(r=>!r.style.display)?"none":"";
    count.textContent=q?n+" matching "+(n===1?"item":"items"):"";
  }
  find.disabled=!!whv.edit;
  find.oninput=filterShelf;
  find.onkeydown=e=>{if(e.key==="Escape"&&find.value){e.preventDefault();e.stopPropagation();find.value="";filterShelf();}};
  sh.append(find,count);
  const wanted=whv.returnItem;
  whv.returnItem=null;
  requestAnimationFrame(()=>{
    if(!find.isConnected)return;
    filterShelf();
    const row=wanted&&[...sh.querySelectorAll("[data-shelf-id]")].find(r=>r.dataset.shelfId===wanted);
    if(!row)return;
    if(row.style.display){find.value="";filterShelf();}
    row.tabIndex=-1;
    row.focus({preventScroll:true});row.scrollIntoView({block:"center"});
  });
  const c = WH.cart, secs = whvSecs(), first = secs.find((s) => (s.items || []).length);
  const word=c.collection?.word||"Recordings";
  if(c.importedEdition)sh.append(bookButton("Earlier versions",recoveredHistory));
  else sh.append(bookButton("Earlier arrangements",arrangementHistory));
  const preview=dvEl("div","shelfDraft");
  function show(k,source){
    preview.replaceChildren();source.after(preview);
    const cap=dvEl("p","meta","Opening draft…"),ph=dvEl("div","muted","Draft unavailable. Check this cartridge’s recordings."),close=dvEl("button","btn small","Close preview");
    close.onclick=()=>{preview.replaceChildren();source.focus()};
    preview.append(dvEl("strong","","Draft · "+word+" · "+(secs[k].title||c.title)),close,ph,cap);
    olVerger(preview,ph,cap,whvVerger,null,k);
    close.focus();
  }
  if(first){
    const b=dvEl("button","btn","Preview "+word+" in Verger");
    b.onclick=()=>show(secs.indexOf(first),b);
    sh.append(b,dvEl("p","meta","Start here · "+first.items[0].title+" · Draft only. No packing."));
  }
  for (const [index,entry] of (c.removedPlacements || []).entries()) {
    const restore = dvEl("button","btn",`Restore ${entry.item.title} → ${entry.section} · position ${entry.j+1}`);
    restore.onclick = () => {
      const n = whvCopy(), sections = n.collection.sections;
      let section = sections.find(s => s.title === entry.section);
      if (!section) { section = {...entry.details,items:[]}; sections.splice(entry.k,0,section); }
      whv.returnItem=entry.item.id;section.items.splice(entry.j,0,entry.item); n.removedPlacements.splice(index,1);
      whvDo(n);
    };
    sh.append(restore);
  }
  if (!first && !secs.length) { const e = dvSection(sh, "Sections", true), r = dvEl("div", "r"); r.append(dvEl("span", "none", "Nothing in the collection yet.")); dvRows(e).append(r); e.querySelector(".tag").remove(); }
  secs.forEach((s, k) => {
    const sec = dvSection(sh, s.title || "Untitled", false, `${(s.items || []).length} ${(s.items || []).length === 1 ? "item" : "items"}`);
    sec.dataset.shelfSection=k;
    if(s.items?.length){const see=dvEl("button","btn small","Preview section");see.onclick=()=>show(k,see);sec.append(see);}
    sec.querySelector(".tag").remove();   // a section of the shelf is the cartridge's own, neither core nor optional
    const tools = dvEl("p", "meta");
    if (whv.edit === "sec-" + k) { const b = dvEl("div", "piece"); sec.append(b);
      whvForm(b, [{ key: "v", label: "The section's heading", value: s.title }], (v) => { const t = Whole.clean(v.v); if (!t) return "Give it a heading."; if (secs.some((x, j) => j !== k && x.title === t)) return `There's already a section called ${t}.`; const n = whvCopy(); n.collection.sections[k].title = t; return whvSave(n); }); }
    else {
      tools.append(whvLink("Rename", () => { whv.edit = "sec-" + k; whvRender(); }));
      const mv = []; whvMoves(mv, secs, k, (to) => { const n = whvCopy(); whvMove(n.collection.sections, k, to); whvDo(n); }); for (const a of mv) tools.append(" · ", a);
      if (!(s.items || []).length) tools.append(" · ", whvLink("Remove", () => { const n = whvCopy(); n.collection.sections.splice(k, 1); whvDo(n); }));
      sec.append(tools);
    }
    const rows = dvRows(sec);
    (s.items || []).forEach((it, j) => {
      const r = dvEl("div", "r");
      r.dataset.shelfId=it.id;
      r.dataset.terms=(s.title+" "+it.title).toLocaleLowerCase();
      r.setAttribute("aria-label",s.title+" · "+it.title);
      r.append(dvEl("div", "k", it.date ? whWhen(it.date) : "No date"));
      const v = dvEl("div", "v"); r.append(v);
      if (whv.edit === it.id) { const b = dvEl("div", "rbox"); v.append(b); whvItemForm(b, k, j); rows.append(r); return; }
      v.append(dvEl("b", "", it.title));
      if (first && it === first.items[0]) v.append(dvEl("span", "tag core start", "Start here"));
      v.append(dvEl("div", "rdv-says", [(it.tracks || []).length ? ((it.tracks.length === 1 && (whvRec(it.tracks[0]) || {}).title === it.title) ? "" : `Plays ${whvPlays(it.tracks)}.`) : "Plays nothing yet, so it stays out of the collection.", it.note ? `Note: ${it.note}` : ""].filter(Boolean).join(" ")));
      if(c.importedEdition)v.append(bookButton("Edit chapters",()=>recoveredBook(k,j)));
      const e = dvEl("a", "e", "Edit"); e.onclick = () => { whv.edit = it.id; whv.ask = null; whvRender(); }; r.append(e);
      rows.append(r);
    });
    if (whv.edit === "new-item-" + k) { const r = dvEl("div", "r"); r.style.gridTemplateColumns = "1fr"; const b = dvEl("div", "rbox"); r.append(b); whvItemForm(b, k, -1); rows.append(r); }
    else { whvAdd(sec, "+ Add an item", "new-item-" + k); if (!c.importedEdition) { whvAddGo(sec, "+ Record something new here", () => voForm(null, "sec:" + k)); whvAddGo(sec, "+ Bring in audio files here", () => whBring(((c.collection || {}).sections || [])[k]?.title)); } }
    if(c.importedEdition)sec.append(bookButton("+ New book",()=>recoveredBook(k)));
  });
  const ns = dvEl("div", "whv-newsec"); sh.append(ns);
  if (whv.edit === "new-sec") { const b = dvEl("div", "piece"); ns.append(b);
    whvForm(b, [{ key: "v", label: "Its heading", value: "", placeholder: "2027" }], (v) => {
      const t = Whole.clean(v.v); if (!t) return "Give it a heading."; if (secs.some((x) => x.title === t)) return `There's already a section called ${t}.`;
      const n = whvCopy(); n.collection = Object.assign({ word: "Recordings", sections: [] }, n.collection); n.collection.sections.push({ title: t, items: [] }); return whvSave(n); }); }
  else whvAdd(ns, "+ Add a section", "new-sec");
  // ways in (doors, inside the file): two or more ways into a big shelf, such as Birthdays and Every year
  const doors = (c.collection && c.collection.doors) || [];
  const ds = dvSection(sh, "Ways into the collection", false, "Optional. For a big collection: a switch at the top between two or more ways in, such as Birthdays and Every year"), dr = dvRows(ds);
  whvRow(dr, "doors", "Ways in", doors.length ? doors.map((d) => d.title).join(" · ") : "", (box) => whvDoorsForm(box, doors, secs));
}
// Ways in, edited as a list: a name, the word for one and for several, the order, and which sections each holds.
function whvDoorsForm(box, doors, secs) {
  const rows = doors.map((d) => ({ id: d.id, title: d.title, item: d.item || "", items: d.items || "" }));
  const pick = secs.map((s) => s.door || "");
  let fresh = 0;
  const err = dvEl("div", "ederr hidden"), list = dvEl("div", "whv-ways"), backs = dvEl("div", "whv-ways");
  const field = (label, value, ph, set) => { const l = dvEl("label", "edlabel"); l.append(document.createTextNode(label)); const i = dvEl("input", "dv-input"); i.value = value; i.placeholder = ph; i.oninput = () => { set(i.value); paintBacks(); }; l.append(i); return l; };
  function paint() {
    list.replaceChildren();
    rows.forEach((r, k) => {
      const card = dvEl("div", "whv-way");
      card.append(dvEl("div", "label", `Way in ${k + 1}`),
        field("Its name", r.title, k ? "Every year" : "Birthdays", (v) => { r.title = v; }),
        field("One is called", r.item, "birthday", (v) => { r.item = v; }),
        field("Several are called", r.items, "birthdays", (v) => { r.items = v; }));
      const acts = dvEl("div", "row");
      if (k > 0) acts.append(whvLink("Move up", () => { whvMove(rows, k, k - 1); paint(); }));
      if (k < rows.length - 1) acts.append(whvLink("Move down", () => { whvMove(rows, k, k + 1); paint(); }));
      acts.append(whvLink("Remove", () => { const id = rows[k].id; rows.splice(k, 1); pick.forEach((p, i) => { if (p === id) pick[i] = ""; }); paint(); }));
      card.append(acts); list.append(card);
    });
    const add = whvLink(rows.length ? "+ Add another way in" : "+ Add a way in", () => { rows.push({ id: `new-${++fresh}`, title: "", item: "", items: "" }); paint(); }, "add");
    list.append(add);
    paintBacks();
  }
  function paintBacks() {
    backs.replaceChildren();
    const named = rows.filter((r) => Whole.clean(r.title));
    if (named.length < 2) { backs.append(dvEl("p", "small muted", rows.length ? "Give at least two ways in a name. One alone isn't a choice, so it's left out." : "Most collections need none. Sections alone keep a collection in order.")); return; }
    backs.append(dvEl("div", "label", "Which way in holds each section"));
    secs.forEach((s, k) => {
      const l = dvEl("label", "edlabel"); l.append(document.createTextNode(s.title || "(a section with no heading)"));
      const sel = dvEl("select", "dv-input");
      named.forEach((r, i) => sel.append(new Option(Whole.clean(r.title), r.id, false, i === 0)));
      sel.value = named.some((r) => r.id === pick[k]) ? pick[k] : named[0].id; pick[k] = sel.value;
      sel.onchange = () => { pick[k] = sel.value; };
      l.append(sel); backs.append(l);
    });
  }
  paint();
  const ok = dvEl("button", "btn primary", "Save"), no = dvEl("button", "btn", "Cancel");
  ok.onclick = async () => {
    const named = rows.map((r) => Object.assign({}, r, { title: Whole.clean(r.title), item: Whole.clean(r.item), items: Whole.clean(r.items) })).filter((r) => r.title);
    const seen = new Set(); for (const r of named) { const k = r.title.toLowerCase(); if (seen.has(k)) { err.textContent = `Two ways in are called ${r.title}. Give each its own name.`; err.classList.remove("hidden"); return; } seen.add(k); }
    const n = whvCopy(), use = named.length > 1 ? named : [], ids = new Map();
    n.collection.doors = use.map((r, i) => { const id = /^new-/.test(r.id) ? `d-${i + 1}-${Whole.idFor(r.title)}`.slice(0, 30) : r.id; ids.set(r.id, id); return { id, title: r.title, item: r.item || "item", items: r.items || Whole.plural(r.item || "item") }; });
    n.collection.sections.forEach((s, k) => { const d = ids.get(pick[k]); if (d) s.door = d; else delete s.door; });
    ok.disabled = true; ok.textContent = "Saving…";
    const why = await whvSave(n);
    if (why) { err.textContent = why; err.classList.remove("hidden"); ok.disabled = false; ok.textContent = "Save"; return; }
    whv.edit = null; whvRender();
  };
  no.onclick = () => { whv.edit = null; whvRender(); };
  const row = dvEl("div", "edrow"); row.append(ok, no);
  box.append(list, backs, err, row);
}
function whvItemForm(box, k, j) {
  const secs = whvSecs(), s = secs[k], it = j >= 0 ? s.items[j] : null;
  const extra = [];
  if (it) {
    whvMoves(extra, s.items, j, (to) => { const n = whvCopy(); whv.returnItem=it.id; whvMove(n.collection.sections[k].items, j, to); whvDo(n); });
    extra.push(whvLink("Remove from the collection · keep recording and restore here", () => { const n = whvCopy();
      const [item] = n.collection.sections[k].items.splice(j, 1);
      const {items,...details} = s;
      (n.removedPlacements ||= []).push({k,j,item,section:s.title,details}); whvDo(n, () => (whv.edit = null)); }, "rm"));
  }
  whvForm(box, [
    { key: "title", label: "Its title", value: it ? it.title : "" },
    { key: "date", label: "Its date (2026-12-10, 2026-12 or 2026), shown in words", value: (it && it.date) || "" },
    { key: "sec", label: "Section", kind: "select", value: String(k), options: secs.map((x, i) => [String(i), x.title]) },
    { key: "tracks", label: "What it plays", kind: "recs", value: (it && it.tracks) || [] },
    { key: "note", label: "A note on its page (optional)", value: (it && it.note) || "" },
  ], (v) => {
    const t = Whole.clean(v.title); if (!t) return "Give it a title.";
    const d = Whole.clean(v.date); if (d && !Whole.DATE.test(d)) return `Write the date like 2026-12-10, not “${d}”.`;
    const n = whvCopy(), S = n.collection.sections, x = it ? S[k].items.splice(j, 1)[0] : { id: Whole.newId(n, "i") };
    x.title = t; if (d) x.date = d; else delete x.date; x.tracks = v.tracks;
    if (Whole.clean(v.note)) x.note = Whole.clean(v.note); else delete x.note;
    const to = S[+v.sec];
    if (it && +v.sec === k) to.items.splice(j, 0, x); else to.items.push(x);
    whv.returnItem=x.id;
    return whvSave(n);
  }, extra);
}

/* ---------- The library ---------- */
function whvLibrary(sh) {
  const c = WH.cart, lib = c.library || [];
  const sec = dvSection(sh, "Pages", false), rows = dvRows(sec);
  lib.forEach((p, k) => {
    const r = dvEl("div", "r"); r.append(dvEl("div", "k", String(k + 1)));
    const v = dvEl("div", "v"); r.append(v);
    if (whv.edit === p.id) { const b = dvEl("div", "rbox"); v.append(b); whvPageForm(b, k); rows.append(r); return; }
    v.append(dvEl("b", "", p.title)); if (p.cue) v.append(dvEl("div", "rdv-says", "With First letters, for learning it by heart."));
    const e = dvEl("a", "e", "Edit"); e.onclick = () => { whv.edit = p.id; whvRender(); }; r.append(e);
    rows.append(r);
  });
  if (whv.edit === "new-page") { const r = dvEl("div", "r"); r.style.gridTemplateColumns = "1fr"; const b = dvEl("div", "rbox"); r.append(b); whvPageForm(b, -1); rows.append(r); }
  else { if (!lib.length) { const r = dvEl("div", "r"); r.append(dvEl("span", "none", "No pages yet.")); rows.append(r); } whvAdd(sec, "+ Add a page", "new-page"); }
}
function whvPageForm(box, k) {
  const c = WH.cart, p = k >= 0 ? c.library[k] : null, L = W.library || "Library";
  const after = [];
  if (p) {
    whvMoves(after, c.library, k, (to) => { const n = whvCopy(); whvMove(n.library, k, to); whvDo(n); });
    after.push(whvLink("Remove", () => { const n = whvCopy(); n.library.splice(k, 1); whvDo(n, () => (whv.edit = null)); }, "rm"));
  }
  const cueBox = dvEl("label", "dv-check"), cue = dvEl("input"); cue.type = "checkbox"; cue.checked = !!(p && p.cue);
  cueBox.append(cue, document.createTextNode(" Offer First letters: each set-apart passage shown by the first letter of each word, to learn it by heart"));
  pageEditor(box, { name: p ? p.title : "", blocks: p ? p.blocks : [{ t: "p", text: "" }], full: true, nameLabel: `Its name, as the ${L} tab shows it`,
    links: (c.library || []).filter((x) => !p || x.id !== p.id).map((x) => ["library:" + x.id, x.title]), extra: [cueBox], after,
    cancel: () => { whv.edit = null; whvRender(); },
    save: async ({ name, blocks }) => {
      const n = whvCopy(), pg = p ? n.library[k] : { id: Whole.newId(n, "p") };
      pg.title = name; pg.blocks = blocks; if (cue.checked) pg.cue = true; else delete pg.cue;
      if (!p) n.library = (n.library || []).concat(pg);
      const why = await whvSave(n); if (!why) { whv.edit = null; whvRender(); } return why;
    } });
}

/* ---------- Recordings: every one filed, and where each is heard ---------- */
function importedAudio(r){
  const b=dvEl("button","btn small","Preview "+r.title);
  b.onclick=()=>{
    const file=WH.files?.[r.id]?.f;if(!file)return toast("Missing audio: "+r.title);
    const a=new Audio(URL.createObjectURL(file));a.controls=true;a.setAttribute("aria-label",r.title);
    b.replaceWith(a);a.play().catch(()=>toast("Use the audio controls to preview."));
    a.onended=()=>{URL.revokeObjectURL(a.src);a.replaceWith(b);};
  };return b;
}
function whvRecordings(sh) {
  const c = WH.cart, recs = c.recordings || [];
  if (!c.importedEdition) {
    const planned = dvSection(sh, "Still to record", true);
    if (!voList(planned, true)) planned.append(dvEl("p", "meta", "Read something aloud here, from words you wrote or freely."));
    whvAddGo(planned, "+ Record something new", () => voForm());
  }
  const sec = dvSection(sh, "Recorded", true), rows = dvRows(sec);
  if (!recs.some((r) => !r.draft)) { const r = dvEl("div", "r"); r.append(dvEl("span", "none", "Nothing recorded or filed yet.")); rows.append(r); }
  for (const r0 of recs) {
    if (r0.draft) continue;
    const r = dvEl("div", "r"); r.append(dvEl("div", "k", r0.date ? whWhen(r0.date) : "No date"));
    const v = dvEl("div", "v"); r.append(v);
    if (whv.edit === r0.id) {
      const b = dvEl("div", "rbox"); v.append(b);
      whvForm(b, [
        { key: "title", label: "Its title (in the MP3 and as a track title)", value: r0.title },
        { key: "date", label: "Recorded (2026-12-10, 2026-12 or 2026)", value: r0.date || "" },
      ], (x) => {
        const t = Whole.clean(x.title); if (!t) return "Give it a title.";
        const d = Whole.clean(x.date); if (d && !Whole.DATE.test(d)) return `Write the date like 2026-12-10, not “${d}”.`;
        const n = whvCopy(), rr = n.recordings.find((q) => q.id === r0.id); rr.title = t; if (d) rr.date = d; else delete rr.date; return whvSave(n);
      });
      rows.append(r); continue;
    }
    v.append(dvEl("b", "", r0.title));
    if(r0.imported)v.append(importedAudio(r0));
    const used = Whole.usedBy(c, r0.id), fin = WH.log && whIsDone(r0);
    v.append(dvEl("div", "rdv-says" + (used.length ? "" : " rdv-warn"), [used.length ? `Heard in ${used.map((u) => (u.kind === "item" ? `${u.section} › ${u.title}` : u.title)).join("; ")}.` : "Not on the path or in the collection, so it isn't packed.", fin ? "Finished." : "", r0.file].filter(Boolean).join(" ")));
    if (!used.length) { const a = whvLink("Put it in the collection", () => {
      const n = whvCopy(), sec2 = Whole.yearOf(r0.date) || "Undated";
      n.collection = Object.assign({ word: "Recordings", sections: [] }, n.collection);
      let s = n.collection.sections.find((x) => x.title === sec2); if (!s) { s = { title: sec2, items: [] }; n.collection.sections.push(s); }
      const it = { id: Whole.newId(n, "i"), title: r0.title, tracks: [r0.id] }; if (r0.date) it.date = r0.date; s.items.unshift(it); whvDo(n);
    }); v.append(a); }
    if (!c.importedEdition && (r0.how === "voice" || r0.how === "desk")) { const again = whvLink("Record it again", () => voOpen(r0.id)); again.style.marginRight = "14px"; v.append(again); }
    const e = dvEl("a", "e", "Edit"); e.onclick = () => { whv.edit = r0.id; whvRender(); }; r.append(e);
    rows.append(r);
  }
  if(c.importedEdition)return;
  const add = dvEl("a", "add", "+ File one from the Inbox");
  add.onclick = () => { WH.back = "whole"; openInbox(); };
  sec.append(add);
}
