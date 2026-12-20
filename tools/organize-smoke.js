// Organize my recordings in real Chrome: browser storage stands in for the Sacristy folder, a few made-up tones
// stand in for recordings. No microphone, no private files, no requests outside this computer.
// Run: CHROME=/path/to/chrome node tools/organize-smoke.js   (SHOTS=/some/folder saves a picture of each step)
const { chromium } = require("playwright-core");
const assert = require("node:assert/strict"), fs = require("node:fs"), http = require("node:http");
const server = http.createServer((req, res) => {
  const file = req.url.split("?")[0].replace(/\/$/, "/index.html");
  if (!/^\/sacristan\/(index\.html|sw\.js|manifest\.webmanifest|[a-z0-9-]+\.png)$/.test(file)) return res.writeHead(404).end();
  res.setHeader("Content-Type", file.endsWith(".js") ? "text/javascript" : file.endsWith(".html") ? "text/html" : file.endsWith(".png") ? "image/png" : "application/manifest+json");
  res.end(fs.readFileSync(__dirname + "/.." + file));
});
(async () => {
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const base = "http://127.0.0.1:" + server.address().port;
  const browser = await chromium.launch({ executablePath: process.env.CHROME || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" });
  const shots = process.env.SHOTS, errors = [], outside = [];
  try {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 860 }, colorScheme: "dark" });
    const page = await ctx.newPage();
    page.setDefaultTimeout(15000);
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("request", (r) => { if (!r.url().startsWith(base) && !r.url().startsWith("blob:") && !r.url().startsWith("data:")) outside.push(r.url()); });
    const shot = async (name) => { if (shots) await page.screenshot({ path: `${shots}/${name}.png`, fullPage: true }); };
    const press = (name) => page.locator("button:visible", { hasText: new RegExp("^" + name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "$") }).first().click();
    await page.goto(base + "/sacristan/");
    await page.waitForSelector("#setupHome");
    // a Sacristy folder in browser storage: Studio with an Inbox of three short tones, and Cartridges
    await page.evaluate(async () => {
      const root = await navigator.storage.getDirectory();
      for await (const name of root.keys()) await root.removeEntry(name, { recursive: true });
      const home = await root.getDirectoryHandle("Sacristy", { create: true });
      const lib = await home.getDirectoryHandle("Studio", { create: true }), out = await home.getDirectoryHandle("Cartridges", { create: true });
      for (const d of ["Sources", "Inbox"]) await lib.getDirectoryHandle(d, { create: true });
      await fdWrite(lib, "READ ME FIRST.txt", FD_MARK + "\n");   // what makes a folder Sacristan's studio
      const inbox = await (await lib.getDirectoryHandle("Inbox")).getDirectoryHandle("Grandpa", { create: true });
      const wav = (sec, hz) => { const sr = 8000, n = sr * sec, b = new DataView(new ArrayBuffer(44 + n * 2)), s = (o, t) => [...t].forEach((c, i) => b.setUint8(o + i, c.charCodeAt(0)));
        s(0, "RIFF"); b.setUint32(4, 36 + n * 2, true); s(8, "WAVEfmt "); b.setUint32(16, 16, true); b.setUint16(20, 1, true); b.setUint16(22, 1, true);
        b.setUint32(24, sr, true); b.setUint32(28, sr * 2, true); b.setUint16(32, 2, true); b.setUint16(34, 16, true); s(36, "data"); b.setUint32(40, n * 2, true);
        for (let i = 0; i < n; i++) b.setInt16(44 + i * 2, Math.sin((i * hz * 2 * Math.PI) / sr) * 6000, true); return b.buffer; };
      for (const [name, sec, hz] of [["2019-05-02 The farm.wav", 3, 220], ["2020-01-12 Snow day.wav", 2, 330], ["New Recording 3.wav", 4, 262]]) {
        const w = await (await inbox.getFileHandle(name, { create: true })).createWritable(); await w.write(wav(sec, hz)); await w.close();
      }
      const f = await fdFromPicked(home); if (f.why) throw new Error(f.why);
      await fdUseHome(f);
      window.fdLib = async () => lib;   // the folder Chrome would ask for, already chosen
      navHome();
    });
    await page.waitForTimeout(300);
    await shot("01-home");
    await page.click("#orgBtn");
    await page.locator("#organize").getByText("3 recordings waiting", { exact: false }).first().waitFor();
    await shot("02-add");
    await press("Next");
    await page.getByText("Who will listen", { exact: false }).first().waitFor();
    await page.locator("#orBody input").first().fill("My grandchildren");
    await shot("03-ask");
    assert(await page.getByText("Nothing leaves this computer.", { exact: false }).first().isVisible(), "the local helper says nothing leaves");
    await press("Help me organize this");
    await page.locator(".or-sec").first().waitFor();
    await page.locator(".or-name").fill("Grandpa's stories");
    await page.locator(".or-name").press("Tab");
    await page.waitForTimeout(200);
    await shot("04-draft");
    // the one it wasn't sure of goes into 2020 by hand, with a better title
    const aside = page.locator(".or-aside .or-item").first();
    await aside.locator("select").selectOption({ label: "2020" });
    await page.locator(".or-ititle").last().fill("Grandpa sings");
    await page.locator(".or-ititle").last().press("Tab");
    await page.waitForTimeout(200);
    await shot("04b-draft-edited");
    await press("Review the changes");
    await page.getByRole("button", { name: "Make it", exact: true }).waitFor();
    await shot("05-review");
    await press("Make it");
    await page.getByText("is arranged", { exact: false }).first().waitFor();
    await shot("06-done");
    const after = await page.evaluate(async () => {
      const lib = await (await (await navigator.storage.getDirectory()).getDirectoryHandle("Sacristy")).getDirectoryHandle("Studio");
      const cart = await (await lib.getDirectoryHandle("Sources")).getDirectoryHandle("Grandpa's stories");
      const c = JSON.parse(await (await (await cart.getFileHandle("cartridge.json")).getFile()).text());
      const filed = []; for await (const n of (await (await (await lib.getDirectoryHandle("Inbox")).getDirectoryHandle("Filed")).getDirectoryHandle("Grandpa")).keys()) filed.push(n);
      return { title: c.title, recs: c.recordings.length, onShelf: c.collection.sections.flatMap((s) => s.items).length, filed: filed.sort(), check: Whole.check(c).errors };
    });
    assert.equal(after.title, "Grandpa's stories");
    assert.equal(after.recs, 3); assert.equal(after.onShelf, 3); assert.deepEqual(after.check, []);
    assert.equal(after.filed.length, 3, "the originals wait in Inbox › Filed");
    console.log("PASS Organize my recordings files three recordings in real Chrome, keeps the originals, and the cartridge checks clean");
    // the cartridge page and its ways in
    await press("Open it");
    await page.getByText("+ Add ways in", { exact: true }).first().waitFor();
    await page.getByText("+ Add ways in", { exact: true }).first().click();
    await page.getByText("+ Add a way in", { exact: true }).first().click();
    await page.getByText("+ Add another way in", { exact: true }).first().click();
    const f = page.locator(".whv-way input");
    await f.nth(0).fill("Early years"); await f.nth(3).fill("Later years");
    await shot("07-ways-in");
    console.log("PASS the shelf's ways in open as labeled fields");
    // the same steps on a phone-sized window keep inside the screen
    await page.setViewportSize({ width: 390, height: 844 });
    await page.locator("#director .trail a").first().click();
    await page.click("#orgBtn");
    await page.waitForSelector("#organize:visible");
    await page.waitForTimeout(300);
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "nothing runs off a narrow window");
    await shot("08-narrow");
    console.log("PASS Organize fits a narrow window");
    assert.deepEqual(errors, [], "no page errors: " + errors.join("; "));
    assert.deepEqual(outside, [], "nothing was asked of any other address: " + outside.join(", "));
    console.log("PASS no page errors, and nothing left this computer");
  } finally { await browser.close(); server.close(); }
})().catch((e) => { console.error("FAIL", e && e.stack || e); process.exit(1); });
