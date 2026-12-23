// A new recording, spoken straight into a collection, in real Chrome: planned with its words, read in parts, joined,
// recorded again, finished, packed, updated and played in Verger. The microphone is a made-up voice (bursts of
// tone over a quiet hiss), so nothing is recorded from the room. The storage is Chrome's own, not your folders.
// Run: CHROME=/path/to/chrome node tools/voice-journey.js   (SHOTS=/some/folder saves a picture of each step)
require("./journey.js")(async ({ page, shot, press, packed, finished, load, assert }) => {
  // from nothing: a new cartridge of recordings
  await press("New cartridge", false);
  await page.locator('#ncKinds [data-k="recordings"]').click(); await page.locator("#ncName").fill("The harbour book");
  await page.locator("#ncMake").click();
  await page.getByText("Nothing recorded yet").first().waitFor(); await shot("v-1-empty");
  await press("Record something new");
  await page.getByLabel("What it's called").fill("Open water");
  await page.getByLabel(/^Words to read/).fill("The boat leaves before the light does, and nobody speaks until the wall is behind us.\n\n" + "Out here the water has its own weather. ".repeat(16) + "\n\n> Bring us home.");
  await shot("v-2-form");
  await press("Record it");
  // the checks: the mic, the level, the room
  await page.locator("#micNext:enabled").click();
  assert.match(await page.locator("#levelLine").innerText(), /^The boat leaves before the light does/);
  await page.locator("#levelBtn").click(); await page.waitForTimeout(3500); await page.locator("#levelBtn").click();
  await page.locator("#levelNext:visible").click();
  await page.evaluate(() => __mic.talk(false)); await page.locator("#roomBtn").click();
  await page.locator("#roomNext:visible").waitFor({ timeout: 45000 }); assert.equal(await page.locator("#roomNext").innerText(), "Start recording");
  await page.locator("#roomNext").click();
  const parts = await page.evaluate(() => partsOf(state.day).length); assert.equal(parts, 2, "the words are read in parts");
  const read = async (n) => {
    for (let k = 0; k < n; k++) {
      await page.waitForFunction((i) => state.screen === "record" && state.partIdx === i && !state.busy, k);
      if (!k) await shot("v-3-booth");
      await page.locator("#recBtn").click(); await page.waitForTimeout(500); await page.evaluate(() => __mic.talk(true)); await page.waitForTimeout(2600);
      await page.evaluate(() => __mic.talk(false)); await page.waitForTimeout(700); await page.locator("#recBtn").click();
      await page.waitForFunction(() => state.review && !state.busy); if (!k) await shot("v-4-take");
      await page.keyboard.press("ArrowRight");
    }
  };
  await read(parts);
  await page.getByText("Open water is recorded").waitFor(); await shot("v-5-done");
  const saved = () => page.evaluate(async () => {
    const c = JSON.parse(new TextDecoder().decode(await readFile("cartridge.json"))), r = c.recordings[0], a = Lib.decodeAudio(await readFile(r.file)), files = [];
    for await (const n of (await dir(r.file.split("/").slice(0, -1).join("/"), false)).keys()) files.push(n);
    const m = JSON.parse(new TextDecoder().decode(await readFile("takes/" + r.id + "/manifest.json")));
    return { r, seconds: a.samples.length / a.sr, files: files.sort(), words: new TextDecoder().decode(await readFile(Listen.wordsName(r.file))), takes: Object.values(m.parts).map((p) => p.takes.length), errors: Whole.check(c).errors, place: c.collection.sections[0].items[0] };
  });
  const one = await saved();
  assert.deepEqual(one.errors, []); assert(!one.r.draft && !one.r.words && one.r.how === "voice" && /Open water\.flac$/.test(one.r.file), JSON.stringify(one.r));
  assert(one.seconds > 5 && one.seconds < 9, `both parts, trimmed, with a breath between: ${one.seconds}`);
  assert.match(one.words, /^The boat leaves[\s\S]*> Bring us home\.\n$/); assert.deepEqual(one.place.tracks, [one.r.id]);
  console.log("PASS a new recording is planned, read in parts and saved in its place, with its words and every take");
  // finish and pack
  await press("Finish and pack");
  await finished(); await shot("v-6-packed");
  const first = await packed("The harbour book.verger.zip");
  // recorded again: a new file, the one before kept, the same ids
  await page.evaluate((id) => voOpen(id, 0), one.r.id); await read(parts);
  await page.getByText("Open water is recorded").waitFor();
  const two = await saved();
  assert.equal(two.r.id, one.r.id); assert.notEqual(two.r.file, one.r.file); assert(two.files.includes(one.r.file.split("/").pop()), "the first recording is still there"); assert.deepEqual(two.takes, [2, 2]);
  assert.deepEqual(two.r.earlierFiles, [one.r.file]);
  console.log("PASS recording it again keeps the first recording and every take, under the same id");
  await press("Finish and pack"); await finished();
  // a new name gets a new tag, not another finish
  const same = await page.evaluate(async (id) => {
    const next = whvCopy(); next.recordings[0].title = "Open water, late"; await whvSave(next); await whLoad();
    const before = WH.log.recordings[id], at = before.finishedAt, was = before.pieces[0].bytes, bytes = async () => new Uint8Array(await (await (await (await dir(whMP3s(), false)).getDirectoryHandle(before.pieces[0].place[0])).getFileHandle(before.pieces[0].place[1])).getFile().then((f) => f.arrayBuffer()));
    const snd = async () => { const u = await bytes(), n = 10 + u.slice(6, 10).reduce((a, b) => a * 128 + b, 0); return MadeByHand.sha256(u.subarray(n)); };
    const a = await snd(); if (whIsDone(WH.cart.recordings[0])) throw new Error("a new name should need its tag written"); const did = await whRetag(WH.cart.recordings[0]); await whSave();
    return { did, done: whIsDone(WH.cart.recordings[0]), at: at === WH.log.recordings[id].finishedAt, sound: a === await snd(), named: new TextDecoder("utf-16le").decode((await bytes()).slice(0, 400)).includes("late") || new TextDecoder("utf-16le").decode((await bytes()).slice(1, 401)).includes("late") };
  }, one.r.id);
  assert.deepEqual(same, { did: true, done: true, at: true, sound: true, named: true });
  console.log("PASS a new title only rewrites the MP3's tag; the sound isn't finished again");
  // looking through it again without reading anything changes nothing
  await page.evaluate((id) => voOpen(id, 1), one.r.id); await page.waitForFunction(() => state.screen === "record"); await page.keyboard.press("ArrowRight"); await page.getByText("Open water, late is recorded").waitFor(); await page.waitForFunction(() => !state.busy);
  assert.deepEqual((await saved()).files, two.files);
  // the disk is full as its cartridge is written: nothing is lost, nothing half-made stays, and Try again works
  await page.evaluate(async (id) => { window.realWrite = whWrite; whWrite = async () => { throw new DOMException("full", "QuotaExceededError"); }; const d = state.day, m = await loadManifest(d); m.joins = []; await voDone(d); }, one.r.id);
  await page.getByText("Your takes are saved. The recording itself isn't yet.").waitFor();
  let bad = await saved(); assert.deepEqual([bad.r, bad.files], [Object.assign({}, two.r, { title: "Open water, late" }), two.files]);
  await page.evaluate(() => { whWrite = window.realWrite; }); await press("Try again"); await page.getByText("Open water, late is recorded").waitFor(); await page.waitForFunction(() => !state.busy);
  bad = await saved(); assert.notEqual(bad.r.file, two.r.file); assert(two.files.every((f) => bad.files.includes(f)));
  console.log("PASS a full disk loses nothing, leaves nothing half-made, and Try again finishes it");
  await page.evaluate(() => showWhole()); await page.locator("#whGo:enabled").click(); await finished();
  const second = await packed("The harbour book.verger.zip");
  // on the phone: the first, listened to; then the update keeps the place
  const phone = await load(first); await phone.getByText("Open water").first().waitFor();
  await load(second); await phone.getByText("Open water, late").first().waitFor();
  const made = await phone.evaluate(async () => { const db = await new Promise((r) => { const q = indexedDB.open("verger"); q.onsuccess = () => r(q.result); }); const all = await new Promise((r) => { const q = db.transaction("discs").objectStore("discs").getAll(); q.onsuccess = () => r(q.result); }); db.close(); return JSON.stringify(all[0].manifest.tracks || []); });
  assert(made.includes(one.r.id), made);
  await shot("v-7-phone", phone);
  console.log("PASS Verger plays it, and the update keeps the same track");
  const { execFileSync } = require("node:child_process"), fs = require("node:fs"), os = require("node:os"), path = require("node:path");
  const tmp = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "voice-")), "c.zip"); fs.writeFileSync(tmp, second);
  const list = execFileSync("unzip", ["-l", tmp]).toString(); assert.match(list, /Made by hand\/log\.jsonl/);
  const checked = execFileSync("node", [path.join(__dirname, "../verger/tools/check.js"), tmp]).toString(); assert(!/error/i.test(checked) || /0 errors|no errors/i.test(checked), checked);
  console.log("PASS the cartridge carries its signed record and passes Verger's own check");
}, { mic: true });
