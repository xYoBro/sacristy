// When things go wrong, in real Chrome: a full disk, a folder Chrome may no longer write to, a tab closed in the middle,
// damaged and wrong ZIPs, and a very large collection. Each time: it says so plainly, what was there is still there,
// and it carries on once the trouble is gone.
// Run: CHROME=/path/to/chrome node tools/failure-journey.js
require("./journey.js")(async ({ page, ctx, base, studio, press, packed, finished, assert }) => {
  const helpers = () => {
    window.voice = (sec, hz = 170, sr = 48000) => Float32Array.from({ length: sec * sr }, (_, i) => { const s = i / sr, w = s > 0.3 && s < sec - 0.4 && (s * 2) % 1 < 0.7 ? Math.sin(Math.PI * ((s * 2) % 1) / 0.7) : 0; return (Math.random() - 0.5) * 0.0008 + w * 0.2 * Math.sin(2 * Math.PI * hz * s); });
    window.putFile = async (root, p, data) => { const parts = p.split("/"), n = parts.pop(); for (const x of parts) root = await root.getDirectoryHandle(x, { create: true }); const w = await (await root.getFileHandle(n, { create: true })).createWritable(); await w.write(data); await w.close(); };
  };
  await page.addInitScript(helpers); await page.evaluate(helpers);
  const make = (title, n) => page.evaluate(async ([title, n]) => {
    const { h, c } = await whMakeRecordings(state.lib, { title, shelf: "Family" }); let cart = c;
    for (let k = 0; k < n; k++) { const out = Whole.file(cart, { title: `Story ${k + 1}`, date: `2020-01-${String(1 + k % 28).padStart(2, "0")}`, ext: "wav" }); cart = out.cart; await putFile(h, out.rec.file, Lib.encodeWav(voice(2, 150 + k * 9), 48000, 24)); }
    const why = await whWrite(cart, h); if (why) throw new Error(why); if (!(await openCartridge(h))) throw new Error("didn't open");
  }, [title, n]);
  const open = (name) => page.evaluate(async (n) => openCartridge(await (await state.lib.getDirectoryHandle("Sources")).getDirectoryHandle(n)), name);
  const prints = () => page.evaluate(async () => { const out = {}; const walk = async (d, at) => { for await (const [k, h] of d.entries()) { if (h.kind === "directory") await walk(h, at + k + "/"); else if (!k.endsWith(".crswap")) out[at + k] = await MadeByHand.sha256(new Uint8Array(await (await h.getFile()).arrayBuffer())); } }; await walk(state.root, ""); return out; });
  const pack = async () => { await page.evaluate(() => showWhole()); await page.locator("#whGo:enabled").click(); await page.waitForFunction(() => !WH.running && !$("whRes").classList.contains("hidden"), null, { timeout: 30000 }); return page.evaluate(() => [$("whRes").className, $("whRes").textContent]); };
  const same = (a, b, what) => { for (const f of Object.keys(a)) assert.equal(b[f], a[f], `${what}: ${f}`); };

  // ---------- a full disk ----------
  await make("Full disk", 3); await pack(); const good = await packed("Full disk.verger.zip"), was = await prints();
  await page.evaluate(async () => { const n = whvCopy(); n.recordings[0].title = "Story one"; await whvSave(n); });
  const cdp = await ctx.newCDPSession(page), full = async (on) => { const { usage } = await cdp.send("Storage.getUsageAndQuota", { origin: base }); await cdp.send("Storage.overrideQuotaForOrigin", { origin: base, ...(on ? { quotaSize: Math.ceil(usage) + 2000 } : {}) }); };
  await full(true); let [cls, says] = await pack();
  assert.match(cls, /bad/); assert(!/undefined|\[object/.test(says), says); assert.match(says, /space|full|room/i, "it says the disk is full: " + says);
  assert.deepEqual(await packed("Full disk.verger.zip"), good, "the packed cartridge is the one from before");
  const now = await prints(); for (const f of Object.keys(was).filter((f) => /^Recordings\//.test(f))) assert.equal(now[f], was[f]);
  assert(await open("Full disk"), "it still opens");
  // a take that doesn't fit is said at once, and the takes already there are untouched
  const take = await page.evaluate(async () => { eng.sr = 48000; const d = { folder: "t" }, p = { id: "P01" }, e = { takes: [] }; try { await saveNewTake(d, p, e, voice(20)); return ""; } catch (x) { return x.message || x.name; } });
  assert.match(take, /space|full|room|quota/i, take);
  await full(false);
  // what the failed try left behind doesn't stand in the way of the next one, nor use up the space
  const again = await page.evaluate(async () => { const d = { folder: "t" }, p = { id: "P01" }, e = { takes: [] }; try { const r = await saveNewTake(d, p, e, voice(2)); const f = await sourceFile(state.root, "takes/t/" + r.file); return f.size; } catch (x) { return x.message || x.name; } });
  assert(again > 100000, "the next take saves: " + again);
  [cls, says] = await pack(); assert(!/bad/.test(cls), says); assert.notDeepEqual(await packed("Full disk.verger.zip"), good);
  console.log("PASS a full disk: it says so, the packed cartridge and every recording stay, and it finishes once there's room");

  // read aloud with no room left: the take stays in hand, nothing else can be recorded over it, and it saves once there's room
  await page.evaluate(() => navHome()); await page.locator("#newBtn").click(); await page.fill("#ncName", "Held"); await page.click("#ncMake"); await page.waitForFunction(() => state.screen === "director");
  await page.evaluate(async () => {
    const why = await dvSave((t) => dvSetScript(t, 0, "* bell\nSit still for a minute.\n* bell")); if (why) throw new Error(why);
    eng.sr = 48000; state.session = { id: "s1", mic: "made-up", noiseFloorDb: -70, check: null }; await writeFile("takes/_sessions/s1/roomtone.wav", Lib.encodeWav(voice(4), 48000, 24)); await writeJSON("takes/_sessions/s1/session.json", state.session); await writeJSON("takes/_sessions/index.json", [{ id: "s1", at: new Date().toISOString(), mic: "made-up" }]);
    await openDay(DAYS[0]);
  });
  await full(true);
  await page.evaluate(async () => { const d = state.day, u = { d, p: partsOf(d)[0], m: await loadManifest(d), samples: voice(20), sr: 48000, stoppedAt: new Date().toISOString(), from: new Date().toISOString(), session: state.session, mic: "made-up" }; window.said = u.samples.slice(); state.busy = true; await saveTake(u); });
  await page.locator("#saveAgain").waitFor(); assert.match(await page.locator("#status").innerText(), /still here/);
  await page.locator("#recBtn").click(); assert.equal(await page.evaluate(() => eng.recording || false), false, "no new take over the one in hand");
  await page.locator("#saveAgain").click(); await page.waitForFunction(() => !state.busy); assert(await page.locator("#saveAgain").isVisible(), "still no room, still in hand");
  await full(false); await page.locator("#saveAgain").click(); await page.waitForFunction(() => !state.unsaved && !state.busy);
  const held = await page.evaluate(async () => { const d = state.day, m = JSON.parse(new TextDecoder().decode(await readFile(manPath(d)))), t = m.parts[partsOf(d)[0].id].takes, back = Lib.decodeAudio(await readFile(`takes/${d.folder}/${t[0].file}`)).samples; let off = 0; for (let i = 0; i < said.length; i++) off = Math.max(off, Math.abs(back[i] - said[i])); return [t.length, back.length === said.length, off < 1e-4]; });
  assert.deepEqual(held, [1, true, true], "one take, whole"); await page.evaluate(() => { state.review = null; closeReview(); });
  console.log("PASS a take read with no room left stays in hand, and saves whole once there's room");
  // that take's list lost: a list cut short lists it again, and the next take saves beside it
  await page.evaluate(async () => { await putFile(state.root, manPath(state.day), new Uint8Array(0)); state.day = null; state.review = null; navHome(); });
  await open("Held");
  assert.deepEqual(await page.evaluate(async () => { const d = DAYS[0], m = await loadManifest(d), e = m.parts[partsOf(d)[0].id]; state.session = { id: "s1", mic: "made-up", noiseFloorDb: -70, check: null }; const r = await saveNewTake(d, partsOf(d)[0], e, voice(2)); return [e.takes.length, e.takes[0].found, r.n]; }), [1, true, 2]);
  console.log("PASS takes whose list was lost are listed again, and recording carries on");

  // two days recorded, then finished with one press; and a second mic check starts clean
  await page.evaluate(async () => {
    const why = await dvSave((t) => ({ text: t + "\n=== DAY 2 | Again | Section 1: First section | 2\n* bell\nOnce more.\n* bell\n", follow: [0, null] })); if (why) throw new Error(why);
    eng.sr = 48000; state.session = { id: "s1", mic: "made-up", noiseFloorDb: -70, check: null };
    for (const d of DAYS) { const m = await loadManifest(d); for (const p of partsOf(d)) { const e = m.parts[p.id] ||= { takes: [], keep: null }, { n, file } = await saveNewTake(d, p, e, voice(3)); e.takes.push({ n, file, session: "s1", at: new Date().toISOString(), durS: 3, peakDb: -12, speechDb: -20, clips: 0 }); e.keep = file; } m.scriptVersion = d.version; await writeJSON(manPath(d), m); state.day = d; }
    await dayDone();
  });
  assert.equal(await page.locator("#packOne").innerText(), "Finish all 2 days"); await page.locator("#packOne").click(); await page.waitForFunction(() => !state.busy && state.screen === "director", null, { timeout: 60000 });
  assert.equal((await packed("Held.verger.zip")).toString("latin1").split(".mp3").length > 4, true, "both days are in the file");
  await page.evaluate(async () => { $("roomNext").classList.remove("hidden"); $("roomRes").textContent = "Quiet room"; await beginSetup(); }); assert(!(await page.locator("#roomNext").isVisible()) && await page.evaluate(() => !$("roomRes").textContent && $("roomNext").classList.contains("hidden")));
  console.log("PASS every recorded day is finished with one press, and a second mic check starts clean");
  await page.evaluate(() => navHome()); await open("Full disk");

  // files brought in: one that a cut-off try left behind doesn't stop the next try, and an edit can't be written over
  const bring = (list) => page.evaluate(async (list) => { await openCartPage(); window.wavs ||= Object.fromEntries([["one", 200], ["two", 230], ["three", 260]].map(([n, hz]) => [n, new File([Lib.encodeWav(voice(2, hz), 48000, 24)], n + ".wav", { lastModified: Date.parse("2019-05-04") })]));
    const real = whCopy; if (list.cut) whCopy = async (f, h, n) => { if (/^.*two/.test(f.name)) { await putFile(h, n, new Uint8Array(0)); throw new DOMException("x", "QuotaExceededError"); } return real(f, h, n); };
    const job = whBringFiles(list.names.map((n) => wavs[n])); const n = whvCopy(); n.title = "Written over"; const said = await whvSave(n); await job; whCopy = real; return [WH.cart.recordings.length, WH.cart.title, said, $("studioNotice").textContent + $("toast").textContent]; }, list);
  const had0 = await page.evaluate(() => WH.cart.recordings.length), b1 = await bring({ names: ["one", "two", "three"], cut: true });
  assert.equal(b1[0], had0 + 1); assert.equal(b1[1], "Full disk"); assert.match(b1[2], /coming in/); assert.match(b1[3], /two/);
  const b2 = await bring({ names: ["one", "two", "three"] }); assert.equal(b2[0], had0 + 3, b2[3]); assert.match(b2[3], /already here/);
  console.log("PASS files brought in carry on after a try that was cut off, and nothing else writes the cartridge meanwhile");

  // ---------- Chrome no longer lets it write ----------
  await page.evaluate(() => { const P = FileSystemFileHandle.prototype; window.realCW = P.createWritable; P.createWritable = async () => { throw new DOMException("The request is not allowed by the user agent or the platform in the current context.", "NotAllowedError"); }; });
  const refused = await page.evaluate(async () => { const n = whvCopy(); n.title = "Changed"; return whvSave(n); });
  assert.match(refused, /folder/i, refused); assert.equal(await page.evaluate(async () => JSON.parse(new TextDecoder().decode(await readFile("cartridge.json"))).title), "Full disk");
  await page.evaluate(() => { FileSystemFileHandle.prototype.createWritable = window.realCW; });
  assert.equal(await page.evaluate(async () => { const n = whvCopy(); n.brief.for = "Us"; return whvSave(n); }), "");
  console.log("PASS a folder Chrome may no longer write to: it says what to do, and nothing changes");

  // ---------- the tab closed in the middle ----------
  await make("Cut short", 6); await page.evaluate(() => showWhole()); await page.locator("#whGo:enabled").click();
  await page.waitForFunction(() => Object.keys(WH.log.recordings).length >= 1 && WH.running);
  await page.waitForFunction(() => readFile("Finished/finished.json").then((b) => Object.keys(JSON.parse(new TextDecoder().decode(b)).recordings).length >= 1).catch(() => false)); await studio();   // saved, not only done
  assert(await open("Cut short"));
  const left = await page.evaluate(async () => { await showWhole(); return { done: whCounts().done.length, go: $("whGo").textContent }; }); assert(left.done >= 1 && left.done < 6 && left.go === "Carry on", JSON.stringify(left));
  [cls, says] = await pack(); assert(!/bad/.test(cls), says); assert.equal(await page.evaluate(() => whCounts().left.length), 0);
  // the power went while the list of finished recordings was being written: it's rebuilt, not a dead end
  const list = await page.evaluate(async () => { const all = []; const walk = async (d, at) => { for await (const [k, h] of d.entries()) { if (h.kind === "directory") await walk(h, at + k + "/"); else if (k === "finished.json") all.push(at + k); } }; await walk(state.root, ""); for (const f of all) await putFile(state.root, f, new Uint8Array(0)); return all; });
  assert(list.length, "there is a finished.json"); await studio(); assert(await open("Cut short"), "opens with an empty finished.json"); [cls, says] = await pack(); assert(!/bad/.test(cls), says); assert.equal(await page.evaluate(() => whCounts().left.length), 0);
  // and in the middle of packing: the earlier cartridge is what's there, and it says to pack again
  const before = await packed("Cut short.verger.zip");
  await page.evaluate(async () => { const n = whvCopy(); n.recordings[0].title = "Other"; await whvSave(n); await showWhole(); const real = Finish.zipCentral; Finish.zipCentral = () => { window.midway = true; return [new Promise(() => {})]; }; window.stuck = whStart(); });
  await page.waitForTimeout(1500); await studio(); assert(await open("Cut short")); assert.deepEqual(await packed("Cut short.verger.zip"), before);
  assert.match(await page.evaluate(async () => (await editionInfo(state.root)).label), /interrupted\. Pack again/); [cls, says] = await pack(); assert(!/bad/.test(cls), says);
  console.log("PASS a tab closed while finishing or packing: what's done is kept, the last cartridge stays whole, and it carries on");

  // ---------- ZIPs that aren't right ----------
  const cut = before.subarray(0, before.length - 400), flip = Buffer.from(before); flip[Math.floor(flip.length / 2)] ^= 255;
  const sources = () => page.evaluate(async () => { const o = []; for await (const n of (await state.lib.getDirectoryHandle("Sources")).keys()) o.push(n); return o.sort(); }), had = await sources();
  await page.evaluate(() => { window.showDirectoryPicker = async () => state.lib; });
  for (const [name, buffer, want] of [["cut short", cut, /isn't a cartridge|damaged/i], ["not a ZIP", Buffer.from("hello"), /isn't a cartridge/i], ["empty", Buffer.alloc(0), /isn't a cartridge|empty/i], ["a changed byte", flip, /damaged|changed/i]]) {
    await page.evaluate(() => navHome()); await page.locator("#recoverOpen").click(); await page.setInputFiles('#recover input[type="file"]', { name: name + ".zip", mimeType: "application/zip", buffer });
    await page.waitForFunction(() => /Couldn.t open this file|Make it a cartridge/.test($("recover").innerText)); if (await page.getByRole("button", { name: /^Make it a cartridge/ }).isVisible().catch(() => false)) { await page.getByRole("button", { name: /^Make it a cartridge/ }).click(); await page.waitForFunction(() => /Damaged file/.test($("recover").innerText)); }
    assert.match(await page.locator("#recover").innerText(), want, name); assert.deepEqual(await sources(), had, name + " leaves nothing behind"); await page.evaluate(() => $("recover").close());
  }
  console.log("PASS ZIPs cut short, damaged, empty or not cartridges are turned away, and leave nothing behind");

  // ---------- two cartridges with one title ----------
  await make("Stories", 1); await pack(); const firstOne = await packed("Stories.verger.zip");
  await page.evaluate(async () => { const { h, c } = await whMakeRecordings(state.lib, { title: "Other", shelf: "Family" }); const out = Whole.file({ ...c, title: "Stories" }, { title: "Mine", date: "2021-01-01", ext: "wav" }); await putFile(h, out.rec.file, Lib.encodeWav(voice(2, 200), 48000, 24)); const why = await whWrite(out.cart, h); if (why) throw new Error(why); if (!(await openCartridge(h))) throw new Error("didn't open"); });
  [cls, says] = await pack(); assert(!/bad/.test(cls), says); assert.deepEqual(await packed("Stories.verger.zip"), firstOne, "the first one's file is as it was"); assert((await packed("Stories 2.verger.zip")).length > 1000);
  console.log("PASS two cartridges with one title: each keeps its own packed file");

  // ---------- a very large collection ----------
  const ms = await page.evaluate(async () => {
    const { h, c } = await whMakeRecordings(state.lib, { title: "Thousands", shelf: "Family" }); let S = [];
    for (let y = 0; y < 30; y++) S.push({ title: String(1990 + y), items: [] });
    c.recordings = []; for (let k = 1; k <= 3000; k++) { const id = "r-" + String(k).padStart(4, "0"); c.recordings.push({ id, title: `Story ${k}`, date: `${1990 + k % 30}-05-0${1 + k % 9}`, file: `Recordings/${1990 + k % 30}/${k}.wav` }); S[k % 30].items.push({ id: "i-" + String(k).padStart(4, "0"), title: `Story ${k}`, tracks: [id] }); }
    c.collection.sections = S; c.next = { r: 3001, i: 3001, s: 1, g: 1, p: 1 }; const why = await whWrite(c, h); if (why) throw new Error(why);
    const small = Lib.encodeWav(voice(1, 200, 8000), 8000, 16); for (let y = 0; y < 30; y++) { const d = await (await h.getDirectoryHandle("Recordings", { create: true })).getDirectoryHandle(String(1990 + y), { create: true }); if (y < 2) for (const r of c.recordings.filter((r) => r.file.startsWith(`Recordings/${1990 + y}/`))) await putFile(d, r.file.split("/").pop(), small); }
    const t0 = performance.now(); await openCartridge(h); const t1 = performance.now(); await openCartPage(); const t2 = performance.now(); whv.panel = "shelf"; whvRender(); const t3 = performance.now(); const n = whvCopy(); n.recordings[5].title = "x"; await whvSave(n); const t4 = performance.now();
    return { open: Math.round(t1 - t0), page: Math.round(t2 - t1), list: Math.round(t3 - t2), save: Math.round(t4 - t3) };
  });
  for (const [k, v] of Object.entries(ms)) assert(v < 6000, `3,000 recordings, ${k}: ${v} ms`);
  console.log(`PASS 3,000 recordings: opens, lists and saves (${JSON.stringify(ms)} ms)`);
});
