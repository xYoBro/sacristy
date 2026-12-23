/* ---------- a new recording, spoken here, in a cartridge held in one file ----------
   A recording still to be made has its place in the cartridge already (Whole.draft): its title, where it's heard and,
   if there are any, its words. It's read aloud on the same Record screen as a script's, a part at a time (parts are
   cut from the words, Whole.parts), with the same mic checks, room tone, takes and signed record. With no words it's
   one part: speak freely.
   Once every part has a kept take, they're joined into one lossless file, Recordings/<section>/<date title>.flac,
   with the room's own quiet between them, and from then on it's a recording like any other: Finish cleans it once.
   The takes stay in takes/<id>. Recording it again makes a new file and keeps the one before. */
const VO = { gapS: 0.9, fadeS: 0.012 };
const voMark = (text) => Finish.crcEnd(Finish.crc32(new TextEncoder().encode(String(text || "")))).toString(16);
// The recording, set out as a step the Record screen can show.
function voDay(r, words = r.words || "") {
  const parts = Whole.parts(words), items = [];
  (parts.length ? parts : [null]).forEach((lines, k) => {
    if (k) items.push({ t: "silence", s: VO.gapS });
    const ls = (lines || []).map((x) => { const prayer = /^>/.test(x), text = x.replace(/^>\s*/gm, ""); return { kind: prayer ? "prayer" : "text", text, spans: [["t", text]] }; });
    items.push({ t: "part", id: `P${Lib.pad(k + 1)}`, p: k + 1, words: ls.map((l) => l.text).join(" ").split(/\s+/).filter(Boolean).length, lines: ls, says: voMark((lines || []).join("\n")) });
  });
  return { id: r.id, n: 0, title: r.title, theme: "", folder: r.id, name: r.id, stage: 0, stageName: "", notes: [], version: voMark(words), parts: items.filter((i) => i.t === "part").length, items, voice: true, free: !parts.length };
}
async function voWords(r) {   // a recording already made keeps its words in the .txt beside it
  if (r.words) return r.words;
  if (!r.file) return "";
  try { const t = new TextDecoder().decode(await readFile(Listen.wordsName(r.file))); return Listen.read(t).some((l) => l.t != null) ? "" : t.trim(); } catch (e) { return ""; }   // written down from the sound, with times: not a script
}
// Read it aloud. at: a part to start from.
async function voOpen(id, at) {
  if (state.busy || WH.running || whv.busy) return;
  const r = whvRec(id); if (!r) return;
  const root = state.root, d = voDay(r, await voWords(r)); if (state.root !== root) return;
  delete state.manifests[d.id];
  const m = await loadManifest(d);
  // words changed since a part was read: its takes stay, and it asks to be read again
  let changed = false;
  for (const p of partsOf(d)) { const e = m.parts[p.id]; if (e && e.keep && e.says && e.says !== p.says) { e.changed = new Date().toISOString(); e.keep = null; changed = true; } }
  for (const [pid, e] of Object.entries(m.parts)) if (e.keep && !partsOf(d).some((p) => p.id === pid)) { e.keep = null; changed = true; }
  // it was recorded before, and every part still has its take: this is another go at it
  if (!changed && !r.draft && partsOf(d).every((p) => m.parts[p.id] && m.parts[p.id].keep)) at = at ?? 0;
  if (changed) { await dir("takes/" + d.folder); await saveManifest(d); }
  await openDay(d, at);
}
// The level check reads this recording's own first words, or a plain line when there are none.
function voLevelLine(d) {
  const words = partsOf(d).flatMap((p) => p.lines.map((l) => l.text)).join(" ").split(/\s+/).filter(Boolean);
  $("levelLine").textContent = words.length > 6 ? words.slice(0, 30).join(" ").replace(/[,;:]?$/, words.length > 30 ? "…" : "") : "The path goes down to the water, past the old wall and the two ash trees, and from there you can see the whole bay.";
}

/* ---------- joined: every kept take, trimmed, with the room's own quiet between ---------- */
/* → { file, from, seconds }. Up to WH_LONG_S it's FLAC; past that a 24-bit WAV, the same sound, because Finish can read a WAV
   a piece at a time and a recording of an hour or more wouldn't fit in memory whole. One part is held at a time. */
async function voJoin(d, say = () => {}) {
  const m = await loadManifest(d), SR = Finish.SR, root = state.root, rooms = new Map(), from = [], ps = partsOf(d);
  const load = async (path) => { const w = Lib.decodeAudio(await readFile(path)); from.push({ file: path, sound: MBH_can() ? await MadeByHand.soundPrint(w.samples) : "" }); return w.sr === SR ? (w.samples instanceof Float32Array ? w.samples : Float32Array.from(w.samples)) : Finish.resample(w.samples, w.sr, SR); };
  const room = async (sid) => {
    if (rooms.has(sid)) return rooms.get(sid);
    let quiet = new Float32Array(SR), floor = -72;
    try {
      const raw = await load(`takes/_sessions/${sid}/roomtone.wav`), { runs } = Finish.roomRuns(raw), n = runs.reduce((a, [x, z]) => a + z - x, 0);
      quiet = new Float32Array(n); let k = 0; for (const [x, z] of runs) { quiet.set(raw.subarray(x, z), k); k += z - x; }
      const hp = Finish.highpass(quiet); let e = 0; for (const v of hp) e += v * v; floor = Lib.db(Math.sqrt(e / Math.max(1, hp.length)));
    } catch (e) { if (!missingFile(e)) throw e; }
    const out = { quiet, floor, at: 0 }; rooms.set(sid, out); return out;
  };
  const kept = ps.map((p) => { const e = m.parts[p.id], t = e && e.keep && e.takes.find((x) => x.file === e.keep); if (!t) throw new Error(`Part ${p.p} has no kept take.`); return t; });
  const long = kept.reduce((a, t) => a + (t.durS || 0), 0) > WH_LONG_S;
  const chunks = [], gap = Math.round(VO.gapS * SR), fade = Math.round(VO.fadeS * SR); let total = 0;
  const add = (y) => { total += y.length; chunks.push(long ? new Blob([Lib.pcm24(y)]) : y); };
  for (const [k, p] of ps.entries()) {
    const t = kept[k], rm = await room(t.session); say(`Joining part ${p.p} of ${ps.length}…`);
    let raw; try { raw = await load(`takes/${d.folder}/${t.file}`); } catch (e) { if (missingFile(e)) throw new Error(`The take kept for part ${p.p} isn't in its folder any more (takes/${d.folder}/${t.file}). Record that part again.`); throw e; }
    if (k) {   // the room's quiet, faded into the words on either side so no edge is heard
      const q = rm.quiet, g = new Float32Array(gap);
      for (let i = 0; i < gap; i++) g[i] = q.length ? q[(rm.at + i) % q.length] : 0;
      rm.at = q.length ? (rm.at + gap) % q.length : 0;
      for (let i = 0; i < fade && i < gap / 2; i++) { g[i] *= i / fade; g[gap - 1 - i] *= i / fade; }
      add(g);
    }
    const [a, b] = Finish.trimSpan(Finish.highpass(raw), rm.floor), y = long ? raw.subarray(a, b) : raw.slice(a, b);
    for (let i = 0; i < fade && i < y.length / 2; i++) { y[i] *= i / fade; y[y.length - 1 - i] *= i / fade; }
    if (!long) add(y); else for (let i = 0; i < y.length; i += SR * 20) add(y.subarray(i, i + SR * 20));
  }
  if (state.root !== root) throw new Error("Another cartridge was opened.");
  let file;
  if (long) file = new File([Lib.wavHeader(total, SR, 24), ...chunks], "joined.wav");
  else { const out = new Float32Array(total); let at = 0; for (const c of chunks) { out.set(c, at); at += c.length; } file = new File([Lib.encodeFlac(out, SR)], "joined.flac"); }
  return { file, from, seconds: total / SR };
}
const MBH_can = () => typeof MadeByHand !== "undefined" && MadeByHand.can();
// The words beside a recording, if they can be written; until they are, the cartridge itself keeps them.
async function voPutWords(home, name, words) {
  if (!words) return true;
  try { await whCopy(new File([words + "\n"], "words.txt"), home, Listen.wordsName(name)); return true; } catch (e) { return false; }
}
// A place for a new file of this recording: a name nothing in the folder goes by yet, neither a recording nor the words of one.
async function voPlace(root, cart, r, ext) {
  const used = Whole.usedBy(cart, r.id)[0], folder = Whole.safe(used && used.section || Whole.yearOf(r.date) || "Spoken").slice(0, 90) || "Spoken";
  const home = await (await root.getDirectoryHandle("Recordings", { create: true })).getDirectoryHandle(folder, { create: true });
  const taken = new Set(); for await (const n of home.keys()) taken.add(n.toLowerCase().replace(/\.[^.]+$/, ""));
  const first = Whole.freeFile(cart, folder, r.date, r.title, ext).split("/").pop().replace(/\.[^.]+$/, ""); let base = first, k = 2;
  while (taken.has(base.toLowerCase())) base = `${first} ${k++}`;
  return { home, folder, name: `${base}.${ext}` };
}
// The takes this recording's file was joined from, if it was made here and they're still the ones kept.
const voKeeps = (d, m) => JSON.stringify(partsOf(d).map((p) => m.parts[p.id] && m.parts[p.id].keep));
const voJoined = (m, r) => (m && m.joins || []).find((j) => j.file === r.file);
// The recording's file, saved in its place: written, read back and compared before the cartridge names it.
async function voSave(d, say) {
  const root = state.root, m = await loadManifest(d), now = whvRec(d.id); if (!now) throw new Error("This recording isn't in the cartridge any more.");
  const had = now.file && voJoined(m, now);
  if (had && had.keeps === voKeeps(d, m) && (await whFileOf(now, root)).f) return { r: now, seconds: had.seconds, same: true };   // nothing was read again
  const { file, from, seconds } = await voJoin(d, say), next = whvCopy(), r = next.recordings.find((x) => x.id === d.id);
  if (!r.date) r.date = Whole.isoDay(Date.now());
  const words = await voWords(r), { home, folder, name } = await voPlace(root, next, r, file.name.split(".").pop());
  say("Saving it…"); await whCopy(file, home, name);
  const wrote = await voPutWords(home, name, words);
  if (r.file) (r.earlierFiles ||= []).push(r.file);
  Object.assign(r, { file: `Recordings/${folder}/${name}`, filed: new Date().toISOString().slice(0, 19) + "Z", how: "voice" }); delete r.draft; delete r.from;
  if (wrote) delete r.words; else r.words = words;
  (m.joins ||= []).push({ file: r.file, at: new Date().toISOString(), seconds, keeps: voKeeps(d, m), from: from.filter((x) => x.sound) });
  await saveManifest(d);
  let why; try { why = await whWrite(next, root); } catch (e) { why = sayWhy(e); }
  if (why) { await home.removeEntry(name).catch(() => {}); if (wrote && words) await home.removeEntry(Listen.wordsName(name)).catch(() => {}); m.joins.pop(); await saveManifest(d).catch(() => {}); throw new Error(why); }   // only the copy just made; every take is still there
  if (WH.files) WH.files[r.id] = await whFileOf(r, root);
  return { r, seconds };
}
// Every part read: save it, then say so, with the one next thing to do.
async function voDone(d) {
  const m = await loadManifest(d), missing = partsOf(d).filter((p) => !(m.parts[p.id] && m.parts[p.id].keep));
  const first = $("packOne"), hear = $("hearOne"), next = $("nextDay"), back = $("toLib"), res = $("packRes");
  hear.classList.add("hidden"); next.classList.add("hidden"); $("packProg").classList.add("hidden"); $("redoList").innerHTML = ""; res.textContent = ""; res.className = "result"; $("doneNote").replaceChildren(); $("doneNote").classList.add("hidden"); first.classList.add("primary");
  back.textContent = "Back to the cartridge"; back.onclick = () => navCart();
  if (missing.length) {
    $("doneTitle").textContent = `${d.title} is almost done`; $("doneSub").textContent = `Part ${missing.map((p) => p.p).join(", ")} still ${missing.length === 1 ? "needs" : "need"} a take.`;
    first.textContent = `Record part ${missing[0].p}`; first.disabled = false; first.onclick = () => openDay(d, missing[0].p - 1);
    show("done"); return;
  }
  $("doneTitle").textContent = d.title; $("doneSub").textContent = "Saving the recording…"; first.disabled = true; first.textContent = "Finish and pack";
  show("done"); state.busy = true;
  try {
    const { r, seconds } = await voSave(d, (t) => ($("doneSub").textContent = t));
    $("doneTitle").textContent = `${r.title} is recorded`;
    $("doneSub").textContent = `${Lib.clock(seconds)} · saved in this cartridge, with every take kept.`;
    hear.textContent = "Hear it"; hear.classList.remove("hidden");
    hear.onclick = async () => { const url = await olFileUrl(r.file).catch(() => null); if (!url) return toast("Its file isn't there any more."); const a = new Audio(url); a.controls = true; a.setAttribute("aria-label", r.title); res.replaceChildren(a); a.play().catch(() => {}); };
    const nx = (WH.cart.recordings || []).find((x) => x.draft);
    if (nx) { next.textContent = `Next: ${nx.title}`; next.classList.remove("hidden"); next.onclick = () => voOpen(nx.id); }
    first.disabled = false; first.onclick = async () => { await showWhole(); whStart(); };
  } catch (e) {
    $("doneSub").textContent = "Your takes are saved. The recording itself isn't yet.";
    res.textContent = sayWhy(e); res.className = "result bad";
    first.textContent = "Try again"; first.disabled = false; first.onclick = () => voDone(d);
  } finally { state.busy = false; }
}

/* ---------- planning one: its name, its words, where it's heard ---------- */
// r: a recording to change (its place is changed on the path or in the collection). place: where the form starts.
function voForm(r, place) {
  const box = dvEl("dialog", "take-panel vo-form"), c = WH.cart, W1 = W.step || "Step";
  const field = (label, el, tip) => { const l = dvEl("label", "edlabel", label); l.append(el); if (tip) l.append(dvEl("small", "", tip)); box.append(l); return el; };
  box.append(dvEl("h2", "", r ? "Change it before recording" : "Record something new"));
  const title = field("What it's called", dvEl("input", "dv-input")); title.value = r ? r.title : "";
  const words = field("Words to read (optional)", dvEl("textarea", "dv-input"), "Leave it empty to speak freely. Long words are split into parts at the blank lines, so a slip costs one part."); words.rows = 7; words.value = r ? r.words || "" : "";
  const where = r ? null : field("Where it's heard", dvEl("select", "dv-input"));
  if (where) {
    const secs = whvSecs();
    const doors = new Map(((c.collection || {}).doors || []).map((d) => [d.id, d.title]));
    secs.forEach((s, k) => where.add(new Option(`The collection › ${secs.filter((q) => q.title === s.title).length > 1 && doors.get(s.door) ? doors.get(s.door) + " › " : ""}${s.title || "Untitled"}`, "sec:" + k)));
    if (!secs.some((s) => s.title === String(new Date().getFullYear()))) where.add(new Option(`The collection › ${new Date().getFullYear()}`, "sec:"));
    where.add(new Option(`The path › a new ${W1.toLowerCase()}`, "step:"));
    for (const s of secs) for (const it of (s.items || []).slice(0, 60)) if ((it.tracks || []).length > 1) where.add(new Option(`Next in ${it.title}`, "item:" + it.id));
    if (place && ![...where.options].some((o) => o.value === place)) { const [k, id] = place.split(":"), it = k === "item" && secs.flatMap((s) => s.items || []).find((x) => x.id === id); if (it) where.add(new Option(`Next in ${it.title}`, place)); }
    if (place) where.value = place; else if ((c.steps || []).length && !secs.some((s) => (s.items || []).length)) where.value = "step:";
  }
  const err = dvEl("p", "ederr"), row = dvEl("div", "edrow"), go = dvEl("button", "btn primary", r ? "Save and record" : "Record it"), later = dvEl("button", "btn", "Save for later"), no = dvEl("button", "btn", "Cancel");
  err.setAttribute("role", "alert"); row.append(go, later, no); box.append(err, row);
  const save = async (record) => {
    if (whv.busy) return;
    let next, id;
    try {
      if (r) { next = whvCopy(); const x = next.recordings.find((q) => q.id === r.id); if (!Whole.clean(title.value)) throw new Error("Give it a name."); const was = x.title; x.title = Whole.clean(title.value);
        const w = words.value.replace(/\r\n?/g, "\n").trim(); if (w) x.words = w; else delete x.words; id = x.id;
        for (const it of [...(next.steps || []), ...((next.collection && next.collection.sections) || []).flatMap((s) => s.items || [])]) if ((it.tracks || []).length === 1 && it.tracks[0] === x.id && it.title === was) it.title = x.title;
      } else {
        const [k, ...rest] = where.value.split(":"), v = rest.join(":");
        const out = Whole.draft(WH.cart, { title: title.value, words: words.value, date: Whole.isoDay(Date.now()), place: k === "step" ? { step: v } : k === "item" ? { item: v } : v === "" ? { section: "" } : { sectionAt: Number(v) } });
        next = out.cart; id = out.rec.id;
      }
    } catch (e) { err.textContent = sayWhy(e).replace("the recording a title", "it a name"); title.focus(); return; }
    go.disabled = later.disabled = true;
    const why = await whvSave(next); go.disabled = later.disabled = false;
    if (why) { err.textContent = why; return; }
    box.close();
    if (record) await voOpen(id); else if (state.screen === "director") whvRender(); else await showWhole();
  };
  go.onclick = () => save(true); later.onclick = () => save(false); no.onclick = () => box.close();
  let dirty = false; box.oninput = () => (dirty = true);
  box.oncancel = (e) => { if (dirty && !window.confirm("Close without saving?")) e.preventDefault(); };
  box.onclose = () => box.remove();
  document.body.append(box); box.showModal(); title.focus();
}
// A file already recorded somewhere else, given to a recording that's waiting for one: copied in, checked, never changed.
function voImport(r) {
  const input = dvEl("input"); input.type = "file"; input.accept = ".m4a,.mp3,.wav,.aac,.flac,.aif,.aiff,.caf,audio/*";
  input.onchange = async () => {
    const f = input.files[0]; if (!f || whv.busy) return;
    if (state.busy) return; state.busy = true;   // one thing at a time: the cartridge stays open until its file is in
    const root = state.root, ext = ((/\.([^.]+)$/.exec(f.name) || [, "m4a"])[1]).toLowerCase();
    let x;
    try {
      if (!f.size) throw new Error("That file is empty.");
      const { home, folder, name } = await voPlace(root, WH.cart, whvRec(r.id), ext);
      await whCopy(f, home, name);
      const next = whvCopy(); x = next.recordings.find((q) => q.id === r.id);
      const wrote = await voPutWords(home, name, x.words);
      Object.assign(x, { file: `Recordings/${folder}/${name}`, from: f.name, filed: new Date().toISOString().slice(0, 19) + "Z" }); delete x.draft; if (wrote) delete x.words;
      const why = await whWrite(next, root); if (why) { await home.removeEntry(name).catch(() => {}); throw new Error(why); }
      if (WH.files) WH.files[x.id] = await whFileOf(x, root);
      state.busy = false;
      toast(`${x.title} has its recording. Finish and pack puts it in the cartridge.`);
      if (state.screen === "director") whvRender(); else await showWhole();
    } catch (e) { toast(`Couldn't bring it in: ${sayWhy(e)}`); } finally { state.busy = false; }
  };
  input.click();
}
// The list of what's still to be recorded, on the Record screen and on the cartridge's Recordings page.
function voList(host, inline) {
  const waits = (WH.cart.recordings || []).filter((r) => r.draft);
  for (const r of waits) {
    const row = dvEl("div", "vo-row"), t = dvEl("div", "vo-t"), used = Whole.usedBy(WH.cart, r.id), n = r.words ? r.words.split(/\s+/).filter(Boolean).length : 0;
    t.append(dvEl("b", "", r.title), dvEl("span", "", [n ? `${fmtN(n)} ${n === 1 ? "word" : "words"} to read` : "Speak freely", used.length ? used.map((u) => (u.kind === "item" ? (u.section ? u.section + " › " : "") + u.title : u.title)).filter((x) => x !== r.title)[0] : "No place yet"].filter(Boolean).join(" · ")));
    const go = dvEl("button", "btn" + (r === waits[0] && !inline ? " primary" : ""), "Record"), edit = dvEl("button", "btn quiet", "Edit"), file = dvEl("button", "btn quiet", "Use a file…");
    go.setAttribute("aria-label", "Record " + r.title); edit.setAttribute("aria-label", "Edit " + r.title); file.setAttribute("aria-label", "Use a file for " + r.title);
    go.onclick = () => voOpen(r.id); edit.onclick = () => voForm(r); file.onclick = () => voImport(r);
    row.append(t, go, edit, file); host.append(row);
  }
  return waits.length;
}
