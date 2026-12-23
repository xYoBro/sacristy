// Where a cartridge stands, in the word beside its name: the same on Home and on its own page, and "Ready to share" only
// when everything is in the packed file. Here one is whole, one's plan names a chapter that isn't there, and one's page
// names a picture that isn't there.
const fs = require("node:fs"), path = require("node:path");
require("./journey.js")(async ({ page, base, assert }) => {
  const open = (name) => page.evaluate(async (n) => { if (!(await openCartridge(await (await state.lib.getDirectoryHandle("Sources")).getDirectoryHandle(n)))) throw new Error($("cartErr").textContent); }, name);
  const studio = async (which) => { await page.goto(base + which); await page.waitForFunction(() => typeof state !== "undefined" && state.screen === "home"); await page.evaluate(async () => { const lib = await (await (await navigator.storage.getDirectory()).getDirectoryHandle("Sacristy")).getDirectoryHandle("Studio"); const f = await fdFromPicked(await (await navigator.storage.getDirectory()).getDirectoryHandle("Sacristy")); await fdUseHome(f); window.fdLib = async () => lib; }); };
  await page.addInitScript(() => {
    window.voice = (sec, hz = 170, sr = 48000) => Float32Array.from({ length: sec * sr }, (_, i) => { const s = i / sr, w = s > 0.3 && s < sec - 0.4 && (s * 2) % 1 < 0.7 ? Math.sin(Math.PI * ((s * 2) % 1) / 0.7) : 0; return (Math.random() - 0.5) * 0.0008 + w * 0.2 * (Math.sin(2 * Math.PI * hz * s) + 0.4 * Math.sin(4 * Math.PI * hz * s)); });
    window.putFile = async (root, p, data) => { const parts = p.split("/"), n = parts.pop(); for (const x of parts) root = await root.getDirectoryHandle(x, { create: true }); const w = await (await root.getFileHandle(n, { create: true })).createWritable(); await w.write(data); await w.close(); };
  });
  const show = async (name) => {
    await page.waitForFunction(() => document.querySelector("#dvName .stand")); await page.waitForTimeout(400); const own = await page.locator("#dvName .stand").innerText();
    await page.evaluate(() => navHome()); await page.waitForFunction((n) => document.querySelector(`[data-folder="${n}"] .stand`), name); return [own, await page.locator(`[data-folder="${name}"] .stand`).innerText()].map((t) => t.replace(/^✓ /, ""));
  };
  // ---- recordings, all there
  await studio("/make/");
  await page.evaluate(async () => {
    const { h, c } = await whMakeRecordings(state.lib, { title: "Home life", shelf: "Family" }); let cart = c;
    for (const [k, t] of ["First snow", "The farm", "Snow day"].entries()) { const out = Whole.file(cart, { title: t, date: `20${20 + k}-01-02`, ext: "wav" }); cart = out.cart; await putFile(h, out.rec.file, Lib.encodeWav(voice(3, 150 + k * 25), 48000, 24)); cart.steps.push({ id: `s-000${k + 1}`, title: t, tracks: [out.rec.id] }); }
    const why = await whWrite(cart, h); if (why) throw new Error(why);
  });
  await open("Home life");
  await page.evaluate(async () => { await showWhole(); await whStart(); });
  // ---- readings, one chapter gone
  await page.evaluate(async () => {
        const root = await navigator.storage.getDirectory(), from = await root.getDirectoryHandle("Chapters read", { create: true });
        for (const [k, n] of ["Emma 1", "Emma 2", "Emma 3", "Persuasion 1", "Persuasion 2", "Persuasion 3"].entries()) await putFile(from, n + ".wav", Lib.encodeWav(voice(3, 140 + k * 15, 16000), 16000, 16));
        window.showDirectoryPicker = async () => from; openNewCartridge(); $("ncKind").value = "readings"; ncKindShown(); await $("ncPick").onclick(); $("ncName").value = "Two Small Books"; $("ncPerDay").value = "2";
        let err = ""; await makeNewReadings((t) => (err = t)); if (err) throw new Error(err);
  });
  await page.evaluate(async()=>{ const h=await (await state.root.getDirectoryHandle("Chapters")); await h.removeEntry("Persuasion 3.wav"); });
  await page.evaluate(async () => { await showReadings(); await rdStart(); });
  // ---- workouts with a missing picture
  const files=Object.fromEntries(["cartridge.json", "Source/program.liftoscript", "Source/pages/Breathing.md"].map((f) => { let t = fs.readFileSync(path.join(__dirname, "../cartridges/example-workouts", f), "utf8"); if(f.endsWith(".md")) t+="\n\n![A chart](chart.png)\n"; return [f, t]; }));
  await page.evaluate(async (files) => { const h = await (await state.lib.getDirectoryHandle("Sources")).getDirectoryHandle("Example Workouts", { create: true }); for (const [p, t] of Object.entries(files)) await putFile(h, p, t); }, files);
  await open("Example Workouts"); await page.evaluate(async () => { await showWorkouts(); await wkPack(); });
  for (const [name, want] of [["Home life", "Ready to share"], ["Two Small Books", null], ["Example Workouts", "In part"]]) {
    await studio("/make/"); await open(name); await page.evaluate(() => navCart()); const [own, home] = await show(name);
    assert(want ? own === want && home === want : own !== "Ready to share" && home !== "Ready to share", `${name}: "${own}" on its page, "${home}" on Home`);
    console.log(`PASS ${name} says ${own}${own === home ? "" : `, and ${home} on Home`}`);
  }
});
