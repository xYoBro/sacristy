// Scrubbing in real Chrome: drag the waveform, Shift+arrows, level and room bars, listening to a kept take.
const { chromium } = require("/opt/node-tools/node_modules/playwright-core");
let fail = 0; const ok = (c, m) => { console.log((c ? "PASS " : "FAIL ") + m); if (!c) fail++; };
(async () => {
  const b = await chromium.launch({ executablePath: "/tmp/cft/x/chrome-headless-shell-linux64/chrome-headless-shell", args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream", "--use-file-for-fake-audio-capture=/tmp/rc/voice.wav", "--autoplay-policy=no-user-gesture-required"] });
  const ctx = await b.newContext({ viewport: { width: 1200, height: 900 } }); await ctx.grantPermissions(["microphone"], { origin: "http://127.0.0.1:8765" });
  const p = await ctx.newPage(); const errs = []; p.on("pageerror", (e) => errs.push(String(e)));
  await p.addInitScript(() => {
    window.__plays = []; const st = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function (w, off) { window.__plays.push({ len: this.buffer.duration, off: off || 0 }); return st.apply(this, arguments); };
    window.showDirectoryPicker = async () => (await navigator.storage.getDirectory()).getDirectoryHandle("S", { create: true });
  });
  await p.goto("http://127.0.0.1:8765/Sacristan.html");
  await p.evaluate(async () => { const r = await navigator.storage.getDirectory(); for await (const [n] of r.entries()) await r.removeEntry(n, { recursive: true }); });
  await p.click("#startBtn"); await p.waitForFunction(() => /Hearing you/.test(document.getElementById("micState").textContent) && !document.getElementById("micNext").disabled);
  await p.click("#micNext"); await p.waitForSelector("#s-level:not(.hidden)");
  await p.keyboard.press("Space"); await p.waitForTimeout(4000); await p.keyboard.press("Space"); await p.waitForSelector("#levelNext:not(.hidden)");
  await p.waitForTimeout(300);
  ok(await p.isVisible("#levelScrub canvas"), "level check has a waveform bar: " + (await p.textContent("#levelScrub .pbt")));
  const lb = await (await p.$("#levelScrub .scrub")).boundingBox();
  await p.mouse.click(lb.x + lb.width * 0.5, lb.y + lb.height / 2); await p.waitForTimeout(150);
  let last = await p.evaluate(() => __plays.at(-1));
  ok(Math.abs(last.off - last.len * 0.5) < 0.15, `click in the middle plays from the middle (${last.off.toFixed(2)} of ${last.len.toFixed(2)} s)`);
  await p.screenshot({ path: "s1-level.png" });
  await p.click("#levelNext"); await p.click("#roomBtn"); await p.waitForSelector("#roomNext:not(.hidden)", { timeout: 40000 });
  ok(await p.isVisible("#roomScrub canvas"), "room tone has a waveform bar: " + (await p.textContent("#roomScrub .pbt")));
  await p.click("#roomNext"); await p.waitForSelector("#library:not(.hidden)");
  await p.click("#cNext"); await p.waitForSelector("#record:not(.hidden)");
  await p.keyboard.press("Space"); await p.waitForTimeout(5000); await p.keyboard.press("Space"); await p.waitForSelector("#review:not(.hidden)"); await p.waitForTimeout(500);
  await p.waitForTimeout(700);
  const pb = await (await p.$("#pb")).boundingBox();
  ok(pb.y + pb.height <= 900, "the playback bar scrolls into view by itself");
  ok(pb.height >= 36, `take review shows a waveform bar ${Math.round(pb.width)}×${Math.round(pb.height)}`);
  // drag from 20% to 70%: silent while dragging, plays from 70% on release
  const n0 = await p.evaluate(() => __plays.length);
  await p.mouse.move(pb.x + pb.width * 0.2, pb.y + pb.height / 2); await p.mouse.down();
  await p.mouse.move(pb.x + pb.width * 0.45, pb.y + pb.height / 2, { steps: 5 }); await p.waitForTimeout(100);
  const mid = await p.evaluate(() => ({ playing: !!eng.player, t: document.getElementById("pbt").textContent, at: revScrub.at, dur: revScrub.buf.duration }));
  ok(!mid.playing && Math.abs(mid.at / mid.dur - 0.45) < 0.03, `while dragging it's quiet and the head follows (${mid.t})`);
  await p.mouse.move(pb.x + pb.width * 0.7, pb.y + pb.height / 2, { steps: 5 }); await p.mouse.up(); await p.waitForTimeout(100);
  last = await p.evaluate(() => __plays.at(-1));
  ok((await p.evaluate(() => __plays.length)) === n0 + 1 && Math.abs(last.off / last.len - 0.7) < 0.03, `release plays once, from 70% (${last.off.toFixed(2)} of ${last.len.toFixed(2)} s)`);
  await p.screenshot({ path: "s2-review.png" });
  // Shift+← jumps back 3 s and keeps playing; plain ← is still "back a part" (not pressed here)
  const before = await p.evaluate(() => eng.pos());
  await p.keyboard.press("Shift+ArrowLeft"); await p.waitForTimeout(50);
  last = await p.evaluate(() => __plays.at(-1));
  ok(Math.abs(last.off - Math.max(0, before - 3)) < 0.15 && (await p.evaluate(() => state.partIdx)) === 0 && (await p.evaluate(() => !!state.review)), `Shift+← jumps back 3 s (${before.toFixed(2)} → ${last.off.toFixed(2)}), still on part 1 in review`);
  await p.keyboard.press("KeyP"); await p.waitForTimeout(50);
  const paused = await p.evaluate(() => ({ playing: !!eng.player, at: scrubPos(revScrub) }));
  await p.keyboard.press("Shift+ArrowRight"); await p.waitForTimeout(50);
  const after = await p.evaluate(() => ({ playing: !!eng.player, at: scrubPos(revScrub) }));
  ok(!paused.playing && !after.playing && Math.abs(after.at - Math.min(paused.at + 3, 5)) < 0.2, `paused: Shift+→ moves the head 3 s without playing (${paused.at.toFixed(2)} → ${after.at.toFixed(2)})`);
  await p.keyboard.press("KeyP"); await p.waitForTimeout(50);
  last = await p.evaluate(() => __plays.at(-1));
  ok(Math.abs(last.off - after.at) < 0.1 || after.at >= last.len - 0.06, "P plays from where the head is");
  // keep, go back with ←, press P: the kept take shows the same bar without Keep/Redo
  await p.keyboard.press("ArrowRight"); await p.waitForTimeout(200); await p.keyboard.press("ArrowLeft"); await p.waitForTimeout(200);
  await p.keyboard.press("KeyP"); await p.waitForSelector("#review:not(.hidden)"); await p.waitForTimeout(200);
  ok((await p.isVisible("#pb")) && !(await p.isVisible("#keepBtn")) && !(await p.isVisible("#redoBtn")), "P on a kept take: waveform bar to scrub, no Keep/Redo");
  await p.screenshot({ path: "s3-listen.png" });
  await p.keyboard.press("Space"); await p.waitForTimeout(150);
  ok(await p.evaluate(() => eng.recording && !state.listen), "Space still records a new take from there");
  await p.keyboard.press("Space"); await p.waitForSelector("#keepBtn:not(.hidden)");
  ok(true, "new take is up for Keep/Redo");
  await p.keyboard.press("ArrowRight"); await p.waitForTimeout(200);
  // clicking an older take's chip plays it; "Use this take" makes it the kept one
  await p.keyboard.press("ArrowLeft"); await p.waitForTimeout(200);
  const chips = await p.$$eval("#takes button", (b) => b.map((x) => x.textContent));
  await p.click("#takes button >> nth=0"); await p.waitForSelector("#review:not(.hidden)"); await p.waitForTimeout(150);
  ok(await p.isVisible("#useBtn"), `click an older take (${chips.join(", ")}): it plays, with Use this take`);
  await p.click("#useBtn"); await p.waitForTimeout(200);
  ok(await p.evaluate(() => { const d = state.day, e = state.manifests[d.id].parts[partsOf(d)[0].id]; return e.keep === e.takes.find((t) => !t.dropped).file; }) && !(await p.isVisible("#useBtn")), "older take is now kept: " + (await p.$$eval("#takes button", (b) => b.map((x) => x.textContent).join(", "))));
  // record the rest of Day 1, package it
  const nParts = await p.evaluate(() => partsOf(state.day).length);
  for (let i = 1; i < nParts; i++) { await p.evaluate((i) => go(i), i); await p.keyboard.press("Space"); await p.waitForTimeout(1300); await p.keyboard.press("Space"); await p.waitForSelector("#keepBtn:not(.hidden)"); await p.keyboard.press("ArrowRight"); await p.waitForTimeout(150); }
  await p.waitForSelector("#done:not(.hidden)"); await p.click("#packOne"); await p.waitForFunction(() => /^Finished\.|redoing first|Couldn't/.test(document.getElementById("packRes").textContent), null, { timeout: 180000 });
  const z1 = await p.textContent("#packRes"); ok(!/Couldn't/.test(z1), "first finish: " + z1);
  // days later: open Day 1 again from the list, start it over
  await p.click("#toLib"); await p.waitForSelector("#library:not(.hidden)");
  const row = p.locator(".day").first(); ok(/Finished/.test(await row.textContent()), "Day 1 shows Finished in the list");
  await row.click(); await p.waitForSelector("#record:not(.hidden)");
  ok(await p.isVisible("#overBtn"), "a packaged day opens, with Start this day over");
  await p.click("#overBtn"); ok(/Set aside every take/.test(await p.textContent("#overAsk")), "it asks first: " + (await p.textContent("#overAsk")));
  await p.screenshot({ path: "s4-over.png" });
  await p.click("#overAsk a.go"); await p.waitForTimeout(200);
  const fresh = await p.evaluate(() => { const m = state.manifests[state.day.id]; return { kept: Object.values(m.parts).filter((e) => e.keep).length, idx: state.partIdx, chips: document.querySelectorAll("#takes button").length }; });
  ok(fresh.kept === 0 && fresh.idx === 0 && fresh.chips === 0, "started over: part 1, nothing kept, no old takes shown");
  ok(/set aside for 30 days/.test(await p.textContent("#status")), "says the old takes are kept: " + (await p.textContent("#status")));
  const onDisk = await p.evaluate(async () => { const d = await dir(`takes/${state.day.folder}`, false); let n = 0; for await (const [k] of d.entries()) if (k.endsWith(".wav")) n++; return n; });
  ok(onDisk >= nParts + 1, `old take files are still in the folder (${onDisk} files)`);
  await p.click("#status a"); await p.waitForTimeout(200);
  ok(await p.evaluate(() => Object.values(state.manifests[state.day.id].parts).filter((e) => e.keep).length) === nParts && (await p.evaluate(() => !!state.manifests[state.day.id].finishedAt)), "Undo brings every take back, still Packaged");
  // really start over and record it again: finish again
  await p.click("#overBtn"); await p.click("#overAsk a.go"); await p.waitForTimeout(200);
  for (let i = 0; i < nParts; i++) { await p.keyboard.press("Space"); await p.waitForTimeout(1300); await p.keyboard.press("Space"); await p.waitForSelector("#keepBtn:not(.hidden)"); await p.keyboard.press("ArrowRight"); await p.waitForTimeout(150); }
  await p.waitForSelector("#done:not(.hidden)"); await p.click("#toLib"); await p.waitForSelector("#library:not(.hidden)");
  ok(/Changed, finish again/.test(await p.locator(".day").first().textContent()) && (await p.isVisible("#packAll")), "list: Changed, finish again, with the Finish button");
  await p.click("#packAll"); await p.waitForTimeout(1500);
  ok(!errs.length, "no page errors " + errs.join(" | "));
  await b.close(); process.exitCode = fail ? 1 : 0;
})().catch((e) => { console.log("ERROR", e.message); process.exit(1); });
