// The pictures on the front page, in the guide and at the top of the README, taken from the real apps with made-up
// cartridges. Run it after a change to a screen they show, look at each one, then commit them.
// Run: CHROME=/path/to/chrome node tools/pictures.js
const fs = require("node:fs"), path = require("node:path"), R = path.join(__dirname, "..");
const SCRIPT = `=== DAY 1 | Down to the water | Week 1: The harbour | 4
@aim Walk to the harbour before anyone is up.
@reflect What was the first thing you heard?
* bell
Day 1. Down to the water.
~ 0:03
The boat leaves before the light does, and nobody speaks until the wall is behind us.
~ 0:03
Then the engine settles, and there's tea.
* bell

=== DAY 2 | Open water | Week 1: The harbour | 4
@aim Get past the point.
* bell
Day 2. Open water.
~ 0:03
Out here the water has its own weather.
* bell

=== DAY 3 | The far side | Week 2: The islands | 4
@aim Land, and look back.
* bell
Day 3. The far side.
* bell
`;
require("./journey.js")(async ({ page, ctx, base, studio, press, finished, packed, load }) => {
  const save = (p, name, opt = {}) => p.screenshot({ path: path.join(R, "shots", name), ...opt });
  await page.evaluate(async ([script, workouts]) => {
    window.voice = (sec, hz) => Float32Array.from({ length: sec * 48000 }, (_, i) => { const s = i / 48000, w = s > 0.3 && s < sec - 0.4 && (s * 2) % 1 < 0.7 ? Math.sin(Math.PI * ((s * 2) % 1) / 0.7) : 0; return (Math.random() - 0.5) * 0.0008 + w * 0.2 * Math.sin(2 * Math.PI * hz * s); });
    const put = async (root, p, data) => { const parts = p.split("/"), n = parts.pop(); for (const x of parts) root = await root.getDirectoryHandle(x, { create: true }); const w = await (await root.getFileHandle(n, { create: true })).createWritable(); await w.write(data); await w.close(); };
    const src = await state.lib.getDirectoryHandle("Sources");
    const h = await src.getDirectoryHandle("The Harbour Book", { create: true }); await put(h, "Source/scripts.txt", script);
    await put(h, "cartridge.json", JSON.stringify({ cartridge: 1, id: "harbour-book", code: "HB", title: "The Harbour Book", narrator: "A reader", language: "en", genre: "Spoken Word", pace: "daily", shelf: "Stories", scripts: "Source/scripts.txt", words: { step: "Day", steps: "Days", group: "Week", groups: "Weeks" }, afterPanel: "Afterwards", end: { title: "The end.", text: "It's all still here." }, bellSeconds: 2, kbps: 64 }, null, 2));
    const t = await src.getDirectoryHandle("Morning Strength", { create: true }); for (const [p, x] of Object.entries(workouts)) await put(t, p, x);
    const { h: fam, c } = await whMakeRecordings(state.lib, { title: "Home life", shelf: "Family" }); let cart = c;
    for (const [k, [n, d]] of [["First snow", "2020-12-10"], ["The song about the bus", "2021-05-02"], ["Grandpa and the goat", "2021-08-14"], ["Birthday morning", "2022-03-09"]].entries()) { const out = Whole.file(cart, { title: n, date: d, ext: "wav" }); cart = out.cart; await put(fam, out.rec.file, Lib.encodeWav(voice(3, 150 + k * 20), 48000, 24)); }
    const why = await whWrite(cart, fam); if (why) throw new Error(why);
    for (const [k, n] of ["2023-01-06 Sledding, all of us", "2023-02-11 Pancakes", "2023-02-18 A long talk about frogs"].entries()) await put(state.lib, `Inbox/${n}.wav`, Lib.encodeWav(voice(4, 160 + 20 * k), 48000, 24));
    await openCartridge(fam);
  }, [SCRIPT, Object.fromEntries(["cartridge.json", "Source/program.liftoscript", "Source/pages/Breathing.md"].map((f) => [f, fs.readFileSync(path.join(R, "cartridges/example-workouts", f), "utf8").replace("Example Workouts", "Morning Strength").replace('"example-workouts"', '"morning-strength"')]))]);
  await page.evaluate(async () => { await showWhole(); await whStart(); });
  // the course, with its first day read, finished and packed
  await page.evaluate(async () => {
    await openCartridge(await (await state.lib.getDirectoryHandle("Sources")).getDirectoryHandle("The Harbour Book"));
    eng.sr = 48000; state.session = { id: "s1", mic: "made-up", noiseFloorDb: -70, check: null };
    await writeFile("takes/_sessions/s1/roomtone.wav", Lib.encodeWav(Float32Array.from({ length: 48000 * 6 }, () => (Math.random() - 0.5) * 0.0008), 48000, 24)); await writeJSON("takes/_sessions/s1/session.json", state.session);
    for (const d of DAYS.slice(0, 1)) { const m = await loadManifest(d); for (const p of partsOf(d)) { const e = m.parts[p.id] = { takes: [], keep: null }, { n, file } = await saveNewTake(d, p, e, voice(3, 160)); e.takes.push({ n, file, session: "s1", at: new Date().toISOString(), durS: 3, peakDb: -12, speechDb: -20, clips: 0 }); e.keep = file; m.scriptVersion = d.version; await writeJSON(manPath(d), m); } show("done"); state.day = d; await finishOne(d); }
  });
  await studio(); await page.waitForTimeout(900); await save(page, "home.png");
  await page.locator('[data-folder="The Harbour Book"] button').first().click(); await page.waitForTimeout(2500); await save(page, "cartridge.png");
  await page.evaluate(async () => { state.session = { id: "s1", mic: "made-up", noiseFloorDb: -70, check: null }; await openDay(DAYS[1]); }); await page.waitForTimeout(700); await save(page, "record.png");
  await page.evaluate(() => navHome()); await page.locator("#inboxBtn").click(); await page.waitForTimeout(900); await save(page, "inbox.png");
  const help = page.locator("details", { has: page.locator("summary", { hasText: "Write down the words, or sort with help" }) }).last(); await help.locator("summary").first().click(); await page.waitForTimeout(500); await help.screenshot({ path: path.join(R, "shots/helpers.png") });
  await page.evaluate(() => navHome()); await page.waitForTimeout(400); await page.locator("#newBtn").click(); await page.waitForTimeout(500); await save(page, "new.png");
  const phone = await load(await packed("The Harbour Book.verger.zip")); await phone.goto(base + "/verger/#/"); await phone.reload(); await phone.waitForTimeout(900); await phone.screenshot({ path: path.join(R, "shots/phone.png") });
  // the README's: a laptop and a phone, side by side
  const img = (n) => "data:image/png;base64," + fs.readFileSync(path.join(R, "shots", n)).toString("base64"), p = await ctx.newPage(); await p.setViewportSize({ width: 1200, height: 700 });
  await p.setContent(`<style>body{margin:0;width:1200px;height:700px;background:#efe8dd;font-family:Georgia,serif;color:#23201c;position:relative}
  img{display:block}.lap{position:absolute;left:70px;top:42px;width:760px;border:14px solid #2a2622;border-radius:18px 18px 6px 6px;overflow:hidden;box-shadow:0 22px 50px #0003}.lap img{width:100%}
  .base{position:absolute;left:44px;top:580px;width:840px;height:13px;background:#c5bcaf;border-radius:0 0 14px 14px}.ph{position:absolute;right:84px;top:132px;width:206px;border:9px solid #2a2622;border-radius:32px;overflow:hidden;box-shadow:0 22px 50px #0003}.ph img{width:100%}
  p{position:absolute;margin:0;text-align:center;font-size:24px}span{display:block;font:15px system-ui;color:#6d655b;margin-top:3px}</style>
  <div class=lap><img src="${img("home.png")}"></div><div class=base></div><div class=ph><img src="${img("phone.png")}"></div>
  <p style="left:70px;width:788px;top:616px">Sacristan<span>The studio. Write it, read it aloud, pack it.</span></p><p style="right:36px;width:320px;top:616px">Verger<span>The player. One step at a time.</span></p>`);
  await p.waitForTimeout(300); await p.screenshot({ path: path.join(R, "docs/pictures/sacristy.png") }); await p.close();
  console.log("PASS pictures taken: shots/ and docs/pictures/sacristy.png. Look at each before committing.");
}, { scale: 1.5 });
