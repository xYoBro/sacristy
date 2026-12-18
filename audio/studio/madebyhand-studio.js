/* Made by hand, in the studio: Sacristan keeps the record (madebyhand.js) as it records, finishes and packs.
   It never stands in the way: every line is written in the background, one at a time, and if this browser
   can't sign (no Web Crypto) or the folder can't be written, the recording goes on exactly as before.
   The record lives beside the takes: Studio › Sources › <cartridge> › Made by hand › log.jsonl.
   A cartridge with no record (nothing recorded in Sacristan since the record began) packs exactly as before. */
const MBH = (() => {
  "use strict";
  const KV = "made-by-hand key", M = MadeByHand;
  const CHECKER = "https://xyobro.github.io/sacristy/check/";
  let keyP = null, queue = Promise.resolve();
  // The studio's key: made once, kept by this browser. The private half can't leave it.
  function key() {
    if (!M.can()) return Promise.resolve(null);
    if (!keyP) keyP = (async () => {
      const k = await kv.get(KV);
      if (k && k.privateKey && k.jwk && k.id) return k;
      const n = await M.newKey(); await kv.set(KV, n); return n;
    })().catch(() => (keyP = null));
    return keyP;
  }
  async function folderOf(root, create) { return root.getDirectoryHandle(M.DIR, { create }); }
  async function readLog(root) {
    try { const f = await (await (await folderOf(root, false)).getFileHandle(M.LOG)).getFile(); return M.dec.decode(await f.arrayBuffer()); } catch (e) { return null; }
  }
  async function writeText(dirH, name, text) {
    const w = await (await dirH.getFileHandle(name, { create: true })).createWritable();
    await w.write(text); await w.close();   // Chrome writes beside the file and swaps it in on close: a stop halfway leaves the old one
  }
  // Add lines to a cartridge's record. root: the cartridge's folder (taken when the thing happened, not later).
  // Only a live recording starts a record (begin); anything else is added only to a record that's already there.
  async function append(root, bodies, begin) {
    const k = await key(); if (!k || !root) return;
    const old = await readLog(root); if (old === null && !begin) return;
    const text = old || "", lines = M.linesOf(text);
    let last = lines[lines.length - 1] || "";
    const mine = lines.some((l) => l.includes(`"what":"key"`) && l.includes(`"by":"${k.id}"`));
    for (const b of mine ? bodies : [M.keyBody(k), ...bodies]) { last = await M.makeLine(b, last, k, lines.length + 1); lines.push(last); }
    await writeText(await folderOf(root, true), M.LOG, lines.join("\n") + "\n");
  }
  // One thing at a time, in the order they happened, in the background; a failure is noted and passed over.
  function later(fn) {
    const job = queue.then(fn).catch((e) => { try { console.warn("Made by hand: couldn't add to the record", e); } catch (e2) {} });
    queue = job;
    return job;
  }
  const note = (root, ...bodies) => (M.can() && root ? later(() => append(root, bodies)) : Promise.resolve());
  // A recording's sound print, read back from its file as Finish will read it.
  async function printOf(root, path) {
    const parts = path.split("/"), name = parts.pop();
    let d = root; for (const p of parts) d = await d.getDirectoryHandle(p);
    const u8 = new Uint8Array(await (await (await d.getFileHandle(name)).getFile()).arrayBuffer());
    const w = Lib.decodeAudio(u8);
    return { sound: await M.soundPrint(w.samples), seconds: +(w.samples.length / w.sr).toFixed(2), rate: w.sr };
  }

  /* ---------- the moments ---------- */
  // One take, just saved: when it started and stopped, the mic, the words it reads and its sound.
  function recorded(root, info) {
    if (!M.can() || !root) return Promise.resolve();
    return later(async () => {
      const p = await printOf(root, info.path);
      const words = info.words ? await M.sha256(info.words) : null;
      await append(root, [{ what: "recorded", step: info.step, part: info.part, take: info.take, file: info.path,
        started: info.started, stopped: info.stopped, seconds: p.seconds, rate: p.rate, mic: info.mic || null, session: info.session || null,
        script: info.script || null, words, sound: p.sound }], true);
    });
  }
  function roomTone(root, info) {
    if (!M.can() || !root) return Promise.resolve();
    return later(async () => {
      const p = await printOf(root, info.path);
      await append(root, [{ what: "room tone", session: info.session, file: info.path, started: info.started, stopped: info.stopped,
        seconds: p.seconds, rate: p.rate, mic: info.mic || null, sound: p.sound }], true);
    });
  }
  const setAside = (root, step, part, take) => note(root, { what: "set aside", step, part, take });
  const startedOver = (root, step) => note(root, { what: "started over", step });
  // What Finish reads: hand it this get() in place of its own, and every take and room tone it uses is printed.
  function watch(get) {
    const seen = new Map();
    const g = async (path) => { const w = await get(path); if (M.can() && !seen.has(path)) { try { seen.set(path, await M.soundPrint(w.samples)); } catch (e) {} } return w; };
    g.seen = seen;
    return g;
  }
  async function finished(root, info) {
    if (!M.can() || !root) return;
    try {
      const data = new Uint8Array(await info.mp3.arrayBuffer());
      await note(root, { what: "finished", step: info.step, recipe: `Finish ${info.version}`, does: M.RECIPE[info.version] || null,
        removed: (info.removed || []).length ? info.removed : undefined,
        from: [...info.seen].map(([file, sound]) => ({ file, sound })), mp3: { file: info.path, sha256: await M.sha256(data), bytes: data.length } });
    } catch (e) {}
  }
  // Does this cartridge keep a record? Only then does packing do anything new.
  async function has(root) { if (!M.can() || !root) return false; await queue; return !!(await readLog(root)); }
  /* Packing: note what went in, then put the record, the key and the summary in the cartridge's "Made by hand" folder.
     files: [{ name, sha256 }] for every audio file packed. add(name, data, size, crc, method) is the packer's own. */
  // The AI help the maker accepted for this cartridge (organize-studio.js and pictures-studio.js keep it in Source).
  async function help(root) {
    const out = [];
    for (const name of ["organized.json", "helped.json"]) {
      try { const j = JSON.parse(M.dec.decode(await (await (await (await root.getDirectoryHandle("Source")).getFileHandle(name)).getFile()).arrayBuffer())); if (Array.isArray(j)) out.push(...j); } catch (e) {}
    }
    return out;
  }
  // A cartridge of recordings brought in from files has no signed record: it carries a plain note instead, at its top.
  async function plain(root, title, count, add) {
    const u = new TextEncoder().encode(M.note(title, count, root ? await help(root) : []));
    await add(M.SUMMARY, u, u.length, Finish.crcEnd(Finish.crc32(u)), 0);
  }
  async function pack(root, title, files, add) {
    if (!(await has(root))) return false;
    await note(root, { what: "packed", cartridge: title, files });
    const text = await readLog(root); if (!text) return false;
    const entries = M.linesOf(text).map((l) => { try { return JSON.parse(l); } catch (e) { return {}; } });
    const put = async (name, s) => { const u = new TextEncoder().encode(s); await add(`${M.DIR}/${name}`, u, u.length, Finish.crcEnd(Finish.crc32(u)), 0); };
    await put(M.LOG, text);
    await put(M.KEY, M.keyText(entries));
    const said = M.summary(entries, title, files, CHECKER, await help(root));
    await put(M.SUMMARY, said);
    try { await writeText(await folderOf(root, true), M.SUMMARY, said); } catch (e) {}
    return true;
  }
  const idle = () => queue;
  return { key, note, recorded, help, plain, roomTone, setAside, startedOver, watch, finished, has, pack, idle, CHECKER };
})();
