// Every kind of cartridge, made and packed by the studio as it was before (sacristan/classic.html, frozen), then opened,
// changed and packed again by the studio as it is now, and loaded over the first on a phone that's in the middle of it.
// The days done stay done, tomorrow stays locked, nothing in the source is lost, and the new copy plays.
// Run: CHROME=/path/to/chrome node tools/update-journey.js [scripts|readings|recordings|workouts]
const fs = require("node:fs"), path = require("node:path"), ONLY = process.argv[2];
const SCRIPT = `=== DAY 1 | Arriving | Week 1: Beginning | 2
@aim Sit down and stay.
@reflect What was it like to stay?
* bell
Day 1. Arriving.
~ 0:02
Stay a while.
* bell

=== DAY 2 | Breathing | Week 1: Beginning | 2
@aim Notice the breath.
* bell
Day 2. Breathing.
* bell

=== DAY 3 | Leaving | Week 2: Going on | 2
@aim Get up slowly.
* bell
Day 3. Leaving.
* bell
`;
require("./journey.js")(async ({ page, base, press, load, assert }) => {
  // ---------- in either studio ----------
  const open = (name) => page.evaluate(async (n) => { if (!(await openCartridge(await (await state.lib.getDirectoryHandle("Sources")).getDirectoryHandle(n)))) throw new Error($("cartErr").textContent); }, name);
  const studio = async (which) => { await page.goto(base + which); await page.waitForFunction(() => typeof state !== "undefined" && state.screen === "home"); await page.evaluate(async () => { const lib = await (await (await navigator.storage.getDirectory()).getDirectoryHandle("Sacristy")).getDirectoryHandle("Studio"); const f = await fdFromPicked(await (await navigator.storage.getDirectory()).getDirectoryHandle("Sacristy")); await fdUseHome(f); window.fdLib = async () => lib; }); };
  const OLD = "/sacristan/classic.html", NEW = "/make/";
  await page.addInitScript(() => {   // a made-up voice: tones that rise and fall like words
    window.voice = (sec, hz = 170, sr = 48000) => Float32Array.from({ length: sec * sr }, (_, i) => { const s = i / sr, w = s > 0.3 && s < sec - 0.4 && (s * 2) % 1 < 0.7 ? Math.sin(Math.PI * ((s * 2) % 1) / 0.7) : 0; return (Math.random() - 0.5) * 0.0008 + w * 0.2 * (Math.sin(2 * Math.PI * hz * s) + 0.4 * Math.sin(4 * Math.PI * hz * s)); });
    window.putFile = async (root, p, data) => { const parts = p.split("/"), n = parts.pop(); for (const x of parts) root = await root.getDirectoryHandle(x, { create: true }); const w = await (await root.getFileHandle(n, { create: true })).createWritable(); await w.write(data); await w.close(); };
  });
  // every file of a source, by its bytes: what an edit may add to but never take from
  const prints = (name) => page.evaluate(async (n) => { const out = {}; const walk = async (d, at) => { for await (const [k, h] of d.entries()) { if (h.kind === "directory") await walk(h, at + k + "/"); else out[at + k] = await MadeByHand.sha256(new Uint8Array(await (await h.getFile()).arrayBuffer())); } }; await walk(await (await state.lib.getDirectoryHandle("Sources")).getDirectoryHandle(n), ""); return out; }, name);
  const zip = async (name) => Buffer.from(await page.evaluate(async (n) => { const u = new Uint8Array(await (await (await state.out.getFileHandle(n + ".verger.zip")).getFile()).arrayBuffer()); let s = ""; for (let i = 0; i < u.length; i += 9000) s += String.fromCharCode(...u.subarray(i, i + 9000)); return btoa(s); }, name), "base64");
  const day = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return d.toLocaleDateString("sv"); };
  const KEEP = /^(takes|Recordings|Chapters|Made by hand)\//;

  const kinds = {
    scripts: { name: "A Short Pause",
      make: () => page.evaluate(async (script) => {
        const h = await (await state.lib.getDirectoryHandle("Sources")).getDirectoryHandle("A Short Pause", { create: true });
        await putFile(h, "Source/scripts.txt", script);
        await putFile(h, "cartridge.json", JSON.stringify({ cartridge: 1, id: "short-pause", code: "SP", title: "A Short Pause", narrator: "A reader", language: "en", genre: "Spoken Word", pace: "daily", scripts: "Source/scripts.txt", words: { step: "Day", steps: "Days", group: "Week", groups: "Weeks" }, afterPanel: "Afterwards", end: { title: "Done.", text: "Still here." }, bellSeconds: 2, kbps: 64 }, null, 2));
      }, SCRIPT),
      pack: () => page.evaluate(async () => {
        eng.sr = 48000; state.session = { id: "s1", mic: "made-up", noiseFloorDb: -70, check: null };
        if (!(await readFile("takes/_sessions/s1/roomtone.wav").catch(() => null))) await writeFile("takes/_sessions/s1/roomtone.wav", Lib.encodeWav(Float32Array.from({ length: 48000 * 6 }, () => (Math.random() - 0.5) * 0.0008), 48000, 24));
        await writeJSON("takes/_sessions/s1/session.json", state.session);
        for (const d of DAYS) { const m = await loadManifest(d);
          for (const p of partsOf(d)) { const e = m.parts[p.id] || (m.parts[p.id] = { takes: [], keep: null }); if (e.keep) continue; const { n, file } = await saveNewTake(d, p, e, voice(2.5, 150 + p.p * 20)); e.takes.push({ n, file, session: "s1", at: new Date().toISOString(), durS: 2.5, peakDb: -12, speechDb: -20, clips: 0 }); e.keep = file; m.scriptVersion = d.version; await writeJSON(manPath(d), m);
            MBH.recorded(state.root, { path: `takes/${d.folder}/${file}`, step: d.id, part: p.id, take: n, started: new Date().toISOString(), stopped: new Date().toISOString(), mic: "made-up", session: "s1", script: d.version, words: JSON.stringify(p.lines || []) }); }
          if (!m.finishedAt) { show("done"); state.day = d; await finishOne(d); if (/bad/.test($("packRes").className) && /Couldn/.test($("packRes").textContent)) throw new Error($("packRes").textContent); } }
        await MBH.idle();
      }),
      // a day renamed, a line of it changed after it was read, and a new day at the end
      edit: () => page.evaluate(async () => {
        await openDirector(); let why = await dvSave((t) => Director.setHeading(t, 1, { theme: "Breathing again" })); if (why) throw new Error(why);
        why = await dvSave((t) => Director.setField(t, 0, "aim", "Sit down, and stay a minute.")); if (why) throw new Error(why);
why = await dvSave((t, cart) => Director.insertDay(t, cart, 3, Director.newDayLines(cart, { group: "Week 2: Going on", minutes: 2 }))); if (why) throw new Error(why);
        why = await dvSave((t) => dvSetScript(t, 3, "* bell\nDay 4. Again.\n* bell")); if (why) throw new Error(why);
      }), says: /Breathing again/, more: 1 },
    readings: { name: "Two Small Books",
      make: () => page.evaluate(async () => {
        const root = await navigator.storage.getDirectory(), from = await root.getDirectoryHandle("Chapters read", { create: true });
        for (const [k, n] of ["Emma 1", "Emma 2", "Emma 3", "Persuasion 1", "Persuasion 2", "Persuasion 3"].entries()) await putFile(from, n + ".wav", Lib.encodeWav(voice(3, 140 + k * 15, 16000), 16000, 16));
        window.showDirectoryPicker = async () => from; openNewCartridge(); $("ncKind").value = "readings"; ncKindShown(); await $("ncPick").onclick(); $("ncName").value = "Two Small Books"; $("ncPerDay").value = "2";
        let err = ""; await makeNewReadings((t) => (err = t)); if (err) throw new Error(err);
        const cj = JSON.parse(new TextDecoder().decode(await readFile("cartridge.json"))); cj.pace = "daily"; await writeJSON("cartridge.json", cj);
      }),
      pack: () => page.evaluate(async () => { await showReadings(); await rdStart(); if (/bad/.test($("rdRes").className)) throw new Error($("rdRes").textContent); }),
      // a question for a day, by the plan's own editor
      edit: () => page.evaluate(async () => { await openReadingsDirector(); const days = rdv.P.map((p) => Object.assign({}, p)); days[2].question = "What would you tell a friend?"; const why = await rdvWritePlan(days); if (why) throw new Error(why); }), says: /What would you tell a friend/, more: 0 },
    recordings: { name: "Home life",
      make: () => page.evaluate(async () => {
        const { h, c } = await whMakeRecordings(state.lib, { title: "Home life", shelf: "Family" }); let cart = c; cart.pace = "daily";
        for (const [k, t] of ["First snow", "The farm", "Snow day"].entries()) { const out = Whole.file(cart, { title: t, date: `20${20 + k}-01-02`, ext: "wav" }); cart = out.cart; await putFile(h, out.rec.file, Lib.encodeWav(voice(3, 150 + k * 25), 48000, 24)); cart.steps.push({ id: `s-000${k + 1}`, title: t, tracks: [out.rec.id] }); }
        const why = await whWrite(cart, h); if (why) throw new Error(why);
      }),
      pack: () => page.evaluate(async () => { await showWhole(); await whStart(); if (/bad/.test($("whRes").className)) throw new Error($("whRes").textContent); }),
      edit: () => page.evaluate(async () => { const n = whvCopy(); n.recordings[1].title = "The old farm"; n.steps[1].title = "The old farm"; n.collection.sections.reverse(); const why = await whvSave(n); if (why) throw new Error(why); }), says: /The old farm/, more: 0 },
    workouts: { name: "Example Workouts",
      make: () => page.evaluate(async (files) => { const h = await (await state.lib.getDirectoryHandle("Sources")).getDirectoryHandle("Example Workouts", { create: true }); for (const [p, t] of Object.entries(files)) await putFile(h, p, t); },
        Object.fromEntries(["cartridge.json", "Source/program.liftoscript", "Source/pages/Breathing.md"].map((f) => { let t = fs.readFileSync(path.join(__dirname, "../cartridges/example-workouts", f), "utf8"); if (f === "cartridge.json") t = t.replace('"pace": "free"', '"pace": "daily"'); return [f, t]; }))),
      pack: () => page.evaluate(async () => { await showWorkouts(); await wkPack(); if (!/Packed/.test($("wkRes").textContent)) throw new Error($("wkRes").textContent); }),
      edit: () => page.evaluate(async () => { const cj = WK.cart; const n = JSON.parse(JSON.stringify(cj)); n.end = { title: "Rest now.", text: "Every day is still here." }; await writeJSON("cartridge.json", n); }), says: /Rest now/, more: 0 },
  };
  for (const [kind, k] of Object.entries(kinds)) {
    if (ONLY && ONLY !== kind) continue;
    await studio(OLD); await k.make(); await open(k.name); await k.pack(); const first = await zip(k.name), before = await prints(k.name);
    await studio(NEW); await open(k.name); await k.edit(); await open(k.name); await k.pack(); const second = await zip(k.name), after = await prints(k.name);
    const lost = Object.keys(before).filter((f) => KEEP.test(f) && !Object.values(after).includes(before[f]) && !/log\.jsonl|READ|How this/.test(f) && !/manifest\.json/.test(f)); assert.deepEqual(lost, [], kind + ": no take or recording is lost or changed");
    // the phone: the first copy, day 1 done yesterday and day 2 today; then the second copy over it
    const phone = await load(first), state = () => phone.evaluate(() => { const s = JSON.parse(localStorage["verger.v1"]); return { id: s.current, p: s.prog[s.current] }; });
    const m = () => phone.evaluate(() => new Promise((ok) => { const q = indexedDB.open("verger"); q.onsuccess = () => { const id = JSON.parse(localStorage["verger.v1"]).current, r = q.result.transaction("discs").objectStore("discs").get(id); r.onsuccess = () => { q.result.close(); ok(r.result.manifest); }; }; }));
    const one = await m(); await phone.evaluate(([id, done]) => { const s = JSON.parse(localStorage["verger.v1"]); s.prog[id] = { done, pos: {}, ...(s.prog[id] && s.prog[id].w ? { w: s.prog[id].w } : {}) }; localStorage["verger.v1"] = JSON.stringify(s); }, [one.id, { [one.steps[0].id]: day(-1), [one.steps[1].id]: day(0) }]);
    await phone.goto(base + "/verger/#/"); await phone.reload(); await phone.getByText(/tomorrow/i).first().waitFor(); const was = await state();
    await load(second); const two = await m(); await phone.goto(base + "/verger/#/"); await phone.reload(); await phone.getByText(/tomorrow/i).first().waitFor(); const now = await state();
    assert.equal(two.id, one.id); assert.deepEqual(two.steps.slice(0, one.steps.length).map((s) => s.id), one.steps.map((s) => s.id)); assert.equal(two.steps.length, one.steps.length + k.more); assert.deepEqual(two.tracks?.map((t) => t.id).slice(0, one.tracks?.length), one.tracks?.map((t) => t.id));
    const books = (x) => (x.collection ? x.collection.sections.flatMap((s) => s.items.map((i) => i.id)).sort() : []); assert.deepEqual(books(two), books(one));
    assert.deepEqual(now.p.done, was.p.done); assert(!k.says.test(JSON.stringify(one)) && k.says.test(JSON.stringify(two)), "the change is on the phone");
    if (kind !== "workouts") { const secs = await phone.evaluate(async (src) => { const db = await new Promise((ok) => { const q = indexedDB.open("verger"); q.onsuccess = () => ok(q.result); }), id = JSON.parse(localStorage["verger.v1"]).current; const b = await new Promise((ok) => { const r = db.transaction("media").objectStore("media").get(id + "/" + src); r.onsuccess = () => ok(r.result); }); db.close(); return (await new OfflineAudioContext(1, 1, 44100).decodeAudioData(await b.arrayBuffer())).duration; }, two.steps[2].audio || two.tracks.find((t) => t.id === two.steps[2].tracks[0]).src); assert(secs > 1.5, "it plays"); }
    await phone.evaluate(() => { const s = JSON.parse(localStorage["verger.v1"]); s.prog = {}; localStorage["verger.v1"] = JSON.stringify(s); });
    console.log(`PASS ${kind}: made in the earlier studio, changed and packed in this one; ids, days done, the lock and every recording kept`);
  }
});
