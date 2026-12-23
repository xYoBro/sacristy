/* ---------- readings: a cartridge of recordings made before Sacristan (for example, a Bible read along a yearly plan) ----------
   No mic, no takes. One button: every recording is finished once (the same cleanup as a recorded day, tuned for a
   reading: Finish.chapter), written as a plain MP3, then the cartridge is packed for Verger. It can stop and carry on:
   Finished/finished.json remembers what is done, and a recording is done again only if its file changed.
   The reader's recordings are only ever read. What Sacristan writes: the finished MP3s (Studio › Sources › <cartridge> › <title> - MP3s,
   whether the library or the cartridge folder alone was opened), Finished/finished.json, Finished/Quality report.html,
   and the packed cartridge (at the top of Cartridges). */
const RD = { away: 0, cart: null, text: null, r: null, files: null, log: null, running: false, stop: false, wake: null };
const RD_AUDIO = /\.(m4a|mp3|wav|aac|flac|aif|aiff|caf)$/i;
const fmtN = (n) => n.toLocaleString("en-US");
const fmtRecs = (n) => `${fmtN(n)} ${n === 1 ? "recording" : "recordings"}`;
const hm = (s) => { s = Math.max(0, Math.round(s / 60)); const h = Math.floor(s / 60), m = s % 60; return h ? `${h} h ${m} min` : `${Math.max(1, m)} min`; };

const rdListsPath = () => (RD.cart.readings && RD.cart.readings.lists) || "Source/lists.tsv";
// What the cartridge is made from besides the recordings: a change here means it should be packed again.
const rdMadeOf = () => Cartridge.sha1(JSON.stringify([RD.text.plan, RD.text.books, RD.text.splits, RD.text.lists, RD.cart.title, RD.cart.pace, RD.cart.readings.catalog, RD.cart.shelf || "", ...(RD.cart.seek ? [RD.cart.seek] : []), ...(RD.cart.readings && RD.cart.readings.doors !== undefined ? [JSON.stringify(RD.cart.readings.doors)] : []),
  ...(RD.text.pictures && RD.text.pictures.trim() ? [RD.text.pictures, [...PIC.have].sort().join(",")] : [])]));   // its pictures, once it has any
async function rdText(path) { return new TextDecoder().decode(await readFile(path)); }
async function rdList(h, base, trackAway = true) {   // every audio file under the recordings folder, with its size and date, never read here
  const out = [];
  async function walk(d, p) {
    for await (const [name, e] of d.entries()) {
      if (/^\..+\.icloud$/.test(name)) { if (trackAway) RD.away++; continue; }   // still only in iCloud: not on this Mac yet
      if (name.startsWith(".")) continue;
      if (e.kind === "directory") await walk(e, `${p}${name}/`);
      else if (RD_AUDIO.test(name)) { const f = await e.getFile(); out.push({ path: p + name, name, size: f.size, mtime: f.lastModified, handle: e }); }
    }
  }
  if (trackAway) RD.away = 0;
  await walk(h, base ? base + "/" : "");
  return out.sort((a, b) => a.path.localeCompare(b.path));
}
// Called by openCartridge when cartridge.json has a "readings" section.
async function openReadings(h, cj) {
  if (!cj.code || !/^[A-Z0-9]{2,6}$/.test(cj.code)) throw Object.assign(new Error(`“${h.name}” › cartridge.json needs a short code, like "BIB".`), { cartridge: true });
  RD.cart = Object.assign({ pace: "daily", words: { step: "Day", steps: "Days", group: "Period", groups: "Periods" }, kbps: 64 }, cj);
  state.root = h; state.readings = true;
  DATA = { title: cj.title }; CART = RD.cart; W = Object.assign({ step: "Day", steps: "Days", group: "Period", groups: "Periods" }, cj.words); T = Object.fromEntries(Object.entries(W).map(([k, v]) => [k, v.toLowerCase()]));
  CFG = { narrator: cj.narrator, album: cj.title, year: String((cj.readings && cj.readings.recorded) || new Date().getFullYear()), kbps: cj.kbps || 64 };
  DISC_NAME = cartFile(cj);
  document.title = `Sacristan · ${cj.title}`; $("cartTitle").textContent = cj.title;
  if (state.lib) await kv.set("cart", h.name); else await kv.set("root", h);
  return true;
}
// Everything about the plan and the files, worked out without opening a recording.
async function rdResolve() {
  const R = RD.cart.readings, root = state.root, cart = RD.cart;
  const text = { books: await rdText(R.books), plan: await rdText(R.plan), splits: R.splits ? await rdText(R.splits).catch(() => "") : "",
    lists: await rdText(rdListsPath()).catch(() => ""),   // optional: lists that open the shelf (the director's view keeps them)
    pictures: await rdText(PIC.path).catch(() => "") };   // optional: a picture for each book (pictures-studio.js)
  stillIn(root); RD.text = text;
  await picLoad(); stillIn(root);
  let recDir;
  try { recDir = await dir(R.recordings, false); } catch (e) { throw new Error(`There's no “${R.recordings}” folder in “${state.root.name}”. The recordings go there.`); }
  const files = await rdBookFiles(root, R, await rdList(recDir, R.recordings)); stillIn(root); RD.files = files;
  if (RD.away) throw new Error(`${fmtN(RD.away)} recording${RD.away > 1 ? "s are" : " is"} still only in iCloud, not on this Mac. In Finder, right-click ${libName()} › Sources › ${state.root.name} › ${R.recordings} and choose Download Now. When it's done, press Open something else and pick Sacristy again.`);
  const log = await readJSON("Finished/finished.json", null) || { finished: 1, recordings: {} }; stillIn(root);
  RD.r = Readings.resolve(cart, RD.text, RD.files); RD.log = log;
}

/* where each finished MP3 lives: plain folders, sorted by name they play in order, for any player now or in fifty years */
async function rdOut(create = true) {
  return dir(plainMP3s(RD.cart.readings.outputTitle || RD.cart.title), create);   // Sources › <cartridge> › <title> - MP3s
}
function rdPlace(t) {   // [book folder, file name] for a track
  const inBook = RD.r.tracks.filter((x) => x.b === t.b), k = inBook.indexOf(t) + 1;
  return [`${Lib.pad(t.b.n)} ${plainName(t.b.name)}`, `${Lib.pad(k, 3)} ${plainName(t.title.replace(/:/g, "."))}.mp3`];
}
const rdSig = (rec) => [rec.file.size, rec.file.mtime, ...(rec.file.imported ? [rec.file.path] : []), Finish.VERSION, JSON.stringify(rec.splits.map((s) => [s.at, s.manualS])), rec.pieces.map((p) => p.id).join(",")].join("|");
function rdIsDone(rec) { const e = RD.log.recordings[rec.key]; return !!(e && e.sig === rdSig(rec) && !e.error); }
async function rdCheckFiles() {   // a finished MP3 that went missing (or was changed) is made again
  const out = await rdOut(false).catch(() => null);
  for (const rec of RD.r.recordings) {
    const e = RD.log.recordings[rec.key]; if (!e || e.error) continue;
    for (const p of e.pieces) {
      let ok = false;
      try { const f = await (await (await out.getDirectoryHandle(p.place[0])).getFileHandle(p.place[1])).getFile(); ok = f.size === p.bytes; } catch (x) {}
      if (!ok) { e.sig = "missing"; break; }
    }
  }
}

/* ---------- the work for one recording: run in a worker (a copy of this function), or here if workers can't start ---------- */
async function chapterJob(d) {
  const r = await Finish.chapter(d.samples, d.sr, { splits: d.splits });
  const pieces = [];
  for (let k = 0; k < r.pieces.length; k++) {
    const p = r.pieces[k], t = Object.assign({}, d.tags[k]), user = Object.assign({}, t.user);
    t.lengthMs = String(Math.round(p.seconds * 1000)); t.user = user;
    user.LOUDNESS_LUFS = String(p.loudnessLUFS);
    user.REPLAYGAIN_TRACK_GAIN = `${(-18 - p.loudnessLUFS).toFixed(2)} dB`;
    user.REPLAYGAIN_TRACK_PEAK = Math.pow(10, p.truePeakDb / 20).toFixed(6);
    const head = Finish.id3(t), body = await Finish.mp3(p.buf, d.kbps);
    const n = head.length + body.reduce((s, b) => s + b.length, 0), bytes = new Uint8Array(n);
    let at = 0; bytes.set(head, 0); at = head.length; for (const b of body) { bytes.set(b, at); at += b.length; }
    pieces.push({ bytes, seconds: p.seconds, loudnessLUFS: p.loudnessLUFS, truePeakDb: p.truePeakDb });
  }
  return { pieces, qc: r.qc };
}
/* A long recording, read from its file a piece at a time (Media) and finished in pieces (Finish.long): one MP3. */
async function longJob(d, say) {
  const src = await Media.open(d.file);
  if (!src) throw new Error("Sacristan can't read this kind of file in pieces.");
  const r = await Finish.long(src, { kbps: d.kbps, say });
  const note = src.unread ? Media.unreadNote(src.unread()) : "";
  if (note) r.qc.warnings.push(note);
  const t = Object.assign({}, d.tags[0]), user = Object.assign({}, t.user);
  t.lengthMs = String(Math.round(r.seconds * 1000)); t.user = user;
  user.LOUDNESS_LUFS = String(r.loudnessLUFS);
  user.REPLAYGAIN_TRACK_GAIN = `${(-18 - r.loudnessLUFS).toFixed(2)} dB`;
  user.REPLAYGAIN_TRACK_PEAK = Math.pow(10, r.truePeakDb / 20).toFixed(6);
  const head = Finish.id3(t), n = head.length + r.mp3.reduce((s, b) => s + b.length, 0), bytes = new Uint8Array(n);
  let at = head.length; bytes.set(head, 0); for (const b of r.mp3) { bytes.set(b, at); at += b.length; }
  return { pieces: [{ bytes, seconds: r.seconds, loudnessLUFS: r.loudnessLUFS, truePeakDb: r.truePeakDb }], qc: r.qc };
}
const RD_WORKER = `self.onmessage = async (e) => {
  if (e.data === "ping") { self.postMessage("pong"); return; }
  try {
    const out = e.data.long ? await longJob(e.data, (text, at) => self.postMessage({ say: text, at })) : await chapterJob(e.data);
    self.postMessage({ ok: true, out }, out.pieces.map((p) => p.bytes.buffer));
  }
  catch (err) { self.postMessage({ ok: false, error: String((err && err.message) || err) }); }
};`;
async function rdWorkers() {
  const want = Math.max(1, Math.min(3, (navigator.hardwareConcurrency || 2) - 1));
  try {
    const src = [$("src-lame").textContent, $("src-finish").textContent, $("src-media").textContent, chapterJob.toString(), longJob.toString(), RD_WORKER].join("\n;\n");
    const url = URL.createObjectURL(new Blob([src], { type: "text/javascript" })), ws = [];
    for (let i = 0; i < want; i++) {
      const w = new Worker(url);
      const ok = await new Promise((res) => { const t = setTimeout(() => res(false), 4000); w.onmessage = (e) => { clearTimeout(t); res(e.data === "pong"); }; w.onerror = () => { clearTimeout(t); res(false); }; w.postMessage("ping"); });
      if (!ok) { w.terminate(); break; }
      ws.push(w);
    }
    return ws;
  } catch (e) { return []; }
}
function rdRun(w, job, say) {
  if (!w) return job.long ? longJob(job, say || (() => {})) : chapterJob(job);   // no workers: the same work here, slower
  return new Promise((res, rej) => {
    w.onmessage = (e) => {
      if (e.data && e.data.say != null) { if (say) say(e.data.say, e.data.at); return; }
      e.data && e.data.ok ? res(e.data.out) : rej(new Error((e.data && e.data.error) || "The finishing stopped."));
    };
    w.onerror = (e) => rej(new Error(e.message || "The finishing stopped."));
    w.postMessage(job, job.samples ? [job.samples.buffer] : []);
  });
}
// Why a recording won't open, from its own bytes, in words the reader can act on.
function rdWhy(u8) {
  if (!u8.length) return "The file is empty (0 bytes) on this Mac. If Finder shows a cloud beside it, right-click it and choose Download Now, then press Carry on.";
  const has = (t) => { const c = [...t].map((x) => x.charCodeAt(0)); outer: for (let i = 0; i + 4 <= u8.length; i++) { for (let k = 0; k < 4; k++) if (u8[i + k] !== c[k]) continue outer; return true; } return false; };
  const tag = String.fromCharCode(...u8.subarray(4, 8));
  if (tag !== "ftyp") return "Chrome can't read it. Check it plays in QuickTime; if it does, tell Claude.";
  if (!has("moov")) return "The recording wasn't finished when it was saved, so no app can play it. An older copy (on the iPhone, or in a backup) may be whole.";
  if (has("alac")) return "It's Apple Lossless, and Sacristan couldn't read this one. In your copy of the Sacristy repo › tools, double-click Make readable copies, then press Carry on.";
  if (!has("mp4a")) return "It uses a kind of audio Chrome can't open. Check it plays in QuickTime, then tell Claude.";
  return "Chrome couldn't read the audio in it, though it looks like a normal recording. Check it plays in QuickTime, then press Carry on.";
}
// A readable copy: Make readable copies (tools/ in the Sacristy repo) has the Mac write a full-quality WAV of any
// recording Chrome couldn't open, at Readable copies/<same path>.wav in the cartridge folder. His recording is untouched.
async function rdCopy(rec) {
  const parts = ("Readable copies/" + rec.file.path.replace(/\.[^./]+$/, "") + ".wav").split("/"), name = parts.pop();
  try { let d = state.root; for (const p of parts) d = await d.getDirectoryHandle(p); return await (await d.getFileHandle(name)).getFile(); }
  catch (e) { return null; }
}
// Read here when Chrome can't: Apple Lossless (Voice Memos), decoded by Media, at 48 kHz, one channel.
// Returns the samples (with .unread, the moments it couldn't read, in seconds), or { why } when it's ALAC and failed.
async function rdMedia(f) {
  let r = null;
  try { r = await Media.open(f); } catch (e) { return e instanceof Media.Unreadable && e.why === "alac" ? { why: e.message } : null; }
  if (!r || r.kind !== "m4a-alac") return null;
  try { const x = Finish.resample(await Media.whole(r), r.sampleRate, Finish.SR); x.unread = r.unread(); return x; }
  catch (e) { return { why: (e && e.message) || String(e) }; }
}
async function rdDecode(rec) {
  const f = await rec.file.handle.getFile(), ab = await f.arrayBuffer();
  const dec = (x) => new OfflineAudioContext(1, 1, Finish.SR).decodeAudioData(x);   // decoded at 48 kHz
  let buf;
  try { buf = await dec(ab.slice(0)); }
  catch (e) {
    const m = await rdMedia(f);
    if (m && !m.why) return m;
    const c = await rdCopy(rec);
    try { if (!c || !c.size) throw e; buf = await dec(await c.arrayBuffer()); }
    catch (e2) { throw new Error(m ? `It's Apple Lossless, and Sacristan couldn't read it (${m.why.replace(/^ALAC: /, "")}). Tell Claude, with this report. Make readable copies (Sacristy repo › tools) can make a copy Finish reads in the meantime.` : rdWhy(new Uint8Array(ab))); }
  }
  const n = buf.numberOfChannels, x = new Float32Array(buf.length);
  for (let c = 0; c < n; c++) { const ch = buf.getChannelData(c); for (let i = 0; i < x.length; i++) x[i] += ch[i] / n; }
  return x;
}
function rdTags(rec) {
  const R = RD.cart.readings || {}, inBook = RD.r.tracks.filter((x) => x.b === rec.b);
  return rec.pieces.map((p) => ({ title: p.title, album: RD.cart.title, artist: RD.cart.narrator, albumArtist: RD.cart.title,
    track: `${inBook.findIndex((x) => x.id === p.id) + 1}/${inBook.length}`, disc: `${rec.b.n}/${RD.r.books.length}`, grouping: rec.b.name,
    genre: RD.cart.genre || "Spoken Word", year: CFG.year, language: RD.cart.language === "en" ? "eng" : RD.cart.language || null,
    encoder: `Sacristan (LAME, ${CFG.kbps} kbps mono)`, comment: R.translation ? { desc: "translation", text: R.translation } : null,
    user: { CARTRIDGE: RD.cart.id, TRACK_ID: p.id, SOURCE_FILE: rec.file.path } }));
}
// One recording, start to end: read, finish, write its MP3s, check they play back, note it as done.
async function rdOne(w, rec) {
  const samples = await rdDecode(rec);
  const out = await rdRun(w, { samples, sr: Finish.SR, splits: rec.splits.length ? rec.splits : null, kbps: CFG.kbps, tags: rdTags(rec) });
  const home = await rdOut(), pieces = [], warn = (out.qc.warnings || []).slice();
  for (let k = 0; k < out.pieces.length; k++) {
    const p = out.pieces[k], t = rec.pieces[k], t2 = RD.r.tracks.find((x) => x.id === t.id), place = rdPlace(t2);
    let tpMp3 = null;
    try { const ab = await new OfflineAudioContext(1, 1, 44100).decodeAudioData(p.bytes.slice().buffer); tpMp3 = Math.round(Finish.truePeakDb(ab.getChannelData(0)) * 10) / 10; } catch (e) { warn.push("Its MP3 didn't play back here."); }
    if (tpMp3 != null && tpMp3 > RD_MP3_CEIL) warn.push(`The MP3 peaks at ${tpMp3} dB, above the ${RD_MP3_CEIL} dB ceiling for MP3s.`);
    const fh = await (await home.getDirectoryHandle(place[0], { create: true })).getFileHandle(place[1], { create: true }), wr = await fh.createWritable();
    await wr.write(p.bytes); await wr.close();
    pieces.push({ id: t.id, title: t.title, place, bytes: p.bytes.length, crc: Finish.crcEnd(Finish.crc32(p.bytes)), seconds: Math.round(p.seconds * 100) / 100, loudnessLUFS: p.loudnessLUFS, truePeakDb: p.truePeakDb, truePeakMp3Db: tpMp3 });
  }
  RD.log.recordings[rec.key] = { sig: rdSig(rec), source: rec.file.path, finishedAt: new Date().toISOString(), pieces,
    qc: { checks: out.qc.checks, roomFloorDb: out.qc.roomFloorDb, noiseReduction: out.qc.noiseReduction, warnings: warn, fixed: out.qc.fixed || [], splitAtS: out.qc.splitAtS || [], splitPauseS: out.qc.splitPauseS || [], finishVersion: out.qc.finishVersion } };
}
const rdSave = () => saveFinished(RD.log);
/* The checks changed after the first run (qc.checks 2): what a recording finished before that said is looked at again,
   without finishing it again. MP3s: an MP3 always peaks a little above the audio it was made from, so its ceiling is
   -1 dB (AES TD1008, for lossy files); the audio itself still stops at -3 dB. A few full-scale samples, or a room at
   -40 dB or quieter, aren't worth a listen. "Cut off" is checked again on the recording itself (Finish.endCheck). */
const RD_MP3_CEIL = -1;
async function rdRecheck(say) {
  const old = RD.r.recordings.filter((rec) => rdIsDone(rec) && (RD.log.recordings[rec.key].qc || {}).checks !== 2);
  let k = 0;
  for (const rec of old) {
    if (RD.stop) return;
    const e = RD.log.recordings[rec.key], q = e.qc, w = [];
    for (const x of q.warnings || []) {
      if (/^The MP3 peaks at/.test(x) || /^The room was noisy/.test(x)) continue;
      const c = /^It clipped \((\d+) samples/.exec(x);
      if (c) { if (+c[1] >= Finish.CLIP_MIN) w.push(x); continue; }
      if (/^It may be cut off/.test(x)) {
        try { if (Finish.endCheck(await rdDecode(rec), Finish.SR).cutOff) w.push(x); } catch (err) { w.push(x); }
        if (++k % 5 === 0) say(`Checking the ends of recordings again: ${fmtN(k)}`);
        continue;
      }
      w.push(x);
    }
    if (q.roomFloorDb != null && q.roomFloorDb > Finish.NOISY_DB) w.push(`The room was noisy (${Math.round(q.roomFloorDb)} dB before cleaning). Listen for hiss or a watery sound.`);
    for (const p of e.pieces) if (p.truePeakMp3Db != null && p.truePeakMp3Db > RD_MP3_CEIL) w.push(`The MP3 peaks at ${p.truePeakMp3Db} dB, above the ${RD_MP3_CEIL} dB ceiling for MP3s.`);
    q.warnings = w; q.checks = 2;
  }
  if (old.length) await rdSave();
}

/* ---------- the cartridge Verger plays: the year, a day at a time, and every book on the shelf ---------- */
function rdDone() {   // {trackId: {seconds}} for every finished piece
  const done = {};
  for (const rec of RD.r.recordings) { if (!rdIsDone(rec)) continue; for (const p of RD.log.recordings[rec.key].pieces) done[p.id] = { seconds: p.seconds }; }
  return done;
}
async function rdPack(say) {
  DISC_TIDIED = [];
  const done = rdDone(), man = Readings.manifest(RD.cart, RD.r, done);
  man.version = new Date().toISOString().slice(0, 10);
  const pics = await picPack(man, bookPictures());   // its pictures, if it has any: in verger.json, and their files after the recordings
  const home = await rdOut(), byId = {};
  for (const rec of RD.r.recordings) if (rdIsDone(rec)) for (const p of RD.log.recordings[rec.key].pieces) byId[p.id] = p;
  // the year as playlists beside the book folders, for a plain player
  const year = await home.getDirectoryHandle("The Year", { create: true });
  for (const pl of Readings.playlists(RD.r, (id) => (byId[id] ? byId[id].place.join("/") : null))) {
    const w = await (await year.getFileHandle(pl.name, { create: true })).createWritable(); await w.write(pl.text); await w.close();
  }
  const fin = (await fdFin()) || await dir("Finished");
  if(RD.cart.readings.outputTitle) await protectRenamedCopy(fin,RD.cart);
  man.exportedAt = new Date().toISOString();
    const w = await beginEdition(fin,{signature:rdMadeOf(),count:man.tracks.length,unit:"tracks",waiting:RD.r.errors.length+RD.r.recordings.filter((rec) => !rdIsDone(rec)).length}), entries = [];
  let off = 0;
  const put = async (bytes) => { await w.write(bytes); off += bytes.length; };
  const add = async (name, data, size, crc, meth) => { entries.push({ name, crc, csize: data.length, size, method: meth, off }); await put(Finish.zipLocal(name, crc, data.length, size, meth)); await put(data); };
  try {
    const json = new TextEncoder().encode(JSON.stringify(man));
    let body = json, method = 0;
    if (window.CompressionStream) { body = new Uint8Array(await new Response(new Blob([json]).stream().pipeThrough(new CompressionStream("deflate-raw"))).arrayBuffer()); method = 8; }
    await add("verger.json", body, json.length, Finish.crcEnd(Finish.crc32(json)), method);
    let i = 0;
    for (const t of man.tracks) {
      const p = byId[t.id];
      const data = new Uint8Array(await (await (await (await home.getDirectoryHandle(p.place[0])).getFileHandle(p.place[1])).getFile()).arrayBuffer());
      const crc = Finish.crcEnd(Finish.crc32(data));
      if (crc !== p.crc) throw new Error(`${p.place.join(" › ")} changed after it was finished. Press Finish and pack again to make it once more.`);
      if (off + data.length > 4.1e9) throw new Error("The cartridge would be over 4 GB, too large for a phone to read.");
      await add(t.src, data, data.length, crc, 0);
      if (++i % 10 === 0) say(`Packing the cartridge for Verger: ${fmtN(i)} of ${fmtN(man.tracks.length)}`, i / man.tracks.length);
    }
    for (const f of pics.files) await add(f.src, f.data, f.data.length, Finish.crcEnd(Finish.crc32(f.data)), 0);
    await MBH.plain(state.root, RD.cart.title, man.tracks.length, add);   // How this was made: brought in from files, and any AI help (madebyhand-studio.js)
    for (const part of Finish.zipCentral(entries, off)) await w.write(part);
    await w.close();
  } catch (e) { try { await w.abort(); } catch (e2) {} throw e; }
  try { DISC_TIDIED = await tidyCartridges(fin, RD.cart, DISC_NAME); } catch (e) {}

  return { tracks: man.tracks.length, days: man.steps.filter((s) => s.tracks.length).length, bytes: off, pictures: (man.pictures || []).length, pictureNotes: pics.problems };
}

/* ---------- one page to check instead of listening to 89 hours ---------- */
async function rdReport() {
  const esc = (x) => String(x).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
  const look = [], bad = [], cuts = [], rows = [];
  let secs = 0, n = 0;
  for (const rec of RD.r.recordings) {
    const e = RD.log.recordings[rec.key];
    if (!e) continue;
    if (e.error) { bad.push(`<li><b>${esc(rec.file.path)}</b>: ${esc(e.error)}</li>`); continue; }
    n++; for (const p of e.pieces) secs += p.seconds;
    const q = e.qc, notes = [];
    for (const x of q.warnings || []) notes.push(`<span class="warn">Worth a listen:</span> ${esc(x)}`);
    for (const p of e.pieces) if (Math.abs(p.loudnessLUFS + 18) > 1) notes.push(`<span class="warn">Loudness ${p.loudnessLUFS} LUFS</span> in ${esc(p.title)}.`);
    (q.splitAtS || []).forEach((at, k) => cuts.push(`<li><b>${esc(rec.pieces[k].title)}</b> ends at ${Lib.clock(at)} of ${esc(rec.file.path)}${q.splitPauseS[k] != null ? `, in a ${q.splitPauseS[k]} s pause` : ", where you said"}. Listen there: the last words before it should be the end of verse ${rec.splits[k].verse - 1}.</li>`));
    if (notes.length) look.push(`<li><b>${esc(e.pieces.map((p) => p.title).join(" and "))}</b> (${esc(rec.file.path)}): ${notes.join(" ")}</li>`);
    const fixed = (q.fixed || []).length ? esc(q.fixed.join(" ")) : "";
    rows.push(`<tr><td>${esc(e.pieces.map((p) => p.title).join(", "))}</td><td>${e.pieces.map((p) => Lib.clock(p.seconds)).join(", ")}</td><td>${e.pieces.map((p) => p.loudnessLUFS).join(", ")}</td><td>${e.pieces.map((p) => p.truePeakMp3Db ?? p.truePeakDb).join(", ")}</td><td>${q.noiseReduction}</td><td>${fixed}</td></tr>`);
  }
  const head = bad.length ? `${bad.length} recording${bad.length > 1 ? "s" : ""} couldn't be read.` : look.length ? `${fmtN(n)} recordings finished. ${look.length} are worth a listen.` : `All ${fmtN(n)} recordings are finished and good.`;
  const notes = RD.r.notes.map((x) => `<li>${esc(x)}</li>`).join("");
  const html = `<!doctype html><meta charset="utf-8"><title>Quality report · ${esc(RD.cart.title)}</title>
<style>body{font:15px/1.45 -apple-system,system-ui,sans-serif;max-width:1040px;margin:32px auto;padding:0 18px;color:#222}h1{font-size:22px;margin:0}h2{font-size:16px;margin:28px 0 8px}
p.top{font-size:18px;margin:10px 0 18px}table{border-collapse:collapse;width:100%;font-size:13px}td,th{text-align:left;vertical-align:top;padding:5px 8px;border-bottom:1px solid #e3e3e3}
th{font-size:11px;text-transform:uppercase;color:#777}.bad{color:#b3261e}.warn{color:#9a6200}li{margin:4px 0}small{color:#777}</style>
<h1>${esc(RD.cart.title)}: quality report</h1><p class="top">${esc(head)} ${hm(secs)} in all.</p>
${bad.length ? `<h2 class="bad">Couldn't be read</h2><ul>${bad.join("")}</ul><p><small>Each says why. Once it's sorted, press Carry on: only these are tried again.</small></p>` : ""}
${cuts.length ? `<h2>Where a chapter is divided between two days</h2><ul>${cuts.join("")}</ul><p><small>If a cut is in the wrong place, write the right moment (minutes:seconds into the recording) in Source/splits.tsv, then press Finish and pack again. Only that chapter is made again.</small></p>` : ""}
${look.length ? `<h2>Worth a listen</h2><ul>${look.join("")}</ul>` : ""}
${notes ? `<h2>About the plan and the files</h2><ul>${notes}</ul>` : ""}
<details><summary>Every recording</summary><table><tr><th>Track</th><th>Length</th><th>LUFS</th><th>Peak dB</th><th>Noise reduction</th><th>Taken out</th></tr>${rows.join("\n")}</table></details>
<p><small>Made ${new Date().toLocaleString()} by Sacristan. Loudness aims at -18 LUFS (within 1 is right). Peaks stay at -3 dB or below before the MP3 is made; an MP3 adds a little, so its own ceiling is -1 dB. Noise reduction runs from 0 (none needed) to 0.9.</small></p>`;
  await writeFile("Finished/Quality report.html", new Blob([html], { type: "text/html" }));
  return html;
}

/* ---------- the screen ---------- */
function rdCounts() {
  const all = RD.r.recordings, done = all.filter(rdIsDone), bad = all.filter((r) => { const e = RD.log.recordings[r.key]; return e && e.error && e.sig === rdSig(r); });
  return { all, done, bad, left: all.filter((r) => !rdIsDone(r)) };
}
function rdPaint(line) {
  const c = rdCounts();
  $("rdBig").innerHTML = `${fmtN(c.done.length)} <span>of ${fmtRecs(c.all.length)} finished</span>`;
  $("rdBar").style.width = `${(c.done.length / Math.max(1, c.all.length)) * 100}%`;
  $("rdCard").classList.toggle("full", c.left.length === 0);
  if (line != null) $("rdLine").textContent = line;
}
async function showReadings() {
  show("readings"); showEdition($("rdBig").parentElement);
  $("rdTitle").textContent = RD.cart.title;
  $("rdSub").textContent = "Looking at your recordings…"; $("rdGo").disabled = true; $("rdNotes").classList.add("hidden"); $("rdRes").classList.add("hidden");
  try { await rdResolve(); }
  catch (e) { if (e.moved) return; $("rdSub").textContent = ""; rdResult(sayWhy(e), "bad"); return; }
  const r = RD.r, books = new Set(r.recordings.map((x) => x.b)).size;
  $("rdSub").textContent = `${fmtN(r.recordings.length)} recordings in ${books} books, on ${r.days.length} days.`;
  if (r.errors.length) { rdResult("The plan needs a fix before this can be finished:\n" + r.errors.slice(0, 12).map((x) => "• " + x).join("\n") + (r.errors.length > 12 ? `\n…and ${r.errors.length - 12} more.` : ""), "bad"); rdPaint(""); return; }
  if (r.notes.length) { $("rdNoteList").innerHTML = ""; for (const n of r.notes) { const li = document.createElement("li"); li.textContent = n; $("rdNoteList").append(li); } $("rdNotes").classList.remove("hidden"); }
  await rdCheckFiles();
  const c = rdCounts();
  rdPaint(c.left.length ? `Each recording is finished once, then the cartridge is packed. You can stop any time and carry on later.` : `Everything is finished. Pack again any time.`);
  $("rdGo").textContent = c.left.length ? (c.done.length ? "Carry on" : "Finish and pack") : "Pack again";
  $("rdGo").disabled = false;
  $("rdGo").onclick = rdStart; $("rdStop").onclick = () => { RD.stop = true; $("rdStop").disabled = true; $("rdLine").textContent = "Stopping after the recordings in hand…"; };
  $("rdReport").onclick = rdOpenReport;
  $("rdReport").classList.toggle("hidden", !(await readFile("Finished/Quality report.html").then(() => true, () => false)));
}
function rdResult(text, cls) { const b = $("rdRes"); b.textContent = text; b.className = "result " + (cls || ""); b.classList.remove("hidden"); }
async function rdOpenReport() {
  try { await navReport(await readFile("Finished/Quality report.html")); }
  catch (e) { toast("The report is in the Finished folder."); }
}
async function rdKeepAwake(on) {
  try {
    if (on && "wakeLock" in navigator && !RD.wake) { RD.wake = await navigator.wakeLock.request("screen"); RD.wake.addEventListener("release", () => (RD.wake = null)); }
    if (!on && RD.wake) { await RD.wake.release(); RD.wake = null; }
  } catch (e) {}
}
document.addEventListener("visibilitychange", () => { if (RD.running && !document.hidden) rdKeepAwake(true); });
window.addEventListener("beforeunload", (e) => { if (RD.running) { e.preventDefault(); e.returnValue = ""; } });
async function rdStart() {
  if (RD.running) return;
  RD.running = true; RD.stop = false; state.busy = true;
  $("rdGo").classList.add("hidden"); $("rdStop").classList.remove("hidden"); $("rdStop").disabled = false; $("rdRes").classList.add("hidden");
  await rdKeepAwake(true);
  const workers = await rdWorkers();
  try {
    await rdResolve(); await rdCheckFiles();
    const todo = rdCounts().left, total = todo.length, t0 = Date.now();
    let next = 0, finished = 0, since = 0, failed = 0;
    const tick = () => {
      const el = (Date.now() - t0) / 1000, left = finished ? (el / finished) * (total - finished) : 0;
      rdPaint(total ? `Finishing ${fmtN(finished)} of ${fmtN(total)}${finished >= 3 ? `, about ${hm(left)} left` : ""}. Keep this window open; the screen can dim.` : "");
    };
    tick();
    const lane = async (w) => {
      while (!RD.stop && next < todo.length) {
        const rec = todo[next++];
        try { await rdOne(w, rec); }
        catch (e) { failed++; RD.log.recordings[rec.key] = { sig: rdSig(rec), source: rec.file.path, error: sayWhy(e) }; }
        finished++;
        if (++since >= 10) { since = 0; await rdSave(); }
        tick();
      }
    };
    await finishLanes(workers,lane,RD);
    await rdSave();
    if (RD.stop) { rdPaint(rdCounts().left.length ? "Stopped. Everything finished so far is kept. Press Carry on to go on." : "Stopped. All recordings finished. ZIP unchanged. Press Pack again."); return; }
    await rdRecheck((msg) => rdPaint(msg));
    if (RD.stop) { rdPaint(rdCounts().left.length ? "Stopped. Everything finished so far is kept. Press Carry on to go on." : "Stopped. All recordings finished. ZIP unchanged. Press Pack again."); return; }
    if (failed) {
      await rdReport();
      $("rdReport").classList.remove("hidden");
      const names = Object.values(RD.log.recordings).filter(e => e.error).map(e => e.source);
      throw Error(names.join(", ") + " couldn't be read. ZIP unchanged. Check the quality report and try again");
    }
    $("rdStop").disabled = true;
    rdPaint("Packing the cartridge for Verger…");
    const out = await rdPack((msg, f) => rdPaint(msg));
    await rdReport().catch(() => toast("ZIP packed. Could not save the quality report."));
    const where = state.lib ? `${outName()} › ${DISC_NAME}` : `${state.root.name} › Finished › ${DISC_NAME}`;
    rdPaint(`Packed: ${fmtN(out.tracks)} chapters on ${out.days} ${out.days===1?"day":"days"}${out.pictures ? `, with ${out.pictures} pictures` : ""}, ${whMB(out.bytes)}.`);
    rdResult(`${RD.cart.title} is ready: ${where}.${DISC_TIDIED.length ? ` Earlier files kept: ${DISC_TIDIED.join(" and ")}.` : ""}${failed ? ` ${failed} recording${failed > 1 ? "s" : ""} couldn't be read; the quality report says which.` : ""} The quality report lists anything worth a listen.` + qualityAdvice(RD.log), failed || qualityAdvice(RD.log) ? "warn" : "good");
    $("rdReport").classList.remove("hidden");
  } catch (e) {
    await rdSave().catch(() => {});
    rdResult(`Couldn't finish: ${sayWhy(e)} Everything finished so far is kept.`, "bad");
  } finally {
    for (const w of workers) w.terminate();
    showEdition($("rdBig").parentElement);
    RD.running = false; state.busy = false; await rdKeepAwake(false);
    $("rdStop").classList.add("hidden"); $("rdGo").classList.remove("hidden");
    const c = rdCounts(); $("rdGo").textContent = c.left.length ? "Carry on" : "Pack again";
  }
}
