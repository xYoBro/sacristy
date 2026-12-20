/* ---------- Sort, in the Inbox: an LLM proposes where each recording goes, and nothing moves until you say ----------
   The card at the top of the Inbox copies a prompt (sort.js), takes the LLM's whole answer back, and checks it. Each
   recording's row then shows what was proposed for it: a cartridge and section, or new cartridge, a title; or parts by
   time for one that holds several things. File them files the whole ones, making any new cartridge first and writing
   any brief a cartridge lacked. A split one has its own steps on its row: Find the pauses (each cut moves to the
   longest pause near it, and can be heard either side), then Split it: every stretch becomes a lossless FLAC piece,
   read back and checked to make the original sample for sample, before any piece is filed. Left-out stretches go to
   Inbox › Left out, the original to Inbox › Filed. Without an LLM, File it… on each row is all of sorting. */
const SO = { answer: "", mixed: {}, keep: new Set(), cuts: {}, dec: null, res: null, carts: null, loaded: false };
const soKey = "sort:answer";

// Every cartridge in Sources, for the prompt: the one-file ones take recordings; the others are named so an LLM
// doesn't start a second one by the same name.
async function soCarts(lib) {
  const out = [];
  for (const h of await cartridgesIn(await lib.getDirectoryHandle("Sources"))) {
    let c = null; try { c = JSON.parse(new TextDecoder().decode(new Uint8Array(await (await (await h.getFileHandle("cartridge.json")).getFile()).arrayBuffer()))); } catch (e) { continue; }
    if (!Whole.is(c)) { out.push({ title: c.title || h.name, made: "other" }); continue; }
    const steps = (c.steps || []).length, w = c.words || {}, secs = (c.collection && c.collection.sections) || [];
    const way = steps ? `${c.pace === "daily" ? "one a day" : "at their own pace"}, in order (${steps} ${steps === 1 ? w.step || "step" : w.steps || "steps"})${secs.length ? ", with a collection beside it" : ""}` : "an open collection, any order";
    out.push({ title: c.title, made: "recordings", shelf: c.shelf, brief: c.brief, way, h, c, sections: secs.map((s) => ({ title: s.title, latest: (s.items || []).slice(0, 3).map((i) => i.title) })) });
  }
  return out;
}
async function soLines(x) {   // its words, read from the text file beside it
  if (!x.words) return [];
  try { return Listen.read(new TextDecoder().decode(new Uint8Array(await (await x.words.getFile()).arrayBuffer()))); } catch (e) { return []; }
}
const soRec = (x) => ({ id: x.path, name: x.path, path: x.path, date: whDefaults(x).date, seconds: x.seconds || null });

/* ---------- the card ---------- */
// A proposal belongs to one folder and one set of recordings. Filing some
// can leave a reviewed split pending. Never apply it to new arrivals.
function saveSortDraft(){
  const data=SO.answer ? {answer:SO.answer, lib:state.lib, files:SO.files, keep:[...SO.keep]} : null;
  SO.write=(SO.write||Promise.resolve()).then(()=>kv.set(soKey,data)).catch(()=>{});
}
function suspendSort(){
  clearTimeout(SO._t);
  ++soVersion;
  SO.res=null; SO.carts=null;
  $("ibsFile").classList.add("hidden");
  $("ibsCheck").textContent="";
  $("ibsAnswer").disabled=true;
}
async function soPaint(L, carts) {
  const box = $("ibSort"); if (!box) return;
  SO.wcarts = carts;
  const lib=state.lib;
  const saved=SO.loaded ? {lib:SO.lib,files:SO.files,answer:SO.answer,keep:[...SO.keep]} : await kv.get(soKey).catch(()=>null);
  const same=saved?.lib && (saved.lib===lib || await lib.isSameEntry?.(saved.lib).catch(()=>false));
  if(L!==WH.inbox || state.screen!=="inbox" || lib!==state.lib)return;
  const files=L.recs.map(x=>JSON.stringify([x.path,x.size,x.mtime,x.wordsName]));
  const previous=new Set(saved?.files||[]);
  const valid=same && files.length && files.every(f=>previous.has(f)) && (files.length===previous.size || !!L.afterFiling);
  SO.files=files;SO.loaded=true;SO.lib=lib;
  SO.answer=valid ? saved.answer : "";
  SO.keep=new Set(valid ? saved.keep : []);
  if(!valid){SO.mixed={};SO.cuts={};if(saved?.answer)saveSortDraft();}
  else if(files.length!==previous.size)saveSortDraft();
  $("ibsAnswer").value=SO.answer;
  $("ibsAnswer").disabled=false;
  $("ibsClear").classList.toggle("hidden",!SO.answer.trim());
  ++soVersion;
  $("ibsCopy").disabled = false;
  $("ibsPrompt").removeAttribute("aria-busy");
  $("ibsPrompt").value = "";
  box.classList.toggle("hidden", !L.recs.length);
  if (!L.recs.length) return;
  let destinations;
  try { destinations = await soCarts(state.lib); } catch (e) { destinations = carts.map(({ h, c }) => ({ title: c.title, made: "recordings", h, c })); }
  if (WH.inbox !== L || state.screen !== "inbox") return;
  SO.carts = destinations;
  const none = L.recs.filter((x) => !x.words).length;
  $("ibsLine").textContent = "Check filenames and transcripts before sharing with an LLM. Paste its answer below to review before filing." +
    (none ? ` ${none === 1 ? "One recording has" : `${fmtN(none)} recordings have`} no words yet. Only the filename will guide sorting for ${none === 1 ? "it" : "those recordings"}.` : "");
  if ($("ibsSee").open) soPrepare();
  soCheck();
}
// Reads the answer against what's in the Inbox now, and paints each row's proposal.
function soCheck() {
  const L = WH.inbox; if (!L || !SO.carts) return;
  const recs = L.recs.map(soRec), ctx = { recs, carts: SO.carts };
  const text = $("ibsAnswer").value;
  const say = $("ibsCheck"), file = $("ibsFile"), clear = $("ibsClear");
  clear.classList.toggle("hidden", !text.trim());
  for (const x of L.recs) { const p = x.row && x.row.querySelector(".ib-prop"); if (p) p.remove(); }
  if (!text.trim()) { SO.res = null; say.textContent = ""; say.className = "small"; file.classList.add("hidden"); return; }
  const res = Sort.check(text, ctx);
  // a mixed one with its own answer pasted back: that answer stands for it
  for (const c of res.cards) {
    const m = SO.mixed[c.rec.path];
    if (c.kind !== "mixed" || !m || !m.trim()) continue;
    const r2 = Sort.check(m, { recs: [c.rec], carts: SO.carts }), c2 = r2.cards[0];
    if (c2.kind !== "none") { c2.fromMixed = c.what; Object.assign(c, c2); for (const n of r2.carts.new) if (!res.carts.new.some((k) => Sort.key(k.title) === Sort.key(n.title))) res.carts.new.push(n); res.carts.briefs.push(...r2.carts.briefs.filter((b) => !res.carts.briefs.some((k) => k.title === b.title))); }
  }
  SO.res = res;
  const n = (k) => res.cards.filter((c) => c.kind === k && !SO.keep.has(c.rec.path)).length;
  const whole = n("whole"), split = n("split"), mixed = n("mixed"), bad = n("bad") + n("none"), kept = res.cards.filter((c) => c.kind === "keep" || SO.keep.has(c.rec.path)).length;
  const parts = [];
  if (whole) parts.push(`${fmtN(whole)} to file`);
  if (split) parts.push(`${split} to split (on ${split === 1 ? "its" : "their"} own card${split === 1 ? "" : "s"})`);
  if (mixed) parts.push(`${mixed} that ${mixed === 1 ? "holds" : "hold"} several things and ${mixed === 1 ? "needs its" : "need their"} whole words asked about`);
  if (kept) parts.push(`${kept} kept in the Inbox`);
  if (bad) parts.push(`${bad} the answer couldn't place`);
  let line = parts.length ? parts.join(", ") + "." : "Nothing in the answer matches what's in the Inbox now.";
  const fresh = res.carts.new.filter((k) => res.cards.some((c) => !SO.keep.has(c.rec.path) && (c.kind === "whole" ? c.to.isNew && Sort.key(c.to.cart) === Sort.key(k.title) : c.kind === "split" && c.parts.some((p) => p.isNew && Sort.key(p.cart) === Sort.key(k.title)))));
  for (const k of fresh) line += `\nNew cartridge: ${k.title}, ${k.shelf ? `on the ${k.shelf} shelf` : "on no shelf"}${k.guessedShelf ? " (the answer named no shelf)" : ""}. For ${k.brief.for || "?"}; ${k.brief.why || "?"}; ${k.brief.way || "?"}.`;
  for (const b of res.carts.briefs) line += `\n${b.title} gets the brief it didn't have: for ${b.brief.for || "?"}; ${b.brief.why || "?"}; ${b.brief.way || "?"}.`;
  for (const t of res.notes) line += "\n" + t;
  say.textContent = line; say.className = "small " + (whole || split ? "ok" : bad ? "bad" : "");
  // Show the exact decisions next to the commit button, including the option to decline.
  for(const c of res.cards){
    if(c.kind!=="whole")continue;
    const path=c.rec.path, keep=SO.keep.has(path);
    const row=soEl("div","row"), toggle=soEl("button","btn small",keep?"Include":"Keep in Inbox");
    toggle.setAttribute("aria-label",toggle.textContent+" · "+path);
    toggle.onclick=()=>{
      if(keep)SO.keep.delete(path);else SO.keep.add(path);
      saveSortDraft();soCheck();
      [...say.querySelectorAll("button")].find(b=>b.dataset.path===path)?.focus();
    };
    toggle.dataset.path=path;
    row.append(soEl("span","",path+(keep?" · stays in Inbox":" → "+c.to.cart+" › "+c.to.section+" · “"+c.title+"”")),toggle);
    say.append(row);
  }
  file.classList.toggle("hidden", !whole);
  file.textContent = whole === 1 ? "File it" : `File all ${fmtN(whole)}`;
  for (const c of res.cards) { const x = L.recs.find((r) => r.path === c.rec.path); if (x && x.row) x.row.querySelector(".ib-top").after(soProp(x, c)); }
}
const soEl = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
const soTo = (cart, section, isNew) => `➜ ${cart} › ${section}${isNew ? "  (new cartridge)" : ""}`;
function soProp(x, c) {
  const d = soEl("div", "ib-prop"), keep = SO.keep.has(x.path), btns = soEl("div", "row");
  const keepBtn = soEl("button", "btn small", keep ? "Sort this one too" : "Keep for later");
  keepBtn.onclick = () => { if (keep) SO.keep.delete(x.path); else SO.keep.add(x.path); saveSortDraft(); soCheck(); };
  const change = soEl("button", "btn small", "Change");
  if (c.kind === "whole") {
    d.append(soEl("div", "ib-to", soTo(c.to.cart, c.to.section, c.to.isNew)), soEl("div", "ib-as", `as “${c.title}”, ${whWhen(c.date) || "no date"}`));
    if (c.why) d.append(soEl("div", "ib-why", c.why));
    change.onclick = () => { SO.keep.add(x.path); saveSortDraft(); soCheck(); whFileForm(x.row, x, SO.wcarts || [], { title: c.title, date: c.date, section: c.to.section, cart: c.to.cart }); };
    btns.append(change, keepBtn);
  } else if (c.kind === "split") {
    d.append(soEl("div", "ib-to", c.fromMixed ? `Holds several things (${c.fromMixed}), so it's split:` : "Holds several things, so it's split:"));
    const cuts = SO.cuts[x.path];
    c.parts.forEach((p, k) => {
      const line = soEl("div", "ib-part");
      const span = `${Sort.clock(k && cuts ? cuts[k - 1].at : p.from)} to ${p.to === Infinity ? "the end" : Sort.clock(cuts && cuts[k] ? cuts[k].at : p.to)}`;
      line.textContent = p.leave ? `${span}: left out, to Inbox › Left out` : `${span}: ${soTo(p.cart, p.section, p.isNew)}, as “${p.title}”`;
      d.append(line);
      if (k + 1 < c.parts.length && cuts) d.append(soCutRow(x, c, k));
    });
    if (c.why) d.append(soEl("div", "ib-why", c.why));
    const go = soEl("button", "btn primary small", cuts ? "Split it and file the parts" : "Find the pauses");
    go.onclick = () => (cuts ? soSplit(x, c, go) : soFind(x, c, go));
    btns.append(go, keepBtn);
    d.append(soEl("div", "ib-why", cuts ? "Each cut is in the longest pause near where the LLM put it. Hear five seconds either side, and move one if it's wrong. Every piece is lossless, and they're checked to make the original, sample for sample, before anything moves." : "First Sacristan finds the pause nearest each cut, so no cut falls in a word."));
  } else if (c.kind === "mixed") {
    d.append(soEl("div", "ib-to", `Holds several things${c.what ? `: ${c.what}` : ""}.`), soEl("div", "ib-why", "To split it, the LLM needs all its words. Copy this prompt into the same chat, then paste its answer here."));
    const cp = soEl("button", "btn small primary", "Copy its whole words");
    const ta = soEl("textarea", "ib-mix"); ta.rows = 4; ta.placeholder = "Paste the answer about this one recording here."; ta.value = SO.mixed[x.path] || "";
    ta.oninput = () => { SO.mixed[x.path] = ta.value; clearTimeout(ta._t); ta._t = setTimeout(soCheck, 250); };
    cp.onclick = async () => soCopy(Sort.splitPrompt({ rec: Object.assign(soRec(x), { lines: await soLines(x) }), carts: SO.carts, what: c.what }));
    d.append(ta); btns.append(cp, keepBtn);
  } else if (c.kind === "keep") {
    d.append(soEl("div", "ib-to", "Stays in the Inbox."), soEl("div", "ib-why", c.why || "The LLM couldn't tell where it goes."));
  } else {
    d.classList.add("bad");
    d.append(soEl("div", "ib-to", c.kind === "none" ? "The answer doesn't mention this one." : "The answer can't be used for this one:"));
    for (const p of c.problems) d.append(soEl("div", "ib-why", p));
    d.append(soEl("div", "ib-why", "File it by hand with File it…, or ask the LLM again."));
  }
  if (keep && c.kind !== "keep") { d.classList.add("kept"); d.prepend(soEl("div", "ib-why", "Kept in the Inbox for now: File them leaves it.")); }
  if (c.kind !== "bad" && c.kind !== "none" && c.problems && c.problems.length) for (const p of c.problems) d.append(soEl("div", "ib-why warn", p));
  if (btns.children.length) d.append(btns);
  return d;
}
async function soCopy(text) {
  $("ibsPrompt").value = text;
  try { await navigator.clipboard.writeText(text); toast("Copied. Paste it into Claude or any LLM, then paste its whole answer back here."); }
  catch (e) { const det = $("ibsSee"); det.open = true; $("ibsPrompt").focus(); $("ibsPrompt").select(); toast("Press ⌘C to copy the prompt, then paste it into an LLM."); }
}
let soVersion = 0;
async function soPrepare(copy = false) {
  const L = WH.inbox, carts = SO.carts, view = $("ibsPrompt"), version = ++soVersion;
  if (!L?.recs.length || !carts) { view.value = "Open a library with Inbox recordings first."; return; }
  view.value = "Preparing prompt…";
  view.setAttribute("aria-busy","true");
  $("ibsCopy").disabled = true;
  try {
    const recs = [];
    for (const x of L.recs) recs.push(Object.assign(soRec(x), { lines: await soLines(x) }));
    if (version !== soVersion || L !== WH.inbox || carts !== SO.carts) return;
    view.value = Sort.prompt({ recs, carts });
    if (copy) await soCopy(view.value);
  } catch (e) {
    view.value = "Could not prepare the prompt. Reopen the Inbox and try again.";
    $("ibsSee").open = true;
    toast(view.value);
  } finally {
    if (version === soVersion) { view.removeAttribute("aria-busy"); $("ibsCopy").disabled = false; }
  }
}
$("ibsSee").ontoggle = () => { if ($("ibsSee").open && !$("ibsPrompt").value) soPrepare(); };
$("ibsCopy").onclick = () => soPrepare(true);
$("ibsAnswer").oninput = () => { SO.answer = $("ibsAnswer").value; SO.res=null; $("ibsFile").classList.add("hidden"); saveSortDraft(); clearTimeout(SO._t); SO._t = setTimeout(soCheck, 250); };
$("ibsClear").onclick = () => { $("ibsAnswer").value = SO.answer = ""; SO.mixed = {}; SO.cuts = {}; SO.keep.clear(); saveSortDraft(); soCheck(); };

/* ---------- making what an answer needs: a new cartridge, a brief ---------- */
async function soCartFor(title) {   // { h, c } for a cartridge in this answer: one you have, or made now
  const k = Sort.key(title), have = (SO.carts || []).find((c) => c.made === "recordings" && Sort.key(c.title) === k);
  if (have) { const fresh = JSON.parse(new TextDecoder().decode(new Uint8Array(await (await (await have.h.getFileHandle("cartridge.json")).getFile()).arrayBuffer()))); return { h: have.h, c: fresh }; }
  const n = SO.res.carts.new.find((c) => Sort.key(c.title) === k);
  if (!n) throw new Error(`${title} isn't a cartridge you have.`);
  const made = await whMakeRecordings(state.lib, n);
  SO.carts.push({ title: made.c.title, made: "recordings", shelf: made.c.shelf, brief: made.c.brief, h: made.h, c: made.c, sections: [] });
  return made;
}
async function soBriefs(todo) {   // the briefs a cartridge didn't have: written once, never over one you wrote
  let n = 0;
  for (const b of SO.res.carts.briefs) {
    if(todo && !todo.some(c=>c.to.cart===b.title))continue;
    const cc = await soCartFor(b.title), old = cc.c.brief || {};
    if (Whole.clean(old.for) || Whole.clean(old.why) || Whole.clean(old.way)) continue;
    const next = JSON.parse(JSON.stringify(cc.c)); next.brief = { for: Whole.clean(b.brief.for), why: Whole.clean(b.brief.why), way: Whole.clean(b.brief.way) };
    const why = await whWrite(next, cc.h); if (why) throw new Error(why);
    const s = SO.carts.find((c) => c.h === cc.h); if (s) s.brief = next.brief;
    n++;
  }
  return n;
}

/* ---------- File them: every whole one, in order ---------- */
$("ibsFile").onclick = async () => {
  if (!SO.res) return;
  if(state.busy)return whIbResult("Another action is still running. Try filing again when it finishes.","warn");
  const todo = SO.res.cards.filter((c) => c.kind === "whole" && !SO.keep.has(c.rec.path));
  if (!todo.length) return;
  state.busy = true; const b = $("ibsFile"); b.disabled = true; b.textContent="Filing…";
  const locked = [...$("ibSort").querySelectorAll("button:not(:disabled),textarea:not(:disabled)"), ...$("ibList").querySelectorAll(".ib-prop button:not(:disabled)")];
  for(const el of locked)el.disabled=true;
  const done = [], into = new Map(), notes = []; let k = 0, briefs = 0;
  try {
    briefs = await soBriefs(todo);
    for (const c of todo) {
      b.textContent = `Filing ${++k} of ${todo.length}…`;
      const x = WH.inbox.recs.find((r) => r.path === c.rec.path); if (!x) continue;
      const cc = await soCartFor(c.to.cart);
      const out = await whFile(x, cc, { title: c.title, date: c.date, section: c.to.section });
      done.push(out.rec.title); into.set(cc.h.name, cc); if (out.note) notes.push(out.note.trim());
    }
    const first = [...into.values()][0];
    await whInboxPaint({ text: `Filed ${done.length === 1 ? `“${done[0]}”` : `all ${done.length}`} in ${[...into.values()].map((q) => q.c.title).join(", ")}. ` +
      `${done.length === 1 ? "The original is" : "The originals are"} in Inbox › Filed.${briefs ? ` ${briefs === 1 ? "A cartridge got its brief" : `${briefs} cartridges got their briefs`}.` : ""}${notes.length ? " " + notes.join(" ") : ""}`, cls: "good", open: into.size === 1 ? first : null });
  } catch (e) {
    await whInboxPaint({ text: `${done.length ? `${done.length} filed. ` : ""}Then this stopped it: ${e.message || e} What's filed stays filed; the rest is still in the Inbox.`, cls: "bad" });
  } finally { state.busy = false; b.disabled = false; for(const el of locked)el.disabled=false; }
};

/* ---------- a split: the pauses, then lossless pieces ---------- */
async function soDecode(x) {   // every channel, at the rate it was made at; one recording kept at a time
  if (SO.dec && SO.dec.path === x.path) return SO.dec;
  SO.dec = null;
  const u8 = new Uint8Array(await (await x.handle.getFile()).arrayBuffer()), sr = Sort.rateOf(u8) || 48000;
  let chans = null;
  try { const buf = await new OfflineAudioContext(1, 1, sr).decodeAudioData(u8.slice().buffer); chans = []; for (let c = 0; c < buf.numberOfChannels; c++) chans.push(buf.getChannelData(c)); }
  catch (e) {
    // Apple Lossless (Voice Memos): Sacristan reads it itself, every channel
    const r = await Media.open(await x.handle.getFile()).catch(() => null);
    if (r && r.everyChannel && r.seconds <= SO_LONGEST) { chans = await r.everyChannel().catch(() => null); if (chans) return soKeep(x, chans, r.sampleRate); }
    throw new Error(r && r.seconds > SO_LONGEST ? "It's too long to split here." : "Sacristan can't open this one whole. If it's very long, it may be too big to split here; if it's from Voice Memos, double-click Make readable copies (Sacristy repo › tools) and try again.");
  }
  return soKeep(x, chans, sr);
}
function soKeep(x, chans, sr) {
  let mono = chans[0];
  if (chans.length > 1) { mono = new Float32Array(chans[0].length); for (const ch of chans) for (let i = 0; i < mono.length; i++) mono[i] += ch[i] / chans.length; }
  SO.dec = { path: x.path, chans, sr, L: Sort.levels(mono, sr), seconds: chans[0].length / sr };
  return SO.dec;
}
const SO_LONGEST = 3 * 3600;   // seconds of sound a split holds in memory at once; past it, the tab could run out
async function soFind(x, c, btn) {
  if (state.busy) return;
  if (x.seconds > SO_LONGEST) { whIbResult(`“${x.name}” is over three hours long, too long to split here. File it whole with File it… for now.`, "bad"); return; } state.busy = true; btn.disabled = true; btn.textContent = "Listening for the pauses…";
  try {
    const D = await soDecode(x);
    SO.cuts[x.path] = c.parts.slice(1).map((p) => Object.assign({ want: p.from }, Sort.snap(D.L, D.sr, p.from)));
    soCheck();
  } catch (e) { whIbResult(e.message || String(e), "bad"); btn.disabled = false; btn.textContent = "Find the pauses"; }
  finally { state.busy = false; }
}
function soCutRow(x, c, k) {
  const cut = SO.cuts[x.path][k], row = soEl("div", "ib-cut");
  row.append(soEl("span", "", cut.found ? `Cut at ${Sort.clock(cut.at)}, in a pause of ${cut.pause.toFixed(1)} s` : `Cut at ${Sort.clock(cut.at)}: no clear pause near it, so listen closely`));
  const hear = soEl("button", "btn small", "▶ Hear it");
  hear.onclick = () => soHear(x, cut.at, hear);
  const move = soEl("input", "nc-in ib-move"); move.value = Sort.clock(cut.at); move.title = "Move the cut: a time like 1:18:40";
  move.onchange = () => {
    const t = Sort.time(move.value), D = SO.dec, prev = k ? SO.cuts[x.path][k - 1].at : 0, next = SO.cuts[x.path][k + 1] ? SO.cuts[x.path][k + 1].at : D ? D.seconds : Infinity;
    if (t == null || !isFinite(t) || t <= prev + 1 || t >= next - 1) { toast(`Write a time between ${Sort.clock(prev)} and ${Sort.clock(next)}, like 1:18:40.`); move.value = Sort.clock(cut.at); return; }
    Object.assign(cut, D ? Sort.snap(D.L, D.sr, t, 1.5) : { at: t, pause: 0, found: false }); soCheck();
  };
  row.append(hear, move);
  return row;
}
let soAu = null;
async function soHear(x, at, btn) {   // five seconds either side of a cut
  if (soAu) { soAu.pause(); const b = soAu._btn; soAu = null; if (b) b.textContent = "▶ Hear it"; if (b === btn) return; }
  const a = new Audio(URL.createObjectURL(await x.handle.getFile())); soAu = a; a._btn = btn; btn.textContent = "■ Stop";
  const end = at + 5, stop = () => { if (soAu === a) { a.pause(); soAu = null; btn.textContent = "▶ Hear it"; } };
  a.ontimeupdate = () => { if (a.currentTime >= end) stop(); };
  a.onended = stop;
  a.onloadedmetadata = () => { a.currentTime = Math.max(0, at - 5); };
  a.play().catch(stop);
}
const soStamp = (s) => (s === Infinity ? "end" : Sort.clock(s).replace(/:/g, "."));
async function soSplit(x, c, btn) {
  if (state.busy) return; state.busy = true; btn.disabled = true;
  const say = (t) => { btn.textContent = t; };
  const filed = [];
  try {
    const D = await soDecode(x), cuts = SO.cuts[x.path], cutAt = cuts.map((q) => Math.round(q.at * D.sr));
    const bounds = [0, ...cuts.map((q) => q.at), Infinity];
    // one piece at a time: made, read back as Chrome reads it, and checked against its stretch of the original, sample
    // for sample; laid end to end they're the whole of it. If any differs, nothing moves.
    const at = Sort.bounds(D.chans, cutAt), bytes = [];
    if (at.length - 1 !== c.parts.length) throw new Error("A cut is at the very start or end of the recording. Move it, then split again.");
    for (let k = 0; k + 1 < at.length; k++) {
      say(`Making piece ${k + 1} of ${at.length - 1}…`); await new Promise((r) => setTimeout(r, 0));
      const u = Lib.encodeFlac(Sort.piece(D.chans, at[k], at[k + 1]), D.sr);
      const b = await new OfflineAudioContext(1, 1, D.sr).decodeAudioData(u.slice().buffer), back = [];
      for (let i = 0; i < b.numberOfChannels; i++) back.push(b.getChannelData(i));
      const wrong = Sort.sameAt(D.chans, at[k], at[k + 1], back, k + 1);
      if (wrong) throw new Error(`The pieces didn't check out (${wrong}), so nothing was moved.`);
      bytes.push(u);
    }
    const lines = await soLines(x), day = Whole.isoDay(Date.now()), base = x.name.replace(/\.[^.]+$/, "");
    const wordsOf = (k, name) => {
      if (!x.words) return null;
      const ls = Sort.wordsOf(lines, bounds[k], bounds[k + 1], k === 0);
      return new Blob([`Words of "${name}", written down by Sacristan on ${day}, cut from "${x.name}" at ${Sort.clock(bounds[k])}.\nNames may be spelled wrong. Correct anything here by hand; Sacristan never writes over this file.\n\n` +
        (ls.length ? ls.map((l) => (l.t == null ? l.text : `[${Listen.clock(l.t)}] ${l.text}`)).join("\n") : "(No words were heard in it.)") + "\n"], { type: "text/plain" });
    };
    // left out first (they stay in the Inbox), then each part into its cartridge, then the original to Filed
    const lo = await WH.inbox.ib.getDirectoryHandle("Left out", { create: true });
    for (let k = 0; k < c.parts.length; k++) if (c.parts[k].leave) {
      const name = await whFreeName(lo, `${base} (left out, ${soStamp(bounds[k])} to ${soStamp(bounds[k + 1])}).flac`);
      say(`Putting aside what's left out…`);
      await whCopy(new Blob([bytes[k]], { type: "audio/flac" }), lo, name);
      const w = wordsOf(k, name); if (w) await whCopy(w, lo, Listen.wordsName(name));
    }
    for (let k = 0; k < c.parts.length; k++) {
      const p = c.parts[k]; if (p.leave) continue;
      say(`Filing part ${filed.length + 1}…`);
      const cc = await soCartFor(p.cart);
      filed.push(await soFilePiece(cc, { blob: new Blob([bytes[k]], { type: "audio/flac" }), title: p.title, date: c.date, section: p.section,
        from: `Inbox/${x.path}`, cut: { from: Math.round(bounds[k] * 1000) / 1000, to: bounds[k + 1] === Infinity ? null : Math.round(bounds[k + 1] * 1000) / 1000 }, words: (n) => wordsOf(k, n) }));
    }
    await soBriefs();
    const note = await whToFiled(x, await x.handle.getFile(), !!x.words);
    SO.dec = null; delete SO.cuts[x.path];
    const left = c.parts.filter((p) => p.leave).length;
    await whInboxPaint({ text: `Split “${x.name}” into ${c.parts.length} lossless pieces, checked against the original sample for sample. Filed ${filed.map((f) => `“${f.title}” in ${f.cart}`).join(", ")}.` +
      `${left ? ` ${left === 1 ? "The part left out is" : `The ${left} parts left out are`} in Inbox › Left out, yours to keep or delete.` : ""} The original is in Inbox › Filed.${note}`, cls: "good" });
  } catch (e) {
    await whInboxPaint({ text: `${filed.length ? `${filed.length} ${filed.length === 1 ? "part was" : "parts were"} filed (${filed.map((f) => `“${f.title}”`).join(", ")}), then this stopped it: ` : ""}${e.message || e}${filed.length ? " The original is still in the Inbox: don't split it again, file what's missing by hand from Inbox › Left out or ask me." : ""}`, cls: "bad" });
  } finally { state.busy = false; }
}
// One piece into its cartridge, as filing a recording does: copied in and read back, its words beside it, then the
// cartridge file saved. The piece remembers where it was cut from, so it can be cut again later.
async function soFilePiece(cc, { blob, title, date, section, from, cut, words }) {
  const root = cc.h, fresh = JSON.parse(new TextDecoder().decode(new Uint8Array(await (await (await root.getFileHandle("cartridge.json")).getFile()).arrayBuffer())));
  const { cart, rec } = Whole.file(fresh, { title, date, section, ext: "flac", from });
  rec.cut = cut; cart.recordings[cart.recordings.length - 1].cut = cut;
  const parts = rec.file.split("/"), name = parts.pop();
  let d = root; for (const p of parts) d = await d.getDirectoryHandle(p, { create: true });
  await whCopy(blob, d, name);
  const w = words(name); if (w) await whCopy(w, d, Listen.wordsName(name));
  const why = await whWrite(cart, root); if (why) throw new Error(why);
  cc.c = cart; if (state.whole && state.root && state.root.name === root.name) whUse(cart);
  return { title: rec.title, cart: cart.title };
}
