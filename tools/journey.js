// What the journeys in real Chrome share: a studio folder in Chrome's own storage, a made-up microphone, and Verger.
// Nothing here touches your folders, your microphone or the internet.
const { chromium } = require("playwright-core");
const assert = require("node:assert/strict");
// A stand-in microphone. talk(true): a voice at speaking level, in words and breaths. talk(false): the room's own quiet.
const microphone = () => {
  let ctx, voice, phase = 0; window.__mic = { talk: (on) => { if (voice) voice.on = on; } };
  const open = () => {
    ctx = new AudioContext({ sampleRate: 48000 }); const node = ctx.createScriptProcessor(1024, 1, 1), dest = ctx.createMediaStreamDestination();
    voice = { on: true }; let t = 0;
    node.onaudioprocess = (e) => { const o = e.outputBuffer.getChannelData(0); for (let i = 0; i < o.length; i++, t++) {
      const s = t / 48000, word = voice.on && s % 0.5 < 0.36 ? Math.sin(Math.PI * (s % 0.5) / 0.36) : 0; phase += 2 * Math.PI * (150 + 30 * Math.sin(s * 5)) / 48000;
      o[i] = (Math.random() - 0.5) * 0.0006 + word * 0.2 * (Math.sin(phase) + 0.5 * Math.sin(2 * phase) + 0.3 * Math.sin(5 * phase)); } };
    const osc = ctx.createConstantSource(); osc.connect(node); osc.start(); node.connect(dest); window.__micNode = node; return dest.stream;
  };
  navigator.mediaDevices.getUserMedia = async () => open();
  navigator.mediaDevices.enumerateDevices = async () => [{ kind: "audioinput", deviceId: "made-up", label: "Made-up microphone" }];
};

// run(name, async (j) => …): j.page is Sacristan's Home with an empty studio open; j.phone(zip) loads a cartridge into Verger.
module.exports = async function journey(fn, { mic = false, scale = 1 } = {}) {
  const server = require("./serve.js")(), errors = []; let browser;
  try {
    await new Promise((r) => server.listen(0, "127.0.0.1", r));
    const base = "http://127.0.0.1:" + server.address().port, outside = [], shots = process.env.SHOTS;
    browser = await chromium.launch({ executablePath: process.env.CHROME || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", args: ["--mute-audio", "--autoplay-policy=no-user-gesture-required"] });
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 860 }, deviceScaleFactor: scale, acceptDownloads: true });
    const page = await ctx.newPage(); page.setDefaultTimeout(20000);
    const watch = (p, who) => { p.on("pageerror", (e) => errors.push(who + e.message)); p.on("request", (r) => { if (!r.url().startsWith(base) && !/^(blob|data):/.test(r.url())) outside.push(r.url()); }); };
    watch(page, ""); page.on("dialog", (d) => d.accept());
    if (mic) await page.addInitScript(microphone);
    await page.addInitScript(() => { FileSystemDirectoryHandle.prototype.requestPermission = async () => "granted"; });
    const studio = async () => {   // Sacristan opened fresh: the first time with a new, empty studio; after that, the one it has
      await page.goto(base + "/make/"); await page.waitForFunction(() => state.screen === "home");
      await page.evaluate(async () => {
        const root = await navigator.storage.getDirectory(), home = await root.getDirectoryHandle("Sacristy", { create: true });
        const lib = await home.getDirectoryHandle("Studio", { create: true }); await home.getDirectoryHandle("Cartridges", { create: true });
        for (const d of ["Sources", "Inbox"]) await lib.getDirectoryHandle(d, { create: true });
        await fdWrite(lib, "READ ME FIRST.txt", FD_MARK + "\n");   // what makes a folder Sacristan's studio
        const f = await fdFromPicked(home); if (f.why) throw new Error(f.why); await fdUseHome(f); window.fdLib = async () => lib;   // the folder Chrome would ask for, already chosen
        navHome();
      });
      if (await page.locator("#startBtn").isVisible()) await page.click("#startBtn", { timeout: 1500 }).catch(() => {});   // Open my folders: the one press Chrome asks for after a reload
      await page.locator("#setupHome").waitFor({ state: "hidden" });
    };
    await studio();
    const shot = async (n, p = page) => { if (shots) await p.screenshot({ path: `${shots}/${n}.png` }); };
    const press = (name, exact = true) => page.getByRole("button", { name, exact }).locator("visible=true").first().click();
    // a finished cartridge from the shared Cartridges folder
    const packed = async (name) => Buffer.from(await page.evaluate(async (n) => { const u = new Uint8Array(await (await (await state.out.getFileHandle(n)).getFile()).arrayBuffer()); let s = ""; for (let i = 0; i < u.length; i += 9000) s += String.fromCharCode(...u.subarray(i, i + 9000)); return btoa(s); }, name), "base64");
    const finished = () => page.waitForFunction(() => state.screen === "whole" && !WH.running && !$("whRes").classList.contains("hidden"), null, { timeout: 30000 });
    let phone = null;
    const load = async (buffer) => {
      if (!phone) { phone = await ctx.newPage(); phone.setDefaultTimeout(15000); watch(phone, "Verger: "); await phone.setViewportSize({ width: 390, height: 844 }); await phone.goto(base + "/verger/"); }
      await phone.evaluate(() => { document.querySelector("#toast").textContent = ""; });
      await phone.setInputFiles("#pickDisc", { name: "a.verger.zip", mimeType: "application/zip", buffer }); await phone.waitForFunction(() => /loaded|updated/i.test(document.querySelector("#toast").textContent) || /Open Today/.test(document.body.innerText));   // a cartridge's first load opens on its own page
      await phone.waitForTimeout(300); return phone;
    };
    await fn({ page, ctx, base, studio, shot, press, packed, finished, load, assert, errors });
    assert.deepEqual(errors, [], "no page errors"); assert.deepEqual(outside, [], "nothing was asked of any other address");
  } catch (e) {
    console.error("FAIL", (e && e.stack) || e); process.exitCode = 1; if (errors.length) console.error("Page errors: " + errors.join(" | "));
    if (browser) for (const p of browser.contexts()[0].pages()) console.error("On screen: " + (await p.evaluate(() => (document.querySelector("dialog[open]") || document.body).innerText).catch(() => "")).replace(/\s+/g, " ").slice(0, 600));
  }
  finally { if (browser) await browser.close(); server.close(); }
};
