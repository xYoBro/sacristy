// Real Chrome run with a fake mic. Needs playwright-core and a Chrome headless shell (EXE below);
// serve this folder: python3 -m http.server 8765 --bind 127.0.0.1 (from a dir holding Sacristan.html)
// usage: node chrome.test.js voice.wav full|silence|denied|file
// Real Chrome run of Sacristan.html (build with SACRISTY_LAME_STUB=1 python3 build.py ... Sacristan.html for tests) with a fake mic. node rc.js <voice.wav> <mode: full|silence|denied|file>
const { chromium } = require("/opt/node-tools/node_modules/playwright-core");
const [, , wav, mode] = process.argv;
const EXE = "/tmp/cft/x/chrome-headless-shell-linux64/chrome-headless-shell";
const results = []; const ok = (c, m) => { results.push((c ? "PASS " : "FAIL ") + m); if (!c) process.exitCode = 1; };
(async () => {
  const args = ["--use-fake-device-for-media-stream", `--use-file-for-fake-audio-capture=${wav}`, "--autoplay-policy=no-user-gesture-required"];
  if (mode !== "denied") args.push("--use-fake-ui-for-media-stream");
  const browser = await chromium.launch({ executablePath: EXE, args });
  const ctx = await browser.newContext({ viewport: { width: 1200, height: 900 }, acceptDownloads: true });
  if (mode !== "denied") await ctx.grantPermissions(["microphone"], { origin: "http://127.0.0.1:8765" });
  const page = await ctx.newPage();
  const errors = []; page.on("pageerror", (e) => errors.push(String(e))); page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  await page.addInitScript(() => {
    window.__plays = [];
    const st = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function (when, off) { window.__plays.push({ len: this.buffer.length, sr: this.buffer.sampleRate, off: off || 0, ctxState: this.context.state }); return st.apply(this, arguments); };
    window.showDirectoryPicker = async () => (await navigator.storage.getDirectory()).getDirectoryHandle("Recordings", { create: true });
  });
  if (mode === "file") {
    await page.goto("file:///tmp/rc/Sacristan.html"); await page.waitForTimeout(500);
    const vis = await page.evaluate(() => ["unsupported", "home"].filter((id) => !document.getElementById(id).classList.contains("hidden")));
    ok(vis.join() === "home", "file:// opens on Home (not 'Open this in Chrome')");
    const gum = await page.evaluate(async () => { try { const s = await navigator.mediaDevices.getUserMedia({ audio: true }); return s.getAudioTracks()[0].label; } catch (e) { return "ERR " + e.name; } });
    ok(!gum.startsWith("ERR"), "file:// can open the mic: " + gum);
    console.log(results.join("\n")); await browser.close(); return;
  }
  await page.goto("http://127.0.0.1:8765/Sacristan.html");
  await page.evaluate(async () => { const r = await navigator.storage.getDirectory(); for await (const [n] of r.entries()) await r.removeEntry(n, { recursive: true }); });
  await page.click("#startBtn");
  await page.waitForSelector("#s-mic:not(.hidden)");
  if (mode === "denied") {
    await page.waitForSelector("#micRetry:not(.hidden)", { timeout: 8000 }).catch(() => {});
    const t = await page.textContent("#micState");
    ok(/isn't allowed|isn't letting/.test(t), "blocked mic is said plainly: " + t);
    await page.screenshot({ path: "denied.png" }); console.log(results.join("\n")); await browser.close(); return;
  }
  if (mode === "silence") {
    await page.waitForTimeout(5000);
    const t = await page.textContent("#micState"), dis = await page.isDisabled("#micNext");
    ok(/Nothing loud enough|no sound at all/.test(t) && dis, "silent input flagged, can't go on: " + t);
    await page.screenshot({ path: "silence.png" }); console.log(results.join("\n")); await browser.close(); return;
  }
  await page.waitForFunction(() => /Hearing you/.test(document.getElementById("micState").textContent) && !document.getElementById("micNext").disabled && eng.deviceLabel === document.getElementById("micSel").selectedOptions[0].text, null, { timeout: 8000 });
  ok(true, "mic step hears the fake mic: " + (await page.$eval("#micSel", (s) => s.options[s.selectedIndex].text)) + " (" + (await page.$$eval("#micSel option", (o) => o.map((x) => x.text).join(" | "))) + ")");
  ok(!(await page.isDisabled("#micNext")), "This is my mic enabled");
  await page.screenshot({ path: "1-mic.png" });
  await page.click("#micNext");
  await page.waitForSelector("#s-level:not(.hidden)"); ok(await page.isVisible("#s-level .micName"), "level step shows the mic: " + (await page.textContent("#s-level .micline")));
  const q = await page.$eval(".readline q", (e) => getComputedStyle(e, "::before").content + "|" + getComputedStyle(e).quotes);
  ok(/none/.test(q), "quote marks not doubled (q quotes: " + q + ")");
  let n = await page.evaluate(() => __plays.length);
  await page.keyboard.press("Space"); await page.waitForTimeout(3000); await page.keyboard.press("Space");
  await page.waitForSelector("#levelNext:not(.hidden)");
  ok(true, "level result: " + (await page.textContent("#levelRes")));
  const lp = await page.evaluate(() => __plays.at(-1));
  ok((await page.evaluate(() => __plays.length)) === n + 1 && lp.len > 2.5 * lp.sr && lp.ctxState === "running", `level read plays back by itself (${(lp.len / lp.sr).toFixed(1)} s, context ${lp.ctxState})`);
  await page.waitForTimeout(300); ok((await page.textContent("#levelPlay")) === "Stop", "Play button reads Stop while it plays");
  await page.screenshot({ path: "2-level.png" });
  await page.click("#levelPlay"); await page.waitForTimeout(200); ok((await page.textContent("#levelPlay")) === "Play it back", "Stop stops");
  await page.click("#levelNext");
  await page.click("#roomBtn"); await page.waitForSelector("#roomNext:not(.hidden)", { timeout: 40000 });
  ok(await page.isVisible("#roomPlay"), "room tone done, has Play it back: " + (await page.textContent("#roomRes")));
  await page.click("#roomNext"); await page.waitForSelector("#library:not(.hidden)");
  ok((await page.textContent("#cNext")) === "Record next: Before Day 1 · Before you begin", "library offers: " + (await page.textContent("#cNext")));
  ok(/0\s*of 91 recorded/.test(await page.textContent("#cBig")), "progress card: " + (await page.textContent("#cBig")) + " / " + (await page.textContent("#cSub")));
  await page.screenshot({ path: "3-library.png", fullPage: false });
  await (await page.$$(".day"))[1].click(); await page.waitForSelector("#record:not(.hidden)");
  // take 1, redo, take 2, keep
  n = await page.evaluate(() => __plays.length);
  await page.keyboard.press("Space"); await page.waitForTimeout(2000); await page.keyboard.press("Space");
  await page.waitForSelector("#review:not(.hidden)");
  await page.waitForTimeout(400);
  const tp = await page.evaluate(() => __plays.at(-1));
  const fileLen = await page.evaluate(async () => { const d = state.day, p = partsOf(d)[0]; const u8 = await readFile(`takes/${d.folder}/${p.id}-T01.flac`); return Lib.decodeAudio(u8).samples.length; });
  ok((await page.evaluate(() => __plays.length)) === n + 1 && tp.len === fileLen, `take plays back by itself, same length as the saved file (${tp.len} = ${fileLen})`);
  ok(/Take 1/.test(await page.textContent("#status")), "status: " + (await page.textContent("#status")));
  const pct = await page.evaluate(() => scrubPos(revScrub) / revScrub.buf.duration * 100);
  ok(pct > 0, `playhead moves while it plays (${pct.toFixed(0)}%, ${await page.textContent("#pbt")})`);
  await page.screenshot({ path: "4-review.png" });
  await page.keyboard.press("Space"); await page.waitForTimeout(150);
  ok(await page.evaluate(() => eng.recording), "Space during review = redo, recording again");
  const aside = await page.evaluate(async () => { const d = state.day, e = state.manifests[d.id].parts[partsOf(d)[0].id]; try { await readFile(`takes/${d.folder}/${partsOf(d)[0].id}-T01.wav`); } catch (x) { return false; } return !e.keep && !!e.takes[0].dropped; });
  ok(aside, "redo set the first take aside (file kept for 30 days, not offered) before recording");
  await page.waitForTimeout(1500); await page.keyboard.press("Space"); await page.waitForSelector("#review:not(.hidden)");
  await page.keyboard.press("ArrowRight"); await page.waitForTimeout(200);
  ok((await page.evaluate(() => state.partIdx)) === 1, "→ keeps and moves on");
  const parts = await page.evaluate(() => partsOf(state.day).length);
  for (let i = 1; i < parts; i++) { await page.keyboard.press("Space"); await page.waitForTimeout(700); await page.keyboard.press("Space"); await page.waitForSelector("#review:not(.hidden)"); await page.click("#keepBtn"); await page.waitForTimeout(150); }
  await page.waitForSelector("#done:not(.hidden)");
  ok(true, "day done: " + (await page.textContent("#doneTitle")) + " / " + (await page.textContent("#doneSub")));
  await page.screenshot({ path: "5-done.png" });
  let downloaded = false; page.on("download", () => { downloaded = true; });
  await page.click("#packOne"); await page.waitForFunction(() => /^Finished\.|redoing first|Couldn't/.test(document.getElementById("packRes").textContent), null, { timeout: 180000 });
  await page.waitForTimeout(1000); ok(!downloaded, "Finish writes into the folder only, nothing to Downloads");
  ok(!/Couldn't/.test(await page.textContent("#packRes")), "Finish: " + await page.textContent("#packRes"));
  const fin = await page.evaluate(async () => { const names = []; const walk = async (d, pre) => { for await (const [n, h] of d.entries()) { if (h.kind === "directory") await walk(h, pre + n + "/"); else names.push(pre + n); } }; await walk(await dir("Finished", false), ""); return names; });
  ok(fin.some((n) => /\.mp3$/.test(n)) && fin.some((n) => /\.verger\.zip$/.test(n)), "Finished folder: " + fin.join(", "));
  await page.click("#toLib"); await page.waitForSelector("#library:not(.hidden)");
  ok(/1\s*of 91 recorded/.test(await page.textContent("#cBig")), "library after: " + (await page.textContent("#cBig")) + " / " + (await page.textContent("#cSub")));
  await page.screenshot({ path: "6-library.png" });
  // reload: progress from the folder
  await page.reload(); await page.click("#startBtn"); await page.waitForFunction(() => /Hearing you/.test(document.getElementById("micState").textContent));
  await page.click("#micNext"); await page.waitForSelector("#s-level:not(.hidden)");
  await page.keyboard.press("Space"); await page.waitForTimeout(3000); await page.keyboard.press("Space"); await page.waitForSelector("#levelNext:not(.hidden)");
  await page.click("#levelNext"); await page.waitForSelector("#roomReuse:not(.hidden)", { timeout: 5000 }).catch(() => {});
  ok(await page.isVisible("#roomReuse"), "after a reload, today's room tone is offered: " + (await page.textContent("#roomReuse")));
  await page.screenshot({ path: "7-reuse.png" });
  await page.click("#roomReuse"); await page.waitForSelector("#library:not(.hidden)");
  ok(/1\s*of 91 recorded/.test(await page.textContent("#cBig")), "back in the library with progress intact, no 30 s wait");
  ok(errors.length === 0, "no page errors" + (errors.length ? ": " + errors.join(" | ") : ""));
  console.log(results.join("\n")); await browser.close();
})().catch((e) => { console.log(results.join("\n")); console.error("ERROR", e.message); process.exit(1); });
