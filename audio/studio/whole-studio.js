/* ---------- a cartridge held in one file (cartridge.json version 2, whole.js): its screen, the Inbox, filing ----------
   Recordings already made (family audio, game nights, talks) come in through the Inbox at the top of Cartridges, are
   filed by hand into a cartridge (copied, read back, and only then moved to Inbox › Filed; nothing is deleted), then
   finished once each (the same cleanup as a reading: Finish.chapter) and packed for Verger.
   What Sacristan writes in the cartridge's folder: Recordings/<section>/<date title>.<ext> (the filed copies, never
   changed afterwards), cartridge.json (the earlier one kept in Source › Older versions), Finished/finished.json,
   Finished/Quality report.html, and "<title> - MP3s"; the packed cartridge goes at the top of Cartridges. */
const WH = { cart: null, log: null, running: false, stop: false, wake: null, back: null, pick: "" };
const WH_SKIP = new Set(["Filed", "Left out", "Transcripts"]);   // folders inside the Inbox that aren't new recordings
const WH_MAKE = ["Filed", "Left out"];   // the ones Sacristan makes (a recording's words sit beside it, so Transcripts is no longer made)

async function openWhole(h, cj) {
  if (cj.recovery) throw Object.assign(Error("Choose the original Verger ZIP to build a new editable Studio source."),{cartridge:true});
  if (cj.importedEdition) Recovery.validate(cj);
  if (!Whole.is(cj)) throw Object.assign(new Error(`“${h.name}” › cartridge.json isn't one Sacristan can read.`), { cartridge: true });
  if (!/^[A-Z0-9]{2,6}$/.test(cj.code || "")) throw Object.assign(new Error(`“${h.name}” › cartridge.json needs a short code, like "HL".`), { cartridge: true });
  state.root = h; state.whole = true;
  whUse(cj);
  WH.log = null; WH.files={}; WH.check=null;
  // what Organize my recordings did here (organize-studio.js): kept beside the cartridge, never packed
  WH.organized = [];
  try { const o = JSON.parse(new TextDecoder().decode(new Uint8Array(await (await (await (await h.getDirectoryHandle("Source")).getFileHandle("organized.json")).getFile()).arrayBuffer()))); if (Array.isArray(o)) WH.organized = o.filter((x) => x && x.what === "organized"); } catch (e) {}
  if (state.lib) await kv.set("cart", h.name); else await kv.set("root", h);
  return true;
}
// The page's words and names follow the cartridge (also after an edit in the director's view).
function whUse(cj) {
  WH.cart = cj;
  DATA = { title: cj.title }; CART = cj;
  W = Object.assign({ step: "Step", steps: "Steps", group: "Part", groups: "Parts", library: "Library" }, cj.words);
  T = Object.fromEntries(Object.entries(W).map(([k, v]) => [k, String(v).toLowerCase()]));
  CFG = { narrator: cj.narrator, album: cj.title, year: String(new Date().getFullYear()), kbps: cj.kbps || 64 };
  DISC_NAME = cartFile(cj);
  document.title = `Sacristan · ${cj.title}`; $("cartTitle").textContent = cj.title;
}
// Saves the cartridge file: checked first (a change that would stop it being packed isn't saved), the earlier
// file kept in Source › Older versions. Returns why it can't, or "".
async function whWrite(next, root = state.root) {
  if(next.importedEdition)Recovery.validate(next);
  const c = Whole.check(next);
  if (c.errors.length) return c.errors[0];
  const text = JSON.stringify(next, null, 2) + "\n";
  let before = null;
  try { before = new TextDecoder().decode(new Uint8Array(await (await (await root.getFileHandle("cartridge.json")).getFile()).arrayBuffer())); } catch (e) {}
  if (before === text) return "";
  const put = async (d, n, data) => { const w = await (await d.getFileHandle(n, { create: true })).createWritable(); await w.write(data); await w.close(); };
  // one older copy a minute: a run of quick changes (a batch being filed) keeps the file from before the run
  if (before != null) { const old = await (await root.getDirectoryHandle("Source", { create: true })).getDirectoryHandle("Older versions", { create: true }), n = `cartridge ${dvStamp()}.json`;
    if (!(await hasFile(old, n))) await put(old, n, before); }
  await put(root, "cartridge.json", text);
  if (root === state.root && state.whole) whUse(next);
  return "";
}

/* ---------- finishing: each filed recording once, then the cartridge ---------- */
// What a finished MP3 was made from: the sound (the file and Finish's version), then what's written in its tag.
const whSound = (f) => [f.size, f.lastModified, Finish.VERSION].join("|") + "|";
const whSig = (r, f) => whSound(f) + [r.title, r.date || ""].join("|");
async function whFileOf(r, root = state.root) {   // the filed copy, or why it can't be read
  if (r.draft) return { why: "It hasn't been recorded yet." };
  const parts = r.file.split("/"), name = parts.pop();
  let d = root;
  try { for (const p of parts) d = await d.getDirectoryHandle(p); }
  catch (e) { return { why: `Its folder isn't there: ${r.file}. Was it moved?` }; }
  try { const h = await d.getFileHandle(name); return { h, f: await h.getFile() }; }
  catch (e) {
    if (await hasFile(d, `.${name}.icloud`)) return { why: `It's still only in iCloud. In Finder, right-click ${libName()} › Sources › ${state.root.name} › Recordings and choose Download Now, then press Carry on.` };
    return { why: `The file isn't there: ${r.file}. Was it moved or renamed?` };
  }
}
// Many files looked at together, so a collection of thousands opens in a moment.
async function whEach(list, fn, lanes = 32) {
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(lanes, list.length) }, async () => { while (next < list.length) await fn(list[next++]); }));
}
async function whLoad() {
  const files = {}, root = state.root, cart = WH.cart, log = await readJSON("Finished/finished.json", null) || { finished: 1, recordings: {} };
  stillIn(root);
  await whEach(cart.recordings || [], async (r) => { files[r.id] = await whFileOf(r, root); });
  // a finished MP3 that went missing (or was changed) is made again
  if (!log.mp3s) log.mp3s = await whFindMP3s(log, root, cart);
  const out = await root.getDirectoryHandle(log.mp3s).catch(() => null);
  await whEach(cart.recordings || [], async (r) => {
    const e = log.recordings[r.id]; if (!e || e.error) return;
    let ok = false;
    try { const p = e.pieces[0]; ok = (await (await (await out.getDirectoryHandle(p.place[0])).getFileHandle(p.place[1])).getFile()).size === p.bytes; } catch (x) {}
    if (!ok) e.sig = "missing";
  });
  stillIn(root); WH.log = log; WH.files = files;   // all of it at once, and only into the cartridge it came from
}
// The finished MP3s' folder keeps the name it was first given, so renaming the cartridge doesn't finish them all again.
const whMP3s = () => (WH.log && WH.log.mp3s) || plainMP3s(WH.cart.title);
async function whFindMP3s(log, root, cart) {   // a log from before the folder was kept: the title's folder, else the one MP3 folder there is
  if (!Object.keys(log.recordings || {}).length) return plainMP3s(cart.title);
  const named = plainMP3s(cart.title);
  if (await root.getDirectoryHandle(named).then(() => true, () => false)) return named;
  const found = []; for await (const [n, h] of root.entries()) if (h.kind === "directory" && / - MP3s$/.test(n)) found.push(n);
  return found.length === 1 ? found[0] : named;
}
function whIsDone(r) { if (r.track && r.imported) return !!WH.files?.[r.id]?.f; const e = WH.log && WH.log.recordings[r.id], x = WH.files && WH.files[r.id]; return !!(e && !e.error && x && x.f && e.sig === whSig(r, x.f)); }
function whDone() { const d = {}; for (const r of WH.cart.recordings || []) if (whIsDone(r)) d[r.id] = { seconds: r.track?.seconds ?? WH.log.recordings[r.id]?.pieces[0].seconds }; return d; }
function whPlace(r) {   // [section folder, file name] of its MP3: the same place as the filed recording
  const parts = r.file.split("/"), name = parts.pop().replace(/\.[^.]+$/, "") + ".mp3";
  return [parts.slice(1).join(" ") || "Recordings", name];
}
// Over this long, a recording is read from its file and finished a piece at a time, so a session of hours fits in memory.
const WH_LONG_S = 20 * 60;
// Does the MP3 play back, and how high does it peak? A long one is checked in a few slices, not decoded whole.
async function whMp3Peak(bytes) {
  const dec = async (b) => (await new OfflineAudioContext(1, 1, 44100).decodeAudioData(b.slice().buffer)).getChannelData(0);
  if (bytes.length < 24e6) return Finish.truePeakDb(await dec(bytes));
  const S = 1.5e6, at = [0, 0.25, 0.5, 0.75, 1].map((f) => Math.min(bytes.length - S, Math.floor(f * (bytes.length - S))));
  let tp = -Infinity;
  for (const a of at) tp = Math.max(tp, Finish.truePeakDb(await dec(bytes.subarray(a, a + S))));
  return tp;
}
const whTag = (r) => ({ title: r.title, album: WH.cart.title, artist: WH.cart.narrator, albumArtist: WH.cart.title, grouping: whPlace(r)[0],
  genre: WH.cart.genre || "Spoken Word", year: (r.date || "").slice(0, 4) || CFG.year, language: WH.cart.language === "en" ? "eng" : WH.cart.language || null,
  encoder: `Sacristan (LAME, ${CFG.kbps} kbps mono)`, comment: null, user: { CARTRIDGE: WH.cart.id, TRACK_ID: r.id, SOURCE_FILE: r.file, ...(r.date ? { RECORDED: r.date } : {}) } });
// Only its title or date changed: the sound is the same, so its MP3 gets a new tag and nothing is finished again.
// Returns false when the MP3 isn't there as it was left, so it's finished from the recording instead.
async function whRetag(r) {
  const x = WH.files[r.id], e = WH.log.recordings[r.id], p = e && !e.error && e.pieces && e.pieces[0];
  if (!p || !x || !x.f || e.source !== r.file || !String(e.sig).startsWith(whSound(x.f)) || e.sig === whSig(r, x.f)) return false;
  let d, u;
  try { d = await (await dir(whMP3s(), false)).getDirectoryHandle(p.place[0]); u = new Uint8Array(await (await (await d.getFileHandle(p.place[1])).getFile()).arrayBuffer()); } catch (err) { return false; }
  if (Finish.crcEnd(Finish.crc32(u)) !== p.crc || u[0] !== 73 || u[1] !== 68 || u[2] !== 51) return false;
  const start = 10 + u.slice(6, 10).reduce((n, b) => n * 128 + b, 0), head = Finish.id3(whTag(r)), out = new Uint8Array(head.length + u.length - start);
  out.set(head); out.set(u.subarray(start), head.length);
  const wr = await (await d.getFileHandle(p.place[1])).createWritable(); await wr.write(out); await wr.close();
  const was = p.crc;
  Object.assign(p, { title: r.title, bytes: out.length, crc: Finish.crcEnd(Finish.crc32(out)) }); e.sig = whSig(r, x.f);
  await markAudio(p, out, was); await whMade(r, out, p);
  return true;
}
// A recording spoken here: its finished MP3 goes in the signed record, with the takes it came from (madebyhand-studio.js).
async function whMade(r, bytes, p) {
  if (r.how !== "voice" || !MadeByHand.can()) return;
  const m = await readJSON(`takes/${r.id}/manifest.json`, null), j = voJoined(m, r);
  if (!j || !j.from.length) return;
  await MBH.note(state.root, { what: "finished", step: r.id, recipe: `Finish ${Finish.VERSION}`, does: MadeByHand.RECIPE[Finish.VERSION] || null, from: j.from,
    mp3: { file: `${whMP3s()}/${p.place.join("/")}`, sha256: await MadeByHand.sha256(bytes), bytes: bytes.length } });
}
async function whOne(w, r, say) {
  const x = WH.files[r.id];
  if (!x.f) throw new Error(x.why);
  if (await whRetag(r)) return;
  let src = null;
  try { src = await Media.open(x.f); } catch (e) { src = null; }
  const long = !!(src && src.seconds > WH_LONG_S);
  const samples = long ? null : await rdDecode({ file: { handle: x.h, path: r.file } }), unread = samples && samples.unread;
  const tag = whTag(r);
  const job = long ? { long: true, file: x.f, kbps: CFG.kbps, tags: [tag] } : { samples, sr: Finish.SR, splits: null, kbps: CFG.kbps, tags: [tag] };
  const out = await rdRun(w, job, long && say ? (text) => say(`${r.title} (${hm(src.seconds)} long): ${text}`) : null);
  const p = out.pieces[0], warn = (out.qc.warnings || []).slice(), place = whPlace(r);
  if (unread && unread.length) warn.push(Media.unreadNote(unread));
  let tpMp3 = null;
  try { tpMp3 = Math.round((await whMp3Peak(p.bytes)) * 10) / 10; } catch (e) { warn.push("Its MP3 didn't play back here."); }
  if (tpMp3 != null && tpMp3 > RD_MP3_CEIL) warn.push(`The MP3 peaks at ${tpMp3} dB, above the ${RD_MP3_CEIL} dB ceiling for MP3s.`);
  const home = await dir(whMP3s());
  const fh = await (await home.getDirectoryHandle(place[0], { create: true })).getFileHandle(place[1], { create: true }), wr = await fh.createWritable();
  await wr.write(p.bytes); await wr.close();
  WH.log.recordings[r.id] = { sig: whSig(r, x.f), source: r.file, finishedAt: new Date().toISOString(),
    pieces: [{ id: r.id, title: r.title, place, bytes: p.bytes.length, crc: Finish.crcEnd(Finish.crc32(p.bytes)), seconds: Math.round(p.seconds * 100) / 100, loudnessLUFS: p.loudnessLUFS, truePeakDb: p.truePeakDb, truePeakMp3Db: tpMp3 }],
    qc: { checks: 2, roomFloorDb: out.qc.roomFloorDb, noiseReduction: out.qc.noiseReduction, warnings: warn, fixed: out.qc.fixed || [], finishVersion: out.qc.finishVersion, ...(out.qc.inPieces ? { inPieces: true } : {}) } };
  const piece=WH.log.recordings[r.id].pieces[0];
  await markAudio(piece,p.bytes,piece.crc);
  await whMade(r, p.bytes, piece);
}
const whSave = () => saveFinished(WH.log);
// What's in the cartridge, as a mark: its manifest and, once it has any, its pictures (with none, exactly as before).
// The manifest is marked before the pictures go into it, so whUpToDate can make the same mark from a fresh one.
const whMadeOf = (m) => Cartridge.sha1(JSON.stringify(Object.assign({}, m, { version: "" })) + picSig());
async function whPack(say) {
  DISC_TIDIED = [];
  const done = whDone(), { manifest: m, left } = Whole.manifest(WH.cart, done);
  if (!m.tracks.length) throw new Error("Nothing on the path or in the collection is finished yet, so there's nothing to pack.");
  await picSigNow(); const made = whMadeOf(m);
  const pics = await picPack(m);   // its pictures, if it has any (pictures-studio.js): in verger.json, their files at the end
  const home = await dir(whMP3s());
  const fin = (await fdFin()) || await dir("Finished");
  m.exportedAt = new Date().toISOString();
    const w = await beginEdition(fin,{signature:made,count:m.tracks.length,unit:"recordings",waiting:(WH.cart.recordings||[]).filter((r) => !done[r.id]).length}), entries = [];
  let off = 0;
  const put = async (bytes) => { await w.write(bytes); off += bytes.length; };
  const add = async (name, data, size, crc, meth) => { entries.push({ name, crc, csize: data.length, size, method: meth, off }); await put(Finish.zipLocal(name, crc, data.length, size, meth)); await put(data); };
  try {
    for(const t of m.tracks){
      const piece=WH.log.recordings[t.id].pieces[0];
      if(piece.audioIdentity)t.audioIdentity=piece.audioIdentity;
      else{
        const folder=await home.getDirectoryHandle(piece.place[0]);
        const file=await (await folder.getFileHandle(piece.place[1])).getFile();
        await markAudio(t,new Uint8Array(await file.arrayBuffer()),piece.crc);
      }
    }
    const json = new TextEncoder().encode(JSON.stringify(m));
    let body = json, method = 0;
    if (window.CompressionStream) { body = new Uint8Array(await new Response(new Blob([json]).stream().pipeThrough(new CompressionStream("deflate-raw"))).arrayBuffer()); method = 8; }
    await add("verger.json", body, json.length, Finish.crcEnd(Finish.crc32(json)), method);
    let i = 0;
    const spoken = m.tracks.some((t) => (WH.cart.recordings.find((r) => r.id === t.id) || {}).how === "voice") && await MBH.has(state.root), printed = [];
    for (const t of m.tracks) {
      const p = WH.log.recordings[t.id].pieces[0];
      const data = new Uint8Array(await (await (await (await home.getDirectoryHandle(p.place[0])).getFileHandle(p.place[1])).getFile()).arrayBuffer());
      const crc = Finish.crcEnd(Finish.crc32(data));
      if (crc !== p.crc) throw new Error(`${p.place.join(" › ")} changed after it was finished. Press Pack again to make it once more.`);
      if (off + data.length > 4.1e9) throw new Error("The cartridge would be over 4 GB, too large for a phone to read.");
      await add(t.src, data, data.length, crc, 0);
      if (spoken) printed.push({ name: t.src, sha256: await MadeByHand.sha256(data) });
      if (++i % 10 === 0) say(`Packing the cartridge for Verger: ${fmtN(i)} of ${fmtN(m.tracks.length)}`);
    }
    for (const f of pics.files) await add(f.src, f.data, f.data.length, Finish.crcEnd(Finish.crc32(f.data)), 0);
    // pictures on its pages (library pages, a step's words and its pages), kept in Source/pages
    const media = new Set(), inZip = new Set(entries.map((e) => e.name));
    const blocksOf = [...(m.library || []), ...(m.steps || []), ...(m.steps || []).flatMap((s) => s.panels || [])].flatMap((x) => x.blocks || []);
    for (const b of blocksOf) if ((b.t === "image" || b.t === "file") && /^pages\//.test(b.src || "") && !inZip.has(b.src)) media.add(b.src);
    for (const src of media) { let data = null; try { data = await readFile(`Source/${src}`); } catch (e) {} if (data) await add(src, data, data.length, Finish.crcEnd(Finish.crc32(data)), 0); }
    // How this was made: the signed record when any of it was spoken here; otherwise that it was brought in from files, and any AI help (madebyhand-studio.js)
    if (!(spoken && await MBH.pack(state.root, WH.cart.title, printed, add))) await MBH.plain(state.root, WH.cart.title, m.tracks.length, add);
    for (const part of Finish.zipCentral(entries, off)) await w.write(part);
    await w.close();
  } catch (e) { try { await w.abort(); } catch (e2) {} throw e; }
  try { DISC_TIDIED = await tidyCartridges(fin, WH.cart, DISC_NAME); } catch (e) {}

  return { tracks: m.tracks.length, bytes: off, left, steps: m.steps.length, items: m.collection ? m.collection.sections.reduce((a, s) => a + s.items.length, 0) : 0, pictures: (m.pictures || []).length };
}
// Is what's in the cartridge on the phone the same as what it would be now?
async function whUpToDate() {
  if (!WH.log) return false;
  const copy = await editionInfo(state.root); if (!copy.current) return false;
  const { manifest: m } = Whole.manifest(WH.cart, whDone());
  await picSigNow();
  return m.tracks.length > 0 && copy.last.signature === whMadeOf(m);
}

/* ---------- one page to check instead of listening to every recording ---------- */
async function whReport() {
  const esc = (x) => String(x).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
  const look = [], bad = [], rows = [];
  let secs = 0, n = 0;
  for (const r of WH.cart.recordings || []) {
    const e = WH.log.recordings[r.id]; if (!e) continue;
    if (e.error) { bad.push(`<li><b>${esc(r.title)}</b> (${esc(r.file)}): ${esc(e.error)}</li>`); continue; }
    const p = e.pieces[0]; n++; secs += p.seconds;
    const notes = (e.qc.warnings || []).map((x) => `<span class="warn">Worth a listen:</span> ${esc(x)}`);
    if (Math.abs(p.loudnessLUFS + 18) > 1) notes.push(`<span class="warn">Loudness ${p.loudnessLUFS} LUFS.</span>`);
    if (notes.length) look.push(`<li><b>${esc(r.title)}</b>${r.date ? ` (${esc(r.date)})` : ""}: ${notes.join(" ")}</li>`);
    rows.push(`<tr><td>${esc(r.date || "")}</td><td>${esc(r.title)}</td><td>${Lib.clock(p.seconds)}</td><td>${p.loudnessLUFS}</td><td>${p.truePeakMp3Db ?? p.truePeakDb}</td><td>${e.qc.noiseReduction}</td><td>${esc((e.qc.fixed || []).join(" "))}</td></tr>`);
  }
  const head = bad.length ? `${bad.length} recording${bad.length > 1 ? "s" : ""} couldn't be read.` : look.length ? `${fmtN(n)} recordings finished. ${look.length} ${look.length === 1 ? "is" : "are"} worth a listen.` : `All ${fmtN(n)} recordings are finished and good.`;
  const html = `<!doctype html><meta charset="utf-8"><title>Quality report · ${esc(WH.cart.title)}</title>
<style>body{font:15px/1.45 -apple-system,system-ui,sans-serif;max-width:1040px;margin:32px auto;padding:0 18px;color:#222}h1{font-size:22px;margin:0}h2{font-size:16px;margin:28px 0 8px}
p.top{font-size:18px;margin:10px 0 18px}table{border-collapse:collapse;width:100%;font-size:13px}td,th{text-align:left;vertical-align:top;padding:5px 8px;border-bottom:1px solid #e3e3e3}
th{font-size:11px;text-transform:uppercase;color:#777}.bad{color:#b3261e}.warn{color:#9a6200}li{margin:4px 0}small{color:#777}</style>
<h1>${esc(WH.cart.title)}: quality report</h1><p class="top">${esc(head)} ${hm(secs)} in all.</p>
${bad.length ? `<h2 class="bad">Couldn't be read</h2><ul>${bad.join("")}</ul><p><small>Each says why. Once it's sorted, press Carry on: only these are tried again.</small></p>` : ""}
${look.length ? `<h2>Worth a listen</h2><ul>${look.join("")}</ul>` : ""}
<details><summary>Every recording</summary><table><tr><th>Date</th><th>Title</th><th>Length</th><th>LUFS</th><th>Peak dB</th><th>Noise reduction</th><th>Taken out</th></tr>${rows.join("\n")}</table></details>
<p><small>Made ${new Date().toLocaleString()} by Sacristan. Loudness aims at -18 LUFS (within 1 is right). Peaks stay at -3 dB or below before the MP3 is made; an MP3 adds a little, so its own ceiling is -1 dB. Noise reduction runs from 0 (none needed) to 0.9.</small></p>`;
  await writeFile("Finished/Quality report.html", new Blob([html], { type: "text/html" }));
}

/* ---------- the screen ---------- */
function whCounts() {
  const every = WH.cart.recordings || [], all = every.filter((r) => !r.draft), waits = every.length - all.length, done = all.filter(whIsDone);
  const bad = all.filter((r) => { const e = WH.log.recordings[r.id], x = WH.files[r.id]; return (e && e.error) || (x && !x.f); });
  return { all, done, bad, waits, left: all.filter((r) => !whIsDone(r)) };
}
function whPaint(line) {
  const c = whCounts();
  $("whBig").innerHTML = `${fmtN(c.done.length)} <span>of ${fmtRecs(c.all.length)} finished</span>`;
  $("whBar").style.width = `${(c.done.length / Math.max(1, c.all.length)) * 100}%`;
  $("whCard").classList.toggle("full", c.all.length > 0 && c.left.length === 0);
  if (line != null) $("whLine").textContent = line;
}
function whResult(text, cls) { const b = $("whRes"); b.textContent = text; b.className = "result " + (cls || ""); b.classList.remove("hidden"); }
async function showWhole() {
  show("whole"); showEdition($("whCard"));
  const c0 = WH.cart, secs = (c0.collection && c0.collection.sections) || [], items = secs.reduce((a, s) => a + (s.items || []).length, 0);
  $("whTitle").textContent = c0.title;
  $("whSub").textContent = [`${fmtN((c0.recordings || []).length)} ${(c0.recordings || []).length === 1 ? "recording" : "recordings"}`,
    (c0.steps || []).length ? `${fmtN(c0.steps.length)} ${(c0.steps.length === 1 ? T.step : T.steps)} on the path` : "",
    items ? `${fmtN(items)} in the collection` : ""].filter(Boolean).join(", ") + ".";
  $("whGo").disabled = true; $("whRes").classList.add("hidden"); $("whNotes").classList.add("hidden");
  $("whWaitList").replaceChildren(); $("whWaits").classList.toggle("hidden", !voList($("whWaitList")));
  whInboxButtons();
  try { await whLoad(); } catch (e) { if (!e.moved) whResult(sayWhy(e), "bad"); return; }
  const c = whCounts(), chk = Whole.check(c0);
  const notes = chk.warnings.filter((x) => !/^Nothing to play yet/.test(x)).concat(c.bad.filter((r) => WH.files[r.id] && !WH.files[r.id].f).map((r) => `${r.title}: ${WH.files[r.id].why}`));
  $("whNoteList").innerHTML = ""; for (const n of notes) $("whNoteList").append(Object.assign(document.createElement("li"), { textContent: n }));
  $("whNotes").classList.toggle("hidden", !notes.length);
  $("whReport").classList.toggle("hidden", !(await readFile("Finished/Quality report.html").then(() => true, () => false)));
  if (chk.errors.length) { whPaint(""); whResult("The cartridge needs a fix before it can be packed. Fix it on the cartridge's page:\n" + chk.errors.slice(0, 8).map((x) => "• " + x).join("\n"), "bad"); return; }
  if (!c.all.length) { whPaint(c.waits ? "Record what's planned below. Finish and pack comes once there's something to finish." : `Nothing is recorded or filed in it yet. Record something new here, or put recordings in ${libName()} › Inbox and file them from there.`); $("whGo").textContent = "Finish and pack"; return; }
  const fresh = await whUpToDate();
  whPaint(c.left.length ? "Each recording is finished once, then the cartridge is packed. You can stop any time and carry on later." : fresh ? "Everything is finished, and the cartridge is up to date." : "Everything is finished. Press Pack again to put the latest changes in the cartridge.");
  $("whGo").textContent = c.left.length ? (c.done.length ? "Carry on" : "Finish and pack") : "Pack again";
  $("whGo").disabled = false;
}
async function whKeepAwake(on) {
  try {
    if (on && "wakeLock" in navigator && !WH.wake) { WH.wake = await navigator.wakeLock.request("screen"); WH.wake.addEventListener("release", () => (WH.wake = null)); }
    if (!on && WH.wake) { await WH.wake.release(); WH.wake = null; }
  } catch (e) {}
}
document.addEventListener("visibilitychange", () => { if (WH.running && !document.hidden) whKeepAwake(true); });
window.addEventListener("beforeunload", (e) => { if (WH.running) { e.preventDefault(); e.returnValue = ""; } });
async function whStart() {
  if(WH.cart.importedEdition)return Recovery.pack();
  if (WH.running) return;
  WH.running = true; WH.stop = false; state.busy = true;
  $("whGo").classList.add("hidden"); $("whStop").classList.remove("hidden"); $("whStop").disabled = false; $("whRes").classList.add("hidden");
  await whKeepAwake(true);
  const workers = await rdWorkers();
  try {
    await whLoad();
    const todo = whCounts().left, total = todo.length, t0 = Date.now();
    let next = 0, finished = 0, failed = 0;
    const tick = () => { const el = (Date.now() - t0) / 1000, left = finished ? (el / finished) * (total - finished) : 0;
      whPaint(total ? `Finishing ${fmtN(finished)} of ${fmtN(total)}${finished >= 3 ? `, about ${hm(left)} left` : ""}. Keep this window open; the screen can dim.` : ""); };
    tick();
    const lane = async (w) => {
      while (!WH.stop && next < todo.length) {
        const r = todo[next++], x = WH.files[r.id];
        try { await whOne(w, r, (text) => { if (!WH.stop) $("whLine").textContent = `${text}. Keep this window open; the screen can dim.`; }); }
        catch (e) { failed++; WH.log.recordings[r.id] = { sig: x && x.f ? whSig(r, x.f) : "", source: r.file, error: sayWhy(e) }; }
        finished++; await whSave(); tick();
      }
    };
    await finishLanes(workers,lane,WH);
    await whSave();
    if (WH.stop) { whPaint(whCounts().left.length ? "Stopped. Finished recordings are saved. Press Carry on." : "All recordings finished. ZIP unchanged. Press Pack again to update it."); return; }
    if (failed) {
      await whReport();
      $("whReport").classList.remove("hidden");
      const names = Object.values(WH.log.recordings).filter(e => e.error).map(e => e.source);
      throw Error(names.join(", ") + " couldn't be read. ZIP unchanged. Check the quality report and try again");
    }
    $("whStop").disabled = true;
    whPaint("Packing the cartridge for Verger…");
    const out = await whPack((msg) => whPaint(msg));
    await whReport().catch(() => toast("ZIP packed. Could not save the quality report."));
    const where = state.lib ? `${outName()} › ${DISC_NAME}` : `${state.root.name} › Finished › ${DISC_NAME}`;
    whPaint(`Packed: ${fmtN(out.tracks)} ${out.tracks === 1 ? "recording" : "recordings"}${out.pictures ? `, with ${out.pictures} ${out.pictures === 1 ? "picture" : "pictures"}` : ""}, ${(out.bytes / 1e6).toFixed(out.bytes < 1e7 ? 1 : 0)} MB.`);
    const waits = out.left.length ? ` ${out.left.length === 1 ? `${out.left[0]} waits` : `${out.left.length} ${T.steps} wait`} for ${out.left.length === 1 ? "its" : "their"} recordings.` : "";
    whResult(`${WH.cart.title} is ready: ${where}. AirDrop it to a phone, then Load a cartridge in Verger.${DISC_TIDIED.length ? ` Earlier files kept: ${DISC_TIDIED.join(" and ")}.` : ""}${waits}${failed ? ` ${failed} recording${failed > 1 ? "s" : ""} couldn't be read; the quality report says which.` : ""}` + qualityAdvice(WH.log), failed || qualityAdvice(WH.log) ? "warn" : "good");
    $("whReport").classList.remove("hidden");
  } catch (e) {
    await whSave().catch(() => {});
    whResult(`Couldn't finish: ${sayWhy(e)} Everything finished so far is kept.`, "bad");
  } finally {
    for (const w of workers) w.terminate();
    showEdition($("whCard"));
    WH.running = false; state.busy = false; await whKeepAwake(false);
    $("whStop").classList.add("hidden"); $("whGo").classList.remove("hidden");
    try { const c = whCounts(); $("whGo").textContent = c.left.length ? "Carry on" : "Pack again"; } catch (e) {}
  }
}
$("whGo").onclick = whStart;
$("whStop").onclick = () => { WH.stop = true; $("whStop").disabled = true; $("whLine").textContent = "Stopping after the recordings in hand…"; };
$("whNew").onclick = () => { if (!WH.running) voForm(); };
$("whReport").onclick = async () => {
  try { await navReport(await readFile("Finished/Quality report.html")); }
  catch (e) { toast("The report is in the Finished folder."); }
};
$("whDirector").onclick = () => { if (!WH.running) openWholeDirector(); };
$("whShape").onclick = () => { if (!WH.running) { whv.place = "shape"; openWholeDirector(); } };
$("whInbox").onclick = () => { if (!WH.running) { WH.back = "whole"; openInbox(); } };

/* ---------- the Inbox: Cartridges › Inbox, at the top, beside READ ME FIRST ---------- */
// The studio folder (Studio, or before the move Cartridges), asked for once if Sacristan doesn't know it yet.
async function whLib() {
  return fdLib();   // the studio, through Sacristy (folders.js)
}
async function whInboxDir(lib, create = true) {
  const ib = await lib.getDirectoryHandle("Inbox", { create });
  if (create) for (const n of WH_MAKE) await ib.getDirectoryHandle(n, { create: true });
  // an empty Transcripts folder from before words were kept beside their recordings goes; one with anything in it stays
  if (create) try { const t = await ib.getDirectoryHandle("Transcripts"); let empty = true; for await (const [n] of t.entries()) { if (n !== ".DS_Store") { empty = false; break; } } if (empty) await ib.removeEntry("Transcripts", { recursive: true }); } catch (e) {}
  return ib;
}
// Every recording waiting in the Inbox: loose ones, and each folder dropped in as a batch. Nothing is opened here.
// A text file beside a recording, with its name, is its words (Listen.wordsName), wherever they came from.
async function whInboxList(lib) {
  const ib = await whInboxDir(lib), recs = [], away = [], other = [];
  async function walk(d, p, batch) {
    const all = []; for await (const ent of d.entries()) all.push(ent);
    const texts = new Map(all.filter(([n, e]) => e.kind === "file" && Listen.isWords(n)).map(([n, e]) => [n.toLowerCase(), [n, e]])), used = new Set();
    for (const [name, e] of all) if (e.kind === "file" && RD_AUDIO.test(name) && texts.has(Listen.wordsName(name).toLowerCase())) used.add(Listen.wordsName(name).toLowerCase());
    for (const [name, e] of all) {
      if (e.kind === "file" && used.has(name.toLowerCase())) continue;
      if (!p && WH_SKIP.has(name)) continue;
      const m = /^\.(.+)\.icloud$/.exec(name);
      if (m) { if (RD_AUDIO.test(m[1])) away.push(p + m[1]); continue; }
      if (name.startsWith(".")) continue;
      if (e.kind === "directory") await walk(e, `${p}${name}/`, batch || name);
      else if (RD_AUDIO.test(name)) { const f = await e.getFile(), t = texts.get(Listen.wordsName(name).toLowerCase());
        recs.push({ path: p + name, name, batch, size: f.size, mtime: f.lastModified, handle: e, parent: d, words: t ? t[1] : null, wordsName: t ? t[0] : "" }); }
      else other.push(p + name);
    }
  }
  await walk(ib, "", "");
  recs.sort((a, b) => (a.batch || "").localeCompare(b.batch || "") || a.path.localeCompare(b.path));
  return { ib, recs, away, other };
}
async function whInboxCount() {
  try {
    const lib = state.lib || await kv.get("lib").catch(() => null);
    if (!lib || (await lib.queryPermission({ mode: "readwrite" })) !== "granted" || !(await hasDir(lib, "Inbox"))) return null;
    return (await whInboxList(lib)).recs.length;
  } catch (e) { return null; }
}
async function whInboxButtons() {
  const n = await whInboxCount();
  for (const id of ["inboxBtn", "whInbox"]) $(id).textContent = n ? `Inbox (${n})` : "Inbox";
}
// The cartridges a recording can be filed in: every one-file cartridge in Sources.
async function whCartridges(lib) {
  const out = [];
  for (const h of await cartridgesIn(await lib.getDirectoryHandle("Sources"))) {
    try { const c = JSON.parse(new TextDecoder().decode(new Uint8Array(await (await (await h.getFileHandle("cartridge.json")).getFile()).arrayBuffer()))); if (Whole.is(c) && !c.recovery && !c.importedEdition) out.push({ h, c }); } catch (e) {}
  }
  return out;
}
const whMB = (b) => (b >= 1e9 ? `${(b / 1e9).toFixed(1)} GB` : `${Math.max(0.1, b / 1e6).toFixed(b < 1e7 ? 1 : 0)} MB`);
const whWhen = (d) => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(d || ""); return m ? new Date(+m[1], +m[2] - 1, +m[3]).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" }) : d || ""; };
function whDefaults(x) { const n = Whole.fromName(x.name); return { title: n.title || "Untitled", date: n.date || Whole.isoDay(x.mtime) }; }
// Its length, and whether Chrome can play it, without reading the whole file: what an audio element learns from it.
function whProbe(x, el, hint) {
  const a = document.createElement("audio"), url = URL.createObjectURL(x.blob);
  let done = false;
  const end = (ok) => { if (done) return; done = true; a.removeAttribute("src"); try { a.load(); } catch (e) {} URL.revokeObjectURL(url);
    if (ok && isFinite(a.duration) && a.duration > 0) { x.seconds = a.duration; const len = el.querySelector(".ib-len"); if (len) len.textContent = ` · ${Lib.clock(Math.round(a.duration))}`; else el.textContent += ` · ${Lib.clock(Math.round(a.duration))}`; }
    else if (!ok) hint.classList.remove("hidden"); };
  a.preload = "metadata"; a.onloadedmetadata = () => end(true); a.onerror = () => end(false); setTimeout(() => end(null), 8000);
  a.src = url;
}
async function openInbox() {
  const lib = await whLib(); if (!lib) return;
  show("inbox");
  $("ibRes").classList.add("hidden");
  await whInboxPaint();
}
// Check an empty Inbox on return from Finder. Never interrupt filing, preview
// or assisted review. For a populated list the maker controls the refresh.
let inboxScan = 0;
async function refreshInbox(auto = false) {
  if (state.screen !== "inbox" || state.busy || LS.running || $("ibRefresh").disabled) return;
  if (auto && (!WH.inbox || WH.inbox.recs.length)) return;
  const form = $("ibList").querySelector(".ib-form");
  if (form) {
    whIbResult("Finish or cancel the open filing review before refreshing.", "warn");
    form.querySelector("select")?.focus();
    return;
  }
  $("ibRes").classList.add("hidden");
  await whInboxPaint();
}
$("ibRefresh").onclick = () => refreshInbox();
window.addEventListener("focus", () => refreshInbox(true));
async function whInboxPaint(msg, pending) {
  const scan = ++inboxScan;
  suspendSort();
  $("ibRefresh").disabled = true;
  const lib = state.lib, list = $("ibList");
  for (const x of WH.inbox?.recs || []) x.stopPreview?.();
  list.innerHTML = ""; $("ibSub").textContent = "Looking in the Inbox…";
  let L, carts;
  try { L = await whInboxList(lib); carts = await whCartridges(lib); }
  catch (e) { if (scan !== inboxScan) return; $("ibRefresh").disabled = false; $("ibSub").textContent = ""; whIbResult(`Couldn't read ${libName()} › Inbox: ${sayWhy(e)}`, "bad"); return; }
  if (scan !== inboxScan) return;
  $("ibRefresh").disabled = false;
  if (state.screen !== "inbox" || lib !== state.lib) return;
  L.afterFiling=!!msg && !pending;
  WH.inbox = L;
  lsPaint(L);
  const n = L.recs.length;
  $("ibSub").textContent = n ? `${fmtN(n)} ${n === 1 ? "recording is" : "recordings are"} waiting. Filing verifies the copy before moving the original to Inbox › Filed.`
    : `Nothing is waiting.`;
  if (msg) whIbResult(msg.text, msg.cls);
  // after filing: the way on to finishing it, so there's nothing to hunt for
  const go = $("ibGo"); go.innerHTML = ""; go.classList.toggle("hidden", !(msg && msg.open));
  if (msg && msg.open) {
    const b = Object.assign(document.createElement("button"), { className: "btn primary", textContent: `Open ${msg.open.c.title}` });
    b.onclick = async () => { if (state.busy) return; state.busy = true; try { if (await openCartridge(msg.open.h)) await openCartPage(); } finally { state.busy = false; } };
    go.append(b);
  }
  if (L.away.length) list.append(whCard("", `${fmtN(L.away.length)} ${L.away.length === 1 ? "recording is" : "recordings are"} still only in iCloud, not on this Mac: ${L.away.slice(0, 4).join(", ")}${L.away.length > 4 ? ", …" : ""}. In Finder, right-click ${libName()} › Inbox and choose Download Now, then come back here.`, "warn"));
  if (L.other.length) list.append(whCard("", `Not recordings, so left as they are: ${L.other.slice(0, 4).join(", ")}${L.other.length > 4 ? `, and ${L.other.length - 4} more` : ""}.`, "muted"));
  if (pending) {
    const selected = pending.files.map(x => L.recs.find(y => y.path === x.path && y.size === x.size && y.mtime === x.mtime && y.wordsName === x.wordsName));
    const changed = selected.some(x => !x) || (pending.batch && L.recs.filter(x => x.batch === pending.batch).length !== selected.length);
    if (changed || !carts.some(k => k.h.name === WH.pick && k.c.id === pending.id)) {
      whIbResult("The cartridge was created, but the files or destination changed. Nothing was filed. Review the Inbox again.", "warn");
      pending = null;
    } else pending.selected = selected;
  }
  if (!n) { soPaint(L, carts); whInboxButtons(); return; }
  if (!carts.length) list.append(whCard("", "There's no cartridge to file into yet. Choose “A new cartridge…” beside a recording, or Start a new cartridge › Recordings.", "muted"));
  const batches = [...new Set(L.recs.map((x) => x.batch))];
  for (const b of batches) {
    const box = document.createElement("div"); box.className = "ib-batch";
    const these = L.recs.filter((x) => x.batch === b);
    const hd = document.createElement("div"); hd.className = "ib-head";
    hd.append(Object.assign(document.createElement("b"), { textContent: b || "Loose recordings" }), Object.assign(document.createElement("span"), { textContent: ` · ${these.length} ${these.length === 1 ? "recording" : "recordings"}` }));
    if (b && these.length > 1) {
      const all = Object.assign(document.createElement("button"), { type:"button", className: "ib-all", textContent: `File all ${these.length} together…` });
      all.onclick = () => whBatchForm(box, these, carts);
      hd.append(all);
    }
    box.append(hd);
    for (const x of these) box.append(whRow(x, carts));
    list.append(box);
  }
  if (pending) {
    const row = pending.selected[0].row;
    if (pending.batch) whBatchForm(row.closest(".ib-batch"), pending.selected, carts, pending);
    else whFileForm(row,pending.selected[0],carts,pending);
  }
  soPaint(L, carts);   // what an LLM proposed for each (sort-studio.js)
  whInboxButtons();
}
function whCard(title, text, cls) { const d = document.createElement("div"); d.className = "ib-note " + (cls || ""); d.textContent = text; return d; }
function whIbResult(text, cls) { const b = $("ibRes"); b.textContent = text; b.className = "result " + (cls || ""); b.classList.remove("hidden"); }
// A select of the cartridges to file in, the last one used first, and a way to start a new one.
function whCartSelect(carts) {
  const s = document.createElement("select"); s.className = "ib-cart";
  for (const { h, c } of carts) s.append(new Option(c.title + " · " + (c.shelf || "No shelf") + " · " + c.code, h.name, false, h.name === WH.pick));
  s.append(new Option("A new cartridge…", "__new"));
  if (!carts.length) s.value = "__new";
  return s;
}
function whRow(x, carts) {
  const row = document.createElement("div"); row.className = "ib-row"; x.row = row;
  const d = whDefaults(x);
  const top = document.createElement("div"); top.className = "ib-top";
  const name = Object.assign(document.createElement("div"), { className: "ib-name", textContent: x.path.slice(x.batch ? x.batch.length + 1 : 0) });
  const facts = Object.assign(document.createElement("div"), { className: "ib-facts", textContent: `${whWhen(d.date)} · ${whMB(x.size)}` });
  const hint = Object.assign(document.createElement("div"), { className: "ib-hint hidden", textContent: "Chrome can't play this one here; it's probably Apple Lossless, as Voice Memos saves. File it anyway: it's kept exactly as it is, and Finish and pack reads it." });
  const hear = Object.assign(document.createElement("button"), { className: "btn small", textContent: "▶ Hear it" });
  let au = null, playId = 0;
  x.stopPreview = () => {
    playId++;
    if (au) { au.pause(); URL.revokeObjectURL(au.src); au = null; }
    hear.textContent = "▶ Hear it";
  };
  hear.onclick = async () => {
    if (au) return x.stopPreview();
    const id = ++playId;
    try {
      const f = await x.handle.getFile();
      if (id !== playId || !row.isConnected) return;
      au = new Audio(URL.createObjectURL(f)); hear.textContent = "■ Stop";
      au.onended = x.stopPreview;
      await au.play();
    } catch {
      if (id !== playId) return;
      x.stopPreview(); hint.classList.remove("hidden");
    }
  };
  const file = Object.assign(document.createElement("button"), { className: "btn primary small ib-launch", textContent: "File it…" });
  file.onclick = () => whFileForm(row, x, carts);
  top.append(name, hear);
  if (x.words) {   // its words: shown here, read from the text file beside it
    const wb = Object.assign(document.createElement("button"), { className: "btn small", textContent: "Words" });
    wb.onclick = async () => {
      const open = row.querySelector(".ib-text"); if (open) return open.remove();
      let raw = ""; try { raw = new TextDecoder().decode(new Uint8Array(await (await x.words.getFile()).arrayBuffer())); } catch (e) {}
      const ls = Listen.read(raw);
      const pre = Object.assign(document.createElement("div"), { className: "ib-text" });
      pre.textContent = ls.length ? ls.map((l) => (l.t == null ? "" : `${Listen.clock(l.t)}  `) + l.text).join("\n") : "(The words file is empty.)";
      facts.after(pre);
    };
    top.append(wb);
  }
  top.append(file);
  row.append(top, facts, hint);
  facts.append(Object.assign(document.createElement("span"), { className: "ib-len" }));
  if (x.words) facts.append(" · words written down");
  x.handle.getFile().then((f) => { x.blob = f; if (typeof Audio !== "undefined" && f instanceof Blob) whProbe(x, facts, hint); }).catch(() => {});
  return row;
}
// The few questions filing asks: which cartridge, its title and date, and the section (by year unless named).
function whFields(carts, d, batch, files) {
  const f = document.createElement("div"); f.className = "ib-form";
  const lab = (t, el, tip) => { const l = document.createElement("label"); l.append(Object.assign(document.createElement("span"), { textContent: t }), el); if (tip) l.append(Object.assign(document.createElement("small"), { textContent: tip })); f.append(l); return el; };
  const cart = lab("Cartridge", whCartSelect(carts));
  const title = d ? lab("Title", Object.assign(document.createElement("input"), { value: d.title, className: "nc-in" }), "What it is, the way you'd say it: First snow, Bug Hunt session 4.") : null;
  const date = d ? lab("Recorded", Object.assign(document.createElement("input"), { value: d.date, className: "nc-in", placeholder: "2026-12-10" }), "The day it was recorded: 2026-12-10, or just 2026-12 or 2026.") : null;
  const sec = lab("Section inside this cartridge", Object.assign(document.createElement("input"), { className: "nc-in", value: batch || "", placeholder: d && Whole.yearOf(d.date) ? `By year: ${Whole.yearOf(d.date)}` : "By year" }),
    batch ? "Its own section, named for the folder. Clear it to file by year." : "Empty files it under its year. Or name one, like Christmas or Bug Hunt.");
  const list = document.createElement("datalist"); list.id = "ibSecs" + Math.random().toString(36).slice(2, 8); sec.setAttribute("list", list.id); f.append(list);
  const dest = dvEl("p","edition-note"); f.append(dest);
  function preview() {
    const c = carts.find(x => x.h.name === cart.value)?.c;
    dest.textContent = `Cartridge shelf · ${c?.shelf || "None"} → ${c?.title || "New cartridge"} → ${sec.value || Whole.yearOf(date?.value || "") || "By year"}. Private folder · ${libName()} › Sources › ${cart.value}`;
  }
  f.addEventListener("input",preview);
  const fill = () => { list.innerHTML = ""; const c = carts.find((k) => k.h.name === cart.value); for (const s of (c && c.c.collection && c.c.collection.sections) || []) list.append(new Option(s.title));
    if (!batch) sec.value = WH.sections?.[cart.value] || "";
    preview();
  };
  cart.onchange = () => {
    if (cart.value === "__new") return whNewFromInbox({files, batch:d ? null : batch, title:title?.value, date:date?.value, section:sec.value});
    fill();
  }; fill();
  const err = document.createElement("div"); err.className = "result bad hidden";
  err.setAttribute("role","status");
  const go = Object.assign(document.createElement("button"), { className: "btn primary", textContent: "File it" });
  const no = Object.assign(document.createElement("button"), { className: "btn", textContent: "Cancel" });
  const row = document.createElement("div"); row.className = "row"; row.style.marginTop = "12px"; row.append(go, no);
  f.append(row, err);
  return { f, cart, title, date, sec, go, no, err };
}
function filingBusy(F,on){
  if(on && state.busy){
    F.err.textContent="Another action is still running. Try filing again when it finishes.";
    F.err.classList.remove("hidden");return false;
  }
  state.busy=on;
  for(const input of F.f.querySelectorAll("button,select,input"))input.disabled=on;
  if(on){
    F.go.textContent="Filing…";
    F.err.textContent="Verifying the copy before moving the original.";
    F.err.className="result";
  }else F.err.classList.add("bad");
  return true;
}
function whFileForm(row, x, carts, pre) {   // pre: what a proposal said ({ title, date, section, cart }), to start from
  if (row.querySelector(".ib-form")) return;
  const F = whFields(carts, pre || whDefaults(x), pre ? pre.section : x.batch, [x]);
  if (pre && carts.some((k) => k.c.title === pre.cart)) { F.cart.value = carts.find((k) => k.c.title === pre.cart).h.name; F.cart.onchange(); }
  if (pre?.section != null) { F.sec.value = pre.section; F.sec.dispatchEvent(new Event("input",{bubbles:true})); }
  row.append(F.f);
  if (F.cart.value === "__new") return F.cart.onchange();
  setTimeout(() => F.title.focus(), 0);
  F.no.onclick = () => { F.f.remove(); row.querySelector(".ib-launch")?.focus(); };
  F.go.onclick = async () => {
    if (!filingBusy(F,true))return;
    try {
      const c = carts.find((k) => k.h.name === F.cart.value);
      const out = await whFile(x, c, { title: F.title.value, date: F.date.value.trim(), section: F.sec.value });
      WH.pick = c.h.name; (WH.sections ||= {})[c.h.name] = F.sec.value;
      await whInboxPaint({ text: `Filed “${out.rec.title}” in ${c.c.title} › ${out.section}. ${out.words ? "Its words went with it. " : ""}The original is in Inbox › Filed.${out.note}`, cls: "good", open: c });
    } catch (e) { F.err.textContent = sayWhy(e); F.err.classList.remove("hidden"); F.go.disabled = false; F.go.textContent = "File it"; }
    finally { filingBusy(F,false); }
  };
}
function whBatchForm(box, these, carts, pending) {
  if (box.querySelector(":scope > .ib-form")) return;
  const F = whFields(carts, null, these[0].batch, these);
  if (pending) { F.sec.value = pending.section; F.sec.dispatchEvent(new Event("input",{bubbles:true})); }
  const tip = Object.assign(document.createElement("p"), { className: "small muted", textContent: `Each keeps the title and date its file name gives it (${these.slice(0, 2).map((x) => whDefaults(x).title).join(", ")}${these.length > 2 ? ", …" : ""}). Change any of them later on the cartridge's page.` });
  F.f.prepend(tip); F.go.textContent = `File all ${these.length}`;
  box.querySelector(".ib-head").after(F.f);
  if (pending) F.sec.focus();
  if (F.cart.value === "__new") return F.cart.onchange();
  F.no.onclick = () => { F.f.remove(); box.querySelector(".ib-all")?.focus(); };
  F.go.onclick = async () => {
    if (!filingBusy(F,true))return;
    let k = 0;
    try {
      const c = carts.find((q) => q.h.name === F.cart.value);
      for (const x of these) { F.go.textContent = `Filing ${++k} of ${these.length}…`; const d = whDefaults(x); await whFile(x, c, { title: d.title, date: d.date, section: F.sec.value }); }
      WH.pick = c.h.name;
      await whInboxPaint({ text: `Filed all ${these.length} in ${c.c.title}. The originals are in Inbox › Filed.`, cls: "good", open: c });
    } catch (e) {
      F.err.textContent = `${k > 1 ? `${k - 1} filed. ` : ""}${sayWhy(e)}`; F.err.classList.remove("hidden"); F.go.disabled = false; F.go.textContent = `File the rest`;
    } finally { filingBusy(F,false); }
  };
}
const whCrc = async (f) => {
  if (f.stream) { let c = 0xffffffff; const r = f.stream().getReader(); for (;;) { const { done, value } = await r.read(); if (done) break; c = Finish.crc32(value, c); } return Finish.crcEnd(c); }
  return Finish.crcEnd(Finish.crc32(new Uint8Array(await f.arrayBuffer())));
};
async function whCopy(fromFile, d, name) {   // writes, then reads back: same size and the same bytes, or it says so
  const w = await (await d.getFileHandle(name, { create: true })).createWritable();
  try { await w.write(fromFile); await w.close(); } catch (e) { try { await w.abort(); } catch (e2) {} throw e; }
  const back = await (await d.getFileHandle(name)).getFile();
  if (!(await fdBytesSame(fromFile, back))) throw new Error(`The copy of ${name} didn't read back the same.`);
}
async function whFreeName(d, name) {
  const dot = name.lastIndexOf("."), base = dot > 0 ? name.slice(0, dot) : name, ext = dot > 0 ? name.slice(dot) : "";
  let n = name, k = 2; while (await hasFile(d, n)) n = `${base} ${k++}${ext}`; return n;
}
// Filing one recording: copied into its cartridge and read back, then the cartridge file is saved, then the original
// is copied to Inbox › Filed, read back, and only then taken out of the Inbox. Nothing is deleted.
async function matchingRecording(root,cart,file) {
  for (const row of cart.recordings || []) {
    const other = (await whFileOf(row,root)).f;
    if (!other || other.size !== file.size) continue;
    let equal = true;
    const chunk = 1024 * 1024;
    for (let i=0; i<file.size; i+=chunk) {
      const [a,b] = await Promise.all([file,other].map(async f => new Uint8Array(await (f.slice ? f.slice(i,i+chunk) : f).arrayBuffer())));
      if (a.some((v,k) => b[k] !== v)) { equal = false; break; }
    }
    if (equal) return row;
  }
}
function duplicateChoice(row) {
  const panel = dvEl("dialog","take-panel");
  panel.append(dvEl("h2","","Exact duplicate"),dvEl("p","",row.title + " · " + row.file),
    dvEl("p","","Replace keeps the existing title and placement. Both source files are kept."));
  return new Promise(resolve => {
    for (const [value,label] of [["cancel","Cancel"],["replace","Replace recording"],["add","Add another"]]) {
      const b = dvEl("button","btn",label); b.onclick = () => panel.close(value); panel.append(b);
    }
    panel.onclose = () => { panel.remove(); resolve(panel.returnValue || "cancel"); };
    document.body.append(panel); panel.showModal();
  });
}
async function whFile(x, cc, { title, date, section }) {
  if (!cc) throw new Error("Choose a cartridge.");
  const root = cc.h;
  const fresh = JSON.parse(new TextDecoder().decode(new Uint8Array(await (await (await root.getFileHandle("cartridge.json")).getFile()).arrayBuffer())));
  const ext = (/\.([^.]+)$/.exec(x.name) || [, ""])[1];
  let { cart, rec } = Whole.file(fresh, { title, date, section, ext, from: `Inbox/${x.path}` });
  const src = await x.handle.getFile(), parts = rec.file.split("/"), name = parts.pop();
  if ((x.size != null && src.size !== x.size) || (x.mtime != null && src.lastModified !== x.mtime))
    throw Error("This recording changed. Close any open review and refresh the Inbox before filing.");
  if (!src.size) throw Error("Empty recording. Choose a playable file.");
  let previousWords;
  const duplicate = await matchingRecording(root,fresh,src);
  if (duplicate) {
    const decision = await duplicateChoice(duplicate);
    if (decision === "cancel") throw Error("Cancelled. This file is still in the Inbox.");
    if (decision === "replace") {
      if (!x.words) {
        try { previousWords = await sourceFile(root, Listen.wordsName(duplicate.file)); }
        catch (e) { if (!missingFile(e)) throw e; }
      }
      (duplicate.earlierFiles ||= []).push(duplicate.file);
      Object.assign(duplicate,{file:rec.file,from:rec.from,filed:rec.filed});
      cart = fresh; rec = duplicate;
    }
  }
  let d = root; for (const p of parts) d = await d.getDirectoryHandle(p, { create: true });
  if (await hasFile(d,name)) throw Error("A source file already has this name. Choose another title.");
  await whCopy(src, d, name);
  if (previousWords) {
    const wn = Listen.wordsName(name);
    if (await hasFile(d,wn)) throw Error("Words already exist at this destination. Choose another name.");
    await whCopy(previousWords,d,wn);
  }
  // its words go beside the copy, named the same way; if they can't, the recording is still filed and they stay put
  let wordsIn = false, note = "";
  if (x.words) {
    const wn = Listen.wordsName(name);
    try { if (await hasFile(d, wn)) throw new Error(`${wn} is already in the cartridge`); await whCopy(await x.words.getFile(), d, wn); wordsIn = true; }
    catch (e) { note = ` Its words couldn't go with it (${sayWhy(e)}), so they're still in the Inbox.`; }
  }
  const why = await whWrite(cart, root);
  if (why) throw new Error(why);
  cc.c = cart;
  if (state.whole && state.root && state.root.name === root.name) whUse(cart);
  note += await whToFiled(x, src, wordsIn);
  return { rec, section: rec.file.split("/")[1], note, words: wordsIn };
}
// The original, out of the way once it's in a cartridge: Inbox › Filed › (its batch folder) › its own name, its words
// beside it (if they went with it), each read back before it leaves the Inbox. Returns a note if it couldn't.
async function whToFiled(x, src, wordsIn) {
  try {
    let fd = await WH.inbox.ib.getDirectoryHandle("Filed", { create: true });
    const sub = x.path.split("/").slice(0, -1); for (const p of sub) fd = await fd.getDirectoryHandle(p, { create: true });
    const dot = x.name.lastIndexOf("."), base = dot > 0 ? x.name.slice(0, dot) : x.name, ext = dot > 0 ? x.name.slice(dot) : "";
    let fn = x.name, k = 2;
    while ((await hasFile(fd, fn)) || (wordsIn && (await hasFile(fd, Listen.wordsName(fn))))) fn = `${base} ${k++}${ext}`;
    await whCopy(src, fd, fn);
    if (wordsIn) { await whCopy(await x.words.getFile(), fd, Listen.wordsName(fn)); await x.parent.removeEntry(x.wordsName); }
    await x.parent.removeEntry(x.name);
    // a batch folder left empty goes too, so the Inbox shows only what's waiting
    if (sub.length) { let p = WH.inbox.ib; const chain = []; for (const s of sub) { chain.push([p, s]); p = await p.getDirectoryHandle(s); }
      for (const [par, s] of chain.reverse()) { try { const h = await par.getDirectoryHandle(s); let empty = true; for await (const [n] of h.entries()) { if (n !== ".DS_Store") { empty = false; break; } } if (!empty) break; await par.removeEntry(s, { recursive: true }); } catch (e) { break; } } }
  } catch (e) { return ` The original couldn't be moved to Inbox › Filed (${sayWhy(e)}), so it's still in the Inbox; the cartridge has its own copy.`; }
  return "";
}
// "A new cartridge…" while filing: Start a new cartridge, set to Recordings, then back here.
function whNewFromInbox(pending) {
  if (state.busy) return;
  WH.pendingFiling = pending;
  for (const x of WH.inbox.recs) x.stopPreview?.();
  WH.afterNew = "inbox";
  openNewCartridge(); $("ncKind").value = "recordings"; ncKindShown();
}
$("inboxBtn").onclick = () => { if (!state.busy) { WH.back = null; openInbox(); } };
setTimeout(whInboxButtons, 0);

/* ---------- Start a new cartridge › Recordings ---------- */
// Makes Sources › <name> with its cartridge.json (a unique id and short code). Returns { h, c }, or throws why not.
async function whMakeRecordings(lib, { title, shelf, brief }) {
  const cart = Whole.blank({ title, shelf, narrator: "" });
  if (brief) cart.brief = { for: Whole.clean(brief.for), why: Whole.clean(brief.why), way: Whole.clean(brief.way) };
  const name = plainName(cart.title);
  const sources = await lib.getDirectoryHandle("Sources", { create: true });
  if (await hasDir(sources, name)) throw new Error(`${libName()} › Sources already has “${name}”. Pick another name.`);
  const codes = new Set(), ids = new Set();
  for (const c of await cartridgesIn(sources)) { try { const j = JSON.parse(new TextDecoder().decode(new Uint8Array(await (await (await c.getFileHandle("cartridge.json")).getFile()).arrayBuffer()))); codes.add(j.code); ids.add(j.id); } catch (e) {} }
  let code = cart.code, k = 2; while (codes.has(code)) code = (cart.code + k++).slice(-6);
  cart.code = code;
  let id = cart.id; k = 2; while (ids.has(id)) id = `${cart.id}-${k++}`;
  cart.id = id;
  const h = await sources.getDirectoryHandle(name, { create: true });
  await h.getDirectoryHandle("Recordings", { create: true });
  const why = await whWrite(cart, h);
  if (why) throw new Error(why);
  return { h, c: cart };
}
async function makeNewRecordings(say) {
  let made;
  try { made = await whMakeRecordings(state.lib, { title: $("ncName").value, shelf: $("ncShelf").value }); }
  catch (e) { return say(sayWhy(e)); }
  const { h, c: cart } = made, name = h.name;
  await whInboxDir(state.lib).catch(() => {});
  if (WH.afterNew === "inbox") {
    const pending = WH.pendingFiling;
    WH.pendingFiling = null;
    if (pending) pending.id = cart.id;
    WH.afterNew = null; WH.pick = name;
    show("inbox"); await whInboxPaint({ text: `Made “${cart.title}” in ${libName()} › Sources. Review the destination before filing.`, cls: "good" }, pending);
    return;
  }
  if (!(await openCartridge(h))) return say("It was made, but couldn't be opened. Open it from Home.");
  await openCartPage();
  toast(`Made “${cart.title}” in ${libName()} › Sources. Record something new, or bring in files.`);
}

// Audio files brought straight into the open cartridge: each copied in, read back, and given its place, its title and
// date from its name. The files chosen are never changed. One already here is left out, and said.
function whBring(section) {
  const input = dvEl("input"); input.type = "file"; input.multiple = true; input.accept = ".m4a,.mp3,.wav,.aac,.flac,.aif,.aiff,.caf,audio/*";
  input.onchange = () => whBringFiles([...input.files], section);
  input.click();
}
async function whBringFiles(files, section) {
  if (!files.length || state.busy || whv.busy || WH.running) return;
  state.busy = whv.bringing = true;   // nothing else writes the cartridge until they're in
  const root = state.root, left = []; let n = 0, first = "", now = null;
  try {
    for (const f of files) {
      now = f;
      if (!RD_AUDIO.test(f.name) || !f.size) { left.push(`${f.name} (${f.size ? "not a sound file" : "empty"})`); continue; }
      toast(`Bringing in ${fmtN(n + 1)} of ${fmtN(files.length)}…`, 60000);
      const same = await matchingRecording(root, WH.cart, f); if (same) { left.push(`${f.name} (already here, as “${same.title}”)`); continue; }
      // the day the file was saved says when it was recorded, unless that's only the day it was copied here
      const d = whDefaults({ name: f.name, mtime: f.lastModified }), date = Whole.fromName(f.name).date || (Date.now() - f.lastModified < 2 * 864e5 ? "" : d.date);
      const ext = (/\.([^.]+)$/.exec(f.name) || [, ""])[1].toLowerCase();
      const { cart, rec } = Whole.file(WH.cart, { title: d.title, date, section, ext, from: f.name }), parts = rec.file.split("/"), folder = parts.slice(0, -1).join("/");
      let home = root; for (const p of parts.slice(0, -1)) home = await home.getDirectoryHandle(p, { create: true });
      // a file of that name nothing lists was left by a try that was cut off: used if it's this very recording, let be if not
      let name = parts[parts.length - 1], there = await home.getFileHandle(name).then((h) => h.getFile(), () => null), ours = false;
      if (there && there.size && !(there.size === f.size && await fdBytesSame(f, there))) { name = await whFreeName(home, name); there = null; }
      if (!there || !there.size) { ours = true; try { await whCopy(f, home, name); } catch (e) { await home.removeEntry(name).catch(() => {}); throw e; } }
      (cart.recordings.find((r) => r.id === rec.id) || rec).file = rec.file = `${folder}/${name}`;
      const why = await whWrite(cart, root); if (why) { if (ours) await home.removeEntry(name).catch(() => {}); throw new Error(why); }
      if (WH.files) WH.files[rec.id] = await whFileOf(rec, root);
      n++; first ||= rec.title;
    }
    toast([n ? (n === 1 ? `“${first}” is in.` : `${fmtN(n)} recordings are in.`) + " Finish and pack puts them in the cartridge." : "Nothing new came in.", left.length ? `Left out: ${left.join(", ")}.` : ""].filter(Boolean).join(" "), 7000);
  } catch (e) { toast(`${n ? `${fmtN(n)} came in, but not “${now.name}”: ` : `Couldn't bring in “${now.name}”: `}${sayWhy(e)} Then choose the same files again; the ones already here are left out.`, 12000); }
  finally { state.busy = whv.bringing = false; }
  if (state.root === root) { if (state.screen === "director") whvRender(); else if (state.screen === "whole") await showWhole(); }
}
// Import a copy. A return from Filed never removes a recording from a cartridge.
async function inboxImport(files,fromFiled=false){
  if(!files.length||state.busy||LS.running||$("ibRefresh").disabled)return;
  if($("ibList").querySelector(".ib-form")||[...$("ibSort").querySelectorAll("textarea:not([readonly])")].some(t=>t.value.trim())){
    whIbResult("Finish or cancel your filing review before bringing in more recordings.","warn");return;
  }
  const lib=state.lib,dialog=dvEl("dialog","draft-choice books-edit"),list=dvEl("div"),note=dvEl("p","meta");
  note.role="status";
  const cancel=bookButton("Cancel",()=>dialog.close()),rows=[];
  let writing=false;
  const save=bookButton("Copy selected to Inbox",async()=>{
    if(state.lib!==lib||state.screen!=="inbox"||state.busy||writing)return;
    writing=state.busy=true;list.inert=save.disabled=cancel.disabled=true;
    let n=0;
    try{
      const ib=await whInboxDir(lib);
      for(const row of rows){
        if(!row.tick.checked||row.done)continue;
        if(await hasFile(ib,row.name)||await hasFile(ib,Listen.wordsName(row.name)))throw Error(row.name+" is already in Inbox. Reopen the picker to choose another name.");
        await whCopy(row.file,ib,row.name);
        row.done=row.tick.disabled=true;row.tick.checked=false;n++;
        row.label.append(" · Copied");
      }
      dialog.close();
      if(state.lib===lib&&state.screen==="inbox")await whInboxPaint({text:n+" copied to Inbox. Originals kept.",cls:"good"});
    }catch(e){note.textContent=rows.filter(r=>r.done).length+" copied. "+sayWhy(e)+" Check Inbox before retrying.";}
    finally{writing=state.busy=false;list.inert=save.disabled=cancel.disabled=false;}
  },true);
  save.disabled=true;
  dialog.oncancel=e=>{if(writing)e.preventDefault();};
  dialog.onclose=()=>{dialog.remove();if(rows.some(r=>r.done)&&!writing&&state.screen==="inbox")refreshInbox();};
  dialog.append(dvEl("h2","",fromFiled?"Copy back from Filed":"Import recordings"),dvEl("p","meta",fromFiled?"Copy audio to file it again. To undo the wrong placement, open the old collection and take the item off its shelf. Its recording stays available.":"Only audio is copied. Original files stay where they are."),list,note,save,cancel);
  document.body.append(dialog);dialog.showModal();
  const enable=()=>save.disabled=!rows.some(r=>r.tick.checked&&!r.done);
  try{
    note.textContent="Checking for duplicates…";
    const {ib,recs}=await whInboxList(lib),names=new Set(),known=recs.map(r=>({name:r.path,file:()=>r.handle.getFile(),size:r.size}));
    for(const file of files){
      if(!dialog.open)return;
      if(!RD_AUDIO.test(file.name)||!file.size){list.append(dvEl("p","",file.name+" · Unsupported or empty"));continue;}
      let name=file.name,k=2;
      while(names.has(name.toLowerCase())||await hasFile(ib,name)||await hasFile(ib,Listen.wordsName(name)))name=file.name.replace(/\.[^.]+$/,ext=>" "+(k++)+ext);
      names.add(name.toLowerCase());
      let duplicate="";
      for(const other of known)if(other.size===file.size&&await inboxEqual(file,await other.file())){duplicate=other.name;break;}
      const label=dvEl("label"),tick=dvEl("input");
      label.style.cssText="display:block;padding:12px 0;overflow-wrap:anywhere";
      tick.type="checkbox";tick.checked=!fromFiled&&!duplicate&&name===file.name;tick.onchange=enable;
      label.append(tick," "+(file.relativeName||file.name)+(name!==file.name?" → "+name:"")+(duplicate?" · Exact duplicate of "+duplicate+" · Select to add another":""));
      rows.push({tick,name,label,file});known.push({name,file:()=>file,size:file.size});list.append(label);
    }
    note.textContent="";enable();
  }catch(e){note.textContent="Could not check the files. "+sayWhy(e);}
}
async function inboxEqual(a,b){
  if(a.size!==b.size)return false;
  for(let i=0;i<a.size;i+=1048576){
    const [x,y]=await Promise.all([a,b].map(async f=>new Uint8Array(await f.slice(i,i+1048576).arrayBuffer())));
    if(x.some((v,j)=>v!==y[j]))return false;
  }
  return true;
}
$("ibAdd").onclick=()=>$("ibFiles").click();
$("ibFiles").onchange=e=>{const files=Array.from(e.target.files);e.target.value="";inboxImport(files);};
$("ibReturn").onclick=async()=>{
  try{
    const files=[];
    async function gather(dir,path){
      for await(const [name,h] of dir.entries()){
        if(h.kind==="directory")await gather(h,path+name+"/");
        else if(RD_AUDIO.test(name)){const f=await h.getFile();f.relativeName=path+name;files.push(f);}
      }
    }
    await gather(await (await whInboxDir(state.lib)).getDirectoryHandle("Filed"),"");
    if(files.length)await inboxImport(files,true);else whIbResult("No recordings in Filed yet.");
  }catch(e){whIbResult(e.message,"bad");}
};
