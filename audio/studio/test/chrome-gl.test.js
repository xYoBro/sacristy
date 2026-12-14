// Real Chrome check, see chrome.test.js for setup. node gl.js
// The real order: Chrome asks after the page loads, the reader picks a mic in Chrome's prompt, the page sees one unnamed entry.
const { chromium } = require("/opt/node-tools/node_modules/playwright-core");
let fail = 0; const ok = (c, m) => { console.log((c ? "PASS " : "FAIL ") + m); if (!c) fail++; };
(async () => {
  for (const wav of ["/tmp/rc/zero.wav", "/tmp/rc/voice.wav"]) {
    const b = await chromium.launch({ executablePath: "/tmp/cft/x/chrome-headless-shell-linux64/chrome-headless-shell", args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream", `--use-file-for-fake-audio-capture=${wav}`] });
    const p = await (await b.newContext()).newPage(); const errs = []; p.on("pageerror", (e) => errs.push(String(e)));
    await p.addInitScript(() => {
      window.showDirectoryPicker = async () => (await navigator.storage.getDirectory()).getDirectoryHandle("R", { create: true });
      const md = navigator.mediaDevices, gum = md.getUserMedia.bind(md), en = md.enumerateDevices.bind(md);
      let release; const granted = new Promise((r) => (release = r)); window.__grant = () => release();
      md.getUserMedia = async (c) => { await granted; return gum(c); };   // Chrome's prompt is open until Allow is pressed
      md.enumerateDevices = async () => [{ kind: "audioinput", deviceId: "", label: "", groupId: "" }];   // file page: names hidden
      const q = navigator.permissions.query.bind(navigator.permissions);
      navigator.permissions.query = async (d) => (d.name === "microphone" ? { state: "prompt" } : q(d));
    });
    await p.goto("http://127.0.0.1:8765/Sacristan.html"); await p.click("#startBtn"); await p.waitForSelector("#s-mic:not(.hidden)"); await p.waitForTimeout(4500);
    const before = await p.textContent("#micState");
    ok(/^Chrome is asking to use your mic, at the top left\. Pick your podcast mic in its list/.test(before), "while Chrome's prompt is open, the page says what to do there: " + before);
    await p.evaluate(() => __grant()); await p.waitForTimeout(wav.includes("zero") ? 5000 : 2500);
    const r = { opt: await p.$eval("#micSel", (s) => s.options[0] && s.options[0].text), dis: await p.isDisabled("#micSel"), msg: await p.textContent("#micState"), pick: await p.isVisible("#micPick"), next: !(await p.isDisabled("#micNext")), diag: await p.textContent("#micDiag") };
    console.log(JSON.stringify(r));
    ok(r.opt === "Fake Default Audio Input (picked in Chrome)" && r.dis, "list shows the real name of the mic picked in Chrome");
    if (wav.includes("zero")) ok(/^No voice is coming from Fake Default Audio Input\. Press Choose another mic/.test(r.msg) && r.pick && !r.next, "silent: says so, offers Choose another mic, can't go on");
    else ok(/^Hearing you on Fake Default Audio Input\./.test(r.msg) && r.next && r.pick, "voice: can go on, Choose another mic still there");
    await p.screenshot({ path: wav.includes("zero") ? "g-zero.png" : "g-voice.png" });
    if (wav.includes("zero")) { await p.click("#micPick"); await p.waitForSelector("#home:not(.hidden)"); ok(true, "Choose another mic reloads so Chrome asks again"); }
    ok(!errs.length, "no page errors " + errs); await b.close();
  }
  process.exitCode = fail ? 1 : 0;
})();
