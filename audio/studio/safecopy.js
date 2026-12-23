/* ---------- a safe copy: everything in Sacristy, on a drive, every file checked ----------
   One press on Home. The first time, the reader picks a drive; after that the same press brings the copy up to date.
   On the drive, in "Sacristy safe copy":
     Sacristy/          the folder as it is now, file for file. It opens on its own, with or without these apps.
     Earlier/<when>/    what a later copy replaced or no longer found, so a mistake here never becomes one there too.
     SHA256.json        every file's fingerprint. tools/archive.py reads the same file, so either can check the other's.
     Safe copy.json     when it was made and checked, and what each file was then
     Sacristy apps.zip  the apps themselves, when there's internet to fetch them
   What it never does: change anything in Sacristy, or take a file out of the copy without keeping it in Earlier. (Two
   exceptions, neither a loss: a file only moved or renamed is already there under its new name; and of each packed
   .verger.zip, which can always be packed again, one earlier one is kept.)
   Every file written is read back and compared. Every thirty days the whole copy is read again, and a file the drive
   has spoiled is put right from Sacristy. */
const SC_README = `A SAFE COPY OF A SACRISTY FOLDER

Made by Sacristan, the studio, and brought up to date each time "Copy now" is pressed there.

  - Sacristy is the whole folder as it was: every recording, script and finished cartridge.
  - Earlier holds what a later copy replaced, by date, and files no longer in Sacristy. If something
    is missing or wrong, look here. If the drive fills up, the oldest dates can go.
  - Sacristy apps.zip is the studio and the player. Unzip it and open index.html in Chrome.
  - SHA256.json lists the fingerprint of every file, so a damaged one can be found.

To get everything back:
  - In Sacristan (xyobro.github.io/sacristy), press Open existing, then Bring back a safe copy.
  - Or, with no apps at all, copy the Sacristy folder from here to a computer. That's all it is.

Please don't work in this copy. Bring it back first, and leave this one as it is.
`;
const SafeCopy = (() => {
const FOLDER = "Sacristy safe copy", LIVE = "Sacristy", EARLIER = "Earlier", SUMS = "SHA256.json", RECORD = "Safe copy.json", README_NAME = "READ ME FIRST.txt", APPS = "Sacristy apps.zip";
const PIECE = 8 << 20, WHOLE = 32 << 20, RECHECK = 30 * 864e5;
// Files a computer leaves about by itself. tools/archive.py passes over the same ones.
const junk = (n) => /^(\.DS_Store|\._.*|\.localized|Icon\r|Thumbs\.db|desktop\.ini|\.Trashes|\.Spotlight-V100|\.fseventsd|\.TemporaryItems)$/i.test(n) || /\.crswap$/i.test(n);
const keyOf = (p) => p.normalize("NFC");   // some drives spell é another way
const packed = (p) => /\.verger\.zip$/i.test(p);

/* ---------- fingerprints ---------- */
const K = new Uint32Array(64), H0 = new Uint32Array(8);
{ let n = 0; for (let x = 2; n < 64; x++) { let prime = true; for (let d = 2; d * d <= x; d++) if (x % d === 0) { prime = false; break; } if (!prime) continue; const f = (v) => ((v - Math.floor(v)) * 4294967296) >>> 0; if (n < 8) H0[n] = f(Math.sqrt(x)); K[n++] = f(Math.cbrt(x)); } }
// SHA-256 a piece at a time, for a file too long to hold at once (the browser's own takes only whole ones)
function sha256() {
  const h = H0.slice(), w = new Uint32Array(64), rest = new Uint8Array(64); let held = 0, total = 0;
  const block = (b, o) => {
    for (let i = 0; i < 16; i++, o += 4) w[i] = (b[o] << 24) | (b[o + 1] << 16) | (b[o + 2] << 8) | b[o + 3];
    for (let i = 16; i < 64; i++) { const x = w[i - 15], y = w[i - 2]; w[i] = (w[i - 16] + ((x >>> 7 | x << 25) ^ (x >>> 18 | x << 14) ^ (x >>> 3)) + w[i - 7] + ((y >>> 17 | y << 15) ^ (y >>> 19 | y << 13) ^ (y >>> 10))) | 0; }
    let a = h[0] | 0, b1 = h[1] | 0, c = h[2] | 0, d = h[3] | 0, e = h[4] | 0, f = h[5] | 0, g = h[6] | 0, k = h[7] | 0;
    for (let i = 0; i < 64; i++) {
      const t1 = (k + ((e >>> 6 | e << 26) ^ (e >>> 11 | e << 21) ^ (e >>> 25 | e << 7)) + ((e & f) ^ (~e & g)) + K[i] + w[i]) | 0, t2 = (((a >>> 2 | a << 30) ^ (a >>> 13 | a << 19) ^ (a >>> 22 | a << 10)) + ((a & b1) ^ (a & c) ^ (b1 & c))) | 0;
      k = g; g = f; f = e; e = (d + t1) | 0; d = c; c = b1; b1 = a; a = (t1 + t2) | 0;
    }
    h[0] += a; h[1] += b1; h[2] += c; h[3] += d; h[4] += e; h[5] += f; h[6] += g; h[7] += k;
  };
  return {
    add(b) { total += b.length; let o = 0; if (held) { const n = Math.min(64 - held, b.length); rest.set(b.subarray(0, n), held); held += n; o = n; if (held < 64) return; block(rest, 0); held = 0; } for (; o + 64 <= b.length; o += 64) block(b, o); if (o < b.length) { rest.set(b.subarray(o)); held = b.length - o; } },
    hex() { const end = new Uint8Array(held < 56 ? 64 : 128); end.set(rest.subarray(0, held)); end[held] = 0x80; const v = new DataView(end.buffer); v.setUint32(end.length - 8, Math.floor(total / 536870912)); v.setUint32(end.length - 4, (total * 8) >>> 0); for (let o = 0; o < end.length; o += 64) block(end, o); return [...h].map((x) => x.toString(16).padStart(8, "0")).join(""); },
  };
}
const hexOf = (buf) => [...new Uint8Array(buf)].map((x) => x.toString(16).padStart(2, "0")).join("");
const halt = () => { throw Object.assign(new Error("Stopped."), { name: "AbortError" }); };
// A file's fingerprint; each piece can be handed on as it's read (writing the copy)
async function shaOf(file, { also = null, stop = null } = {}) {
  if (file.size <= WHOLE) { const buf = await file.arrayBuffer(); if (also) await also(new Uint8Array(buf)); return hexOf(await crypto.subtle.digest("SHA-256", buf)); }
  const h = sha256();
  for (let o = 0; o < file.size; o += PIECE) { if (stop && stop()) halt(); const b = new Uint8Array(await file.slice(o, o + PIECE).arrayBuffer()); h.add(b); if (also) await also(b); }
  return h.hex();
}

/* ---------- files ---------- */
async function at(root, path, create = false) { let d = root; const parts = path.split("/"), name = parts.pop(); for (const x of parts) d = await d.getDirectoryHandle(x, { create }); return { dir: d, name }; }
async function readJSON(root, name) { try { const v = JSON.parse(await (await (await root.getFileHandle(name)).getFile()).text()); return v && typeof v === "object" && !Array.isArray(v) ? v : {}; } catch (e) { if (missingFile(e) || e instanceof SyntaxError) return {}; throw e; } }
async function writeText(root, name, text) {
  const h = await root.getFileHandle(name, { create: true }), w = await h.createWritable();
  try { await w.write(text); await w.close(); } catch (e) { await w.abort().catch(() => {}); throw e; }
  if (await (await h.getFile()).text() !== text) throw new Error(`${name} didn't save properly on the drive.`);
}
// Written, read back, compared. What was there before stays until the new one is whole (Chrome swaps them on close), and
// a new file that couldn't be written isn't left there empty.
async function put(file, root, path, stop) {
  const { dir, name } = await at(root, path, true), had = await hasFile(dir, name), h = await dir.getFileHandle(name, { create: true }); let sha;
  try {
    const w = await h.createWritable();
    try { sha = await shaOf(file, { also: (b) => w.write(b), stop }); await w.close(); } catch (e) { await w.abort().catch(() => {}); throw e; }
  } catch (e) { if (!had) await dir.removeEntry(name).catch(() => {}); throw e; }
  if (await shaOf(await h.getFile(), { stop }) !== sha) throw new Error("The copy didn't match. The drive may be failing.");
  return sha;
}
// Everything under a folder. away: in iCloud and not on this computer. A folder that can't be read stops it all.
async function survey(root) {
  const files = new Map(), dirs = [], away = [];
  await (async function walk(d, p) {
    for await (const [n, e] of d.entries()) {
      if (junk(n)) continue;
      const cloud = e.kind === "file" && /^\.(.+)\.icloud$/.exec(n); if (cloud) { away.push(p + cloud[1]); continue; }
      if (e.kind === "directory") { dirs.push(p + n); await walk(e, p + n + "/"); }
      else files.set(keyOf(p + n), { path: p + n, h: e });
    }
  })(root, "");
  return { files, dirs, away };
}
const stamp = (d = new Date()) => { const z = (n) => String(n).padStart(2, "0"); return `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())} ${z(d.getHours())}.${z(d.getMinutes())}.${z(d.getSeconds())}`; };
const fold = (k) => k.toLowerCase();   // most Mac drives take Day 01 and day 01 for one name
const OURS = [LIVE, EARLIER, SUMS, RECORD, README_NAME, APPS];
const isCopy = async (h) => !!h && (await hasFile(h, RECORD)) && !!(await hasDir(h, LIVE));
// A problem with the drive itself, or the reader's own Stop: nothing more can be done until it's put right
const ends = (e) => refused(e) || /^(AbortError|QuotaExceededError)$/.test(e?.name || "") || /storage quota|no space left/i.test(e?.message || "");

/* ---------- the copy, brought up to date ----------
   In this order, so that being stopped anywhere loses nothing: mark the copy unfinished; for each file that changed, keep
   the old one in Earlier, then swap in the new one; look at the drive again; only then take out what's gone from Sacristy. */
async function update(home, copy, { say = () => {}, stop = () => false, full = false, sure = false } = {}) {
  const live = await copy.getDirectoryHandle(LIVE, { create: true }), was = await readJSON(copy, RECORD), then = was.files || {}, base = stamp();
  say({ line: "Looking at what's there…" });
  const src = await survey(home), dst = await survey(live), now = {}, gone = new Set(), left = src.away.map((p) => ({ path: p, why: "still only in iCloud" }));
  if (!src.files.size) throw fdErr(src.away.length ? `Everything in ${home.name} is still only in iCloud. In Finder, right-click it, choose Download Now, then try again.` : `There's nothing in ${home.name} to copy.`);
  const wanted = new Set([...src.files.keys(), ...src.away.map(keyOf)].map(fold)), dstFold = new Map([...dst.files.keys()].map((k) => [fold(k), k]));
  const lost = [...dst.files.keys()].filter((k) => !wanted.has(fold(k)));
  // The wrong Sacristy, or one that iCloud has only half brought down, would empty the copy into Earlier: ask first
  if (!sure && lost.length > 10 && lost.length > dst.files.size / 5) throw Object.assign(new Error("Too much is gone."), { name: "GoneError", gone: lost.length, of: dst.files.size });
  let when = base; if (await hasDir(copy, EARLIER)) for (let k = 2; await hasDir(await copy.getDirectoryHandle(EARLIER), when); k++) when = `${base} (${k})`;
  const record = (more) => writeText(copy, RECORD, JSON.stringify({ what: "A safe copy of a Sacristy folder, made by Sacristan. READ ME FIRST.txt says how to use it.", made: was.made || null, checked: was.checked || null, unfinished: true, left: [], count: was.count || 0, bytes: was.bytes || 0, apps: was.apps || null, files: then, ...more }));
  let copied = 0, bytes = 0, aside = 0, mended = 0; const read = new Set(), tried = new Set();   // read: compared, byte for byte, this time. tried: a new one was started on
  // The one on the drive, kept in Earlier. take: and then taken out of the copy. Gives back a way to undo it, for when the
  // new one never came: with the old one still in its place, a second copy in Earlier would only fill the drive.
  const setAside = async (k, take) => {
    const x = dst.files.get(k), old = await x.h.getFile(), a = await at(live, x.path), zip = packed(k); let undo = async () => {}; const to = zip ? `${EARLIER}/Packed before/${x.path}` : `${EARLIER}/${when}/${x.path}`; let moved = false;
    if (old.size || then[k]) {   // an empty file nobody recorded is what a stop part way leaves: nothing to keep
      if (take && !zip && typeof x.h.move === "function") try { const b = await at(copy, to, true); await x.h.move(b.dir, b.name); moved = await hasFile(b.dir, b.name) && !(await hasFile(a.dir, a.name)); } catch (e) {}
      if (!moved) { const sha = await put(old, copy, to, stop); if (!take && !zip) undo = async () => { try { if (await shaOf(await x.h.getFile()) !== sha) return; const b = await at(copy, to); await b.dir.removeEntry(b.name); aside--; } catch (e) {} }; }
      aside++;
    }
    if (take) { if (!moved) await a.dir.removeEntry(a.name); gone.add(k); }
    return undo;
  };
  const again = (k) => (tried.has(k) ? { ...then[k], modified: null } : then[k]);   // what was there before, to be compared next time and not taken on trust
  // what the fingerprints say is what's on the drive, whether this finishes or stops part way
  const save = async (done, checked) => {
    const files = { ...now }; if (!done) for (const k in then) if (!files[k] && dst.files.has(keyOf(then[k].path)) && !gone.has(keyOf(then[k].path))) files[k] = again(k);
    const list = Object.values(files).sort((a, b) => (a.path < b.path ? -1 : 1)), total = list.reduce((n, f) => n + f.size, 0), made = done ? new Date().toISOString() : was.made || null;
    await writeText(copy, SUMS, JSON.stringify(Object.fromEntries(list.map((f) => [f.path, f.sha])), null, 2));
    await record({ made, checked: checked || was.checked || null, unfinished: !done, left: left.map((x) => x.path), count: list.length, bytes: total, files });
    return { made, count: list.length, bytes: total };
  };
  await record({}); if (!(await hasFile(copy, SUMS))) await writeText(copy, SUMS, "{}");
  let saved = Date.now(), saving = false; const checkpoint = async () => { if (saving || Date.now() - saved < 30000) return; saving = true; try { await save(false); } finally { saved = Date.now(); saving = false; } };   // so a crash or a pulled cable leaves a list that's nearly right
  try {
    await writeText(copy, README_NAME, SC_README);
    const todo = [...src.files.keys()]; let next = 0, seen = 0, over = false;
    const lane = async () => { while (next < todo.length && !over) {
      if (stop()) halt();
      await checkpoint(); const k = todo[next++], x = src.files.get(k); if (!x) return; let undo = null; const dk = dst.files.has(k) ? k : dstFold.get(fold(k)); seen++;
      try {
        const f = await x.h.getFile(), old = then[k], d = dst.files.get(dk), df = d && await d.h.getFile(), mine = { path: x.path, size: f.size, modified: f.lastModified };
        say({ line: x.path, done: seen, of: todo.length });
        if (old && df && old.size === f.size && old.modified === f.lastModified && df.size === f.size) { now[k] = { ...old }; continue; }
        if (df && df.size === f.size) { const sha = await shaOf(f, { stop }); if (sha === await shaOf(df, { stop })) { now[k] = { ...mine, sha }; read.add(k); continue; } }
        tried.add(k); if (d) undo = await setAside(dk, false);
        now[k] = { ...mine, sha: await put(f, live, x.path, stop) }; read.add(k); copied++; bytes += f.size;
      } catch (e) {   // full, refused, stopped, or the drive has gone: that's the end. Anything else is this one file's.
        if (undo) await undo();
        if (ends(e) || !(await hasFile(copy, README_NAME))) { over = true; throw e; } delete now[k]; left.push({ path: x.path, why: sayWhy(e) });
      }
    } };
    const lanes = await Promise.allSettled([lane(), lane(), lane()]), broke = lanes.find((r) => r.status === "rejected"); if (broke) throw broke.reason;
    // the drive, looked at again: each file is there, whole, under the name the drive gives it
    say({ line: "Making sure it's all there…" });
    const there = await survey(live), thereFold = new Map([...there.files.keys()].map((k) => [fold(k), k])), used = new Set(), missing = new Set();
    for (const k in now) {
      const tk = there.files.has(k) ? k : thereFold.get(fold(k)), x = there.files.get(tk), size = x ? (await x.h.getFile()).size : -1;
      if (size !== now[k].size) { missing.add(k); left.push({ path: now[k].path, why: "it isn't on the drive as it should be" }); delete now[k]; continue; }
      now[k].path = x.path; used.add(tk);
    }
    const unread = new Set(left.map((x) => fold(keyOf(x.path)))), here = new Set(Object.values(now).map((f) => f.sha));
    const shaThen = new Map(Object.values(then).map((f) => [keyOf(f.path), f.sha]));
    // no longer in Sacristy: into Earlier, unless the same file is in the copy already under its new name
    for (const k of there.files.keys()) {
      if (stop()) halt(); if (used.has(k) || unread.has(fold(k))) continue;
      if (!dst.files.has(k)) dst.files.set(k, there.files.get(k));
      const sha = shaThen.get(k);   // looked at again before it's taken out: the list may be from before a crash
      if (sha && here.has(sha) && await shaOf(await dst.files.get(k).h.getFile(), { stop }).catch(() => "") === sha) { const a = await at(live, dst.files.get(k).path); await a.dir.removeEntry(a.name); gone.add(k); } else await setAside(k, true);
    }
    for (const x of left) { const k = keyOf(x.path); if (!now[k] && !missing.has(k) && then[k] && there.files.has(keyOf(then[k].path))) now[k] = again(k); }   // there, only not to be read here just now
    const kept = new Set(src.dirs.map((d) => fold(keyOf(d)))); for (const d of src.dirs) { const a = await at(live, d, true); await a.dir.getDirectoryHandle(a.name, { create: true }).catch((e) => { if (e.name !== "TypeMismatchError") throw e; }); }
    for (const d of there.dirs.reverse()) if (!kept.has(fold(keyOf(d)))) try { const a = await at(live, d), h = await a.dir.getDirectoryHandle(a.name), rest = []; for await (const [n] of h.entries()) rest.push(n); if (rest.every(junk)) { for (const n of rest) await h.removeEntry(n, { recursive: true }); await a.dir.removeEntry(a.name); } } catch (e) {}
    let checked = null;
    if (full || !was.checked || Date.now() - Date.parse(was.checked) > RECHECK) {
      const all = Object.keys(now).filter((k) => !read.has(k)); let n = 0;
      for (const k of all) {
        if (stop()) halt(); say({ line: "Checking " + now[k].path, done: ++n, of: all.length });
        const a = await at(live, now[k].path); let sha = "", h = null; try { h = await a.dir.getFileHandle(a.name); sha = await shaOf(await h.getFile(), { stop }); } catch (e) { if (ends(e)) throw e; }
        if (sha === now[k].sha) continue;
        const x = src.files.get(k); if (!x) { left.push({ path: now[k].path, why: "the one on the drive is damaged" }); delete now[k]; continue; }
        if (h) try { await put(await h.getFile(), copy, `${EARLIER}/${when}/${now[k].path}`, stop); } catch (e) { if (ends(e)) throw e; }   // too damaged to read: nothing to keep
        const f = await x.h.getFile(); now[k] = { path: now[k].path, size: f.size, modified: f.lastModified, sha: await put(f, live, now[k].path, stop) }; mended++;
      }
      checked = new Date().toISOString();
    }
    const rec = await save(!left.length, left.length ? null : checked);
    return { ...rec, copied, added: bytes, aside, mended, left, full: !!checked };
  } catch (e) { await save(false).catch(() => {}); throw e; }
}
// The whole copy, read again, on its own: no Sacristy needed.
async function check(copy, { say = () => {}, stop = () => false } = {}) {
  const was = await readJSON(copy, RECORD), sums = await readJSON(copy, SUMS), names = Object.keys(sums), there = await survey(await copy.getDirectoryHandle(LIVE)), bad = [];
  if (!names.length) throw fdErr("This copy has no list of fingerprints, so it can't be checked.");
  const want = new Map(names.map((n) => [keyOf(n), n])); let n = 0;
  for (const [k, name] of want) {
    if (stop()) halt(); say({ line: name, done: ++n, of: names.length }); const x = there.files.get(k);
    if (!x) { bad.push({ path: name, why: "missing" }); continue; }
    try { if (await shaOf(await x.h.getFile(), { stop }) !== sums[name]) bad.push({ path: name, why: "not as it was" }); } catch (e) { if (ends(e)) throw e; bad.push({ path: name, why: sayWhy(e) }); }
  }
  for (const [k, x] of there.files) if (!want.has(k)) bad.push({ path: x.path, why: "not one of the files that were copied and checked" });
  if (was.files) await writeText(copy, RECORD, JSON.stringify({ ...was, checked: bad.length ? null : new Date().toISOString() })).catch(() => {});   // anything wrong: the next copy reads them all, and puts them right
  return { count: names.length, bad, unfinished: !!was.unfinished, made: was.made };
}
// Back from the drive, into a new folder. The copy isn't changed, and nothing that's already there is written over.
async function bringBack(copy, place, { say = () => {}, stop = () => false } = {}) {
  const sums = await readJSON(copy, SUMS), live = await survey(await copy.getDirectoryHandle(LIVE)), want = new Map(Object.keys(sums).map((n) => [keyOf(n), sums[n]])), bad = []; let n = 0;
  let name = LIVE; for (let k = 1; await hasDir(place, name); k++) name = `${LIVE} from the safe copy${k > 1 ? " " + k : ""}`;
  const home = await place.getDirectoryHandle(name, { create: true });
  for (const d of live.dirs) await at(home, d + "/x", true);
  for (const [k, x] of live.files) {
    if (stop()) halt(); say({ line: x.path, done: ++n, of: live.files.size });
    try { const sha = await put(await x.h.getFile(), home, x.path, stop); if (sha !== want.get(k)) bad.push({ path: x.path, why: want.has(k) ? "damaged on the drive" : "it was never copied whole" }); } catch (e) { if (ends(e)) throw e; bad.push({ path: x.path, why: sayWhy(e) }); }
  }
  for (const k of want.keys()) if (!live.files.has(k)) bad.push({ path: k, why: "missing from the drive" });
  return { home, name, count: live.files.size, bad, unfinished: !!(await readJSON(copy, RECORD)).unfinished };
}
// The apps, beside the recordings they made, so the drive is enough by itself. With no internet, left for next time.
async function apps(copy, stop = () => false) {
  if (!/^https?:$/.test(location.protocol)) return false;
  const ctl = new AbortController(), until = Date.now() + 90000, tick = setInterval(() => { if (stop() || Date.now() > until) ctl.abort(); }, 200), get = (u, ms) => fetch(u, { cache: "no-cache", signal: AbortSignal.any([ctl.signal, AbortSignal.timeout(ms)]) });
  try {
    const v = await (await get("../offline/version.json", 8000)).json(), was = await readJSON(copy, RECORD);
    if (!/^[0-9a-f]{64}$/.test(v.sha256 || "")) return false;
    if (was.apps?.sha256 === v.sha256 && await hasFile(copy, APPS)) return true;
    const blob = await (await get("../offline/Sacristy-apps.zip", 90000)).blob(); if (await shaOf(blob) !== v.sha256) return false;
    await put(blob, copy, APPS); await writeText(copy, RECORD, JSON.stringify({ ...was, apps: { version: v.version, sha256: v.sha256 } })); return true;
  } catch (e) { return false; } finally { clearInterval(tick); }
}

/* ---------- on screen ---------- */
const day = (iso) => new Date(iso).toLocaleString([], { dateStyle: "medium", timeStyle: "short" });
const files = (n) => `${fmtN(n)} ${n === 1 ? "file" : "files"}`;
const known = async () => ((await kv.get("safeCopies").catch(() => null)) || []).filter((c) => c && c.h);
async function remember(label, h, made) {
  const list = []; for (const c of await known()) if (!(await fdSame(c.h, h))) list.push(c); else label = label || c.label;
  await kv.set("safeCopies", [{ label: label || h.name, h, made }, ...list].slice(0, 6)); paint();
}
// Home's one line about it, beside the folder's name.
async function paint() {
  const el = $("safeBtn"); if (!el) return; const list = await known(), last = list.map((c) => c.made).filter(Boolean).sort().pop();
  el.textContent = last ? `Safe copy: ${new Date(last).toLocaleDateString([], { month: "short", day: "numeric", ...(new Date(last).getFullYear() === new Date().getFullYear() ? {} : { year: "numeric" }) })}` : "Make a safe copy";
  $("safeLine").classList.toggle("hidden", !(state.home || await kv.get("home").catch(() => null)));
}
let working = false, asked = false, pressed = false;
function box(title) {
  const d = $("safe"); if (!d.open) d.showModal(); d.replaceChildren(Object.assign(dvEl("h2", "", title), { id: "safeLabel" })); d.scrollTop = 0;
  const say = (t, cls = "") => { const p = dvEl("p", cls, t); d.append(p); return p; };
  const press = (t, go, primary, into = d) => { const b = dvEl("button", "btn" + (primary ? " primary" : ""), t); b.type = "button"; b.onclick = async () => { if (working || pressed) return; pressed = true; try { await go(); } catch (e) { if (e.name !== "AbortError") { note.textContent = sayWhy(e); d.append(note); } } finally { pressed = false; } }; into.append(b); return b; };
  const note = dvEl("p", "result bad"); note.setAttribute("role", "status"); return { d, say, press };
}
const onlyOurs = async (h) => { for await (const [n] of h.entries()) if (!junk(n) && !OURS.includes(n)) return false; return true; };   // empty, or a first copy stopped before it could say so
const pick = (id) => window.showDirectoryPicker({ id, mode: "readwrite" });
// A drive or a folder, chosen. The copy in it is found, or a place for a new one is made.
async function choose() {
  const p = await pick("sacristan-safe-copy"), home = state.home;
  if (await isCopy(p)) return { label: "", h: p };
  if (home && (await fdSame(home, p) || await fdInside(home, p))) throw fdErr(`That's inside ${home.name} itself. Pick a drive, or a folder on one.`);
  if (await fdIsStudio(p) || await hasDir(p, "Sources") || (await fdScanHome(p)).studios.length) throw fdErr(`“${p.name}” is a Sacristy folder itself. Pick the drive, or another folder on it.`);
  if (home && await fdInside(p, home)) throw fdErr(`${home.name} is already on that disk, so a copy there would be lost with it. Pick a drive you can unplug.`);
  const there = await hasDir(p, FOLDER); if (there && !(await isCopy(there)) && !(await onlyOurs(there))) throw fdErr(`“${p.name}” has a folder named ${FOLDER} with other things in it. Pick another place.`);
  return { label: p.name, h: there || await p.getDirectoryHandle(FOLDER, { create: true }) };
}
// The work, with its progress and a Stop. Nothing else in Sacristan runs meanwhile.
async function during(title, first, work) {
  return navigator.locks.request("sacristan-safe-copy", { ifAvailable: true }, (lock) => { if (!lock) throw fdErr("A safe copy is being made in another tab. Wait for that one."); return running(title, first, work); });
}
async function running(title, first, work) {
  const { d, say } = box(title); say(first); const bar = dvEl("div", "fd-bar"), fill = dvEl("i"), line = say("", "small faint"), b = dvEl("button", "btn", "Stop"); bar.append(fill); line.before(bar);
  b.type = "button"; b.onclick = () => { asked = true; b.disabled = true; b.textContent = "Stopping…"; }; d.append(b);
  const guard = (e) => { e.preventDefault(); e.returnValue = ""; }; window.addEventListener("beforeunload", guard); working = state.busy = true; asked = false;
  let awake = null; try { awake = await navigator.wakeLock.request("screen"); } catch (e) {}   // a sleeping computer stops part way
  let shown = 0;
  try { return await work({ stop: () => asked, say: (p) => { if (Date.now() - shown < 100 && p.done !== p.of) return; shown = Date.now(); fill.style.width = p.of ? Math.round((p.done / p.of) * 100) + "%" : "0"; line.textContent = p.of ? `${fmtN(p.done)} of ${fmtN(p.of)} · ${p.line}` : p.line; } }); }
  finally { working = state.busy = false; window.removeEventListener("beforeunload", guard); if (awake) awake.release().catch(() => {}); }
}
const listed = (say, rows) => { say(rows.slice(0, 8).map((x) => `${x.path}: ${x.why}`).join("\n") + (rows.length > 8 ? `\nand ${fmtN(rows.length - 8)} more` : ""), "small sc-list"); };
async function make(c, sure = false) {
  if (!(await fdOk(c.h, true))) throw fdErr("Chrome needs your OK to save on that drive. Press it again, then Allow. Is the drive plugged in?");
  const name = c.label || c.h.name; let r;
  if (!(await known()).some((x) => x.label === c.label && x.made)) await remember(c.label, c.h, c.made);
  try { r = await during("Making a safe copy", `Copying ${state.home.name} to ${name}. Keep the drive plugged in and this tab open.`, async (o) => { const x = await update(state.home, c.h, { ...o, sure }); o.say({ line: "The apps too…" }); x.apps = await apps(c.h, o.stop); return x; }); }
  catch (e) {
    if (e.name === "GoneError") {
      const { say, press } = box("Is this the right Sacristy?");
      say(`${fmtN(e.gone)} of the ${fmtN(e.of)} files in the copy on ${name} aren't in ${state.home.name} on this computer. That can mean it's a new or different folder, or that iCloud hasn't finished bringing it down.`, "result bad");
      say("Nothing has been copied or changed yet. If you did delete or move that much, go on: they're kept in the copy's Earlier folder.");
      press("Stop here", close, true); press("Bring the copy back instead", () => restore(c)); press("Go on", () => make(c, true)); return;
    }
    const { say, press } = box(e.name === "AbortError" ? "Stopped part way" : "The copy isn't finished");
    say((e.name === "AbortError" ? "" : (missingFile(e) ? "The drive can't be found. Is it plugged in?" : sayWhy(e)) + " ") + "Nothing in Sacristy changed. What was copied stays, and the next press carries on from there.");
    press("Try again", () => make(c, sure), true); press("Close", close); return;
  }
  const { say, press } = box(r.left.length ? "Almost everything is copied" : "Your safe copy is up to date");
  if (r.left.length) {
    say(`${files(r.left.length)} couldn't be copied, so this isn't a full copy yet. For any still in iCloud: in Finder, right-click ${state.home.name}, choose Download Now, then press Try again.`, "result bad"); listed(say, r.left); press("Try again", () => make(c), true);
  } else {
    say(`All ${files(r.count)} in ${state.home.name} (${fdSize(r.bytes)}) are on ${name}${r.full ? ", and every one was read back from the drive and is right" : ""}.`, "result good");
    say([r.copied ? `${files(r.copied)} new or changed, each read back and compared.` : "Nothing had changed since the last one.", r.aside ? `${r.aside === 1 ? "One it replaced is" : `${fmtN(r.aside)} it replaced are`} in its Earlier folder.` : "", r.mended ? `${files(r.mended)} had gone bad on the drive and ${r.mended === 1 ? "was" : "were"} put right. Think about a new drive.` : "", r.apps ? "The apps are on it too." : ""].filter(Boolean).join(" "));
    say('Chrome can\'t see a file with ? " : * < > | or \\ in its name, so it can\'t copy one either. If you have any, rename them in Finder.', "small faint");
    say("Eject the drive before you unplug it, and keep it somewhere else if you can.", "small faint");
  }
  await remember(c.label, c.h, r.left.length ? (await readJSON(c.h, RECORD)).made : r.made);
  press(r.left.length ? "Close" : "Done", close, !r.left.length);
}
async function look(c) {
  if (!(await isCopy(c.h))) throw fdErr("There's no safe copy there.");
  const name = c.label || c.h.name; let r;
  try { r = await during("Checking the copy", `Reading every file on ${name}, to see that each is as it was copied.`, (o) => check(c.h, o)); }
  catch (e) { const b = box(e.name === "AbortError" ? "Stopped" : "It couldn't be checked"); b.say(e.name === "AbortError" ? "The copy wasn't changed, or checked to the end." : missingFile(e) ? "The drive can't be found. Is it plugged in?" : sayWhy(e)); b.press("Back", open, true); return; }
  const { say, press } = box(r.bad.length ? "Some files aren't right" : "Every file is right");
  if (r.bad.length && r.unfinished) { say("The last copy to this drive was stopped part way, so some files are newer than its list, or not there yet. Press Copy now to finish it, then check again.", "result bad"); listed(say, r.bad); }
  else if (r.bad.length) { say(`${files(r.bad.length)} of ${fmtN(r.count)} on ${name} ${r.bad.length === 1 ? "isn't" : "aren't"} as copied. If Sacristy is fine, make the safe copy again and they're put right. Think about a new drive.`, "result bad"); listed(say, r.bad); }
  else say(`All ${files(r.count)} are exactly as they were copied${r.made ? ` on ${day(r.made)}` : ""}.${r.unfinished ? " But that copy was never finished, so it may not hold everything." : ""}`, r.unfinished ? "result bad" : "result good");
  press("Back", open, true);
}
async function restore(c) {
  if (!(await isCopy(c.h))) throw fdErr("There's no safe copy there. Pick the folder named " + FOLDER + ", or the drive it's on.");
  const { say, press } = box("Bring it back"), was = await readJSON(c.h, RECORD);
  say(`This makes a new ${LIVE} folder from the copy${was.made ? ` of ${day(was.made)}` : ""}: ${files(was.count || 0)}, ${fdSize(was.bytes || 0)}. Nothing you have now is changed, and neither is the copy.`);
  if (was.unfinished) say("That copy was never finished, so it may not hold everything.", "result bad");
  press("Choose where to put it", async () => {
    const place = await pick("sacristan-library"); if (await fdSame(place, c.h) || await fdInside(c.h, place)) throw fdErr("That's on the copy itself. Pick a place on this computer, like Documents.");
    let r; try { r = await during("Bringing it back", `Copying to ${place.name}. Keep the drive plugged in and this tab open.`, (o) => bringBack(c.h, place, o)); }
    catch (e) { const b = box("It isn't all back"); b.say((e.name === "AbortError" ? "Stopped. " : sayWhy(e) + " ") + "The copy on the drive is as it was. The new folder is only part of it: put it in the Trash, then try again."); b.press("Try again", () => restore(c), true); b.press("Close", close); return; }
    const b = box(r.unfinished ? "Back, as far as the copy went" : r.bad.length ? "Back, but not all of it" : "Everything is back");
    b.say(`${files(r.count)} are in ${place.name} › ${r.name}${r.bad.length || r.unfinished ? "." : ", and every one matches the copy."}`, r.bad.length || r.unfinished ? "" : "result good");
    if (r.unfinished) b.say("That copy was stopped before it was finished, so listen through what's here before you rely on it. What isn't here may be in " + FOLDER + " › Earlier, or was never copied.", "result bad");
    if (r.bad.length && r.unfinished) { b.say(`${files(r.bad.length)} couldn't be checked against its list:`); listed(b.say, r.bad); } else if (r.bad.length) { b.say(`${files(r.bad.length)} weren't right on the drive. An older one may be in ${FOLDER} › Earlier.`, "result bad"); listed(b.say, r.bad); }
    b.press(`Open ${r.name}`, async () => { close(); state.root = null; await begin(r.home); }, true); b.press("Close", close);
  }, true);
  press("Back", open);
}
const close = () => { if ($("safe").open) $("safe").close(); };
async function open() {
  const home = await fdKnown(true).then(() => state.home, () => null), list = await known(), { d, say, press } = box("A safe copy of everything");
  if (home) {
    say(`Every recording, script and finished cartridge in ${home.name}, on a drive you can unplug. Only what's new or changed is copied, and each file is read back and checked.`);
    for (const [k, c] of list.entries()) { const row = dvEl("div", "sc-row"), t = dvEl("div"); t.append(dvEl("b", "", c.label || c.h.name), dvEl("span", "", c.made ? "Last copied " + day(c.made) : "Not finished yet")); row.append(t); press("Copy now", () => make(c), k === 0, row).setAttribute("aria-label", "Copy now to " + (c.label || c.h.name)); d.append(row); }
    press(list.length ? "Use another drive" : "Choose a drive", async () => make(await choose()), !list.length);
  } else say("Open your folders first, and a safe copy can be made of them. Or bring one back from a drive.");
  const more = dvEl("details", "ol-more"); more.append(dvEl("summary", "", "Check a copy, or bring one back"), dvEl("p", "small", "Checking reads every file on the drive again. Bringing back makes a new Sacristy folder from it, on this computer or a new one.")); d.append(more);
  press("Check a copy", async () => look(list.length === 1 ? await ready(list[0]) : await chooseCopy()), false, more); press("Bring one back", async () => restore(await chooseCopy()), false, more);
  press("Close", close);
}
const ready = async (c) => { if (!(await fdOk(c.h, true))) throw fdErr("Chrome needs your OK to read that drive. Is it plugged in?"); return c; };
async function chooseCopy() { const p = await pick("sacristan-safe-copy"); if (await isCopy(p)) return { label: "", h: p }; const h = await hasDir(p, FOLDER); if (h && await isCopy(h)) return { label: p.name, h }; throw fdErr(`There's no safe copy in “${p.name}”. Pick the folder named ${FOLDER}, or the drive it's on.`); }
$("safe").addEventListener("cancel", (e) => { if (working) e.preventDefault(); });
$("safe").addEventListener("close", () => { if (working) $("safe").showModal(); });   // Chrome lets a second Escape through
$("safeBtn").onclick = () => { if (!state.busy) open().catch((e) => toast(sayWhy(e))); };
// From Open existing…: straight to the drive, then what it holds
async function back() { try { const c = await chooseCopy(); await restore(c); } catch (e) { if (e.name !== "AbortError") { const { say, press } = box("Bring back a safe copy"); say(sayWhy(e), "result bad"); press("Choose again", () => back(), true); press("Close", close); } } }
return { back, update, check, bringBack, isCopy, open, paint, restore, sha256, shaOf, FOLDER };
})();
