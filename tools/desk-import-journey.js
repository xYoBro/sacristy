// A work made in the earlier Desk, brought into the studio in real Chrome, packed, and loaded over the cartridge a phone
// already has: every take arrives byte for byte, the old folder is unchanged, the day done and the lock stay.
// Run: CHROME=/path/to/chrome node tools/desk-import-journey.js   (SHOTS=/some/folder saves a picture of each step)
const fs = require("node:fs"), path = require("node:path"), dir = path.join(__dirname, "../audio/studio/test/fixtures/desk");
require("./journey.js")(async ({ page, studio, shot, press, packed, finished, load, assert }) => {
  const files = Object.fromEntries(fs.readdirSync(dir).filter((n) => !/\.zip$/.test(n)).map((n) => [n, fs.readFileSync(path.join(dir, n)).toString("base64")]));
  await page.evaluate(async (files) => {
    const old = await (await navigator.storage.getDirectory()).getDirectoryHandle("A winter walk - a65df04a", { create: true });
    for (const [n, b] of Object.entries(files)) { const w = await (await old.getFileHandle(n, { create: true })).createWritable(); await w.write(Uint8Array.from(atob(b), (c) => c.charCodeAt(0))); await w.close(); }
    // what that Desk kept in this browser: the works it last opened
    const db = await new Promise((ok) => { const q = indexedDB.open("sacristan-desk", 1); q.onupgradeneeded = () => q.result.createObjectStore("recent"); q.onsuccess = () => ok(q.result); });
    const tx = db.transaction("recent", "readwrite"), w = JSON.parse(atob(files["Sacristan.json"])); tx.objectStore("recent").put({ title: w.title, dir: old, uid: w.uid, at: Date.now() }, w.uid); await new Promise((ok) => (tx.oncomplete = ok)); db.close();
  }, files);
  const print = () => page.evaluate(async () => { const out = {}, old = await (await navigator.storage.getDirectory()).getDirectoryHandle("A winter walk - a65df04a"); for await (const [n, h] of old.entries()) out[n] = [await MadeByHand.sha256(new Uint8Array(await (await h.getFile()).arrayBuffer())), (await h.getFile()).lastModified]; return out; });
  const before = await print();
  // a take missing from the folder: nothing half-made is left behind
  const failed = await page.evaluate(async () => {
    const old = await (await navigator.storage.getDirectory()).getDirectoryHandle("A winter walk - a65df04a"), real = old.getFileHandle.bind(old);
    old.getFileHandle = async (n, o) => { if (/\.webm$/.test(n)) throw new DOMException("gone", "NotFoundError"); return real(n, o); };
    let why = ""; try { await DeskImport.bring(old, state.lib); } catch (e) { why = e.message; }
    const left = []; for await (const n of (await state.lib.getDirectoryHandle("Sources")).keys()) left.push(n); return { why, left };
  });
  assert.match(failed.why, /missing from the Desk folder.*Nothing was brought in/); assert.deepEqual(failed.left, []);
  console.log("PASS a missing take stops it, and nothing half-made is left");
  await studio();
  await page.getByText("Made in the earlier Desk").waitFor(); await shot("d-1-home");
  await press("Bring in A winter walk");
  await page.waitForFunction(() => state.screen === "director" && !state.busy); await page.waitForTimeout(400); await shot("d-2-brought");
  const got = await page.evaluate(async () => {
    const out = {}; const walk = async (d, at) => { for await (const [n, h] of d.entries()) { if (h.kind === "directory") await walk(h, at + n + "/"); else out[at + n] = await MadeByHand.sha256(new Uint8Array(await (await h.getFile()).arrayBuffer())); } };
    await walk(state.root, ""); return { out, errors: Whole.check(WH.cart).errors };
  });
  assert.deepEqual(got.errors, []);
  const here = new Set(Object.values(got.out)); for (const [n, [h]] of Object.entries(before)) assert(here.has(h), `${n} came across byte for byte`);
  assert.deepEqual(await print(), before);
  for (const n of ["Source/pictures.tsv", "Source/Pictures/cartridge-square.jpg", "Source/Pictures/first-snow.jpg", "Recordings/A morning/River.txt"]) assert(got.out[n], n);
  console.log("PASS every take and picture comes across byte for byte, and the old folder is unchanged");
  await page.evaluate(() => showWhole()); await shot("d-3-record");
  await page.locator("#whGo:enabled").click(); await finished(); await shot("d-4-packed");
  // the phone: the cartridge the Desk packed, day 1 done; then this one over it
  const phone = await load(fs.readFileSync(path.join(dir, "A winter walk.verger.zip")));
  await phone.evaluate(() => { location.hash = "#/"; }); await phone.getByText("First snow").first().waitFor();
  const prog = () => phone.evaluate(() => JSON.parse(localStorage.getItem("verger.v1")).prog["desk-a65df04a-0d54-4f3f-be93-1831ff98d64e"]);
  // day 1 as Verger itself marks it done, today
  await phone.evaluate(() => { const s = JSON.parse(localStorage.getItem("verger.v1")); s.prog = s.prog || {}; const id = "desk-a65df04a-0d54-4f3f-be93-1831ff98d64e"; s.prog[id] = Object.assign(s.prog[id] || {}, { done: { s1: new Date().toLocaleDateString("sv") }, pos: { s5: 0.8 } }); localStorage.setItem("verger.v1", JSON.stringify(s)); });
  await phone.reload(); await phone.getByText(/tomorrow/i).first().waitFor(); const was = await prog(); await shot("d-5-phone-before", phone);
  await load(await packed("A winter walk.verger.zip")); await phone.reload(); await phone.getByText(/tomorrow/i).first().waitFor(); await shot("d-6-phone-after", phone);
  const now = await prog(); assert.deepEqual(now.done, was.done);
  assert.equal(await phone.evaluate(() => new Promise((ok) => { const q = indexedDB.open("verger"); q.onsuccess = () => { const r = q.result.transaction("discs").objectStore("discs").count(); r.onsuccess = () => ok(r.result); }; })), 1, "it updates the cartridge that's there, not a second one");
  console.log("PASS on the phone it updates the cartridge in place: day 1 stays done and day 2 stays locked");
  // asked for twice, it opens the copy already made
  await studio(); await page.waitForTimeout(500); assert(!(await page.getByText("Made in the earlier Desk").isVisible()));
  const again = await page.evaluate(async () => { const r = await DeskImport.bring(await (await navigator.storage.getDirectory()).getDirectoryHandle("A winter walk - a65df04a"), state.lib); return r.already; }); assert(again);
  console.log("PASS brought in once: asked again, it opens that copy");
});
